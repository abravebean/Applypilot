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
  it('leaves unreadable postings null, never guessing', () => {
    expect(level('Requirements:\n- Degree required.')).toBeNull();
    expect(level("Requirements:\n- Bachelor's degree or equivalent experience.")).toBeNull();
    expect(level("Requirements:\n- Master's degree preferred.")).toBeNull();
    expect(level('Requirements:\n- 3 years of SQL')).toBeNull();
    expect(level('Requirements:\n- Master new tools quickly.')).toBeNull();
  });
});
