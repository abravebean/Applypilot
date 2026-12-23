import { describe, expect, it } from 'vitest';
import { postingHtml, postingParts } from '../src/posting-text.ts';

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
