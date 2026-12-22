import { describe, expect, it } from 'vitest';
import { payFromField } from '../src/discovery/pay.ts';
import { parseAshby, type AshbyResponse } from '../src/discovery/sources/ashby.ts';
import { parseLever } from '../src/discovery/sources/lever.ts';

const employer = { name: 'Acme', ats: 'lever', board: 'acme' } as never;

describe('pay a board gives as its own field', () => {
  it.each([
    [{ min: 165000, max: 205000, currency: 'USD', interval: 'per-year-salary' }, { min: 165000, max: 205000, period: 'year', currency: 'USD' }],
    [{ min: 22.5, max: 30, currency: 'USD', interval: 'per-hour-wage' }, { min: 22.5, max: 30, period: 'hour', currency: 'USD' }],
    [{ min: 90000, max: 90000, currency: 'USD', interval: '1 YEAR' }, { min: 90000, max: 90000, period: 'year', currency: 'USD' }],
  ])('reads %j', (field, pay) => expect(payFromField(field)).toEqual(pay));

  it.each([
    ['another currency', { min: 90000, max: 120000, currency: 'CAD', interval: '1 YEAR' }],
    ['a monthly amount', { min: 20000, max: 25000, currency: 'USD', interval: 'per-month-salary' }],
    ['an empty range', { min: 0, max: 0, currency: 'USD', interval: '1 YEAR' }],
    ['one end only', { min: 90000, currency: 'USD', interval: '1 YEAR' }],
    ['ends the wrong way round', { min: 120000, max: 90000, currency: 'USD', interval: '1 YEAR' }],
    ['an hourly amount filed as yearly', { min: 25, max: 30, currency: 'USD', interval: 'per-year-salary' }],
    ['no unit', { min: 90000, max: 120000, currency: 'USD' }],
  ])('leaves out %s', (_what, field) => expect(payFromField(field)).toBeNull());

  it('reads Lever, and keeps its note about pay in the text', () => {
    const [job] = parseLever([{ id: '1', text: 'Analyst', hostedUrl: 'https://jobs.lever.co/acme/1', descriptionPlain: 'Work.', salaryRange: { min: 90000, max: 120000, currency: 'USD', interval: 'per-year-salary' }, salaryDescriptionPlain: 'Pay depends on experience.' }], employer);
    expect(job!.pay).toMatchObject({ min: 90000, max: 120000 });
    expect(job!.descriptionText).toBe('Work.\n\nPay depends on experience.');
  });

  const salary = { compensationType: 'Salary', interval: '1 YEAR', currencyCode: 'USD', minValue: 150000, maxValue: 180000 };
  const ashby = (more: Partial<AshbyResponse['jobs'][number]>) => parseAshby({ jobs: [{ id: '1', title: 'Analyst', jobUrl: 'https://jobs.ashbyhq.com/acme/1', ...more }] }, employer)[0]!.pay;
  it('reads the salary on Ashby, not the equity or the bonus', () => {
    const equity = { compensationType: 'EquityPercentage', interval: 'NONE', currencyCode: null, minValue: 0.1, maxValue: 0.5 };
    expect(ashby({ compensation: { summaryComponents: [equity, { ...salary, compensationType: 'Bonus', minValue: 20000, maxValue: 30000 }, salary] } })).toMatchObject({ min: 150000, max: 180000, period: 'year' });
  });
  it('does not show Ashby pay the company keeps off its posting, or pick one of two salaries', () => {
    expect(ashby({ shouldDisplayCompensationOnJobPostings: false, compensation: { summaryComponents: [salary] } })).toBeNull();
    expect(ashby({ compensation: { summaryComponents: [salary, { ...salary, minValue: 120000 }] } })).toBeNull();
    expect(ashby({})).toBeNull();
  });
});
