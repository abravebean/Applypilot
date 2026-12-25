import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { findDates, redated } from '../src/onboard/dates.ts';
import { parseResume, pdfLines, textLines, withOwnSections } from '../src/onboard/parse-resume.ts';
import { tailorConfig } from '../src/onboard/setup.ts';
import { draftFromEdit, formFromMaster } from '../src/onboard/start-resume.ts';
import { tailorForJob } from '../src/tailoring/fit.ts';
import { renderResumePdf } from '../src/tailoring/resume-pdf.ts';
import { fullResume, validateResume } from '../src/tailoring/validator.ts';
import { resumeRulesFor } from '../src/onboard/setup.ts';
import { FORMATS } from './fixtures/resume-formats.ts';

const read = (text: string) => parseResume(textLines(text)).master;
const format = (name: string) => read(FORMATS.find((f) => f.name === name)!.resume);
const plain = (s: string) => s.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}$%#+']+/gu, ' ').trim();
const printed = async (pdf: Uint8Array) => plain((await pdfLines(pdf.slice())).map((l) => l.text).join(' '));
const JOB = { title: 'Data Analyst', descriptionText: 'Requirements\n- SQL and Tableau\n- Excel' };
/** Words a page may lose: dates are printed in one style, and page numbers and a repeated name are not the resume's. */
const RESTYLED = /^(\d{1,2}|(19|20)\d\d|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|present|current|today|ongoing|to|page|of|continued|years?|months?|riley|quinn|experience)$/;

describe.each(FORMATS)('$name', (f) => {
  it('reads every job, its points and every heading', () => {
    const m = read(f.resume);
    expect(m.experience.map((e) => [e.title, e.company, e.location, e.start, e.end, e.bullets.length])).toEqual(f.jobs);
    expect(m.sections!.map((s) => s.heading)).toEqual(f.headings);
    if (f.under) expect([...new Set(m.experience.flatMap((e) => e.bullets.map((b) => b.under)))]).toEqual(f.under);
    if (f.skills) expect(m.skills.flatMap((s) => s.items)).toEqual(f.skills);
  });

  it('loses no word of it on the whole-resume copy', async () => {
    const page = await printed((await renderResumePdf(fullResume(read(f.resume)))).pdf);
    const left = new Map<string, number>();
    for (const w of page.split(' ')) left.set(w, (left.get(w) ?? 0) + 1);
    const lost = plain(f.resume).split(' ').filter((w) => {
      const n = left.get(w) ?? 0;
      left.set(w, n - 1);
      return n <= 0 && !RESTYLED.test(w);
    });
    // The header prints a city without the country LinkedIn adds.
    expect(lost.filter((w) => !['united', 'states'].includes(w))).toEqual([]);
    for (const t of f.prints ?? []) expect(page).toContain(plain(t));
    for (const t of f.neverPrints ?? []) expect(page).not.toContain(plain(t));
  });

  it('makes a tailored page that passes the no-invention check', async () => {
    const m = read(f.resume);
    const fit = await tailorForJob(tailorConfig(m, ['Tester']), JOB, renderResumePdf);
    expect(fit.violations).toEqual([]);
    expect(fit).toMatchObject({ ok: true, pages: 1 });
  });
});

describe('subheadings inside a job', () => {
  const name = 'subheadings inside a job';

  it('print once, over their own lines, on the tailored page', async () => {
    const fit = await tailorForJob(tailorConfig(format(name), ['Project Manager']), JOB, renderResumePdf);
    const lines = (await pdfLines(fit.pdf!.slice())).map((l) => l.text);
    const at = (t: string) => lines.findIndex((l) => l.includes(t));
    expect(lines.filter((l) => l === 'Key Responsibilities:')).toHaveLength(1);
    expect(at('Key Responsibilities:')).toBeLessThan(at('Managed a $2M budget'));
    expect(at('Ran weekly planning')).toBeLessThan(at('Key Achievements:'));
    expect(at('Key Achievements:')).toBeLessThan(at('Delivered the billing move'));
  });

  it('a line moved under another subheading is refused', () => {
    const m = format(name);
    const r = fullResume(m);
    r.experience[0]!.bullets[0]!.under = 'Key Achievements:';
    expect(validateResume(r, m, resumeRulesFor(m)).map((v) => v.rule)).toEqual(['untraceable_bullet']);
  });

  it('stay when the resume is edited on the form', () => {
    const m = format(name);
    const f = formFromMaster(m);
    const edited = draftFromEdit(m, { ...f, phone: '512-555-0100' }).master;
    expect(edited.experience.map((e) => e.bullets.map((b) => b.under))).toEqual(m.experience.map((e) => e.bullets.map((b) => b.under)));
  });

  it('"Achievements" after the last job is a section of its own', () => {
    const m = read('Riley Quinn\nExperience\nSales Rep | Demo Motors\t2018 – 2023\n• Sold 140 cars a year\nAchievements\n• Top seller 2019, 2021 and 2022\nEducation\nTulsa College, A.A., 2017');
    expect(m.sections!.map((s) => s.heading)).toEqual(['Experience', 'Achievements', 'Education']);
  });
});

describe('what a job’s header says is never dropped', () => {
  it('a job with no points stays on the resume, also after an edit', () => {
    const m = format('a skills-first resume, with jobs only named');
    expect(draftFromEdit(m, { ...formFromMaster(m), phone: '512-555-0100' }).master.experience.map((e) => e.title)).toEqual(['Receptionist', 'Office Clerk']);
  });

  it('keeps extra words beside the employer', () => {
    expect(read('Riley Quinn\nExperience\nQA Analyst | Acme Corp | Payments Team | Austin, TX | 2020 - 2022\n- Tested').experience[0]).toMatchObject({ company: 'Acme Corp', detail: 'Payments Team', location: 'Austin, TX' });
  });

  it('keeps a season in the resume’s own words until the person changes the dates', () => {
    const [job] = format('every way of writing dates').experience;
    expect(job).toMatchObject({ dates: 'Summer 2022', start: '2022', end: '2022' });
    expect(redated(job!, '2022', '2022')).toBe(job);
    expect(redated(job!, '2022-06', '2022-08')).not.toHaveProperty('dates');
  });

  it('a number that is no date is left alone', () => {
    expect(findDates('Served 1200 - 1500 customers')).toBeNull();
    expect(findDates('Clerk, Shift 13/45')).toBeNull();
  });
});

describe('filling the page', () => {
  const many = (n: number, verb = (i: number) => ['Built', 'Ran', 'Wrote', 'Led', 'Cut', 'Sold', 'Moved', 'Fixed', 'Taught', 'Drew'][i % 10]!) =>
    `Riley Quinn\nDenver, CO\nSummary\nCareful worker.\nExperience\nBaker | Oat House | 2020 - Present\n${Array.from({ length: n }, (_, i) => `- ${verb(i)} thing number ${i + 1} for the shop`).join('\n')}\nCashier | Corner Mart | 2016 - 2020\n- Rang up orders\n- Counted the drawer\n- Stocked shelves\nSkills\nBaking, Sales`;
  const tailor = (text: string) => tailorForJob(tailorConfig(read(text), ['Baker']), { title: 'Baker', descriptionText: 'Requirements\n- Baking' }, renderResumePdf);

  it('shows more than the first pick when there is room, in the main job and the others', async () => {
    const fit = await tailor(many(7));
    expect(fit.pages).toBe(1);
    expect(fit.resume.experience.map((e) => e.bullets.length)).toEqual([7, 3]);
  });

  it('lines that open with the same word are all shown while the page has room', async () => {
    const fit = await tailor(many(6, () => 'Managed'));
    expect(fit.resume.experience[0]!.bullets).toHaveLength(6);
  });

  it('a resume that cannot fit one page gets a second one, and loses no job', async () => {
    const jobs = Array.from({ length: 22 }, (_, i) => `Cook | Diner Number ${i + 1} | ${1990 + i} - ${1991 + i}\n- Cooked for ${i + 20} tables a night`).join('\n');
    const fit = await tailor(`Riley Quinn\nExperience\n${jobs}\nSkills\nBaking`);
    expect(fit).toMatchObject({ ok: true, pages: 2 });
    expect(fit.resume.experience).toHaveLength(22);
  });
});

describe('cases that once lost or mixed up a job', () => {
  const jobs = (text: string) => read(`Riley Quinn\nriley@example.com\n${text}`).experience.map((e) => [e.title, e.company, e.bullets.map((b) => (b.under ? `${b.under}: ${b.text}` : b.text))]);

  it('a much older or freelance role does not take the employer above it', () => {
    expect(jobs('Experience\nAcme Corp, Austin, TX\nQA Analyst, 2020 - Present\n• Tested\nWedding Photographer, 2012 - 2015\n• Shot weddings')[1]!.slice(0, 2)).toEqual(['Wedding Photographer', '']);
  });

  it('"Leadership" and "Training" over points inside a job are subheadings', () => {
    expect(jobs('Experience\nTeacher | Lincoln School | 2019 - 2022\nLeadership\n• Ran the math club\nTraining\n• Led PD days\nTeacher | Adams School | 2016 - 2019\n• Taught')).toEqual([
      ['Teacher', 'Lincoln School', ['Leadership: Ran the math club', 'Training: Led PD days']],
      ['Teacher', 'Adams School', ['Taught']],
    ]);
  });

  it('a pasted line that wraps before a date is not a new job', () => {
    expect(jobs('Experience\nAnalyst, Acme Corp, 2019 - 2021\n• Migrated the records before the deadline in\nMarch 2020\n• Managed audits\n• Cut costs by 12% across\n2020 budget planning')).toEqual([
      ['Analyst', 'Acme Corp', ['Migrated the records before the deadline in March 2020', 'Managed audits', 'Cut costs by 12% across 2020 budget planning']],
    ]);
  });

  it('skill groups on lines of their own stay skills', () => {
    expect(read('Riley Quinn\nSkills\nLanguages\nPython\nJava\nTools\nGit\nJira').skills).toEqual([
      { category: 'Languages', items: ['Python', 'Java'] },
      { category: 'Tools', items: ['Git', 'Jira'] },
    ]);
  });

  it('military service with a rank, dates and points is a job', () => {
    expect(jobs('MILITARY SERVICE\nUnited States Army | Fort Hood, TX\nSquad Leader | 2016 - 2020\n• Led 9 soldiers\nCIVILIAN EXPERIENCE\nGuard | Demo Mall | 2020 - 2022\n• Watched the doors')).toEqual([
      ['Squad Leader', 'United States Army', ['Led 9 soldiers']],
      ['Guard', 'Demo Mall', ['Watched the doors']],
    ]);
  });

  it('a resume with no heading still gives its jobs', () => {
    expect(jobs('Driver, Rapid Freight LLC, 2019 - Present\n• Drove 500 miles a day')).toEqual([['Driver', 'Rapid Freight LLC', ['Drove 500 miles a day']]]);
  });

  it('an older saved resume keeps its order when its headings are read back', () => {
    const text = 'Riley Quinn\nWork\nAcme Software — Account Executive — Jan 2021 – Present\n• Sold\nExperience\nAcme Software — Account Executive — Jan 2021 – Present\n• Sold\nBeta Inc — Clerk — 2019 – 2021\n• Booked';
    const { sections: _, ...m } = read(text);
    const saved = { ...m, experience: m.experience.map((e, i) => ({ ...e, id: `old-${i}` })) };
    // "Work" is a heading of its own, so the job written under both headings is there twice, each time once.
    expect(withOwnSections(saved, text).sections!.filter((s) => s.kind === 'experience').map((s) => s.items)).toEqual([['old-0'], ['old-1', 'old-2']]);
  });
});

describe('PDF layouts', () => {
  type Cell = [x: number, text: string, bold?: boolean, size?: number];
  async function pdf(pages: Cell[][][]): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    for (const rows of pages) {
      const page = doc.addPage([612, 792]);
      rows.forEach((row, i) => row.forEach(([x, text, b, size]) => page.drawText(text, { x, y: 750 - i * 14, size: size ?? 10, font: b ? bold : font })));
    }
    return doc.save();
  }

  it('a sidebar with "Contact" on the left: the name comes first and each column stays whole over two pages', async () => {
    const m = parseResume(
      await pdfLines(
        await pdf([
          [
            [[30, 'Contact', true, 13], [220, 'Riley Quinn', true, 24]],
            [[30, 'riley@example.com'], [220, 'Data Analyst']],
            [[30, 'Denver, CO'], [220, 'Work Experience', true, 13]],
            [[30, 'Skills', true, 13], [220, 'Data Analyst | Acme Corp | Jan 2021 – Present']],
            [[30, 'Tableau dashboards'], [220, '• Built 12 dashboards']],
            [[30, 'SQL'], [220, '• Cut report time by 40%']],
          ],
          [[[220, 'Clerk | Blue Bank | 2018 – 2020']], [[220, '• Filed records']]],
        ]),
      ),
    ).master;
    expect(m.contact).toMatchObject({ name: 'Riley Quinn', headline: 'Data Analyst', location: 'Denver, CO', email: 'riley@example.com' });
    expect(m.skills).toEqual([{ category: 'Skills', items: ['Tableau dashboards', 'SQL'] }]);
    expect(m.experience.map((e) => [e.title, e.company, e.bullets.length])).toEqual([
      ['Data Analyst', 'Acme Corp', 2],
      ['Clerk', 'Blue Bank', 1],
    ]);
  });

  it('an unknown heading is known by its look, and a wrapped line joins the one above', async () => {
    const m = parseResume(
      await pdfLines(
        await pdf([
          [
            [[40, 'Riley Quinn', true, 20]],
            [[40, 'Experience', true, 13]],
            [[40, 'Nurse | Granite Hospital | 2019 – 2023', true]],
            [[50, '• Cared for five patients a shift on a busy floor and trained every new nurse who joined the cross-']],
            [[58, 'functional night team that year, and wrote the guide they still use on the floor for new patients']],
            [[58, 'and visitors']],
            [[40, 'Mission Trips', true, 13]],
            [[40, 'Honduras, 2018']],
            [[40, 'Education', true, 13]],
            [[40, 'State University, BSN, 2018']],
          ],
        ]),
      ),
    ).master;
    expect(m.sections!.map((s) => s.heading)).toEqual(['Experience', 'Mission Trips', 'Education']);
    expect(m.experience[0]!.bullets.map((b) => b.text)).toEqual([
      'Cared for five patients a shift on a busy floor and trained every new nurse who joined the cross-functional night team that year, and wrote the guide they still use on the floor for new patients and visitors',
    ]);
  });
});

describe('small things resumes do', () => {
  it('a city with no comma is a place, and "References available upon request" is not a school', () => {
    const m = read('Riley Quinn\nMemphis TN\nWork Experience:\nSwift River Transport, Memphis TN\nOTR Driver\n4/2020 to present\nDrove 110,000 miles a year\nEducation:\nWhitehaven High School, 2015\nReferences available upon request');
    expect(m.experience.map((e) => [e.title, e.company, e.location])).toEqual([['OTR Driver', 'Swift River Transport', 'Memphis, TN']]);
    expect(m.education.map((e) => e.line)).toEqual(['Whitehaven High School, 2015']);
  });

  it('reads the city LinkedIn puts under the dates', () => {
    const m = read('Riley Quinn\nExperience\nSoftware Engineer\nCloudline Inc · Full-time\nAug 2021 - Present · 5 yrs 4 mos\nSan Jose, California, United States · On-site\nBuilt services in Go.');
    expect(m.experience[0]).toMatchObject({ title: 'Software Engineer', company: 'Cloudline Inc', location: 'San Jose, California, United States (On-site)' });
    expect(m.experience[0]!.bullets.map((b) => b.text)).toEqual(['Built services in Go.']);
  });

  it('never says a temp job was at the employer above it', () => {
    const m = read('Riley Quinn\nExperience\nDesert Health Partners | Phoenix, AZ\nOffice Manager | Jan 2016 - Oct 2018\n- Ran payroll\nTemp Assignments, Various Companies, 2014 - 2015\n- Answered phones');
    expect(m.experience[1]!.company).not.toBe('Desert Health Partners');
  });
});
