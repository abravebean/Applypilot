import { describe, expect, it } from 'vitest';
import { headingOf } from '../src/onboard/headings.ts';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';

const read = (experience: string, education: string, skills: string, extra = '') =>
  parseResume(textLines(`Maya Example\nReno, NV | 775-555-0142 | maya@example.com\n\n${experience}\nServer, Corner Grill, Mesa, AZ\nMay 2018 – Present\n• Served 12 tables a night\n• Trained 3 new hires${extra}\n\n${education}\nReno High School, Diploma, 2015\n\n${skills}\nCash handling, POS`)).master;
const shape = (m: ReturnType<typeof read>) => [m.experience.map((e) => [e.title, e.company, e.bullets.length]), m.education.map((e) => e.line), m.skills.flatMap((s) => s.items), m.summaries.map((s) => s.text).join('')];
const RIGHT = [[['Server', 'Corner Grill', 2]], ['Reno High School, Diploma, 2015'], ['Cash handling', 'POS'], ''];

describe('headings with marks around them', () => {
  it.each(['X', '~ X ~', '** X **', '[ X ]', '--- X ---', '*X*', '• X', '❖ X', '■ X ■', '| X |', '<X>', '— X —', '//X', '➤ X:'])('%s', (look) => {
    const as = (s: string) => look.replace('X', s);
    expect(shape(read(as('Experience'), as('Education'), as('Skills')))).toEqual(RIGHT);
    expect(shape(read(as('WORK HISTORY'), as('EDUCATION'), as('KEY SKILLS')))).toEqual(RIGHT);
  });

  it('a point that is only a word stays a point', () => {
    const m = read('Experience', 'Education', 'Skills', '\n• Education\n• Leadership');
    expect(m.experience[0]!.bullets.map((b) => b.text)).toEqual(['Served 12 tables a night', 'Trained 3 new hires', 'Education', 'Leadership']);
    expect(m.education).toHaveLength(1);
  });

  it('other words for the usual sections', () => {
    const words = { experience: ['Work Experiences', 'Employment Record', 'Professional Career'], education: ['Educational Qualifications', 'Academic Details', 'Schools Attended', 'Education History'], skills: ['Skill Set', 'Tech Stack'], summary: ['Objectives', 'Job Objective'], other: ['Declaration'] };
    for (const [kind, all] of Object.entries(words)) for (const w of all) expect([w, headingOf({ text: w }), headingOf({ text: w.toUpperCase() })]).toEqual([w, kind, kind]);
    expect(headingOf({ text: 'Set goals' })).toBeNull();
  });
});
