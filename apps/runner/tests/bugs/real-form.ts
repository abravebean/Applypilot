import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from 'playwright';
import { applicationId } from '@applypilot/core/apply/application-id.ts';
import { createApprovalToken, publicKeyText } from '@applypilot/core/apply/approval.ts';
import { applyToForm } from '../../src/engine.ts';
import { loadProfile } from '../../src/profile.ts';

const config = loadProfile('example');
const approver = (await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
const trustedKeys = [await publicKeyText(approver.publicKey)];

/** A local mock form filled in a dry run, approved with a throwaway key, then really submitted (to the mock). */
export async function submitMock(browser: Browser, name: string, serve?: (page: Page) => Promise<string>) {
  const outDir = mkdtempSync(join(tmpdir(), 'bug-'));
  const resumePath = join(outDir, 'resume.pdf');
  writeFileSync(resumePath, '%PDF-1.4\n% test\n');
  const page = await browser.newPage();
  // `serve` answers for a made-up site, for forms that talk to their server while they are filled in.
  const url = (await serve?.(page)) ?? pathToFileURL(resolve('tests/fixtures/forms', name)).href;
  const id = await applicationId(config.profile.contact.email, url);
  const ctx = { config, resumePath, source: 'greenhouse' as const };
  try {
    const dry = await applyToForm(page, { url, mode: 'dry', applicationId: id, ctx, outDir });
    const token = await createApprovalToken(approver.privateKey, { applicationId: id, valuesHash: dry.valuesHash!, ttlHours: 1 });
    await page.goto('about:blank');
    const result = await applyToForm(page, { url, mode: 'real', applicationId: id, ctx, outDir, approval: { token, trustedKeys } });
    return { dry, result, pressed: await page.evaluate(() => ({ ...document.body.dataset })) };
  } finally {
    await page.close();
  }
}
