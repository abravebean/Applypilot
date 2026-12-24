import { looksLikeApplication, scanForm } from '@applypilot/core/apply/form-scan.ts';
import type { FillPayload, PayloadFile } from '../fill-context.ts';
import { boxesGone, currentStep, isNewStep, nextButton, sameApplication, stepNow, submitButton, type Step } from '../filler/steps.ts';
import { autoPart, whenSeen, type AutoMsg, type Opened } from './auto.ts';
import { keepPlace, leavePlace, type PlaceMsg } from './place.ts';
import type { Following } from '../following.ts';
import { accountWall, applicationFields, fillForm, visibleCaptcha, watchPerson, type FillReport } from '../filler/fill-form.ts';
import { clearSuggestions, showSuggestions } from './suggest.ts';
import { keepAnswers, keepSoon, rememberPart, stopKeeping, type RememberMsg } from './remember.ts';

/**
 * The form filler on a company's application page. It runs by itself on Greenhouse, Lever and Ashby (manifest.json);
 * on the other job sites in sites.ts if the person allowed that, and on any other site only when they press "Fill this form" in the toolbar popup, which adds it to that tab.
 * It adds one button. Nothing happens until the person presses it. Then it fills what their own answers cover, marks what
 * it left for them, and tells them to review and press the form's Submit themselves. It never submits.
 */
const BLOCKED = /(^|\.)(linkedin\.com|indeed\.com)$/i; // never automated, even if a match pattern slips

/** Boards whose forms the filler was built and tested on. */
const KNOWN = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com)$/i.test(location.hostname);

type Msg = { type: 'ap-fill'; url: string } | { type: 'ap-applied'; jobId: string } | RememberMsg | { type: 'ap-open-setup'; page?: 'answers' } | { type: 'ap-follow'; url: string; attached: boolean } | { type: 'ap-unfollow' } | PlaceMsg | AutoMsg | { type: 'ap-following'; url: string };
const send = <T>(msg: Msg): Promise<T> => chrome.runtime.sendMessage(msg) as Promise<T>;

const fileOf = (f: PayloadFile) => new File([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))], f.name, { type: 'application/pdf' });

const CSS = `
:host{all:initial}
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
.auto{display:block;margin-top:10px;cursor:pointer}
.ap.top{position:absolute;top:8px;bottom:auto}
`;

function ui(): { root: ShadowRoot; box: HTMLDivElement; host: HTMLElement } {
  const host = document.createElement('applypilot-filler');
  const root = host.attachShadow({ mode: 'open' });
  // In a company page's embedded form (an iframe as tall as the form), the bottom corner is far below the fold: sit at the form's top.
  root.innerHTML = `<style>${CSS}</style><div class="ap${window.top !== window ? ' top' : ''}"></div>`;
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

function showReport(box: HTMLElement, r: FillReport, payload: Extract<FillPayload, { ok: true }>): void {
  const parts: Node[] = [el('p', `Filled ${r.filled.length} answer${r.filled.length === 1 ? '' : 's'} for you.`)];
  if (r.fromEarlier.length) parts.push(el('p', `From your earlier forms: ${r.fromEarlier.join(', ')}.`));
  for (const w of r.reworded) parts.push(el('p', `Check “${w.label}”: ${w.value}. You answered this for “${w.from}”.`, 'warn'));
  if (r.suggested.length) parts.push(el('p', `${r.suggested.length === 1 ? 'One question has an answer' : `${r.suggested.length} questions have answers`} to pick from, right under the box.`));
  if (r.kept.length) parts.push(el('p', `Kept ${r.kept.length} answer${r.kept.length === 1 ? '' : 's'} already there: ${r.kept.join(', ')}.`));
  if (r.forYou.length) {
    parts.push(el('p', `${r.forYou.length} question${r.forYou.length === 1 ? '' : 's'} need${r.forYou.length === 1 ? 's' : ''} you (outlined in orange):`, 'warn'));
    parts.push(list(r.forYou.map((q) => `${q.label}: ${q.reason}`)));
  }
  if (r.addInSetup.length) {
    const add = el('button', 'Add to my setup', 'btn sec');
    add.onclick = () => void send({ type: 'ap-open-setup', page: 'answers' });
    parts.push(el('p', `Add once and Fill answers it next time: ${r.addInSetup.join(', ')}.`), add);
  }
  if (payload.remember !== false) parts.push(rememberPart(r.canRemember.length > 0));
  if (r.putBack.length) parts.push(el('p', `Put back what you typed here before: ${r.putBack.join(', ')}.`));
  parts.push(...r.notes.map((n) => el('p', n, 'warn')));
  if (r.filled.length) {
    const d = el('details');
    d.append(el('summary', 'What was filled'), list(r.filled.map((f) => `${f.label}: ${f.value}`)));
    parts.push(d);
  }
  const next = following ? nextButton() : null;
  parts.push(el('p', next ? `Check the answers, then press “${next}” yourself. ApplyPilot fills the next page.` : 'Check every answer, then press the form’s own Submit button yourself. ApplyPilot never submits.'));
  const row = el('div', '', 'row');
  if (next) row.append(stopButton(box));
  else if (payload.job) row.append(submittedButton(box, payload.job.id));
  row.append(closeButton(box));
  parts.push(row);
  panel(box, following && currentStep() ? `Ready for your review: ${currentStep()}` : 'Ready for your review', ...parts);
}

/** "I submitted it": records the job, so it is never filled twice. */
function submittedButton(box: HTMLElement, jobId: string): HTMLButtonElement {
  const done = el('button', 'I submitted it', 'btn');
  done.onclick = async () => {
    const res = await send<{ ok: boolean; error?: string }>({ type: 'ap-applied', jobId }).catch(() => ({ ok: false, error: 'ApplyPilot was reloaded. Reload this page and try again.' }));
    if (res.ok) stopFollowing();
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
    box.replaceChildren(fillButton(box));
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
  } else if (!fields.length && step && submitButton()) {
    const before = following;
    step = stepNow([]);
    void send<FillPayload>({ type: 'ap-fill', url: location.href }).then((payload) => {
      if (following !== before) return;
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

async function fillPage(box: HTMLElement, laterPage: boolean, byItself: boolean): Promise<void> {
  stopKeeping();
  clearSuggestions();
  leavePlace();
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
  if (payload.resume) files['resume'] = fileOf(payload.resume);
  if (payload.coverLetter) files['cover_letter'] = fileOf(payload.coverLetter.file);
  const report = await fillForm({
    files,
    remembered: payload.remembered,
    oneForm: !KNOWN,
    onlyEmpty: byItself,
    place: payload.place,
    laterPage: laterPage || following !== null,
    ctx: {
      config: payload.config,
      source: payload.source,
      resumePath: payload.resume?.name ?? '',
      ...(payload.job ? { jobTitle: payload.job.title, places: payload.job.places, page: payload.job.company } : {}),
      ...(payload.coverLetter ? { coverLetter: { text: payload.coverLetter.text, body: payload.coverLetter.body, path: payload.coverLetter.file.name, ...(payload.coverLetter.why ? { why: payload.coverLetter.why } : {}) } } : {}),
    },
  });
  const attached = report.resumeAttached || (following?.attached ?? false);
  const next = nextButton();
  if (next || following) keepFollowing({ url: location.href, attached });
  step = report.step;
  if (next || attached) {
    // The resume is in already, or a later page may ask for it.
  } else if (!payload.resume) report.notes.push('No resume to attach. On the job posting, press “Get tailored resume” in the ApplyPilot popup, then Fill again. Or attach yours yourself.');
  else if (!document.querySelector('.file-upload__filename') && ![...document.querySelectorAll<HTMLInputElement>('input[type="file"]')].some((i) => i.files?.length)) {
    report.notes.push('ApplyPilot did not attach your resume: it found no resume box here. Attach it yourself if the form asks for one.');
  }
  if (!KNOWN) report.notes.push('ApplyPilot doesn’t know this site’s forms well. Look for boxes it missed.');
  if (visibleCaptcha()) report.notes.push('This page has a CAPTCHA. Solve it yourself; ApplyPilot never touches it.');
  if (payload.remember !== false) keepAnswers(report.canRemember, send, payload.job?.company);
  if (payload.remember !== false) keepPlace(report.asked, send);
  showSuggestions(report.suggested, () => keepSoon());
  showReport(box, report, payload);
  if (opened?.site) box.querySelector('.panel')?.append(autoPart(opened, send));
}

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
        if (o.auto && !following) whenSeen(applicationFields(), () => !step && !following && void run(box, false, true));
      },
      () => undefined,
    );
  };
  // Lever and Ashby draw the form after load (and Ashby on a tab switch), so watch for it.
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(check, 600);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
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
