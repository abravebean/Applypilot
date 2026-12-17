import { trackedCsv } from '../export.ts';
import { decodeIndex, esc, type IndexFile } from '../shared.ts';
import { followUpNote, needsFollowUp } from '../follow-up.ts';
import { backupData, boot, getBackupDay, getGoogle, getProfile, getResume, getTracked, restoreBackup, setBackupDay, setTracked, type Tracked, type TrackState } from './local.ts';

const { base, day } = boot();
const root = document.getElementById('saved-root')!;
const LABEL: Record<TrackState, string> = { saved: 'Saved', applied: 'Applied', interview: 'Interview' };
const NEXT: Partial<Record<TrackState, [TrackState, string]>> = { saved: ['applied', 'I applied'], applied: ['interview', 'Got an interview'] };
/** Skills the saved jobs ask for, once the job list has loaded (null until then). */
let gaps: Array<[string, number]> | null = null;

function item(id: string, t: Tracked): string {
  const next = NEXT[t.state];
  return `<li data-li="${esc(id)}"><a href="${base}job/?id=${encodeURIComponent(id)}"><strong>${esc(t.job.title)}</strong> · ${esc(t.job.company)}${t.job.location ? ` · <span class="muted">${esc(t.job.location)}</span>` : ''}</a>
<span class="muted small">${LABEL[t.state]} ${esc(t.day)}</span>
${needsFollowUp(t, day) ? `<button class="btn solid sm" data-follow="${esc(id)}" type="button" aria-label="Follow up on ${esc(t.job.title)}">Follow up</button>` : ''}
${next ? `<button class="btn ghost sm" data-move="${next[0]}" data-id="${esc(id)}" type="button">${next[1]}</button>` : ''}
<button class="btn ghost sm" data-remove="${esc(id)}" type="button" aria-label="Remove ${esc(t.job.title)}">Remove</button>
<details class="notes"${t.notes || t.next ? ' open' : ''}><summary>Notes and next step</summary>
<label class="sr" for="n-${esc(id)}">Notes for ${esc(t.job.title)}</label><textarea id="n-${esc(id)}" data-notes="${esc(id)}" rows="2" maxlength="2000" placeholder="Who you talked to, what's next…">${esc(t.notes ?? '')}</textarea>
<span class="next-row"><label>Next step on <input type="date" data-next="${esc(id)}" value="${esc(t.next ?? '')}"></label>${t.next ? `<button class="btn ghost sm" type="button" data-ics="${esc(id)}">Add to calendar</button>` : ''}</span></details></li>`;
}

function render() {
  const all = Object.entries(getTracked()).sort((a, b) => b[1].day.localeCompare(a[1].day));
  if (!all.length) {
    root.innerHTML = `<p>Nothing saved yet. Open any job and press <strong>Save for later</strong> or <strong>Mark as applied</strong>. <a href="${base}">Browse jobs →</a></p>${restoreHtml()}`;
    return;
  }
  const group = (state: TrackState) => {
    const items = all.filter(([, t]) => t.state === state);
    if (!items.length) return '';
    return `<h2>${LABEL[state]} <span class="n">${items.length}</span></h2><ul class="tracked">${items.map(([id, t]) => item(id, t)).join('')}</ul>`;
  };
  // This list lives only in this browser: remind to keep a copy once it's worth keeping.
  const last = getBackupDay();
  const stale = all.length >= 3 && (!last || (Date.parse(day) - Date.parse(last)) / 86_400_000 > 14);
  root.innerHTML =
    (stale ? `<div class="callout backup-nudge"><b>Keep a copy.</b> This list is stored only in this browser: clearing browsing data deletes it. <button class="btn solid sm" data-backup type="button">Download a backup</button></div>` : '') +
    `<p class="export"><button class="btn ghost sm" data-export type="button">Download for Excel (CSV)</button> <button class="btn ghost sm" data-backup type="button">Back up (file)</button> ${restoreHtml()}</p>` +
    `<p class="stages muted small">${(['saved', 'applied', 'interview'] as const).map((s) => `${LABEL[s]} <strong>${all.filter(([, t]) => t.state === s).length}</strong>`).join(' → ')}</p>` +
    gapsHtml() +
    group('interview') +
    group('applied') +
    group('saved');
}

const restoreHtml = () => `<label class="btn ghost sm restore">Restore from backup<input type="file" accept="application/json,.json" data-restore hidden></label>`;

function gapsHtml(): string {
  if (!getProfile()) return `<p class="muted small gaps">Add your resume to see which skills your saved jobs ask for that it doesn't show. <a href="${base}resume/">Add my resume</a></p>`;
  if (!gaps) return '';
  if (!gaps.length) return `<p class="muted small gaps">Your resume shows every skill your saved jobs ask for more than once.</p>`;
  return `<section class="card card-pad gaps"><h2>Skills your saved jobs ask for</h2><p class="small">Asked for by more than one of your saved jobs, and not on your resume. Worth learning, or worth adding if you really have them.</p><ul class="chips">${gaps.map(([s, n]) => `<li class="chip">${esc(s)} <span class="n">${n} jobs</span></li>`).join('')}</ul></section>`;
}

/** Reads the saved jobs' skills from the job list (the same file the jobs page loads; no per-job requests). */
async function loadGaps() {
  const profile = getProfile();
  const ids = new Set(Object.keys(getTracked()));
  if (!profile || ids.size < 2) return;
  try {
    const res = await fetch(`${base}data/index.json`);
    if (!res.ok) return;
    const have = new Set([...profile.skills, ...profile.skillItems].map((s) => s.toLowerCase()));
    const n = new Map<string, number>();
    for (const j of decodeIndex((await res.json()) as IndexFile)) if (ids.has(j.id)) for (const s of new Set(j.skills)) if (!have.has(s.toLowerCase())) n.set(s, (n.get(s) ?? 0) + 1);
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
  const follow = el.dataset.follow;
  if (follow && t[follow]) {
    const li = el.closest('li')!;
    const open = li.querySelector<HTMLTextAreaElement>('.follow-box textarea');
    // Pressed again: keep their edits.
    if (open) return void open.focus();
    const note = followUpNote(t[follow]!.job, t[follow]!.day, getResume()?.master.contact.name || getGoogle()?.name || '');
    li.insertAdjacentHTML('beforeend', `<div class="follow-box"><p class="small">A short note can move you up the pile. Edit, then copy.</p><label class="sr" for="f-${esc(follow)}">Follow-up note</label><textarea id="f-${esc(follow)}" rows="9">${esc(note)}</textarea><button class="btn ghost sm" type="button" data-copy-follow>Copy text</button> <span class="muted small" role="status"></span></div>`);
    li.querySelector<HTMLTextAreaElement>('.follow-box textarea')!.focus();
  }
  if (el.dataset.copyFollow !== undefined) {
    const box = el.closest('.follow-box')!;
    const status = box.querySelector('[role="status"]')!;
    navigator.clipboard?.writeText(box.querySelector('textarea')!.value).then(() => (status.textContent = 'Copied.'), () => (status.textContent = 'Press Ctrl+C (or ⌘C) to copy.'));
    if (!navigator.clipboard) status.textContent = 'Press Ctrl+C (or ⌘C) to copy.';
  }
  if (icsId && t[icsId]?.next) save(`applypilot-${icsId}.ics`, ics(icsId, t[icsId]!), 'text/calendar');
  if (remove) setTracked(remove, null);
  if (move && id && t[id]) setTracked(id, { ...t[id]!, state: move as TrackState, day });
  if (remove || move) render();
});
root.addEventListener('change', async (e) => {
  const el = e.target as HTMLInputElement | HTMLTextAreaElement;
  const t = getTracked();
  const notesId = el.dataset.notes;
  const nextId = el.dataset.next;
  if (notesId && t[notesId]) setTracked(notesId, { ...t[notesId]!, notes: el.value.slice(0, 2000) || undefined });
  if (nextId && t[nextId]) {
    setTracked(nextId, { ...t[nextId]!, next: /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : undefined });
    render();
  }
  if (el.dataset.restore !== undefined) {
    const file = (el as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const n = restoreBackup(JSON.parse(await file.text()));
      alert(`Restored ${n} ${n === 1 ? 'job' : 'jobs'} from the backup.`);
    } catch (err) {
      alert(err instanceof SyntaxError ? 'That file isn’t a backup made by ApplyPilot.' : (err as Error).message);
    }
    render();
    void loadGaps();
  }
});

render();
void loadGaps();
