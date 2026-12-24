import { describe, expect, it } from 'vitest';
import { scamSign, warnsOfFakes } from '../src/discovery/scam-signs.ts';

const sign = (line: string, title = 'Office Assistant') => scamSign(title, `About the role.\n${line}\nApply today.`)?.key ?? null;

describe('things worth checking before sharing details or money', () => {
  it.each([
    ['Applicants are responsible for the cost of their own background check.', 'pay'],
    ['You will need to pay for your own training course before your first shift.', 'pay'],
    ['A refundable equipment deposit of $150 is required.', 'pay'],
    ['Email your resume and a cover letter explaining why you’d be a great fit for this position to frontdesk.office@gmail.com.', 'mail'],
    ['Interviews will be conducted via Telegram chat.', 'chat'],
    ['Please send a photo of your driver’s license with your application.', 'papers'],
    ['You will receive payments from clients into your own bank account.', 'account'],
  ])('%s → %s', (line, key) => expect(sign(line)).toBe(key));

  // Read on the real list (Dec 24 2026): how real employers write.
  it.each([
    'We do not conduct interviews via text message or chat-based messaging platforms.',
    'We will never ask candidates to make payments or purchase equipment.',
    'If you need an accommodation to apply for this position, please contact us at shop.careers@gmail.com',
    'If you have any questions about the position or application, please contact Dana at dana.consulting@gmail.com.',
    'CORRECT: jdoe@example.com - INCORRECT: jdoe@gmail.com',
    'We’ll cover the associated certification costs and pay for your training.',
    'You will be responsible for training new employees.',
    'Variety of shifts available for immediate start, with a Daily Pay option.',
    'Unlimited earning potential with uncapped commissions.',
    'Verification of Social Security number and a background check are required after an offer.',
    'Collect application fees, security deposits and rent from residents.',
    'Balance your own account work with leading a growing team.',
    'Acme will never:\n- Hold interviews via text or chat\n- Tell you that you must pay for training',
    'Interview process: phone screen, video interview, then an on-site.',
  ])('says nothing about: %s', (line) => expect(sign(line)).toBeNull());

  it('says what the posting asks and what to do, never that the job is a scam', () => {
    const s = scamSign('Aide', 'Applicants are responsible for the cost of their own background check.')!;
    expect(s.says).toBe('It asks you to pay for something before you start.');
    expect(`${s.says} ${s.check}`).not.toMatch(/scam|fake|fraud/i);
  });
});

describe('a company’s own warning about people who pretend to be it', () => {
  const from = (text: string) => warnsOfFakes(text)?.from ?? null;
  it.each([
    ['Beware of recruiting scams: Acme will only contact you through official @Acme.com email addresses and will never ask for payment.', ['acme.com']],
    ['Please be aware of recruitment scams.\nAll legitimate communication from our team will only come from email addresses ending in @acme.com or @getacme.com.', ['acme.com', 'getacme.com']],
    ['We are aware of fraudulent job offers claiming to be from Acme.', []],
    ['Scammers may impersonate our recruiters.\nOur recruiting team will only contact you from @acme.com email addresses, never via text message.', ['acme.com']],
    ['Beware of recruitment scams.\nOfficial emails will only come from @acme.com or @us-greenhouse-mail.io.', ['acme.com']],
  ])('%s', (text, want) => expect(from(`Build things.\n${text}`)).toEqual(want));

  // The worst mistake would be to pass a scammer's address on as the real one.
  it.each([
    'Beware of job scams.\nWe will never conduct recruiting outreach through unsolicited text messages or from the @acme.online domain.',
    'Beware of recruitment scams.\nAnyone reaching out to you with an email address ending in @acme.cc, is not a legitimate Acme representative.',
    'Beware of fake job offers.\nExamples of fraudulent email addresses that have been used end with @acmejobs.us.',
    'Beware of job scams.\nIf you receive suspicious outreach claiming to be from Acme, please contact us at careers@acme-help.com.',
    'Beware of recruiting scams.\nFake recruiting notice: emails that come from @acme.cc.',
    'Our recruiters were impersonated.\nPlease note that any communication from @lifeatacme.com is not legitimate.',
  ])('gives no address from: %s', (text) => expect(from(text)).toEqual([]));

  it('a fake address named beside the real one is left out', () => {
    expect(from('Beware of job scams.\nOur recruiting team will strictly reach out via official @acme.com email domain.\nThe domain @acmejobs.com is fraudulent and not related to us.')).toEqual(['acme.com']);
  });

  it.each([
    'Lead candidate fraud detection and identity verification initiatives.',
    'Investigate payment fraud and scams reported by our customers.',
    'With the rise of fake applicants, we verify identity in every interview.',
    'Build great things with a great team.',
  ])('is no warning: %s', (text) => expect(warnsOfFakes(text)).toBeNull());
});
