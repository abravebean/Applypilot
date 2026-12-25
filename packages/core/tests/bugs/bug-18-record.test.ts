import { expect, it } from 'vitest';
import { canRemember, tooPrivate } from '../../src/apply/remembered.ts';

it.each(['Do you have a record?', 'Do you have any prior record?', 'Have you got a record'])('BUG-18: "%s" is private, so never kept', (label) => {
  expect(tooPrivate(label, 'No')).toBe(true);
  expect(canRemember({ label, type: 'radio', required: true, options: ['Yes', 'No'] })).toBe(false);
});
it('BUG-18: other uses of the word are still kept', () => expect(canRemember({ label: 'Can you lift and record 50 lb loads?', type: 'text', required: true })).toBe(true));
