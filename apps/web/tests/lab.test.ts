/** Mission control's engine: job links to ids, and eight agents that never invent a line or press Submit. */
import { describe, expect, it } from 'vitest';
import { configFromSetup } from '@applypilot/core/onboard/setup.ts';
import { renderResumePdf } from '@applypilot/core/tailoring/resume-pdf.ts';
import { jobId } from '@applypilot/crawler/src/classify.ts';
import { requirementsOf, runMission, type LabJob, type LabPerson } from '../src/lab/mission.ts';
import { PERSONAS, SAMPLE_JOBS } from '../src/lab/personas.ts';
import { boardRef, idForRef } from '../src/lab/url.ts';
import { bootstrapLift, buildMatrix, hungarian, rng } from '../src/lab/matrix.ts';
import { chars, optimize, screen, type Lexicon } from '../src/lab/optimize.ts';
import { findBlockers } from '@applypilot/core/ranking/blockers.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { PAGE_BUDGET } from '../src/lab/mission.ts';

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
      expect(m.verdict.call).toBe('apply');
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

  it('years asked are checked against the role dates, and too few is a gap, never padded', () => {
    const m = runMission(jobOf('data', { description: 'Requirements:\n- 9+ years of analytics experience\n- Expert SQL' }), personOf('data'), { today: TODAY });
    const i = m.evidence.reqs.findIndex((r) => /9\+ years/.test(r.text));
    expect(m.evidence.pairs[i]!.unit).toBeNull();
    expect(m.critic.gaps).toContain('9+ years of analytics experience');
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
    expect(empty.asked).toEqual([]);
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
    expect(o.searched).toBeLessThanOrEqual(120_000);
    expect(o.leafScore).toBe(screen(o.resume, lex, PAGE_BUDGET).total);
    expect(chars(o.resume)).toBeLessThanOrEqual(PAGE_BUDGET);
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
    const m = buildMatrix([{ text: 'TypeScript and React', weight: 1, context: 'required' }, { text: 'AWS', weight: 1, context: 'required' }], [{ id: 'a', text: 'Built React apps in TypeScript', kind: 'bullet', where: 'x' }, { id: 'b', text: 'Ran AWS', kind: 'bullet', where: 'x' }], [], { predict: (l) => l });
    const a = bootstrapLift(m, new Set([0]), new Set([0, 1]));
    expect(bootstrapLift(m, new Set([0]), new Set([0, 1]))).toEqual(a);
    expect(a.mean).toBeGreaterThan(0);
  });
});
