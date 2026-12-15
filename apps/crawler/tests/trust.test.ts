import { describe, expect, it } from 'vitest';
import { isLive, MAX_AGE_DAYS } from '../src/store.ts';
import { looksLikeScam } from '../src/trust.ts';

describe('scam postings', () => {
  it.each([
    'Message our HR on WhatsApp to schedule your interview.',
    'You will buy gift cards for clients and get reimbursed.',
    'Salary is paid in bitcoin every week.',
    'Receive and reship packages from home.',
    'A one-time registration fee of $49 is required.',
    'Hiring a payment processing agent, part time.',
    'Become a mystery shopper today!',
    'Send your bank login to apply before the interview.',
    'Email your resume to hiring.team.hr@gmail.com today.',
    'Deposit the check we mail you and buy your equipment.',
  ])('flags: %s', (line) => {
    expect(looksLikeScam('Remote assistant', `About the role.\n${line}`)).toBe(true);
  });

  it.each([
    'We will never ask for an application fee or contact you on WhatsApp or Telegram.',
    'Beware of fraudulent recruiters who ask you to buy gift cards or send money.',
    'ApplyCo does not charge a registration fee. Report scams to security@applyco.com.',
    'Our engineers process payments at scale and own the money transfer platform.',
    '<p>Note: we never request your <b>social security number</b> before an offer.</p>',
  ])('keeps an honest posting: %s', (line) => {
    expect(looksLikeScam('Software Engineer', `Build great things.\n${line}`)).toBe(false);
  });
});

describe('old listings', () => {
  const base = { title: 'Nurse', description: 'Care for patients.', lastSeen: '2026-12-14', firstSeen: '2026-12-01', firstSeenIsNew: false } as const;
  const job = (o: object) => ({ ...base, ...o }) as never;

  it(`hides postings older than ${MAX_AGE_DAYS} days, even while the company still lists them`, () => {
    expect(isLive(job({ postedAt: '2026-11-01' }), '2026-12-15')).toBe(true);
    expect(isLive(job({ postedAt: '2026-09-01' }), '2026-12-15')).toBe(false);
  });

  it('with no posted date, hides jobs seen listed for longer than that', () => {
    expect(isLive(job({ postedAt: null, firstSeen: '2026-11-20' }), '2026-12-15')).toBe(true);
    expect(isLive(job({ postedAt: null, firstSeen: '2026-08-01' }), '2026-12-15')).toBe(false);
  });

  it('drops a saved job that newer scam rules catch', () => {
    expect(isLive(job({ postedAt: '2026-12-10', description: 'Salary is paid in crypto.' }), '2026-12-15')).toBe(false);
  });
});
