import { trackedCsv } from '../export.ts';
import { newApplyList } from '../apply-list.ts';
import { decodeIndex, indexRows, esc, LIST_FILES, readList, roleOf, safeUrl, type IndexFile } from '../shared.ts';
import { resultsOf } from '../history.ts';
import { followUpNote, needsFollowUp, thankYouNote } from '../follow-up.ts';
import { backupData, boot, getBackupDay, getGoogle, getProfile, getResume, getTracked, restoreBackup, setApplyList, setBackupDay, setTracked, type Tracked, type TrackState } from './local.ts';

const { base, day } = boot();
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
let undo: { id: string; was: Tracked } | null = null;
/** Skills the saved jobs ask for, once the job list has loaded (null until then). */
let gaps: Array<[string, number]> | null = null;
/** Saved jobs the job list no longer has, once every list file has loaded; empty until then, so none is marked by mistake. */
let gone = new Set<string>();

function item(id: string, t: Tracked): string {
  const next = NEXT[t.state];
  return `<li data-li="${esc(id)}"><a href="${base}job/?id=${encodeURIComponent(id)}"><strong>${esc(t.job.title)}</strong> · ${esc(t.job.company)}${t.job.location ? ` · <span class="muted">${esc(t.job.location)}</span>` : ''}</a>
<span class="muted small">${LABEL[t.state]} ${esc(t.day)}</span>
${t.state === 'saved' && gone.has(id) ? `<span class="gone small">No longer listed: closed, or posted over 60 days ago. ${t.job.url && safeUrl(t.job.url) !== '#' ? `<a href="${esc(safeUrl(t.job.url))}" target="_blank" rel="noopener">Check the company’s page</a> · ` : ''}<a href="${esc(similar(t.job.title))}">Similar jobs</a></span>` : ''}
${needsFollowUp(t, day) ? `<button class="btn solid sm" data-follow="${esc(id)}" type="button" aria-label="Follow up on ${esc(t.job.title)}">Follow up</button>` : ''}
${t.state === 'interview' ? `<button class="btn ghost sm" data-thanks="${esc(id)}" type="button" aria-label="Thank-you note for ${esc(t.job.title)}">Thank-you note</button>` : ''}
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
  const all = Object.entries(getTracked()).sort((a, b) => b[1].day.localeCompare(a[1].day));
  // A note being written stays open, edits and all, when the list redraws around it.
  const notes = [...root.querySelectorAll<HTMLElement>('.follow-box')].map((box) => ({ box, id: box.closest<HTMLElement>('[data-li]')!.dataset.li!, kind: box.dataset.kind! }));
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
    const start = state === 'saved' && toApply().length > 1 ? '<p><button class="btn solid sm" type="button" data-start-list>Apply one by one</button></p>' : '';
    return `<h2>${LABEL[state]} <span class="n">${items.length}</span></h2>${start}${list}`;
  };
  const count = (s: TrackState) => `${LABEL[s]} <strong>${at(s).length}</strong>`;
  // This list lives only in this browser: remind to keep a copy once it's worth keeping.
  const last = getBackupDay();
  const stale = all.length >= 3 && (!last || (Date.parse(day) - Date.parse(last)) / 86_400_000 > 14);
  root.innerHTML =
    (stale ? `<div class="callout backup-nudge"><b>Keep a copy.</b> This list is stored only in this browser: clearing browsing data deletes it. <button class="btn solid sm" data-backup type="button">Download a backup</button></div>` : '') +
    `<p class="export"><button class="btn ghost sm" data-export type="button">Download for Excel (CSV)</button> <button class="btn ghost sm" data-backup type="button">Back up (file)</button> ${restoreHtml()}</p>` +
    `<p class="stages muted small">${(['saved', 'applied', 'interview', ...(at('offer').length ? (['offer'] as const) : [])] as const).map(count).join(' → ')}${at('closed').length ? ` · ${count('closed')}` : ''}</p>` +
    resultsHtml() +
    gapsHtml() +
    group('offer') +
    group('interview') +
    group('applied') +
    group('saved') +
    group('closed');
  // Only while its button is still there: a follow-up belongs to an applied job, a thank-you to an interview.
  for (const { box, id, kind } of notes) root.querySelector(`[data-li="${CSS.escape(id)}"] [data-${kind}]`)?.closest('li')!.append(box);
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
  if (!gaps.length) return `<p class="muted small gaps">Your resume shows every skill your saved jobs ask for more than once.</p>`;
  return `<section class="card card-pad gaps"><h2>Skills your saved jobs ask for</h2><p class="small">Asked for by more than one of your saved jobs, and not on your resume. Worth learning, or worth adding if you really have them.</p><ul class="chips">${gaps.map(([s, n]) => `<li class="chip">${esc(s)} <span class="n">${n} jobs</span></li>`).join('')}</ul></section>`;
}

/**
 * Compares the list with the job list (the same files the jobs page loads; no per-job requests, which would tell the
 * host what is saved here): the skills the jobs ask for, and which saved jobs are gone.
 */
async function loadGaps() {
  const profile = getProfile();
  const all = getTracked();
  const ids = new Set(Object.keys(all));
  const saved = [...ids].filter((id) => all[id]!.state === 'saved');
  const wantsGaps = !!profile && ids.size >= 2;
  if (!saved.length && !wantsGaps) return;
  try {
    const parts = await Promise.all(LIST_FILES.map((file) => readList(base, file)));
    const listed = new Set(parts.flatMap((part) => indexRows(part).map((r) => r[0])));
    // An empty list is a broken download, not every job closing at once.
    let missing = listed.size ? saved.filter((id) => !listed.has(id)) : [];
    if (missing.length) {
      // Jobs only outside the US are in their own file; without it, nothing is called gone.
      const intl = await fetch(`${base}data/index-intl.json`).catch(() => null);
      const more = intl?.ok ? new Set(((await intl.json()) as IndexFile).jobs.map((r) => r[0])) : null;
      missing = more ? missing.filter((id) => !more.has(id)) : [];
    }
    gone = new Set(missing);
    if (!wantsGaps) {
      if (gone.size) render();
      return;
    }
    const have = new Set([...profile.skills, ...profile.skillItems].map((s) => s.toLowerCase()));
    const n = new Map<string, number>();
    for (const j of parts.flatMap((part) => indexRows(part).flatMap((r, i) => (ids.has(r[0]) ? decodeIndex(part, i, i + 1) : [])))) for (const s of new Set(j.skills)) if (!have.has(s.toLowerCase())) n.set(s, (n.get(s) ?? 0) + 1);
    gaps = [...n].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12);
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
    `DESCRIPTION:${esc_(`${t.notes ?? ''}\n${location.origin}${base}job/?id=${id}`)}`, 'END:VEVENT', 'END:VCALENDAR', '',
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
  const noteId = el.dataset.follow ?? el.dataset.thanks;
  if (noteId && t[noteId]) {
    const li = el.closest('li')!;
    const open = li.querySelector<HTMLTextAreaElement>('.follow-box textarea');
    // Pressed again: keep their edits.
    if (open) return void open.focus();
    const job = t[noteId]!;
    const name = getResume()?.master.contact.name || getGoogle()?.name || '';
    const thanks = el.dataset.thanks !== undefined;
    const note = thanks ? thankYouNote(job.job, name) : followUpNote(job.job, job.day, name);
    li.insertAdjacentHTML('beforeend', `<div class="follow-box" data-kind="${thanks ? 'thanks' : 'follow'}"><p class="small">${thanks ? 'Send it within a day of the interview. Fill in the line in [brackets], then copy.' : 'A short note can move you up the pile. Edit, then copy.'}</p><label class="sr" for="f-${esc(noteId)}">${thanks ? 'Thank-you note' : 'Follow-up note'}</label><textarea id="f-${esc(noteId)}" rows="${thanks ? 11 : 9}">${esc(note)}</textarea><button class="btn ghost sm" type="button" data-copy-follow>Copy text</button> <span class="muted small" role="status"></span></div>`);
    li.querySelector<HTMLTextAreaElement>('.follow-box textarea')!.focus();
  }
  if (el.dataset.copyFollow !== undefined) {
    const box = el.closest('.follow-box')!;
    const status = box.querySelector('[role="status"]')!;
    navigator.clipboard?.writeText(box.querySelector('textarea')!.value).then(() => (status.textContent = 'Copied.'), () => (status.textContent = 'Press Ctrl+C (or ⌘C) to copy.'));
    if (!navigator.clipboard) status.textContent = 'Press Ctrl+C (or ⌘C) to copy.';
  }
  if (icsId && t[icsId]?.next) save(`applypilot-${icsId}.ics`, ics(icsId, t[icsId]!), 'text/calendar');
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
  const a = id ? root.querySelector<HTMLElement>(`[data-li="${CSS.escape(id)}"] > a`) : null;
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
root.addEventListener('change', async (e) => {
  const el = e.target as HTMLInputElement | HTMLTextAreaElement;
  const t = getTracked();
  const notesId = el.dataset.notes;
  const nextId = el.dataset.next;
  // Undo would put back the job as it was before this edit, so it goes away once they change the job again.
  if (undo && (undo.id === notesId || undo.id === nextId || el.dataset.restore !== undefined)) {
    undo = null;
    moved.textContent = '';
  }
  if (notesId && t[notesId]) setTracked(notesId, { ...t[notesId]!, notes: el.value.slice(0, 2000) || undefined });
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
      const { restored, kept } = restoreBackup(data, { resume: !other || confirm('This backup has a different resume from the one saved here. Use the resume from the backup?') });
      alert(`Restored ${restored} ${restored === 1 ? 'job' : 'jobs'} from the backup.${kept ? ` ${kept} already here ${kept === 1 ? 'is' : 'are'} newer and stayed as ${kept === 1 ? 'it is' : 'they are'}.` : ''}`);
    } catch (err) {
      alert(err instanceof SyntaxError ? 'That file isn’t a backup made by ApplyPilot.' : (err as Error).message);
    }
    render();
    void loadGaps();
  }
});

render();
void loadGaps();
