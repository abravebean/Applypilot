import { describe, expect, it } from 'vitest';
import { withLookbehind } from '../src/old/regexp.ts';

const Old = withLookbehind(RegExp);

/** Everything a caller can see of a pattern at work on a text. */
const seen = (Make: RegExpConstructor, src: string, flags: string, text: string) => {
  const g = new Make(src, flags.includes('g') ? flags : `${flags}g`);
  const one = new Make(src, flags);
  return {
    exec: [...(one.exec(text) ?? [])],
    index: one.exec(text)?.index,
    all: [...text.matchAll(g)].map((m) => [m.index, ...m, { ...m.groups }]),
    match: [...(text.match(g) ?? [])],
    split: text.split(one),
    few: text.split(one, 2),
    replace: text.replace(g, '<$&|$1>'),
    by: text.replace(one, (...a) => `[${a.slice(0, -1).join('~')}]`),
    search: text.search(one),
    test: one.test(text),
  };
};

const TEXTS = [
  '',
  'a',
  'Senior Designer, not a game designer. Full-time; remote (US). Pay: $25.50 - $30/hour!\nNext line. R&D and C#, .NET',
  "Bachelor's or master’s degree in IT… 5-7 years’ experience; José's café 👩‍💻 ＫK ſ 😀x😀",
  'aaa abab aabbaabb foobar xbar barfoo 2019-2024 12,345 1.5k',
  'CDL not required. Non-CDL. no cdl; cdl class A\r\nHELP the who excel at Excel',
];
const PATTERNS: [string, string?][] = [
  ['(?<!game )\\bdesigner\\b', 'i'],
  ['(?<=[.!?;])\\s+'],
  ['(?<=[.!?])(?<!\\b[ei]\\. ?g\\.)\\s+(?=[A-Z])'],
  ['\\b(?:remote|(?<!not a )game|(?<=\\$)\\d+(\\.\\d+)?)\\b', 'i'],
  ['(?<![\\p{L}\\p{N}])(\\p{L}{1,2})&(?=\\p{L}{1,2}(?![\\p{L}\\p{N}]))', 'gu'],
  ['(?<=\\p{L})[\'’](?=\\p{L})', 'gu'],
  ['(?<=(\\w)(\\w+?))b(a*)'],
  ['(?<=(\\d+)(\\d+)),'],
  ['(?<=\\1(a))b'],
  ['(?<!(?:non|no)[- ])\\bcdl(?! not)', 'i'],
  ['(?<=^|[.;]\\s)\\w+', 'gm'],
  ['(?:(?<=a)b|a)+?(?=b|$)'],
  ['(?:(a)|(?<=a)(b))*'],
  ['(?<=😀)x|(?<!x)😀', 'u'],
  ['(?<=.)', 'su'],
  ['(?<!\\w)', ''],
  ['(?<=[^\\S\\n]|\\b(?:to|who)\\s)excel', 'i'],
  ['(?<year>(?<!\\d)\\d{4})[-–](?<end>\\d{4})'],
  ['x(?!(?<=x)b)|foo(?!(?<=o)$)'],
  ['(?:(?<=k )|x)?\\w{2,3}?(?<![ab])', 'i'],
  ['(?<=\\bs|k)', 'iu'],
  ['(?<=[\\]\\-/a])b{1,2}[}]?'],
  ['(?<!a)((a|ab)(c|bcd|b)*)*(?<=b)'],
];

describe('patterns with a lookbehind, in a browser that can’t read them', () => {
  it('match what a current browser matches', () => {
    for (const [src, flags = ''] of PATTERNS) for (const text of TEXTS) expect(seen(Old, src, flags, text), `/${src}/${flags} on ${text}`).toEqual(seen(RegExp, src, flags, text));
  });
  it('never hands the browser a lookbehind', () => {
    const Safari15 = function (src: string, flags?: string) {
      if (/\(\?<[=!]/.test(String(src))) throw new SyntaxError('invalid group specifier name');
      return new RegExp(src, flags);
    } as unknown as RegExpConstructor;
    Object.defineProperty(Safari15, 'prototype', { value: RegExp.prototype });
    const There = withLookbehind(Safari15);
    for (const [src, flags = ''] of PATTERNS) for (const text of TEXTS) expect(seen(There, src, flags, text)).toEqual(seen(RegExp, src, flags, text));
  });
  it('keep their place, and still look like patterns', () => {
    const [ours, theirs] = [Old, RegExp].map((R) => {
      const re = new R('(?<=a)b', 'y');
      const out: unknown[] = [];
      for (const at of [0, 1, 2, 9]) {
        re.lastIndex = at;
        out.push(re.test('ab ab'), re.lastIndex);
      }
      const copy = new R(re, 'gi');
      return [out, copy.source, copy.flags, String(copy), copy instanceof RegExp, 'xaB'.replace(copy, '-')];
    });
    expect(ours).toEqual(theirs);
  });
  it('leaves every other pattern to the browser', () => {
    const re = new Old('a+', 'g');
    expect(Object.getOwnPropertyNames(re)).toEqual(['lastIndex']);
    expect(Old('a').source).toBe('a');
    expect(Old(re)).toBe(re);
  });
});
