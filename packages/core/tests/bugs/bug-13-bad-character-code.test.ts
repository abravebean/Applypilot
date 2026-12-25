import { expect, it } from 'vitest';
import { decodeEntities, htmlToText } from '../../src/discovery/normalize.ts';

it.each(['&#99999999;', '&#x110000;', '&#xFFFFFFFFFF;'])('BUG-13: %s stays as written, and the rest is read', (bad) => {
  expect(decodeEntities(`Cook ${bad} &amp; baker`)).toBe(`Cook ${bad} & baker`);
  expect(htmlToText(`<p>Cook ${bad}</p>`)).toContain('Cook');
});
it('BUG-13: real codes still read', () => expect(decodeEntities('&#233;&#x1F600;')).toBe('é😀'));
