import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { applicationId, earlierIds } from '@applypilot/core/apply/application-id.ts';
import { verifyApproval } from '@applypilot/core/apply/approval.ts';
import { beginSubmit, finishSubmit, isFinal, planFor, recordFill } from '@applypilot/core/apply/ledger.ts';
import type { AnswerContext } from '@applypilot/core/apply/questions.ts';
import { runLogCsv, runLogSummary, whyFor, type RunLogRow } from '@applypilot/core/apply/run-log.ts';
import type { BotConfig } from '@applypilot/core/config/types.ts';
import type { SourceName } from '@applypilot/core/discovery/types.ts';
import { accountWallFor } from './account-walls.ts';
import { defaultApprovalsDir, readToken, readTrustedKeys } from './approvals.ts';
import { applyToForm, type ApplyResult } from './engine.ts';
import { FileLedger } from './ledger-file.ts';
import { applicantOf } from './profile.ts';

/**
 * One batch of applications for one person.
 *
 *  - Every job gets an application id (person + posting). The ledger skips anything already sent, never retries a
 *    run that died after pressing submit, and (dry runs) skips forms an earlier run already filled, so a crashed
 *    batch resumes where it stopped.
 *  - Dry runs never press submit and block outgoing form data; each saves a screenshot and the exact values.
 *  - Real runs submit only forms with an approval token for exactly the values their dry run filled. Without one
 *    the form isn't even opened.
 *  - Each job writes one row to <outRoot>/runs/<profile>/<batch>/log.jsonl as it finishes, then log.csv and
 *    summary.txt at the end.
 */
export interface BatchJob {
  id: string;
  company: string;
  title: string;
  applyUrl: string;
  /** The tailored resume PDF for this job. */
  resumePath: string;
  source?: SourceName;
  coverLetter?: AnswerContext['coverLetter'];
}

export interface JobResult extends ApplyResult {
  jobId: string;
  company: string;
  title: string;
  applicationId: string;
  logDir: string;
}

export interface BatchOptions {
  config: BotConfig;
  browser: Pick<Browser, 'newPage'>;
  mode: 'dry' | 'real';
  jobs: BatchJob[];
  outRoot: string;
  /** Forms to open this batch; jobs the ledger skips don't count. */
  limit?: number;
  refill?: boolean;
  batchId?: string;
  approvalsDir?: string;
  trustedKeys?: string[];
  pacingSeconds?: [number, number];
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  onJob?: (r: JobResult) => void;
  /** Why the batch ended before the last job (daily cap, --limit). */
  onStop?: (why: string) => void;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function runBatch(o: BatchOptions): Promise<JobResult[]> {
  const { config, mode } = o;
  const now = () => o.now?.() ?? new Date();
  if (mode === 'real' && config.profile.managed_by && !config.profile.authorization) {
    throw new Error(`${config.profile.display_name} has not given permission to apply on their behalf (profile.yaml authorization). Dry runs work without it.`);
  }
  const person = applicantOf(config);
  const ledger = new FileLedger(join(o.outRoot, 'ledger', config.profile.id));
  const batchId = o.batchId ?? now().toISOString().replace(/[:.]/g, '-');
  const logDir = join(o.outRoot, 'runs', config.profile.id, batchId);
  mkdirSync(logDir, { recursive: true });
  const trustedKeys = mode === 'real' ? (o.trustedKeys ?? readTrustedKeys()) : [];
  const approvalsDir = o.approvalsDir ?? defaultApprovalsDir();
  const sleep = o.sleep ?? realSleep;
  const pacing = config.rules.apply.pacing;
  const [minS, maxS] = o.pacingSeconds ?? (mode === 'real' ? [pacing.min_seconds_between_applications, pacing.max_seconds_between_applications] : [3, 8]);
  const today = now().toLocaleDateString('en-CA');
  const sentToday = () =>
    // "submitting" counts too: a run that died after the click may have sent it.
    ledger.all().filter((e) => (e.state === 'submitted' || e.state === 'unconfirmed' || e.state === 'submitting') && new Date(e.updatedAt).toLocaleDateString('en-CA') === today).length;

  const rows: RunLogRow[] = [];
  const out: JobResult[] = [];
  let attempted = 0;
  let visited = false;
  try {
    for (const job of o.jobs) {
      if (mode === 'real' && sentToday() >= config.rules.apply.max_auto_submissions_per_day) {
        o.onStop?.(`daily limit of ${config.rules.apply.max_auto_submissions_per_day} submissions reached (rules.yaml)`);
        break;
      }
      const appId = await applicationId(person, job.applyUrl);
      const entry = await ledger.get(appId);
      // Sent under an id from before (application-id.ts): still sent.
      const before = await Promise.all((await earlierIds(person, job.applyUrl)).map((id) => ledger.get(id)));
      const plan = planFor(before.find((e) => e && isFinal(e)) ?? entry, mode, { refill: o.refill });
      const token = mode === 'real' ? readToken(approvalsDir, appId) : null;
      // Real runs open only forms whose last dry run was approved; the engine checks again against what it fills.
      let approved = mode === 'dry' ? null : entry?.valuesHash ? await verifyApproval(token, { applicationId: appId, valuesHash: entry.valuesHash, trustedKeys, now: now() }) : null;
      const usedNonce = approved?.ok ? approved.permit.nonce : null;
      if (usedNonce && ledger.all().some((e) => e.tokenNonce === usedNonce)) {
        approved = { ok: false, reason: 'That approval was already used for a submission. Run the dry run again and approve the new values.' };
      }
      const wall = accountWallFor(job.applyUrl);
      const blank = { url: job.applyUrl, answers: [], unanswered: [], screenshot: null };
      let result: ApplyResult;
      let submitStarted = false;
      if (plan.action === 'skip') {
        result = { ...blank, outcome: 'skipped', reason: plan.reason, screenshot: entry?.evidence?.screenshot ?? null };
      } else if (wall) {
        result = { ...blank, outcome: 'blocked', reason: wall };
      } else if (mode === 'real' && !approved?.ok) {
        const why = approved ? approved.reason : 'No finished dry run for this application yet. Run a dry run, review it, then approve it.';
        result = { ...blank, outcome: 'awaiting_approval', reason: `Not submitted: ${why}` };
      } else if (o.limit !== undefined && attempted >= o.limit) {
        o.onStop?.(`--limit ${o.limit} reached`);
        break;
      } else {
        attempted++;
        if (visited) await sleep(1000 * (minS + Math.random() * Math.max(0, maxS - minS)));
        visited = true;
        const ctx: AnswerContext = { config, resumePath: job.resumePath, source: job.source ?? 'manual', jobTitle: job.title, coverLetter: job.coverLetter };
        const outDir = join(o.outRoot, 'evidence', config.profile.id, appId);
        try {
          const page = await o.browser.newPage();
          try {
            result =
              mode === 'dry'
                ? await applyToForm(page, { url: job.applyUrl, mode: 'dry', applicationId: appId, ctx, outDir })
                : await applyToForm(page, {
                    url: job.applyUrl,
                    mode: 'real',
                    applicationId: appId,
                    ctx,
                    outDir,
                    approval: {
                      token,
                      trustedKeys,
                      now: now(),
                      beforeSubmit: async (permit) => {
                        await beginSubmit(ledger, appId, permit.nonce, ledger.all(), now());
                        submitStarted = true;
                      },
                    },
                  });
          } finally {
            await page.close().catch(() => {});
          }
        } catch (err) {
          // applyToForm never throws; this is the browser itself failing (crash, closed context).
          result = { ...blank, outcome: 'error', reason: `Browser failed: ${(err as Error).message.split('\n')[0]}` };
        }
      }

      if (submitStarted) {
        const sent = result.outcome === 'submitted' || result.outcome === 'unconfirmed';
        // A refusal shown on the form itself means nothing was sent. Anything else after the click (a CAPTCHA,
        // a crash) stays "submitting", which is never retried.
        if (sent || result.outcome === 'needs_review' || result.outcome === 'refused') {
          await finishSubmit(ledger, appId, result.outcome === 'needs_review' ? 'not_sent' : (result.outcome as 'submitted' | 'unconfirmed' | 'refused'), result.reason ?? undefined, now());
        }
      } else if (result.outcome === 'awaiting_approval' && result.valuesHash) {
        // Filled differently from what was approved (answers or resume changed): the next dry run refills it.
        await recordFill(ledger, { applicationId: appId, jobKey: job.id, outcome: 'stale', valuesHash: null, evidence: { screenshot: result.screenshot, valuesFile: result.valuesFile ?? null }, note: result.reason ?? undefined, now: now() });
      } else if (result.outcome !== 'skipped' && result.outcome !== 'awaiting_approval') {
        await recordFill(ledger, {
          applicationId: appId,
          jobKey: job.id,
          outcome: result.outcome,
          valuesHash: result.outcome === 'ready' ? (result.valuesHash ?? null) : null,
          evidence: { screenshot: result.screenshot, valuesFile: result.valuesFile ?? null },
          note: result.reason ?? undefined,
          now: now(),
        });
      }

      const row: RunLogRow = {
        at: now().toISOString(),
        batchId,
        applicationId: appId,
        person: config.profile.id,
        jobId: job.id,
        company: job.company,
        title: job.title,
        url: job.applyUrl,
        mode,
        outcome: result.outcome,
        reason: result.reason,
        fields: result.answers.map((a) => ({ label: a.label, required: a.required ?? false, key: a.key, kind: a.kind, value: a.value, why: whyFor(a.key) })),
        unanswered: result.unanswered,
        evidence: { screenshot: result.screenshot, valuesFile: result.valuesFile ?? null, valuesHash: result.valuesHash ?? null },
        tone: result.tone ?? [],
      };
      rows.push(row);
      appendFileSync(join(logDir, 'log.jsonl'), `${JSON.stringify(row)}\n`);
      const summary: JobResult = { ...result, jobId: job.id, company: job.company, title: job.title, applicationId: appId, logDir };
      o.onJob?.(summary);
      out.push(summary);
      // Called spam once, the next ones likely would be too, and each hurts the person's name there.
      if (result.outcome === 'refused') {
        o.onStop?.('the site flagged an application as possible spam, so nothing more is sent in this run');
        break;
      }
    }
  } finally {
    writeFileSync(join(logDir, 'log.csv'), runLogCsv(rows));
    writeFileSync(join(logDir, 'summary.txt'), `${runLogSummary(rows)}\n`);
  }
  return out;
}
