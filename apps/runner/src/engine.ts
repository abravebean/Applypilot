import { markSplit } from '@applypilot/core/apply/split-boxes.ts';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Locator, Page } from 'playwright';
import { answerField, CITY_BOX, type Answer, type AnswerContext, type FormField } from '@applypilot/core/apply/questions.ts';
import { buttonChosen, cityOptionMatcher, comboChoice, dateFor, looksLikeApplication, OPTION_SELECTOR, PLACEHOLDER_OPTION, postedPlaces, READING_RESUME, sameText, scanForm, textOptionMatcher } from '@applypilot/core/apply/form-scan.ts';
import { degreeSearch } from '@applypilot/core/onboard/education.ts';
import { sha256Hex, valuesHash } from '@applypilot/core/apply/application-id.ts';
import { assertPermit, verifyApproval, type SubmitPermit } from '@applypilot/core/apply/approval.ts';
import { describeFinding, toneFindings } from '@applypilot/core/tailoring/tone.ts';
import { watchSaves } from './saves.ts';

/**
 * Long waits for slow real pages. Tests set APPLYPILOT_WAIT_SCALE (vitest.config.ts) so a mock page that never
 * confirms doesn't cost 20 real seconds; real runs leave it unset (1).
 */
const WAIT_SCALE = Number(process.env.APPLYPILOT_WAIT_SCALE) > 0 ? Number(process.env.APPLYPILOT_WAIT_SCALE) : 1;
const wait = (ms: number) => Math.round(ms * WAIT_SCALE);

/**
 * Fills a company's own application form in a real browser.
 *
 * Guarantees, in every mode:
 *  - stops at a CAPTCHA, sign-in page or account-creation wall (never solves,
 *    never types a password, never creates an account)
 *  - fills only answers derived from the user's config (see questions.ts)
 *  - logs every answer next to the question it answered and screenshots the form
 * Real mode submits only when every required question is answered AND a valid approval token covers this
 * application and exactly the values just filled (core/apply/approval.ts); without one it stops as
 * "awaiting_approval" and nothing is clicked. Then it waits for the company's confirmation and screenshots it. A CAPTCHA that appears on
 * submit stops it (never solved); validation errors send the job to review.
 *
 * In dry-run mode it never clicks submit, and from the moment it starts filling
 * it blocks every request that sends data (POST/PUT/PATCH/DELETE): resume
 * uploads and autosaves never reach the company. Requests the page makes to load
 * itself before that (many forms load via POST) are allowed; they carry none of
 * the user's data.
 */
export type ApplyMode = 'dry' | 'real';
export type ApplyOutcome =
  | 'ready'
  | 'awaiting_approval'
  | 'submitted'
  | 'unconfirmed'
  | 'refused'
  | 'needs_review'
  | 'blocked'
  | 'closed'
  | 'no_form'
  | 'error'
  | 'skipped';

export interface LoggedAnswer {
  label: string;
  key?: string;
  kind: Answer['kind'];
  value: string;
  required?: boolean;
}

export interface ApplyResult {
  outcome: ApplyOutcome;
  reason: string | null;
  url: string;
  answers: LoggedAnswer[];
  unanswered: Array<{ label: string; reason: string }>;
  screenshot: string | null;
  /** Fingerprint of every value filled; what an approval token must name. Null until the form is filled. */
  valuesHash?: string | null;
  /** values.json next to the screenshot: the exact values entered. */
  valuesFile?: string | null;
  /** Wording notes on generated text (cover letter, motivation answer). */
  tone?: string[];
}

/** What a real run needs to press submit: a token Kevin signed, and the public keys that can check it. */
export interface Approval {
  token: string | null;
  trustedKeys: string[];
  /** Called with the permit right before the click (the ledger records "submitting" here). */
  beforeSubmit?: (permit: SubmitPermit) => Promise<void>;
  now?: Date;
}

export type ApplyOptions = { url: string; ctx: AnswerContext; outDir: string } & (
  | { mode: 'dry'; applicationId?: string }
  | { mode: 'real'; applicationId: string; approval: Approval }
);

interface DiscoveredField extends FormField {
  id: string;
  menu?: boolean;
}

// ---------------------------------------------------------------- page inspection (runs in the browser)
export async function detectWall(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    const captcha = document.querySelectorAll(
      'iframe[src*="recaptcha/api2/anchor"], iframe[src*="recaptcha/api2/bframe"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"], .g-recaptcha:not([data-size="invisible"]), .h-captcha, .cf-turnstile',
    );
    if ([...captcha].some(visible)) return 'CAPTCHA on the page';
    const body = document.body?.innerText ?? '';
    if (/access (is )?(temporarily )?(restricted|denied)|unusual (activity|traffic)|automated \(?bot\)? activity|verify (that )?you are (a )?human|are you a robot|checking your browser|performing security verification/i.test(body)) {
      return 'a bot check (the site flagged automated access)';
    }
    if (/verification code|one-time (pass)?code|we (sent|emailed) (you )?a code|enter the code/i.test(body)) {
      return 'an emailed verification code (identity check)';
    }
    if ([...document.querySelectorAll('input[type="password"]')].some(visible)) return 'sign-in page (password field)';
    const account = [...document.querySelectorAll('a, button, h1, h2, h3, [role="button"]')].find(
      (el) => visible(el) && /create (an )?account|sign in to apply|log ?in to apply|register to apply/i.test(el.textContent ?? ''),
    );
    if (account) return `account wall ("${(account.textContent ?? '').trim().slice(0, 40)}")`;
    return null;
  });
}

const CLOSED =
  /page (you are|you're) looking for (doesn['’]t|does not|no longer) exist|job not found|no longer (available|accepting applications|open)|position (has been |is )?(filled|closed)|job (posting )?(is |has )?(closed|expired|been removed)|this job is no longer|requisition (is )?closed|posting (has )?expired/i;

export async function detectClosed(page: Page): Promise<string | null> {
  const text = await page.evaluate(() => document.body?.innerText ?? '');
  const m = text.match(CLOSED);
  if (!m) return null;
  const line = text.split('\n').find((l) => CLOSED.test(l)) ?? m[0];
  return line.trim().slice(0, 120);
}

export async function discoverFields(page: Page): Promise<DiscoveredField[]> {
  const fields = await scanFields(page);
  for (const f of fields) if (f.combobox) f.options = await comboOptions(page, f);
  return fields;
}

const visibleOptions = async (page: Page): Promise<string[]> =>
  (await page.locator(OPTION_SELECTOR).filter({ visible: true }).allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);

/** Opens a type-to-search drop-down to read its options, then closes it. Search-as-you-type ones have none yet. */
async function comboOptions(page: Page, field: DiscoveredField): Promise<string[]> {
  const input = page.locator(`[data-aab-id="${field.id}"]`).first();
  try {
    await input.click({ timeout: 3000 });
    await page.waitForTimeout(300);
    const seen = await visibleOptions(page);
    return field.menu ? seen.filter((o) => !PLACEHOLDER_OPTION.test(o)) : seen;
  } catch {
    return [];
  } finally {
    await input.press('Escape').catch(() => {});
  }
}

const exactly = (text: string) => new RegExp(`^\\s*${text.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+')}\\s*$`);

/**
 * Picks an option in a type-to-search drop-down: types `search`, waits for options, and clicks the first one
 * `choose` accepts. Throws when none fits, so the question goes to the person instead of a wrong pick.
 */
async function pickFromCombo(page: Page, field: DiscoveredField, search: string, choose: (options: string[]) => string | undefined): Promise<string> {
  const input = page.locator(`[data-aab-id="${field.id}"]`).first();
  await input.click({ timeout: 3000 });
  if (!field.menu) {
    await input.fill('');
    await input.pressSequentially(search, { delay: 25 });
  }
  const deadline = Date.now() + wait(6000);
  let options: string[] = [];
  while (Date.now() < deadline) {
    await page.waitForTimeout(300);
    options = await visibleOptions(page);
    const pick = choose(options);
    if (pick !== undefined) {
      // The exact option, not the first one containing the text ("No" must not click "I'd prefer not to say").
      await page.locator(OPTION_SELECTOR).filter({ visible: true }).filter({ hasText: exactly(pick) }).first().click({ timeout: 3000 });
      for (let i = 0; i < 10 && (await input.evaluate(comboChoice)) === ''; i++) await page.waitForTimeout(50);
      if ((await input.evaluate(comboChoice)) === '') throw new Error('the list did not keep the choice');
      return pick;
    }
  }
  await input.press('Escape').catch(() => {});
  throw new Error(`no option matching "${search}"${options.length ? ` (saw: ${options.slice(0, 4).join(' | ')})` : ''}`);
}

export { cityOptionMatcher, looksLikeApplication, textOptionMatcher } from '@applypilot/core/apply/form-scan.ts';

async function scanFields(page: Page): Promise<DiscoveredField[]> {
  return markSplit(await page.evaluate(scanForm));
}

/**
 * The company's own form, without the careers-site wrapper. Greenhouse jobs often redirect to the employer's
 * site, where the form sits in an iframe or behind a Cloudflare check; Greenhouse's
 * hosted form for the same job is the same application. Lever and Ashby job pages put the form one click away.
 */
export function directFormUrl(url: string): string {
  try {
    const u = new URL(url);
    if (/^(job-boards|boards)\.greenhouse\.io$/.test(u.hostname)) {
      const m = u.pathname.match(/^\/([^/]+)\/jobs\/(\d+)\/?$/);
      if (m && m[1] !== 'embed') return `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(m[1]!)}&token=${m[2]}`;
    }
    const uuid = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
    if (u.hostname === 'jobs.lever.co') {
      const m = u.pathname.match(new RegExp(`^/([^/]+)/${uuid}/?$`, 'i'));
      if (m) return `https://jobs.lever.co/${m[1]}/${m[2]}/apply`;
    }
    if (u.hostname === 'jobs.ashbyhq.com') {
      const m = u.pathname.match(new RegExp(`^/([^/]+)/${uuid}/?$`, 'i'));
      // "?embed=js" stays: without it the page of an employer that shows its jobs only on its own site is not found.
      if (m) return `https://jobs.ashbyhq.com/${m[1]}/${m[2]}/application${u.searchParams.get('embed') === 'js' ? '?embed=js' : ''}`;
    }
  } catch {
    // not a URL: leave it alone
  }
  return url;
}

// ---------------------------------------------------------------- filling
/** Ticks or unticks a checkbox or radio, and checks it took. */
async function setBox(box: Locator, on: boolean): Promise<void> {
  // Custom-styled checkboxes hide the real input under a drawing: try a normal
  // click briefly, then its <label> (what a person clicks), then force it.
  try {
    await box.setChecked(on, { timeout: 3000 });
  } catch {
    if ((await box.isChecked()) !== on) {
      const id = await box.getAttribute('id');
      const label = id ? box.page().locator(`label[for="${id}"]`) : box.locator('xpath=ancestor::label[1]');
      if (await label.count()) await label.first().click({ timeout: 3000 }).catch(() => {});
      if ((await box.isChecked()) !== on) await box.setChecked(on, { force: true, timeout: 3000 }).catch(() => {});
      // Last resort for a box Playwright can't reach (inside a clipped scroll area): the DOM's own click.
      if ((await box.isChecked()) !== on) await box.evaluate((el) => (el as HTMLInputElement).click());
    }
  }
  if ((await box.isChecked()) !== on) throw new Error('checkbox did not change');
}

/** Presses a Yes/No button and checks the page took it. Pressing a chosen one again would clear it. */
async function chooseButton(button: Locator): Promise<void> {
  if (await button.evaluate(buttonChosen)) return;
  if (await button.evaluate((b) => Boolean((b as HTMLButtonElement).form) && (b as HTMLButtonElement).type === 'submit')) {
    throw new Error('pressing this button could send the form');
  }
  await button.click({ timeout: 3000 });
  for (let i = 0; i < 10; i++) {
    if (await button.evaluate(buttonChosen)) return;
    await button.page().waitForTimeout(50);
  }
  throw new Error('the button did not stay chosen');
}

/** Picks the radio, checkbox or Yes/No button carrying exactly this text. */
async function chooseLabelled(target: Locator, value: string): Promise<void> {
  for (const el of await target.all()) {
    const [text, isButton] = await el.evaluate((e) => {
      const button = e.tagName === 'BUTTON';
      // The label of this choice alone, not one around the whole group.
      const labels = [...((e as HTMLInputElement).labels ?? [])];
      const own = labels.find((l) => !labels.some((o) => o !== l && l.contains(o)));
      return [(button ? e.textContent : own?.textContent) ?? (e as HTMLInputElement).value, button] as const;
    });
    if (text.replace(/[*✱]/g, ' ').replace(/\s+/g, ' ').trim() === value) return isButton ? chooseButton(el) : setBox(el, true);
  }
  throw new Error(`option "${value}" not found`);
}

/** What goes into the box: a calendar day in the shape the box takes. */
async function boxValue(target: Locator, field: DiscoveredField, value: string): Promise<string> {
  if (field.type !== 'date') return value;
  const [type, hint] = await target.first().evaluate((e) => [(e as HTMLInputElement).type, e.getAttribute('placeholder')] as const);
  return dateFor(type, hint, value);
}

async function fill(page: Page, field: DiscoveredField, answer: Answer): Promise<void> {
  const target = page.locator(`[data-aab-id="${field.id}"]`);
  if (field.combobox) {
    // Address boxes suggest places while you type, but take what is typed.
    if (answer.kind === 'text' && answer.key === 'address') {
      await target.first().fill(answer.value);
      await target.first().press('Escape');
      return;
    }
    if (answer.kind === 'option') {
      const want = answer.value;
      await pickFromCombo(page, field, want.replace(/\s*\+\d+$/, '').slice(0, 40), (opts) => opts.find((o) => o === want));
      return;
    }
    if (answer.kind === 'text') {
      // Search-as-you-type (city, school): only an option that clearly is the answer is picked.
      const value = answer.value;
      if (answer.key === 'degree') {
        const degree = degreeSearch(value);
        await pickFromCombo(page, field, degree.type, degree.choose);
        return;
      }
      const choose = answer.key === 'location' ? cityOptionMatcher(value) : textOptionMatcher(value);
      await pickFromCombo(page, field, answer.key === 'location' ? value.split(',')[0]!.trim() : value, choose);
      return;
    }
    throw new Error('drop-down needs an option');
  }
  if (field.group) {
    if (answer.kind === 'check' && !answer.value) return; // "leave it unticked": nothing to do
    if (answer.kind !== 'option') throw new Error('a "select all that apply" question needs a person');
    return chooseLabelled(target, answer.value);
  }
  switch (answer.kind) {
    case 'text':
      await target.first().fill(await boxValue(target, field, answer.value));
      return;
    case 'option':
      if (field.type === 'radio') return chooseLabelled(target, answer.value);
      await target.first().selectOption({ label: answer.value });
      return;
    case 'check':
      return setBox(target.first(), answer.value);
    case 'file':
      await target.first().setInputFiles(answer.path);
      // The page may read the resume and write its guesses over other boxes: let it finish first.
      await page.waitForTimeout(150);
      await page.locator(READING_RESUME).filter({ visible: true }).first().waitFor({ state: 'hidden', timeout: wait(15_000) }).catch(() => {});
      return;
    default:
      return;
  }
}

type Written = { field: DiscoveredField; answer: Answer };

/** The filled questions whose answer is no longer on the page: it was wiped or replaced after filling. */
async function lostAnswers(page: Page, written: Written[]): Promise<Written[]> {
  const lost: Written[] = [];
  for (const w of written) {
    if (w.answer.kind === 'file' || !('value' in w.answer)) continue;
    const target = page.locator(`[data-aab-id="${w.field.id}"]`);
    if (w.field.combobox) {
      if ((await target.count()) && (await target.first().evaluate(comboChoice)) === '') lost.push(w);
      continue;
    }
    const now = await target.evaluateAll((els) =>
      els.map((e) => {
        const el = e as HTMLInputElement;
        const labels = [...(el.labels ?? [])];
        const text = (el.tagName === 'BUTTON' ? el.textContent : labels.find((l) => !labels.some((o) => o !== l && l.contains(o)))?.textContent) ?? el.value;
        const select = el.tagName === 'SELECT' ? (el as unknown as HTMLSelectElement).selectedOptions[0]?.text.trim() : undefined;
        return { type: el.type, value: select ?? el.value, checked: el.checked, button: el.tagName === 'BUTTON', text };
      }),
    );
    const value = w.field.type === 'date' && now.length ? await boxValue(target, w.field, String(w.answer.value)) : w.answer.value;
    let kept = true;
    if (now.length === 0) kept = true; // the page moved on from this question (its box is gone)
    else if (typeof value === 'boolean') kept = now[0]!.checked === value;
    else if (w.field.type === 'radio' || w.field.group) {
      const i = now.findIndex((n) => sameText('text', n.text, value));
      kept = i >= 0 && (now[i]!.button ? await target.nth(i).evaluate(buttonChosen) : now[i]!.checked);
    } else kept = sameText(now[0]!.type, now[0]!.value, value);
    if (!kept) lost.push(w);
  }
  return lost;
}

/** Answers and fills the given fields; unknown required questions are listed, never guessed. */
async function fillFields(
  page: Page,
  fields: DiscoveredField[],
  ctx: AnswerContext,
): Promise<Pick<ApplyResult, 'answers' | 'unanswered' | 'tone'> & { written: Written[] }> {
  const written: Written[] = [];
  const out: Required<Pick<ApplyResult, 'answers' | 'unanswered' | 'tone'>> = { answers: [], unanswered: [], tone: [] };
  for (const field of fields) {
    const answer = answerField(field, ctx);
    if (answer.kind === 'unknown') {
      out.unanswered.push({ label: field.label, reason: answer.reason });
      continue;
    }
    if (answer.kind === 'skip') continue;
    // Generated prose is checked for machine-sounding wording before it goes in. Never rewritten (its lines are
    // the person's own resume lines): a "hold" sends the question to the person, a "note" is logged.
    const prose = answer.key === 'cover_letter' || answer.key === 'why_interested' ? (answer.kind === 'text' ? answer.value : ctx.coverLetter?.text) : undefined;
    if (prose) {
      const findings = toneFindings(prose);
      const held = findings.filter((f) => f.severity === 'hold');
      out.tone.push(...findings.map((f) => `${field.label}: ${describeFinding(f)}`));
      if (held.length) {
        out.unanswered.push({ label: field.label, reason: `generated text reads machine-written (${held.map(describeFinding).join(', ')}); edit the resume summary or answer it yourself` });
        continue;
      }
    }
    try {
      await fill(page, field, answer);
      written.push({ field, answer });
      out.answers.push({
        label: field.label,
        key: answer.key,
        kind: answer.kind,
        value: answer.kind === 'file' ? await fileValue(answer.path, answer.key === 'cover_letter' ? ctx.coverLetter?.text : undefined) : String(answer.value),
        required: field.required,
      });
    } catch (err) {
      // An optional field the bot couldn't fill is left blank, like any optional unknown; only required ones stop it.
      if (field.required) out.unanswered.push({ label: field.label, reason: `could not fill: ${(err as Error).message.split('\n')[0]}` });
    }
  }
  // The values below are what gets approved, so they must be what the form holds. A page can wipe or replace an
  // answer (a board reading the resume does): fill it once more, then leave the application for the person.
  await page.waitForTimeout(300);
  const lost = await lostAnswers(page, written);
  for (const { field, answer } of lost) await fill(page, field, answer).catch(() => {});
  if (lost.length) await page.waitForTimeout(300);
  for (const { field } of await lostAnswers(page, lost)) out.unanswered.push({ label: field.label, reason: 'the page changed what was filled in' });
  return { ...out, written };
}

/**
 * A file as logged and approved: its name and a fingerprint of its content, so an approval covers that exact
 * resume. A cover letter PDF is re-rendered on each run (its bytes change), so its text is fingerprinted instead.
 */
async function fileValue(path: string, letterText: string | undefined): Promise<string> {
  const name = path.split(/[\\/]/).pop()!;
  const content = letterText ?? (await readFile(path).catch(() => null));
  return content ? `${name} (sha256 ${(await sha256Hex(typeof content === 'string' ? content : new Uint8Array(content))).slice(0, 16)})` : name;
}


const SUBMIT = /^\s*(submit( (my |your )?application)?|send( application)?|apply( now)?|complete application|finish)\s*$/i;
export const CONFIRMED =
  /thank you for (applying|your application|your interest|submitting)|application (has been |was )?(received|submitted|sent|complete)|we('ve| have) received your application|successfully (submitted|applied)|you('ve| have) (successfully )?applied/i;
const REJECTED = /(is|are) required|please (enter|fill|complete|select|provide|correct)|invalid|correct the (errors|following)|there (was|were) (a |some )?(problem|errors?)|could not be submitted|(?:could ?n[o'’]t|couldn['’]t|unable to|failed to) submit your application/i;
/** Ashby's "Your application submission was flagged as possible spam": it kept the form and sent nothing. */
const REFUSED_AS_SPAM = /\b(?:application|submission)\b[^.]{0,40}\b(?:was|is|has been) (?:flagged|marked|detected) as (?:possible |potential |likely )?spam\b/i;

/**
 * The button that sends the form that was filled: one saying Submit or Apply, else its last submit button. With none in
 * that form, one saying so outside any other form (pages that use no form). Never another form's, like a newsletter's.
 */
async function submitButton(page: Page, filled: string[]): Promise<Locator | null> {
  const mark = 'data-aab-form';
  for (const id of filled) {
    await page.locator(`[data-aab-id="${id}"]`).evaluateAll((els, m) => els.forEach((e) => ((e as HTMLInputElement).form ?? e.closest('form'))?.setAttribute(m, '')), mark);
  }
  const shown = await page.locator('button[type="submit"], input[type="submit"]').or(page.getByRole('button', { name: SUBMIT })).filter({ visible: true }).all();
  const found = await Promise.all(
    shown.map(async (button) => {
      const [form, says] = await button.evaluate((b, m) => {
        const f = (b as HTMLButtonElement).form ?? b.closest('form');
        return [f ? (f.hasAttribute(m) ? 'filled' : 'other') : 'none', (b as HTMLInputElement).value || b.getAttribute('aria-label') || b.textContent || ''] as const;
      }, mark);
      return { button, form, named: SUBMIT.test(says) };
    }),
  );
  const own = found.filter((b) => b.form === 'filled');
  return (own.findLast((b) => b.named) ?? own.at(-1) ?? found.findLast((b) => b.form === 'none' && b.named))?.button ?? null;
}

/**
 * Clicks the form's submit button once, then watches for 20s: a confirmation
 * (submitted), a CAPTCHA (blocked, never solved), or new error text (rejected,
 * sent to review) or a refusal as spam (refused, never tried again). A click with none of these is "unconfirmed".
 */
async function submitAndConfirm(
  page: Page,
  result: ApplyResult,
  shoot: (name: string) => Promise<void>,
  permit: SubmitPermit,
  check: { applicationId: string; valuesHash: string; /** Ids of the filled fields. */ filled: string[]; beforeSubmit?: (permit: SubmitPermit) => Promise<void> },
): Promise<ApplyResult> {
  // Throws for a permit verifyApproval didn't issue, or one for other values. Nothing is clicked.
  assertPermit(permit, check.applicationId, check.valuesHash);
  const wallBefore = await detectWall(page);
  if (wallBefore) {
    await shoot('blocked');
    return { ...result, outcome: 'blocked', reason: `Stopped at ${wallBefore} before submitting; needs you` };
  }
  const button = await submitButton(page, check.filled);
  if (!button) {
    return { ...result, outcome: 'needs_review', reason: 'Form filled, but no submit button was found' };
  }
  const before = new Set((await page.evaluate(() => document.body.innerText)).split('\n').map((l) => l.trim()));
  const urlBefore = page.url();
  await check.beforeSubmit?.(permit);
  // Playwright only throws from click() before the event is dispatched, so a throw here means nothing was sent.
  try {
    await button.click();
  } catch (err) {
    return { ...result, outcome: 'needs_review', reason: `Could not press submit (${(err as Error).message.split('\n')[0]}); nothing was sent` };
  }

  // From here on the form may have been sent. Any failure must count as "sent" (unconfirmed), never as an
  // error: errors stay eligible, and the next run would submit the same application a second time.
  try {
    return await watchAfterSubmit(page, result, shoot, before, urlBefore);
  } catch (err) {
    await shoot('after-submit').catch(() => {});
    return {
      ...result,
      outcome: 'unconfirmed',
      reason: `Page failed after clicking submit (${(err as Error).message.split('\n')[0]}); treated as sent, check your email`,
    };
  }
}

async function watchAfterSubmit(
  page: Page,
  result: ApplyResult,
  shoot: (name: string) => Promise<void>,
  before: Set<string>,
  urlBefore: string,
): Promise<ApplyResult> {
  const deadline = Date.now() + wait(20_000);
  while (Date.now() < deadline) {
    await page.waitForTimeout(500);
    const text = await page.evaluate(() => document.body?.innerText ?? '').catch(() => '');
    // Only what the click brought: a page can thank people for their interest before anything is sent.
    const newLines = text.split('\n').map((l) => l.trim()).filter((l) => l && !before.has(l));
    const confirmed = newLines.find((l) => CONFIRMED.test(l));
    if (confirmed) {
      await shoot('confirmation');
      return { ...result, outcome: 'submitted', reason: `Confirmed: "${confirmed.trim().slice(0, 100)}"` };
    }
    const wall = await detectWall(page).catch(() => null);
    if (wall) {
      await shoot('blocked-on-submit');
      return { ...result, outcome: 'blocked', reason: `${wall} appeared on submit; needs you` };
    }
    if (newLines.some((l) => REFUSED_AS_SPAM.test(l)) && page.url() === urlBefore) {
      await shoot('refused');
      return { ...result, outcome: 'refused', reason: 'Not sent: the site flagged it as possible spam. Apply to this one yourself in your usual browser; it is not tried again here' };
    }
    const error = newLines.find((l) => REJECTED.test(l));
    if (error && page.url() === urlBefore) {
      await shoot('rejected');
      return { ...result, outcome: 'needs_review', reason: `Submission rejected by the form: "${error.slice(0, 100)}"` };
    }
  }
  await shoot('after-submit');
  return { ...result, outcome: 'unconfirmed', reason: 'Clicked submit but saw no confirmation; check your email' };
}

export const APPLY_LINK = /^\s*(apply( now| for this (job|position|role)| here| to (this )?job)?|i['’]m interested|start (your )?application)\s*$/i;

export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
}

const COOKIE_REJECT = /^\s*(reject( all)?|decline( all)?|necessary only|only (necessary|essential)( cookies)?|use necessary cookies only|deny)\s*$/i;

/** After clicking Apply: wait (up to 15s) for actual form fields or a wall, not just any content. */
export async function waitForForm(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () =>
        [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].some((el) => (el as HTMLElement).offsetParent !== null) ||
        /verification code|create (an )?account|sign in|access (is )?(temporarily )?restricted/i.test(document.body?.innerText ?? ''),
      undefined,
      { timeout: wait(15_000) },
    )
    .catch(() => {});
}

/** If a cookie banner is showing, choose the most privacy-preserving option. Never "accept". */
export async function declineCookies(page: Page): Promise<void> {
  const btn = page.getByRole('button', { name: COOKIE_REJECT }).first();
  if (await btn.isVisible().catch(() => false)) await btn.click({ timeout: 3000 }).catch(() => {});
}

/** JS-heavy job pages render late: wait (up to 12s) for a form field, an apply button, or a closed notice. */
export async function waitForContent(page: Page): Promise<void> {
  await page
    .waitForFunction(
      (src) => {
        const re = new RegExp(src, 'i');
        const visible = (el: Element) => (el as HTMLElement).offsetParent !== null;
        if ([...document.querySelectorAll('input:not([type=hidden]), select, textarea')].some(visible)) return true;
        if (/access (is )?(temporarily )?restricted|unusual activity|no longer available|doesn.t exist/i.test(document.body?.innerText ?? '')) return true;
        return [...document.querySelectorAll('a, button, [role="button"]')].some((el) => visible(el) && re.test((el.textContent ?? '').trim()));
      },
      APPLY_LINK.source,
      { timeout: wait(12_000) },
    )
    .catch(() => {});
}

export async function applyToForm(startPage: Page, opts: ApplyOptions): Promise<ApplyResult> {
  let page = startPage;
  const result: ApplyResult = { outcome: 'error', reason: null, url: opts.url, answers: [], unanswered: [], screenshot: null };
  await mkdir(opts.outDir, { recursive: true });
  const shoot = async (name: string) => {
    const path = join(opts.outDir, `${opts.mode}-${name}-${Date.now()}.png`);
    await page.screenshot({ path, fullPage: true }).catch(() => {});
    result.screenshot = path;
  };

  try {
    let filling = false;
    if (opts.mode === 'dry') {
      // Context-wide, so a form that opens in a new tab is guarded too.
      await page.context().route('**/*', (route) =>
        filling && !['GET', 'HEAD', 'OPTIONS'].includes(route.request().method()) ? route.abort('blockedbyclient') : route.continue(),
      );
    }
    await page.goto(directFormUrl(opts.url), { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await settle(page);
    await waitForContent(page);
    await declineCookies(page);

    const closed = await detectClosed(page);
    if (closed) {
      await shoot('closed');
      return { ...result, outcome: 'closed', reason: `Posting closed: "${closed}"` };
    }

    let wall = await detectWall(page);
    let fields = wall ? [] : await discoverFields(page);
    let places = await page.evaluate(postedPlaces);

    // Job pages often show the description first, with an "Apply" link to the form.
    if (!wall && !looksLikeApplication(fields)) {
      const link = page
        .getByRole('link', { name: APPLY_LINK })
        .or(page.getByRole('button', { name: APPLY_LINK }))
        .or(page.locator('a, button, [role="button"]').filter({ hasText: APPLY_LINK }))
        .first();
      if (await link.count()) {
        const popup = page.context().waitForEvent('page', { timeout: 4000 }).catch(() => null);
        await link.click();
        const opened = await popup;
        if (opened) page = opened; // some sites open the application in a new tab
        await settle(page);
        await waitForForm(page);
        await declineCookies(page);
        wall = await detectWall(page);
        fields = wall ? [] : await discoverFields(page);
        // The form page may not repeat where the job is; the posting it came from did.
        places = [...new Set([...places, ...(await page.evaluate(postedPlaces))])];
      }
    }
    if (wall) {
      await shoot('blocked');
      return { ...result, outcome: 'blocked', reason: `Stopped at ${wall}; needs you` };
    }
    if (!looksLikeApplication(fields)) {
      await shoot('no-form');
      return { ...result, outcome: 'no_form', reason: 'No application form found on the page' };
    }

    const saves = watchSaves(page);
    filling = true; // from here on, nothing the page tries to send leaves the machine (dry run)
    const filled = await fillFields(page, fields, { ...opts.ctx, places, page: `${opts.ctx.page ?? ''} ${await page.title()} ${page.url()}`, cityBox: fields.some((f) => CITY_BOX.test(f.label)) });
    result.answers.push(...filled.answers);
    result.unanswered.push(...filled.unanswered);
    result.tone = filled.tone ?? [];
    result.valuesHash = await valuesHash(result.answers);

    await shoot('filled');
    result.valuesFile = join(opts.outDir, `${opts.mode}-values-${Date.now()}.json`);
    await writeFile(
      result.valuesFile,
      `${JSON.stringify(
        {
          applicationId: opts.applicationId ?? null,
          url: opts.url,
          formUrl: page.url(),
          mode: opts.mode,
          valuesHash: result.valuesHash,
          screenshot: result.screenshot,
          values: result.answers,
          unanswered: result.unanswered,
          tone: result.tone,
        },
        null,
        2,
      )}\n`,
    );
    if (result.unanswered.length) {
      return { ...result, outcome: 'needs_review', reason: `${result.unanswered.length} question(s) need your answer` };
    }
    if (opts.mode === 'dry') {
      return { ...result, outcome: 'ready', reason: 'All required questions answered; ready for your approval (nothing submitted)' };
    }
    const check = await verifyApproval(opts.approval.token, {
      applicationId: opts.applicationId,
      valuesHash: result.valuesHash,
      trustedKeys: opts.approval.trustedKeys,
      now: opts.approval.now,
    });
    if (!check.ok) return { ...result, outcome: 'awaiting_approval', reason: `Not submitted: ${check.reason}` };
    // Leaving the last box is what saves its answer on many forms; without this, the press itself would start that save.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
    if (!(await saves.settled(wait(1000), wait(20_000)))) {
      return { ...result, outcome: 'needs_review', reason: 'Not submitted: the site was still saving your answers. Try again later, or apply yourself' };
    }
    const changed = await lostAnswers(page, filled.written);
    if (changed.length) {
      return { ...result, outcome: 'needs_review', reason: `Not submitted: the page changed "${changed[0]!.field.label}" after it was filled` };
    }
    return await submitAndConfirm(page, result, shoot, check.permit, {
      applicationId: opts.applicationId,
      valuesHash: result.valuesHash,
      filled: filled.written.map((w) => w.field.id),
      beforeSubmit: opts.approval.beforeSubmit,
    });
  } catch (err) {
    await shoot('error');
    return { ...result, outcome: 'error', reason: (err as Error).message.split('\n')[0] ?? 'unknown error' };
  }
}
