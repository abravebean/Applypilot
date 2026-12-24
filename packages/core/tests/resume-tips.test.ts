import { describe, expect, it } from 'vitest';
import { resumeTips } from '../src/onboard/resume-tips.ts';
import { draftFromForm, type StartJob, type StartResumeInput } from '../src/onboard/start-resume.ts';

const job = (over: Partial<StartJob> = {}): StartJob => ({
  title: 'Cashier',
  company: 'Corner Mart',
  location: 'Tulsa, OK',
  start: '2022-03',
  end: '',
  now: true,
  did: 'Handled the register for 300 customers a day\nTrained 4 new cashiers\nCounted the drawer at close every night',
  ...over,
});
const resume = (over: Partial<StartResumeInput> = {}) =>
  draftFromForm({
    name: 'Jordan Reyes',
    email: 'jordan@example.com',
    phone: '555-0100',
    location: 'Tulsa, OK',
    summary: 'Friendly cashier who likes busy shifts.',
    jobs: [job()],
    education: 'Central High School, diploma, 2021',
    skills: 'Cash handling, customer service',
    ...over,
  }).master;
const rules = (over: Partial<StartResumeInput> = {}) => resumeTips(resume(over)).map((t) => t.rule);

describe('resume checkup', () => {
  it('has nothing to say about a complete resume', () => {
    expect(resumeTips(resume())).toEqual([]);
  });

  it('names what is missing, most important first, and where to fix it', () => {
    const tips = resumeTips(resume({ name: '', email: '', phone: '', location: '', summary: '', skills: '', jobs: [job({ start: '', now: false })] }));
    expect(tips.map((t) => [t.rule, t.field])).toEqual([
      ['name', 'name'],
      ['email', 'email'],
      ['phone', 'phone'],
      ['dates', 'dates:0'],
      ['skills', 'skills'],
      ['summary', 'summary'],
      ['location', 'location'],
    ]);
    expect(tips[3]!.text).toBe('Cashier at Corner Mart: add when you worked there.');
  });

  it('catches an unfinished email, and counts jobs without dates together', () => {
    const [tip] = resumeTips(resume({ email: 'jordan@example' }));
    expect(tip).toMatchObject({ rule: 'email', line: 'jordan@example' });
    const two = resumeTips(resume({ jobs: [job({ start: '' }), job({ title: 'Stocker', start: '2020', end: '', now: false })] }));
    expect(two.find((t) => t.rule === 'dates')).toMatchObject({ text: 'Add when you worked at 2 of your jobs.', field: 'dates:0' });
  });

  it('points at the person’s own line, word for word, once, under the first rule it breaks', () => {
    const did = ['Stocking', 'Responsible for the register', 'I trained 4 new cashiers', 'my duties included closing', 'Helped with inventory counts', 'Worked on the floor reset', `Kept ${'the shelves full and '.repeat(12)}tidy`].join('\n');
    const tips = resumeTips(resume({ jobs: [job({ did })] }));
    expect(tips.map((t) => [t.rule, t.line, t.more])).toEqual([
      ['short', 'Stocking', undefined],
      ['opener', 'Responsible for the register', 1],
      // "Helped with…" is an honest opener, so it is not flagged as one; it is simply the first line with no number.
      ['numbers', 'Helped with inventory counts', undefined],
      ['pronoun', 'I trained 4 new cashiers', undefined],
      ['long', expect.stringMatching(/^Kept the shelves full/), undefined],
    ]);
    expect(tips.every((t) => t.field === 'job:0')).toBe(true);
  });

  it('does not mistake ordinary lines for weak ones', () => {
    const did = ['Helped customers find the right size', 'Worked the register on weekends for 2 years', 'IT support for 40 staff', 'I-9 checks for 12 new hires', 'In charge at close: counted 3 drawers'].join('\n');
    expect(rules({ jobs: [job({ did })] })).toEqual([]);
  });

  it('never nudges an honest line toward saying more than is true', () => {
    // "Assisted with" and "helped with" are the truth of the work: asking to drop them would be asking to overstate.
    // A line that already gives a number is concrete, whatever word it starts with.
    const honest = [
      'Assisted with 12 surgeries a week as first scrub',
      'Helped with onboarding for 30 new hires',
      'Assisted with patient intake and discharge',
      'In charge of a $2M supply budget and a team of 14',
      'Worked on a team of 5 to redesign checkout, cutting drop-off 12%',
      'Responsible for 14 accounts worth $2M a year',
      // A product name that starts with "My", and a credential in two words.
      'My Health Online portal support for 200 patients',
      'Forklift certified',
      'Licensed electrician',
    ].join('\n');
    expect(resumeTips(resume({ jobs: [job({ did: honest })] })).filter((t) => t.line)).toEqual([]);
    // The duty-list openers are still pointed out, and so is a line written about "I" or "my".
    const weak = ['Responsible for opening and closing the store', 'Duties included stocking shelves', 'Tasked with inventory', 'i trained new cashiers', 'My job was to greet customers'].join('\n');
    expect(resumeTips(resume({ jobs: [job({ did: weak })] })).map((t) => [t.rule, t.line, t.more]).filter(([r]) => r === 'opener' || r === 'pronoun')).toEqual([
      ['opener', 'Responsible for opening and closing the store', 2],
      ['pronoun', 'i trained new cashiers', 1],
    ]);
  });

  it('asks for numbers only when almost no line has one, on a line that is otherwise fine', () => {
    const none = 'Ran the register\nStocked the shelves every morning\nCleaned the store at close\nHelped customers find products';
    const tip = resumeTips(resume({ jobs: [job({ did: none })] })).find((t) => t.rule === 'numbers');
    expect(tip).toMatchObject({ line: 'Ran the register', text: 'Add a number where you can: how many, how much or how often.' });
    expect(rules({ jobs: [job({ did: `${none}\nServed 200 customers a day\nTrained two new cashiers` })] })).not.toContain('numbers');
    // Two lines are too few to judge.
    expect(rules({ jobs: [job({ did: 'Ran the register\nStocked the shelves every morning' })] })).toEqual([]);
  });

  it('flags a most recent job with one line, a long sentence about you, and one first word used over and over', () => {
    expect(resumeTips(resume({ jobs: [job({ did: 'Handled the register for 300 customers a day' })] }))[0]).toMatchObject({ rule: 'thin', field: 'job:0', text: 'Cashier at Corner Mart: add one or two more things you did.' });
    expect(rules({ summary: 'I like work. '.repeat(40) })).toEqual(['summary']);
    const did = 'Managed the register for 300 customers a day\nManaged 4 new cashiers\nManaged the drawer count at close\nOpened the store at 6';
    expect(resumeTips(resume({ jobs: [job({ did })] }))).toEqual([{ rule: 'repeat', text: '3 lines start with “Managed”. Change a few of them.', field: 'job:0' }]);
  });

  it('checks every job and says which one to open', () => {
    const tips = resumeTips(resume({ jobs: [job(), job({ title: 'Stocker', company: 'Big Box', start: '2020', end: '2021', now: false, did: 'Responsible for the back room\nUnloaded 2 trucks a week' })] }));
    expect(tips).toEqual([{ rule: 'opener', text: 'Start with what you did, not with your duties.', line: 'Responsible for the back room', field: 'job:1' }]);
  });

  it('names a tool their job lines mention and their skills list leaves out, in their own words', () => {
    const did = 'Tracked 40 orders a day in MS Excel\nLogged 12 calls an hour in Salesforce\nTrained 4 new cashiers';
    expect(resumeTips(resume({ jobs: [job({ did })] }))).toEqual([
      { rule: 'unlisted', text: 'Your jobs mention MS Excel and Salesforce, but your skills list doesn’t.', field: 'skills', add: ['MS Excel', 'Salesforce'] },
    ]);
    // Listed under any name it goes by, or no skills list at all.
    expect(rules({ jobs: [job({ did })], skills: 'Microsoft Excel, Salesforce CRM' })).toEqual([]);
    expect(resumeTips(resume({ jobs: [job({ did })], skills: '' }))).toEqual([{ rule: 'skills', text: 'Add your skills. Your jobs mention MS Excel and Salesforce.', field: 'skills', add: ['MS Excel', 'Salesforce'] }]);
    // Teaching a class isn't holding the license, so only tools are named.
    expect(rules({ jobs: [job({ did: 'Taught 12 CPR classes\nScheduled 9 forklift certification tests\nTrained 4 new cashiers' })] })).toEqual([]);
  });

  it('points at a common misspelling, and leaves right words and names alone', () => {
    const [tip, ...rest] = resumeTips(resume({ jobs: [job({ title: 'Store Manger', did: 'Recieved 30 deliveries a week\nTrained 4 new cashiers\nCounted 2 drawers' })] }));
    expect(tip).toEqual({ rule: 'spelling', text: 'Check the spelling: “Manger” is usually “Manager”.', line: 'Store Manger', more: 1, field: 'title-0' });
    expect(rest).toEqual([]);
    const fine = 'Sewed 40 pieces as costumer for the theatre\nRan the garde manger station for 90 covers\nAsistente para 3 gerentes, atención profesional';
    expect(rules({ jobs: [job({ did: fine })] })).toEqual([]);
  });

  it('asks for a number in the newest job even when older ones have them, and for a line under a job that has none', () => {
    const now = job({ did: 'Ran the register\nStocked the shelves every morning\nHelped customers find products' });
    const old = job({ title: 'Stocker', company: 'Big Box', start: '2020', end: '2021', now: false, did: 'Unloaded 2 trucks a week\nStocked 30 aisles' });
    expect(resumeTips(resume({ jobs: [now, old] }))).toEqual([expect.objectContaining({ rule: 'numbers', line: 'Ran the register', field: 'job:0' })]);
    const m = resume({ jobs: [job(), old] });
    m.experience[1]!.bullets = [];
    expect(resumeTips(m)).toEqual([{ rule: 'thin', text: 'Stocker at Big Box: add one thing you did there.', field: 'job:1' }]);
  });
});
