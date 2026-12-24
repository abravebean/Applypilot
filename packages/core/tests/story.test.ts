import { describe, expect, it } from 'vitest';
import { NO_PARTS, readStories, STORY_LENGTHS, STORY_TOPICS, storyChoices, storyTopic, writeStory } from '../src/tailoring/story.ts';
import { storyLines } from '../src/tailoring/story-lines.ts';

const bullets = (...lines: string[]) => lines.map((text) => ({ text }));
const resume = {
  experience: [
    {
      title: 'Charge Nurse',
      company: 'Hope Hospital',
      bullets: bullets('Trained 6 new nurses on the night shift.', 'Reduced medication errors by 20% with a double-check step', 'Cared for up to 5 patients per shift', 'Patient care and charting', 'Responsible for restocking supplies on time'),
    },
  ],
  projects: [{ name: 'Clinic Scheduler', bullets: bullets('Fixed a booking bug that hid open slots') }],
};
const lines = (id: string, job?: Parameters<typeof storyLines>[2]) => storyLines(resume, storyTopic(id)!, job).map((l) => l.text);

describe('storyLines', () => {
  it('offers only the person’s own lines that fit the question, with at most "I" or "I was" in front', () => {
    expect(lines('lead')).toEqual(['I trained 6 new nurses on the night shift']);
    expect(lines('problem')).toEqual(['I fixed a booking bug that hid open slots']);
    expect(lines('pressure')).toContain('I was responsible for restocking supplies on time');
    // No verb to start from.
    expect(lines('customer')).toEqual(['I cared for up to 5 patients per shift']);
  });
  it('offers none for what a resume doesn’t tell', () => {
    expect(lines('conflict')).toEqual([]);
    expect(lines('failure')).toEqual([]);
  });
  it.each([
    ['problem', 'Fixed income reporting for a trading desk'],
    ['better', 'Cut produce and prepared deli trays'],
    ['better', 'Saved files to the shared drive'],
    ['lead', 'Led to a 10% drop in returns'],
    ['pressure', 'Balanced the drawer daily'],
  ])('does not read %s into "%s"', (id, line) => {
    expect(storyLines({ experience: [{ title: 'Clerk', company: 'Acme', bullets: bullets(line) }], projects: [] }, storyTopic(id)!)).toEqual([]);
  });
  it('puts a line that says how it ended first', () => {
    expect(lines('mistake')[0]).toBe('I reduced medication errors by 20% with a double-check step');
  });
  it('never offers a line that isn’t on the resume', () => {
    const own = [...resume.experience, ...resume.projects].flatMap((r) => r.bullets.map((b) => b.text.toLowerCase().replace(/\.$/, '')));
    for (const t of STORY_TOPICS) for (const l of storyLines(resume, t)) expect(own).toContain(l.text.replace(/^I (was )?/, '').toLowerCase());
  });
});

describe('writeStory', () => {
  const from = storyLines(resume, storyTopic('lead')!)[0]!;
  const start = { ...NO_PARTS, did: from.text };

  it('leaves a marked blank for everything the resume doesn’t say', () => {
    const s = writeStory(start, 'medium', from);
    expect(s.text).toBe('This was at Hope Hospital, in my job as Charge Nurse. [what was going on] I trained 6 new nurses on the night shift. [how it turned out]');
    expect(s.blanks).toBe(2);
    expect(writeStory(start, 'long', from).blanks).toBe(4);
  });
  it('tells it short, medium and long from the person’s own words', () => {
    const parts = { ...start, before: 'we were short of staff', hard: 'Nobody had time to teach!', after: 'all six stayed', learned: 'Small steps work best.' };
    const [short, medium, long] = STORY_LENGTHS.map((l) => writeStory(parts, l, from));
    expect(short!.text).toBe('At Hope Hospital, I trained 6 new nurses on the night shift. All six stayed.');
    expect(medium!.text).toBe('This was at Hope Hospital, in my job as Charge Nurse. We were short of staff. I trained 6 new nurses on the night shift. All six stayed.');
    expect(long!.text).toContain('Nobody had time to teach! I trained');
    expect(long!.text.endsWith('All six stayed. Small steps work best.')).toBe(true);
    expect([short, medium, long].map((s) => s!.blanks)).toEqual([0, 0, 0]);
  });
  it('asks for no ending in the short one when the line says how it ended', () => {
    expect(writeStory({ ...NO_PARTS, did: 'I reduced medication errors by 20%' }, 'short', from)).toMatchObject({ text: 'At Hope Hospital, I reduced medication errors by 20%.', blanks: 0 });
  });
  it('works for a story that is on no resume', () => {
    expect(writeStory({ ...NO_PARTS, did: 'I called the customer back', after: 'She stayed with us' }, 'short').text).toBe('I called the customer back. She stayed with us.');
    expect(writeStory(NO_PARTS, 'short').text).toBe('[what you did] [how it turned out]');
  });
});

describe('readStories', () => {
  it('drops what is broken, unknown or repeated and repairs missing parts', () => {
    const ok = { topic: 'team', line: '', at: '', scene: '', parts: { ...NO_PARTS, did: 'I helped' } };
    expect(readStories([null, 3, { topic: 'nope' }, ok, { ...ok, line: 'again' }, { topic: 'lead', parts: { did: 4 } }])).toEqual([ok, { topic: 'lead', line: '', at: '', scene: '', parts: NO_PARTS }]);
    expect(readStories('x')).toEqual([]);
  });
});

describe('storyChoices', () => {
  const told = (topic: string, did: string, more: Partial<typeof NO_PARTS> = {}) => ({ topic, line: '', at: '', scene: '', parts: { ...NO_PARTS, did, ...more } });
  const customer = told('customer', 'I called her back', { before: 'A customer was upset', after: 'She stayed' });
  const team = told('team', 'I ran the schedule', { before: 'We were five', after: 'We finished early' });

  it('offers one finished story in each finished length', () => {
    const got = storyChoices('Tell us about a time when you helped a difficult customer. *', [customer, team]);
    expect(got).toEqual([
      { value: 'I called her back. She stayed.', why: 'Your story: you helped a customer or patient (short)' },
      { value: 'A customer was upset. I called her back. She stayed.', why: 'Your story: you helped a customer or patient (medium)' },
    ]);
  });
  it('never offers a story with a blank left, or for a question about something else', () => {
    expect(storyChoices('Describe a time you worked on a team', [told('team', 'I ran the schedule')])).toEqual([]);
    expect(storyChoices('Describe a time you worked on a team', [customer])).toEqual([]);
    expect(storyChoices('Tell us about a time you surprised yourself', [customer, team])).toEqual([]);
    expect(storyChoices('How many customers did your team serve?', [customer, team])).toEqual([]);
  });
  it('gives a disagreement only a story told for it', () => {
    const q = 'Describe a situation where you disagreed with someone on your team';
    expect(storyChoices(q, [team])).toEqual([]);
    expect(storyChoices(q, [team, told('conflict', 'I asked why', { after: 'We agreed' })]).map((c) => c.value)).toEqual(['I asked why. We agreed.']);
  });
  it('offers each story once when a question is about two things', () => {
    expect(storyChoices('Give an example of a time you worked with a team to help a customer', [customer, team]).map((c) => c.why)).toEqual([
      'Your story: you helped a customer or patient (medium)',
      'Your story: you worked with a team (medium)',
    ]);
  });
});
