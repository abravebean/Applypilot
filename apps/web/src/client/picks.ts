/** The two short ways through the list: "My 5 best jobs today", and one job at a time, yes or no. Loaded when first opened. */
import { INSURANCE_LABEL, sellsInsurance } from '../insurance-sales.ts';
import { fiveOn, pickFive, withFive, FIVE } from '../five.ts';
import { esc, FIELD_LABELS, FLAG, formatPay, jobType, locationLabel, postedLabel, type Job } from '../shared.ts';
import { logoBadge } from '../render.ts';
import { fillLogos } from './logos.ts';
import { getFive, saveFive } from './local.ts';
import { onSwipe } from './swipe.ts';

export type PickMode = 'five' | 'swipe';
/** The jobs to go through: best first, a job posted in many places once, with its copies in `more`. */
export interface PickPool { rows: Job[]; more: Map<string, Job[]>; key: string; label: string }
export interface PickHost {
  dialog: HTMLDialogElement;
  base: string;
  /** The day of the list, and of the person's own calendar. */
  listDay: string;
  today: string;
  score?: (j: Job) => number | undefined;
  why: (j: Job) => string;
  /** Nothing to go by yet, no resume and no search: ask first. */
  ask: boolean;
  guide: () => void;
  /** Null when the list could not be loaded. */
  pool: () => Promise<PickPool | null>;
  find: (id: string) => Job | undefined;
  opened: (j: Job) => boolean;
  state: (j: Job) => 'saved' | 'moved' | 'hidden' | null;
  /** False when nothing could be stored, or the person kept their notes. */
  save: (j: Job, on: boolean) => boolean;
  hide: (ids: string[], on: boolean) => void;
}

/** "No" puts away the same job in other places too, up to this many: the browser remembers only so many. */
const COPIES = 20;

function cardHtml(j: Job, host: PickHost, more = 0): string {
  const score = host.score?.(j);
  const pay = formatPay(j.pay, j.flags);
  const facts = [locationLabel(j), j.workplace === 'remote' && !/remote/i.test(j.location) ? 'Remote' : j.workplace === 'hybrid' && !/hybrid/i.test(j.location) ? 'Hybrid' : '', jobType(j)].filter(Boolean);
  const fl = j.flags ?? 0;
  const notes = [fl & FLAG.checkFirst ? 'Worth checking first' : '', fl & FLAG.commission ? 'Commission only' : '', fl & FLAG.ifWon ? 'Starts if a contract is won' : '', fl & FLAG.unnamed ? 'Employer not named' : '', sellsInsurance(j) ? INSURANCE_LABEL : ''].filter(Boolean);
  const why = host.why(j);
  // The logo is only named: which images a page asks for would tell the host how a resume matched (logos.ts).
  return `<div class="p-top">${logoBadge(j, host.base, false)}<div><h3><a href="${host.base}job/?id=${esc(j.id)}">${esc(j.title)}</a></h3><p>${esc(j.company)}</p></div>${score === undefined ? '' : `<span class="match ${score >= 70 ? 'hi' : score >= 50 ? 'mid' : 'lo'}">${score}%<span class="sr"> match</span></span>`}</div>
<p class="p-facts">${esc(facts.join(' · '))}</p>
<p class="p-facts"><b>${pay ? esc(pay) : 'Pay not listed'}</b> · ${esc(FIELD_LABELS[j.field])} · ${postedLabel(j.posted, host.listDay)}</p>
${why ? `<p class="fit">${esc(why)}</p>` : ''}${notes.length ? `<p class="p-note">${esc(notes.join(' · '))}</p>` : ''}${more ? `<p class="p-facts">Also in ${more.toLocaleString('en-US')} more ${more === 1 ? 'posting' : 'postings'}</p>` : ''}`;
}

const top = (label: string) => `<div class="g-top"><span class="g-step">${esc(label)}</span><button type="button" class="linkish" data-close>Close</button></div>`;

/** What the dialog listens to, dropped when it is opened again. */
let listening = new AbortController();

export async function openPicks(mode: PickMode, host: PickHost): Promise<void> {
  const { dialog, base } = host;
  listening.abort();
  listening = new AbortController();
  const { signal } = listening;
  const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => dialog.addEventListener(type, fn as EventListener, { signal });
  const show = (html: string) => {
    dialog.innerHTML = `<div class="guide picks">${html}</div>`;
    if (!dialog.open) dialog.showModal();
    fillLogos(dialog, base);
    dialog.querySelector<HTMLElement>('#picks-h')!.focus();
  };
  on('click', (e) => (e.target as Element).closest('[data-close]') && dialog.close());

  if (host.ask) {
    show(`${top(mode === 'five' ? 'My 5 best jobs today' : 'Swipe jobs')}
<h2 id="picks-h" tabindex="-1">What kind of job do you want?</h2><p>Tell us first, so the jobs fit you.</p>
<div class="g-nav"><a class="btn ghost" href="${base}resume/">Add my resume</a><span></span><button type="button" class="btn solid" data-guide>Answer a few questions</button></div>`);
    on('click', (e) => (e.target as Element).closest('[data-guide]') && host.guide());
    return;
  }

  show(`${top('')}<h2 id="picks-h" tabindex="-1">Looking through the jobs…</h2>`);
  const pool = await host.pool();
  if (signal.aborted || !dialog.open) return; // closed, or opened again, meanwhile
  if (!pool) return show(`${top('')}<h2 id="picks-h" tabindex="-1">Couldn’t load the jobs</h2><p>Refresh the page to try again.</p>`);
  history.replaceState(null, '', `${location.pathname}${location.search}#${mode}`); // Back from a job comes back here
  if (mode === 'five') five(pool);
  else swipe(pool);

  function five({ rows, key, label }: PickPool) {
    const kept = fiveOn(getFive(), host.today);
    const had = kept.lists.find((l) => l.key === key)?.ids;
    let list = (had ?? []).map(host.find).filter((j): j is Job => j !== undefined);
    // Nothing picked yet today, or one of them has left the site since.
    if (!had?.length || list.length < had.length) {
      const free = rows.filter((j) => !host.state(j) && !host.opened(j));
      list = [...list, ...pickFive(free, { today: host.today, shown: kept.shown, score: host.score, n: FIVE - list.length, not: list })];
      saveFive(withFive(kept, key, list.map((j) => j.id)));
    }
    const item = (j: Job) => {
      const state = host.state(j);
      if (state === 'hidden') return `<li class="pick gone" data-id="${esc(j.id)}"><span>Not for you: ${esc(j.title)}</span> <button type="button" class="linkish" data-back>Undo</button></li>`;
      const name = esc(`${j.title} at ${j.company}`);
      return `<li class="pick" data-id="${esc(j.id)}">${cardHtml(j, host)}<div class="p-acts">${state === 'moved' ? `<a class="linkish" href="${base}saved/">On My jobs</a>` : `<button type="button" class="btn ghost sm" data-no aria-label="Not for me: ${name}">✕ Not for me</button><button type="button" class="btn ghost sm" data-yes aria-pressed="${state === 'saved'}" aria-label="Save ${name}">${state === 'saved' ? '★ Saved' : '☆ Save'}</button>`}<a class="btn solid sm" href="${base}job/?id=${esc(j.id)}" aria-label="See job: ${name}">See job</a></div></li>`;
    };
    const n = list.length;
    show(`${top(label)}
<h2 id="picks-h" tabindex="-1">${n === 0 ? 'No new good matches today' : n === FIVE ? 'Your 5 best jobs today' : `Your ${n === 1 ? 'best job' : `${n} best jobs`} today`}</h2>
<p>${n === FIVE ? 'Come back tomorrow for 5 more.' : n ? 'Only good matches are shown. Look again tomorrow.' : 'Look again tomorrow, or go through the whole list.'}</p>
<ol class="p-list">${list.map(item).join('')}</ol>
<div class="g-nav"><span></span><button type="button" class="btn ghost" data-more>Swipe through more jobs</button></div>`);
    on('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-yes], [data-no], [data-back], [data-more]');
      if (!b) return;
      if (b.dataset['more'] !== undefined) return void openPicks('swipe', host);
      const li = b.closest<HTMLElement>('[data-id]')!;
      const j = list.find((x) => x.id === li.dataset['id'])!;
      const undo = b.dataset['back'] !== undefined;
      if (b.dataset['yes'] !== undefined) {
        if (!host.save(j, host.state(j) !== 'saved')) return;
      } else host.hide([j.id], !undo);
      li.outerHTML = item(j);
      // The keyboard stays where it was.
      dialog.querySelector<HTMLElement>(`[data-id="${CSS.escape(j.id)}"] ${b.dataset['yes'] !== undefined ? '[data-yes]' : undo ? '[data-no]' : '[data-back]'}`)?.focus();
    });
  }

  function swipe({ rows, more, label }: PickPool) {
    const deck = rows.filter((j) => !host.state(j));
    const done: Array<{ yes: boolean; ids: string[] }> = [];
    let at = 0;
    show(`${top(label)}
<h2 id="picks-h" class="sr" tabindex="-1">Yes or no?</h2>
<div class="p-deck" id="p-deck"></div>
<div class="p-choose"><button type="button" class="btn ghost" data-no>✕ No</button><button type="button" class="btn ghost" data-undo>↩ Undo</button><button type="button" class="btn solid" data-yes>★ Yes, save</button></div>
<p class="p-end"><span id="p-tally"></span><span class="p-keys">Keys: ← no, → yes</span></p>
<p class="sr" role="status" id="p-said"></p>`);
    const $ = <T extends HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
    const undoBtn = $<HTMLButtonElement>('[data-undo]');
    const draw = (said = '') => {
      const j = deck[at];
      $('#p-deck').innerHTML = j
        ? `<div class="p-card" data-id="${esc(j.id)}">${cardHtml(j, host, more.get(j.id)?.length)}<a class="p-see" href="${base}job/?id=${esc(j.id)}">See the full job</a></div>`
        : `<div class="p-over"><p><strong>${deck.length ? 'That’s every job in this list.' : 'No jobs left in this list.'}</strong></p><p>Try another search for more.</p></div>`;
      fillLogos($('#p-deck'), base);
      const saved = done.filter((d) => d.yes).length;
      $('#p-tally').innerHTML = done.length ? `${saved ? `<a href="${base}saved/">★ ${saved} saved</a>` : '0 saved'} · ${done.length - saved} no` : 'Yes saves it to My jobs.';
      for (const b of dialog.querySelectorAll<HTMLButtonElement>('.p-choose [data-no], .p-choose [data-yes]')) b.disabled = !j;
      undoBtn.disabled = !done.length;
      if (said) $('#p-said').textContent = `${said} ${j ? `Next: ${j.title} at ${j.company}, ${locationLabel(j)}.` : 'No more jobs.'}`;
      // A button just turned off lets go of the keyboard.
      if (!dialog.contains(document.activeElement) || (document.activeElement as HTMLButtonElement).disabled) (j ? $('[data-yes]') : $('#picks-h')).focus();
    };
    const choose = (yes: boolean) => {
      const j = deck[at];
      if (!j) return;
      const ids = yes ? [j.id] : [j.id, ...(more.get(j.id) ?? []).slice(0, COPIES).map((x) => x.id)];
      if (yes) {
        if (!host.save(j, true)) return;
      } else host.hide(ids, true);
      done.push({ yes, ids });
      at++;
      draw(yes ? 'Saved.' : 'Not for you.');
    };
    const undo = () => {
      const last = done.at(-1);
      if (!last || (last.yes && !host.save(deck[at - 1]!, false))) return;
      if (!last.yes) host.hide(last.ids, false);
      done.pop();
      at--;
      draw('Undone.');
    };
    on('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('.p-choose button');
      if (b) b === undoBtn ? undo() : choose(b.dataset['yes'] !== undefined);
    });
    on('keydown', (e) => {
      if (e.repeat) return; // a key held down must not answer for the next jobs
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') undo();
      else if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      else choose(e.key === 'ArrowRight');
      e.preventDefault();
    });
    onSwipe($('#p-deck'), { can: () => true, done: (_, way) => choose(way === 'right') }, '.p-card');
    draw();
  }
}
