import { describe, expect, it } from 'vitest';
import { fullMatch, profileFromDraft, quickMatch, titleFit, type MatchProfile } from '../src/match.ts';
import type { Tracked } from '../src/client/local.ts';
import { trackedCsv } from '../src/export.ts';
import { rowHtml } from '../src/render.ts';
import {
  decodeIndex,
  DEFAULT_FILTERS,
  encodeIndex,
  facetCounts,
  filtersFromQuery,
  filtersToQuery,
  formatPay,
  hubOf,
  jobType,
  matches,
  postedLabel,
  safeUrl,
  sortJobs,
  type Job,
} from '../src/shared.ts';

const today = '2026-12-09';
const job = (over: Partial<Job>): Job => ({
  id: 'abc1234defg567',
  title: 'Registered Nurse',
  company: 'Hope Hospital',
  location: 'Dallas, TX',
  moreLocations: 0,
  states: ['TX'],
  country: 'us',
  workplace: 'onsite',
  field: 'healthcare',
  level: 'mid',
  pay: null,
  posted: today,
  skills: [],
  yearsMin: null,
  place: 'Dallas, TX',
  ...over,
});

describe('index file', () => {
  it('round-trips every field', () => {
    const jobs = [
      job({}),
      job({ id: 'x2', company: 'Acme', pay: { min: 40, max: 55, period: 'hour' }, skills: ['sql', 'python'], yearsMin: 3, place: '', country: 'mixed', workplace: 'remote', moreLocations: 2, posted: '2026-11-30' }),
    ];
    const file = JSON.parse(JSON.stringify(encodeIndex(jobs, today)));
    expect(decodeIndex(file)).toEqual(jobs);
    expect(file.companies).toEqual(['Hope Hospital', 'Acme']);
  });

  it('city hubs only for one US state with a city in front', () => {
    expect(hubOf('Austin, TX, United States', ['TX'])).toBe('Austin, TX');
    expect(hubOf('Remote, TX', ['TX'])).toBe('');
    expect(hubOf('Austin, TX; Dallas, TX', ['TX'])).toBe('Austin, TX');
    expect(hubOf('Texas', ['TX'])).toBe('');
  });
});

describe('filters', () => {
  it('round-trip through the URL and ignore junk', () => {
    const f = filtersFromQuery('?q=nurse&field=healthcare,bogus&workplace=remote&posted=7&pay=80000&sort=new&region=any&place=Dallas%2C%20TX');
    expect(f).toMatchObject({ q: 'nurse', fields: ['healthcare'], workplaces: ['remote'], posted: '7', payMin: 80000, sort: 'new', region: 'any', places: ['Dallas, TX'] });
    expect(filtersFromQuery(filtersToQuery(f))).toEqual(f);
    expect(filtersFromQuery('?sort=evil&posted=9')).toMatchObject({ sort: 'rel', posted: '' });
  });

  it('match: words, region, pay, posted', () => {
    const f = { ...DEFAULT_FILTERS };
    expect(matches(job({}), { ...f, q: 'nurse dallas' }, today)).toBe(true);
    expect(matches(job({}), { ...f, q: 'nurse austin' }, today)).toBe(false);
    expect(matches(job({ country: 'intl' }), f, today)).toBe(false);
    expect(matches(job({ country: 'intl' }), { ...f, region: 'any' }, today)).toBe(true);
    expect(matches(job({ pay: { min: 30, max: 45, period: 'hour' } }), { ...f, payMin: 80000 }, today)).toBe(true);
    expect(matches(job({ pay: null }), { ...f, payMin: 40000 }, today)).toBe(false);
    expect(matches(job({ posted: '2026-12-08' }), { ...f, posted: '1' }, today)).toBe(true);
    expect(matches(job({ posted: '2026-12-01' }), { ...f, posted: '7' }, today)).toBe(false);
  });

  it('facet counts ignore their own facet so other options show what they would give', () => {
    const jobs = [job({ id: '1' }), job({ id: '2', field: 'software', title: 'Engineer' }), job({ id: '3', workplace: 'remote' })];
    const c = facetCounts(jobs, { ...DEFAULT_FILTERS, fields: ['healthcare'] }, today);
    expect(c.fields.get('software')).toBe(1);
    expect(c.workplaces.get('remote')).toBe(1);
    expect(c.workplaces.get('onsite')).toBe(1);
    expect(c.posted.get('1')).toBe(2);
  });

  it('sorts newest, by pay, and by relevance (fresh first)', () => {
    const a = job({ id: 'a', posted: '2026-11-01' });
    const b = job({ id: 'b', posted: '2026-12-09', pay: { min: 50000, max: 60000, period: 'year' } });
    const c = job({ id: 'c', posted: '2026-12-05', pay: { min: 40, max: 50, period: 'hour' } });
    expect(sortJobs([a, b, c], { ...DEFAULT_FILTERS, sort: 'new' }, today).map((j) => j.id)).toEqual(['b', 'c', 'a']);
    expect(sortJobs([a, b, c], { ...DEFAULT_FILTERS, sort: 'pay' }, today).map((j) => j.id)).toEqual(['c', 'b', 'a']);
    expect(sortJobs([a, b, c], DEFAULT_FILTERS, today)[0]!.id).toBe('b');
  });
});

describe('display', () => {
  it('pay, posted, type', () => {
    expect(formatPay({ min: 90000, max: 120000, period: 'year' })).toBe('$90k - $120k');
    expect(formatPay({ min: 85, max: 100, period: 'hour' })).toBe('$85 - $100/hr');
    expect(postedLabel(today, today)).toBe('today');
    expect(postedLabel('2026-11-25', today)).toBe('2w ago');
    expect(jobType({ title: 'RN - PRN', level: 'mid' })).toBe('Part-time');
    expect(jobType({ title: 'Data Intern', level: 'intern' })).toBe('Internship');
  });

  it('escapes everything from job boards', () => {
    const html = rowHtml(job({ title: '<img src=x onerror=alert(1)>', company: 'A & "B"' }), today, '/');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
    expect(html).toContain('A &amp; &quot;B&quot;');
  });
});

describe('matching', () => {
  const nurse: MatchProfile = { v: 1, titles: ['Registered Nurse, Telemetry'], skillItems: ['Epic EHR', 'BLS'], skills: ['bls', 'epic ehr'], years: 5, states: ['TX'], remoteOk: true };

  it('titles: shared words, level words ignored, field fallback', () => {
    expect(titleFit('Senior Registered Nurse - ICU', nurse.titles, new Set(['healthcare']), 'healthcare')).toBe(1);
    expect(titleFit('Clinical Pharmacist', nurse.titles, new Set(['healthcare']), 'healthcare')).toBe(0.6);
    expect(titleFit('Software Engineer', nurse.titles, new Set(['healthcare']), 'software')).toBe(0);
  });

  it('a nurse ranks nursing jobs far above engineering jobs', () => {
    const rn = quickMatch(job({}), nurse).score;
    const eng = quickMatch(job({ title: 'Engineer 1 - Manipulation', field: 'engineering', level: 'entry', place: 'Houston, TX' }), nurse).score;
    expect(rn).toBeGreaterThanOrEqual(70);
    expect(eng).toBeLessThan(30);
  });

  it('full text: resume-only skills count, requirements outweigh nice-to-haves', () => {
    const m = fullMatch(job({}), 'Requirements:\n- Epic EHR charting\n- BLS certification\nNice to have:\n- ACLS', nurse);
    expect(m.full).toBe(true);
    expect(m.matched).toEqual(expect.arrayContaining(['epic ehr', 'bls']));
    expect(m.score).toBeGreaterThan(quickMatch(job({}), nurse).score - 1);
  });

  it('out-of-state onsite jobs score lower than in-state ones', () => {
    expect(quickMatch(job({ states: ['NY'], location: 'Albany, NY' }), nurse).score).toBeLessThan(quickMatch(job({}), nurse).score);
  });
});

describe('review fixes', () => {
  it('undated jobs: never "today", never in posted filters, no freshness boost, last when newest', () => {
    const undated = job({ id: 'u', posted: '' });
    const dated = job({ id: 'd', posted: '2026-11-01' });
    expect(postedLabel('', today)).toBe('date not listed');
    expect(matches(undated, { ...DEFAULT_FILTERS, posted: '30' }, today)).toBe(false);
    expect(sortJobs([undated, dated], { ...DEFAULT_FILTERS, sort: 'new' }, today).map((j) => j.id)).toEqual(['d', 'u']);
    const file = JSON.parse(JSON.stringify(encodeIndex([undated], today)));
    expect(decodeIndex(file)[0]!.posted).toBe('');
  });

  it('one-pass facet counts equal counting with the slow per-facet filter', () => {
    const fields = ['healthcare', 'software', 'data'] as const;
    const jobs = Array.from({ length: 300 }, (_, i) =>
      job({ id: `j${i}`, field: fields[i % 3]!, workplace: (['remote', 'hybrid', 'onsite'] as const)[i % 5 % 3]!, level: (['entry', 'mid', 'senior'] as const)[i % 7 % 3]!, place: i % 4 ? 'Dallas, TX' : 'Austin, TX', posted: i % 6 ? `2026-12-0${(i % 9) + 1}` : '', pay: i % 2 ? { min: 50000, max: 50000 + i * 500, period: 'year' } : null, title: i % 3 ? 'Nurse' : 'Engineer' }),
    );
    const filters = [
      DEFAULT_FILTERS,
      { ...DEFAULT_FILTERS, fields: ['healthcare'] as never, posted: '7' as const },
      { ...DEFAULT_FILTERS, workplaces: ['remote'] as never, levels: ['mid'] as never, places: ['Dallas, TX'], q: 'nurse', payMin: 100000 },
    ];
    for (const f of filters) {
      const fast = facetCounts(jobs, f, today);
      const slow = (facet: 'fields' | 'workplaces' | 'levels' | 'places', key: (j: Job) => string) => {
        const m = new Map<string, number>();
        for (const j of jobs) if (matches(j, f, today, facet) && (facet !== 'places' || j.place)) m.set(key(j), (m.get(key(j)) ?? 0) + 1);
        return m;
      };
      expect(fast.fields).toEqual(slow('fields', (j) => j.field));
      expect(fast.workplaces).toEqual(slow('workplaces', (j) => j.workplace));
      expect(fast.levels).toEqual(slow('levels', (j) => j.level));
      expect(fast.places).toEqual(slow('places', (j) => j.place));
    }
  });

  it('only https links are followed', () => {
    expect(safeUrl('https://boards.greenhouse.io/x')).toBe('https://boards.greenhouse.io/x');
    expect(safeUrl('javascript:alert(1)')).toBe('#');
    expect(safeUrl(' JAVASCRIPT:alert(1)')).toBe('#');
    expect(safeUrl('http://x')).toBe('#');
  });

  it('implied skills score but are never listed as on the resume', () => {
    const draft = {
      name: 'x', email: '', phone: '', location: '', linkedin: '', github: '', experienceYears: 3, warnings: [],
      master: { summaries: [], skills: [{ category: 'Tools', items: ['PostgreSQL'] }], experience: [{ title: 'Data Analyst', company: 'A', location: '', start: '2023-01', end: 'present', bullets: [] }], projects: [], certifications: [], education: [] },
    } as never;
    const p = profileFromDraft(draft);
    expect(p.skills).toContain('postgresql');
    expect(p.skills).not.toContain('sql');
    expect(quickMatch(job({ title: 'Data Analyst', field: 'data', skills: ['sql'] }), p).matched).toEqual(['sql']);
  });
});

describe('relevant sort mixes companies', () => {
  it('one company with many fresh jobs does not fill the top', () => {
    const big = Array.from({ length: 20 }, (_, i) => job({ id: `b${i}`, company: 'Big Co', posted: today }));
    const others = Array.from({ length: 5 }, (_, i) => job({ id: `o${i}`, company: `Other ${i}`, posted: '2026-12-07' }));
    const top10 = sortJobs([...big, ...others], DEFAULT_FILTERS, today).slice(0, 10);
    expect(new Set(top10.map((j) => j.company)).size).toBeGreaterThanOrEqual(5);
  });
});

describe('saved jobs export', () => {
  const site = 'https://abravebean.github.io/Applypilot/';
  const tracked: Record<string, Tracked> = {
    s1: { state: 'saved', day: '2026-12-01', job: { id: 's1', title: 'Registered Nurse', company: 'Hope Hospital', location: 'Dallas, TX', url: 'https://boards.example.com/1' } },
    a1: { state: 'applied', day: '2026-12-03', job: { id: 'a1', title: 'Data Analyst, "Senior"', company: 'Acme, Inc.', location: 'Austin, TX\nRemote' } },
    s2: { state: 'saved', day: '2026-12-05', job: { id: 's2', title: '=HYPERLINK("https://evil.example","click")', company: '+Evil', location: '@home', url: 'javascript:alert(1)' } },
  };
  const rows = (csv: string) => csv.replace(/^﻿/, '').split('\r\n');

  it('starts with a byte-order mark and a header so Excel reads it as UTF-8 columns', () => {
    const csv = trackedCsv(tracked, site);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(rows(csv)[0]).toBe('Status,Date,Title,Company,Location,Apply link,ApplyPilot page');
  });

  it('lists applied jobs first, then saved, newest first, like the saved page', () => {
    const r = rows(trackedCsv(tracked, site));
    expect(r.slice(1).map((l) => l.split(',')[0])).toEqual(['Applied', 'Saved', 'Saved']);
    expect(r[2]).toContain('2026-12-05');
    expect(r[3]).toBe('Saved,2026-12-01,Registered Nurse,Hope Hospital,"Dallas, TX",https://boards.example.com/1,https://abravebean.github.io/Applypilot/job/?id=s1');
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(trackedCsv(tracked, site)).toContain('Applied,2026-12-03,"Data Analyst, ""Senior""","Acme, Inc.","Austin, TX\nRemote",,https://abravebean.github.io/Applypilot/job/?id=a1');
  });

  it('job-board text never becomes a spreadsheet formula, and only https links are kept', () => {
    const line = rows(trackedCsv(tracked, site))[2]!;
    expect(line).toBe(`Saved,2026-12-05,"'=HYPERLINK(""https://evil.example"",""click"")",'+Evil,'@home,,https://abravebean.github.io/Applypilot/job/?id=s2`);
  });

  it('a leading minus, tab or carriage return is neutralized too', () => {
    const t: Record<string, Tracked> = { x: { state: 'saved', day: '2026-12-02', job: { id: 'x', title: '\t=1', company: '-1+2', location: '\r=3' } } };
    expect(rows(trackedCsv(t, site))[1]).toBe(`Saved,2026-12-02,'\t=1,'-1+2,"'\r=3",,https://abravebean.github.io/Applypilot/job/?id=x`);
  });

  it('is just the header when nothing is tracked', () => {
    expect(rows(trackedCsv({}, site))).toEqual(['Status,Date,Title,Company,Location,Apply link,ApplyPilot page']);
  });
});
