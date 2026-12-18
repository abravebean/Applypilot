import { describe, expect, it } from 'vitest';
import { extractTerms, normalizeText, recruiterScan } from '../src/ranking/recruiter-scan.ts';

const JOB = `What you bring
- 3+ years of QA with test automation using Playwright and TypeScript
- Experience with AWS is a plus
- Strong communication skills`;

describe('recruiterScan', () => {
  it('matches phrases word for word and lists the rest as missing', () => {
    const r = recruiterScan('QA Engineer II - Payments', JOB, 'QA Engineer. Playwright, TypeScript, test automation. Strong communication skills.', '');
    expect(r.matched).toEqual(expect.arrayContaining(['playwright', 'typescript']));
    expect(r.missing.map((m) => m.term)).toContain('aws');
    expect(r.title).toEqual({ posting: 'qa engineer', found: true });
    expect(r.score).toBeGreaterThan(50);
  });

  it('gives no synonym credit', () => {
    const r = recruiterScan('', 'Required: test automation. Test automation frameworks.', 'Wrote UI automation scripts.', '');
    expect(r.matched).not.toContain('test automation');
  });
});

describe('what counts as a keyword', () => {
  const terms = (posting: string) => extractTerms('', posting).map((t) => t.term);

  // Each of these used to come back as "missing keywords": "000 80", "quickbooks 65", "austin", "tx", "monday friday".
  it('pay, places and hours on a line are not a list of tools', () => {
    expect(terms('Requirements\nExcel, QuickBooks. $65,000 - $80,000 per year')).toEqual(['excel', 'quickbooks']);
    expect(terms('Locations: Austin, TX / Denver, CO / Remote')).toEqual([]);
    expect(terms('Offices in Austin, TX, Denver, CO, and Portland, OR')).toEqual([]);
    expect(terms('Schedule: Monday - Friday, 8:00 AM - 5:00 PM, some weekends')).toEqual([]);
    expect(terms('Monday through Friday, 8am - 5pm, weekends, holidays')).toEqual([]);
  });

  it('a list of tools still is, and a state code after a tool is not a place', () => {
    expect(terms('Tools: Java, SAP ABAP, Python, VB Script')).toEqual(expect.arrayContaining(['java', 'sap abap', 'python', 'vb script']));
    expect(terms('Excel, AR, AP, QuickBooks')).toEqual(expect.arrayContaining(['excel', 'ar', 'ap', 'quickbooks']));
  });

  it('a benefits list or a legal notice gives no keywords', () => {
    expect(terms('We offer Medical, Dental, Vision, 401(k) and paid time off.')).toEqual([]);
    expect(terms('We are an equal opportunity employer and consider applicants without regard to race, color, religion or disability.')).toEqual([]);
  });

  it('reads postings outside software: the nurse posting that used to match nothing', () => {
    const posting = 'Requirements\n- Active RN license\n- BLS and ACLS\n- 2+ years of ICU experience\n- Epic charting';
    expect(terms(posting)).toEqual(expect.arrayContaining(['rn license', 'bls', 'acls', 'icu', 'epic charting']));
    const r = recruiterScan('Registered Nurse', posting, 'Registered Nurse. RN license, BLS, ACLS. ICU float pool.', '');
    expect(r.matched).toEqual(expect.arrayContaining(['rn license', 'bls', 'acls', 'icu']));
    expect(r.missing.map((m) => m.term)).toEqual(['epic charting']);
  });

  it('takes the posting\'s own words, not the dictionary\'s name for them', () => {
    expect(terms('Must be a Registered Nurse with Basic Life Support')).toEqual(expect.arrayContaining(['registered nurse', 'basic life support']));
  });

  it('an apostrophe makes no difference to a keyword search', () => {
    expect(normalizeText("Valid driver's license")).toBe('valid drivers license');
    const r = recruiterScan('', "Requirements\n- Valid driver's license", 'Drivers license, clean record', '');
    expect(r.missing).toEqual([]);
  });
});

