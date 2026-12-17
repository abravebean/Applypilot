import { trackedCsv } from '../export.ts';
import { esc } from '../shared.ts';
import { boot, getTracked, setTracked, type TrackState } from './local.ts';

const { base } = boot();
const root = document.getElementById('saved-root')!;

function render() {
  const all = Object.entries(getTracked()).sort((a, b) => b[1].day.localeCompare(a[1].day));
  if (!all.length) {
    root.innerHTML = `<p>Nothing saved yet. Open any job and press <strong>Save for later</strong> or <strong>Mark as applied</strong>. <a href="${base}">Browse jobs →</a></p>`;
    return;
  }
  const group = (state: TrackState, title: string) => {
    const items = all.filter(([, t]) => t.state === state);
    if (!items.length) return '';
    return `<h2>${title} <span class="n">${items.length}</span></h2><ul class="tracked">${items
      .map(
        ([id, t]) => `<li><a href="${base}job/?id=${encodeURIComponent(id)}"><strong>${esc(t.job.title)}</strong> · ${esc(t.job.company)}${t.job.location ? ` · <span class="muted">${esc(t.job.location)}</span>` : ''}</a>
<span class="muted small">${{ applied: 'Applied', interview: 'Interview', saved: 'Saved' }[state]} ${esc(t.day)}</span>
${state === 'saved' ? `<button class="btn ghost sm" data-move="applied" data-id="${esc(id)}" type="button">I applied</button>` : ''}
${state === 'applied' ? `<button class="btn ghost sm" data-move="interview" data-id="${esc(id)}" type="button">Got an interview</button>` : ''}
<button class="btn ghost sm" data-remove="${esc(id)}" type="button" aria-label="Remove ${esc(t.job.title)}">Remove</button></li>`,
      )
      .join('')}</ul>`;
  };
  root.innerHTML =
    `<p class="export"><button class="btn ghost sm" data-export type="button">Download for Excel (CSV)</button> <span class="muted small">The file is made in this browser and saved to your device.</span></p>` +
    `<p class="stages muted small">${(['saved', 'applied', 'interview'] as const).map((s) => `${{ saved: 'Saved', applied: 'Applied', interview: 'Interview' }[s]} <strong>${all.filter(([, t]) => t.state === s).length}</strong>`).join(' → ')}</p>` +
    group('interview', 'Interview') +
    group('applied', 'Applied') +
    group('saved', 'Saved');
}

root.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const remove = el.dataset.remove;
  const move = el.dataset.move as TrackState | undefined;
  const id = el.dataset.id;
  const t = getTracked();
  if (el.dataset.export !== undefined) download(trackedCsv(t, location.origin + base));
  if (remove) setTracked(remove, null);
  if (move && id && t[id]) setTracked(id, { ...t[id]!, state: move, day: new Date().toISOString().slice(0, 10) });
  if (remove || move) render();
});

function download(csv: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `applypilot-jobs-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

render();
