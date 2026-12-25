/**
 * What the phone's Fill bookmark runs on a company's application form (see link.ts). The same reader and rules as
 * the extension's filler: answers only from the person's own setup, a question it can't answer is left empty and
 * listed, a sign-in page stops it, a CAPTCHA is theirs, LinkedIn and Indeed are never touched, and it never presses
 * Submit. It contacts no one: everything it needs is in the bookmark. It attaches no files; the person adds their resume.
 */
import { looksLikeApplication } from '@applypilot/core/apply/form-scan.ts';
import { accountWall, applicationFields, fillForm, visibleCaptcha, watchPerson, type FillInput } from '../../../extension/src/filler/fill-form.ts';
import { allMarks, clearMarks, jumpTo, placeTags, TAG_CSS, type Mark } from '../../../extension/src/filler/marks.ts';
import { startReview, stopReview } from '../../../extension/src/filler/review.ts';
import type { PhoneData } from './link.ts';

declare const __AP_PHONE__: PhoneData;

const BLOCKED = /(^|\.)(linkedin\.com|indeed\.com)$/i;
/** Job systems whose form may sit in a frame on the employer's own site: the bookmark can't reach into it, a tab of its own it can. */
const FORM_FRAME = /^https:\/\/([a-z0-9-]+\.)*(greenhouse\.io|lever\.co|ashbyhq\.com|bamboohr\.com|applytojob\.com|breezy\.hr|recruitee\.com|teamtailor\.com|icims\.com|smartrecruiters\.com|workable\.com|jobvite\.com|paylocity\.com|hireology\.com)\//i;

const CSS = `
:host{all:initial}
.sheet{position:fixed;left:8px;right:8px;bottom:8px;z-index:2;max-height:55vh;overflow:auto;box-sizing:border-box;background:#fff;color:#1f2937;border:1px solid #d1d5db;border-radius:14px;padding:14px;box-shadow:0 6px 24px rgba(0,0,0,.25);font:16px/1.4 system-ui,-apple-system,sans-serif}
h2{font-size:17px;margin:0 0 6px}
p{margin:6px 0}
ul{list-style:none;margin:8px 0;padding:0}
li{border-top:1px solid #e5e7eb}
button,a.btn{font:600 16px system-ui,-apple-system,sans-serif;border-radius:999px;padding:10px 16px;min-height:44px;border:1px solid #d1d5db;background:#fff;color:#1d4ed8;cursor:pointer;text-decoration:none;display:inline-block;box-sizing:border-box}
button.main,a.btn{background:#2563eb;color:#fff;border-color:#2563eb}
button.jump{display:block;width:100%;text-align:left;border:0;border-radius:0;padding:10px 0;color:#1f2937;font-weight:400;overflow-wrap:anywhere}
button.jump b{color:#b91c1c}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.pill{position:fixed;right:10px;bottom:10px;z-index:2}
.warn{color:#92400e}
button:focus-visible,a:focus-visible{outline:3px solid #2563eb;outline-offset:2px}
${TAG_CSS}
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
};
const short = (t: string) => (t.length > 80 ? `${t.slice(0, 80).trimEnd()}…` : t);

type Kept = { box: HTMLElement; tags: HTMLElement; busy: boolean };
const page = globalThis as typeof globalThis & { __applypilotPhone?: Kept };

function ui(): Kept {
  if (page.__applypilotPhone?.box.isConnected) return page.__applypilotPhone;
  const host = document.createElement('applypilot-phone');
  const root = host.attachShadow({ mode: 'open' });
  const tags = el('div');
  const box = el('div');
  root.append(tags, box);
  // A style sheet made in script: a page that forbids inline styles would drop a <style> tag.
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
  } catch {
    root.prepend(el('style', CSS));
  }
  document.documentElement.append(host);
  // Remembers what the person types from now on, so pressing the bookmark again never replaces it.
  if (!page.__applypilotPhone) watchPerson();
  return (page.__applypilotPhone = { box, tags, busy: false });
}

function sheet(k: Kept, title: string, ...parts: Node[]): void {
  const s = el('div', '', 'sheet');
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-label', 'ApplyPilot');
  s.append(el('h2', title), ...parts);
  k.box.replaceChildren(s);
}
function closeRow(k: Kept, ...more: HTMLElement[]): HTMLElement {
  const row = el('div', '', 'row');
  const close = el('button', 'Close');
  close.onclick = () => k.box.replaceChildren();
  row.append(...more, close);
  return row;
}

const left = () => allMarks().filter((m) => m.state === 'you');

function report(k: Kept, notes: string[], filled: number): void {
  const say = el('p');
  say.setAttribute('role', 'status');
  const rows = el('ul');
  let drawn = '';
  const draw = () => {
    const mine = left();
    const now = JSON.stringify(mine.map((m) => [m.label, m.why]));
    if (now === drawn) return;
    drawn = now;
    say.textContent = `${filled} filled · ${mine.length ? `${mine.length} need${mine.length === 1 ? 's' : ''} you` : 'none left for you'}`;
    rows.replaceChildren(...mine.map((m) => row(k, m, notes, filled)));
  };
  redraw = draw;
  draw();
  sheet(k, 'Filled. Check it over', say, rows, ...notes.map((n) => el('p', n, 'warn')), el('p', 'Add your resume file yourself. Then check every answer and press the form’s own Submit. ApplyPilot never submits.'), closeRow(k, hide(k, notes, filled)));
}
let redraw: () => void = () => undefined;

function row(k: Kept, m: Mark, notes: string[], filled: number): HTMLLIElement {
  const li = el('li');
  const b = el('button', '', 'jump');
  b.append(el('b', '! '), short(m.label));
  b.onclick = () => {
    minimise(k, notes, filled); // the sheet would sit on the question
    jumpTo(m);
  };
  li.append(b);
  return li;
}
/** A small button in the corner while the person answers; it opens the list again. */
function minimise(k: Kept, notes: string[], filled: number): void {
  const pill = el('button', '', 'main pill');
  redraw = () => {
    const n = left().length;
    pill.textContent = n ? `${n} left for you` : 'All answered';
  };
  redraw();
  pill.onclick = () => report(k, notes, filled);
  k.box.replaceChildren(pill);
}
function hide(k: Kept, notes: string[], filled: number): HTMLButtonElement {
  const b = el('button', 'Show the form', 'main');
  b.onclick = () => minimise(k, notes, filled);
  return b;
}

/** A form of a known job system inside a frame of this page. */
function framedForm(): string | null {
  for (const f of document.querySelectorAll('iframe')) if (FORM_FRAME.test(f.src) && f.getClientRects().length) return f.src;
  return null;
}

async function run(): Promise<void> {
  if (BLOCKED.test(location.hostname)) return void alert('ApplyPilot doesn’t fill forms on LinkedIn or Indeed. Open the job on the company’s own site.');
  const k = ui();
  if (k.busy) return;
  k.busy = true;
  try {
    stopReview();
    clearMarks();
    placeTags(k.tags);
    if (accountWall()) return sheet(k, 'Sign-in page', el('p', 'ApplyPilot never signs in or creates accounts. Do this step yourself, then tap Fill again on the form.'), closeRow(k));
    const fields = applicationFields(true);
    if (!fields.length || !(looksLikeApplication(fields) || fields.some((f) => f.required))) {
      const frame = framedForm();
      if (frame) {
        const open = el('a', 'Open the form', 'btn');
        open.href = frame;
        return sheet(k, 'The form is in a frame', el('p', 'Open it on its own page, then tap Fill again there.'), closeRow(k, open));
      }
      return sheet(k, 'No application form here', el('p', 'Press Apply on the job first. When you see the boxes for your name and email, tap Fill again.'), closeRow(k));
    }
    sheet(k, 'Filling…');
    const data = __AP_PHONE__;
    const input: FillInput = {
      files: {},
      remembered: data.remembered,
      oneForm: true,
      laterPage: true,
      // What is already in a box stays: the bookmark can't know what the person typed before it was pressed.
      onlyEmpty: true,
      ctx: { config: data.config as FillInput['ctx']['config'], source: 'manual', resumePath: '' },
    };
    const r = await fillForm(input);
    const notes = [...r.notes];
    if (visibleCaptcha()) notes.push('This page has a CAPTCHA. Solve it yourself; ApplyPilot never touches it.');
    startReview(input, k.tags, () => redraw());
    // Our own practice form (/phone/try/): they set it up right.
    if (document.querySelector('[data-applypilot-practice]') && r.filled.length) return sheet(k, 'It works!', el('p', 'Do the same on a real job form. Then check it and submit it yourself.'), closeRow(k));
    report(k, notes, r.filled.length);
  } catch {
    sheet(k, 'Couldn’t fill this form', el('p', 'Fill it by hand. Your answers are on ApplyPilot’s My answers page to copy.'), closeRow(k));
  } finally {
    k.busy = false;
  }
}

void run();
