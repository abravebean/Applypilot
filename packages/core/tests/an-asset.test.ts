import { describe, expect, it } from 'vitest';
import { extractYearsRequired } from '../src/discovery/normalize.ts';
import { findBlockers } from '../src/ranking/blockers.ts';
import { classifyLines } from '../src/ranking/sections.ts';

describe('what a posting calls an asset is not asked for', () => {
  const years = (line: string) => extractYearsRequired(`Requirements:\n- ${line}`);
  it.each([
    '1 year of customer service experience is considered an asset',
    '2 years of work experience in HVAC, home remodeling, or construction is helpful.',
    '3+ years of experience in a similar role would be a strong asset',
  ])('%s', (line) => expect(years(line)).toBeNull());
  it.each([
    ['3+ years of device sales experience (ophthalmic experience is beneficial).', 3],
    ['3-5 years of prior asset protection management experience', 3],
    ['3 years of experience practicing law in-house at an asset manager.', 3],
    ['2 years of sales experience required. Spanish is an asset.', 2],
  ])('%s', (line, n) => expect(years(line)).toBe(n));
});

describe('a clearance that is named but not asked for', () => {
  const note = (line: string) => findBlockers(classifyLines(`Requirements:\n- ${line}`), { requiresSponsorship: false }).some((b) => b.kind === 'clearance');
  it('is no note', () => expect(note('Security clearance or access with polygraph is not required to be eligible for this position.')).toBe(false));
  it('is one when only something else is not required', () => expect(note('Active Secret clearance required; a degree is not required.')).toBe(true));
});
