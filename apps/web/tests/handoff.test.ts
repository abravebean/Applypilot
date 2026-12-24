import { describe, expect, it } from 'vitest';
import { HANDOFF_MOST, handoffHash, readHandoff } from '../src/handoff.ts';

describe('saved jobs in a link', () => {
  it('reads back what it wrote, in order and once each', () => {
    expect(readHandoff(handoffHash(['f6g7h8i9j0', 'a1b2c3d4e5', 'f6g7h8i9j0']))).toEqual(['f6g7h8i9j0', 'a1b2c3d4e5']);
  });
  it('has nothing to send for an empty list', () => expect(handoffHash([])).toBe(''));
  it('drops anything that is not a job id, and ignores other addresses', () => {
    expect(readHandoff('#jobs=a1b2c3d4e5-<img src=x>-__proto__-x-%20')).toEqual(['a1b2c3d4e5']);
    for (const h of ['', '#', '#prep', '#jobs=', 'jobs=a1b2c3d4e5']) expect(readHandoff(h)).toEqual([]);
  });
  it('stays short enough to text', () => {
    const ids = Array.from({ length: 500 }, (_, i) => `job${String(i).padStart(7, '0')}`);
    expect(readHandoff(handoffHash(ids))).toEqual(ids.slice(0, HANDOFF_MOST));
    expect(handoffHash(ids).length).toBeLessThan(2300);
  });
});
