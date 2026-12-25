import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';

/** The same made-up resume pasted from the places people copy one from: every one must read the same. */
const A = ['Lead a team of 24 across two warehouses', 'Cut late orders from 9% to 2% in one year'];
const B = ['Scheduled 15 people over three shifts', 'Trained new hires on forklift safety'];
const CONTACT = 'Portland, OR | 503-555-0161 | sam.rivera@example.com';
const list = (points: string[], mark: string) => points.map((p) => `${mark}${p}`).join('\n');

const PASTED: Record<string, string> = {
  'an AI chat, with ## and **': `# Sam Rivera\n**Portland, OR** | 503-555-0161 | [sam.rivera@example.com](mailto:sam.rivera@example.com)\n\n## Experience\n\n### Operations Manager\n**Bright Harbor Foods** | Portland, OR | *Mar 2021 – Present*\n\n${list(A, '- ')}\n\n### Shift Supervisor\n**Cascade Paper Company** | Salem, OR | *Jun 2017 – Feb 2021*\n\n${list(B, '* ')}\n\n---\n\n## Skills\n\n- **Tools:** NetSuite, Excel`,
  'an AI chat, with ** and long rules': `**SAM RIVERA**\n${CONTACT}\n\n⸻\n\n**EXPERIENCE**\n\n**Operations Manager** — Bright Harbor Foods, Portland, OR\n*Mar 2021 – Present*\n\n${list(A, '* ')}\n\n**Shift Supervisor** — Cascade Paper Company, Salem, OR\n*Jun 2017 – Feb 2021*\n\n${list(B, '\t•\t')}\n\n⸻\n\n**SKILLS**\n\n**Tools:** NetSuite, Excel`,
  'an Indeed resume': `Sam Rivera\nOperations Manager\nPortland, OR 97201\nsam.rivera@example.com\n503-555-0161\nWork Experience\nOperations Manager\nBright Harbor Foods-Portland, OR\nMarch 2021 to Present\n${list(A, '• ')}\nShift Supervisor\nCascade Paper Company-Salem, OR\nJune 2017 to February 2021\n${list(B, '• ')}\nSkills\n• NetSuite\n• Excel`,
  'points run together': `Sam Rivera\n${CONTACT}\nEXPERIENCE\nOperations Manager, Bright Harbor Foods, Portland, OR\nMar 2021 – Present\n${list(A, '• ').replace('\n', ' ')}\nShift Supervisor, Cascade Paper Company, Salem, OR\nJun 2017 – Feb 2021\n${list(B, '• ').replace('\n', ' ')}\nSKILLS\nNetSuite, Excel`,
  'LinkedIn, saved as PDF and copied': `Contact\n503-555-0161 (Mobile)\nsam.rivera@example.com\nwww.linkedin.com/in/samrivera\n(LinkedIn)\nTop Skills\nNetSuite\nExcel\nCertifications\nForklift Certification\nSam Rivera\nOperations Manager at Bright Harbor Foods\nPortland, OR\nSummary\nOperations manager with eight years in food and paper distribution.\nExperience\nBright Harbor Foods\nOperations Manager\nMarch 2021 - Present (5 years 10 months)\nPortland, OR\n${list(A, '')}\nCascade Paper Company\nShift Supervisor\nJune 2017 - February 2021 (3 years 9 months)\nSalem, OR\n${list(B, '')}`,
};

describe('pasted resumes', () => {
  it.each(Object.entries(PASTED))('%s', (_, text) => {
    const d = parseResume(textLines(text));
    expect([d.name.toLowerCase(), d.location, d.phone, d.email]).toEqual(['sam rivera', 'Portland, OR', '503-555-0161', 'sam.rivera@example.com']);
    expect(d.master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end, e.bullets.map((b) => b.text)])).toEqual([
      ['Operations Manager', 'Bright Harbor Foods', 'Portland, OR', '2021-03', 'present', A],
      ['Shift Supervisor', 'Cascade Paper Company', 'Salem, OR', '2017-06', '2021-02', B],
    ]);
    expect(d.master.skills.flatMap((s) => s.items)).toEqual(['NetSuite', 'Excel']);
  });

  it('a Markdown table of jobs, without its row of column names', () => {
    const m = parseResume(textLines(`# Sam Rivera\n${CONTACT}\n\n## Work Experience\n\n| Dates | Employer | Position |\n|---|---|---|\n| Mar 2021 – Present | Bright Harbor Foods | Operations Manager |\n| Jun 2017 – Feb 2021 | Cascade Paper Company | Shift Supervisor |`)).master;
    expect(m.experience.map((e) => [e.title, e.company, e.start])).toEqual([['Operations Manager', 'Bright Harbor Foods', '2021-03'], ['Shift Supervisor', 'Cascade Paper Company', '2017-06']]);
  });

  it('the years under a license are not another license', () => {
    const m = parseResume(textLines(`Sam Rivera\n${CONTACT}\nCertifications and Licenses\nForklift Certification\nJanuary 2020 to January 2023\nDriver's License`)).master;
    expect(m.certifications).toEqual(['Forklift Certification | January 2020 to January 2023', "Driver's License"]);
  });

  it('a hyphen inside a city or a name stays', () => {
    const at = (line: string) => parseResume(textLines(`Sam Rivera\n${CONTACT}\nWork Experience\nCashier\n${line}\nMarch 2021 to Present\n• Counted the cash drawer at close`)).master.experience.map((e) => [e.company, e.location])[0];
    expect(at('Coca-Cola Bottling Company-Atlanta, GA')).toEqual(['Coca-Cola Bottling Company', 'Atlanta, GA']);
    expect(at('Forsyth Foods-Winston-Salem, NC')).toEqual(['Forsyth Foods', 'Winston-Salem, NC']);
  });

  it('text without Markdown keeps its marks', () => {
    expect(textLines('Rated #1 * of 12 stores\nmy_file_name and 5*3').map((l) => l.text)).toEqual(['Rated #1 * of 12 stores', 'my_file_name and 5*3']);
  });
});

describe('pasted with no bullet marks, an employer of one word and a support job', () => {
  const POINTS = ['Paid 240 people in four towns every two weeks without a late run.', 'Set up laptops and phones for new teachers across the district.', 'Booked rooms, travel and lunches for a team of thirty people.'];
  const JOBS = [['Payroll Clerk', 'Blue Harbor', 'Feb 2022 – Present'], ['IT Support', 'Lakeside Community Services', 'Apr 2020 – Jan 2022'], ['Office Assistant', 'GreenLeaf', 'Jun 2017 – Mar 2020']] as const;
  it.each<[string, (t: string, c: string, d: string) => string]>([
    ['the employer under the title and dates', (t, c, d) => `${t}  ${d}\n${c}`],
    ['the title under the employer and dates', (t, c, d) => `${c}  ${d}\n${t}`],
    ['title, dates, employer', (t, c, d) => `${t}\n${d}\n${c}`],
    ['dates, title, employer', (t, c, d) => `${d}\n${t}\n${c}`],
  ])('%s', (_, header) => {
    const m = parseResume(textLines(`Sam Rivera\n${CONTACT}\nEXPERIENCE\n${JOBS.map(([t, c, d], i) => `${header(t, c, d)}\n${POINTS[i]}`).join('\n')}`)).master;
    expect(m.experience.map((e) => [e.title, e.company, e.bullets.map((b) => b.text)])).toEqual(JOBS.map(([t, c], i) => [t, c, [POINTS[i]]]));
  });
});
