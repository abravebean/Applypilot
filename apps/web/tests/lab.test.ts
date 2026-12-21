/** Mission control's engine: job links to ids, and eight agents that never invent a line or press Submit. */
import { describe, expect, it } from 'vitest';
import { configFromSetup } from '@applypilot/core/onboard/setup.ts';
import { fromMaster } from '@applypilot/core/tailoring/validator.ts';
import { renderResumePdf } from '@applypilot/core/tailoring/resume-pdf.ts';
import { jobId } from '@applypilot/crawler/src/classify.ts';
import { linesOf, requirementsOf, runMission, withKept, type LabJob, type LabPerson } from '../src/lab/mission.ts';
import { PERSONAS, SAMPLE_JOBS } from '../src/lab/personas.ts';
import { boardRef, idForRef } from '../src/lab/url.ts';
import { bootstrapLift, buildMatrix, hungarian, rng } from '../src/lab/matrix.ts';
import { chars, optimize, screen, type Lexicon } from '../src/lab/optimize.ts';
import { auc, callOf, conformal, fit, reliability, trainMatcher } from '../src/lab/calibrate.ts';
import { findBlockers } from '@applypilot/core/ranking/blockers.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { CRITIC_MAX_COST, PAGE_BUDGET } from '../src/lab/mission.ts';

const TODAY = '2026-12-11';
const personOf = (id: string, own = false): LabPerson => {
  const p = PERSONAS.find((x) => x.id === id)!;
  const config = configFromSetup(p.setup);
  return { master: config.master, titles: p.setup.targets.titles, years: p.setup.experienceYears, config: own ? null : config, fictional: !own, states: [p.setup.location.state] };
};
const jobOf = (persona: string, patch: Partial<LabJob> = {}): LabJob => {
  const s = SAMPLE_JOBS.find((j) => j.persona === persona)!;
  return { id: s.id, title: s.title, company: s.company, description: s.description, location: s.location, workplace: s.workplace, posted: '2026-12-09', url: '', ...patch };
};
const strip = (m: ReturnType<typeof runMission>) => JSON.stringify({ ...m, totalMs: 0, agents: m.agents.map((a) => ({ ...a, ms: 0 })) });

describe('job links', () => {
  it('reads Greenhouse, Lever and Ashby links into the id the crawler gives that posting', () => {
    const gh = boardRef('https://boards.greenhouse.io/Acme/jobs/4012345?gh_src=x')!;
    expect(gh).toEqual({ ats: 'greenhouse', slug: 'acme', sourceJobId: '4012345' });
    expect(idForRef(gh)).toBe(jobId('greenhouse:acme', '4012345'));
    expect(boardRef('https://job-boards.greenhouse.io/acme/jobs/77')?.sourceJobId).toBe('77');
    expect(boardRef('https://boards.greenhouse.io/embed/job_app?for=acme&token=88')).toEqual({ ats: 'greenhouse', slug: 'acme', sourceJobId: '88' });
    const uuid = '0b0e1c9a-1234-4d5e-8f90-abcdef012345';
    expect(boardRef(`https://jobs.lever.co/acme/${uuid}/apply`)).toEqual({ ats: 'lever', slug: 'acme', sourceJobId: uuid });
    expect(boardRef(`https://jobs.ashbyhq.com/acme/${uuid}`)).toEqual({ ats: 'ashby', slug: 'acme', sourceJobId: uuid });
  });

  it('refuses anything else instead of guessing', () => {
    for (const bad of ['', 'not a url', 'javascript:alert(1)', 'https://www.linkedin.com/jobs/view/123', 'https://evil.example/boards.greenhouse.io/acme/jobs/1', 'https://jobs.lever.co/acme/not-a-uuid', 'https://jobs.lever.co/%E0%A4%A/x']) expect(boardRef(bad)).toBeNull();
  });
});

describe('mission', () => {
  for (const p of PERSONAS) {
    it(`${p.id}: twelve agents, a validated resume of only the person's own lines, and Submit never pressed`, async () => {
      const person = personOf(p.id);
      const m = runMission(jobOf(p.id), person, { today: TODAY });
      expect(m.agents.map((a) => a.id)).toEqual(['intake', 'skills', 'walls', 'odds', 'evidence', 'swarm', 'optimizer', 'critic', 'proof', 'writer', 'pilot', 'director']);
      expect(m.violations).toEqual([]);
      expect(m.verified).toBe(m.provenance.length);
      const own = new Set([...person.master.experience.flatMap((e) => e.bullets.map((b) => b.text)), ...person.master.projects.flatMap((x) => x.bullets.map((b) => b.text)), ...person.master.summaries.map((s) => s.text)]);
      for (const line of m.provenance) expect(own.has(line.text)).toBe(true);
      for (const c of m.swarm.candidates) expect(c.valid).toBe(true);
      // The search is exact: its incremental score is the real one, and no strategy that fits beats it.
      const o = m.optimum!;
      expect(o.complete).toBe(true);
      expect(o.leafScore).toBe(o.screen.total);
      for (const c of m.swarm.candidates) if (chars(c.resume) <= PAGE_BUDGET) expect(o.screen.total).toBeGreaterThanOrEqual(c.screen.total);
      expect(o.front.length).toBeGreaterThan(0);
      // The held-out interval brackets its mean.
      expect(m.critic.ci.lo).toBeLessThanOrEqual(m.critic.ci.mean);
      expect(m.critic.ci.hi).toBeGreaterThanOrEqual(m.critic.ci.mean);
      for (const r of m.critic.rounds) if (r.accepted) expect(r.heldAfter).toBeGreaterThan(r.heldBefore);
      // Without the on-device model, word overlap is at chance on the labelled set, so evidence isn't claimed and
      // the call is "review", saying why (tests/lab-model.test.ts covers the same missions with the model).
      expect(m.matcher.informative).toBe(false);
      expect(m.coverage).toBeNull();
      expect(m.verdict.call).toBe('review');
      expect(m.verdict.why.join(' ')).toMatch(/not checked/);
      // No guessed answers: salary and the felony question are left for the person.
      expect(m.form.find((r) => /salary/i.test(r.label))?.outcome).toBe('asks-you');
      expect(m.form.find((r) => /felony/i.test(r.label))?.outcome).toBe('asks-you');
      expect(m.agents.find((a) => a.id === 'pilot')!.lines.at(-1)).toMatchObject({ kind: 'stop', text: expect.stringContaining('Submit: not pressed') });
      // The cover letter's bullets are the resume's own.
      const quoted = m.final.experience.flatMap((e) => e.bullets).filter((b) => m.letter.text.includes(b.text));
      expect(quoted.length).toBeGreaterThan(0);
      for (const para of m.letter.text.split('\n').filter((l) => /^[-•]/.test(l.trim()))) expect([...own].some((t) => para.includes(t))).toBe(true);
      const { pages } = await renderResumePdf(m.final);
      expect(pages).toBe(1);
    });
  }

  it('is deterministic: the same job and resume give the same trace', () => {
    expect(strip(runMission(jobOf('swe'), personOf('swe'), { today: TODAY }))).toBe(strip(runMission(jobOf('swe'), personOf('swe'), { today: TODAY })));
  });

  it("with the visitor's own resume, odds and personal questions are left to them, not guessed", () => {
    const m = runMission(jobOf('data'), personOf('data', true), { today: TODAY });
    expect(m.odds).toBeNull();
    expect(m.agents.find((a) => a.id === 'odds')!.status).toBe('warn');
    const personal = m.form.filter((r) => /authorized|sponsorship|salary|felony/i.test(r.label));
    expect(personal.every((r) => r.outcome === 'asks-you')).toBe(true);
    expect(m.form.find((r) => r.label === 'Email')?.value).toBe(personOf('data').master.contact.email);
  });

  it('the nurse’s license is found in her certifications, by meaning, not by a skill list', () => {
    const m = runMission(jobOf('rn'), personOf('rn'), { today: TODAY });
    const i = m.evidence.reqs.findIndex((r) => /Texas RN license/.test(r.text));
    expect(m.evidence.units[m.evidence.pairs[i]!.unit!]!.text).toBe('RN license (Texas)');
  });

  it("the employer's name is never a missing keyword or skill to add", () => {
    const description = 'Requirements:\n- Expert SQL and Python\n- Experience with Datadog dashboards\n- Datadog monitoring for the Datadog Cloud team';
    const m = runMission(jobOf('data', { company: 'Datadog', description }), personOf('data'), { today: TODAY });
    expect(m.asked.map((a) => a.skill)).not.toContain('datadog');
    expect(m.keywords.missing.filter((k) => /datadog|cloud/.test(k))).toEqual([]);
  });

  it('years asked are checked against the role dates, and too few is a gap, never padded', () => {
    const m = runMission(jobOf('data', { description: 'Requirements:\n- 9+ years of analytics experience\n- Expert SQL' }), personOf('data'), { today: TODAY });
    const i = m.evidence.reqs.findIndex((r) => /9\+ years/.test(r.text));
    expect(m.evidence.pairs[i]!.unit).toBeNull();
    expect(m.critic.gaps).toContain('9+ years of analytics experience');
  });

  it('overlapping roles are counted once, never twice', () => {
    const own = personOf('data', true);
    own.master = structuredClone(own.master);
    // Two roles over the same two years: still 2 years, not 4.
    own.master.experience = own.master.experience.slice(0, 2).map((e) => ({ ...e, start: '2023-01', end: '2024-12' }) as typeof e);
    const m = runMission(jobOf('data', { description: 'Requirements:\n- 3+ years of analytics experience' }), own, { today: TODAY });
    const years = m.evidence.units.find((u) => u.where === 'Role dates')!;
    expect(years.text).toMatch(/^2 years/);
  });

  it('the critic gives up at most CRITIC_MAX_COST screener points in total', () => {
    for (const p of PERSONAS) {
      const m = runMission(jobOf(p.id), personOf(p.id), { today: TODAY });
      const start = (m.optimum ?? m.swarm.candidates.find((c) => c.id === m.swarm.champion)!).screen.total;
      expect(start - m.critic.final.screen.total).toBeLessThanOrEqual(CRITIC_MAX_COST);
    }
  });

  it('a resume with missing role dates never shows "NaN" and never invents years', () => {
    const own = personOf('swe', true);
    own.master = structuredClone(own.master);
    for (const e of own.master.experience) e.start = '' as typeof e.start;
    const m = runMission(jobOf('swe'), own, { today: TODAY });
    expect(JSON.stringify(m)).not.toMatch(/NaN/);
    expect(m.evidence.units.some((u) => u.where === 'Role dates')).toBe(false);
  });

  it('the director skips a job in another line of work and asks for review when there are deal-breakers', () => {
    expect(runMission(jobOf('swe'), personOf('rn'), { today: TODAY }).verdict.call).toBe('skip');
    const walled = runMission(jobOf('swe', { description: `${jobOf('swe').description}\nRequirements:\n- An active Top Secret clearance is required.` }), personOf('swe'), { today: TODAY });
    expect(walled.verdict.call).toBe('skip');
    const flagged = runMission(jobOf('swe', { description: `${jobOf('swe').description}\nRequirements:\n- Bachelor's degree in Computer Science required.` }), personOf('swe'), { today: TODAY });
    expect(flagged.checks.map((c) => c.kind)).toContain('degree');
    expect(flagged.verdict.call).toBe('review');
  });

  it('flags deal-breakers with the posting’s own words', () => {
    const m = runMission(jobOf('swe', { description: `${jobOf('swe').description}\nRequirements:\n- Must be a US citizen.\n- An active Top Secret clearance is required.` }), personOf('swe'), { today: TODAY });
    expect(m.checks.map((c) => c.kind)).toEqual(expect.arrayContaining(['clearance', 'citizenship']));
    expect(m.checks.find((c) => c.kind === 'clearance')!.evidence).toContain('Top Secret');
  });

  it('survives hostile and empty postings without inventing anything', () => {
    const evil = `<img src=x onerror=alert(1)>\n${'Requirements:\n- <script>x</script> TypeScript\n'.repeat(50)}`;
    const m = runMission(jobOf('swe', { title: '<b>Engineer</b>', description: evil }), personOf('swe'), { today: TODAY });
    expect(m.violations).toEqual([]);
    const empty = runMission(jobOf('rn', { description: '' }), personOf('rn'), { today: TODAY });
    expect(empty.violations).toEqual([]);
    // The title is part of the posting: "Registered Nurse - Cardiovascular ICU" names a license and two kinds of
    // work. Nothing else may appear from an empty description. (This was [] while nursing was not in the dictionary.)
    expect(empty.asked.map((a) => a.skill)).toEqual(['cardiology', 'icu', 'rn']);
  });
});

describe('optimizer and critic', () => {
  const lex: Lexicon = { asked: new Map([['python', 3], ['sql', 2], ['aws', 2], ['react', 1]]), total: 8, extra: [], titleWords: new Set(['engineer']) };
  const big = () => {
    const m = structuredClone(personOf('swe').master);
    const extra = ['Wrote Python jobs on AWS that cut costs 20%', 'Tuned SQL queries for 3 dashboards', 'Built React pages for 2 teams', 'Ran on-call for 40 services', 'Wrote Python and SQL reports each week', 'Moved 6 apps to AWS'];
    for (const e of m.experience) e.bullets.push(...extra.map((text, i) => ({ id: `${e.id}-x${i}`, text, tags: [] }) as (typeof e.bullets)[number]));
    return m;
  };

  it('cuts a resume too large to search to its strongest lines, says so, and still scores what it returns exactly', () => {
    const o = optimize(big(), lex, PAGE_BUDGET)!;
    expect(o.complete).toBe(false);
    expect(o.searched).toBeLessThanOrEqual(300_000);
    expect(o.leafScore).toBe(screen(o.resume, lex, PAGE_BUDGET).total);
    expect(chars(o.resume)).toBeLessThanOrEqual(PAGE_BUDGET);
  });

  it('returns the true best page: checked against brute force over every page of a small resume', () => {
    const m = structuredClone(personOf('swe').master);
    m.experience = m.experience.slice(0, 2).map((e) => ({ ...e, bullets: e.bullets.slice(0, 3) }));
    m.projects = m.projects.map((p) => ({ ...p, bullets: [...p.bullets, { id: 'b2', text: 'Wrote SQL checks for the plugin release on AWS.', tags: [] } as (typeof p.bullets)[number]] }));
    for (const budget of [700, 1200, 5000]) {
      const o = optimize(m, lex, budget)!;
      const subsets = <T,>(xs: T[], min: number, max: number): T[][] => {
        const out: T[][] = [];
        for (let k = 0; k < 1 << xs.length; k++) {
          const sub = xs.filter((_, i) => k & (1 << i));
          if (sub.length >= min && sub.length <= max) out.push(sub);
        }
        return out;
      };
      // Every subset with every lead line (only the first line's position matters to the screeners).
      const leads = <T,>(sub: T[]) => (sub.length < 2 ? [sub] : sub.map((l) => [l, ...sub.filter((x) => x !== l)]));
      let best = -1;
      for (const sum of m.summaries.filter((x) => x.approved))
        for (const a of subsets(m.experience[0]!.bullets, 1, 5).flatMap(leads))
          for (const b of subsets(m.experience[1]!.bullets, 1, 5).flatMap(leads))
            for (const p of subsets(m.projects[0]!.bullets, 0, 2)) {
              const r = { ...o.resume, summary: { id: sum.id, text: sum.text }, experience: [{ ...o.resume.experience[0]!, bullets: a }, { ...o.resume.experience[1]!, bullets: b }], projects: [{ ...o.resume.projects[0]!, bullets: p }] };
              if (chars(r) <= budget) best = Math.max(best, screen(r, lex, budget).total);
            }
      expect(o.complete).toBe(true);
      expect(o.screen.total).toBe(best);
    }
  });

  it('never puts two lines starting with the same word in one role or project ("Wrote ... Wrote ...")', () => {
    const lead = (t: string) => t.split(' ')[0]!.toLowerCase();
    const o = optimize(big(), lex, PAGE_BUDGET)!;
    for (const sec of [...o.resume.experience, ...o.resume.projects]) {
      const leads = sec.bullets.map((b) => lead(b.text));
      expect(new Set(leads).size, leads.join(',')).toBe(leads.length);
    }
  });

  it('a role listed without bullet points still gets a page', () => {
    const m = structuredClone(personOf('swe').master);
    m.experience[2]!.bullets = [];
    expect(optimize(m, lex, PAGE_BUDGET)).not.toBeNull();
  });

  it('keeps a forced line on the page even when cutting, and returns null when nothing fits', () => {
    const m = big();
    const weakest = m.experience[0]!.bullets.find((b) => b.text.startsWith('Ran on-call'))!;
    const id = `${m.experience[0]!.id}:${weakest.id}`;
    const o = optimize(m, lex, PAGE_BUDGET, new Set([id]))!;
    expect(o.resume.experience[0]!.bullets.some((b) => b.text === weakest.text)).toBe(true);
    expect(optimize(m, lex, 10)).toBeNull();
  });

  it('the critic accepts only rounds that add proof, and never asks for the same line twice', () => {
    for (const p of PERSONAS) {
      const m = runMission(jobOf(p.id), personOf(p.id), { today: TODAY });
      for (const r of m.critic.rounds) if (r.accepted) expect(r.heldAfter).toBeGreaterThan(r.heldBefore);
      expect(new Set(m.critic.rounds.map((r) => r.line)).size).toBe(m.critic.rounds.length);
      // The optimizer's own page is tested against the evidence matrix it never saw.
      expect(m.critic.ciOptimizer.lo).toBeLessThanOrEqual(m.critic.ciOptimizer.mean);
    }
  });

  it('never asks the resume to prove a salary or benefits line', () => {
    const reqs = requirementsOf(classifyLines('Requirements:\n- 3 years of Python\n- Salary range: $165,000 - $205,000 per year\n- Pay: $40 - $55 per hour\n- Benefits: health, dental'));
    expect(reqs.map((r) => r.text)).toEqual(['3 years of Python']);
  });

  it('reads "requires U.S. citizenship" as a deal-breaker', () => {
    const b = findBlockers(classifyLines('Requirements:\n- This role requires U.S. citizenship.\n- 3 years of Python'), { requiresSponsorship: false });
    expect(b.map((x) => x.kind)).toContain('citizenship');
  });
});

describe('model pin', () => {
  it('the build and the model script pin the same int8 model and vocabulary', async () => {
    const { readFileSync } = await import('node:fs');
    const { MINILM_INT8_SHA256, MINILM_VOCAB_SHA256 } = await import('../src/lab/embed/card.ts');
    const py = readFileSync(new URL('../scripts/fetch-model.py', import.meta.url), 'utf8');
    expect(py).toContain(`INT8_SHA256 = "${MINILM_INT8_SHA256}"`);
    expect(py).toContain(`VOCAB_SHA256 = "${MINILM_VOCAB_SHA256}"`);
  });
});

describe('matcher statistics', () => {
  it('conformal cut-offs keep their promise on exchangeable scores', () => {
    const r = rng(5);
    const neg = Array.from({ length: 400 }, () => r() * 0.6);
    const pos = Array.from({ length: 400 }, () => 0.4 + r() * 0.6);
    const cut = conformal(neg.slice(0, 200), pos.slice(0, 200), 0.1);
    // On fresh draws from the same distributions, at most about 10% cross each line.
    expect(neg.slice(200).filter((p) => p > cut.hi).length / 200).toBeLessThanOrEqual(0.15);
    expect(pos.slice(200).filter((p) => p < cut.lo).length / 200).toBeLessThanOrEqual(0.15);
    expect(callOf(cut.hi + 0.01, cut)).toBe('yes');
    expect(callOf(cut.lo - 0.01, cut)).toBe('no');
  });

  it('AUC and reliability are computed exactly', () => {
    expect(auc([0.9, 0.8, 0.1, 0.2], [1, 1, 0, 0])).toBe(1);
    expect(auc([0.5, 0.5], [1, 0])).toBe(0.5);
    const rel = reliability([0.05, 0.07, 0.95], [0, 1, 1]);
    expect(rel.map((b) => [b.rate, b.n])).toEqual([[0.5, 2], [1, 1]]);
    expect(rel[0]!.p).toBeCloseTo(0.06, 10);
  });

  it('the word-overlap matcher reports cross-validated numbers with an interval, and is the same every run', () => {
    const m = trainMatcher();
    expect(m.mode).toBe('lexical');
    const x = m.models[0]!.metrics;
    expect(x.aucLo).toBeLessThanOrEqual(x.auc);
    expect(x.aucHi).toBeGreaterThanOrEqual(x.auc);
    expect(x.ece).toBeGreaterThanOrEqual(0);
    expect(m.hi).toBeGreaterThan(m.lo);
    expect(trainMatcher()).toBe(m);
  });

  it('robustness and load-bearing lines describe the page that was picked', () => {
    for (const p of PERSONAS) {
      const m = runMission(jobOf(p.id), personOf(p.id), { today: TODAY });
      expect(m.critic.robust).toBeGreaterThanOrEqual(0);
      expect(m.critic.robust).toBeLessThanOrEqual(1);
      const page = [m.final.summary.text, ...m.final.experience.flatMap((e) => e.bullets.map((b) => b.text)), ...m.final.projects.flatMap((x) => x.bullets.map((b) => b.text))];
      for (const l of m.critic.loadBearing) expect(page).toContain(l.line);
    }
  });
});

describe('solvers', () => {
  it('the Hungarian algorithm finds the best one-to-one pairing (checked against brute force)', () => {
    const rand = rng(42);
    const perms = (n: number, k: number): number[][] => (k === 0 ? [[]] : perms(n, k - 1).flatMap((p) => Array.from({ length: n }, (_, j) => j).filter((j) => !p.includes(j)).map((j) => [...p, j])));
    for (let t = 0; t < 30; t++) {
      const rows = 1 + Math.floor(rand() * 4);
      const cols = rows + Math.floor(rand() * 3);
      const w = Array.from({ length: rows }, () => Array.from({ length: cols }, () => Math.round(rand() * 100) / 100));
      const got = hungarian(w);
      expect(new Set(got).size).toBe(rows);
      const value = (a: number[]) => a.reduce((n, j, i) => n + w[i]![j]!, 0);
      const best = Math.max(...perms(cols, rows).map(value));
      expect(value(got)).toBeCloseTo(best, 9);
    }
    expect(hungarian([[0.9, 0.1]])).toEqual([0]);
    expect(hungarian([[0.2], [0.9]])).toEqual([-1, 0]);
  });

  it('the bootstrap is seeded, so the same evidence gives the same interval', () => {
    const m = buildMatrix([{ text: 'TypeScript and React', weight: 1, context: 'required' }, { text: 'AWS', weight: 1, context: 'required' }], [{ id: 'a', text: 'Built React apps in TypeScript', kind: 'bullet', where: 'x' }, { id: 'b', text: 'Ran AWS', kind: 'bullet', where: 'x' }], [], { predict: (l) => l, hi: 0.5, lo: 0.3 });
    const a = bootstrapLift(m, new Set([0]), new Set([0, 1]));
    expect(bootstrapLift(m, new Set([0]), new Set([0, 1]))).toEqual(a);
    expect(a.mean).toBeGreaterThan(0);
  });

  it('a pasted posting with no location is not skipped on a guessed wall: the location is left unchecked and flagged', () => {
    const m = runMission(jobOf('data', { location: '', workplace: 'onsite' }), personOf('data'), { today: TODAY });
    expect(m.odds).toBeNull();
    expect(m.verdict.call).not.toBe('skip');
    expect(m.verdict.why.join(' ')).toContain('no location given');
    expect(JSON.stringify(m)).not.toContain('Can\'t confirm ""');
  });

  it('reads a pasted posting the way a recruiter would: no title or tagline as a must-have, work authorization left to the form, data tools counted', () => {
    const description = 'Senior Data Engineer\nWe build pipelines.\nRequirements:\n- 4+ years Python and SQL\n- Spark, Airflow, dbt\nMust be authorized to work in the US\nNice to have: Kafka, Terraform.';
    const reqs = requirementsOf(classifyLines(linesOf(description))).map((r) => r.text);
    expect(reqs).toEqual(['4+ years Python and SQL', 'Spark, Airflow, dbt', 'Kafka, Terraform.']);
    const m = runMission(jobOf('data', { description, title: 'Senior Data Engineer', location: 'Chicago, IL' }), personOf('data'), { today: TODAY });
    expect(m.asked.map((a) => a.skill)).toEqual(expect.arrayContaining(['spark', 'airflow', 'dbt']));
  });

  it('answers "why do you want to work here" with the letter body, not the whole letter with its greeting', () => {
    const m = runMission(jobOf('swe'), personOf('swe'), { today: TODAY });
    const why = m.form.find((r) => /^Why do you want/.test(r.label))!;
    expect(why.value).not.toMatch(/^Dear /);
    expect(m.letter.text).toContain(why.value.slice(0, 60));
  });

  it('reads a posting pasted as one paragraph into its requirement sentences, dropping the company pitch and benefits', () => {
    const prose = 'We are hiring a data engineer to join our growing team. Requirements: 5+ years of Python and SQL experience. Must have built data pipelines with Airflow or dbt. Nice to have: Kafka experience. We offer great benefits.';
    const reqs = requirementsOf(classifyLines(linesOf(prose)));
    expect(reqs.map((r) => [r.text, r.context])).toEqual([
      ['5+ years of Python and SQL experience.', 'required'],
      ['Must have built data pipelines with Airflow or dbt.', 'required'],
      ['Kafka experience.', 'preferred'],
    ]);
    // Words are never changed, only split into lines.
    expect(linesOf(prose).split(/\s+/)).toEqual(prose.split(/\s+/));
  });

  it('the constrained fit is the true optimum: no feasible weights do better, and near-separable data stays finite', () => {
    const r = rng(3);
    const xs = Array.from({ length: 120 }, () => [1, r(), r(), r()]);
    const ys = xs.map((x) => (x[1]! - 0.6 * x[2]! + 0.1 * (r() - 0.5) > 0.2 ? 1 : 0));
    const w = fit(xs, ys);
    expect(w.every(Number.isFinite)).toBe(true);
    expect(w.slice(1).every((v) => v >= 0)).toBe(true);
    const loss = (v: number[]) => xs.reduce((s, x, i) => { const z = x.reduce((a, t, k) => a + t * v[k]!, 0); return s + Math.log1p(Math.exp(z)) - ys[i]! * z; }, 0) / xs.length + v.slice(1).reduce((a, t) => a + 5e-4 * t * t, 0);
    for (let t = 0; t < 300; t++) {
      const v = w.map((x, k) => (k ? Math.max(0, x + (r() - 0.5)) : x + (r() - 0.5)));
      expect(loss(v)).toBeGreaterThanOrEqual(loss(w) - 1e-9);
    }
    // Separable data: weights grow but stay finite thanks to L2 and the line search.
    const sep = fit(xs, xs.map((x) => (x[1]! > 0.5 ? 1 : 0)));
    expect(sep.every(Number.isFinite)).toBe(true);
  });

  it('a skills line that lists every skill a short requirement names is proof by rule; years and implied skills are not', () => {
    const reqs = [
      { text: 'SQL and PostgreSQL', weight: 1, context: 'required' as const },
      { text: '5+ years of SQL', weight: 1, context: 'required' as const },
      { text: 'Kubernetes', weight: 1, context: 'required' as const },
    ];
    const units = [
      { id: 's', text: 'Languages: Python, SQL, PostgreSQL, Docker', kind: 'skill' as const, where: 'Skills' },
      { id: 'b', text: 'Wrote Python services for a parcel company', kind: 'bullet' as const, where: 'x' },
    ];
    const m = buildMatrix(reqs, units, [], { predict: () => 0.1, hi: 0.6, lo: 0.3 });
    expect(m.pairs[0]).toMatchObject({ call: 'yes', unit: 0, listed: true });
    expect(m.pairs[1]!.call).toBe('no');
    expect(m.pairs[2]!.call).toBe('no');
    // A bullet that names the skill is not a list: the matcher decides.
    expect(m.listed[0]![1]).toBe(false);
  });
});

describe('recruiter scan', () => {
  it('finds the exact role title and company as written, and the core role as a near miss', async () => {
    const { atsScan } = await import('../src/lab/mission.ts');
    const r = 'Full Stack Engineer at Acme Robotics\nBuilt things';
    expect(atsScan(r, 'Senior Full Stack Engineer', 'Acme Robotics')).toEqual({ title: { text: 'Senior Full Stack Engineer', role: 'Full Stack Engineer', found: 'role' }, company: { text: 'Acme Robotics', found: true } });
    expect(atsScan('senior full  stack engineer', 'Senior Full Stack Engineer', 'Acme').title.found).toBe('exact');
    expect(atsScan('Acmetron', 'Nurse', 'Acme').company.found).toBe(false);
    expect(atsScan('C++ (Acme.io)', 'Nurse', 'Acme.io').company.found).toBe(true);
  });
});

describe('what the person confirms reaches the rewrite', () => {
  const p0 = PERSONAS[0]!.id;
  it('a line marked Proof, a keyword line added under a role, and an added skill are all in the rewrite, still validated', async () => {
    const { applyAdds } = await import('@applypilot/core/tailoring/resume-adds.ts');
    const base = personOf(p0);
    const first = runMission(jobOf(p0), base, { today: TODAY });
    const onPage = new Set(first.provenance.map((x) => x.text));
    // A line of theirs the optimizer left off the page.
    const left = [...base.master.experience.flatMap((e) => e.bullets), ...base.master.projects.flatMap((x) => x.bullets)].find((b) => !onPage.has(b.text));
    const role = base.master.experience[0]!;
    const line = `Used Snowflake for weekly reporting as ${role.title}.`;
    const master = applyAdds(base.master, [{ kw: 'Snowflake', where: `exp:${role.id}`, line }, { kw: 'BigQuery', where: 'skills' }], 'mc');
    const m = runMission(jobOf(p0), { ...base, master, keep: [line, ...(left ? [left.text] : [])], keepSkills: ['BigQuery'] }, { today: TODAY });
    const texts = m.provenance.map((x) => x.text);
    expect(texts).toContain(line);
    if (left) expect(texts).toContain(left.text);
    expect(m.final.skills.flatMap((g) => g.items)).toContain('BigQuery');
    expect(m.violations).toEqual([]);
    expect(m.verified).toBe(m.provenance.length);
  });

  it('a confirmed line replaces a picked line in that role that starts with the same word', () => {
    const base = personOf(p0).master;
    const role = base.experience[0]!;
    const lines = ['Ran 20 SQL data checks during testing', 'Tracked defects end to end in Jira', 'Ran 20 SQL checks on relational databases'];
    const master = { ...base, experience: [{ ...role, bullets: lines.map((text, i) => ({ ...role.bullets[0]!, id: `l${i}`, text })) }, ...base.experience.slice(1)] };
    const picked = { ...fromMaster(master), experience: [{ ...master.experience[0]!, bullets: master.experience[0]!.bullets.slice(0, 2) }] };
    expect(withKept(picked, master, [lines[2]!]).experience[0]!.bullets.map((b) => b.text)).toEqual([lines[1], lines[2]]);
    // Both confirmed: the person's choice, both stay.
    expect(withKept(picked, master, [lines[0]!, lines[2]!]).experience[0]!.bullets).toHaveLength(3);
  });

  it('fit counts the posting keywords: with any missing it is under 100', () => {
    const m = runMission(jobOf(p0), personOf(p0), { today: TODAY });
    if (m.keywords.missing.length) expect(m.fit.score).toBeLessThan(100);
    expect(m.fit.score).toBeLessThanOrEqual(100);
  });
});
