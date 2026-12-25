// The lists for new graduates, teens and career changers: narrow by state, kind of work and age. The list's file is asked
// for whole on the first use, so the site never learns what was picked.
import { pastOf } from '@applypilot/core/discovery/starters.ts';
import { dataUrl, fetchAgain } from '../data-file.ts';
import { decodeIndex } from '../shared.ts';
import { PAST_NAMES, pickedFrom, picks, ROWS, starterFile, starterRows, type Entry, type StarterFile, type StarterKey } from '../starters.ts';
import { boot, getProfile } from './local.ts';

const { base, day } = boot();
const form = document.querySelector<HTMLFormElement>('#start-form');
const rows = document.querySelector<HTMLOListElement>('#start-rows')!;
const count = document.querySelector<HTMLElement>('#start-count')!;
const more = document.querySelector<HTMLButtonElement>('#start-more')!;
let shown = ROWS;
let asked = 0;
let all: Promise<Entry[]> | null = null;
const read = () =>
  (all ??= fetchAgain(dataUrl(base, starterFile(document.body.dataset.start as StarterKey)))
    .then((r) => (r.ok ? (r.json() as Promise<StarterFile>) : Promise.reject(new Error(String(r.status)))))
    .then((f) => decodeIndex(f.list).map((job, i) => ({ job, said: f.said[i] ?? '', ...(f.ages ? { age: f.ages[i]! } : {}) }))));

const box = (name: string) => form?.elements.namedItem(name) as HTMLSelectElement | null;
async function draw(): Promise<void> {
  const mine = ++asked;
  const p = new URLSearchParams([...(form?.querySelectorAll('select') ?? [])].filter((s) => s.value).map((s) => [s.name, s.value]));
  let entries;
  try {
    entries = await read();
  } catch {
    all = null; // the next try asks again
    if (mine === asked) count.textContent = 'Couldn’t load the jobs. Check your connection and try again.';
    return;
  }
  if (mine !== asked) return;
  history.replaceState(null, '', p.size ? `?${p}` : location.pathname);
  const found = picks(entries, pickedFrom(p.toString()));
  const list = starterRows(found, shown, day, base);
  rows.innerHTML = list.html;
  more.hidden = list.rows <= shown;
  count.textContent = found.length ? `${found.length.toLocaleString('en-US')} ${found.length === 1 ? 'job' : 'jobs'}` : 'No jobs like that today. Try another state or kind of work.';
}
form?.addEventListener('submit', (e) => e.preventDefault());
form?.addEventListener('change', () => {
  shown = ROWS;
  void draw();
});
more?.addEventListener('click', async () => {
  const from = shown;
  shown += ROWS;
  await draw();
  rows.querySelectorAll<HTMLElement>('.row-link')[from]?.focus({ preventScroll: true });
});
// A shared link, or what the Back button kept.
const at = pickedFrom(location.search);
for (const [name, value] of Object.entries(at)) {
  const s = box(name);
  if (s && value) s.value = String(value);
}
if ([...(form?.querySelectorAll('select') ?? [])].some((s) => s.value)) void draw();

// Someone with a resume here sees the page for the work on it first.
const mine = document.querySelector<HTMLElement>('#from-resume');
const pasts = [...new Set((getProfile()?.titles ?? []).map(pastOf))].filter((p) => p !== null).filter((p) => document.querySelector(`.past-list a[href$="/${p}/"]`)).slice(0, 2);
if (mine && pasts.length) {
  mine.append('From your resume: ', ...pasts.flatMap((p, i) => {
    const a = document.createElement('a');
    a.href = `${base}career-change/${p}/`;
    a.textContent = PAST_NAMES[p];
    return i ? [', ', a] : [a];
  }));
  mine.hidden = false;
}
