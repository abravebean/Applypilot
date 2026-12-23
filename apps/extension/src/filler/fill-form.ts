import { canRemember, rememberedAnswer, type RememberedAnswers } from '@applypilot/core/apply/remembered.ts';
import { answerField, type Answer, type AnswerContext } from '@applypilot/core/apply/questions.ts';
import { buttonChosen, cityOptionMatcher, comboChoice, looksLikeApplication, OPTION_SELECTOR, postedPlaces, READING_RESUME, sameText, scanForm, textOptionMatcher, type ScannedField } from '@applypilot/core/apply/form-scan.ts';
import { describeFinding, toneFindings } from '@applypilot/core/tailoring/tone.ts';

/**
 * Fills the application form on the current page from the person's own answers, in their own browser.
 * The same rules as the runner: answers come only from core's questions.ts, a question it can't answer is left
 * empty and listed (never guessed), and it never presses Submit. The person reviews and submits.
 */
export interface FillInput {
  ctx: AnswerContext;
  /** Files by answer key: "resume", "cover_letter". */
  files: Partial<Record<string, File>>;
  /** Answers they asked to keep, used for the same question only. */
  remembered?: RememberedAnswers | undefined;
  /** On a site whose pages aren't known: fill the application only, not a newsletter or search box beside it. */
  oneForm?: boolean;
}

export interface FillReport {
  filled: Array<{ label: string; value: string }>;
  /** Questions the person had already answered on the page: left exactly as they were. */
  kept: string[];
  /** Questions left for the person, with why. */
  forYou: Array<{ label: string; reason: string }>;
  notes: string[];
  /** The resume went into a file box. (Pages often remove the box afterwards, so it can't be checked later.) */
  resumeAttached: boolean;
  /** Questions left for the person whose answer can be kept for the next form. */
  canRemember: ScannedField[];
}

/** The fields of the page's application: the form with the most of them. Fields outside any form count as one form. */
export function applicationFields(): ScannedField[] {
  const forms = new Map<Element | null, ScannedField[]>();
  for (const f of scanForm()) {
    const form = document.querySelector(`[data-aab-id="${f.id}"]`)?.closest('form') ?? null;
    forms.set(form, [...(forms.get(form) ?? []), f]);
  }
  return [...forms.values()].filter(looksLikeApplication).sort((a, b) => b.length - a.length)[0] ?? [];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MARK = 'data-applypilot-left';

/** A field marked "needs you" so the person can find it. */
function markForPerson(field: ScannedField): void {
  for (const el of document.querySelectorAll<HTMLInputElement>(`[data-aab-id="${field.id}"]`)) {
    const box = (el.type === 'radio' || el.type === 'checkbox' ? el.closest<HTMLElement>('fieldset, [role="radiogroup"], [role="group"]') : el instanceof HTMLButtonElement ? el.parentElement : null) ?? el;
    box.setAttribute(MARK, '1');
    box.style.outline = '3px solid #f59e0b';
    box.style.outlineOffset = '2px';
  }
}

function clearMark(el: HTMLElement): void {
  el.removeAttribute(MARK);
  el.style.outline = '';
  el.style.outlineOffset = '';
}

function clearMarks(): void {
  for (const el of document.querySelectorAll<HTMLElement>(`[${MARK}]`)) clearMark(el);
}

/** Inputs the person changed themselves, and drop-downs they picked an option in. */
const touched = new WeakSet<Element>();
const picked = new WeakSet<Element>();
/** True while the filler itself ticks a box: a click made by a script still sends a "trusted" change. */
let ticking = false;

/**
 * Remembers which answers the person gave on this page, so pressing Fill (again) never replaces them. Only events
 * from a real key press, click or browser autofill count; values the filler or the page's own code set do not.
 */
export function watchPerson(): void {
  const changed = (e: Event) => {
    if (!e.isTrusted || ticking || !(e.target instanceof Element)) return;
    touched.add(e.target);
    // Their answer clears the "needs you" outline.
    const box = e.target.closest<HTMLElement>(`[${MARK}]`);
    if (box) clearMark(box);
  };
  document.addEventListener('input', changed, true);
  document.addEventListener('change', changed, true);
  // Yes/No buttons send a click, not a change.
  document.addEventListener(
    'click',
    (e) => {
      const button = e.isTrusted && e.target instanceof Element ? e.target.closest('button') : null;
      if (!button) return;
      touched.add(button);
      const box = button.closest<HTMLElement>(`[${MARK}]`);
      if (box) clearMark(box);
    },
    true,
  );
  const pickedOption = (e: Event) => {
    const input = document.activeElement;
    if (!e.isTrusted || !input) return;
    const byMouse = e.type === 'mousedown' && e.target instanceof Element && e.target.closest(OPTION_SELECTOR);
    const byKey = e instanceof KeyboardEvent && e.key === 'Enter' && input.getAttribute('aria-expanded') === 'true';
    if (byMouse || byKey) picked.add(input);
  };
  // Pressing down, not clicking: many lists close on the press, so a click never reaches the option.
  document.addEventListener('mousedown', pickedOption, true);
  document.addEventListener('keydown', pickedOption, true);
}

/** The person has answered this question on the page. A box they emptied again counts as not answered. */
function answeredByPerson(field: ScannedField): boolean {
  const els = [...document.querySelectorAll<HTMLInputElement>(`[data-aab-id="${field.id}"]`)];
  if (els.some((el) => picked.has(el))) return true;
  if (!els.some((el) => touched.has(el))) return false;
  // One box alone: unticking it is an answer too.
  if (els.length === 1 && els[0]!.type === 'checkbox') return true;
  return els.some((el) => (el instanceof HTMLButtonElement ? buttonChosen(el) : el.type === 'radio' || el.type === 'checkbox' ? el.checked : el.value.trim() !== ''));
}

/** What the person answered to this question on the page, as text. Null when they haven't. */
export function personAnswer(field: ScannedField): string | null {
  if (!answeredByPerson(field)) return null;
  const els = [...document.querySelectorAll<HTMLInputElement>(`[data-aab-id="${field.id}"]`)];
  const el = els[0]!;
  let value: string | null | undefined;
  if (field.combobox) {
    value = el.matches('.location-input') ? el.value : (comboChoice(el) ?? el.value);
  } else if (field.type === 'radio') {
    const chosen = els.find((e) => (e instanceof HTMLButtonElement ? buttonChosen(e) : e.checked));
    value = chosen && optionText(chosen);
  } else if (el instanceof HTMLSelectElement) value = el.selectedOptions[0]?.text;
  else value = el.value;
  return value?.trim() || null;
}

/** Sets a value so page frameworks (React and others) see it, as if typed. */
function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function setChecked(el: HTMLInputElement, on: boolean): void {
  if (el.checked !== on) {
    ticking = true;
    try {
      el.click(); // a click fires the events the page listens for
    } finally {
      ticking = false;
    }
  }
  if (el.checked !== on) throw new Error('checkbox did not change');
}

/** Presses a Yes/No button and checks the page took it. Pressing a chosen one again would clear it. */
async function chooseButton(b: HTMLButtonElement): Promise<void> {
  if (buttonChosen(b)) return;
  if (b.form && b.type === 'submit') throw new Error('pressing this button could send the form');
  b.click();
  for (let i = 0; i < 10 && !buttonChosen(b); i++) await sleep(50);
  if (!buttonChosen(b)) throw new Error('the button did not stay chosen');
}

const optionText = (el: HTMLInputElement | HTMLButtonElement) => ((el instanceof HTMLButtonElement ? el.textContent : el.labels?.[0]?.textContent) ?? el.value).replace(/[*✱]/g, ' ').replace(/\s+/g, ' ').trim();

function visibleOptions(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(OPTION_SELECTOR)].filter((o) => o.getClientRects().length > 0);
}
const textOf = (o: HTMLElement) => (o.textContent ?? '').replace(/\s+/g, ' ').trim();

function press(el: HTMLElement): void {
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
  }
}

function escape(input: HTMLElement): void {
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

/** Opens a type-to-search drop-down to read its options, then closes it. Search-as-you-type ones have none yet. */
async function comboOptions(input: HTMLInputElement): Promise<string[]> {
  input.focus();
  press(input);
  await sleep(250);
  const out = visibleOptions().map(textOf).filter(Boolean);
  escape(input);
  return out;
}

/** Types `search`, waits for options, and picks the one `choose` accepts. None fits: throws, the person answers. */
async function pickFromCombo(input: HTMLInputElement, search: string, choose: (options: string[]) => string | undefined): Promise<void> {
  input.focus();
  press(input);
  setValue(input, search);
  // Lever searches on a key press, not on a changed value.
  if (input.matches('.location-input')) input.dispatchEvent(new KeyboardEvent('keydown', { key: search.slice(-1), bubbles: true }));
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    await sleep(200);
    const options = visibleOptions();
    const pick = choose(options.map(textOf));
    if (pick !== undefined) {
      // The exact option, not the first containing the text ("No" must not pick "I'd prefer not to say").
      press(options.find((o) => textOf(o) === pick)!);
      for (let i = 0; i < 10 && comboChoice(input) === ''; i++) await sleep(50);
      if (comboChoice(input) === '') throw new Error('the list did not keep the choice');
      return;
    }
  }
  setValue(input, '');
  escape(input);
  throw new Error(`no option matching "${search}"`);
}

/** Waits while the page reads the attached resume, so its guesses don't land on top of the person's answers. */
async function resumeRead(): Promise<void> {
  await sleep(150);
  const reading = () => [...document.querySelectorAll(READING_RESUME)].some((e) => e.getClientRects().length > 0);
  for (let i = 0; i < 75 && reading(); i++) await sleep(200);
}

async function fill(field: ScannedField, answer: Answer, files: FillInput['files']): Promise<void> {
  const els = [...document.querySelectorAll<HTMLInputElement>(`[data-aab-id="${field.id}"]`)];
  const el = els[0];
  if (!el) throw new Error('field is gone');
  if (field.combobox) {
    if (answer.kind === 'option') {
      const want = answer.value;
      return pickFromCombo(el, want.replace(/\s*\+\d+$/, '').slice(0, 40), (opts) => opts.find((o) => o === want));
    }
    if (answer.kind === 'text') {
      const loc = answer.key === 'location';
      return pickFromCombo(el, loc ? answer.value.split(',')[0]!.trim() : answer.value, (loc ? cityOptionMatcher : textOptionMatcher)(answer.value));
    }
    throw new Error('drop-down needs an option');
  }
  if (field.group || field.type === 'radio') {
    if (answer.kind === 'check' && !answer.value) return; // "leave it unticked"
    if (answer.kind !== 'option') throw new Error('needs a person');
    const box = els.find((b) => optionText(b) === answer.value);
    if (!box) throw new Error(`option "${answer.value}" not found`);
    if (box instanceof HTMLButtonElement) return chooseButton(box);
    return setChecked(box, true);
  }
  switch (answer.kind) {
    case 'text':
      return setValue(el, answer.value);
    case 'option': {
      const select = el as unknown as HTMLSelectElement;
      const opt = [...select.options].find((o) => o.text.trim() === answer.value);
      if (!opt) throw new Error(`option "${answer.value}" not found`);
      return setValue(select, opt.value);
    }
    case 'check':
      return setChecked(el, answer.value);
    case 'file': {
      const file = files[answer.key];
      if (!file) throw new Error('no file to attach');
      const dt = new DataTransfer();
      dt.items.add(file);
      el.files = dt.files;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      await resumeRead();
      return;
    }
    default:
      return;
  }
}

const holds = (el: HTMLInputElement, value: string) => sameText(el.type, el.value, value);

export async function fillForm(input: FillInput): Promise<FillReport> {
  clearMarks();
  const report: FillReport = { filled: [], kept: [], forYou: [], notes: [], resumeAttached: false, canRemember: [] };
  const fields = (input.oneForm ? applicationFields() : scanForm()).filter((f) => {
    if (!answeredByPerson(f)) return true;
    report.kept.push(f.label);
    return false;
  });
  for (const f of fields) if (f.combobox) f.options = await comboOptions(document.querySelector<HTMLInputElement>(`[data-aab-id="${f.id}"]`)!);
  const shown = postedPlaces();
  const ctx: AnswerContext = shown.length ? { ...input.ctx, places: shown } : input.ctx;
  const written: Array<{ field: ScannedField; el: HTMLInputElement; value: string }> = [];
  for (const field of fields) {
    let answer = answerField(field, ctx);
    // Not covered by setup: what they answered to this same question before, if they asked to keep it.
    if (answer.kind === 'unknown' || (answer.kind === 'skip' && !answer.key)) answer = rememberedAnswer(field, input.remembered) ?? answer;
    if (answer.kind === 'skip') continue;
    if (answer.kind === 'unknown') {
      if (field.required) {
        report.forYou.push({ label: field.label, reason: answer.reason });
        if (canRemember(field)) report.canRemember.push(field);
        markForPerson(field);
      }
      continue;
    }
    // Generated prose (cover letter, "why us") is checked for machine-sounding wording; never rewritten.
    const prose = answer.key === 'cover_letter' || answer.key === 'why_interested' ? (answer.kind === 'text' ? answer.value : input.ctx.coverLetter?.text) : undefined;
    if (prose) {
      const findings = toneFindings(prose);
      const held = findings.filter((x) => x.severity === 'hold');
      if (held.length) {
        report.forYou.push({ label: field.label, reason: `the letter reads machine-written (${held.map(describeFinding).join(', ')}); write this one yourself` });
        markForPerson(field);
        continue;
      }
    }
    try {
      await fill(field, answer, input.files);
      const value = answer.kind === 'file' ? (input.files[answer.key]?.name ?? '') : answer.kind === 'check' ? (answer.value ? 'ticked' : 'left unticked') : String(answer.value);
      report.filled.push({ label: field.label, value });
      if (answer.kind === 'file' && answer.key === 'resume') report.resumeAttached = true;
      const el = document.querySelector<HTMLInputElement>(`[data-aab-id="${field.id}"]`);
      if (el && answer.kind === 'text' && !field.combobox) written.push({ field, el, value: answer.value });
    } catch (err) {
      // Optional and not fillable: left blank. Required: the person's.
      if (field.required) {
        report.forYou.push({ label: field.label, reason: `couldn't fill it: ${(err as Error).message}` });
        markForPerson(field);
      }
    }
  }
  // Look again: a page can clear or replace what was written (a board reading the resume does). Write it once
  // more, and if it still doesn't stay, say so instead of reporting it as filled.
  await sleep(300);
  const lost = written.filter((w) => w.el.isConnected && !touched.has(w.el) && !holds(w.el, w.value));
  for (const w of lost) setValue(w.el, w.value);
  if (lost.length) await sleep(300);
  for (const w of lost) {
    if (touched.has(w.el) || holds(w.el, w.value)) continue;
    report.filled = report.filled.filter((f) => f.label !== w.field.label);
    report.forYou.push({ label: w.field.label, reason: 'the page changed what was filled in; check this one' });
    markForPerson(w.field);
  }
  return report;
}

/** A sign-in or create-account step: ApplyPilot never types passwords or makes accounts. */
export function accountWall(): boolean {
  return [...document.querySelectorAll<HTMLInputElement>('input[type="password"]')].some((p) => p.getClientRects().length > 0);
}

/** A CAPTCHA the person must solve themselves. ApplyPilot never touches it. */
export function visibleCaptcha(): boolean {
  return [...document.querySelectorAll<HTMLElement>('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"], .g-recaptcha, .h-captcha, .cf-turnstile')].some(
    (el) => el.getClientRects().length > 0 && el.getBoundingClientRect().height > 20,
  );
}
