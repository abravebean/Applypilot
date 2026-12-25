import { expect, it } from 'vitest';
import { packText, withoutNotices } from '../src/pack-text.ts';

const WORK = 'Stock shelves and help customers.\n- Must be able to lift 50 pounds with or without reasonable accommodation.';

it('leaves the legal notices out of a job\'s file, and keeps what sits beside them', () => {
  const eeo = 'Acme is an equal opportunity employer. All qualified applicants will receive consideration for employment without regard to race, color, religion, sex or national origin.';
  expect(withoutNotices(`${WORK}\n${eeo}`)).toBe(WORK);
  expect(withoutNotices(`${WORK}\n${eeo} We work four days a week.`)).toBe(`${WORK}\nWe work four days a week.`);
  expect(withoutNotices('If you need a reasonable accommodation to complete the application because of a disability, write to us.')).toBe('');
});

it('keeps a sentence that also says something about this job', () => {
  for (const s of [
    'Acme is an equal opportunity employer, and employment here depends on a background check and drug screen.',
    'We hire without regard to race, color or religion; you must be a US citizen for this clearance.',
    'Equal employment opportunity laws let us hire applicants with a criminal record.',
    'You will teach a class on age and gender in sport.',
    WORK,
  ])
    expect(withoutNotices(s)).toBe(s);
});

it('keeps the first part of a long posting abroad, ended at a line', () => {
  const long = Array.from({ length: 100 }, (_, i) => `- Task ${i}: write, test and ship the code your team needs.`).join('\n');
  expect(packText(long, false)).toBe(long);
  const cut = packText(long, true);
  expect(cut.length).toBeLessThanOrEqual(2000);
  expect(cut.length).toBeGreaterThan(1900);
  expect(long.startsWith(`${cut}\n`)).toBe(true);
  expect(packText(WORK, true)).toBe(WORK);
});
