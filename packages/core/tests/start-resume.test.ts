import { describe, expect, it } from 'vitest';
import { MasterResumeSchema } from '../src/config/schema.ts';
import { draftFromForm, type StartResumeInput } from '../src/onboard/start-resume.ts';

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
