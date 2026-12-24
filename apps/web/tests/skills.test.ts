/**
 * Skills on the site: searching by a skill, the "Asks for" note on a row, saved profiles keeping up with the
 * skill dictionary, and what the fit report and interview practice say about licenses and kinds of work.
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { SKILL_KIND, SKILLS_VERSION } from '@applypilot/core/ranking/skills.ts';
import { describe, expect, it } from 'vitest';
import { fitReport } from '../src/fit.ts';
import { interviewPrep } from '../src/interview.ts';
import { fullMatch, profileFromDraft, quickMatch, type MatchProfile } from '../src/match.ts';
import { refreshProfile, stampProfile, type StoredProfile } from '../src/profile-refresh.ts';
import { rowHtml } from '../src/render.ts';
import { decodeIndex, DEFAULT_FILTERS, encodeIndex, facetCounts, INDEX_PRACTICES, matches, skillsFoundBy, sortJobs, type Job } from '../src/shared.ts';

const today = '2026-12-09';
const job = (over: Partial<Job>): Job => ({
  id: 'abc1234defg567',
  title: 'Warehouse Associate',
  company: 'Northside Supply',
  location: 'Reno, NV',
  moreLocations: 0,
  states: ['NV'],
  country: 'us',
  workplace: 'onsite',
  field: 'operations',
  level: 'entry',
  pay: null,
  posted: today,
  skills: [],
  yearsMin: null,
  place: 'Reno, NV',
  otherPlaces: [],
  ...over,
});
const profile = (over: Partial<MatchProfile> = {}): MatchProfile => ({ v: 1, titles: ['Warehouse Associate'], skillItems: [], skills: [], years: 3, states: [], remoteOk: true, ...over });
const found = (j: Job, q: string) => matches(j, { ...DEFAULT_FILTERS, q }, today);

describe('searching by a skill', () => {
  const asksForklift = job({ id: 'wh', skills: ['forklift', 'inventory'] });
  const forkliftTitle = job({ id: 'op', title: 'Forklift Operator', posted: '2026-11-20' });

  it('finds a job whose posting asks for the skill, and says which skill found it', () => {
    expect(found(asksForklift, 'forklift')).toBe(true);
    expect(skillsFoundBy(asksForklift, 'forklift')).toEqual(['forklift']);
    expect(found(job({ skills: ['inventory'] }), 'forklift')).toBe(false);
    // The title already holds the search: found as before, with nothing to explain.
    expect(found(forkliftTitle, 'forklift')).toBe(true);
    expect(skillsFoundBy(forkliftTitle, 'forklift')).toEqual([]);
  });

  it('reads the search the way postings are read: other spellings, and a license that includes another', () => {
    expect(found(job({ skills: ['bls'] }), 'basic life support')).toBe(true);
    expect(found(job({ skills: ['excel'] }), 'microsoft excel')).toBe(true);
    expect(found(job({ skills: ['excel'] }), 'excel')).toBe(true);
    // A Class A CDL is a CDL; a Class B is not a Class A.
    expect(found(job({ skills: ['cdl class a'] }), 'cdl')).toBe(true);
    expect(found(job({ skills: ['cdl class a'] }), 'class a cdl')).toBe(true);
    expect(found(job({ skills: ['cdl class b'] }), 'class a cdl')).toBe(false);
    // The note names the skill searched for when the posting asks for it, else the one that includes it.
    expect(skillsFoundBy(job({ skills: ['cdl', 'cdl class a'] }), 'cdl')).toEqual(['cdl']);
    expect(skillsFoundBy(job({ skills: ['cdl class a'] }), 'cdl')).toEqual(['cdl class a']);
  });

  it('a word that names no skill never matches through one', () => {
    expect(found(job({ skills: ['project management'] }), 'manager')).toBe(false);
    expect(found(job({ skills: ['customer service'] }), 'service')).toBe(false);
    expect(found(job({ skills: ['javascript'] }), 'java')).toBe(false);
    expect(found(job({ skills: ['customer service'] }), 'customer service')).toBe(true);
  });

  it('each word can be in the listing or name a skill', () => {
    expect(found(asksForklift, 'forklift reno')).toBe(true);
    expect(found(asksForklift, 'forklift dallas')).toBe(false);
    expect(skillsFoundBy(asksForklift, 'forklift reno')).toEqual(['forklift']);
  });

  it('exact-title search stays on titles', () => {
    expect(matches(asksForklift, { ...DEFAULT_FILTERS, q: 'forklift', exact: true }, today)).toBe(false);
    expect(matches(forkliftTitle, { ...DEFAULT_FILTERS, q: 'forklift', exact: true }, today)).toBe(true);
  });

  it('jobs found only by a skill come after the ones whose title matched, however fresh', () => {
    const f = { ...DEFAULT_FILTERS, q: 'forklift' };
    expect(sortJobs([asksForklift, forkliftTitle], f, today).map((j) => j.id)).toEqual(['op', 'wh']);
    // A resume ranks jobs within what was searched for; it does not put another job above the one asked for.
    const score = (j: Job) => (j.id === 'wh' ? 95 : 40);
    expect(sortJobs([forkliftTitle, asksForklift], f, today, score).map((j) => j.id)).toEqual(['op', 'wh']);
    for (const sort of ['match', 'new', 'pay'] as const) expect(sortJobs([asksForklift, forkliftTitle], { ...f, sort }, today, score).map((j) => j.id)).toEqual(['op', 'wh']);
  });

  it('the filter counts include them', () => {
    const c = facetCounts([asksForklift, forkliftTitle, job({ id: 'no' })], { ...DEFAULT_FILTERS, q: 'forklift' }, today);
    expect(c.fields.get('operations')).toBe(2);
  });

  it('the row says what the posting asks for, escaped, two skills at most', () => {
    expect(rowHtml(asksForklift, today, '/', undefined, undefined, ['forklift'])).toContain('<span class="asks">Asks for forklift</span>');
    expect(rowHtml(asksForklift, today, '/', undefined, undefined, ['a', 'b', 'c'])).toContain('Asks for a, b<');
    expect(rowHtml(asksForklift, today, '/', undefined, undefined, ['<b>x</b>'])).toContain('Asks for &lt;b&gt;x&lt;/b&gt;');
    expect(rowHtml(asksForklift, today, '/')).not.toContain('Asks for');
  });
});

describe('a saved profile keeps up with the skill dictionary', () => {
  const master: MasterResume = {
    contact: { name: 'Maria Lopez', location: 'Dallas, TX', phone: '', email: '' },
    summaries: [{ id: 's', approved: true, text: 'Nurse with six years in intensive care.' }],
    skills: [{ category: 'Clinical', items: ['Epic EHR', 'BLS', 'SQL'] }],
    experience: [
      { id: 'hope', title: 'Registered Nurse, ICU', company: 'Hope Hospital', location: null, start: '2019-01', end: 'present', bullets: [{ id: 'b1', text: 'Provided wound care for 6 patients a shift' }] },
    ],
    projects: [],
    certifications: [],
    education: [{ line: 'Associate Degree in Nursing, Dallas College' }],
  };
  // As saved before the dictionary knew nursing: "epic ehr" was only this person's own skill, and they had
  // taken SQL off their list by hand.
  const old: StoredProfile = { v: 1, titles: ['Registered Nurse, ICU'], skillItems: ['Epic EHR', 'BLS', 'SQL'], skills: ['bls', 'epic ehr'], years: 6, states: ['TX'], remoteOk: true };

  it('reads the saved resume again, adding only skills that are new to the dictionary', () => {
    const next = refreshProfile(old, () => ({ master }));
    expect(next.skills).toEqual(['bls', 'epic', 'icu', 'rn', 'wound care']);
    expect(next.dict).toBe(SKILLS_VERSION);
    // Everything else is as the person left it.
    expect({ ...next, skills: old.skills, dict: undefined }).toEqual({ ...old, dict: undefined });
  });

  it('every skill it adds is named on the resume, and one the person removed stays removed', () => {
    const next = refreshProfile(old, () => ({ master }));
    const onResume = profileFromDraft({ master, experienceYears: 6 } as Parameters<typeof profileFromDraft>[0]).skills;
    for (const s of next.skills) expect(onResume).toContain(s);
    expect(onResume).toContain('sql');
    expect(next.skills).not.toContain('sql');
  });

  it('without a saved resume it reads the profile’s own titles and skill lines', () => {
    expect(refreshProfile(old, () => null).skills).toEqual(['bls', 'epic', 'icu', 'rn']);
  });

  it('a current profile is left alone, and the resume is not read', () => {
    const current = stampProfile(old);
    expect(current.dict).toBe(SKILLS_VERSION);
    expect(refreshProfile(current, () => {
      throw new Error('not needed');
    })).toBe(current);
  });

  it('an older profile matches a nursing job even before it is refreshed', () => {
    const m = fullMatch(job({ title: 'Registered Nurse', field: 'healthcare' }), 'Requirements:\n- Epic EHR charting\n- BLS certification', old);
    expect(m.matched).toEqual(expect.arrayContaining(['epic', 'bls']));
  });
});

describe('the fit report and licenses', () => {
  const nurseJob = job({ title: 'Home Health Nurse', company: 'Acme Health', field: 'healthcare' });
  const posting = 'Requirements:\n- Active RN license and BLS\n- Wound care experience\n- Valid driver\'s license\nNice to have:\n- Bilingual (English/Spanish)';

  it('a missing license or certification leads, apart from other skills', () => {
    const r = fitReport(nurseJob, posting, profile({ titles: ['Caregiver'], skillItems: ['Wound care'], skills: ['wound care'] }));
    const first = r.gaps.findIndex((g) => g.startsWith('Asks for a license or certification your resume doesn’t name: '));
    expect(r.gaps[first]).toBe('Asks for a license or certification your resume doesn’t name: bls, driver\'s license, rn');
    expect(first).toBe(0);
    // Seven asks: the title's home health, then RN, BLS, wound care, a driver's license, bilingual, Spanish.
    expect(r.reasons).toContain('Your resume names 1 of 7 skills it asks for: wound care');
    expect(r.gaps).toContain('Nice-to-haves your resume doesn’t name: bilingual, spanish');
  });

  it('a license that includes the one asked for counts, and says which the resume names', () => {
    const trucking = job({ title: 'Team Member', field: 'operations' });
    const r = fitReport(trucking, 'Requirements:\n- CDL required', profile({ skillItems: ['Class A CDL'], skills: ['cdl class a'] }));
    expect(r.reasons).toContain('Your resume names 1 of 1 skills it asks for: cdl (from cdl class a)');
    expect(r.gaps.some((g) => g.includes('license or certification'))).toBe(false);
  });

  it('the employer’s own name is not a skill it asks for', () => {
    const atSalesforce = job({ title: 'Account Executive', company: 'Salesforce', field: 'sales' });
    const text = 'Requirements:\n- 3 years of B2B sales\n- You know why customers choose Salesforce';
    expect([...fullMatch(atSalesforce, text, profile()).missing]).not.toContain('salesforce');
    expect([...fullMatch({ ...atSalesforce, company: 'Acme' }, text, profile()).missing]).toContain('salesforce');
  });
});

describe('the quick score weighs what kind of skill is asked', () => {
  it('a tool or license counts fully, a general kind of work half', () => {
    const asks = job({ skills: ['customer service', 'inventory management', 'forklift', 'excel'] });
    const hasTool = quickMatch(asks, profile({ skills: ['forklift'] }));
    const hasWork = quickMatch(asks, profile({ skills: ['customer service'] }));
    expect(hasTool.matched).toEqual(['forklift']);
    expect(hasWork.matched).toEqual(['customer service']);
    // One skill held of the same four: the tool is worth twice the kind of work.
    expect(hasTool.skillScore).toBeGreaterThan(hasWork.skillScore);
  });

  it('with nothing asked it stays the neutral guess', () => {
    expect(quickMatch(job({}), profile({ skills: ['forklift'] })).matched).toEqual([]);
  });
});

describe('interview practice asks about a skill by its kind', () => {
  const questions = (posting: string) => interviewPrep(posting, null).map((i) => i.question);

  it('a license: in the posting’s own words, asked as something earned', () => {
    expect(questions('Requirements:\n- Active RN license')).toContain('They ask for “RN license”. Tell me about yours: when you earned it, and where you have used it since.');
  });

  it('a kind of work: experience with it, named plainly when the posting names the job that does it', () => {
    expect(questions('Requirements:\n- 2 years of customer service')).toContain('Tell me about your experience with customer service. What did you do, and how did it turn out?');
    expect(questions('Requirements:\n- 1 year as a bartender')).toContain('Tell me about your experience with bartending. What did you do, and how did it turn out?');
  });

  it('a tool: a time you used it, as before', () => {
    expect(questions('Requirements:\n- Advanced Excel')).toContain('Tell me about a time you used Excel. What was the situation, and what was the result?');
  });
});

describe('skills in the index file', () => {
  it('numbers skills into one table and keeps every tool and license but only the first kinds of work', () => {
    const practices = [...SKILL_KIND].filter(([, kind]) => kind === 'practice').map(([name]) => name).slice(0, INDEX_PRACTICES + 2);
    const skills = ['forklift', 'cdl', ...practices];
    const file = JSON.parse(JSON.stringify(encodeIndex([job({ skills }), job({ id: 'x2', skills: ['forklift'] })], today)));
    expect(file.skills.filter((s: string) => s === 'forklift')).toHaveLength(1);
    const [first, second] = decodeIndex(file);
    expect(first!.skills).toEqual(['forklift', 'cdl', ...practices.slice(0, INDEX_PRACTICES)]);
    expect(second!.skills).toEqual(['forklift']);
  });

  it('still reads an older index whose skills are names joined by |', () => {
    const file = JSON.parse(JSON.stringify(encodeIndex([job({ skills: ['forklift'] })], today)));
    delete file.skills;
    file.jobs[0][14] = 'forklift|osha';
    expect(decodeIndex(file)[0]!.skills).toEqual(['forklift', 'osha']);
  });
});
