import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { beginSubmit } from '@applypilot/core/apply/ledger.ts';
import { sha256Hex } from '@applypilot/core/apply/application-id.ts';
import { runBatch } from '../../src/batch.ts';
import { FileLedger } from '../../src/ledger-file.ts';
import { loadProfile } from '../../src/profile.ts';

it('BUG-3: a job sent under its other address, as recorded before, is not opened again', async () => {
  const config = loadProfile('example');
  const out = mkdtempSync(join(tmpdir(), 'bug3-'));
  const resumePath = join(out, 'resume.pdf');
  writeFileSync(resumePath, '%PDF-1.4\n');
  const old = `app_${(await sha256Hex(`${config.profile.contact.email.toLowerCase()}\nboards.greenhouse.io/acme/jobs/4012345`)).slice(0, 24)}`;
  await beginSubmit(new FileLedger(join(out, 'ledger', config.profile.id)), old, 'nonce-1');
  const browser = { newPage: () => Promise.reject(new Error('opened a page')) } as unknown as Browser;
  const jobs = [{ id: '1', company: 'Acme', title: 'Cook', applyUrl: 'https://job-boards.greenhouse.io/acme/jobs/4012345', resumePath }];
  const [r] = await runBatch({ config, browser, mode: 'dry', jobs, outRoot: out, sleep: async () => {}, approvalsDir: join(out, 'approvals'), trustedKeys: [] });
  expect(r).toMatchObject({ outcome: 'skipped' });
});
