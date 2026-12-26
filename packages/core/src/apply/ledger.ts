/**
 * What has happened to each application (by applicationId), kept by the app in a store it chooses.
 * It answers two questions: should this run fill the form, and may it press submit.
 *
 *  - submitted / unconfirmed are final: never filled or sent again (never apply twice).
 *  - "submitting" is written before the click. Finding it later means a run died after pressing submit, so the
 *    form may have been sent: it is never retried, and the person is asked to check their email.
 *  - refused: the site called it spam and sent nothing. Not tried again either; the person applies themselves.
 *  - a finished dry run (ready) is not filled again on a rerun, so a crashed batch resumes where it stopped.
 */
export type LedgerState = 'ready' | 'needs_review' | 'stopped' | 'submitting' | 'submitted' | 'unconfirmed' | 'refused';

export interface LedgerEntry {
  applicationId: string;
  jobKey: string;
  state: LedgerState;
  /** Fingerprint of the values the last complete fill entered. */
  valuesHash: string | null;
  evidence: { screenshot: string | null; valuesFile: string | null } | null;
  /** Nonce of the approval token used to submit. A token is good for one submission. */
  tokenNonce: string | null;
  updatedAt: string;
  history: Array<{ state: LedgerState; at: string; note?: string }>;
}

export interface LedgerStore {
  get(applicationId: string): Promise<LedgerEntry | null>;
  put(entry: LedgerEntry): Promise<void>;
}

const FINAL: LedgerState[] = ['submitting', 'submitted', 'unconfirmed', 'refused'];
/** Sent, maybe sent or turned away: never filled or sent again. */
export const isFinal = (e: LedgerEntry): boolean => FINAL.includes(e.state);

export type Plan = { action: 'fill' } | { action: 'skip'; reason: string };

export function planFor(entry: LedgerEntry | null, mode: 'dry' | 'real', opts: { refill?: boolean } = {}): Plan {
  if (!entry) return { action: 'fill' };
  if (entry.state === 'submitted' || entry.state === 'unconfirmed') return { action: 'skip', reason: 'Already applied: never sent twice' };
  if (entry.state === 'refused') return { action: 'skip', reason: 'Not sent: the site flagged it as possible spam. Apply to this one yourself in your usual browser.' };
  if (entry.state === 'submitting') {
    return { action: 'skip', reason: 'A run stopped right after pressing submit, so it may have been sent. Check your email; it is never retried.' };
  }
  if (entry.state === 'ready' && mode === 'dry' && !opts.refill) {
    return { action: 'skip', reason: `Already filled in an earlier dry run${entry.evidence?.screenshot ? ` (evidence: ${entry.evidence.screenshot})` : ''}` };
  }
  return { action: 'fill' };
}

/** Fill outcomes from the engine that the ledger keeps; anything else (closed, blocked, error) is "stopped". */
export async function recordFill(
  store: LedgerStore,
  r: { applicationId: string; jobKey: string; outcome: string; valuesHash: string | null; evidence: LedgerEntry['evidence']; note?: string; now?: Date },
): Promise<LedgerEntry> {
  const prev = await store.get(r.applicationId);
  if (prev && FINAL.includes(prev.state)) throw new Error(`Application ${r.applicationId} is already ${prev.state}; not recording a new fill`);
  const at = (r.now ?? new Date()).toISOString();
  const state: LedgerState = r.outcome === 'ready' ? 'ready' : r.outcome === 'needs_review' ? 'needs_review' : 'stopped';
  const entry: LedgerEntry = {
    applicationId: r.applicationId,
    jobKey: r.jobKey,
    state,
    valuesHash: r.valuesHash,
    evidence: r.evidence,
    tokenNonce: prev?.tokenNonce ?? null,
    updatedAt: at,
    history: [...(prev?.history ?? []), { state, at, ...(r.note ? { note: r.note } : {}) }],
  };
  await store.put(entry);
  return entry;
}

/**
 * Written before the submit click. Refuses an application that is already sent (or being sent), and a token
 * that this entry or any entry in `others` already used: one token, one press of submit.
 */
export async function beginSubmit(store: LedgerStore, applicationId: string, tokenNonce: string, others: LedgerEntry[] = [], now = new Date()): Promise<LedgerEntry> {
  const prev = await store.get(applicationId);
  if (prev && FINAL.includes(prev.state)) throw new Error(`Application ${applicationId} is already ${prev.state}`);
  if (prev?.tokenNonce === tokenNonce || others.some((e) => e.tokenNonce === tokenNonce)) throw new Error('That approval token was already used');
  const at = now.toISOString();
  const entry: LedgerEntry = {
    applicationId,
    jobKey: prev?.jobKey ?? '',
    valuesHash: prev?.valuesHash ?? null,
    evidence: prev?.evidence ?? null,
    state: 'submitting',
    tokenNonce,
    updatedAt: at,
    history: [...(prev?.history ?? []), { state: 'submitting', at }],
  };
  await store.put(entry);
  return entry;
}

/**
 * After the click: submitted (confirmed) and unconfirmed (sent, no confirmation seen) are final. not_sent is only
 * for a form that visibly refused the submission (validation errors on the same page): it goes back to review,
 * and its token stays used, so sending it needs a fresh approval.
 */
export async function finishSubmit(
  store: LedgerStore,
  applicationId: string,
  outcome: 'submitted' | 'unconfirmed' | 'refused' | 'not_sent',
  note?: string,
  now = new Date(),
): Promise<LedgerEntry> {
  const prev = await store.get(applicationId);
  if (!prev || prev.state !== 'submitting') throw new Error(`Application ${applicationId} was not being submitted`);
  const state: LedgerState = outcome === 'not_sent' ? 'needs_review' : outcome;
  const at = now.toISOString();
  const entry: LedgerEntry = { ...prev, state, updatedAt: at, history: [...prev.history, { state, at, ...(note ? { note } : {}) }] };
  await store.put(entry);
  return entry;
}
