import { join } from 'node:path';
import type { Browser, BrowserContext } from 'playwright';
import type { BotConfig } from '../config/load.ts';
import type { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import type { Db } from '../db/db.ts';
import { discover } from '../discovery/run.ts';
import { rankPending } from '../ranking/run.ts';
import { tailorJobs } from '../tailoring/run.ts';
import { applyCandidates, prepareCoverLetter, runApply, type AttemptSummary } from '../apply/run.ts';
import { openAssisted, recordAssisted, waitForConfirmation, type AssistResult } from '../apply/assist.ts';
import { readiness } from '../onboard/profile.ts';
import { writeApplicationsWorkbook } from '../export/excel.ts';
import type { SettingsStore } from './settings.ts';

/**
 * Runs the pipeline's stages one at a time on behalf of the app's buttons. Only one run at a time;
 * the UI polls `state()` to show progress.
 *
 * Safety: a real submission needs (1) the user's confirmation that they looked over a dry run
 * (settings.dryRunReviewedAt) and (2) a profile that passes `readiness`. Everything else in the
 * bot's rules (approval or auto decision, never twice, walls are walls, daily cap) still applies
 * inside runApply.
 */
export type RunAction = 'search' | 'dry-run' | 'apply' | 'assist';

export interface RunState {
  action: RunAction | null;
  running: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  log: string[];
  /** A short, plain-language result line. */
  result: string | null;
  error: string | null;
  /** Assist only: the job being filled, and what the person still has to do. */
  assist: { jobId: number; title: string; company: string; youNeedTo: string[] } | null;
}

export class RunRefused extends Error {}

export interface RunnerDeps {
  db: Db;
  root: string;
  settings: SettingsStore;
  launchBrowser: () => Promise<Browser>;
  /** A visible browser with saved sign-ins, for assist mode. */
  launchAssist: (profileDir: string) => Promise<BrowserContext>;
  makeHttp: (config: BotConfig) => PoliteHttp;
  now?: () => Date;
  /** Pacing between real applications; tests pass [0, 0]. */
  pacingSeconds?: [number, number];
  /** How long an assist session waits for the person to submit. */
  assistTimeoutMs?: number;
}

/** Jobs she wants whose last attempt stopped for her (a question, a wall, no form, an error), not yet applied. */
export function waitingOnYou(db: Db, profileId: string): number {
  return (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM (
           SELECT a.job_id, a.outcome, ROW_NUMBER() OVER (PARTITION BY a.job_id ORDER BY a.at DESC, a.id DESC) AS rn
           FROM apply_attempts a JOIN jobs j ON j.id = a.job_id
           WHERE a.profile_id = ? AND j.status NOT IN ('applied', 'closed', 'dismissed')
         ) WHERE rn = 1 AND outcome IN ('needs_review', 'blocked', 'no_form', 'error')`,
      )
      .get(profileId) as { n: number }
  ).n;
}

const idle = (): RunState => ({ action: null, running: false, startedAt: null, finishedAt: null, log: [], result: null, error: null, assist: null });

export function createRunner(deps: RunnerDeps) {
  const now = deps.now ?? (() => new Date());
  let st: RunState = idle();
  let current: Promise<void> | null = null;
  let stopAssist: AbortController | null = null;
  let assistSession: { context: BrowserContext; result: AssistResult; config: BotConfig; job: { id: number; pdf_path: string } } | null = null;

  const paths = (config: BotConfig) => ({
    resumesDir: join(deps.root, 'data', 'resumes'),
    outRoot: join(deps.root, 'data', 'applications'),
    exportPath: join(deps.root, 'data', 'exports', `${config.profile.id}-applications.xlsx`),
  });
  const log = (m: string) => {
    st.log.push(`${now().toLocaleTimeString()}  ${m}`);
    if (st.log.length > 200) st.log.shift();
  };

  /** What a real run would need first, in plain words. Empty = ready. */
  function applyBlockers(config: BotConfig): string[] {
    const out = [...readiness(config).missing];
    if (!deps.settings.read().dryRunReviewedAt) out.push('a look over your first practice run (Practice run, then "Looks right")');
    return out;
  }

  function start(action: RunAction, config: BotConfig, body: (config: BotConfig) => Promise<string>): RunState {
    if (st.running) throw new RunRefused(`Already busy: ${st.action}. Wait for it to finish.`);
    st = { ...idle(), action, running: true, startedAt: now().toISOString() };
    current = body(config)
      .then((result) => {
        st.result = result;
        log(result);
      })
      .catch((err: unknown) => {
        st.error = (err as Error).message.split('\n')[0] ?? 'Something went wrong';
        log(`Stopped: ${st.error}`);
      })
      .finally(() => {
        st.running = false;
        st.finishedAt = now().toISOString();
        current = null;
      });
    return state();
  }

  async function withBrowser<T>(fn: (b: Browser) => Promise<T>): Promise<T> {
    const browser = await deps.launchBrowser();
    try {
      return await fn(browser);
    } finally {
      await browser.close().catch(() => {});
    }
  }

  async function search(config: BotConfig): Promise<string> {
    const key = deps.settings.read().serpApiKey;
    const hasBoards = config.targets.employers.length > 0;
    if (!hasBoards && !key) {
      throw new RunRefused('Add at least one company (or a Google Jobs key) in Settings so there is somewhere to look.');
    }
    log(`Looking at ${config.targets.employers.length} company boards${key ? ' and Google Jobs' : ''}…`);
    const d = await discover({ config, db: deps.db, http: deps.makeHttp(config), includeGoogle: Boolean(key), serpApiKey: key, now });
    for (const e of d.errors) log(`  ${e.name}: couldn't read (${e.error.slice(0, 80)})`);
    log(`${d.newJobIds.length} new jobs. Scoring them against your resume…`);
    const ranked = rankPending(deps.db, config, { now });
    log(`Scored: ${ranked.byDecision.auto} strong, ${ranked.byDecision.review} worth a look, ${ranked.byDecision.skip} not a fit.`);
    log('Building a one-page resume for each match…');
    const built = await withBrowser((browser) => tailorJobs(deps.db, config, { browser, outDir: paths(config).resumesDir, now }));
    const ok = built.results.filter((r) => r.ok).length;
    return `${d.newJobIds.length} new jobs found · ${ranked.byDecision.auto + ranked.byDecision.review} matches · ${ok} resumes ready`;
  }

  async function applyRun(config: BotConfig, mode: 'dry' | 'real'): Promise<string> {
    const p = paths(config);
    const tally = (rs: AttemptSummary[], k: AttemptSummary['outcome']) => rs.filter((r) => r.outcome === k).length;
    const results = await withBrowser((browser) =>
      runApply(deps.db, config, {
        browser,
        mode,
        outRoot: p.outRoot,
        exportPath: p.exportPath,
        now,
        pacingSeconds: deps.pacingSeconds,
        onAttempt: (a) => log(`  ${a.company}: ${a.outcome.replace('_', ' ')}${a.reason ? ` (${a.reason.slice(0, 90)})` : ''}`),
      }),
    );
    const needYou = waitingOnYou(deps.db, config.profile.id);
    if (!results.length) {
      return needYou ? `Nothing new to send · ${needYou} need you (see Review queue)` : 'Nothing to send yet: approve some jobs in the Review queue first.';
    }
    return mode === 'dry'
      ? `Practice run: ${tally(results, 'ready')} forms filled completely (nothing sent) · ${needYou} need you`
      : `${tally(results, 'submitted') + tally(results, 'unconfirmed')} applications sent · ${needYou} need you`;
  }

  async function assist(config: BotConfig, jobId: number): Promise<string> {
    const [job] = applyCandidates(deps.db, config, { jobIds: [jobId], includeParked: true });
    if (!job) throw new RunRefused('That job has no company form to open, or it was already applied to.');
    const profileDir = join(deps.root, 'data', 'browser-profile');
    const context = await deps.launchAssist(profileDir);
    const outDir = join(deps.root, 'data', 'applications', config.profile.id, String(job.id));
    try {
      const pdf = await deps.launchBrowser().catch(() => null);
      const coverLetter = pdf ? await prepareCoverLetter(pdf, job, outDir).finally(() => pdf.close().catch(() => {})) : undefined;
      const ctx = { config, resumePath: job.pdf_path, source: job.source, jobTitle: job.title, coverLetter };
      const result = await openAssisted(await context.newPage(), { url: job.apply_url, ctx, outDir });
      if (result.closed) {
        deps.db.prepare(`UPDATE jobs SET status = 'closed', status_reason = ? WHERE id = ?`).run(`Posting closed: "${result.closed}"`, job.id);
        return `That posting is closed ("${result.closed}"). It was removed from your list.`;
      }
      const youNeedTo = [
        ...(result.wall ? [/captcha/i.test(result.wall) ? 'Solve the CAPTCHA' : `Get past the ${result.wall} (sign in or create the account yourself)`] : []),
        ...result.unanswered.map((u) => `Answer: ${u.label}`),
        'Check the form, then click the site\'s Submit button',
      ];
      st.assist = { jobId: job.id, title: job.title, company: job.company, youNeedTo };
      log(`Opened ${job.company} in a browser window and filled ${result.answers.length} fields.`);
      assistSession = { context, result, config, job };
      stopAssist = new AbortController();
      const confirmation = await waitForConfirmation(result.page, { timeoutMs: deps.assistTimeoutMs ?? 60 * 60_000, signal: stopAssist.signal });
      if (stopAssist.signal.aborted && !confirmation) {
        return st.result ?? 'Stopped. The job is still approved and will come up again.';
      }
      if (!confirmation) return 'No confirmation page showed up. If you did submit, press "I submitted it" on the job.';
      return await recordDone(confirmation);
    } finally {
      stopAssist = null;
      assistSession = null;
      await context.close().catch(() => {});
    }
  }

  async function recordDone(confirmation: string | null): Promise<string> {
    const s = assistSession!;
    const shot = join(deps.root, 'data', 'applications', s.config.profile.id, String(s.job.id), `assist-confirmation-${Date.now()}.png`);
    await s.result.page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    recordAssisted(deps.db, s.config, { jobId: s.job.id, resumePath: s.job.pdf_path, answers: s.result.answers, confirmation, screenshot: shot });
    await writeApplicationsWorkbook(deps.db, s.config, paths(s.config).exportPath).catch(() => {});
    return `Recorded as applied${confirmation ? ` (confirmation: "${confirmation}")` : ''}.`;
  }

  function state(): RunState {
    return structuredClone(st);
  }

  return {
    state,
    applyBlockers,
    /** Waits for the current run (tests). */
    idle: async () => {
      await current;
    },
    search: (config: BotConfig) => start('search', config, search),
    dryRun: (config: BotConfig) => start('dry-run', config, (c) => applyRun(c, 'dry')),
    apply(config: BotConfig) {
      const blockers = applyBlockers(config);
      if (blockers.length) throw new RunRefused(`Before sending real applications, ApplyPilot needs: ${blockers.join('; ')}.`);
      return start('apply', config, (c) => applyRun(c, 'real'));
    },
    assist(config: BotConfig, jobId: number) {
      const blockers = readiness(config).missing;
      if (blockers.length) throw new RunRefused(`Finish your profile first: ${blockers.join('; ')}.`);
      // Refuse up front, so the button says why instead of starting a run that can only fail.
      if (!applyCandidates(deps.db, config, { jobIds: [jobId], includeParked: true }).length) {
        throw new RunRefused('That job was already applied to, or has no company form to open.');
      }
      return start('assist', config, (c) => assist(c, jobId));
    },
    /** Assist: the person says they submitted (no confirmation page was detected). */
    async assistSubmitted(): Promise<RunState> {
      if (st.action !== 'assist' || !st.running || !assistSession) throw new RunRefused('No application is open right now.');
      st.result = await recordDone(null);
      stopAssist?.abort();
      await current;
      return state();
    },
    /** Assist: stop without recording anything. */
    async assistCancel(): Promise<RunState> {
      if (st.action !== 'assist' || !st.running) throw new RunRefused('No application is open right now.');
      st.result = 'Stopped. The job is still approved and will come up again.';
      stopAssist?.abort();
      await current;
      return state();
    },
  };
}

export type Runner = ReturnType<typeof createRunner>;
