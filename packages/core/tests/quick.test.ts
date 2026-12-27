import { describe, expect, it } from 'vitest';
import { mayMatch, needOf, says } from '../src/discovery/quick.ts';

/** A posting's worth of words that no rule below asks for. */
const WORDS = 'You greet guests, set tables and carry plates. We share a meal before each shift. '.repeat(12);
const within = (said: string) => `${WORDS}\n${said}\n${WORDS}`;

describe('a quick look before a long rule', () => {
  it.each([
    [/\btalent (?:pool|pipeline)\b/i, 'Join our Talent Pipeline today'],
    [/\b(?:is|are) not (?:currently |yet )?hiring\b/i, 'We ARE NOT hiring'],
    [/\bwe['’]ll pay for (?:the |your )?training\b/i, 'We’ll pay for your training'],
    [/\bgift\s?cards?\b/i, 'Buy a giftcard'],
    [/\bcolou?rs?\b[^.\n]{0,40}\bshades?\b/i, 'the color of the shade'],
    [/(?<!\bno )\bcommission[- ]only\b(?! pay)/i, 'This is commission-only work'],
    [/\b(?:repeat){2}\b/i, 'repeatrepeat'],
    [/\bco+l job\b/i, 'a coooool job'],
    [/\bC\+\+ (?:developer|engineer)\b/, 'a C++ developer'],
    [/^\W*deadline: \d+$/im, 'Deadline: 12'],
    [/\b(?<what>nurse|cook) wanted\b/i, 'COOK WANTED'],
    [/\b\p{Lu}\p{L}+ College\b/u, 'Kilgore College'],
    [/\bsalary\b[\s\S]{0,60}\bequity\b/i, 'Salary:\n$90,000\nplus equity'],
    [/a{0}zebra crossing/i, 'zebra crossing'],
    [/\bpay(?:s|ing)? (?:in|with) (?:crypto(?:currency)?|usdt)\b/i, 'Paying in cryptocurrency'],
  ])('%s is still found', (rule, said) => {
    expect(rule.test(within(said))).toBe(true);
    expect(says(rule, within(said))).toBe(true);
    expect(mayMatch(within(said), rule)).toBe(true);
  });

  it('passes over a posting without the words', () => {
    expect(mayMatch(WORDS, /\btalent (?:pool|pipeline)\b/i, /\bgift\s?cards?\b/i)).toBe(false);
    expect(mayMatch(WORDS, /\btalent (?:pool|pipeline)\b/i, /\bset tables\b/i)).toBe(true);
    // The words must stand side by side as the rule has them.
    expect(mayMatch(within('talent, and a pool'), /\btalent pool\b/i)).toBe(false);
  });

  it('asks the rule itself when nothing can be named', () => {
    for (const rule of [/\d+/, /\b(?:pay|\d+)\b/i, /(?:nurse)?/, /\p{Lu}\p{L}+/u, /[^a-z]+/, /\b(?:VA|hospital)\b/]) expect(needOf(rule)).toBe(true);
    expect(mayMatch('short', /\btalent pool\b/i)).toBe(true);
    expect(mayMatch('', /\btalent pool\b/i)).toBe(true);
  });

  it('keeps texts apart', () => {
    const texts = ['tulips', 'lilies', 'orchids', 'daisies', 'poppies'].map((w) => within(`We sell ${w}`));
    for (const _ of [1, 2]) texts.forEach((t, i) => expect(texts.map((o) => says(/\bsell (?:tulips|lilies|orchids|daisies|poppies)\b/i, o) && o === t).indexOf(true)).toBe(i));
    expect(texts.map((t) => says(/\borchids\b/i, t))).toEqual([false, false, true, false, false]);
  });
});
