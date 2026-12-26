import { describe, expect, it } from 'vitest';
import { applicationId, postingKey, valuesHash } from '../src/apply/application-id.ts';
import {
  assertPermit,
  createApprovalToken,
  publicKeyText,
  verifyApproval,
  type SubmitPermit,
} from '../src/apply/approval.ts';
import { beginSubmit, finishSubmit, planFor, recordFill, type LedgerEntry, type LedgerStore } from '../src/apply/ledger.ts';

const subtle = globalThis.crypto.subtle;
async function keyPair() {
  const k = (await subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  return { privateKey: k.privateKey, publicKey: await publicKeyText(k.publicKey) };
}

const job = { url: 'https://job-boards.greenhouse.io/acme/jobs/123?gh_src=abc' };
const values = [
  { label: 'First Name', key: 'first_name', kind: 'text', value: 'Brandon' },
  { label: 'Are you authorized to work in the US?', key: 'work_authorization', kind: 'option', value: 'Yes' },
];

describe('application id: one per person and job', () => {
  it('is the same for the same person and posting, however the link is dressed up', async () => {
    const a = await applicationId('Brandon@Example.com', job.url);
    const b = await applicationId('brandon@example.com ', 'https://job-boards.greenhouse.io/acme/jobs/123/apply/?utm_source=x#top');
    expect(a).toBe(b);
    expect(a).toMatch(/^app_[0-9a-f]{24}$/);
  });

  it('differs between people, and between jobs', async () => {
    const a = await applicationId('brandon@example.com', job.url);
    expect(await applicationId('star@example.com', job.url)).not.toBe(a);
    expect(await applicationId('brandon@example.com', 'https://job-boards.greenhouse.io/acme/jobs/124')).not.toBe(a);
  });

  it('keeps the query that names the job (gh_jid) and drops tracking', () => {
    expect(postingKey('https://acme.com/careers?gh_jid=55&utm_campaign=z')).toBe('acme.com/careers?gh_jid=55');
  });

  it('refuses a person or link it cannot identify, instead of sharing one id', async () => {
    await expect(applicationId('', job.url)).rejects.toThrow(/person/);
    await expect(applicationId('a@b.c', 'not a url')).rejects.toThrow(/link/);
  });

  it('values hash ignores order, changes with any value', async () => {
    const h = await valuesHash(values);
    expect(await valuesHash([...values].reverse())).toBe(h);
    expect(await valuesHash([{ ...values[0]!, value: 'Brendan' }, values[1]!])).not.toBe(h);
  });
});

describe('approval token: submitting needs one only Kevin can make', () => {
  it('a token for this application and these exact values gives a permit', async () => {
    const { privateKey, publicKey } = await keyPair();
    const app = await applicationId('brandon@example.com', job.url);
    const vh = await valuesHash(values);
    const token = await createApprovalToken(privateKey, { applicationId: app, valuesHash: vh, ttlHours: 24 });
    const r = await verifyApproval(token, { applicationId: app, valuesHash: vh, trustedKeys: [publicKey] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(() => assertPermit(r.permit, app, vh)).not.toThrow();
  });

  it('no token, no permit', async () => {
    const { publicKey } = await keyPair();
    const r = await verifyApproval(null, { applicationId: 'app_x', valuesHash: 'v', trustedKeys: [publicKey] });
    expect(r).toEqual({ ok: false, reason: expect.stringMatching(/no approval token/i) });
  });

  it('no trusted key on this computer, no permit (fails closed)', async () => {
    const { privateKey } = await keyPair();
    const token = await createApprovalToken(privateKey, { applicationId: 'app_x', valuesHash: 'v', ttlHours: 1 });
    const r = await verifyApproval(token, { applicationId: 'app_x', valuesHash: 'v', trustedKeys: [] });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/no approver key/i) });
  });

  it('a token signed by any other key is refused (an agent making its own key gets nowhere)', async () => {
    const kevin = await keyPair();
    const other = await keyPair();
    const token = await createApprovalToken(other.privateKey, { applicationId: 'app_x', valuesHash: 'v', ttlHours: 1 });
    const r = await verifyApproval(token, { applicationId: 'app_x', valuesHash: 'v', trustedKeys: [kevin.publicKey] });
    expect(r).toMatchObject({ ok: false, reason: expect.stringMatching(/signature/i) });
  });

  it('a token for another application, or for different values, is refused', async () => {
    const { privateKey, publicKey } = await keyPair();
    const token = await createApprovalToken(privateKey, { applicationId: 'app_a', valuesHash: 'v1', ttlHours: 1 });
    expect(await verifyApproval(token, { applicationId: 'app_b', valuesHash: 'v1', trustedKeys: [publicKey] })).toMatchObject({ ok: false, reason: expect.stringMatching(/another application/i) });
    expect(await verifyApproval(token, { applicationId: 'app_a', valuesHash: 'v2', trustedKeys: [publicKey] })).toMatchObject({ ok: false, reason: expect.stringMatching(/values changed/i) });
  });

  it('an expired token is refused', async () => {
    const { privateKey, publicKey } = await keyPair();
    const now = new Date('2026-12-10T00:00:00Z');
    const token = await createApprovalToken(privateKey, { applicationId: 'app_a', valuesHash: 'v', ttlHours: 1, now });
    const later = new Date('2026-12-10T02:00:00Z');
    expect(await verifyApproval(token, { applicationId: 'app_a', valuesHash: 'v', trustedKeys: [publicKey], now: later })).toMatchObject({ ok: false, reason: expect.stringMatching(/expired/i) });
  });

  it('a tampered token is refused', async () => {
    const { privateKey, publicKey } = await keyPair();
    const token = await createApprovalToken(privateKey, { applicationId: 'app_a', valuesHash: 'v', ttlHours: 1 });
    const [, sig] = token.split('.');
    const forged = `${Buffer.from(JSON.stringify({ v: 1, app: 'app_b', values: 'v', exp: '2099-01-01T00:00:00Z', nonce: 'n' })).toString('base64url')}.${sig}`;
    expect(await verifyApproval(forged, { applicationId: 'app_b', valuesHash: 'v', trustedKeys: [publicKey] })).toMatchObject({ ok: false });
    expect(await verifyApproval('garbage', { applicationId: 'app_a', valuesHash: 'v', trustedKeys: [publicKey] })).toMatchObject({ ok: false });
  });

  it('a hand-made permit object is refused at run time, whatever TypeScript was told', () => {
    const fake = { applicationId: 'app_a', valuesHash: 'v', nonce: 'n' } as unknown as SubmitPermit;
    expect(() => assertPermit(fake, 'app_a', 'v')).toThrow(/not issued/i);
  });
});

function memoryStore(): LedgerStore & { all: Map<string, LedgerEntry> } {
  const all = new Map<string, LedgerEntry>();
  return { all, get: async (id) => structuredClone(all.get(id) ?? null), put: async (e) => void all.set(e.applicationId, structuredClone(e)) };
}

describe('ledger: never apply twice, resume after a crash', () => {
  const evidence = { screenshot: 'a.png', valuesFile: 'a.json' };

  it('a new application is filled', async () => {
    expect(planFor(null, 'dry')).toEqual({ action: 'fill' });
  });

  it('a dry run already filled is not filled again on a rerun (picks up where it stopped)', async () => {
    const store = memoryStore();
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence });
    expect(planFor(await store.get('app_a'), 'dry')).toMatchObject({ action: 'skip', reason: expect.stringMatching(/already filled/i) });
    // ...unless asked to redo it
    expect(planFor(await store.get('app_a'), 'dry', { refill: true })).toEqual({ action: 'fill' });
    // a real run fills it again, to compare against the approved values before submitting
    expect(planFor(await store.get('app_a'), 'real')).toEqual({ action: 'fill' });
  });

  it('a form that stopped for a question, or errored, is tried again', async () => {
    const store = memoryStore();
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'needs_review', valuesHash: null, evidence });
    expect(planFor(await store.get('app_a'), 'dry')).toEqual({ action: 'fill' });
  });

  it('submitted is final, in every mode, even with refill', async () => {
    const store = memoryStore();
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence });
    await beginSubmit(store, 'app_a', 'nonce1');
    await finishSubmit(store, 'app_a', 'submitted');
    for (const mode of ['dry', 'real'] as const) {
      expect(planFor(await store.get('app_a'), mode, { refill: true })).toMatchObject({ action: 'skip', reason: expect.stringMatching(/already applied/i) });
    }
  });

  it('a crash after pressing submit is never retried: it may have been sent', async () => {
    const store = memoryStore();
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence });
    await beginSubmit(store, 'app_a', 'nonce1');
    // (process dies here)
    expect(planFor(await store.get('app_a'), 'real', { refill: true })).toMatchObject({ action: 'skip', reason: expect.stringMatching(/may have been sent/i) });
  });

  it('beginSubmit refuses a second submit and a reused token', async () => {
    const store = memoryStore();
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence });
    await beginSubmit(store, 'app_a', 'nonce1');
    await expect(beginSubmit(store, 'app_a', 'nonce2')).rejects.toThrow(/already/i);
    await recordFill(store, { applicationId: 'app_b', jobKey: 'k2', outcome: 'ready', valuesHash: 'v', evidence });
    await expect(beginSubmit(store, 'app_b', 'nonce1', [...store.all.values()])).rejects.toThrow(/token was already used/i);
  });

  it('a form that visibly refused the submission goes back to review, and its token stays spent', async () => {
    const store = memoryStore();
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence });
    await beginSubmit(store, 'app_a', 'n1');
    await finishSubmit(store, 'app_a', 'not_sent', 'Email is required');
    expect(planFor(await store.get('app_a'), 'real')).toEqual({ action: 'fill' });
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence });
    await expect(beginSubmit(store, 'app_a', 'n1')).rejects.toThrow(/already used/);
    await recordFill(store, { applicationId: 'app_b', jobKey: 'k2', outcome: 'ready', valuesHash: 'v', evidence });
    await expect(beginSubmit(store, 'app_b', 'n1', [...store.all.values()])).rejects.toThrow(/already used/);
  });

  it('an application the site refused as spam is never tried again, and is not called sent', async () => {
    const store = memoryStore();
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence });
    await beginSubmit(store, 'app_a', 'n1');
    await finishSubmit(store, 'app_a', 'refused', 'flagged as possible spam');
    for (const mode of ['dry', 'real'] as const) expect(planFor(await store.get('app_a'), mode, { refill: true })).toEqual({ action: 'skip', reason: expect.stringMatching(/^Not sent: .*yourself/) });
    await expect(beginSubmit(store, 'app_a', 'n2')).rejects.toThrow(/already refused/);
  });

  it('a fill after a submit never downgrades the record', async () => {
    const store = memoryStore();
    await recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence });
    await beginSubmit(store, 'app_a', 'n');
    await finishSubmit(store, 'app_a', 'unconfirmed');
    await expect(recordFill(store, { applicationId: 'app_a', jobKey: 'k', outcome: 'ready', valuesHash: 'v', evidence })).rejects.toThrow(/already/i);
    expect((await store.get('app_a'))!.state).toBe('unconfirmed');
  });
});
