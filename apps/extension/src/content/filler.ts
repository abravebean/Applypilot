import { storyChoices } from '@applypilot/core/tailoring/story.ts';
import { looksLikeApplication, scanForm } from '@applypilot/core/apply/form-scan.ts';
import { answerField } from '@applypilot/core/apply/questions.ts';
import type { FillPayload } from '../fill-context.ts';
import { jobName } from '../filler/posting.ts';
import { onlyRealPresses } from '../filler/own-press.ts';
import { asFile, chooseResume, resumePart, takeOff, type Chosen, type ResumeMsg } from '../filler/resume-part.ts';
import { sentNow, stopSent, watchSent, type SentMsg } from '../filler/sent-page.ts';
import { boxesGone, currentStep, isNewStep, nextButton, sameApplication, stepNow, submitButton, type Step } from '../filler/steps.ts';
import { suggestAnswers } from '@applypilot/core/apply/similar.ts';
import { describeFinding, toneFindings } from '@applypilot/core/tailoring/tone.ts';
import { pastOnForms, tagCertifications } from '../filler/past-forms.ts';
import { hasSections, pastToKeep } from '../filler/sections.ts';
import { autoPart, whenSeen, type AutoMsg, type Opened } from './auto.ts';
import { keepPlace, leavePlace, type PlaceMsg } from './place.ts';
import type { Following } from '../following.ts';
import { accountWall, applicationFields, fillForm, visibleCaptcha, watchPerson, type FillInput, type FillReport } from '../filler/fill-form.ts';
import { allMarks, clearMarks, jumpTo, placeTags, TAG_CSS, type Mark, type State } from '../filler/marks.ts';
import type { Typo } from '@applypilot/core/apply/spelling.ts';
import { fixSpelling, leftBlank, okay, startReview, stopReview, typosIn } from '../filler/review.ts';
import { keepAnswers, keepSoon, rememberPart, stopKeeping, type RememberMsg } from './remember.ts';
import { clearSuggestions, showSuggestions } from './suggest.ts';

/**
 * The form filler on a company's application page. It runs by itself on Greenhouse, Lever and Ashby (manifest.json);
 * on the other job sites in sites.ts if the person allowed that, and on any other site only when they press "Fill this form" in the toolbar popup, which adds it to that tab.
 * It adds one button. Nothing happens until the person presses it. Then it fills what their own answers cover, marks what
 * it left for them, and tells them to review and press the form's Submit themselves. It never submits.
 */
const BLOCKED = /(^|\.)(linkedin\.com|indeed\.com)$/i; // never automated, even if a match pattern slips

/** Boards whose forms the filler was built and tested on. */
const KNOWN = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com)$/i.test(location.hostname);

/** Sites whose real forms Fill was checked against: no warning there that it knows them little. */
const SEEN = /(^|\.)paylocity\.com$/i.test(location.hostname);

type Msg = { type: 'ap-fill'; url: string } | { type: 'ap-applied'; jobId: string } | { type: 'ap-next' } | RememberMsg | { type: 'ap-open-setup'; page?: 'answers' } | { type: 'ap-follow'; url: string; attached: boolean } | { type: 'ap-unfollow' } | PlaceMsg | AutoMsg | ResumeMsg | SentMsg | { type: 'ap-spell'; texts: string[] } | { type: 'ap-following'; url: string };
const send = <T>(msg: Msg): Promise<T> => chrome.runtime.sendMessage(msg) as Promise<T>;

// The host is a layer of its own above everything on the page (a sticky footer or chat bubble must not cover the
// Fill button); inside it the tags (1) sit under the panel (2).
const CSS = `
:host{all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647}
.ap{position:fixed;right:16px;bottom:16px;z-index:2147483647;font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2937}
.btn{border:0;border-radius:999px;padding:10px 16px;font:600 14px system-ui,sans-serif;cursor:pointer;color:#fff;background:#2563eb;box-shadow:0 1px 3px rgba(0,0,0,.2)}
.btn.sec{background:#fff;color:#1d4ed8;border:1px solid #d1d5db;box-shadow:none}
.panel{width:340px;max-height:70vh;overflow:auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:14px;box-shadow:0 4px 16px rgba(0,0,0,.15)}
.panel h2{font-size:15px;margin:0 0 6px}
.panel p{margin:6px 0}
.panel ul{margin:4px 0 8px;padding-left:18px}
.warn{color:#92400e}
.row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
button.link{border:0;background:none;padding:0;font:inherit;color:#1d4ed8;text-decoration:underline;cursor:pointer}
details summary{cursor:pointer;color:#1d4ed8}
.check-list{list-style:none;margin:6px 0 8px!important;padding:0!important}
.check-list li{display:flex;gap:8px;align-items:flex-start;padding:7px 0;border-top:1px solid #e5e7eb}
.icon{flex:none;width:20px;height:20px;border-radius:50%;font:700 13px/20px system-ui,sans-serif;text-align:center}
.jump{flex:1;min-width:0;border:0;background:none;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}
.jump b{display:block;font-weight:600;color:#1d4ed8;text-decoration:underline}
.jump span{color:#4b5563}
.jump .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.jump{position:relative}
.ok{flex:none;border:1px solid #d1d5db;border-radius:999px;background:#fff;color:#1f2937;padding:3px 9px;font:600 12px system-ui,sans-serif;cursor:pointer}
button:focus-visible,summary:focus-visible{outline:2px solid #2563eb;outline-offset:2px}
${TAG_CSS}
.ap{z-index:2}
.auto{display:block;margin-top:10px;cursor:pointer}
.hint{color:#4b5563;font-size:12px}
.ap.top{top:8px;bottom:auto}
`;

/** Where the tags on the form's boxes are drawn. */
let tagLayer: HTMLElement;

function ui(): { root: ShadowRoot; box: HTMLDivElement; host: HTMLElement } {
  const host = document.createElement('applypilot-filler');
  const root = host.attachShadow({ mode: 'open' });
  // In a company page's embedded form (an iframe as tall as the form), the bottom corner is far below the fold: sit at the form's top.
  root.innerHTML = `<style>${CSS}</style><div class="tags"></div><div class="ap${window.top !== window ? ' top' : ''}"></div>`;
  onlyRealPresses(root);
  tagLayer = root.querySelector('.tags')!;
  document.documentElement.appendChild(host);
  return { root, box: root.querySelector('.ap')!, host };
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};

function list(items: string[]): HTMLUListElement {
  const ul = el('ul');
  for (const t of items) ul.append(el('li', t));
  return ul;
}

function panel(box: HTMLElement, title: string, ...parts: Node[]): HTMLDivElement {
  const p = el('div', '', 'panel');
  p.append(el('h2', title), ...parts);
  box.replaceChildren(p);
  return p;
}

function closeButton(box: HTMLElement): HTMLButtonElement {
  const b = el('button', 'Close', 'btn sec');
  b.onclick = () => box.replaceChildren(fillButton(box));
  return b;
}

const ICON: Record<State, string> = { filled: '✓', check: '?', you: '!' };
const short = (t: string) => (t.length > 70 ? `${t.slice(0, 70).trimEnd()}…` : t);
const count = (state: State) => allMarks().filter((m) => m.state === state).length;

/** One question to look at. Pressing it goes there. */
function checkRow(box: HTMLElement, m: Mark): HTMLLIElement {
  const li = el('li');
  const icon = el('span', ICON[m.state], `icon ${m.state}`);
  icon.setAttribute('aria-hidden', 'true');
  const jump = el('button', '', 'jump');
  jump.dataset['key'] = `jump ${m.label}`;
  // What was filled, where it helps to judge it: not a whole letter.
  const typos = m.state === 'check' ? typosIn(m) : [];
  const says = typos.length ? `spelling: ${typos.map((t) => `“${t.word}” → “${t.fix}”`).join(', ')}` : `${m.state === 'check' && m.value ? `“${short(m.value)}”, ` : ''}${m.why}`;
  jump.append(el('b', short(m.label)), el('span', ': ', 'sr'), el('span', says));
  jump.onclick = () => {
    jumpTo(m);
    // On a small window the panel would sit on the question.
    const [p, q] = [box.getBoundingClientRect(), m.box.getBoundingClientRect()];
    if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) closeReport(box);
  };
  li.append(icon, jump);
  if (typos.length) {
    const fix = el('button', 'Fix', 'ok');
    fix.dataset['key'] = `fix ${m.label}`;
    fix.setAttribute('aria-label', `Fix spelling: ${m.label}`);
    fix.onclick = () => fixSpelling(m);
    li.append(fix);
  }
  if (m.state === 'check') {
    const ok = el('button', 'OK', 'ok');
    ok.dataset['key'] = `ok ${m.label}`;
    ok.setAttribute('aria-label', `OK, this is right: ${m.label}`);
    ok.onclick = () => okay(m);
    li.append(ok);
  }
  return li;
}

/** Draws what is left to check, now and whenever an answer changes. */
let redraw: () => void = () => undefined;
/** The report of the page filled last, to open again after Close. */
let openReport: (() => void) | null = null;

/** The key that jumps, as this computer's keyboard names it. */
const JUMP_KEY = /mac/i.test(navigator.platform) ? 'Option+N' : 'Alt+N';

/**
 * The next question to look at from where the cursor is: those that need the person first, then those worth a check,
 * in the list's own order, around again at the end.
 */
function nextToCheck(): Mark | null {
  const you = allMarks().filter((m) => m.state === 'you');
  const left = you.length ? you : allMarks().filter((m) => m.state === 'check');
  if (!left.length) return null;
  let at: Element | null = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  if (!at || at === document.body) return left[0]!;
  const here = left.findIndex((m) => m.els.includes(at as HTMLInputElement) || m.box.contains(at));
  if (here >= 0) return left[(here + 1) % left.length]!;
  return left.find((m) => at.compareDocumentPosition(m.box) & Node.DOCUMENT_POSITION_FOLLOWING) ?? left[0]!;
}

/** One key to the next question, wherever the cursor is on the page. Other keys are never touched. */
function jumpKey(): void {
  document.addEventListener(
    'keydown',
    (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== 'KeyN' || e.repeat) return;
      const next = nextToCheck();
      if (!next) return;
      e.preventDefault();
      e.stopPropagation();
      jumpTo(next);
    },
    true,
  );
}

function checkPart(box: HTMLElement): HTMLElement {
  const part = el('div');
  const say = el('p');
  say.setAttribute('role', 'status');
  const rows = el('ul', '', 'check-list');
  const key = el('p', `${JUMP_KEY} jumps to the next one.`, 'hint');
  const blank = el('details');
  part.append(say, rows, key, blank);
  let drawn = '';
  redraw = () => {
    if (!allMarks().length && drawn) return; // the form is gone (sent, or on its next page)
    const left = [...allMarks().filter((m) => m.state === 'you'), ...allMarks().filter((m) => m.state === 'check')];
    const now = JSON.stringify([left.map((m) => [m.label, m.state, m.why, m.value, typosIn(m)]), leftBlank(), count('filled')]);
    if (now === drawn) return;
    drawn = now;
    const [you, check, filled] = [count('you'), count('check'), count('filled')];
    const says = [you ? `${you} question${you === 1 ? ' needs' : 's need'} you` : '', check ? `${check} to check` : '', `${filled} filled`].filter(Boolean).join(' · ');
    if (say.textContent !== says) say.textContent = says;
    const focused = (rows.getRootNode() as ShadowRoot).activeElement as HTMLElement | null;
    const at = focused && rows.contains(focused) ? focused.dataset['key'] : undefined;
    rows.hidden = !left.length;
    key.hidden = !left.length;
    rows.replaceChildren(...left.map((m) => checkRow(box, m)));
    if (at !== undefined) ([...rows.querySelectorAll<HTMLElement>('button')].find((b) => b.dataset['key'] === at) ?? rows.querySelector('button'))?.focus();
    const open = blank.open;
    const n = leftBlank().length;
    blank.hidden = !n;
    blank.replaceChildren(el('summary', `${n} optional left blank`), list(leftBlank().map(short)));
    blank.open = open;
  };
  redraw();
  return part;
}

/** Close leaves the way back: what is left to check. */
function closeReport(box: HTMLElement): void {
  const reopen = openReport;
  const pill = el('button', '', 'btn');
  const row = el('div', '', 'row');
  redraw = () => {
    if (!allMarks().length) return pill.remove();
    const left = count('you') + count('check');
    pill.textContent = left ? `Check list: ${left} left` : 'Check list: all done';
  };
  pill.onclick = () => reopen?.();
  const fill = fillButton(box);
  fill.classList.add('sec');
  row.append(fill, pill);
  redraw();
  box.replaceChildren(row);
}

function showReport(box: HTMLElement, r: FillReport, payload: Extract<FillPayload, { ok: true }>, resume: Chosen | null): void {
  openReport = () => showReport(box, r, payload, resume);
  const parts: Node[] = [checkPart(box)];
  if (resume && r.resumeAttached) parts.push(resumePart(resume, payload.own ?? null, send, () => void swapResume(box, resume)));
  // Not on the form at all, so nothing to jump to: a past job the page opened no boxes for.
  const unmarked = r.forYou.filter((q) => !r.marked.includes(q.label));
  if (unmarked.length) parts.push(el('p', 'Also yours to add:', 'warn'), list(unmarked.map((q) => `${q.label}: ${q.reason}`)));
  if (r.addInSetup.length) {
    const add = el('button', 'Add to my setup', 'btn sec');
    add.onclick = () => void send({ type: 'ap-open-setup', page: 'answers' });
    parts.push(el('p', `Add once and Fill answers it next time: ${r.addInSetup.join(', ')}.`), add);
  }
  if (payload.saveSent !== false) {
    const see = el('button', 'your Fill page', 'link');
    see.onclick = () => void send({ type: 'ap-open-setup', page: 'answers' });
    const p = el('p', 'When you press Submit, a copy of your answers is saved on ');
    p.append(see, '.');
    parts.push(p);
  }
  if (payload.remember !== false) parts.push(rememberPart(r.canRemember.length > 0));
  if (r.putBack.length) parts.push(el('p', `Put back what you typed here before: ${r.putBack.join(', ')}.`));
  parts.push(...r.notes.map((n) => el('p', n, 'warn')));
  if (r.filled.length || r.kept.length) {
    const d = el('details');
    d.append(el('summary', 'What was filled'));
    if (r.kept.length) d.append(el('p', `Kept ${r.kept.length} answer${r.kept.length === 1 ? '' : 's'} already there: ${r.kept.join(', ')}.`));
    d.append(list(r.filled.map((f) => `${short(f.label) || 'A choice'}: ${short(f.value)}`)));
    parts.push(d);
  }
  const next = following ? nextButton() : null;
  parts.push(el('p', next ? `Check the answers, then press “${next}” yourself. ApplyPilot fills the next page.` : 'Check every answer, then press the form’s own Submit button yourself. ApplyPilot never submits.'));
  const row = el('div', '', 'row');
  if (next) row.append(stopButton(box));
  else if (payload.job) row.append(submittedButton(box, payload.job.id));
  const close = el('button', 'Close', 'btn sec');
  close.onclick = () => closeReport(box);
  row.append(close);
  parts.push(row);
  panel(box, following && currentStep() ? `Ready for your review: ${currentStep()}` : 'Ready for your review', ...parts);
  if (opened?.site) box.querySelector('.panel')?.append(autoPart(opened, send));
}

/** "I submitted it": records the job, so it is never filled twice. */
function submittedButton(box: HTMLElement, jobId: string): HTMLButtonElement {
  // Going through saved jobs from the website: the same press opens the next one's form here.
  const more = (opened?.next ?? 0) > 0;
  const done = el('button', more ? 'I submitted it, next job' : 'I submitted it', 'btn');
  done.onclick = async () => {
    done.disabled = true;
    const res = await send<{ ok: boolean; error?: string }>({ type: 'ap-applied', jobId }).catch(() => ({ ok: false, error: 'ApplyPilot was reloaded. Reload this page and try again.' }));
    if (res.ok) {
      sentNow();
      stopFollowing();
      stopReview();
      clearMarks();
      placeTags(tagLayer);
    }
    if (res.ok && more) {
      panel(box, 'Recorded as applied', el('p', 'Opening the next job on your list…'));
      const next = await send<{ ok: boolean }>({ type: 'ap-next' }).catch(() => ({ ok: false }));
      if (next.ok) return;
      opened!.next = 0;
      panel(box, 'Recorded as applied', el('p', 'That was the last job on your list that ApplyPilot can fill. The others are on your ApplyPilot tab.'), closeButton(box));
      return;
    }
    panel(box, res.ok ? 'Recorded as applied' : 'Not recorded', el('p', res.ok ? 'ApplyPilot won’t fill this form again.' : (res.error ?? 'Try again.')), closeButton(box));
  };
  return done;
}

/** The application whose next pages are filled too, and what the page filled last looked like. */
let following: Following | null = null;
let step: Step | null = null;
let running = false;

function keepFollowing(f: Following): void {
  following = f;
  void send({ type: 'ap-follow', url: f.url, attached: f.attached }).catch(() => undefined);
}
function stopFollowing(): void {
  if (following) void send({ type: 'ap-unfollow' }).catch(() => undefined);
  following = null;
  step = null;
}
function stopButton(box: HTMLElement): HTMLButtonElement {
  const b = el('button', 'Stop after this page', 'btn sec');
  b.onclick = () => {
    stopFollowing();
    closeReport(box);
  };
  return b;
}

/** The page changed while an application is followed: fill it if it is the next step, never the same one again. */
function onPageChange(box: HTMLElement): void {
  if (!following || running || (step && !boxesGone(step))) return;
  if (!sameApplication(following.url, location.href)) return stopFollowing();
  if (accountWall()) {
    if (!step?.boxes.some((b) => b.isConnected)) signInPanel(box);
    return;
  }
  const fields = applicationFields(true);
  // A list of jobs has boxes and a "Next" too, but no required question and no step of a form.
  const ofForm = fields.length > 0 && (fields.some((f) => f.required) || looksLikeApplication(fields) || currentStep() !== '');
  if (ofForm && (nextButton() || submitButton())) {
    if (step && !isNewStep(step, fields)) {
      step = stepNow(fields); // the same page, drawn again
      return;
    }
    void run(box, true);
  } else if (!fields.length && step && nextButton() && (isNewStep(step, []) || location.href !== following.url) && hasSections()) {
    // Jobs and schools behind "Add" buttons, with no box open yet (Oracle).
    void run(box, true);
  } else if (!fields.length && step && submitButton()) {
    const before = following;
    step = stepNow([]);
    void send<FillPayload>({ type: 'ap-fill', url: location.href }).then((payload) => {
      if (following !== before) return;
      if (payload.ok && !payload.appliedAt && payload.saveSent !== false) watchSent(null, { title: payload.job?.title ?? '', company: payload.job?.company ?? '' }, send);
      const row = el('div', '', 'row');
      if (payload.ok && payload.job) row.append(submittedButton(box, payload.job.id));
      row.append(closeButton(box));
      panel(box, 'Last page', el('p', 'Read everything over, then press Submit yourself. ApplyPilot never submits.'), row);
    }, () => undefined);
  }
}

/** A sign-in page on the way to a form (Workday): Fill can be pressed here already, and starts after it. */
const signInToApply = () => /\bappl(y|ication)/i.test(location.pathname + location.search) && accountWall();

function signInPanel(box: HTMLElement): void {
  step = stepNow([]);
  panel(box, 'Sign-in page', el('p', 'ApplyPilot never signs in or creates accounts for you. Do this step yourself; the next page is then filled for you.'), closeButton(box));
}

/** The page has a box for the resume, so one is worth making. */
const asksResume = (payload: Extract<FillPayload, { ok: true }>, later: boolean) =>
  (KNOWN && !later ? scanForm() : applicationFields(later)).some((f) => {
    if (f.type !== 'file') return false;
    const a = answerField(f, { config: payload.config, source: payload.source, resumePath: 'resume.pdf' });
    return a.kind === 'file' && a.key === 'resume';
  });

/** Once they press an entry's own Save and its boxes close, the next job or school is added. Fill never presses it. */
let stopSaves: () => void = () => undefined;
function onSaved(buttons: HTMLElement[], go: () => void): void {
  stopSaves();
  if (!buttons.length) return;
  const pressed = (e: MouseEvent) => {
    const at = e.composedPath();
    const save = e.isTrusted ? buttons.find((b) => at.includes(b)) : undefined;
    if (!save) return;
    let looks = 0;
    const timer = setInterval(() => {
      const closed = !save.isConnected || !save.getClientRects().length;
      if (!closed && ++looks < 40) return; // the form may refuse it: they fix it and press again
      clearInterval(timer);
      if (!closed) return;
      stopSaves();
      go();
    }, 150);
  };
  document.addEventListener('click', pressed, true);
  stopSaves = () => {
    document.removeEventListener('click', pressed, true);
    stopSaves = () => undefined;
  };
}

/** The other resume, on their press: the first one comes off, and Fill runs again with the new one. */
async function swapResume(box: HTMLElement, now: Chosen): Promise<void> {
  if (running) return;
  running = true;
  try {
    panel(box, 'Changing your resume…');
    await takeOff(now.file.name, () => [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')].some((i) => /resume|\bcv\b/i.test(`${i.id} ${i.name}`) && !i.files?.length));
    await fillPage(box, following !== null, false, now.file.name);
  } finally {
    running = false;
  }
}

/** `byItself`: they didn't press Fill on this page, so nothing already in it is changed. */
async function run(box: HTMLElement, laterPage = false, byItself = laterPage): Promise<void> {
  if (running) return;
  running = true;
  try {
    await fillPage(box, laterPage, byItself);
  } finally {
    running = false;
  }
}

async function fillPage(box: HTMLElement, laterPage: boolean, byItself: boolean, instead = ''): Promise<void> {
  stopKeeping();
  clearSuggestions();
  stopReview();
  clearMarks();
  redraw = () => undefined;
  leavePlace();
  stopSent();
  panel(box, 'Filling…');
  let payload: FillPayload;
  try {
    payload = await send<FillPayload>({ type: 'ap-fill', url: location.href });
  } catch {
    panel(box, 'ApplyPilot isn’t ready', el('p', 'Reload this page and try again.'), closeButton(box));
    return;
  }
  if (!payload.ok) {
    stopFollowing();
    const go = el('button', 'Set up ApplyPilot', 'btn');
    go.onclick = () => void send({ type: 'ap-open-setup' });
    panel(box, 'Set up first', el('p', 'ApplyPilot fills forms only from answers you gave it. Set it up from your resume first.'), go);
    return;
  }
  if (payload.appliedAt) {
    stopFollowing();
    const when = new Date(payload.appliedAt).toLocaleDateString();
    panel(box, 'Already applied', el('p', `You recorded this job as applied on ${when}. ApplyPilot doesn’t fill a job twice.`), closeButton(box));
    return;
  }
  if (accountWall()) {
    keepFollowing({ url: location.href, attached: following?.attached ?? false });
    signInPanel(box);
    return;
  }
  const files: Partial<Record<string, File>> = {};
  const asks = asksResume(payload, laterPage || following !== null);
  if (asks && !payload.resume) panel(box, 'Making your resume for this job…');
  const resume = asks ? await chooseResume(payload, send) : null;
  if (resume) files['resume'] = asFile(resume.file);
  if (payload.coverLetter) files['cover_letter'] = asFile(payload.coverLetter.file);
  const input: FillInput = {
    files,
    remembered: payload.remembered,
    learning: { suggestAnswers, past: pastOnForms(payload.remembered, payload.config.master), pastToKeep },
    toneOf: (text) => toneFindings(text).filter((x) => x.severity === 'hold').map(describeFinding),
    storiesFor: (label) => storyChoices(label, payload.stories ?? []),
    oneForm: !KNOWN,
    onlyEmpty: byItself,
    place: payload.place,
    laterPage: laterPage || following !== null,
    ctx: {
      config: payload.config,
      source: payload.source,
      resumePath: resume?.file.name ?? '',
      ...(payload.job ? { jobTitle: payload.job.title, places: payload.job.places, page: payload.job.company } : {}),
      ...(payload.coverLetter ? { coverLetter: { text: payload.coverLetter.text, body: payload.coverLetter.body, path: payload.coverLetter.file.name, ...(payload.coverLetter.why ? { why: payload.coverLetter.why } : {}) } } : {}),
    },
  };
  const report = await fillForm(input);
  const certified = await tagCertifications(payload.config.master).catch(() => []);
  if (certified.length) report.filled = [...report.filled.filter((f) => !/^\W*(licen[sc]es?\W+(and )?)?certificat/i.test(f.label)), { label: 'Certifications', value: certified.join('; ') }];
  const attached = report.resumeAttached || (following?.attached ?? false);
  const next = nextButton();
  if (next || following) keepFollowing({ url: location.href, attached });
  step = report.step;
  if (next || attached) {
    // The resume is in already, or a later page may ask for it.
  } else if (instead) report.notes.push('The form didn’t take the other resume. Remove the one on it, then press Fill again.');
  else if (asks && !resume) report.notes.push('No resume to attach: this job’s description couldn’t be read here. Attach yours yourself, or add it on your Fill page for next time.');
  else if (!document.querySelector('.file-upload__filename') && ![...document.querySelectorAll<HTMLInputElement>('input[type="file"]')].some((i) => i.files?.length)) {
    report.notes.push('ApplyPilot did not attach your resume: it found no resume box here. Attach it yourself if the form asks for one.');
  }
  if (instead && resume && report.resumeAttached && instead !== resume.file.name && stillShown(instead)) report.notes.push(`Both resumes may be on the form. Remove ${instead} if you see it.`);
  if (!KNOWN && !SEEN) report.notes.push('ApplyPilot doesn’t know this site’s forms well. Look for boxes it missed.');
  if (visibleCaptcha()) report.notes.push('This page has a CAPTCHA. Solve it yourself; ApplyPilot never touches it.');
  if (payload.remember !== false) keepAnswers(report.canRemember, send, payload.job?.company, report.stillToKeep);
  startReview(input, tagLayer, () => redraw(), (texts) => send<Typo[][]>({ type: 'ap-spell', texts }));
  if (payload.remember !== false) keepPlace(report.asked, send);
  showSuggestions(report.suggested, () => keepSoon());
  if (payload.saveSent !== false) {
    const name = payload.job ?? jobName();
    watchSent(input, { title: laterPage ? '' : name.title, company: name.company, ...(resume && report.resumeAttached ? { resume: { name: resume.file.name, made: resume.which === 'made' } } : {}) }, send);
  }
  onSaved(report.saves, () => void run(box, following !== null, true));
  showReport(box, report, payload, resume);
}
const stillShown = (name: string) => document.body.innerText.includes(name);

/** What is known of the form on this page, once it was found. */
let opened: Opened | null = null;

function fillButton(box: HTMLElement): HTMLButtonElement {
  const b = el('button', opened?.place && !step ? 'Put back my answers' : 'Fill with ApplyPilot', 'btn');
  b.title = 'Fill this form from your ApplyPilot setup. You review and submit.';
  b.onclick = () => void run(box);
  return b;
}

/** What the popup's "Fill this form" calls once this script is on the page. */
export type FillNow = () => 'filling' | 'no-form' | 'blocked';
const page = globalThis as typeof globalThis & { applypilotFill?: FillNow };

function start(): void {
  if (BLOCKED.test(location.hostname)) {
    page.applypilotFill = () => 'blocked';
    return;
  }
  watchPerson();
  jumpKey();
  let shown: HTMLElement | null = null;
  let timer = 0;
  const check = () => {
    if (shown) return;
    try {
      if (following ? !applicationFields(true).length && !submitButton() && !accountWall() : KNOWN ? !looksLikeApplication(scanForm()) : !applicationFields().length && !signInToApply()) return;
    } catch {
      return;
    }
    observer.disconnect();
    const { box, host } = ui();
    shown = box;
    box.append(fillButton(box));
    // Greenhouse's new pages (React) can redraw the whole document after load, which drops our box.
    // Put the same box back (with whatever it was showing) whenever the page removes it.
    new MutationObserver(() => {
      if (!host.isConnected) document.documentElement.appendChild(host);
    }).observe(document, { childList: true, subtree: true });
    let wait = 0;
    new MutationObserver(() => {
      if (!following) return;
      clearTimeout(wait);
      wait = window.setTimeout(() => onPageChange(box), 700);
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'] });
    if (following) onPageChange(box);
    void send<Opened | null>({ type: 'ap-opened', url: location.href }).then(
      (o) => {
        if (!o) return;
        opened = o;
        if (o.place && !running && !step && !following) box.replaceChildren(fillButton(box));
        // Another page of a form they are filling goes its own way (onPageChange).
        if ((o.auto || o.arrived) && !following) whenSeen(applicationFields(), () => !step && !following && void run(box, false, true));
      },
      () => undefined,
    );
  };
  // Lever and Ashby draw the form after load (and Ashby on a tab switch), so watch for it.
  const checkSoon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(check, 600);
  };
  const observer = new MutationObserver(checkSoon);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  // A tab that only shows a form already on the page adds nothing to it (Recruitee): look again after a click.
  const onClick = () => (shown ? document.removeEventListener('click', onClick, true) : checkSoon());
  document.addEventListener('click', onClick, true);
  check();
  // A new document of an application they pressed Fill on (many sites load each page anew).
  void send<Following | null>({ type: 'ap-following', url: location.href }).then(
    (f) => {
      if (!f || following) return;
      following = f;
      if (shown) onPageChange(shown);
      else check();
    },
    () => undefined,
  );
  // The popup's "Fill this form" reaches a form inside a frame this way: first which frame has one, then that one only.
  const me = crypto.randomUUID();
  chrome.runtime.onMessage?.addListener((msg: { type?: string; frame?: string }, _sender, reply) => {
    if (msg.type === 'ap-has-form') {
      check();
      if (shown) reply(me);
    } else if (msg.type === 'ap-fill-now' && msg.frame === me && shown) {
      reply('filling');
      void run(shown);
    }
    return false;
  });
  page.applypilotFill = () => {
    check();
    if (!shown) return 'no-form';
    void run(shown);
    return 'filling';
  };
}

start();
