import { fieldsOf, quickMatch, type Match } from '../match.ts';
import { rowHtml } from '../render.ts';
import {
  decodeIndex,
  esc,
  facetCounts,
  FIELD_LABELS,
  filtersFromQuery,
  filtersToQuery,
  LEVEL_LABELS,
  matches,
  sortJobs,
  WORKPLACE_LABELS,
  type Filters,
  type IndexFile,
  type Job,
} from '../shared.ts';
import { boot, getProfile, getTracked } from './local.ts';

const { base, day } = boot();
const PAGE = 50;
// The list ranks with the quick match only. Loading postings' full text for the top results would let the
// host see which jobs best fit this visitor's resume, so full text is loaded only on a job the visitor opens.

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const form = $<HTMLFormElement>('#search');
const filtersEl = $<HTMLElement>('#filters');
const rowsEl = $<HTMLOListElement>('#rows');
const countEl = $<HTMLElement>('#count');
const showingEl = $<HTMLElement>('#showing');
const moreBtn = $<HTMLButtonElement>('#more');
const chipsEl = $<HTMLElement>('#chips');
const sortEl = $<HTMLSelectElement>('#sort');
const regionEl = $<HTMLSelectElement>('#region');
const qEl = $<HTMLInputElement>('#q');

let jobs: Job[] = [];
let f: Filters = filtersFromQuery(location.search);
let shown = PAGE;
const profile = getProfile();
const myFields = profile ? fieldsOf(profile) : undefined;
const matchCache = new Map<string, Match>();

const fmt = (n: number) => n.toLocaleString('en-US');

function syncControls() {
  qEl.value = f.q;
  sortEl.value = f.sort;
  regionEl.value = f.region;
  for (const input of filtersEl.querySelectorAll<HTMLInputElement>('input')) {
    const v = input.value;
    if (input.name === 'field') input.checked = f.fields.includes(v as never);
    if (input.name === 'workplace') input.checked = f.workplaces.includes(v as never);
    if (input.name === 'level') input.checked = f.levels.includes(v as never);
    if (input.name === 'place') input.checked = f.places.includes(v);
    if (input.name === 'posted') input.checked = f.posted === v;
  }
  const pay = filtersEl.querySelector<HTMLSelectElement>('select[name=pay]')!;
  pay.value = [...pay.options].some((o) => o.value === String(f.payMin)) ? String(f.payMin) : '0';
}

function readControls(): Filters {
  const checked = (name: string) => [...filtersEl.querySelectorAll<HTMLInputElement>(`input[name=${name}]:checked`)].map((i) => i.value);
  return {
    ...f,
    q: qEl.value.trim(),
    sort: sortEl.value as Filters['sort'],
    region: regionEl.value === 'any' ? 'any' : 'us',
    fields: checked('field') as Filters['fields'],
    workplaces: checked('workplace') as Filters['workplaces'],
    levels: checked('level') as Filters['levels'],
    places: checked('place'),
    posted: (checked('posted')[0] ?? '') as Filters['posted'],
    payMin: Number(filtersEl.querySelector<HTMLSelectElement>('select[name=pay]')!.value) || 0,
  };
}

function chip(label: string, clear: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.innerHTML = `${esc(label)} <span aria-hidden="true">×</span>`;
  b.setAttribute('aria-label', `Remove filter: ${label}`);
  b.addEventListener('click', () => {
    clear();
    apply(true);
  });
  return b;
}

function renderChips() {
  chipsEl.replaceChildren();
  if (f.q) chipsEl.append(chip(`“${f.q}”`, () => (f.q = '')));
  if (f.company) chipsEl.append(chip(f.company, () => (f.company = '')));
  for (const x of f.fields) chipsEl.append(chip(FIELD_LABELS[x], () => (f.fields = f.fields.filter((y) => y !== x))));
  for (const x of f.workplaces) chipsEl.append(chip(WORKPLACE_LABELS[x], () => (f.workplaces = f.workplaces.filter((y) => y !== x))));
  for (const x of f.levels) chipsEl.append(chip(LEVEL_LABELS[x], () => (f.levels = f.levels.filter((y) => y !== x))));
  for (const x of f.places) chipsEl.append(chip(x, () => (f.places = f.places.filter((y) => y !== x))));
  if (f.posted) chipsEl.append(chip({ '1': 'Past 24h', '7': 'Past week', '30': 'Past month' }[f.posted], () => (f.posted = '')));
  if (f.payMin) chipsEl.append(chip(`$${f.payMin / 1000}k+`, () => (f.payMin = 0)));
  if (chipsEl.childElementCount > 1) {
    const clearAll = document.createElement('button');
    clearAll.type = 'button';
    clearAll.className = 'link';
    clearAll.textContent = 'Clear all';
    clearAll.addEventListener('click', () => {
      f = { ...filtersFromQuery(''), sort: f.sort, region: f.region };
      apply(true);
    });
    chipsEl.append(clearAll);
  }
}

function renderCounts() {
  const c = facetCounts(jobs, f, day);
  for (const label of filtersEl.querySelectorAll<HTMLLabelElement>('label.opt')) {
    const input = label.querySelector('input');
    const n = label.querySelector('.n');
    if (!input || !n) continue;
    const map = { field: c.fields, workplace: c.workplaces, level: c.levels, place: c.places, posted: c.posted }[input.name as 'field'];
    if (map && input.value) n.textContent = fmt(map.get(input.value) ?? 0);
  }
}

const matchOf = (j: Job) => {
  if (!profile) return undefined;
  let m = matchCache.get(j.id);
  if (!m) {
    m = quickMatch(j, profile, myFields);
    matchCache.set(j.id, m);
  }
  return m.score;
};

let current: Job[] = [];

function renderRows() {
  const tracked = getTracked();
  const slice = current.slice(0, shown);
  rowsEl.innerHTML = slice.length
    ? slice.map((j) => rowHtml(j, day, base, profile ? matchCache.get(j.id) : undefined, tracked[j.id]?.state)).join('')
    : `<li class="empty"><p><strong>No roles match these filters.</strong></p><p class="muted">Try removing a filter, searching a broader title, or choosing “Everywhere”.</p></li>`;
  showingEl.textContent = current.length ? `Showing 1 to ${fmt(slice.length)} of ${fmt(current.length)}` : '';
  moreBtn.hidden = slice.length >= current.length;
  moreBtn.textContent = `Show more roles (${fmt(current.length - slice.length)} remaining)`;
}

function apply(pushUrl: boolean) {
  shown = PAGE;
  const list = jobs.filter((j) => matches(j, f, day));
  current = sortJobs(list, f, day, profile ? matchOf : undefined);
  countEl.innerHTML = `<strong>${fmt(current.length)}</strong> roles${f.region === 'us' ? ' · United States + remote' : ' · everywhere'}${profile && f.sort === 'rel' ? ' · <span class="ranked">ranked for your resume</span>' : ''}`;
  renderChips();
  renderCounts();
  syncControls();
  renderRows();
  if (pushUrl) history.replaceState(null, '', filtersToQuery(f));
}

function personalBanner() {
  const hero = document.querySelector('.promo');
  if (!hero) return;
  if (profile) {
    hero.innerHTML = `<div><h2>Ranked for your resume</h2><p>Matching ${esc(profile.titles.slice(0, 3).join(', ') || 'your experience')} · ${profile.skills.length} skills · ${profile.years} yrs. Scores are worked out in this browser.</p></div><a class="btn ghost" href="${base}resume/">Edit</a>`;
  }
}

async function load() {
  syncControls();
  personalBanner();
  try {
    const res = await fetch(`${base}data/index.json`);
    if (!res.ok) throw new Error(String(res.status));
    jobs = decodeIndex((await res.json()) as IndexFile);
  } catch {
    countEl.textContent = 'Couldn’t load the full job list. Showing the newest roles; refresh to try again.';
    return;
  }
  apply(false);
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  f = readControls();
  apply(true);
});
let typing: number | undefined;
qEl.addEventListener('input', () => {
  clearTimeout(typing);
  typing = window.setTimeout(() => {
    f = readControls();
    apply(true);
  }, 250);
});
filtersEl.addEventListener('change', () => {
  f = readControls();
  apply(true);
});
sortEl.addEventListener('change', () => {
  f = readControls();
  apply(true);
});
regionEl.addEventListener('change', () => {
  f = readControls();
  apply(true);
});
moreBtn.addEventListener('click', () => {
  shown += PAGE;
  renderRows();
  rowsEl.children[shown - PAGE]?.querySelector<HTMLAnchorElement>('a')?.focus();
});
const toggle = $<HTMLButtonElement>('#toggle-filters');
toggle.addEventListener('click', () => {
  const open = document.body.classList.toggle('filters-open');
  toggle.setAttribute('aria-expanded', String(open));
});

void load();
