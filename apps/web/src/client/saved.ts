import { trackedCsv } from '../export.ts';
import { newApplyList } from '../apply-list.ts';
import { readHandoff } from '../handoff.ts';
import { SEND_BUTTON, sendList } from './send-list.ts';
import { dataUrl, fetchAgain, idsIn, jobsIn, esc, LIST_FILES, readList, roleOf, safeUrl, shortPlace, type IndexFile, type Job } from '../shared.ts';
import { resultsOf } from '../history.ts';
import { dueStep, followUpNote, inviteReply, needsFollowUp, newsNote, nextStep, OFFER_REPLIES, offerNote, type OfferReply, personsDay, referenceNote, shortDay, stepDone, thankYouNote, withdrawNote } from '../follow-up.ts';
import { linkedinRecruitersUrl } from '../linkedin.ts';
import { logText, logWeeks, MAX_GOAL, weekLog, weekName, weekOf } from '../search-log.ts';
import { OFFER_FIELDS, offerSum, offersCompared, readOffer, type OfferField } from '../offers.ts';
import { copyFrom } from './copy.ts';
import { backupData, boot, getBackupDay, getGoal, getGoogle, getProfile, getResume, getTracked, restoreBackup, setApplyList, setBackupDay, setGoal, setTracked, showDue, type Tracked, type TrackState } from './local.ts';

const { base, day: built, down = [] } = boot();
/** On a job system that is offline right now: not in the lists, but not closed. */
const isDown = (t: Tracked) => down.includes(URL.canParse(t.job.url ?? '') ? new URL(t.job.url!).host : '');
const day = personsDay(built);
const root = document.getElementById('saved-root')!;
const LABEL: Record<TrackState, string> = { saved: 'Saved', applied: 'Applied', interview: 'Interview', offer: 'Offer', closed: 'Not selected' };
const NEXT: Partial<Record<TrackState, [TrackState, string]>> = { saved: ['applied', 'I applied'], applied: ['interview', 'Got an interview'], interview: ['offer', 'Got an offer'] };
/** Open jobs with the same role, newest first (all jobs when the title names no role). */
const similar = (title: string) => (roleOf(title) ? `${base}?role=${encodeURIComponent(roleOf(title))}&sort=new` : base);
/** Says what just changed, with Undo. It sits outside the list, so it stays put (and is read out) when the list redraws. */
const moved = document.createElement('p');
moved.className = 'moved';
moved.setAttribute('role', 'status');
root.before(moved);
/** A job applied to somewhere else goes on the same list. The form sits outside the list, so a redraw never clears it. */
const add = document.createElement('details');
add.className = 'add-job';
add.innerHTML = `<summary class="btn ghost sm">+ Add a job from another site</summary><form novalidate>
<label>Job title<input name="title" required maxlength="150" autocomplete="off"></label>
<label>Company<input name="company" required maxlength="100" autocomplete="off"></label>
<label>Link (optional)<input name="url" inputmode="url" maxlength="1000" autocomplete="off"></label>
<label>Applied on<input name="day" type="date" required value="${esc(day)}"></label>
<button class="btn solid sm" type="submit">Add</button><span class="small" role="status"></span></form>`;
moved.before(add);
let undo: { id: string; was: Tracked } | null = null;
/** Skills the saved jobs ask for, once the job list has loaded (null until then). */
let gaps: Array<[string, number]> | null = null;
/** True when some skill is asked for by more than one of them: without one there is nothing to say the resume shows. */
let sharedSkills = false;
/** Saved jobs the job list no longer has, once every list file has loaded; empty until then, so none is marked by mistake. */
let gone = new Set<string>();

/** "Applied Dec 5 · follow up Dec 12": where it stands, and what comes next. */
function when(t: Tracked): string {
  const step = nextStep(t);
  const next = step && step.on > day ? ` · ${step.kind === 'next' ? 'next step' : step.kind === 'news' ? 'ask for news' : 'follow up'} ${shortDay(step.on, day)}` : '';
  return `${LABEL[t.state]} ${shortDay(t.day, day)}${t.state === 'applied' && t.followed ? ` · followed up ${shortDay(t.followed, day)}` : ''}${next}`;
}

/** What each note box can say, the usual one first. */
const SAY = {
  follow: { follow: 'Follow up', withdraw: 'Step out' },
  thanks: { thanks: 'Say thanks', reply: 'Answer the invite', news: 'Ask for news', reference: 'Ask for a reference', withdraw: 'Step out' },
  offer: OFFER_REPLIES,
} as const;
type Say = OfferReply | 'follow' | 'thanks' | 'reply' | 'news' | 'reference' | 'withdraw';
function noteFor(say: Say, t: Tracked): string {
  if (say === 'follow') return followUpNote(t.job, t.day, myName());
  if (say === 'thanks') return thankYouNote(t.job, myName());
  if (say === 'reply') return inviteReply(t.job, myName());
  if (say === 'news') return newsNote(t.job, myName());
  if (say === 'reference') return referenceNote(t.job, myName());
  return say === 'withdraw' ? withdrawNote(t.job, myName()) : offerNote(say, t.job, myName());
}

const followBtn = (id: string, t: Tracked) => `<button class="btn solid sm" data-follow="${esc(id)}" type="button" aria-label="Follow up on ${esc(t.job.title)}">Follow up</button>`;
const newsBtn = (id: string, t: Tracked) => `<button class="btn solid sm" data-thanks="${esc(id)}" data-first="news" type="button" aria-label="Ask for news about ${esc(t.job.title)}">Ask for news</button>`;

const TODO_SHOWN = 5;
/** What to do now, on top: follow-ups a week after applying, and next steps whose day has come. */
function todoHtml(all: Array<[string, Tracked]>): string {
  const due = all.flatMap(([id, t]) => {
    const step = dueStep(t, day);
    return step ? [{ id, t, ...step }] : [];
  });
  if (!due.length) return '';
  // Dates they set themselves come first, then the longest wait.
  due.sort((a, b) => Number(a.kind !== 'next') - Number(b.kind !== 'next') || a.on.localeCompare(b.on));
  const row = ({ id, t, on, kind }: (typeof due)[number]) => `<li data-todo="${esc(id)}"><span class="todo-what"><strong>${esc(t.job.title)}</strong> · ${esc(t.job.company)}<span class="muted small">${kind === 'follow' ? `Applied ${esc(shortDay(t.day, day))}, no reply yet` : kind === 'news' ? `Interview since ${esc(shortDay(t.talked && t.talked > t.day ? t.talked : t.day, day))}, no word yet` : `Next step ${esc(shortDay(on, day))}${t.notes ? `: ${esc(t.notes.length > 80 ? `${t.notes.slice(0, 80)}…` : t.notes)}` : ''}`}</span></span>${needsFollowUp(t, day) && !t.followed ? followBtn(id, t) : kind === 'news' ? newsBtn(id, t) : ''}<button class="btn ghost sm" data-done="${esc(id)}" type="button" aria-label="Done: ${esc(t.job.title)}">Done</button></li>`;
  const more = due.slice(TODO_SHOWN);
  return `<section class="card card-pad todo" aria-labelledby="todo-h"><p class="todo-h" id="todo-h">To do now <span class="n">${due.length}</span></p><ul>${due.slice(0, TODO_SHOWN).map(row).join('')}</ul>${
    more.length ? `<details class="todo-more"${root.querySelector<HTMLDetailsElement>('.todo-more')?.open ? ' open' : ''}><summary>${more.length} more</summary><ul>${more.map(row).join('')}</ul></details>` : ''
  }</section>`;
}

/** The job's page here, or for a job they added, the link they gave (if any). */
function jobLink(id: string, t: Tracked, inner: string): string {
  if (!t.job.own) return `<a href="${base}job/?id=${encodeURIComponent(id)}">${inner}</a>`;
  const url = t.job.url ? safeUrl(t.job.url) : '#';
  return url === '#' ? `<span class="own" tabindex="-1">${inner}</span>` : `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
}

function item(id: string, t: Tracked): string {
  const next = NEXT[t.state];
  return `<li data-li="${esc(id)}">${jobLink(id, t, `<strong>${esc(t.job.title)}</strong> · ${esc(t.job.company)}${t.job.location ? ` · <span class="muted">${esc(shortPlace(t.job.location))}</span>` : ''}`)}
<span class="muted small">${esc(when(t))}</span>
${t.state === 'saved' && gone.has(id) && isDown(t) ? '<span class="gone small">Its application site is offline right now. Try again in a few days.</span>' : t.state === 'saved' && gone.has(id) ? `<span class="gone small">No longer listed: closed, or posted over 60 days ago. ${t.job.url && safeUrl(t.job.url) !== '#' ? `<a href="${esc(safeUrl(t.job.url))}" target="_blank" rel="noopener">Check the company’s page</a> · ` : ''}<a href="${esc(similar(t.job.title))}">Similar jobs</a></span>` : ''}
${needsFollowUp(t, day) && !t.followed && !dueStep(t, day) ? followBtn(id, t) : ''}
${t.state === 'interview' ? `<button class="btn ghost sm" data-thanks="${esc(id)}" type="button" aria-label="Write a note about ${esc(t.job.title)}">Write a note</button>` : ''}
${t.state === 'offer' ? `<button class="btn ghost sm" data-offer="${esc(id)}" type="button" aria-label="Reply to the offer for ${esc(t.job.title)}">Reply to the offer</button>` : ''}
${t.state === 'closed' ? `<a class="btn ghost sm" href="${esc(similar(t.job.title))}">Similar jobs</a>` : ''}
${next ? `<button class="btn ghost sm" data-move="${next[0]}" data-id="${esc(id)}" type="button">${next[1]}</button>` : ''}
${t.state === 'closed' ? `<button class="btn ghost sm" data-move="applied" data-id="${esc(id)}" type="button" aria-label="Back to Applied: ${esc(t.job.title)}">Back to Applied</button>` : ''}
${t.state === 'applied' || t.state === 'interview' || t.state === 'offer' ? `<button class="btn ghost sm" data-move="closed" data-id="${esc(id)}" type="button" aria-label="Not selected for ${esc(t.job.title)}">Not selected</button>` : ''}
<button class="btn ghost sm" data-remove="${esc(id)}" type="button" aria-label="Remove ${esc(t.job.title)}">Remove</button>
<details class="notes"${t.notes || t.next ? ' open' : ''}><summary>Notes and next step</summary>
<label class="sr" for="n-${esc(id)}">Notes for ${esc(t.job.title)}</label><textarea id="n-${esc(id)}" data-notes="${esc(id)}" rows="2" maxlength="2000" placeholder="Who you talked to, what's next…">${esc(t.notes ?? '')}</textarea>
<span class="next-row"><label>Next step on <input type="date" data-next="${esc(id)}" value="${esc(t.next ?? '')}"></label>${t.next ? `<button class="btn ghost sm" type="button" data-ics="${esc(id)}">Add to calendar</button>` : ''}</span></details></li>`;
}

/** Saved jobs with a page here to apply from, newest first: not closed ones, nor one typed in from another site. */
const toApply = () =>
  Object.entries(getTracked())
    .filter(([id, t]) => t.state === 'saved' && !gone.has(id) && !(t.job as { own?: boolean }).own)
    .sort((a, b) => b[1].day.localeCompare(a[1].day))
    .map(([id]) => id);

/** The list redraws once the job list has loaded: a note being typed right then is saved first and typed on in place. */
function render() {
  const typing = document.activeElement instanceof HTMLTextAreaElement && root.contains(document.activeElement) ? document.activeElement : null;
  const id = typing?.dataset.notes;
  const t = id ? getTracked()[id] : undefined;
  if (!typing || !id || !t) return draw();
  const { selectionStart, selectionEnd } = typing;
  setTracked(id, { ...t, notes: typing.value.slice(0, 2000) || undefined });
  draw();
  const again = root.querySelector<HTMLTextAreaElement>(`[data-notes="${CSS.escape(id)}"]`);
  const fold = again?.closest('details');
  if (fold) fold.open = true;
  again?.focus({ preventScroll: true });
  again?.setSelectionRange(selectionStart, selectionEnd);
}

function draw() {
  showDue(day);
  const all = Object.entries(getTracked()).sort((a, b) => b[1].day.localeCompare(a[1].day));
  // A note being written stays open, edits and all, when the list redraws around it.
  const notes = [...root.querySelectorAll<HTMLElement>('.follow-box')].map((box) => ({ box, id: box.dataset.job!, kind: box.dataset.kind! }));
  // So do the numbers of an offer: "20." is half a number, and the box being typed in keeps its place.
  const offers = root.querySelector<HTMLElement>('.offers');
  const inOffers = offers?.contains(document.activeElement) ? (document.activeElement as HTMLInputElement) : null;
  const caret = inOffers instanceof HTMLInputElement ? inOffers.selectionStart : null;
  if (!all.length) {
    root.innerHTML = `<p>Nothing saved yet. Open any job and press <strong>Save for later</strong> or <strong>Mark as applied</strong>. <a href="${base}">Browse jobs →</a></p>${restoreHtml()}`;
    return;
  }
  const at = (state: TrackState) => all.filter(([, t]) => t.state === state);
  const group = (state: TrackState) => {
    const items = at(state);
    if (!items.length) return '';
    const list = `<ul class="tracked">${items.map(([id, t]) => item(id, t)).join('')}</ul>`;
    // Jobs that didn't work out stay on record (and out of the way), folded under the live ones.
    if (state === 'closed') return `<details class="past"${root.querySelector<HTMLDetailsElement>('.past')?.open ? ' open' : ''}><summary>${LABEL[state]} <span class="n">${items.length}</span></summary>${list}</details>`;
    const ready = state === 'saved' ? toApply().length : 0;
    const start = ready ? `<p class="start-list">${ready > 1 ? '<button class="btn solid sm" type="button" data-start-list>Apply one by one</button> ' : ''}${SEND_BUTTON}</p>` : '';
    return `<h2>${LABEL[state]} <span class="n">${items.length}</span></h2>${start}${list}`;
  };
  const count = (s: TrackState) => `${LABEL[s]} <strong>${at(s).length}</strong>`;
  // This list lives only in this browser: remind to keep a copy once it's worth keeping.
  const last = getBackupDay();
  const stale = all.length >= 3 && (!last || (Date.parse(day) - Date.parse(last)) / 86_400_000 > 14);
  root.innerHTML =
    todoHtml(all) +
    (stale ? `<div class="callout backup-nudge"><b>Keep a copy.</b> This list is stored only in this browser: clearing browsing data deletes it. <button class="btn solid sm" data-backup type="button">Download a backup</button></div>` : '') +
    `<p class="stages muted small">${(['saved', 'applied', 'interview', ...(at('offer').length ? (['offer'] as const) : [])] as const).map(count).join(' → ')}${at('closed').length ? ` · ${count('closed')}` : ''}</p>` +
    weekHtml() +
    resultsHtml() +
    gapsHtml() +
    group('offer') +
    offersHtml(at('offer')) +
    group('interview') +
    group('applied') +
    group('saved') +
    group('closed') +
    logHtml() +
    `<p class="export"><button class="btn ghost sm" data-export type="button">Download for Excel (CSV)</button> <button class="btn ghost sm" data-backup type="button">Back up (file)</button> ${restoreHtml()}</p>`;
  // Only while its button is still there: a follow-up belongs to an applied job, a thank-you to an interview.
  for (const { box, id, kind } of notes) root.querySelector(`[data-${kind}="${CSS.escape(id)}"]`)?.closest('li')!.append(box);
  const fresh = root.querySelector<HTMLElement>('.offers');
  const whose = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('[data-offer-of]')].map((x) => x.dataset.offerOf).join();
  if (offers && fresh && whose(offers) === whose(fresh)) {
    fresh.replaceWith(offers);
    inOffers?.focus({ preventScroll: true });
    if (caret !== null) inOffers!.setSelectionRange(caret, caret);
  }
}

/** Which week the log shows; null until one is picked, which is this week. */
let logWeek: string | null = null;
const myName = () => getResume()?.master.contact.name || getGoogle()?.name || '';

/** "Applied this week: 2 of 5", once they have applied to something. The goal is theirs to set; without one it's only the count. */
function weekHtml(): string {
  const all = getTracked();
  if (!Object.values(all).some((t) => t.state !== 'saved')) return '';
  const n = weekLog(all, weekOf(day)).length;
  const goal = getGoal();
  const met = goal > 0 && n >= goal;
  return `<div class="week"><p>${goal ? `Applied this week: <strong>${n} of ${goal}</strong>${met ? ' ✓ Goal met' : ''}` : `Applied this week: <strong>${n}</strong>`}</p>
${goal ? `<progress max="${goal}" value="${Math.min(n, goal)}" aria-label="Applied this week">${n} of ${goal}</progress>` : ''}
<details class="goal"${root.querySelector<HTMLDetailsElement>('.goal')?.open ? ' open' : ''}><summary>${goal ? 'Change goal' : 'Set a weekly goal'}</summary><label>Jobs a week <input type="number" inputmode="numeric" min="0" max="${MAX_GOAL}" value="${goal || ''}" data-goal></label> <span class="muted small">Empty means no goal.</span></details></div>`;
}

/** The week's applications as a record to copy, for states that ask for one with an unemployment claim. */
function logHtml(): string {
  const all = getTracked();
  if (!Object.values(all).some((t) => t.state !== 'saved')) return '';
  const weeks = logWeeks(all, day);
  const week = logWeek && weeks.includes(logWeek) ? logWeek : weeks[0]!;
  const rows = weekLog(all, week);
  return `<details class="card card-pad log"${root.querySelector<HTMLDetailsElement>('.log')?.open ? ' open' : ''}><summary>Job search log for unemployment</summary>
<p class="small">What you marked as applied, one week at a time. Check it, then copy it into your state’s form. Some states also ask who you contacted, or count other steps like job fairs.</p>
<label class="log-week">Week <select data-log-week>${weeks.map((w) => `<option value="${w}"${w === week ? ' selected' : ''}>${weekName(w)}</option>`).join('')}</select></label>
${rows.length ? `<ol class="log-rows">${rows.map((r) => `<li><strong>${esc(r.company)}</strong> · ${esc(r.title)}<span class="muted small">${esc(shortDay(r.day, day))} · ${esc(r.result)}${r.link ? ` · ${esc(new URL(r.link).host)}` : ''}</span></li>`).join('')}</ol><button class="btn solid sm" type="button" data-copy-log><span data-copy-label>Copy this week</span></button>` : '<p>Nothing marked as applied this week.</p>'}
</details>`;
}

const OFFER_LABELS: Record<OfferField, string> = { pay: 'Pay', hours: 'Hours a week', health: 'Health insurance, your cost a month', commute: 'Getting to work, cost a week' };
const compared = (offers: Array<[string, Tracked]>) => offersCompared(offers.map(([, t]) => ({ company: t.job.company, offer: readOffer(t.offer) })));
/** Two offers or more, side by side in money. Their own numbers, and no word on which to take. */
function offersHtml(offers: Array<[string, Tracked]>): string {
  if (offers.length < 2) return '';
  const box = ([id, t]: [string, Tracked]) => {
    const o = readOffer(t.offer);
    const input = (k: OfferField) => `<label>${OFFER_LABELS[k]} <input type="text" inputmode="decimal" maxlength="12" autocomplete="off" data-offer-in="${k}" value="${o[k] ?? ''}"${k === 'hours' ? ' placeholder="40"' : ''}></label>`;
    return `<fieldset data-offer-of="${esc(id)}"><legend>${esc(t.job.company)} · ${esc(t.job.title)}</legend>${input('pay')}<label>Per <select data-offer-in="per"><option value="hour"${o.per === 'hour' ? ' selected' : ''}>hour</option><option value="year"${o.per === 'year' ? ' selected' : ''}>year</option></select></label>${input('hours')}${input('health')}${input('commute')}<p class="small" data-offer-sum>${offerSum(o)}</p></fieldset>`;
  };
  return `<section class="card card-pad offers" aria-labelledby="offers-h"><h2 id="offers-h">Compare your offers</h2><div class="offer-grid">${offers.map(box).join('')}</div><p role="status" data-offers-say>${esc(compared(offers))}</p><p class="muted small">Hours, people, growth and time off count too. Your numbers stay in this browser.</p></section>`;
}

const restoreHtml = () => `<label class="btn ghost sm restore">Restore from backup<input type="file" accept="application/json,.json" data-restore hidden></label>`;

/** Which applications led to an interview, once there are enough to compare. Their own counts, never a prediction. */
function resultsHtml(): string {
  const r = resultsOf(getTracked());
  if (!r) return '';
  const pct = (x: { applied: number; interviews: number }) => Math.round((100 * x.interviews) / x.applied);
  return `<section class="card card-pad results"><h2>What’s getting you interviews</h2><p class="small"><strong>${r.interviews} of ${r.applied}</strong> applications led to an interview (${pct(r)}%).${r.interviews ? '' : ' Recent ones may still be waiting for a reply.'}</p>${
    r.roles.length ? `<ul class="results-list small">${r.roles.map((x) => `<li><a href="${esc(similar(x.role))}">${esc(x.role)}</a>: ${x.interviews} of ${x.applied} (${pct(x)}%)</li>`).join('')}</ul><p class="muted small">Small numbers move a lot. Treat this as a hint about where to look next, not proof.</p>` : ''
  }</section>`;
}

function gapsHtml(): string {
  if (!getProfile()) return `<p class="muted small gaps">Add your resume to see which skills your saved jobs ask for that it doesn't show. <a href="${base}resume/">Add my resume</a></p>`;
  if (!gaps) return '';
  if (!gaps.length) return !sharedSkills ? '' : `<p class="muted small gaps">Your resume shows every skill your saved jobs ask for more than once.</p>`;
  return `<section class="card card-pad gaps"><h2>Skills your saved jobs ask for</h2><p class="small">Asked for by more than one of your saved jobs, and not on your resume. Worth learning, or worth adding if you really have them.</p><ul class="chips">${gaps.map(([s, n]) => `<li class="chip">${esc(s)} <span class="n">${n} jobs</span></li>`).join('')}</ul></section>`;
}

const notIn = (files: ReadonlyArray<Parameters<typeof idsIn>[0]>, ids: readonly string[]): string[] => {
  const left = new Set(ids);
  for (const file of files) for (const id of idsIn(file)) left.delete(id);
  return [...left];
};
/**
 * Compares the list with the job list (the same files the jobs page loads; no per-job requests, which would tell the
 * host what is saved here): the skills the jobs ask for, and which saved jobs are gone.
 */
async function loadGaps() {
  const profile = getProfile();
  const all = getTracked();
  const ids = new Set(Object.keys(all));
  const saved = [...ids].filter((id) => all[id]!.state === 'saved' && !all[id]!.job.own);
  const wantsGaps = !!profile && ids.size >= 2;
  if (!saved.length && !wantsGaps) return;
  try {
    const parts = await Promise.all(LIST_FILES.map((file) => readList(base, file)));
    // An empty list is a broken download, not every job closing at once.
    let missing = parts.some((part) => idsIn(part).length) ? notIn(parts, saved) : [];
    if (missing.length) {
      // Jobs only outside the US are in their own file; without it, nothing is called gone.
      const intl = await fetchAgain(dataUrl(base, 'data/index-intl.js')).catch(() => null);
      missing = intl?.ok ? notIn([(await intl.json()) as IndexFile], missing) : [];
    }
    gone = new Set(missing);
    if (!wantsGaps) {
      if (gone.size) render();
      return;
    }
    const have = new Set([...profile.skills, ...profile.skillItems].map((s) => s.toLowerCase()));
    const n = new Map<string, number>();
    for (const j of parts.flatMap((part) => jobsIn(part, ids))) for (const s of new Set(j.skills)) n.set(s, (n.get(s) ?? 0) + 1);
    const shared = [...n].filter(([, c]) => c >= 2);
    sharedSkills = shared.length > 0;
    gaps = shared.filter(([s]) => !have.has(s.toLowerCase())).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12);
    render();
  } catch {
    // Offline: the section just doesn't show.
  }
}

/** A calendar event for the next step, made here and saved to the device. */
function ics(id: string, t: Tracked): string {
  const d = t.next!.replace(/-/g, '');
  const esc_ = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ApplyPilot//My jobs//EN', 'BEGIN:VEVENT',
    `UID:${id}-${d}@applypilot`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d}`, `SUMMARY:${esc_(`Next step: ${t.job.title} at ${t.job.company}`)}`,
    `DESCRIPTION:${esc_(`${t.notes ?? ''}\n${t.job.own ? (t.job.url ?? '') : `${location.origin}${base}job/?id=${id}`}`)}`, 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

function save(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

root.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (!el) return;
  const t = getTracked();
  const { remove, move, id, ics: icsId } = el.dataset;
  if (el.dataset.export !== undefined) save(`applypilot-jobs-${day}.csv`, trackedCsv(t, location.origin + base), 'text/csv;charset=utf-8');
  if (el.dataset.backup !== undefined) {
    save(`applypilot-backup-${day}.json`, JSON.stringify(backupData()), 'application/json');
    setBackupDay(day);
    render();
  }
  if (el.dataset.startList !== undefined) {
    const list = newApplyList(toApply());
    if (list.ids[0] && setApplyList(list)) location.href = `${base}job/?id=${list.ids[0]}`;
    return;
  }
  if (el.dataset.sendList !== undefined) {
    void sendList(base, toApply()).then((said) => {
      if (!said) return;
      undo = null;
      moved.textContent = said;
      moved.scrollIntoView({ block: 'nearest' });
    });
    return;
  }
  if (el.dataset.copyLog !== undefined) {
    const week = root.querySelector<HTMLSelectElement>('[data-log-week]')!.value;
    return void copyFrom(el, logText(weekLog(t, week), week, myName()));
  }
  const noteId = el.dataset.follow ?? el.dataset.thanks ?? el.dataset.offer;
  if (noteId && t[noteId]) {
    const li = el.closest('li')!;
    const open = li.querySelector<HTMLTextAreaElement>('.follow-box textarea');
    // Pressed again: keep their edits.
    if (open) return void open.focus();
    const job = t[noteId]!;
    const kind = el.dataset.thanks !== undefined ? 'thanks' : el.dataset.offer !== undefined ? 'offer' : 'follow';
    const { tip, label } = {
      thanks: { tip: 'Answer an invite the same day, and send thanks within a day of the interview. Fill in the line in [brackets], then copy.', label: 'Your note' },
      follow: { tip: 'A short note can move you up the pile. Edit, then copy.', label: 'Follow-up note' },
      offer: { tip: 'Fill in the parts in [brackets], then copy.', label: 'Reply to the offer' },
    }[kind];
    const first = el.dataset.first ?? '';
    const says = Object.entries(SAY[kind]).sort((a, b) => Number(b[0] === first) - Number(a[0] === first));
    const choose = `<div class="lengths" role="group" aria-label="What to say">${says.map(([k, v], i) => `<button class="chip" type="button" data-say="${k}" aria-pressed="${i === 0}">${v}</button>`).join('')}</div>`;
    // A follow-up needs somebody to go to: most forms never name one.
    const who = kind === 'follow' ? linkedinRecruitersUrl(job.job.company) : '';
    const find = who ? ` <a href="${esc(who)}" target="_blank" rel="noopener noreferrer">Find a recruiter at ${esc(job.job.company)} on LinkedIn</a> <span class="muted">(new tab)</span>` : '';
    li.insertAdjacentHTML('beforeend', `<div class="follow-box" data-job="${esc(noteId)}" data-kind="${kind}"><p class="small">${tip}${find}</p>${choose}<label class="sr" for="f-${esc(noteId)}">${label}</label><textarea id="f-${esc(noteId)}" rows="${kind === 'follow' ? 9 : 12}">${esc(noteFor(says[0]![0] as Say, job))}</textarea><button class="btn ghost sm" type="button" data-copy-follow>Copy text</button> <span class="muted small" role="status"></span></div>`);
    li.querySelector<HTMLTextAreaElement>('.follow-box textarea')!.focus();
  }
  const saying = el.dataset.say as Say | undefined;
  if (saying) {
    const box = el.closest<HTMLElement>('.follow-box')!;
    const job = t[box.dataset.job!];
    const pressed = box.querySelector<HTMLElement>('[data-say][aria-pressed="true"]')!;
    if (!job || pressed === el) return;
    const text = box.querySelector('textarea')!;
    // What they typed for one answer is there again when they come back to it.
    pressed.dataset.draft = text.value;
    text.value = el.dataset.draft ?? noteFor(saying, job);
    pressed.setAttribute('aria-pressed', 'false');
    el.setAttribute('aria-pressed', 'true');
    return;
  }
  if (el.dataset.copyFollow !== undefined) {
    const box = el.closest('.follow-box')!;
    const status = box.querySelector('[role="status"]')!;
    navigator.clipboard?.writeText(box.querySelector('textarea')!.value).then(() => (status.textContent = 'Copied.'), () => (status.textContent = 'Press Ctrl+C (or ⌘C) to copy.'));
    if (!navigator.clipboard) status.textContent = 'Press Ctrl+C (or ⌘C) to copy.';
  }
  if (icsId && t[icsId]?.next) save(`applypilot-${icsId}.ics`, ics(icsId, t[icsId]!), 'text/calendar');
  const doneId = el.dataset.done;
  if (doneId && t[doneId]) {
    setTracked(doneId, stepDone(t[doneId]!, day));
    say('Done.', doneId, t[doneId]!);
    render();
    // On to the next thing to do, or Undo when that was the last.
    (root.querySelector<HTMLElement>('[data-done]') ?? moved.querySelector<HTMLElement>('[data-undo]'))?.focus({ preventScroll: true });
  }
  if (remove && t[remove]) {
    setTracked(remove, null);
    say(`Removed ${esc(t[remove]!.job.title)}.`, remove, t[remove]!);
  }
  if (move && id && t[id]) {
    const was = t[id]!;
    const to = move as TrackState;
    // The day they applied stays with the job when it moves on, and is its day again if it comes back to Applied.
    const applied = was.applied ?? (was.state === 'applied' ? was.day : to === 'applied' ? day : undefined);
    setTracked(id, { ...was, state: to, day: to === 'applied' && applied ? applied : day, ...(applied ? { applied } : {}), ...(to === 'interview' && !was.interviewed ? { interviewed: day } : {}) });
    say(
      to === 'offer'
        ? '🎉 Congratulations on the offer!'
        : to === 'interview'
          ? `Nice work. <a href="${base}job/?id=${encodeURIComponent(id)}#prep">Get ready for the interview</a>`
          : to === 'closed'
            ? `Moved to Not selected. <a href="${esc(similar(was.job.title))}">See similar jobs</a>`
            : `Moved to ${LABEL[to]}.`,
      id,
      was,
    );
  }
  if (remove || move) {
    render();
    focusJob(move ? id : undefined);
  }
});
/** Keeps the keyboard with the job that just moved, or on Undo when its row is gone or folded away. The page doesn't jump. */
function focusJob(id?: string) {
  const a = id ? root.querySelector<HTMLElement>(`[data-li="${CSS.escape(id)}"] > :is(a, .own)`) : null;
  // A closed <details> still gives its links a layout parent, so ask the fold itself.
  (a && !a.closest('details:not([open])') ? a : moved.querySelector<HTMLElement>('[data-undo]'))?.focus({ preventScroll: true });
}
/** One line on what changed; Undo puts the job back exactly as it was. */
function say(html: string, id: string, was: Tracked) {
  undo = { id, was };
  moved.innerHTML = `<span>${html}</span> <button class="linkish" type="button" data-undo>Undo</button>`;
}
moved.addEventListener('click', (e) => {
  if (!(e.target as HTMLElement).closest('[data-undo]') || !undo) return;
  const { id } = undo;
  setTracked(id, undo.was);
  undo = null;
  moved.textContent = 'Put back.';
  render();
  focusJob(id);
});
add.querySelector('form')!.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const status = form.querySelector('[role="status"]')!;
  const data = new FormData(form);
  const get = (k: string) => String(data.get(k) ?? '').trim();
  const [title, company, link, applied] = [get('title'), get('company'), get('url'), get('day')];
  // Said here, not by the browser: it can't point at a box in a closed fold, and logs an error instead.
  const missing = (name: string, say: string) => {
    add.open = true;
    status.textContent = say;
    form.querySelector<HTMLInputElement>(`[name="${name}"]`)!.focus();
  };
  if (!title || !company) return missing(title ? 'company' : 'title', 'Add the job title and company.');
  if (!applied) return missing('day', 'Add the day you applied.');
  const url = !link ? undefined : /^[a-z][a-z0-9+.-]*:\/\//i.test(link) ? link.replace(/^http:/i, 'https:') : `https://${link}`;
  if (url && (safeUrl(url) === '#' || !URL.canParse(url))) return void (status.textContent = 'That link doesn’t look right.');
  const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const have = Object.values(getTracked()).find((t) => plain(t.job.title) === plain(title) && plain(t.job.company) === plain(company) && (!url || t.job.url === url));
  if (have) return void (status.textContent = 'That job is already on your list. If this is another opening, add its link.');
  const id = `my${[...crypto.getRandomValues(new Uint8Array(12))].map((b) => (b % 36).toString(36)).join('')}`;
  if (!setTracked(id, { state: 'applied', day: applied, applied, job: { id, title, company, location: '', ...(url ? { url } : {}), own: true } })) return void (status.textContent = 'This browser isn’t letting the site save anything.');
  form.reset();
  status.textContent = '';
  add.open = false;
  undo = null;
  moved.textContent = `Added ${title}.`;
  render();
  focusJob(id);
});
// Kept as it is typed: "change" comes only on leaving the box, which closing the page never does.
root.addEventListener('input', (e) => {
  const { dataset, value } = e.target as HTMLTextAreaElement;
  const t = dataset.notes === undefined ? undefined : getTracked()[dataset.notes];
  if (t) setTracked(dataset.notes!, { ...t, notes: value.slice(0, 2000) || undefined });
});
root.addEventListener('change', async (e) => {
  const el = e.target as HTMLInputElement | HTMLTextAreaElement;
  const t = getTracked();
  if (el.dataset.logWeek !== undefined) {
    logWeek = el.value;
    render();
    root.querySelector<HTMLElement>('[data-log-week]')?.focus({ preventScroll: true });
    return;
  }
  if (el.dataset.goal !== undefined) {
    const n = Math.min(MAX_GOAL, Math.max(0, Math.round(Number(el.value) || 0)));
    if (!setGoal(n)) moved.textContent = 'This browser isn’t letting the site save that goal.';
    render();
    root.querySelector<HTMLElement>('.goal summary')?.focus({ preventScroll: true });
    return;
  }
  const notesId = el.dataset.notes;
  const nextId = el.dataset.next;
  // Undo would put back the job as it was before this edit, so it goes away once they change the job again.
  if (undo && (undo.id === notesId || undo.id === nextId || el.dataset.restore !== undefined)) {
    undo = null;
    moved.textContent = '';
  }
  if (notesId && t[notesId] && !setTracked(notesId, { ...t[notesId]!, notes: el.value.slice(0, 2000) || undefined })) moved.textContent = 'This browser isn’t letting the site save that note.';
  if (nextId && t[nextId]) {
    setTracked(nextId, { ...t[nextId]!, next: /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : undefined });
    render();
  }
  if (el.dataset.restore !== undefined) {
    const file = (el as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as { resume?: unknown } | null;
      // A backup can be older than what is here, so it never replaces a different resume without asking.
      const mine = getResume();
      const other = !!mine && !!data?.resume && JSON.stringify(data.resume) !== JSON.stringify(mine);
      const { restored, kept, resume, full } = restoreBackup(data, { resume: !other || confirm('This backup has a different resume from the one saved here. Use the resume from the backup?') });
      if (full) alert('This browser has no room for the whole backup, so some or all of it was not kept. Free some space (remove a resume or old jobs, or allow this site to save), then restore it again.');
      else alert(`Restored ${resume ? (restored ? 'your resume and ' : 'your resume') : ''}${restored || !resume ? `${restored} ${restored === 1 ? 'job' : 'jobs'}` : ''} from the backup.${kept ? ` ${kept} already here ${kept === 1 ? 'is' : 'are'} newer and stayed as ${kept === 1 ? 'it is' : 'they are'}.` : ''}`);
      // The page asks for a resume and hides what it needs one for: drawn again from the start, it knows theirs.
      if (resume) return void location.reload();
    } catch (err) {
      alert(err instanceof SyntaxError ? 'That file isn’t a backup made by ApplyPilot.' : (err as Error).message);
    }
    render();
    void loadGaps();
  }
});

/** Jobs sent here from another device by link (handoff.ts): shown first, and added only when they say so. */
const incoming = document.createElement('section');
incoming.className = 'card card-pad incoming';
incoming.setAttribute('aria-label', 'Jobs sent to this device');
incoming.hidden = true;
moved.before(incoming);
let arrived: Job[] = [];
const count = (n: number) => `${n} ${n === 1 ? 'job' : 'jobs'}`;
/** Puts the card away, and the jobs out of the address, so a reload doesn't ask again. */
function closeIncoming(said: string) {
  history.replaceState(null, '', location.pathname + location.search);
  arrived = [];
  incoming.hidden = true;
  undo = null;
  moved.textContent = said;
}
async function receive() {
  const hash = location.hash;
  const sent = readHandoff(hash);
  if (!sent.length) return void (incoming.hidden = true);
  // A job already here stays as it is: one applied to on this device never goes back to Saved.
  const here = getTracked();
  const wanted = sent.filter((id) => !here[id]);
  if (!wanted.length) return closeIncoming('Those jobs are already on this list.');
  incoming.hidden = false;
  incoming.innerHTML = `<p role="status">Getting ${count(wanted.length)}…</p>`;
  try {
    // Titles come from the job list every visitor downloads, so the host never learns which jobs were sent.
    const found = new Map<string, Job>();
    const asked = new Set(wanted);
    const look = (part: Parameters<typeof jobsIn>[0]) => { for (const j of jobsIn(part, asked)) found.set(j.id, j); };
    for (const part of await Promise.all(LIST_FILES.map((file) => readList(base, file)))) look(part);
    if (found.size < wanted.length) {
      const intl = await fetchAgain(dataUrl(base, 'data/index-intl.js')).catch(() => null);
      if (intl?.ok) look((await intl.json()) as IndexFile);
    }
    // Another link was opened meanwhile: that one is on its way.
    if (location.hash !== hash) return;
    arrived = wanted.flatMap((id) => found.get(id) ?? []);
  } catch {
    if (location.hash === hash) incoming.innerHTML = '<p role="status">Couldn’t load the jobs. Check your connection. <button class="btn ghost sm" type="button" data-again>Try again</button></p>';
    return;
  }
  const closed = wanted.length - arrived.length;
  if (!arrived.length) return closeIncoming(closed === 1 ? 'That job is no longer listed.' : 'Those jobs are no longer listed.');
  incoming.innerHTML = `<p role="status"><strong>Add ${count(arrived.length)} to this list?</strong>${closed ? ` <span class="muted small">${closed} no longer listed.</span>` : ''}</p>
<ul class="small">${arrived.map((j) => `<li>${esc(j.title)} · ${esc(j.company)}</li>`).join('')}</ul>
<p><button class="btn solid sm" type="button" data-add-sent>Add ${count(arrived.length)}</button> <button class="btn ghost sm" type="button" data-no-sent>No thanks</button></p>`;
}
incoming.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (!el) return;
  if (el.dataset.again !== undefined) return void receive();
  if (el.dataset.noSent !== undefined) return closeIncoming('');
  const now = getTracked();
  const adding = arrived.filter((j) => !now[j.id]);
  for (const j of adding)
    if (!setTracked(j.id, { state: 'saved', day, job: { id: j.id, title: j.title, company: j.company, location: j.location } })) return void (moved.textContent = 'This browser isn’t letting the site save anything.');
  closeIncoming(`Added ${count(adding.length)}.`);
  render();
  (root.querySelector<HTMLElement>('[data-start-list]') ?? root.querySelector<HTMLElement>('.tracked a'))?.focus();
  void loadGaps();
});
addEventListener('hashchange', () => void receive());

render();
void loadGaps();
void receive();

// The sums change as they type; the boxes are never redrawn under their fingers.
root.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  const box = el.closest<HTMLElement>('[data-offer-of]');
  if (!box || el.dataset.offerIn === undefined) return;
  const id = box.dataset.offerOf!;
  const t = getTracked()[id];
  if (!t) return;
  const typed = Object.fromEntries([...OFFER_FIELDS, 'per'].map((k) => [k, box.querySelector<HTMLInputElement>(`[data-offer-in="${k}"]`)!.value]));
  const offer = readOffer(typed);
  const kept = setTracked(id, { ...t, offer });
  box.querySelector('[data-offer-sum]')!.textContent = kept ? offerSum(offer) : 'Could not be saved: this browser is out of room or blocks storage.';
  root.querySelector('[data-offers-say]')!.textContent = compared(Object.entries(getTracked()).filter(([, x]) => x.state === 'offer'));
});
