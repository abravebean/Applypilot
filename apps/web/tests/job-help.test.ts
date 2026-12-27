/** The job page's helpers: is the pay usual, what a job word means, and a message for a recruiter. */
import { describe, expect, it } from 'vitest';
import { recruiterNote } from '../src/follow-up.ts';
import { linkedinRecruitersUrl, linkedinJobTitleUrl } from '../src/linkedin.ts';
import { explainWords, JOB_WORDS } from '../src/job-words.ts';
import { CHECK_COMPANIES, isFullTimePay, payCheck, payNote } from '../src/pay-check.ts';
import { FLAG, type Job } from '../src/shared.ts';
import type { TypicalPay } from '../src/typical-pay.ts';

const typical = (over: Partial<TypicalPay> = {}): TypicalPay => ({ min: 20, max: 25, period: 'hour', companies: 12, where: 'Texas', ...over });
const pay = (min: number, max = min, period = 'hour') => ({ pay: { min, max, period } as Job['pay'], flags: 0, workplace: 'onsite' as const });

describe('is this pay usual?', () => {
  it('compares the middle of the job’s pay with the usual range, hourly or yearly', () => {
    expect(payCheck(pay(16, 18), typical())).toBe('less');
    expect(payCheck(pay(20, 24), typical())).toBe('usual');
    expect(payCheck(pay(28), typical())).toBe('more');
    expect(payCheck(pay(75_000, 85_000, 'year'), typical())).toBe('more');
    // A few cents under the edge is not low pay.
    expect(payCheck(pay(19.5), typical())).toBe('usual');
  });

  it('knows full-time pay on a part-time job', () => {
    const job = { ...pay(41_600, 51_000, 'year'), title: 'Part-Time Banker (20 Hours)', level: 'mid' as const, flags: FLAG.partTime };
    const says = [
      'Salary shown is for full-time positions and will be prorated for part-time hires based on number of hours worked.',
      'Salaries for part-time roles will be prorated based upon the agreed upon number of hours to be regularly worked.',
      '$41,600 - $51,000 - Dependent upon years of teaching experience - Pro-rated for part time position',
      'Pay: $41,600 - $51,000 a year, to be prorated based on schedule',
    ];
    for (const line of says) expect(isFullTimePay(job, `Our bank.\n${line}`), line).toBe(true);
    for (const line of ['Paid time off will be prorated based on your start date.', 'Salary: $37,948 - $56,355 prorated based on start date', 'Salary: Prorated to part time (.5) $30,188.89 - $36,683.03', 'ORCA card, Paid Time Off (255 hours per year for full-time, pro-rated for part-time)', 'Pay: $41,600 a year. Part-time, 20 hours a week.', 'Salary: 41,600. 12 sick days, to be prorated'])
      expect(isFullTimePay(job, line), line).toBe(false);
    expect(isFullTimePay({ ...job, title: 'Banker', flags: FLAG.fullTime }, says[0]!)).toBe(false);
    expect(isFullTimePay({ ...job, ...pay(20) }, says[0]!)).toBe(false);
  });

  it('says nothing with too few companies, no figure, or pay that can’t be compared', () => {
    expect(payCheck(pay(10), typical({ companies: CHECK_COMPANIES - 1 }))).toBeNull();
    expect(payCheck(pay(10), undefined)).toBeNull();
    expect(payCheck({ ...pay(1), pay: null }, typical())).toBeNull();
    expect(payCheck(pay(10, 40), typical())).toBeNull();
    expect(payCheck(pay(300, 400, 'day'), typical())).toBeNull();
    for (const flag of [FLAG.payMost, FLAG.payLeast, FLAG.notAllBase, FLAG.commission]) expect(payCheck({ ...pay(10), flags: flag }, typical())).toBeNull();
  });

  it('never holds a job in one place against the whole country, or a range that mixes different jobs', () => {
    const us = typical({ where: 'the US' });
    expect(payCheck(pay(16), us)).toBeNull();
    expect(payCheck({ ...pay(16), workplace: 'remote' }, us)).toBe('less');
    expect(payCheck(pay(16), typical({ max: 40 }))).toBeNull();
  });

  it('says where the figure is from', () => {
    expect(payNote(typical())).toBe('From 12 companies in Texas');
  });
});

describe('job words', () => {
  const words = (text: string) => explainWords(text, new Set()).flatMap((p) => (typeof p === 'string' ? [] : [p.word]));

  it('marks the words and keeps every letter of the text', () => {
    const text = 'This is a non-exempt PRN role. Knowledge of HIPAA, KPIs and cross-functional work; PTO after 90 days.';
    expect(words(text)).toEqual(['non-exempt', 'PRN', 'HIPAA', 'KPIs', 'cross-functional', 'PTO']);
    expect(explainWords(text, new Set()).map((p) => (typeof p === 'string' ? p : p.word)).join('')).toBe(text);
  });

  it('explains each once a page', () => {
    const used = new Set<string>();
    explainWords('PTO and more', used);
    expect(explainWords('More PTO', used)).toEqual(['More PTO']);
  });

  it('leaves other meanings alone', () => {
    for (const text of ['A tax-exempt charity', 'You are exempt from travel', 'Earn $1099 a week', 'Per diem of $60 for travel', 'Department of Energy (DOE) labs', 'POSITION', 'W-2 forms and payroll', 'the scrum of the day', 'AP Biology teacher', 'Public trust in science', 'ERP for OCD', 'EMT/EMR certification', 'AWS EMR', 'PHI is seeking an engineer', '1099 reporting', 'Community-to-Community (C2C)', 'UK security clearance'])
      expect(words(text), text).toEqual([]);
  });

  it('explains what a federal announcement says, and only there', () => {
    expect(words('Grade: GS 9\nSchedule: Intermittent')).toEqual(['GS', 'Intermittent']);
    expect(words('One year of specialized experience equivalent to the GS-5 level')).toEqual(['specialized experience', 'GS']);
    expect(words('Applicants must meet time-in-grade. EDRP is authorized.')).toEqual(['time-in-grade', 'EDRP']);
    expect(words('Our GS team needs specialized experience in tile. Intermittent travel.')).toEqual([]);
  });

  it('are short and explain one thing each', () => {
    expect(new Set(JOB_WORDS.map((x) => x.means)).size).toBe(JOB_WORDS.length);
    for (const x of JOB_WORDS) expect(x.means.split(' ').length, x.means).toBeLessThanOrEqual(26);
  });
});

describe('a message to a recruiter', () => {
  const job = { title: 'QA Analyst', company: 'Acme', url: 'https://jobs.lever.co/acme/qa' };
  it('names the job, the posting and one line of the resume, and nothing else about the person', () => {
    expect(recruiterNote(job, 'Sam Rivera', 'At Northwind Bank, I wrote SQL queries.')).toBe(
      "Hi [their name],\n\nI'm applying for the QA Analyst job at Acme:\nhttps://jobs.lever.co/acme/qa\n\nAt Northwind Bank, I wrote SQL queries.\n\nAre you the right person to ask about it? If not, could you tell me who is?\n\nThank you,\nSam Rivera",
    );
  });
  it('leaves the line to the person when the resume shows nothing, and says "applied" only once they have', () => {
    const note = recruiterNote({ ...job, url: 'javascript:alert(1)' }, '', null, true);
    expect(note).toContain('[Add one thing you have done that fits this job.]');
    expect(note).toContain('I applied for the QA Analyst job at Acme.');
    expect(note).not.toContain('javascript');
    expect(note.endsWith('[Your name]')).toBe(true);
  });
  it('the LinkedIn search is for the company’s recruiters', () => {
    expect(new URL(linkedinRecruitersUrl('Ledger & Co')).searchParams.get('keywords')).toBe('Ledger & Co recruiter');
    expect(linkedinRecruitersUrl(' ')).toBe('');
    expect(new URL(linkedinJobTitleUrl('Ledger & Co', 'Store Manager')).searchParams.get('keywords')).toBe('Ledger & Co Store Manager');
  });
});
