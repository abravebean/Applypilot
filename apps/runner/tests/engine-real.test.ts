import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from 'playwright';
import { applicationId } from '@applypilot/core/apply/application-id.ts';
import { createApprovalToken, publicKeyText } from '@applypilot/core/apply/approval.ts';
import type { AnswerContext } from '@applypilot/core/apply/questions.ts';
import type { BotConfig } from '@applypilot/core/config/types.ts';
import { launchBrowser } from '../src/browser.ts';
import { applyToForm } from '../src/engine.ts';
import { loadProfile } from '../src/profile.ts';

// Real-mode submission, only ever against local mock forms.
const base = loadProfile('example');
const config: BotConfig = structuredClone(base);
(config.answers as Record<string, unknown>)['consent'] = { data_processing: true };
const form = (name: string) => pathToFileURL(resolve('tests/fixtures/forms', name)).href;

// The approver key for these tests. Real runs trust only its public key.
const approver = (await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
const trustedKeys = [await publicKeyText(approver.publicKey)];
const approve = (applicationId: string, valuesHash: string) => createApprovalToken(approver.privateKey, { applicationId, valuesHash, ttlHours: 1 });

describe('real submission (mock forms)', () => {
  let browser: Browser;
  let dir: string;
  let resumePath: string;

  /** Dry run, approve exactly what it filled, then the real run: the only way a form gets submitted. */
  const approvedReal = async (page: Page, url: string, ctx: AnswerContext) => {
    const appId = await applicationId(config.profile.contact.email, url);
    const dryPage = await browser.newPage();
    const dry = await applyToForm(dryPage, { url, mode: 'dry', applicationId: appId, ctx, outDir: dir }).finally(() => dryPage.close());
    const token = dry.valuesHash ? await approve(appId, dry.valuesHash) : null;
    return applyToForm(page, { url, mode: 'real', applicationId: appId, ctx, outDir: dir, approval: { token, trustedKeys } });
  };
  beforeAll(async () => {
    browser = await launchBrowser();
    dir = mkdtempSync(join(tmpdir(), 'real-'));
    resumePath = join(dir, 'resume.pdf');
    writeFileSync(resumePath, '%PDF-1.4\n% test\n');
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
  });

  const submit = async (name: string) => {
    const page = await browser.newPage();
    try {
      const r = await approvedReal(page, form(name), { config, resumePath, source: 'greenhouse' });
      return { r, submitted: await page.evaluate(() => document.body.dataset['submitted'] === 'true') };
    } finally {
      await page.close();
    }
  };

  describe('approval token', () => {
    const ctx = () => ({ config, resumePath, source: 'greenhouse' as const });
    const submittedOn = (page: Page) => page.evaluate(() => document.body.dataset['submitted'] === 'true');

    it('without a token a real run fills the form but never presses submit', async () => {
      const page = await browser.newPage();
      try {
        const appId = await applicationId(config.profile.contact.email, form('greenhouse.html'));
        const r = await applyToForm(page, { url: form('greenhouse.html'), mode: 'real', applicationId: appId, ctx: ctx(), outDir: dir, approval: { token: null, trustedKeys } });
        expect(r).toMatchObject({ outcome: 'awaiting_approval', reason: expect.stringMatching(/no approval token/i) });
        expect(await submittedOn(page)).toBe(false);
      } finally {
        await page.close();
      }
    }, 60_000);

    it('a token signed by another key, or for other values, does not submit', async () => {
      const appId = await applicationId(config.profile.contact.email, form('greenhouse.html'));
      const stranger = (await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
      const page = await browser.newPage();
      try {
        const dry = await applyToForm(page, { url: form('greenhouse.html'), mode: 'dry', applicationId: appId, ctx: ctx(), outDir: dir });
        const forged = await createApprovalToken(stranger.privateKey, { applicationId: appId, valuesHash: dry.valuesHash!, ttlHours: 1 });
        const stale = await approve(appId, 'values-from-an-older-dry-run');
        for (const token of [forged, stale]) {
          await page.goto('about:blank');
          const r = await applyToForm(page, { url: form('greenhouse.html'), mode: 'real', applicationId: appId, ctx: ctx(), outDir: dir, approval: { token, trustedKeys } });
          expect(r.outcome).toBe('awaiting_approval');
          expect(await submittedOn(page)).toBe(false);
        }
      } finally {
        await page.close();
      }
    }, 60_000);

    it('a dry run saves a screenshot and the exact values entered, and an approval of them submits', async () => {
      const page = await browser.newPage();
      try {
        const appId = await applicationId(config.profile.contact.email, form('greenhouse.html'));
        const dry = await applyToForm(page, { url: form('greenhouse.html'), mode: 'dry', applicationId: appId, ctx: ctx(), outDir: dir });
        expect(dry.outcome).toBe('ready');
        expect(existsSync(dry.screenshot!)).toBe(true);
        const evidence = JSON.parse(readFileSync(dry.valuesFile!, 'utf8'));
        expect(evidence).toMatchObject({ applicationId: appId, valuesHash: dry.valuesHash, mode: 'dry' });
        expect(evidence.values).toContainEqual(expect.objectContaining({ label: expect.stringMatching(/first name/i), value: 'Jordan', required: true }));
        expect(evidence.values.find((v: { key?: string }) => v.key === 'resume').value).toMatch(/^resume\.pdf \(sha256 [0-9a-f]{16}\)$/);
        await page.goto('about:blank');
        const r = await applyToForm(page, { url: form('greenhouse.html'), mode: 'real', applicationId: appId, ctx: ctx(), outDir: dir, approval: { token: await approve(appId, dry.valuesHash!), trustedKeys } });
        expect(r.outcome).toBe('submitted');
      } finally {
        await page.close();
      }
    }, 60_000);

    it('real mode without an approval does not even type-check', () => {
      // @ts-expect-error: a real run needs applicationId and approval
      const call = () => applyToForm(null as unknown as Page, { url: 'x', mode: 'real', ctx: ctx(), outDir: dir });
      expect(typeof call).toBe('function');
    });
  });

  describe('applyToForm', () => {
    it('submits a complete form and screenshots the confirmation', async () => {
      const { r, submitted } = await submit('greenhouse.html');
      expect(submitted).toBe(true);
      expect(r).toMatchObject({ outcome: 'submitted', reason: expect.stringMatching(/thank you for applying/i) });
      expect(existsSync(r.screenshot!)).toBe(true);
    }, 60_000);

    it('does not submit when the page changes an answer after it was filled and approved', async () => {
      const page = await browser.newPage();
      try {
        // The change lands after the filled form is photographed, just before the submit click.
        const shoot = page.screenshot.bind(page);
        page.screenshot = async (o) => {
          const shot = await shoot(o);
          await page.evaluate(() => (document.querySelector<HTMLInputElement>('#last_name')!.value = 'Someone Else'));
          return shot;
        };
        const r = await approvedReal(page, form('greenhouse.html'), { config, resumePath, source: 'greenhouse' });
        expect(r).toMatchObject({ outcome: 'needs_review', reason: expect.stringMatching(/page changed "Last Name"/) });
        expect(await page.evaluate(() => document.body.dataset['submitted'])).toBeUndefined();
      } finally {
        await page.close();
      }
    }, 60_000);

    it('ticks a custom-styled checkbox whose real input is covered by a drawing', async () => {
      const { r, submitted } = await submit('custom-checkbox.html');
      expect(r.unanswered).toEqual([]);
      expect(r.outcome).toBe('submitted');
      expect(submitted).toBe(true);
    }, 60_000);

    it('follows Apply past a footer newsletter box instead of typing the applicant’s email into it', async () => {
      const page = await browser.newPage();
      try {
        const r = await approvedReal(page, form('newsletter-footer.html'), { config, resumePath, source: 'greenhouse' });
        expect(r.outcome).toBe('submitted');
        expect(r.answers.map((a) => a.label)).not.toContain('Enter work email');
      } finally {
        await page.close();
      }
    }, 60_000);

    it('treats a Cloudflare security check as a bot check, not a missing form', async () => {
      const { r } = await submit('cloudflare.html');
      expect(r).toMatchObject({ outcome: 'blocked', reason: expect.stringMatching(/bot check/) });
    }, 60_000);

    it('sends a required cover letter and "why us" answer built from the resume', async () => {
      const page = await browser.newPage();
      try {
        const coverLetter = { text: 'Dear Acme Hiring Team,\n\nletter', body: 'letter body', path: resumePath };
        const r = await approvedReal(page, form('cover-letter.html'), { config, resumePath, source: 'greenhouse', coverLetter });
        expect(r.unanswered).toEqual([]);
        expect(r.outcome).toBe('submitted');
        expect(r.answers.find((a) => a.key === 'why_interested')?.value).toBe('letter body');
        expect(r.answers.find((a) => a.key === 'cover_letter')?.kind).toBe('file');
      } finally {
        await page.close();
      }
    }, 60_000);

    it('fills type-to-search drop-downs (Greenhouse’s current forms) and skips their hidden helper inputs', async () => {
      const page = await browser.newPage();
      try {
        const r = await approvedReal(page, form('greenhouse-remix.html'), { config, resumePath, source: 'greenhouse' });
        expect(r.unanswered).toEqual([]);
        expect(r.outcome).toBe('submitted');
        const picked = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.combo')].map((c) => c.dataset['value']));
        expect(config.profile.current_location).toMatchObject({ city: 'Austin', state: 'TX' });
        expect(picked[0]).toBe('United States +1'); // not "United States Minor Outlying Islands"
        expect(picked[1]).toBe('Austin, Texas, United States'); // not Austin, Minnesota
        expect(picked.slice(2, 4)).toEqual(['Yes', 'No']); // authorized; WhatsApp declined: "No", not "I'd prefer not to say"
        expect(picked[4]).toBeUndefined(); // optional city with no matching option: left blank, didn't stop the form
        const eeo = await page.evaluate(() => ({
          gender: (document.querySelector('input[name="gender"]:checked') as HTMLInputElement | null)?.value,
          race: [...document.querySelectorAll<HTMLInputElement>('input[name="race[]"]:checked')].map((b) => b.value),
        }));
        expect(eeo).toEqual({ gender: 'd', race: ['d'] }); // radios inside a labelled section, and a checkbox group: declined
      } finally {
        await page.close();
      }
    }, 60_000);

    it('does not submit a form with unanswered questions', async () => {
      const { r, submitted } = await submit('unknown-question.html');
      expect(r.outcome).toBe('needs_review');
      expect(submitted).toBe(false);
    }, 60_000);

    it('stops when a CAPTCHA appears on submit and never solves it', async () => {
      const { r } = await submit('captcha-on-submit.html');
      expect(r).toMatchObject({ outcome: 'blocked', reason: expect.stringMatching(/captcha/i) });
    }, 60_000);

    it('reports a rejected submission (validation errors) for review', async () => {
      const { r } = await submit('validation-error.html');
      expect(r).toMatchObject({ outcome: 'needs_review', reason: expect.stringMatching(/rejected|required/i) });
    }, 60_000);

    it('flags a submit with no confirmation as unconfirmed (so it is still never retried)', async () => {
      const { r, submitted } = await submit('no-confirmation.html');
      expect(submitted).toBe(true);
      expect(r.outcome).toBe('unconfirmed');
    }, 60_000);

    it('counts a click as sent even if the page dies right after it (never retried)', async () => {
      const page = await browser.newPage();
      // The form is sent, then the tab goes away mid-watch (crash, closed window, killed context).
      void page
        .waitForFunction(() => document.body.dataset['submitted'] === 'true', undefined, { timeout: 30_000 })
        .then(() => page.close())
        .catch(() => {});
      const r = await approvedReal(page, form('no-confirmation.html'), { config, resumePath, source: 'greenhouse' });
      expect(r.outcome).toBe('unconfirmed');
      expect(r.reason).toMatch(/after clicking submit/i);
    }, 60_000);
  });
});
