import { describe, expect, it } from 'vitest';
import { MasterResumeSchema } from '../src/config/schema.ts';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';
import { draftFromEdit, draftFromForm, formFromMaster, limitsFor, MAX_JOBS, type StartResumeInput } from '../src/onboard/start-resume.ts';

const form = (over: Partial<StartResumeInput> = {}): StartResumeInput => ({
  name: ' Jordan  Reyes ',
  email: 'jordan@example.com',
  phone: '555-0100',
  location: 'Tulsa, OK',
  summary: 'Friendly cashier who likes busy shifts.',
  jobs: [
    { title: 'Cashier', company: 'Corner Mart', location: 'Tulsa, OK', start: '2022-03', end: '', now: true, did: '- Handled the register for 300 customers a day\n• Trained 4 new cashiers\n\n' },
    { title: 'Volunteer', company: 'Food Bank', location: '', start: '2020', end: 'Dec 2021', now: false, did: 'Sorted donations' },
  ],
  education: 'Central High School, diploma, 2021\n',
  skills: 'Cash handling, customer service\nInventory; cash handling',
  ...over,
});

describe('start a resume from the form', () => {
  it('keeps every typed line word for word and makes a valid resume', () => {
    const d = draftFromForm(form(), new Date('2026-12-01'));
    expect(MasterResumeSchema.safeParse(d.master).success).toBe(true);
    expect(d.name).toBe('Jordan Reyes');
    expect(d.master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end])).toEqual([
      ['Cashier', 'Corner Mart', 'Tulsa, OK', '2022-03', 'present'],
      ['Volunteer', 'Food Bank', null, '2020', '2021-12'],
    ]);
    expect(d.master.experience[0]!.bullets.map((b) => b.text)).toEqual(['Handled the register for 300 customers a day', 'Trained 4 new cashiers']);
    expect(d.master.skills).toEqual([{ category: 'Skills', items: ['Cash handling', 'customer service', 'Inventory'] }]);
    expect(d.master.education).toEqual([{ line: 'Central High School, diploma, 2021' }]);
    expect(d.master.summaries[0]!.text).toBe('Friendly cashier who likes busy shifts.');
    expect(d.experienceYears).toBeGreaterThan(5);
    expect(d.warnings).toEqual([]);
  });

  it('leaves out a job with no title or nothing done, and says so; empty rows are ignored', () => {
    const d = draftFromForm(form({ jobs: [
      { title: 'Server', company: 'Diner', location: '', start: '', end: '', now: false, did: '' },
      { title: '', company: '', location: '', start: '', end: '', now: false, did: '' },
    ] }));
    expect(d.master.experience).toEqual([]);
    expect(d.warnings.join(' ')).toMatch(/Server: add at least one thing/);
    expect(d.warnings.join(' ')).toMatch(/at least one job/);
  });

  it('gives two jobs at the same company different ids and never invents dates', () => {
    const job = { title: 'Crew', company: 'Taco Spot', location: '', start: '', end: '', now: false, did: 'Made food' };
    const d = draftFromForm(form({ jobs: [job, { ...job, title: 'Shift Lead' }] }));
    expect(d.master.experience.map((e) => e.id)).toEqual(['taco-spot', 'taco-spot-2']);
    expect(d.master.experience.map((e) => [e.start, e.end])).toEqual([['', ''], ['', '']]);
  });

  it('warns instead of cutting long text or keeping dates it cannot read', () => {
    const long = 'x'.repeat(301);
    const base = { title: 'Cook', company: 'Diner', location: '', now: false };
    expect(draftFromForm(form({ jobs: [{ ...base, start: '', end: '', did: long }] })).warnings.join(' ')).toMatch(/too long/);
    expect(draftFromForm(form({ jobs: [{ ...base, start: 'last spring', end: '', did: 'Made food' }] })).warnings.join(' ')).toMatch(/Cook: write dates like/);
    expect(draftFromForm(form({ jobs: [{ ...base, start: '2023-05', end: '2021-01', did: 'Made food' }] })).warnings.join(' ')).toMatch(/before the start/);
    expect(draftFromForm(form({ jobs: [{ ...base, start: '2021-05', end: '', did: 'Made food' }] })).warnings).toEqual([]);
  });
});

describe('nothing typed is cut quietly', () => {
  const base = { title: 'Cook', company: 'Diner', location: '', start: '', end: '', now: false };
  it('says so when the sentence about you, a job’s lines, the skills or the schools are more than fit', () => {
    expect(draftFromForm(form({ summary: 'x'.repeat(601) })).warnings.join(' ')).toMatch(/too long/);
    const many = Array.from({ length: 13 }, (_, i) => `Did thing ${i + 1}`).join('\n');
    expect(draftFromForm(form({ jobs: [{ ...base, did: many }] })).warnings.join(' ')).toMatch(/Cook: keep it to your 12 best lines \(it has 13\)/);
    expect(draftFromForm(form({ skills: Array.from({ length: 61 }, (_, i) => `skill ${i}`).join(', ') })).warnings.join(' ')).toMatch(/Skills: keep it to 60/);
    expect(draftFromForm(form({ education: Array.from({ length: 7 }, (_, i) => `School ${i}`).join('\n') })).warnings.join(' ')).toMatch(/keep it to 6 lines/);
  });

  it('keeps a skill with a list in brackets whole', () => {
    const d = draftFromForm(form({ skills: 'Microsoft Office (Word, Excel), Spanish | Forklift' }));
    expect(d.master.skills[0]!.items).toEqual(['Microsoft Office (Word, Excel)', 'Spanish', 'Forklift']);
  });
});

describe('edit a saved resume on the same form', () => {
  // A resume read from a file: skill groups, a project, a certification, a school line with its date, a year-only date.
  const lines13 = Array.from({ length: 13 }, (_, i) => `- Shipped feature ${i + 1} used by ${i + 2} teams`).join('\n');
  const parsed = () =>
    parseResume(
      textLines(`Sam Park
Austin, TX | sam@example.com | 512-555-0101 | linkedin.com/in/sampark
SUMMARY
Support engineer who likes hard tickets.
SKILLS
Languages: Python, SQL
Tools: Zendesk, Jira (Service Desk, Software)
EXPERIENCE
Support Engineer
Helpdesk Co, Austin, TX | Jan 2021 - Present
${lines13}
- ${'Wrote a very long line about the work. '.repeat(9).trim()}
Barista
Bean Cafe | 2018 - 2020
- Served 200 customers a day
PROJECTS
Status page | github.com/sampark/status
- Built a status page in Python
EDUCATION
State University, B.S. Biology
2019
CERTIFICATIONS
ITIL Foundation Certificate`),
    ).master;

  it('reads back exactly the resume it was filled from: nothing lost, cut or reworded', () => {
    const m = parsed();
    expect(m.experience[0]!.bullets.length).toBe(14);
    expect(m.projects.length).toBe(1);
    expect(m.education[0]).toEqual({ line: 'State University, B.S. Biology', detail: '2019' });
    const d = draftFromEdit(m, formFromMaster(m), new Date('2026-12-01'));
    expect(d.warnings).toEqual([]);
    expect(MasterResumeSchema.safeParse(d.master).success).toBe(true);
    // Ids are the form's own; everything a person can read is the same.
    const text = (x: typeof m) => ({ ...x, experience: x.experience.map((e) => ({ ...e, id: '', bullets: e.bullets.map((b) => b.text) })) });
    expect(text(d.master)).toEqual(text(m));
    expect(d.master.experience[1]).toMatchObject({ start: '2018', end: '2020' });
  });

  it('keeps what the form does not show, and follows each change', () => {
    const m = parsed();
    const f = formFromMaster(m);
    f.phone = '512-555-0199';
    f.jobs[1]!.did = 'Served 200 customers a day\nTrained 3 new baristas';
    f.jobs.push({ title: 'Tutor', company: 'Status page', location: '', start: 'Jun 2017', end: '2018', now: false, did: 'Tutored 5 students in math' });
    f.skills = 'python, Zendesk, Jira (Service Desk, Software), Salesforce';
    f.education = 'State University, B.S. Biology | 2019\nCity College, certificate in IT';
    const d = draftFromEdit(m, f, new Date('2026-12-01'));
    expect(d.warnings).toEqual([]);
    expect(d.master.contact).toEqual({ ...m.contact, phone: '512-555-0199' });
    expect(d.master.contact.linkedin).toBe('linkedin.com/in/sampark');
    expect(d.master.projects).toEqual(m.projects);
    expect(d.master.certifications).toEqual(['ITIL Foundation Certificate']);
    expect(d.master.experience.map((e) => e.title)).toEqual(['Support Engineer', 'Barista', 'Tutor']);
    expect(d.master.experience[1]!.bullets.map((b) => b.text)).toEqual(['Served 200 customers a day', 'Trained 3 new baristas']);
    expect(d.master.experience[2]).toMatchObject({ start: '2017-06', end: '2018' });
    // SQL was taken out and "python" is now spelled as typed. The new skill is not filed under "Languages" or
    // "Tools" (the person never said it was one): it gets a plain group of its own.
    expect(d.master.skills).toEqual([
      { category: 'Languages', items: ['python'] },
      { category: 'Tools', items: ['Zendesk', 'Jira (Service Desk, Software)'] },
      { category: 'Other', items: ['Salesforce'] },
    ]);
    // The school line left alone keeps its date apart; the new one is a line of its own.
    expect(d.master.education).toEqual([{ line: 'State University, B.S. Biology', detail: '2019' }, { line: 'City College, certificate in IT' }]);
    // A job never shares an id with a project (tailoring tells their lines apart by it).
    const ids = [...d.master.experience.map((e) => e.id), ...d.master.projects.map((p) => p.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('leaves room for one more job than the resume has, and still refuses a half-filled one', () => {
    const m = parsed();
    expect(limitsFor(m).jobs).toBe(MAX_JOBS);
    const six = { ...m, experience: Array.from({ length: 6 }, (_, i) => ({ ...m.experience[1]!, id: `job-${i}`, company: `Cafe ${i}` })) };
    expect(limitsFor(six).jobs).toBe(7);
    const f = formFromMaster(six);
    expect(draftFromEdit(six, f).master.experience.length).toBe(6);
    // Every saved job has at least one line (the resume's shape needs it), so one emptied here is asked about, not dropped.
    f.jobs[5]!.did = '';
    expect(draftFromEdit(six, f).warnings.join(' ')).toMatch(/Barista: add at least one thing you did/);
  });

  it('changes the summary the form showed and keeps any other', () => {
    const m = parsed();
    const two = { ...m, summaries: [{ id: 'a', approved: false, text: 'First draft.' }, { id: 'b', approved: true, text: 'Support engineer who likes hard tickets.' }] };
    expect(formFromMaster(two).summary).toBe('Support engineer who likes hard tickets.');
    const d = draftFromEdit(two, { ...formFromMaster(two), summary: 'Support engineer, five years.' });
    expect(d.master.summaries).toEqual([{ id: 'a', approved: false, text: 'First draft.' }, { id: 'b', approved: true, text: 'Support engineer, five years.' }]);
    expect(MasterResumeSchema.safeParse(d.master).success).toBe(true);
    // A resume with no summary gets the one typed.
    const none = { ...m, summaries: [] };
    expect(draftFromEdit(none, { ...formFromMaster(none), summary: 'New here.' }).master.summaries).toEqual([{ id: 'sum-resume', approved: true, text: 'New here.' }]);
  });

  it('a line already on the resume comes back letter for letter, even one that starts with a dash or a star', () => {
    const m = parsed();
    const marked = {
      ...m,
      experience: m.experience.map((e, i) =>
        i === 1
          ? { ...e, bullets: ['-20% ticket backlog in six months', '*Top performer 2022', '– Led a team of 5', 'Kept  two  spaces'].map((text, n) => ({ id: `${e.id}-${n + 1}`, text })) }
          : e,
      ),
      education: [{ line: '- State University, B.S. Biology', detail: '2019' }, { line: '* Night school' }],
      // A bracket the resume never closed must not swallow the skills after it.
      skills: [{ category: 'Tools', items: ['Excel (advanced', 'SQL'] }, { category: 'Other', items: ['Zendesk'] }],
    };
    const same = draftFromEdit(marked, formFromMaster(marked), new Date('2026-12-01'));
    expect(same.warnings).toEqual([]);
    expect(same.master.experience[1]!.bullets.map((b) => b.text)).toEqual(['-20% ticket backlog in six months', '*Top performer 2022', '– Led a team of 5', 'Kept  two  spaces']);
    expect(same.master.education).toEqual(marked.education);
    expect(same.master.skills).toEqual(marked.skills);
    // Only the phone changed: every line is still the same.
    const phone = draftFromEdit(marked, { ...formFromMaster(marked), phone: '512-555-0199' }, new Date('2026-12-01'));
    expect(phone.master.experience).toEqual(same.master.experience);
    // A line typed now with a bullet mark loses only the mark; the saved lines beside it stay as they are.
    const f = formFromMaster(marked);
    f.jobs[1]!.did += '\n- Trained 3 new baristas';
    f.education += '\n• City College, certificate in IT';
    f.skills += ', Jira';
    const more = draftFromEdit(marked, f, new Date('2026-12-01'));
    expect(more.master.experience[1]!.bullets.map((b) => b.text)).toEqual(['-20% ticket backlog in six months', '*Top performer 2022', '– Led a team of 5', 'Kept  two  spaces', 'Trained 3 new baristas']);
    expect(more.master.education).toEqual([...marked.education, { line: 'City College, certificate in IT' }]);
    expect(more.master.skills).toEqual([{ category: 'Tools', items: ['Excel (advanced', 'SQL'] }, { category: 'Other', items: ['Zendesk', 'Jira'] }]);
  });

  it('keeps skills in the order typed, and puts new ones in the only group when there is one', () => {
    const m = parsed();
    const one = { ...m, skills: [{ category: 'Skills', items: ['Cash handling', 'Customer service', 'Spanish'] }] };
    expect(draftFromEdit(one, { ...formFromMaster(one), skills: 'Forklift, Spanish, Cash handling, Customer service' }).master.skills).toEqual([
      { category: 'Skills', items: ['Forklift', 'Spanish', 'Cash handling', 'Customer service'] },
    ]);
    // With named groups, each skill stays in its group, in the order typed.
    const d = draftFromEdit(m, { ...formFromMaster(m), skills: 'Jira (Service Desk, Software), SQL, Zendesk, Python' });
    expect(d.master.skills).toEqual([{ category: 'Languages', items: ['SQL', 'Python'] }, { category: 'Tools', items: ['Jira (Service Desk, Software)', 'Zendesk'] }]);
  });

  it('puts a job added while editing where its dates belong, and leaves the saved jobs in their order', () => {
    const m = parsed(); // Support Engineer (Jan 2021 - Present), then Barista (2018 - 2020)
    const add = (job: Partial<StartResumeInput['jobs'][number]>) => {
      const f = formFromMaster(m);
      f.jobs.push({ title: 'Team Lead', company: 'Helpdesk Co', location: '', start: '', end: '', now: false, did: 'Led 6 agents', ...job });
      const d = draftFromEdit(m, f, new Date('2026-12-01'));
      expect(d.warnings).toEqual([]);
      return d.master.experience.map((e) => e.title);
    };
    expect(add({ start: '2026-06', now: true })).toEqual(['Team Lead', 'Support Engineer', 'Barista']);
    expect(add({ start: '2020-02', end: '2020-12' })).toEqual(['Support Engineer', 'Team Lead', 'Barista']);
    expect(add({ start: '2015', end: '2017' })).toEqual(['Support Engineer', 'Barista', 'Team Lead']);
    // No dates: nothing to place it by, so it stays where it was typed.
    expect(add({})).toEqual(['Support Engineer', 'Barista', 'Team Lead']);
    // Saved jobs are never reordered, whatever their dates say.
    const flipped = { ...m, experience: [m.experience[1]!, m.experience[0]!] };
    expect(draftFromEdit(flipped, formFromMaster(flipped)).master.experience.map((e) => e.title)).toEqual(['Barista', 'Support Engineer']);
  });

  it('says so when a job has a place or dates but no title and no lines, instead of dropping it', () => {
    const m = parsed();
    const f = formFromMaster(m);
    f.jobs.push({ title: '', company: 'Mercy Hospital', location: 'Austin, TX', start: '2026-06', end: '', now: true, did: '' });
    expect(draftFromEdit(m, f).warnings.join(' ')).toMatch(/Mercy Hospital: add the job title and at least one thing you did/);
    // An untouched spare row is still just skipped.
    f.jobs[2] = { title: '', company: '', location: '', start: '', end: '', now: false, did: '' };
    expect(draftFromEdit(m, f).warnings).toEqual([]);
  });

  it('removing every skill removes the skills; a first skill starts a group', () => {
    const m = parsed();
    expect(draftFromEdit(m, { ...formFromMaster(m), skills: '' }).master.skills).toEqual([]);
    const none = { ...m, skills: [] };
    expect(draftFromEdit(none, { ...formFromMaster(none), skills: 'Excel' }).master.skills).toEqual([{ category: 'Skills', items: ['Excel'] }]);
  });
});

