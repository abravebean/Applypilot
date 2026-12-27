import { describe, expect, it } from 'vitest';
import { postingHtml, postingParts, shortParagraphs } from '../src/posting-text.ts';

const story = 'Acme is a leading maker of honey. Founded in 1990, we are proud of our bees. '.repeat(12).trim();
const POSTING = [
  'About Acme', story, 'About the role', 'We are looking for a beekeeper to join our team in Reno.',
  'What You’ll Do:', ...Array.from({ length: 24 }, (_, i) => `- Look after hive number ${i + 1} and write down how the bees are doing this week`),
  'Requirements', '- 2+ years of beekeeping', '- A driver’s license', 'Nice to have', '- Spanish', 'What we offer', '- Free honey', '- Health insurance',
].join('\n');

describe('what a job page shows of a posting', () => {
  it('leaves out the company story and the perks, and always has room for what the job asks for', () => {
    const parts = postingParts(POSTING, 'Acme');
    expect(parts.map((s) => s.heading)).toEqual(['About the role', 'What You’ll Do', 'Requirements', 'Nice to have']);
    expect(parts[1]!.cut).toBe(true);
    expect(parts[2]!.lines.map((l) => l.text)).toEqual(['2+ years of beekeeping', 'A driver’s license']);
    expect(JSON.stringify(parts)).not.toMatch(/leading maker|Free honey/);
  });

  it('every line is the posting’s own', () => {
    for (const s of postingParts(POSTING, 'Acme')) for (const l of s.lines) expect(POSTING).toContain(l.text);
  });

  it('keeps room for what is asked under a heading of the employer\u2019s own, and for the checks a person has to pass', () => {
    const duties = Array.from({ length: 30 }, (_, i) => `- Answer the phone for customer ${i + 1} and write down what they say about the honey`).join('\n');
    const parts = postingParts(`In the shop\n${duties}\nYou might thrive in this role if you:\n- Have 2 years of sales experience\n- Must pass a background check and drug screen\n- Know your bees`);
    expect(parts.map((s) => s.context)).toEqual(['other', 'required']);
    expect(parts[1]!.lines).toHaveLength(3);
    // A sentence that brings in the list stays a sentence.
    const said = 'We want energetic, dependable, passionate people who are at least 18 years old today and have:';
    const [, asks] = postingParts(`In the shop\n${duties}\n${said}\n- Experience leading a classroom\n- The ability to meet state rules`);
    expect([asks!.heading, asks!.context, asks!.lines[0]!.text]).toEqual(['', 'required', said]);
  });

  it('a heading that is not asks ends a list taken for asks, and lifting makes room for the skills', () => {
    const duties = Array.from({ length: 5 }, (_, i) => `- Weld the pipe for line ${i} from a drawing and check it with a gauge before it leaves`).join('\n');
    const text = `In the shop\n${duties}\nYou might thrive here if\n- You have 3 years of welding\n- You are able to read a drawing\nImprovement Activities\n- Collects data for the yearly review`;
    expect(postingParts(text).map((s) => [s.heading, s.context])).toEqual([['In the shop', 'other'], ['You might thrive here if', 'required'], ['Improvement Activities', 'other']]);
    const lift = 'Must be able, with or without reasonable accommodation, to lift 50 pounds';
    const skill = (n: number) => `- Knowledge of ${`welding method number ${n} and `.repeat(5)}tools`;
    const asks = (n: number) => postingParts(`Requirements\n- ${lift}\n${Array.from({ length: n }, (_, i) => skill(i)).join('\n')}\nDuties\n${duties}`).flatMap((s) => s.lines.map((l) => l.text));
    expect([asks(1).includes(lift), asks(9).includes(lift)]).toEqual([true, false]);
  });

  it('leaves out the stock sentences that say nothing of this job, and keeps the ones beside them', () => {
    const more = ['pipe', 'steel', 'aluminum', 'cast iron'].map((x) => `Weld ${x} from a drawing, check it with a gauge, and write down what you measured for the next shift`);
    const text = [
      'Requirements',
      'To perform this job successfully, an individual must be able to perform each essential duty satisfactorily. The requirements listed below are representative of the knowledge, skill and/or ability required.',
      '- Two years of welding',
      'The physical demands described here are representative of those that must be met by an employee. You will lift 50 pounds.',
      'This job description is not intended to be all-inclusive.',
      '- The above statements are intended to describe the general nature of the work.',
      '- These declarations are not intended to be an “all-inclusive” list of the duties. They are intended only to describe the general nature of the job.',
      '- This job needs a steady hand',
      ...more.map((l) => `- ${l}`),
    ].join('\n');
    expect(postingParts(text)[0]!.lines.map((l) => l.text)).toEqual(['Two years of welding', 'You will lift 50 pounds.', 'This job needs a steady hand', ...more]);
  });

  it('draws headings and lists, says where it was cut, and escapes what the posting says', () => {
    const html = postingHtml(POSTING.replace('beekeeping', '<img src=x onerror=alert(1)>'), 'Acme');
    expect(html).toMatch(/^<p>We are looking for a beekeeper/); // the page already has an "About the role" heading
    expect(html).toContain('<h3>Requirements</h3><ul><li>2+ years of &lt;img src=x onerror=alert(1)&gt;</li>');
    expect(html).toMatch(/ …<\/li><\/ul><h3>Requirements/);
  });

  it('a subheading stays in its section; one after the perks starts a new one', () => {
    const parts = postingParts('Requirements\n- 2 years of sales\nTechnical Skills\n- Excel\nBenefits\n- 401(k)\nDaily Work\n- Call customers all day and write down what they say');
    expect(parts.map((s) => [s.heading, s.context])).toEqual([['Requirements', 'required'], ['Technical Skills', 'required'], ['Daily Work', 'other']]);
  });

  it('a posting with no headings, or one the rules can’t read, is shown from the top', () => {
    expect(postingHtml('Pack boxes.\n\nStart Monday.')).toBe('<p>Pack boxes.</p><p>Start Monday.</p>');
    const perks = `Why Acme\n- ${'We pay well and we have fun together every single day of the week. '.repeat(6).trim()}\nBenefits\n- Health insurance for you`;
    expect(postingHtml(perks, 'Acme')).toContain('We pay well');
    const long = 'A very long sentence with no end '.repeat(100);
    expect(postingHtml(long).length).toBeLessThan(1450);
  });
});

it('shows how an endless sentence starts when nothing else says what the job is', () => {
  const endless = `Assists management with the supervision of associates ${'by assigning duties and communicating goals and feedback '.repeat(80)}`.trim();
  expect(postingHtml(`Job type: full time\nWhat you'll do\n${endless}`)).toMatch(/<h3>What you&#39;ll do<\/h3><p>Assists management with the supervision of associates by .{400,} …<\/p>$/);
});

describe('a paragraph too long for a phone', () => {
  const duties = 'You will greet every guest at the front desk of our hotel. Dr. Lee, our owner, asks that you answer the phone within three rings, day and night. You will also keep the lobby clean and the coffee fresh for early travelers. Guests ask about the U.S. Open each summer, so knowing the area well helps a lot. On weekends you will help with breakfast, set the tables and count the cash drawer with the manager on duty. Bring good shoes.';

  it('is shown as a few short ones, in the same words', () => {
    const parts = shortParagraphs(duties);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.join(' ')).toBe(duties);
    expect(Math.max(...parts.map((x) => x.length))).toBeLessThan(400);
    expect(parts.some((x) => x.endsWith('Dr.') || x.endsWith('U.S.') || x === 'Bring good shoes.')).toBe(false);
    expect(postingHtml(duties).match(/<p>/g)).toHaveLength(parts.length);
  });

  it('stays whole when it is short, or one endless sentence', () => {
    expect(shortParagraphs('Pack boxes. Start Monday.')).toEqual(['Pack boxes. Start Monday.']);
    const endless = 'and lift boxes '.repeat(40);
    expect(shortParagraphs(endless).join(' ')).toBe(endless.trim());
  });
});

describe("fields of the employer's own hiring system", () => {
  const page = (line: string) => postingHtml(`About the role\nYou will greet guests at the front desk and answer the phone.\nRequirements\n- Two years at a front desk\n- ${line}`);
  it.each(['Is this position grant-funded?: No', 'Shift: Level 5', 'Hiring Range Minimum and Maximum Per Period: null', 'Alternative Work Schedule (AWS): H - 8/40 Clock Schedule', 'Additional Information: * based on job, location, and more', 'Cost Center: 701806', 'Pay Range: $null-$null'])('are left out: %s', (line) => {
    expect(page(line)).not.toContain(line.slice(0, 12));
    expect(page(line)).toContain('greet guests');
  });
  it.each(['Shift: Second Shift', 'Travel Required: No', 'Work From Home: No', 'Experience: None', 'Additional Information: Bring your own knives'])('what a visitor can use stays: %s', (line) => expect(page(line)).toContain(line));
});
