import { describe, expect, it } from 'vitest';
import { goesLast, sellsInsurance } from '../src/insurance-sales.ts';
import { DEFAULT_FILTERS, sortJobs, type Job } from '../src/shared.ts';

const today = '2026-12-31';
const job = (id: string, company: string, title = 'Data Entry Clerk', posted = today): Job =>
  ({ id, title, company, posted, flags: 0, skills: [], otherPlaces: [], states: [], location: 'Remote', workplace: 'remote', field: 'admin', level: 'entry', yearsMin: null, pay: null, country: 'us' }) as unknown as Job;

describe('agencies that sell insurance', () => {
  it.each(['Globe Life AO', 'AIL', 'AO Platinum Agency', 'AO Globe Life', 'Globe Life AIL - Smith Organization', 'American Income Life: AO - Jane Doe', 'American Income Life Insurance Company', 'Spieldenner Financial Group'])('yes: %s', (company) => expect(sellsInsurance({ company })).toBe(true));
  // The insurer's own offices, and names that only hold the letters.
  it.each(['Globe Life', 'AIL Technologies of Globe', 'Mailchimp', 'Kaiser AO', 'Globe Telecom', 'Vail Health'])('no: %s', (company) => expect(sellsInsurance({ company })).toBe(false));

  it('come after every other job that fits, however new', () => {
    const rows = [job('a', 'Globe Life AO'), job('b', 'Acme', undefined, '2026-11-20'), job('c', 'AIL')];
    for (const q of ['', 'data entry']) expect(sortJobs(rows, { ...DEFAULT_FILTERS, q }, today).map((j) => j.id)[0], q).toBe('b');
  });

  it('but not for someone who asks for that work', () => {
    for (const q of ['insurance sales', 'sales', 'globe life', 'remote agent']) expect(goesLast({ company: 'Globe Life AO' }, q), q).toBe(false);
    expect(goesLast({ company: 'Globe Life AO' }, 'data entry')).toBe(true);
  });
});
