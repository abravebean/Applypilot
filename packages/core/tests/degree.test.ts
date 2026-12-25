import { describe, expect, it } from 'vitest';
import { requiredDegree } from '../src/ranking/blockers.ts';
import { classifyLines } from '../src/ranking/sections.ts';

const level = (t: string) => requiredDegree(classifyLines(t));

describe('requiredDegree', () => {
  it('reads the level a posting requires', () => {
    expect(level('Requirements:\n- Associate degree in nursing required.')).toBe(1);
    expect(level("Requirements:\n- Bachelor's degree in Education required.")).toBe(2);
    expect(level("Requirements:\n- Master's degree in Statistics.")).toBe(3);
    expect(level('Requirements:\n- PhD in Chemistry.')).toBe(4);
  });
  it('takes the lowest level when several are named', () => {
    expect(level("Requirements:\n- Bachelor's or Master's degree in a related field.")).toBe(2);
  });
  it("doesn't call a master's a must where a bachelor's, or a bachelor's and years of work, will do", () => {
    expect(level("Requirements:\n- Bachelor's degree in Statistics, or equivalent experience.\n- Master's degree in Statistics.")).toBeNull();
    expect(level("Requirements:\n- Master's degree in Economics.\n- Bachelor's degree and 3 years of modeling will be accepted in lieu of a master's.")).toBeNull();
    expect(level('Led by Dana Smith, MD, PhD, the lab studies sleep.\nRequirements:\n- Two years of lab work.')).toBeNull();
    expect(level("Requirements:\n- Master's degree in social work.\nThe University offers bachelor's degrees in more than 200 areas.")).toBe(3);
  });
  it('leaves unreadable postings null, never guessing', () => {
    expect(level('Requirements:\n- Degree required.')).toBeNull();
    expect(level("Requirements:\n- Bachelor's degree or equivalent experience.")).toBeNull();
    expect(level("Requirements:\n- Master's degree preferred.")).toBeNull();
    expect(level('Requirements:\n- 3 years of SQL')).toBeNull();
    expect(level('Requirements:\n- Master new tools quickly.')).toBeNull();
  });
});
