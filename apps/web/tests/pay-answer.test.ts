import { expect, it } from 'vitest';
import { payAnswer } from '../src/pay-check.ts';
import { FLAG } from '../src/shared.ts';

const typical = { min: 18, max: 24, period: 'hour' as const, companies: 12, where: 'Texas' };
const hourly = (min: number, max: number) => ({ min, max, period: 'hour' as const });

it('“What pay do you want?” starts from the posting’s own pay, then from similar jobs', () => {
  expect(payAnswer({ pay: hourly(19, 19) }, typical)).toBe('The pay in your posting, $19/hr, works for me.');
  expect(payAnswer({ pay: hourly(19, 23) }, undefined)).toBe('The range in your posting, $19 - $23/hr, works for me.');
  expect(payAnswer({ pay: null }, typical)).toBe('Similar jobs list $18 - $24/hr, so I am looking for pay in that range, depending on the whole offer.');
});

it('says nothing where the pay isn’t really known', () => {
  expect(payAnswer({ pay: null }, undefined)).toBeNull();
  expect(payAnswer({ pay: null }, { ...typical, companies: 5 })).toBeNull();
  expect(payAnswer({ pay: null, flags: FLAG.commission }, typical)).toBeNull();
  for (const flags of [FLAG.payMost, FLAG.payLeast, FLAG.notAllBase]) expect(payAnswer({ pay: hourly(40, 40), flags }, typical)).toBeNull();
});
