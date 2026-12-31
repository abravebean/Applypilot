/**
 * Quick start: what job, where, what pay, then the jobs. One tap answers a question and moves on. Answers live only in
 * this page's memory while the dialog is open; nothing is saved or sent. The result is ordinary filters in the URL.
 */
import { isAnyJob } from '../plain-search.ts';
import { esc, FIELD_LABELS, YEAR_HOURS, type Filters } from '../shared.ts';
import type { Field } from '@applypilot/crawler/src/types.ts';

export interface GuideHost {
  /** The page's current filters: only the ones no question asks about (sort) are kept. */
  start: Filters;
  /** Fields in the order to offer them (most jobs first). */
  fields: Field[];
  /** Job titles on the visitor's resume, offered first. */
  mine: string[];
  /** The place on their resume, filled in ready. */
  near: string;
  /** A typed city or state as filters; null when there is no such place. */
  place: (text: string) => Promise<Partial<Filters> | null>;
  notFound: (text: string) => string;
  count: (f: Filters) => number;
  done: (f: Filters) => void;
}

/** Jobs people look for most, across kinds of work. Any other can be typed. */
const JOBS = ['Warehouse', 'Customer service', 'Driver', 'Retail', 'Nurse', 'Caregiver', 'Medical assistant', 'Office assistant', 'Cook', 'Cleaner', 'Security guard', 'Teacher', 'Sales', 'Accountant', 'Data analyst', 'Software engineer'];
/** Yearly steps with the same pay by the hour. */
const PAY: Array<[yearly: number, label: string, hint: string]> = [
  [0, 'Any pay', 'Shows every job'],
  [15 * YEAR_HOURS, '$15+ an hour', 'About $31k a year'],
  [20 * YEAR_HOURS, '$20+ an hour', 'About $42k a year'],
  [25 * YEAR_HOURS, '$25+ an hour', 'About $52k a year'],
  [60_000, '$60k+ a year', 'About $29 an hour'],
  [80_000, '$80k+ a year', 'About $38 an hour'],
  [100_000, '$100k+ a year', 'About $48 an hour'],
  [150_000, '$150k+ a year', 'About $72 an hour'],
];
type Key = 'job' | 'place' | 'pay';
const STEPS: Key[] = ['job', 'place', 'pay'];
const QUESTION: Record<Key, string> = { job: 'What job do you want?', place: 'Where?', pay: 'Lowest pay you’d take?' };
const fmt = (n: number) => n.toLocaleString('en-US');
const NOWHERE = { places: [], within: 0, states: [], orRemote: false, workplaces: [] } satisfies Partial<Filters>;

export function openGuide(dialog: HTMLDialogElement, host: GuideHost): void {
  let f: Filters = { ...host.start, ...NOWHERE, q: '', exact: false, fields: [], roles: [], levels: [], noExperience: false, quickApply: false, noDegree: false, willTrain: false, shifts: [], hiringNow: false, offers: [], shortForm: false, liveIn: '', degree: '', visa: '', terms: [], kinds: [], posted: '', payMin: 0, company: '', region: 'us' };
  let typedPlace = host.near;
  let remoteToo = true;
  let at = 0;
  /** The typed job they were last told finds nothing. */
  let noneFor = '';
  /** Counting is stopped when the question changes. */
  let drawn = 0;

  const tap = (kind: string, value: string, label: string, on: boolean, hint = '') =>
    `<button type="button" class="g-tap" data-${kind}="${esc(value)}" aria-pressed="${on}"><span>${esc(label)}</span>${hint ? `<small>${esc(hint)}</small>` : ''}</button>`;

  const body: Record<Key, () => string> = {
    job: () => {
      const mine = host.mine.slice(0, 3);
      const listed = [...mine, ...JOBS.filter((j) => !mine.some((m) => m.toLowerCase() === j.toLowerCase()))];
      const typed = f.q && !listed.includes(f.q) ? f.q : '';
      return `<div class="city-add"><label class="sr" for="g-job">Job</label><input id="g-job" type="text" list="title-list" placeholder="Type a job, or tap one" autocomplete="off" enterkeyhint="next" value="${esc(typed)}"></div>
<p class="error small" id="g-job-msg" role="alert"></p>
<div class="g-taps">${listed.map((j) => tap('job', j, j, f.q === j)).join('')}</div>
<details class="g-unsure"${f.fields.length ? ' open' : ''}><summary>Not sure? Pick a kind of work</summary><div class="g-taps">${host.fields.filter((x) => x !== 'other').map((x) => tap('field', x, FIELD_LABELS[x], f.fields.includes(x))).join('')}</div></details>`;
    },
    place: () => `<div class="city-add"><label class="sr" for="g-place">City, state or ZIP code</label><input id="g-place" type="text" list="state-pick-list" placeholder="City, state or ZIP code" autocomplete="off" enterkeyhint="next" value="${esc(typedPlace)}"></div>
<p class="error small" id="g-place-msg" role="alert"></p>
<label class="g-check"><input type="checkbox" id="g-remote"${remoteToo ? ' checked' : ''}> Remote jobs are fine too</label>
<div class="g-taps">${tap('where', 'remote', 'Only remote', f.workplaces.includes('remote'))}${tap('where', 'any', 'Anywhere in the US', false)}</div>`,
    pay: () => `<div class="g-taps two">${PAY.map(([n, label, hint]) => tap('pay', String(n), label, n > 0 && f.payMin === n, hint)).join('')}</div>
<p class="muted small">Jobs that don’t state their pay show only under “Any pay”.</p>`,
  };

  const finish = () => {
    dialog.close();
    host.done(f);
  };
  const next = () => {
    if (at === STEPS.length - 1) return finish();
    at++;
    draw();
  };

  /** What is typed or left as it is, when Next is pressed. False keeps the question open. */
  const read: Record<Key, () => Promise<boolean>> = {
    job: async () => {
      const text = dialog.querySelector<HTMLInputElement>('#g-job')!.value.trim();
      if (text) f = { ...f, q: isAnyJob(text) ? '' : text, fields: [] };
      // Nothing by that name: said here, once, before two more questions lead to an empty list. Next again goes on.
      const msg = dialog.querySelector<HTMLElement>('#g-job-msg')!;
      if (text && f.q && noneFor !== text && !host.count({ ...f, payMin: 0 })) {
        noneFor = text;
        msg.textContent = `No “${text}” jobs right now. Try another word, or tap a job below.`;
        dialog.querySelector<HTMLInputElement>('#g-job')!.select();
        return false;
      }
      return true;
    },
    place: async () => {
      const input = dialog.querySelector<HTMLInputElement>('#g-place')!;
      const text = input.value.trim();
      remoteToo = dialog.querySelector<HTMLInputElement>('#g-remote')!.checked;
      if (!text) {
        // Nothing typed: "Only remote", tapped before, stands; else anywhere.
        f = { ...f, ...NOWHERE, workplaces: f.workplaces };
        return true;
      }
      const place = await host.place(text);
      if (!place) {
        dialog.querySelector('#g-place-msg')!.textContent = host.notFound(text);
        input.focus();
        return false;
      }
      typedPlace = text;
      f = { ...f, ...NOWHERE, ...place, orRemote: remoteToo };
      return true;
    },
    pay: async () => true,
  };

  const draw = () => {
    const step = STEPS[at]!;
    const run = ++drawn;
    dialog.innerHTML = `<form method="dialog" class="guide">
<div class="g-top"><span class="g-step">${at + 1} of ${STEPS.length}</span><button type="button" class="g-close" data-close aria-label="Close">×</button></div>
<div class="g-bar" aria-hidden="true"><span style="width:${Math.round(((at + 1) / STEPS.length) * 100)}%"></span></div>
<h2 id="guide-h" tabindex="-1">${QUESTION[step]}</h2>
<div class="g-body">${body[step]()}</div>
<p class="g-count" aria-live="polite"></p>
<div class="g-nav"><button type="button" class="btn ghost" data-back${at === 0 ? ' disabled' : ''}>Back</button><span></span><button type="submit" class="btn solid" data-next>${at === STEPS.length - 1 ? 'Show jobs' : 'Next'}</button></div>
</form>`;
    let sent = false;
    const go = async () => {
      if ((await read[step]()) && run === drawn) next();
    };
    dialog.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      sent = true;
      void go();
    });
    // Safari lets the open list of suggestions swallow Enter: if the form hasn't been sent by the next tick, send it.
    dialog.querySelector('.g-body input[type=text]')?.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key !== 'Enter' || (e as KeyboardEvent).isComposing) return;
      sent = false;
      const form = dialog.querySelector('form')!;
      setTimeout(() => {
        if (!sent && form.isConnected && dialog.open) form.requestSubmit();
      }, 0);
    });
    dialog.querySelector('[data-back]')!.addEventListener('click', () => {
      at--;
      draw();
    });
    dialog.querySelector('[data-close]')!.addEventListener('click', () => dialog.close());
    dialog.querySelector('.g-body')!.addEventListener('click', (e) => {
      const d = (e.target as HTMLElement).closest<HTMLElement>('.g-tap')?.dataset;
      if (!d) return;
      if (d.job) f = { ...f, q: d.job, fields: [] };
      else if (d.field) f = { ...f, q: '', fields: [d.field as Field] };
      else if (d.where) {
        typedPlace = '';
        f = { ...f, ...NOWHERE, workplaces: d.where === 'remote' ? ['remote'] : [] };
      } else if (d.pay) f = { ...f, payMin: Number(d.pay) };
      next();
    });
    if (at > 0) void counts(run, step);
    // On a phone the keyboard would cover the answers to tap: the question gets the focus there.
    const typing = matchMedia('(pointer: fine)').matches && dialog.querySelector<HTMLElement>('.g-body input[type=text]');
    (typing || dialog.querySelector<HTMLElement>('#guide-h'))!.focus();
  };

  /** How many jobs the answers so far leave, and each pay step: one that leaves none can't be tapped. In turns, so a phone stays quick. */
  const counts = async (run: number, step: Key) => {
    const pause = () => new Promise<void>((r) => setTimeout(r));
    await pause();
    if (run !== drawn) return;
    const n = host.count({ ...f, payMin: 0 });
    dialog.querySelector('.g-count')!.innerHTML = `<strong>${fmt(n)}</strong> ${n === 1 ? 'job' : 'jobs'} so far`;
    if (step !== 'pay') return;
    for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-pay]')) {
      await pause();
      if (run !== drawn) return;
      const payMin = Number(b.dataset.pay);
      const left = payMin ? host.count({ ...f, payMin }) : n;
      b.querySelector('small')!.textContent += ` · ${fmt(left)} ${left === 1 ? 'job' : 'jobs'}`;
      b.disabled = !left && payMin > 0;
    }
  };

  // Opened first: a closed dialog can't take the focus, and opening it puts the focus on its first button, Close.
  if (!dialog.open) dialog.showModal();
  draw();
}
