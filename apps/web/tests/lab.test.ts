/** Mission control's engine: job links to ids, and eight agents that never invent a line or press Submit. */
import { describe, expect, it } from 'vitest';
import { configFromSetup } from '@applypilot/core/onboard/setup.ts';
import { renderResumePdf } from '@applypilot/core/tailoring/resume-pdf.ts';
import { jobId } from '@applypilot/crawler/src/classify.ts';
import { runMission, type LabJob, type LabPerson } from '../src/lab/mission.ts';
import { PERSONAS, SAMPLE_JOBS } from '../src/lab/personas.ts';
import { boardRef, idForRef } from '../src/lab/url.ts';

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
    for (const bad of ['', 'not a url', 'javascript:alert(1)', 'https://www.linkedin.com/jobs/view/123', 'https://evil.example/boards.greenhouse.io/acme/jobs/1', 'https://jobs.lever.co/acme/not-a-uuid']) expect(boardRef(bad)).toBeNull();
  });
});

describe('mission', () => {
  for (const p of PERSONAS) {
    it(`${p.id}: eight agents, a validated resume of only the person's own lines, and Submit never pressed`, async () => {
      const person = personOf(p.id);
      const m = runMission(jobOf(p.id), person, { today: TODAY });
      expect(m.agents.map((a) => a.id)).toEqual(['intake', 'skills', 'walls', 'odds', 'swarm', 'proof', 'writer', 'pilot']);
      expect(m.violations).toEqual([]);
      const own = new Set([...person.master.experience.flatMap((e) => e.bullets.map((b) => b.text)), ...person.master.projects.flatMap((x) => x.bullets.map((b) => b.text)), ...person.master.summaries.map((s) => s.text)]);
      for (const line of m.provenance) expect(own.has(line.text)).toBe(true);
      for (const c of [...m.swarm.candidates, m.swarm.evolved]) expect(c.valid).toBe(true);
      // The champion only evolves upward, and the result is never below the production default.
      const g = m.swarm.generations.map((x) => x.best);
      expect([...g].sort((a, b) => a - b)).toEqual(g);
      expect(m.swarm.evolved.screen.total).toBeGreaterThanOrEqual(m.swarm.baseline.screen.total);
      // No guessed answers: salary and the felony question are left for the person.
      expect(m.form.find((r) => /salary/i.test(r.label))?.outcome).toBe('asks-you');
      expect(m.form.find((r) => /felony/i.test(r.label))?.outcome).toBe('asks-you');
      expect(m.agents.at(-1)!.lines.at(-1)).toMatchObject({ kind: 'stop', text: expect.stringContaining('Submit: not pressed') });
      // The cover letter's bullets are the resume's own.
      for (const b of m.final.experience.flatMap((e) => e.bullets).slice(0, 1)) expect(m.letter.text).toContain(b.text);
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
