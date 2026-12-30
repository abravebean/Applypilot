import { describe, expect, it } from 'vitest';
import { sameTexts, startOf, wholeJob, type MayShare, type Texts } from '../src/same-text.ts';

const LONG = Array.from({ length: 40 }, (_, i) => `Line ${i} of what the work is like at this place.`).join('\n');
const job = (id: string, more: Partial<Texts> = {}): Texts => ({ id, board: 'greenhouse:acme', title: 'Line Cook', description: LONG, firstSeen: '2026-12-20', ...more });
const home = () => false;

describe('a text said under many jobs', () => {
  it('stays whole under the job listed first', () => {
    expect([...sameTexts([job('c'), job('b', { firstSeen: '2026-12-10' }), job('a')], home)]).toEqual([['c', 'b'], ['a', 'b']]);
    expect([...sameTexts([job('c'), job('a')], home)]).toEqual([['c', 'a']]);
  });

  it('is not shared between employers, between jobs here and abroad, or when it is short', () => {
    expect(sameTexts([job('a'), job('b', { board: 'lever:other' })], home).size).toBe(0);
    expect(sameTexts([job('a'), job('b')], (id) => id === 'b').size).toBe(0);
    expect(sameTexts([job('a', { description: 'Short.' }), job('b', { description: 'Short.' })], home).size).toBe(0);
  });

  it('is whole under every title Auto-Apply-Bot opens', () => {
    expect([...sameTexts([job('a'), job('b', { title: 'QA Analyst' }), job('c', { title: 'Software Tester' }), job('d')], home)]).toEqual([['d', 'a']]);
  });

  it('gives a copy a start that ends at the end of a line', () => {
    const cut = startOf(LONG, 'a');
    expect(cut.textOf).toBe('a');
    expect(LONG.startsWith(`${cut.description}\n`)).toBe(true);
    expect(cut.description.length).toBeGreaterThan(300);
    expect(startOf(LONG, undefined)).toEqual({ description: LONG });
    expect(startOf('x'.repeat(5000), 'a').description).toHaveLength(300); // no space or line to cut at
    expect(startOf('What is left after the notices went.', 'a')).toEqual({ description: 'What is left after the notices went.' });
  });
});

describe('wholeJob', () => {
  const copy: MayShare = { id: 'b', ...startOf(LONG, 'a') };
  const reader = (then: Record<string, MayShare | null>, now: Record<string, MayShare | null> = then) => {
    const asked: string[] = [];
    return { asked, read: async (id: string, fresh: boolean) => (asked.push(`${id}${fresh ? '!' : ''}`), (fresh ? now : then)[id] ?? null) };
  };

  it('reads one more file for a copy, and none for the others', async () => {
    const r = reader({ a: { id: 'a', description: LONG } });
    expect(await wholeJob(copy, r.read)).toEqual({ id: 'b', description: LONG });
    expect(r.asked).toEqual(['a']);
    expect(await wholeJob({ id: 'a', description: LONG }, r.read)).toEqual({ id: 'a', description: LONG });
    expect(await wholeJob(null, r.read)).toBeNull();
    expect(r.asked).toEqual(['a']);
  });

  it('looks again when the other file is older, or the other job has closed since', async () => {
    const late = reader({}, { a: { id: 'a', description: LONG }, b: copy });
    expect((await wholeJob(copy, late.read))!.description).toBe(LONG);
    const closed = reader({}, { b: { id: 'b', ...startOf(LONG, 'c') }, c: { id: 'c', description: LONG } });
    expect((await wholeJob(copy, closed.read))!.description).toBe(LONG);
  });

  it('never shows another posting’s text, and keeps the start when the rest is nowhere', async () => {
    const other = reader({ a: { id: 'a', description: 'The employer wrote something else since.' } });
    expect(await wholeJob(copy, other.read)).toEqual(copy);
    expect(await wholeJob(copy, async () => Promise.reject(new Error('offline')))).toEqual(copy);
  });
});
