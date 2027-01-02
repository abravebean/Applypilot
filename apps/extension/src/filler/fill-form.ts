import { canRemember, correctedAnswer, learnsCorrection, questionKey, rememberedAnswer, type RememberedAnswers } from '@applypilot/core/apply/remembered.ts';
import { rewordedAnswer, type Choice } from '@applypilot/core/apply/similar.ts';
import { addInSetup, answerField, CITY_BOX, isUs, type Answer, type AnswerContext } from '@applypilot/core/apply/questions.ts';
import { buttonChosen, cityOptionMatcher, comboChoice, dateFor, deepAll, looksLikeApplication, OPTION_SELECTOR, PLACEHOLDER_OPTION, postedPlaces, READING_RESUME, sameText, scanForm as readForm, textOptionMatcher, type ScannedField } from '@applypilot/core/apply/form-scan.ts';
import { STATE_NAMES, stateCode } from '@applypilot/core/config/states.ts';
import { degreeSearch } from '@applypilot/core/onboard/education.ts';
import { markSplit } from '@applypilot/core/apply/split-boxes.ts';
import { fillWorkHistory, SIGNED_ON, signToday, WORK_BLOCK } from './work-history.ts';
import type { Past } from '@applypilot/core/apply/past.ts';
import { aboutSomeoneElse, ENTRY, fillSections, planSections, type PastOnForms } from './sections.ts';
import { allMarks, clearMarks, mark, type State } from './marks.ts';
import { currentStep, stepNow, type Step } from './steps.ts';

/**
 * Fills the application form on the current page from the person's own answers, in their own browser.
 * The same rules as the runner: answers come only from core's questions.ts, a question it can't answer is left
 * empty and listed (never guessed), and it never presses Submit. The person reviews and submits.
 */
export interface FillInput {
  ctx: AnswerContext;
  /** Files by answer key: "resume", "cover_letter". */
  files: Partial<Record<string, File>>;
  /** Answers from earlier forms, used for the same question only. */
  remembered?: RememberedAnswers | undefined;
  /**
   * Their own stories that fit a question, offered on a “Tell us about a time” box and never filled in for them.
   * Handed in, so the phone's bookmark, which has no stories, doesn't carry the code that picks them.
   */
  storiesFor?: ((label: string) => Choice[]) | undefined;
  /** Offering and keeping answers, which the phone's bookmark doesn't do: handed in for the same reason. */
  learning?: {
    suggestAnswers: (field: ScannedField, saved: RememberedAnswers | undefined, skills: string[]) => Choice[];
    /** Details of past jobs and schools typed on the page (sections.ts). */
    past: PastOnForms;
    pastToKeep: (ctx: AnswerContext) => ToKeep[];
  } | undefined;
  /** What in a written letter sounds machine-made. Without it no letter is filled in (the bookmark has none). */
  toneOf?: ((text: string) => string[]) | undefined;
  /** On a site whose pages aren't known: fill the application only, not a newsletter or search box beside it. */
  oneForm?: boolean;
  /** A later page of an application they are filling: it may ask no name and only one or two things. */
  laterPage?: boolean;
  /** Filling a page they didn't press Fill on: what is already in it stays (they may have come back to it). */
  onlyEmpty?: boolean;
  /** What they typed on this form before it closed, by `Asked.key`. */
  place?: Record<string, string> | null | undefined;
}

/** A question and its boxes: ids on the page are numbered anew each time it is read, the boxes stay the same. */
export interface ToKeep {
  field: ScannedField;
  els: HTMLInputElement[];
  /** What setup answers to it. Another answer from the person is a correction. */
  setupSays?: string;
  /** Filled with an earlier correction. */
  corrected?: boolean;
  /** About this past job or school only. */
  past?: Past;
  /** Filled by the page once they answered this one: then it is their answer too. */
  withEls?: { field: ScannedField; els: HTMLInputElement[] };
  /** Kept under these words, whatever the form calls it (HOME). */
  as?: string;
}

/** A question left empty, with answers the person can pick from. */
export interface Suggested {
  field: ScannedField;
  els: HTMLInputElement[];
  choices: Choice[];
}

/** A question on the page by a name that is the same when the form is opened again. */
export interface Asked extends ToKeep {
  key: string;
}

export interface FillReport {
  filled: Array<{ label: string; value: string }>;
  /** Questions the person had already answered on the page: left exactly as they were. */
  kept: string[];
  /** Questions left for the person, with why. */
  forYou: Array<{ label: string; reason: string }>;
  /** Questions with a mark on the page. */
  marked: string[];
  notes: string[];
  /** What to add in setup so fewer questions are left next time. */
  addInSetup: string[];
  /** The resume went into a file box. (Pages often remove the box afterwards, so it can't be checked later.) */
  resumeAttached: boolean;
  /** Filled with what they answered on an earlier form. */
  fromEarlier: string[];
  /** Left empty, with answers to pick from. */
  suggested: Suggested[];
  /** Questions whose answers from before the page closed were put back. */
  putBack: string[];
  /** Every question of the page. */
  asked: Asked[];
  /** Questions whose answer can be kept for the next form: ones setup doesn't cover, and corrections. */
  canRemember: ToKeep[];
  /** The same, as the page is now: it may have drawn a box anew, or a question that wasn't there. */
  stillToKeep: (known: ToKeep[]) => ToKeep[];
  /** Buttons that keep a job or school Fill wrote ("Save"): Fill goes on once the person presses one. */
  saves: HTMLElement[];
  /** The page as it was filled, to notice when the next one comes. */
  step: Step;
}

/** The page's questions, with one answer asked for in several boxes told as such. */
const scanForm = () => markSplit(readForm());

/** The fields of the page's application: the form with the most of them. Fields outside any form count as one form. */
export function applicationFields(laterPage = false): ScannedField[] {
  const forms = new Map<Element | null, ScannedField[]>();
  for (const f of scanForm()) {
    const el = inputsOf(f)[0];
    const form = el ? formOf(el) : null;
    // "Refer a friend" and job alerts ask for a name, an email and even a resume (ApplicantPro).
    if (form && NOT_APPLICATION.test(`${form.id} ${form.getAttribute('class') ?? ''} ${form.getAttribute('action') ?? ''}`)) continue;
    forms.set(form, [...(forms.get(form) ?? []), f]);
  }
  const own = (list: ScannedField[]) => list.filter((f) => !inputsOf(f)[0]?.closest('header, footer, nav, aside, [role="search"]'));
  const asks = (list: ScannedField[]) => list.some((f) => f.type !== 'email' && !/^\W*(e-?mail|search|language|keyword)/i.test(f.label));
  return [...forms.values()].map((l) => (laterPage ? own(l) : l)).filter((l) => looksLikeApplication(l) || (laterPage && asks(l))).sort((a, b) => b.length - a.length)[0] ?? [];
}

const NOT_APPLICATION = /\brefer(ral)?[-_]|refer-?a-?friend|newsletter|subscribe|job-?alert/i;
/** The form around an input, also when the input sits inside web components. */
export function formOf(el: Element): Element | null {
  for (let e: Element | null = el; e; ) {
    const form = e.closest('form');
    if (form) return form;
    const root: Node = e.getRootNode();
    e = root instanceof ShadowRoot ? root.host : null;
  }
  return null;
}
/** The inputs of a question, wherever they sit on the page. */
export const inputsOf = (field: ScannedField) => deepAll<HTMLInputElement>(`[data-aab-id="${field.id}"]`);
/** What was really clicked or typed in: events from inside a web component name only the component. */
const targetOf = (e: Event) => (e.composedPath()[0] ?? e.target) as EventTarget | null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Marks a question by its state: filled, worth a check, or the person's to answer. See marks.ts. */
const markField = (field: ScannedField, state: State, why: string) => mark({ label: field.label, field, els: inputsOf(field) }, state, why);

/** Inputs the person changed themselves, and drop-downs they picked an option in. */
const touched = new WeakSet<Element>();
const picked = new WeakSet<Element>();
/** Counts a box as answered by them: what they asked for with a press. */
export const touch = (el: Element): void => void touched.add(el);
export const wasTouched = (el: Element): boolean => touched.has(el);
/** True while the filler itself ticks a box: a click made by a script still sends a "trusted" change. */
let ticking = false;

/**
 * Remembers which answers the person gave on this page, so pressing Fill (again) never replaces them. Only events
 * from a real key press, click or browser autofill count; values the filler or the page's own code set do not.
 */
export function watchPerson(): void {
  const changed = (e: Event) => {
    const target = targetOf(e);
    if (!e.isTrusted || ticking || !(target instanceof Element)) return;
    touched.add(target);
  };
  document.addEventListener('input', changed, true);
  document.addEventListener('change', changed, true);
  // Yes/No buttons send a click, not a change.
  document.addEventListener(
    'click',
    (e) => {
      const target = targetOf(e);
      const button = e.isTrusted && target instanceof Element ? target.closest('button') : null;
      if (button) touched.add(button);
    },
    true,
  );
  /** The button drop-down that was opened last: choosing in its list moves the focus into the list. */
  let menu: Element | null = null;
  const pickedOption = (e: Event) => {
    if (!e.isTrusted) return;
    const target = targetOf(e);
    const inList = target instanceof Element && target.closest(OPTION_SELECTOR);
    const opener = target instanceof Element ? target.closest('[aria-haspopup="listbox"], [role="combobox"]:not(input)') : null;
    if (opener) menu = opener;
    if (menu && inList && (e.type === 'mousedown' || (e as KeyboardEvent).key === 'Enter')) picked.add(menu);
    let input = document.activeElement;
    while (input?.shadowRoot?.activeElement) input = input.shadowRoot.activeElement;
    if (!input) return;
    const byMouse = e.type === 'mousedown' && e.target instanceof Element && e.target.closest(OPTION_SELECTOR);
    const byKey = e instanceof KeyboardEvent && e.key === 'Enter' && input.getAttribute('aria-expanded') === 'true';
    if (byMouse || byKey) picked.add(input);
  };
  // Pressing down, not clicking: many lists close on the press, so a click never reaches the option.
  document.addEventListener('mousedown', pickedOption, true);
  document.addEventListener('keydown', pickedOption, true);
}

/** The person has answered this question on the page. A box they emptied again counts as not answered. */
export function answeredByPerson(field: ScannedField, els = inputsOf(field)): boolean {
  if (els.some((el) => picked.has(el))) return true;
  if (!els.some((el) => touched.has(el))) return false;
  // One box alone: unticking it is an answer too.
  if (els.length === 1 && els[0]!.type === 'checkbox') return true;
  if (field.menu) return false; // opening it is not an answer
  return els.some((el) => (el instanceof HTMLButtonElement ? buttonChosen(el) : el.type === 'radio' || el.type === 'checkbox' ? el.checked : el.value.trim() !== ''));
}

/** The label of each file box Fill gave a file to, with the file: some pages swap the box and show the name elsewhere. */
const attachedTo = new Map<string, string>();
/** Sliders Fill has set. */
const moved = new WeakSet<Element>();
/** A file's name shown by this file box, not by another one (the resume's name says nothing of the cover letter's box). */
function namedBeside(el: Element, name: string): boolean {
  for (let box = el.parentElement; box && box.querySelectorAll('input[type="file"]').length <= 1; box = box.parentElement) {
    if ((box as HTMLElement).innerText?.includes(name)) return true;
  }
  return false;
}
/** The page shows an answer, whoever gave it. */
export function hasAnswer(field: ScannedField, files: FillInput['files']): boolean {
  const els = inputsOf(field);
  const el = els[0];
  if (!el) return false;
  if (field.type === 'file') return Boolean(el.files?.length) || Object.values(files).some((f) => f && (namedBeside(el, f.name) || (attachedTo.get(field.label) === f.name && document.body.innerText.includes(f.name))));
  if (el.closest(PROMPT)) return promptChosen(el).length > 0;
  if (field.combobox) {
    const choice = comboChoice(el);
    // Half a search in an open list is not an answer.
    return Boolean((choice ?? (el.getAttribute('aria-expanded') === 'true' ? '' : el.value))?.trim());
  }
  if (el instanceof HTMLSelectElement) {
    // A first line that is a real choice ("Decline to answer", JazzHR) is an answer; "Select…" or an empty one is not.
    const first = el.selectedOptions[0];
    return el.selectedIndex > 0 || (!!first && first.value !== '' && first.text.trim() !== '' && !PLACEHOLDER_OPTION.test(first.text.trim()) && !/^no answer$/i.test(first.text.trim()));
  }
  // A slider always has a value: only one that was moved is an answer (Teamtailor).
  if (el.type === 'range') return touched.has(el) || moved.has(el);
  if (els.some((e) => e instanceof HTMLButtonElement || e.type === 'radio' || e.type === 'checkbox')) return els.some((e) => (e instanceof HTMLButtonElement ? buttonChosen(e) : e.checked));
  return el.value.trim() !== '';
}

/** What the page shows as the answer, as text, whoever gave it. */
export function shownAnswer(field: ScannedField, els: HTMLInputElement[]): string {
  const el = els[0];
  if (!el) return '';
  if (field.type === 'file') return [...(el.files ?? [])].map((f) => f.name).join(', ');
  if (el.closest(PROMPT)) return promptChosen(el).join(', ');
  if (field.combobox) return (comboChoice(el) ?? el.value ?? '').trim();
  if (el instanceof HTMLSelectElement) return el.selectedIndex >= 0 ? el.selectedOptions[0]!.text.trim() : '';
  if (el instanceof HTMLButtonElement || el.type === 'radio' || el.type === 'checkbox') {
    const on = els.filter((e) => (e instanceof HTMLButtonElement ? buttonChosen(e) : e.checked));
    return field.group || field.type === 'radio' ? on.map(optionText).join(', ') : on.length ? 'ticked' : '';
  }
  return el.value.trim();
}

/** What the person answered to this question on the page, as text. Null when they haven't. */
export function personAnswer({ field, els, withEls }: ToKeep): string | null {
  if (!answeredByPerson(field, els)) return withEls && personAnswer(withEls) ? shownAnswer(field, els) || null : null;
  const el = els[0]!;
  let value: string | null | undefined;
  if (field.combobox) {
    // An address box suggests places, but takes what is typed.
    value = el.matches('.location-input') || (!field.menu && /^\W*(\w+ ){0,2}(address|street)\b/i.test(field.label)) ? el.value : (comboChoice(el) ?? (picked.has(el) ? el.value : null)); // half a search is not an answer
  } else if (field.type === 'radio') {
    const chosen = els.find((e) => (e instanceof HTMLButtonElement ? buttonChosen(e) : e.checked));
    value = chosen && optionText(chosen);
  } else if (el instanceof HTMLSelectElement) value = el.selectedOptions[0]?.text;
  else value = el.value;
  return value?.trim() || null;
}

/** Puts in the answer the person picked. It is theirs: Fill never replaces it. */
export async function answerFor({ field, els }: Suggested, value: string): Promise<void> {
  await fill(field, { kind: field.type === 'select' || field.type === 'radio' ? 'option' : 'text', value, key: 'picked' }, {}, els);
  for (const el of els) {
    touched.add(el);
    if (field.menu || field.combobox) picked.add(el);
  }
}

/** Sets a value so page frameworks (React and others) see it, as if typed. */
export function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
  if (el.type === 'range') moved.add(el);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
/** Many pages (Workday) keep an answer only once its box is left. */
export function leave(el: HTMLElement): void {
  el.dispatchEvent(new FocusEvent('blur'));
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
}

export function setChecked(el: HTMLInputElement, on: boolean): void {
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

/** The label of one choice. A label around the whole group (Lever's race question) names the question, not the choice. */
const ownLabel = (el: HTMLInputElement) => {
  const labels = [...(el.labels ?? [])];
  return labels.find((l) => !labels.some((o) => o !== l && l.contains(o)));
};
const optionText = (el: HTMLInputElement | HTMLButtonElement) => ((el instanceof HTMLButtonElement ? el.textContent : ownLabel(el)?.textContent) ?? el.value).replace(/[*✱]/g, ' ').replace(/\s+/g, ' ').trim();

function visibleOptions(): HTMLElement[] {
  return deepAll<HTMLElement>(OPTION_SELECTOR).filter((o) => o.getClientRects().length > 0);
}
const textOf = (o: HTMLElement) => (o.textContent ?? '').replace(/\s+/g, ' ').trim();

function press(el: HTMLElement): void {
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    const init = { bubbles: true, cancelable: true, composed: true, view: window };
    el.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, { ...init, pointerType: 'mouse' }) : new MouseEvent(type, init));
  }
}

function escape(input: HTMLElement): void {
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

/** Names of the files Fill attached on this page. */
const attachedByFill = new Set<string>();
/**
 * A file the page already shows beside a file box, that Fill did not put there: Workday keeps the resume from its
 * first step, and attaching one more would send two.
 */
export function fileThere(el: Element): string | null {
  for (let box = el.parentElement, i = 0; box && i < 4 && !box.matches('form, main, body'); box = box.parentElement, i++) {
    if (box.querySelectorAll('input[type="file"]').length > 1) break;
    const text = box.textContent ?? '';
    // "Accepted: .pdf,.doc,.docx" names kinds of files, not one.
    const name = /(?<![.\p{L}\p{N}])(?!(?:pdf|docx?|rtf|odt|txt)\.)[\p{L}\p{N}](?:[^\s/\\,;:]*[\p{L}\p{N})\]_-])?\.(pdf|docx?|rtf|odt)(?![\p{L}\p{N}])/iu.exec(text)?.[0];
    if (name) return [...attachedByFill].some((f) => text.includes(f)) ? null : name;
  }
  return null;
}

/** Workday's search-and-pick box: words typed in it count only once they are picked from its list. */
export const PROMPT = '[data-automation-id="multiSelectContainer"]';
const PROMPT_OPTION = '[data-automation-id="promptOption"], [data-automation-id="promptLeafNode"], [role="option"]';
const PROMPT_CHOSEN = '[data-automation-id="selectedItem"], [data-automation-id="selectedItemList"] li';
/** A name as lists write it: "The University of X" and "University of X" are one. */
const listName = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim().replace(/^the /, '');
/** What is picked in a search-and-pick box. */
export function promptChosen(el: Element): string[] {
  const box = el.closest(PROMPT);
  const pills = box ? [...box.querySelectorAll<HTMLElement>(PROMPT_CHOSEN)] : [];
  return pills.filter((p) => !pills.some((o) => o !== p && p.contains(o))).map((p) => p.getAttribute('data-automation-label') ?? textOf(p)).filter(Boolean);
}

async function unpick(el: Element, names: string[]): Promise<void> {
  for (const pill of el.closest(PROMPT)?.querySelectorAll<HTMLElement>(PROMPT_CHOSEN) ?? []) {
    if (!names.includes(pill.getAttribute('data-automation-label') ?? textOf(pill))) continue;
    const off = pill.querySelector<HTMLElement>('[data-automation-id="DELETE_charm"], [aria-label^="delete" i], [aria-label^="remove" i]');
    if (off) press(off);
  }
  await sleep(200);
  const left = promptChosen(el).filter((c) => names.includes(c));
  if (left.length) throw new Error(`the form picked “${left[0]}” by itself; change it if that’s wrong`);
}

/**
 * Searches a search-and-pick box for a name and picks the choice that is that name, written the same way. The list
 * shows on Enter. No such choice, or two of them: nothing is picked and the search is cleared, so the person picks.
 * `names` are ways the resume writes the one thing. Returns the choice as the form names it.
 */
export async function pickFromPrompt(el: HTMLInputElement, names: string[], waits = 14): Promise<string> {
  const want = names.map(listName).filter(Boolean);
  const has = () => promptChosen(el).find((c) => want.includes(listName(c)));
  const already = has();
  if (already) return already;
  const clear = () => {
    if (el.value) setValue(el, '');
    escape(el);
  };
  const before = promptChosen(el);
  for (const name of names) {
    el.focus();
    setValue(el, name);
    for (const type of ['keydown', 'keypress', 'keyup']) el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true, composed: true }));
    const says = (o: HTMLElement) => o.getAttribute('data-automation-label') ?? textOf(o);
    // What is picked already is drawn with the same marks as the list's choices.
    const listed = () => deepAll<HTMLElement>(PROMPT_OPTION).filter((o) => o.getClientRects().length > 0 && !o.closest(PROMPT_CHOSEN));
    const matching = () => listed().filter((o) => want.includes(listName(says(o)))).filter((o, _, all) => !all.some((x) => x !== o && o.contains(x)));
    let hits: HTMLElement[] = [];
    // Lists come in pieces, and the last search's may still show: wait for the name, or for a list that stopped changing.
    for (let i = 0, seen = '', still = 0; i < waits && !hits.length && still < 4; i++) {
      await sleep(150);
      if (promptChosen(el).length !== before.length) break;
      hits = matching();
      const now = listed().map(says).join('|');
      still = now && now === seen ? still + 1 : 0;
      seen = now;
    }
    // A search with one result picks it by itself. Something else than the resume says is taken out again.
    const added = promptChosen(el).filter((c) => !before.includes(c));
    if (added.length) {
      const right = has();
      clear();
      if (right) return right;
      await unpick(el, added);
      continue;
    }
    if (hits.length) {
      await sleep(200);
      hits = matching();
    }
    if (new Set(hits.map((o) => listName(says(o)))).size !== 1) {
      clear();
      continue;
    }
    const pick = hits[0]!;
    const label = says(pick);
    // A choice with a tick box of its own takes the click there.
    press(pick.querySelector<HTMLElement>('input[type="checkbox"], input[type="radio"]') ?? pick);
    for (let i = 0; i < 20 && !has(); i++) await sleep(100);
    clear();
    if (!has()) throw new Error('the list did not keep the choice');
    return label;
  }
  throw new Error('it isn’t in this form’s list as your resume writes it; pick it yourself');
}

/** Opens a button's drop-down and waits for its choices. Some open on the press, some on the click, some on a key. */
async function openMenu(el: HTMLElement): Promise<HTMLElement[]> {
  const ways = [() => press(el), () => el.click(), () => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, composed: true }))];
  if (el instanceof HTMLButtonElement && el.form && el.type === 'submit') throw new Error('pressing this button could send the form');
  el.focus();
  for (const open of ways) {
    open();
    for (let i = 0; i < 8; i++) {
      await sleep(75);
      const options = visibleOptions();
      if (options.length) return options;
    }
  }
  return [];
}

async function closeMenu(el: HTMLElement): Promise<void> {
  const shut = () => !visibleOptions().length;
  if (shut()) return;
  // On the list, not the page: Escape on the page could close a window the form is in.
  escape(visibleOptions()[0]?.closest<HTMLElement>('[role="listbox"]') ?? el);
  await sleep(100);
  if (shut()) return;
  press(el);
  await sleep(100);
  if (!shut()) press(document.body);
  await sleep(100);
}

/** The part of an open list that scrolls, when it holds more than it shows. */
function scrollerOf(option: HTMLElement | undefined): HTMLElement | null {
  for (let e = option?.parentElement, i = 0; e && e !== document.body && i < 6; e = e.parentElement, i++) {
    if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  }
  return null;
}

/** Goes down an open list from its top, a screen at a time, until `done` or its end. Some load more on the way. */
async function walk(scroller: HTMLElement, done: () => boolean): Promise<void> {
  scroller.scrollTop = 0;
  await sleep(60);
  for (let i = 0; i < 100 && !done(); i++) {
    const [top, tall] = [scroller.scrollTop, scroller.scrollHeight];
    scroller.scrollTop = top + scroller.clientHeight * 0.8;
    await sleep(60);
    if (scroller.scrollTop > top || scroller.scrollHeight > tall) continue;
    await sleep(240);
    if (scroller.scrollHeight <= tall) return;
  }
}

/** Every choice of an open list. Long ones often draw only the rows on screen, so the rest shows on scrolling. */
async function everyOption(options: HTMLElement[]): Promise<string[]> {
  const names = new Set(options.map(textOf));
  const scroller = scrollerOf(options[0]);
  if (!scroller) return [...names];
  const look = () => {
    for (const o of visibleOptions()) names.add(textOf(o));
    return false;
  };
  const drawn = names.size;
  scroller.scrollTop = scroller.scrollHeight;
  await sleep(200);
  look();
  if (names.size === drawn) {
    scroller.scrollTop = 0;
    return [...names];
  }
  names.clear();
  await walk(scroller, look);
  look();
  return [...names];
}

export async function menuOptions(el: HTMLElement): Promise<string[]> {
  const out = (await everyOption(await openMenu(el))).filter((o) => o && !PLACEHOLDER_OPTION.test(o));
  await closeMenu(el);
  return out;
}

async function pickFromMenu(el: HTMLElement, choose: (options: string[]) => string | undefined): Promise<void> {
  const options = await openMenu(el);
  const scroller = scrollerOf(options[0]);
  const pick = choose(await everyOption(options));
  if (pick === undefined) {
    await closeMenu(el);
    throw new Error('none of its choices is clearly your answer');
  }
  if (comboChoice(el) === pick) return closeMenu(el); // the page had it chosen already
  const row = () => visibleOptions().find((o) => textOf(o) === pick);
  if (!row() && scroller) await walk(scroller, () => Boolean(row()));
  const chosen = row();
  if (!chosen) {
    await closeMenu(el);
    throw new Error('the list did not show the choice again');
  }
  press(chosen);
  for (let i = 0; i < 20 && comboChoice(el) !== pick; i++) await sleep(50);
  await closeMenu(el);
  // Pages may shorten it ("United States (+1)" for "United States of America (+1)"), but never to nothing.
  if (!comboChoice(el)) throw new Error('the list did not keep the choice');
}

/** Opens a type-to-search drop-down to read its options, then closes it. Search-as-you-type ones have none yet. */
export async function comboOptions(input: HTMLInputElement): Promise<string[]> {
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

/** On a page whose "reading your resume" sign isn't known: waits until the form stops changing. */
async function settled(): Promise<void> {
  let last = 0;
  const seen = new MutationObserver(() => (last = Date.now()));
  seen.observe(document.documentElement, { childList: true, subtree: true });
  await sleep(300);
  // Nothing moved at all: the page doesn't read it.
  for (let i = 0; i < 40 && last && Date.now() - last < 700; i++) await sleep(150);
  seen.disconnect();
}

/** Waits while the page reads the attached resume, so its guesses don't land on top of the person's answers. */
async function resumeRead(): Promise<void> {
  await sleep(150);
  const reading = () => [...document.querySelectorAll(READING_RESUME)].some((e) => e.getClientRects().length > 0);
  for (let i = 0; i < 75 && reading(); i++) await sleep(200);
}

/** What goes into the box: a calendar day in the shape the box takes. */
const valueFor = (field: ScannedField, el: HTMLInputElement, value: string) => (field.type === 'date' && /^\d{4}-\d\d-\d\d$/.test(value) ? dateFor(el.type, el.getAttribute('placeholder'), value) : value);

/** A box that takes the first digits for a country code makes another number of theirs: give it the code (+1) too. */
async function keepNumber(el: HTMLInputElement, written: string): Promise<void> {
  const ten = written.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  if (ten.length !== 10 || (written.trim().startsWith('+') && !/^\+\s*1/.test(written.trim()))) return;
  const wrong = () => el.isConnected && /^\+/.test(el.value.trim()) && el.value.replace(/\D/g, '') !== `1${ten}`;
  await sleep(50); // a page may rewrite it a moment later
  if (!wrong()) return;
  setValue(el, `+1${ten}`);
  leave(el);
  await sleep(50);
  if (!wrong()) return;
  setValue(el, '');
  throw new Error('the box turned your number into another country’s; type it yourself');
}

/** Their city in a list. A box that asks only "City" may list bare names, with the state in a box of its own (Oracle). */
function cityChoice(label: string, value: string): (options: string[]) => string | undefined {
  const city = value.split(',')[0]!.trim().toLowerCase();
  return (options) => {
    const named = options.filter((o) => o.toLowerCase() === city);
    return cityOptionMatcher(value)(options) ?? (CITY_BOX.test(label) && named.length === 1 ? named[0] : undefined);
  };
}

export async function fill(field: ScannedField, answer: Answer, files: FillInput['files'], els = inputsOf(field)): Promise<void> {
  const el = els[0];
  if (!el) throw new Error('field is gone');
  // Workday's search-and-pick lists drop typed words that weren't picked from the list.
  if (el.closest(PROMPT)) {
    if (answer.kind !== 'option' && answer.kind !== 'text') throw new Error('pick it from the list yourself');
    if (promptChosen(el).length) return; // a choice is there: one more could push it out
    await pickFromPrompt(el, [answer.value]);
    return;
  }
  if (field.menu) {
    if (answer.kind !== 'option' && answer.kind !== 'text') throw new Error('drop-down needs an option');
    const want = answer.value;
    return pickFromMenu(el, answer.kind === 'option' ? (opts) => opts.find((o) => o === want) : answer.key === 'location' ? cityChoice(field.label, want) : answer.key === 'degree' ? degreeSearch(want).choose : textOptionMatcher(want));
  }
  if (field.combobox) {
    // Already chosen by the page ("United States" on Paylocity).
    const shown = comboChoice(el)?.toLowerCase();
    if (shown && (answer.kind === 'option' || answer.kind === 'text') && (shown === answer.value.toLowerCase() || (answer.key === 'country' && isUs(answer.value) && isUs(shown)))) return;
    // Address boxes suggest places while you type, but take what is typed.
    if (answer.kind === 'text' && answer.key === 'address') {
      el.focus();
      setValue(el, answer.value);
      await sleep(300);
      escape(el);
      leave(el);
      if (!el.isConnected || !sameText('text', el.value, answer.value)) throw new Error('pick your address from the list yourself');
      return;
    }
    if (answer.kind === 'option') {
      const want = answer.value;
      return pickFromCombo(el, want.replace(/\s*\+\d+$/, '').slice(0, 40), (opts) => opts.find((o) => o === want));
    }
    if (answer.kind === 'text' && answer.key === 'degree') {
      const degree = degreeSearch(answer.value);
      return pickFromCombo(el, degree.type, degree.choose);
    }
    if (answer.kind === 'text') {
      const loc = answer.key === 'location';
      const code = /\bstate\b/i.test(field.label) && stateCode(answer.value);
      // "TX" in one list is "Texas" in the next, and only the one it lists finds it.
      if (code) {
        const same = (opts: string[]) => opts.find((o) => o.split(/ [-–(] ?/).some((x) => stateCode(x) === code));
        return pickFromCombo(el, STATE_NAMES[code]!, same).catch(() => pickFromCombo(el, code, same));
      }
      return pickFromCombo(el, loc ? answer.value.split(',')[0]!.trim() : answer.value, loc ? cityChoice(field.label, answer.value) : textOptionMatcher(answer.value));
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
      setValue(el, valueFor(field, el, answer.value));
      leave(el);
      if (answer.key === 'phone') await keepNumber(el, answer.value);
      return;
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
      attachedByFill.add(file.name);
      attachedTo.set(field.label, file.name);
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

export const fieldsOf = (input: FillInput) => (input.oneForm || input.laterPage ? applicationFields(input.laterPage) : scanForm());

/** The questions on the page about the person now: not a past job's boxes, nor the date beside a signature. */
export const questionsOn = (input: FillInput) => fieldsOf(input).filter((f) => !inputsOf(f)[0]?.closest(`${SIGNED_ON}, [${WORK_BLOCK}]`));

/** A past job's or school's boxes, not questions about the person now. */
const PAST = `[${WORK_BLOCK}], [${ENTRY}]`;

/** A page can redraw its form (after reading the resume): find the same questions on the new one. */
function relink(fields: ScannedField[], input: FillInput): void {
  const key = (f: ScannedField, among: ScannedField[]) => `${f.type}|${f.label}|${among.filter((x) => x.label === f.label && x.type === f.type).indexOf(f)}`;
  const now = fieldsOf(input).filter((f) => !inputsOf(f)[0]?.closest(PAST));
  const fresh = new Map(now.map((f) => [key(f, now), f.id]));
  // A question that is gone keeps no id, so nothing else can be filled in its place.
  const ids = fields.map((f) => fresh.get(key(f, fields)) ?? 'gone');
  fields.forEach((f, i) => (f.id = ids[i]!));
}

/** How their own street and ZIP are kept when setup has none. */
const HOME = { address: 'Street address', zip: 'ZIP code' } as const;

/** Answers that are right for most jobs but not surely for this one. */
function worthACheck(answer: Answer): string | null {
  if (answer.kind === 'unknown' || answer.kind === 'skip') return null;
  if (answer.key === 'remembered') return 'from an earlier form';
  if (answer.key === 'salary') return 'is this pay right for this job?';
  if (answer.kind === 'text' && (answer.key === 'cover_letter' || answer.key === 'why_interested')) return 'written from your resume; read it once';
  return null;
}

const holds = (el: HTMLInputElement, value: string) => sameText(el.type, el.value, value);

/** The step, the question and which one of its name it is. */
export const nameOf = (f: ScannedField, all: ScannedField[]) => {
  const same = all.filter((x) => x.label === f.label && x.type === f.type);
  return [currentStep(), f.label, same.length > 1 ? `#${same.indexOf(f) + 1}` : ''].filter(Boolean).join(' | ');
};

/** Gives a question the answer they typed before the page closed. False: it doesn't take it any more. */
async function putBack(field: ScannedField, value: string, input: FillInput): Promise<boolean> {
  const option = field.options?.find((o) => o.trim().toLowerCase() === value.toLowerCase());
  const choice = field.type === 'radio' || (field.type === 'select' && !field.combobox);
  if (choice && !option) return false;
  try {
    // Already in the shape the box shows, so a date is written as it was.
    const el = inputsOf(field)[0];
    if (!field.combobox && !choice && el) {
      setValue(el, value);
      leave(el);
      return holds(el, value);
    }
    await fill(field, option ? { kind: 'option', value: option, key: 'place' } : { kind: 'text', value, key: el?.matches('.location-input') ? 'location' : 'place' }, input.files);
    return true;
  } catch {
    return false;
  }
}

/**
 * A choice can make the page draw more questions (a school's name once a degree is picked). Some pages put the next
 * answer in the wrong box when it is written before they have drawn (Hireology), so wait until the page is still.
 */
async function pageDrew(): Promise<void> {
  let last = 0;
  const seen = new MutationObserver((changes) => {
    if (changes.some((c) => [...c.addedNodes, ...c.removedNodes].some((n) => n instanceof Element && (n.matches(BOXES) || n.querySelector(BOXES))))) last = Date.now();
  });
  seen.observe(document.body, { childList: true, subtree: true });
  await sleep(50);
  for (let i = 0; i < 15 && last && Date.now() - last < 150; i++) await sleep(50);
  seen.disconnect();
}
const BOXES = 'input, select, textarea';
const isChoice = (f: ScannedField) => f.type === 'select' || f.type === 'radio' || f.type === 'checkbox';

/**
 * Reads the page again and returns the questions that were not on it before. Reading numbers every box anew, so
 * the known questions get their new numbers, each by its own boxes.
 */
function newQuestions(known: ScannedField[], input: FillInput): ScannedField[] {
  const boxes = new Map<Element, ScannedField>();
  for (const f of known) for (const el of inputsOf(f)) boxes.set(el, f);
  const now = fieldsOf(input);
  const found = new Set<ScannedField>();
  const fresh: ScannedField[] = [];
  for (const f of now) {
    const old = inputsOf(f).map((el) => boxes.get(el)).find(Boolean);
    if (!old) fresh.push(f);
    else if (!found.has(old)) {
      found.add(old);
      old.id = f.id;
    }
  }
  // A question that is gone keeps no number, so nothing else can be filled in its place.
  for (const f of known) if (!found.has(f)) f.id = 'gone';
  return fresh;
}

export async function fillForm(input: FillInput): Promise<FillReport> {
  clearMarks();
  const report: FillReport = { filled: [], kept: [], forYou: [], marked: [], notes: [], resumeAttached: false, fromEarlier: [], suggested: [], putBack: [], asked: [], canRemember: [], stillToKeep: (known) => known, addInSetup: [], saves: [], step: stepNow([]) };
  // Jobs from the resume first: adding one draws new boxes on the page.
  const history = await fillWorkHistory(input.ctx.config.master);
  report.filled.push(...history.filled);
  report.forYou.push(...history.forYou);
  const kept: ScannedField[] = [];
  /** Left for the person: listed, and outlined. */
  const forPerson = (field: ScannedField, reason: string) => {
    report.forYou.push({ label: field.label, reason });
    markField(field, 'you', reason);
  };
  signToday(report);
  const sections = planSections(input.ctx, input.learning?.past);
  const all = fieldsOf(input);
  const fields = all.filter((f) => {
    if (inputsOf(f)[0]?.closest(SIGNED_ON)) return false;
    if (inputsOf(f)[0]?.closest(PAST)) return false;
    const there = f.type === 'file' && inputsOf(f)[0] && !inputsOf(f)[0]!.files?.length ? fileThere(inputsOf(f)[0]!) : null;
    if (there) {
      report.kept.push(f.label);
      markField(f, 'check', `already on the page: ${there}`);
      return false;
    }
    // A reference's or an emergency contact's name, phone and employer are not the person's.
    if (inputsOf(f)[0] && aboutSomeoneElse(inputsOf(f)[0]!) && !answeredByPerson(f)) {
      if (f.required && !hasAnswer(f, input.files)) forPerson(f, 'about someone else: only you know');
      return false;
    }
    if (!answeredByPerson(f) && !(input.onlyEmpty && hasAnswer(f, input.files))) return true;
    report.kept.push(f.label);
    kept.push(f);
    if (answeredByPerson(f)) markField(f, 'filled', 'your answer');
    else markField(f, 'check', 'already on the page');
    return false;
  });
  for (const f of fields) if (f.menu) f.options = await menuOptions(inputsOf(f)[0]!).catch(() => []);
  else if (f.combobox) f.options = await comboOptions(inputsOf(f)[0]!);
  const shown = postedPlaces();
  const ctx: AnswerContext = {
    ...input.ctx,
    ...(shown.length ? { places: shown } : {}),
    page: `${input.ctx.page ?? ''} ${document.title} ${location.hostname} ${location.pathname}`,
    cityBox: fields.some((f) => CITY_BOX.test(f.label)),
  };
  // The same words twice on one form ("School name") are two questions: neither answer is kept or reused.
  const labels = [...fields, ...kept].map((f) => questionKey(f.label));
  const reusable = (f: ScannedField) => canRemember(f) && labels.indexOf(questionKey(f.label)) === labels.lastIndexOf(questionKey(f.label));
  /** Their street or ZIP, when setup has none: one thing, by whatever name the form calls it. */
  const homeBox = (f: ScannedField, a: Answer) => ((a.kind === 'unknown' || a.kind === 'skip') && (a.key === 'zip' || (a.key === 'address' && ctx.cityBox && !/\b(city|zip|full|complete)\b/i.test(f.label))) ? HOME[a.key] : undefined);
  const uncovered = (a: Answer) => a.kind === 'unknown' || (a.kind === 'skip' && !a.key);
  const toKeep: Array<Omit<ToKeep, 'els'>> = [];
  const keep = (field: ScannedField, a: Answer, corrected = false) => {
    const home = homeBox(field, a);
    if (home) return void toKeep.push({ field, as: home });
    if (!reusable(field)) return;
    if (uncovered(a)) toKeep.push({ field });
    else if ((a.kind === 'text' || a.kind === 'option') && learnsCorrection(a.key)) toKeep.push({ field, setupSays: a.value, corrected });
  };
  for (const f of kept) keep(f, answerField(f, ctx));
  const suggested: Array<Omit<Suggested, 'els'>> = [];
  const skills = (input.ctx.config.master.skills ?? []).flatMap((s) => s.items);
  const written: Array<{ field: ScannedField; el: HTMLInputElement; value: string }> = [];
  const names = new Map(all.map((f) => [f, nameOf(f, all)]));
  const theirs: ScannedField[] = [];
  const answerOne = async (field: ScannedField): Promise<void> => {
    const before = input.place?.[names.get(field)!];
    if (before !== undefined && (await putBack(field, before, input))) {
      theirs.push(field);
      report.putBack.push(field.label);
      const el = inputsOf(field)[0];
      if (el && !field.combobox && !field.options) written.push({ field, el, value: before });
      keep(field, answerField(field, ctx));
      return;
    }
    let answer = answerField(field, ctx);
    let from: string | undefined;
    const home = homeBox(field, answer);
    if (home) {
      keep(field, answer);
      answer = rememberedAnswer({ label: home, type: 'text', required: field.required }, input.remembered) ?? answer;
      if (answer.key === 'remembered' && answer.kind === 'text') answer = { ...answer, key: home === HOME.address ? 'address' : 'zip' };
    }
    if (reusable(field)) {
      // They changed what setup says here before: their answer, not setup's.
      const corrected = answer.kind === 'text' || answer.kind === 'option' ? correctedAnswer(field, answer.value, input.remembered) : null;
      keep(field, answer, corrected !== null);
      if (corrected) answer = corrected;
      else if (uncovered(answer)) {
        // Not covered by setup: what they answered to this question before, in these words or nearly.
        const before = rememberedAnswer(field, input.remembered);
        const near = before ? null : rewordedAnswer(field, input.remembered);
        from = near?.from;
        if (before) answer = before;
        else if (near) answer = { kind: field.type === 'select' || field.type === 'radio' ? 'option' : 'text', value: near.value, key: 'reworded' };
        else {
          const choices = input.learning?.suggestAnswers(field, input.remembered, skills) ?? [];
          if (choices.length) suggested.push({ field, choices });
        }
      }
    }
    // "Tell us about a time when…": a story they finished on the website, to tap. Never one Fill writes.
    if (uncovered(answer) && (field.type === 'textarea' || field.type === 'text') && suggested.at(-1)?.field !== field && input.storiesFor) {
      const choices = input.storiesFor(field.label);
      if (choices.length) suggested.push({ field, choices });
    }
    if (answer.kind === 'skip') return;
    if (answer.kind === 'unknown') {
      if (field.required) {
        const missing = addInSetup(answer);
        if (missing && !report.addInSetup.includes(missing)) report.addInSetup.push(missing);
        const offered = suggested.at(-1)?.field === field;
        forPerson(field, offered ? 'tap an answer under it, or answer it yourself' : missing ? 'not in your setup yet' : answer.reason.includes('answers.yaml') ? 'only you can answer this' : answer.reason);
      }
      return;
    }
    // Generated prose (cover letter, "why us") is checked for machine-sounding wording; never rewritten.
    const prose = answer.key === 'cover_letter' || answer.key === 'why_interested' ? (answer.kind === 'text' ? answer.value : input.ctx.coverLetter?.text) : undefined;
    if (prose) {
      const held = input.toneOf?.(prose);
      if (!held || held.length) {
        forPerson(field, held ? `the letter reads machine-written (${held.join(', ')}); write this one yourself` : 'write this one yourself');
        return;
      }
    }
    try {
      if (!inputsOf(field).length) relink(fields, input);
      await fill(field, answer, input.files);
      if (answer.kind === 'file' && input.oneForm) await settled();
      // Written by Fill from here on, even in a box they once typed in and emptied.
      for (const e of inputsOf(field)) {
        touched.delete(e);
        picked.delete(e);
      }
      const value = answer.kind === 'file' ? (input.files[answer.key]?.name ?? '') : answer.kind === 'check' ? (answer.value ? 'ticked' : 'left unticked') : String(answer.value);
      report.filled.push({ label: field.label, value });
      if (answer.key === 'remembered') report.fromEarlier.push(field.label);
      if (answer.kind === 'file' && answer.key === 'resume') report.resumeAttached = true;
      const why = from !== undefined ? `your answer to “${from}”` : worthACheck(answer);
      if (answer.kind !== 'check' || answer.value) markField(field, why ? 'check' : 'filled', why ?? 'from your setup');
      const el = inputsOf(field)[0];
      if (el && answer.kind === 'text' && !field.combobox) written.push({ field, el, value: valueFor(field, el, answer.value) });
      if (isChoice(field)) await pageDrew();
    } catch (err) {
      // Optional and not fillable: left blank. Required: the person's.
      if (field.required) forPerson(field, `couldn't fill it: ${(err as Error).message}`);
    }
  };
  for (const field of fields) await answerOne(field);
  const given = new Set(fields.filter((f) => f.type === 'file' && attachedTo.has(f.label)).map((f) => f.label));
  // Questions an answer brought onto the page ("School name" under a degree): theirs to get an answer too.
  for (let round = 0; round < 3; round++) {
    const more = newQuestions(all, input).filter((f) => {
      const el = inputsOf(f)[0];
      return el && !el.closest(SIGNED_ON) && !el.closest(PAST) && !aboutSomeoneElse(el) && !hasAnswer(f, input.files)
        // An upload tool puts a new, empty box in place of the one that got the file (Teamtailor): once is enough.
        && !(f.type === 'file' && given.has(f.label));
    });
    if (!more.length) break;
    all.push(...more);
    fields.push(...more);
    labels.push(...more.map((f) => questionKey(f.label)));
    for (const f of more) names.set(f, nameOf(f, all));
    for (const f of more) {
      if (f.menu) f.options = await menuOptions(inputsOf(f)[0]!).catch(() => []);
      else if (f.combobox) f.options = await comboOptions(inputsOf(f)[0]!);
    }
    for (const f of more) await answerOne(f);
  }
  // Look again: a page can clear or replace what was written (a board reading the resume does). Write it once
  // more, and if it still doesn't stay, say so instead of reporting it as filled.
  await sleep(300);
  const lost = written.filter((w) => w.el.isConnected && !touched.has(w.el) && !holds(w.el, w.value));
  for (const w of lost) {
    setValue(w.el, w.value);
    leave(w.el);
  }
  if (lost.length) await sleep(300);
  for (const w of lost) {
    if (touched.has(w.el) || holds(w.el, w.value)) continue;
    report.filled = report.filled.filter((f) => f.label !== w.field.label);
    report.fromEarlier = report.fromEarlier.filter((l) => l !== w.field.label);
    forPerson(w.field, 'the page changed what was filled in; check this one');
  }
  // Adding a job or school numbers the page's boxes anew: each question keeps its own boxes.
  const own = all.map((field) => ({ field, els: inputsOf(field) }));
  {
    const s = await fillSections(sections, input.ctx);
    report.filled.push(...s.filled);
    report.forYou.push(...s.forYou);
    report.notes.push(...s.notes);
    report.saves = s.saves;
  }
  const past = input.learning?.pastToKeep(ctx) ?? [];
  for (const { field, els } of own) field.id = els.find((e) => e.isConnected)?.dataset['aabId'] ?? field.id;
  // Theirs, as if typed now: Fill never replaces them.
  for (const f of theirs) for (const el of inputsOf(f)) (touched.add(el), f.combobox && picked.add(el));
  report.asked = all.filter((f) => !['file', 'checkbox'].includes(f.type) && !f.group).map((field) => ({ field, els: inputsOf(field), key: names.get(field)! }));
  report.canRemember = [...toKeep.map((k) => ({ ...k, els: inputsOf(k.field) })), ...past];
  const sameAs = (a: ScannedField, b: ScannedField) => a.type === b.type && questionKey(a.label) === questionKey(b.label);
  report.stillToKeep = (all0) => {
    const past = input.learning?.pastToKeep(ctx) ?? [];
    const known = all0.filter((k) => !k.past);
    const now = questionsOn(input).map((field) => ({ field, els: inputsOf(field) })).filter(({ els }) => els[0] && !els[0].closest(PAST));
    // None of the questions Fill saw: another page, which is Fill's only once they press it there.
    if (!now.some(({ field, els }) => all.some((f) => sameAs(f, field)) || known.some((k) => k.els.some((e) => els.includes(e))))) return [...known, ...past];
    const keys = now.map(({ field }) => questionKey(field.label));
    const found = new Set<ToKeep>();
    const more: ToKeep[] = [];
    for (const { field, els } of now) {
      const old = known.find((k) => k.els.some((e) => els.includes(e))) ?? known.find((k) => sameAs(k.field, field) && !k.els.some((e) => e.isConnected));
      if (old) {
        found.add(old);
        more.push({ ...old, els });
      } else if (!all.some((f) => sameAs(f, field)) && canRemember(field) && keys.indexOf(questionKey(field.label)) === keys.lastIndexOf(questionKey(field.label)) && !aboutSomeoneElse(els[0]!) && uncovered(answerField(field, ctx))) {
        more.push({ field, els });
      }
    }
    return [...known.filter((k) => !found.has(k)), ...more, ...past];
  };
  report.suggested = suggested.map((s) => ({ ...s, els: inputsOf(s.field) })).filter((s) => s.els.length > 0);
  report.marked = allMarks().map((m) => m.label);
  // Added jobs and schools are part of this page, not the next one.
  report.step = stepNow(fieldsOf(input));
  return report;
}

/** A sign-in or create-account step: ApplyPilot never types passwords or makes accounts. */
export function accountWall(): boolean {
  return deepAll<HTMLInputElement>('input[type="password"]').some((p) => p.getClientRects().length > 0);
}

/** A CAPTCHA the person must solve themselves. ApplyPilot never touches it. */
export function visibleCaptcha(): boolean {
  return [...document.querySelectorAll<HTMLElement>('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="challenges.cloudflare.com"], .g-recaptcha, .h-captcha, .cf-turnstile')].some(
    (el) => el.getClientRects().length > 0 && el.getBoundingClientRect().height > 20,
  );
}
