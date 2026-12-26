/**
 * Rules that no test noticed breaking: each was found by breaking the code on purpose (the break-it skill) and watching
 * every test still pass. The name says what a person would have run into.
 */
import { describe, expect, it } from 'vitest';
import { postingKey } from '../src/apply/application-id.ts';
import { createApprovalToken, newClaims, publicKeyText, verifyApproval } from '../src/apply/approval.ts';
import { beginSubmit, finishSubmit, recordFill, type LedgerEntry, type LedgerStore } from '../src/apply/ledger.ts';
import { answerField } from '../src/apply/questions.ts';
import { keepable, MAX_ANSWER } from '../src/apply/remembered.ts';
import type { MasterResume } from '../src/config/schema.ts';
import { parsePay } from '../src/discovery/pay.ts';
import { configFromSetup, resumeRulesFor, tailorConfig, type PersonSetup } from '../src/onboard/setup.ts';
import { yearsOfExperience } from '../src/onboard/years.ts';
import { visaSponsorship } from '../src/ranking/blockers.ts';
import { resumeSkillDefs } from '../src/ranking/skills.ts';
import { extraSkillsFor } from '../src/ranking/score.ts';
import { tailorForJob } from '../src/tailoring/fit.ts';
import { trimOneBullet } from '../src/tailoring/select.ts';
import { writeCoverLetter } from '../src/tailoring/cover-letter.ts';
import type { TailoredResume } from '../src/tailoring/types.ts';
import { fromMaster, validateResume } from '../src/tailoring/validator.ts';

const person = (noticeWeeks: number) =>
  configFromSetup({
    id: 'pat', managedBy: null, contact: { firstName: 'Pat', lastName: 'Example', email: 'pat@example.com', phone: '303-555-0199' }, location: { city: 'Denver', state: 'CO' }, experienceYears: 4,
    master: { contact: { name: 'Pat Example', location: 'Denver, CO', phone: '303-555-0199', email: 'pat@example.com' }, summaries: [{ id: 's1', approved: true, text: 'Coordinator.' }], skills: [], experience: [], projects: [], certifications: [], education: [] },
    targets: { titles: ['Coordinator'], nearbyCities: [], remoteUs: true, industries: [], qaPreset: false }, answers: { noticeWeeks, arrangements: [], authorizedToWorkInUs: true, requiresSponsorship: false }, authorization: null,
  } as unknown as PersonSetup);
const ask = (field: Parameters<typeof answerField>[0], noticeWeeks = 2) => answerField(field, { config: person(noticeWeeks), resumePath: '/tmp/r.pdf', source: 'greenhouse' });

const master: MasterResume = {
  contact: { name: 'Dana Reyes', location: 'Denver, CO', phone: '303-555-0100', email: 'dana@example.com' },
  summaries: [{ id: 's', approved: true, text: 'Cook with six years in busy kitchens.' }],
  skills: [], projects: [], certifications: [], education: [],
  experience: [
    { id: 'a', title: 'Line Cook', company: 'Example Grill', location: null, start: '2022-01', end: 'present', detail: 'Banquets team', bullets: [{ id: 'a1', text: 'Cooked 200 meals a night on the grill station' }] },
    { id: 'b', title: 'Line Cook', company: 'Sample Diner', location: null, start: '2019-01', end: '2021-12', bullets: [{ id: 'b1', text: 'Cooked 200 meals a night on the grill station' }] },
  ],
};

describe('sending an application', () => {
  const store = () => {
    const all = new Map<string, LedgerEntry>();
    const s: LedgerStore = { get: async (id) => structuredClone(all.get(id) ?? null), put: async (e) => void all.set(e.applicationId, structuredClone(e)) };
    return { s, all };
  };
  const filled = (s: LedgerStore, applicationId: string) => recordFill(s, { applicationId, jobKey: applicationId, outcome: 'ready', valuesHash: 'v', evidence: null });

  it('one approval sends one application: spent ones are refused, and a new one works beside them', async () => {
    const { s, all } = store();
    for (const id of ['one', 'two']) await filled(s, id);
    await beginSubmit(s, 'one', 'first');
    // Only entries with a token of their own, so an entry without one can't be what refuses it.
    const spent = [...all.values()].filter((e) => e.tokenNonce);
    await expect(beginSubmit(s, 'two', 'first', spent)).rejects.toThrow(/already used/);
    await expect(beginSubmit(s, 'two', 'second', spent)).resolves.toMatchObject({ state: 'submitting' });
  });

  it('why a form refused it is kept in the record', async () => {
    const { s } = store();
    await filled(s, 'one');
    await beginSubmit(s, 'one', 'n');
    const { history } = await finishSubmit(s, 'one', 'not_sent', 'Email is required');
    expect(history.at(-1)).toMatchObject({ state: 'needs_review', note: 'Email is required' });
  });

  it('an approval lasts two weeks at most, and ends at its last moment, not after it', async () => {
    const o = { applicationId: 'app', valuesHash: 'v' };
    expect(() => newClaims({ ...o, ttlHours: 336 })).not.toThrow();
    expect(() => newClaims({ ...o, ttlHours: 337 })).toThrow(/336/);
    const k = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const token = await createApprovalToken(k.privateKey, { ...o, ttlHours: 1, now: new Date('2026-12-10T00:00:00Z') });
    const at = async (now: string) => (await verifyApproval(token, { ...o, trustedKeys: [await publicKeyText(k.publicKey)], now: new Date(now) })).ok;
    expect(await at('2026-12-10T00:59:59.999Z')).toBe(true);
    expect(await at('2026-12-10T01:00:00Z')).toBe(false);
  });

  it('a step after "#" does not make a second job of one whose address has its number', () => {
    expect(postingKey('https://jobs.example.com/jobs/12345#/section/2')).toBe(postingKey('https://jobs.example.com/jobs/12345'));
  });
});

describe('answers', () => {
  it('a box for marketing messages is left empty', () => {
    expect(ask({ label: 'Opt in to receive marketing messages on WhatsApp', type: 'checkbox', required: false })).toMatchObject({ kind: 'check', value: false });
  });

  it('notice in months is read as weeks', () => {
    const options = ['Immediately', '2-3 weeks', '1-2 months', '3-4 months'];
    expect(ask({ label: 'When can you start?', type: 'select', required: true, options }, 6)).toMatchObject({ kind: 'option', value: '1-2 months' });
  });

  it('an answer as long as the limit is remembered, one letter more is not', () => {
    const long = (n: number) => 'I like to cook. '.repeat(200).slice(0, n - 1) + '.';
    expect([MAX_ANSWER, MAX_ANSWER + 1].map((n) => keepable('What do you enjoy about cooking?', long(n)))).toEqual([true, false]);
  });
});

describe('the resume and letter', () => {
  it('the line under a job keeps its place on the tailored resume', () => {
    expect(fromMaster(master).experience.map((e) => e.detail)).toEqual(['Banquets team', undefined]);
  });

  it('with nothing else to cut, the last point of a section goes, and its other lines stay', () => {
    const lines = [{ text: 'Food Bank', bullet: false }, { text: 'Packed boxes', bullet: true }, { text: 'Drove the van', bullet: true }];
    const resume = { ...fromMaster(master), experience: [], sections: [{ heading: 'Volunteering', kind: 'other', lines }] } as unknown as TailoredResume;
    expect(trimOneBullet(resume, new Map(), 1)!.sections![0]!.lines!.map((l) => l.text)).toEqual(['Food Bank', 'Packed boxes']);
  });

  it('a word the person ruled out is found anywhere on the page, a club line too', () => {
    const m = { ...master, sections: [{ heading: 'Volunteering', kind: 'other' as const, lines: [{ text: 'Cooked for the Example Party', bullet: true }] }] } as MasterResume;
    const page = { ...fromMaster(m), sections: m.sections } as TailoredResume;
    const rules = (forbidden_terms: string[]) => ({ ...resumeRulesFor(m), forbidden_terms });
    expect(validateResume(page, m, rules([]))).toEqual([]);
    expect(validateResume(page, m, rules(['Example Party'])).map((v) => v.rule)).toEqual(['forbidden_term']);
  });

  it('when a line has to go, the older job gives it up first', async () => {
    const m: MasterResume = { ...master, experience: master.experience.map((e) => ({ ...e, bullets: ['Greeted guests', 'Folded napkins', 'Wiped tables'].map((text, i) => ({ id: `${e.id}${i}`, text })) })) };
    // A page with room for five lines.
    const fit = await tailorForJob(tailorConfig(m, ['Line Cook']), { title: 'Line Cook', descriptionText: '' }, async (r) => ({ pdf: new Uint8Array(), pages: Math.ceil(r.experience.flatMap((e) => e.bullets).length / 5) }));
    expect(fit.resume.experience.map((e) => e.bullets.length)).toEqual([3, 2]);
  });

  it('a skill only this person lists counts when a posting asks for it', () => {
    const of = (role_family: 'custom' | 'qa') => extraSkillsFor({ targets: { role_family }, master: { skills: [{ category: 'Kitchen', items: ['Sous vide'] }] } }).map((d) => d.name);
    expect(of('custom')).toEqual(['sous vide']);
    expect(of('qa')).toEqual([]);
  });

  it('a skill two letters long counts too', () => {
    expect(resumeSkillDefs(['AV']).map((d) => d.name)).toEqual(['av']);
  });

  it('a line written under two jobs is told once in the letter', () => {
    const { body } = writeCoverLetter(fromMaster(master), { company: 'Sample Bistro', title: 'Line Cook' });
    expect(body.match(/200 meals/g)).toHaveLength(1);
  });

  it('every month of a job counts, the first and the last too', () => {
    const now = new Date(2026, 11, 15);
    expect(yearsOfExperience([{ start: '2026-07', end: '2026-09' }], now)).toBe(0.5);
    expect(yearsOfExperience([{ start: '2026-10', end: 'present' }], now)).toBe(0.5);
  });
});

it('a posting that may sponsor a visa is not one that does', () => {
  expect(visaSponsorship('We offer visa sponsorship to every hire.')).toBe('yes');
  expect(visaSponsorship('In some cases we may offer visa sponsorship.')).not.toBe('yes');
});

it('a pay range with "/hr" after its first end only keeps both ends', () => {
  expect(parsePay('Pay: $25/hr - $30')).toMatchObject({ min: 25, max: 30, period: 'hour' });
});
