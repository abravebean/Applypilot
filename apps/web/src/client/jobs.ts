import { countStep } from './count.ts';
import type { Field } from '@applypilot/crawler/src/types.ts';
import { googleReminder, isNewIn, newestDay, openedNow, REMINDER_PATH, type SavedSearch } from '../alerts.ts';
import { savesData, TOUCH_ONLY, type DeviceHints } from '../saves-data.ts';
import { personsDay } from '../follow-up.ts';
import { askedEarly } from './asked.ts';
import { fieldsOf, titlesWanted, quickMatch, whyFits, type Match } from '../match.ts';
import { cityKey, cityOfZip, MILES, NEARBY, readCities, spotOf, zipIn, type CityFile } from '../near.ts';
import { type BareTown, withoutFiller, isAnyJob, isSure, readNearMe, readPlain, endsInState, teenPage } from '../plain-search.ts';
import { bigEmployer, FEDERAL_GOVERNMENT } from '../elsewhere.ts';
import { learnWords, respell } from '../spelling.ts';
import { hiddenRowHtml, moreHtml, rowHtml } from '../render.ts';
import { fillLogos } from './logos.ts';
import {
  decodeIndex,
  jobCount,
  jobsMatching,
  mayMatch,
  readyToSearch, searchInSteps,
  type PackedIndex,
  esc,
  facetCounts,
  foldInSteps,
  foldRepeats,
  foundNear,
  useCities,
  DEGREE_LABELS,
  OFFER_LABELS,
  SHIFT_LABELS,
  type Offer,
  SHORT_FORM,
  type Shift,
  FIELD_LABELS,
  FIELDS,
  filtersFromQuery,
  filtersToQuery,
  KIND_LABELS,
  LEVEL_LABELS,
  employerKey,
  nameKey,
  placesFor,
  skillsFoundBy,
  stateNamed,
  statesMatching,
  STATEWIDE,
  TERM_LABELS,
  noCounts,
  orderInSteps,
  roleOf,
  smallWords,
  readList,
  readyToList,
  sortJobs,
  WORKPLACE_LABELS,
  type Filters,
  type IndexFile,
  type Job,
  dataUrl,
  fetchAgain,
  FEDERAL_EMPLOYERS,
  PAY_LISTED,
  payLabel,
  LIST_FILES,
  OLDER_PARTS,
  PART_DAYS,
} from '../shared.ts';
import { goesLast } from '../insurance-sales.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { newApplyList } from '../apply-list.ts';
import { openGuide } from './guide.ts';
import type { PickMode, PickPool } from './picks.ts';
import { onSwipe } from './swipe.ts';
import { levelsWithout, narrowers, whyNot, type Reason } from '../narrow.ts';
import { SEND_BUTTON_SHORT, sendList } from './send-list.ts';
import { resumePicker, useResume, boot, getHiddenCompanies, getHideApplied, setHideApplied, getHiddenJobs, getHiddenRoles, getLastPage, getLastSearch, getSearchWords, saveSearchWords, getProfile, getSearches, getSeen, getTipsOff, getTracked, knowsSwipe, lastVisit, saveLastPage, saveLastSearch, saveProfile, setApplyList, setHiddenCompanies, setHiddenJobs, setHiddenRoles, setKnowsSwipe, setSearches, setStateAsked, setTipsOff, setTracked, stateAsked, type TrackState } from './local.ts';

const { base, day, usJobs } = boot();
const PAGE = 50;
// The list ranks with the quick match only. Loading postings' full text for the top results would let the
// host see which jobs best fit this visitor's resume, so full text is loaded only on a job the visitor opens.

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const form = $<HTMLFormElement>('#search');
const filtersEl = $<HTMLElement>('#filters');
const rowsEl = $<HTMLOListElement>('#rows');
const countEl = $<HTMLElement>('#count');
const showingEl = $<HTMLElement>('#showing');
const pagerEl = $<HTMLElement>('#pager');
const prevBtn = $<HTMLButtonElement>('#prev');
const nextBtn = $<HTMLButtonElement>('#next');
const pageNoEl = $<HTMLElement>('#page-no');
const doneBtns = filtersEl.querySelectorAll<HTMLButtonElement>('[data-done]');
const chipsEl = $<HTMLElement>('#chips');
const sortEl = $<HTMLSelectElement>('#sort');
const regionEl = $<HTMLSelectElement>('#region');
const qEl = $<HTMLInputElement>('#q');
const exactEl = $<HTMLInputElement>('#exact');

let jobs: Job[] = [];
/** False until the full index is in: until then the page shows the rows built ahead of time, and changes wait. */
let loaded = false;
/** The newest jobs are in and the rest are on their way: a filter works on those at once, and again when all are in. */
let newestIn = false;
/** What the count says while older jobs are missing: still coming, or not loaded at all. */
let olderNote = '';
/** The visitor chose something while older jobs were still coming. */
let touched = false;
// Opened from a reminder: start on a saved search, and on its new jobs once the whole list is in (openReminder).
const fromReminder = location.search === REMINDER_PATH;
if (fromReminder) history.replaceState(null, '', getSearches()[0]?.query ?? location.pathname);
// No search in the link: start where the visitor left off last time (with a way back to everything).
const resumed = !location.search && getLastSearch();
let f: Filters = filtersFromQuery(resumed || location.search);
let pageNo = 0;
const startPage = resumed ? getLastPage(day) : Math.max(0, (Number(new URLSearchParams(location.search).get('page')) || 1) - 1);
/** The day of the visitor's previous visit (yyyy-mm-dd), and whether the list shows only jobs that came after it. */
const since = (() => {
  const t = lastVisit();
  return t === null ? null : new Date(t).toISOString().slice(0, 10);
})();
let onlyNew = false;
/** Companies the visitor hid, and jobs they already opened (marked, and hidden with "Hide viewed"). */
let hiddenCos = new Set(getHiddenCompanies());
/** Jobs marked "Not for me". One hidden just now keeps its place, with Undo, until the list is next filtered. */
const hiddenJobs = new Set(getHiddenJobs());
/** Kinds of job the visitor said no to, after hiding one. */
let hiddenRoles = new Set(getHiddenRoles().map(smallWords));
const seen = new Set(getSeen());
let hideSeen = false;
/** Jobs marked as applied (or further on) are left out while this is on; it stays on from visit to visit. */
let hideApplied = getHideApplied();
let applied: ReadonlySet<string> = new Set();
const readApplied = () => (applied = new Set(Object.entries(getTracked()).flatMap(([id, t]) => (t.state === 'saved' ? [] : [id]))));
readApplied();
/** A saved search just opened, as it was before: "new" then means new in it, until the search changes. */
let newFor: SavedSearch | null = null;
let isNewFor: (j: Job) => boolean = () => false;
/** Not on this site when they last came: by the day it was first listed here, as saved searches count it. */
const isNew = (j: Job) => (newFor ? isNewFor(j) : since !== null && (j.firstSeen || j.posted) > since);
const profile = getProfile();
// "Best match" is offered once a resume is saved; a shared ?sort=match link without one falls back to Relevant.
if (profile) {
  sortEl.add(new Option('Best match', 'match'), 0);
  // With a resume, the list starts at the best match (highest first) unless the link names a sort.
  if (!new URLSearchParams(location.search).has('sort')) f = { ...f, sort: 'match' };
}
else if (f.sort === 'match') f = { ...f, sort: 'rel' };
let myFields = profile ? fieldsOf(profile) : undefined;
/** Coming from the resume page: the list starts where the person said they want to work, until they change a filter. */
let startNear = Boolean(profile && location.hash === '#near' && (profile.near || profile.states.length));
const matchCache = new Map<string, Match>();
// With more than one resume here, the list says which one it goes by and lets them change it.
if (profile) {
  document.querySelector('#mine')!.insertAdjacentHTML('afterend', resumePicker('which-resume'));
  document.querySelector<HTMLSelectElement>('#which-resume')?.addEventListener('change', (e) => {
    if (useResume((e.target as HTMLSelectElement).value)) location.reload();
  });
}

/**
 * The home page starts with one search box and one button. The row of filters and the rest come with the first press on
 * Search, not while typing, and stay; the headline above closes up then. A visit that starts from a search has them from the start.
 */
const simple = () => document.body.classList.contains('simple');
const showTools = () => document.body.classList.remove('home', 'simple');

const fmt = (n: number) => n.toLocaleString('en-US');

const withinEl = () => filtersEl.querySelector<HTMLSelectElement>('select[name=within]')!;
function syncControls() {
  if (!simple()) qEl.value = f.q; // words typed but not searched for yet stay as they are
  exactEl.checked = f.exact;
  sortEl.value = f.sort;
  regionEl.value = f.region;
  for (const input of filtersEl.querySelectorAll<HTMLInputElement>('input')) {
    const v = input.value;
    if (input.name === 'seen') input.checked = hideSeen;
    if (input.name === 'applied') input.checked = hideApplied;
    if (input.name === 'field') input.checked = f.fields.includes(v as never);
    if (input.name === 'workplace') input.checked = f.workplaces.includes(v as never);
    if (input.name === 'level') input.checked = f.levels.includes(v as never);
    if (input.name === 'place') input.checked = f.places.includes(v);
    if (input.name === 'state') input.checked = f.states.includes(v);
    if (input.name === 'orRemoteState') input.checked = f.orRemote;
    if (input.name === 'role') input.checked = f.roles.includes(v);
    if (input.name === 'posted') input.checked = f.posted === v;
    if (input.name === 'kind') input.checked = f.kinds.includes(v as never);
    if (input.name === 'term') input.checked = f.terms.includes(v as never);
    if (input.name === 'orRemote') input.checked = f.orRemote;
    if (input.name === 'visa') input.checked = (f.visa ?? '') === v;
    if (input.name === 'noexp') input.checked = Boolean(f.noExperience);
    if (input.name === 'quick') input.checked = Boolean(f.quickApply);
    if (input.name === 'train') input.checked = Boolean(f.willTrain);
    if (input.name === 'now') input.checked = Boolean(f.hiringNow);
    if (input.name === 'short') input.checked = Boolean(f.shortForm);
    if (input.name === 'shift') input.checked = Boolean(f.shifts?.includes(v as Shift));
    if (input.name === 'offers') input.checked = Boolean(f.offers?.includes(v as Offer));
    if (input.name === 'nodegree') input.checked = Boolean(f.noDegree);
    if (input.name === 'degree') input.checked = (f.degree ?? '') === v;
    if (input.name === 'degreeunk') input.checked = f.degreeUnknown !== false;
  }
  const pay = filtersEl.querySelector<HTMLSelectElement>('select[name=pay]')!;
  liveInEl.value = f.liveIn ?? '';
  termsEl.hidden = !f.kinds.includes('intern') && !f.terms.length;
  withinEl().value = String(f.within ?? 0);
  // An amount typed in a search ("$23 an hour") is not one of the choices: it gets its own, or reading the filters back would lose it.
  pay.querySelector('[data-own]')?.remove();
  if (f.payMin && ![...pay.options].some((o) => o.value === String(f.payMin))) {
    const own = new Option(payLabel(f.payMin), String(f.payMin));
    own.dataset.own = '';
    pay.options[1]!.after(own);
  }
  pay.value = String(f.payMin);
}

function readControls(): Filters {
  const checked = (name: string) => [...filtersEl.querySelectorAll<HTMLInputElement>(`input[name=${name}]:checked`)].map((i) => i.value);
  return {
    ...f,
    q: simple() ? f.q : qEl.value.trim(),
    exact: exactEl.checked,
    sort: sortEl.value as Filters['sort'],
    region: regionEl.value === 'any' ? 'any' : 'us',
    fields: checked('field') as Filters['fields'],
    workplaces: checked('workplace') as Filters['workplaces'],
    levels: checked('level') as Filters['levels'],
    // Cities added by typing have no checkbox: keep them alongside the checked quick picks.
    places: [...new Set([...checked('place'), ...f.places.filter((p) => !placeBoxes().includes(p))])],
    within: Number(withinEl().value) || 0,
    // Roles typed in, or no longer among the top boxes, stay picked too.
    roles: [...new Set([...checked('role'), ...f.roles.filter((r) => !roleBoxes().includes(r))])],
    orRemote: checked('orRemote').length > 0,
    states: checked('state'),
    kinds: checked('kind') as Filters['kinds'],
    terms: checked('term') as Filters['terms'],
    posted: (checked('posted')[0] ?? '') as Filters['posted'],
    payMin: Number(filtersEl.querySelector<HTMLSelectElement>('select[name=pay]')!.value) || 0,
    visa: (checked('visa')[0] ?? '') as Filters['visa'],
    noDegree: checked('nodegree').length > 0,
    noExperience: checked('noexp').length > 0,
    quickApply: checked('quick').length > 0,
    willTrain: checked('train').length > 0,
    hiringNow: checked('now').length > 0,
    shortForm: checked('short').length > 0,
    shifts: checked('shift') as Shift[],
    offers: checked('offers') as Offer[],
    liveIn: liveInEl.value,
    degree: (checked('degree')[0] ?? '') as Filters['degree'],
    degreeUnknown: checked('degreeunk').length > 0,
    ...(f.payUnknown ? { payUnknown: true } : {}),
  };
}

const liveInEl = filtersEl.querySelector<HTMLSelectElement>('select[name=livein]')!;
/** Internship terms: only of use to someone who picked internships. */
const termsEl = $<HTMLElement>('#terms');
const roleBoxes = () => [...filtersEl.querySelectorAll<HTMLInputElement>('input[name=role]')].map((i) => i.value);
const placeBoxes = () => [...filtersEl.querySelectorAll<HTMLInputElement>('input[name=place]')].map((i) => i.value);

const SHORT_LABEL = `${SHORT_FORM} minutes or less to apply`;

/** What is filtered on now: its name and how to take it off. */
let active: Array<{ label: string; clear: () => void }> = [];

function chip(label: string, clear: () => void) {
  active.push({ label, clear });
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

const POSTED_LABELS = { '1': 'Past 24h', '3': 'Past 3 days', '7': 'Past week', '30': 'Past month' };
function renderChips() {
  chipsEl.replaceChildren();
  active = [];
  if (f.q) chipsEl.append(chip(f.exact ? `Title: “${f.q}”` : `“${f.q}”`, () => (f.q = '')));
  if (f.company) chipsEl.append(chip(f.company, () => (f.company = '')));
  for (const x of f.fields) chipsEl.append(chip(FIELD_LABELS[x], () => (f.fields = f.fields.filter((y) => y !== x))));
  for (const x of f.workplaces) chipsEl.append(chip(WORKPLACE_LABELS[x], () => (f.workplaces = f.workplaces.filter((y) => y !== x))));
  for (const x of f.levels) chipsEl.append(chip(LEVEL_LABELS[x], () => (f.levels = f.levels.filter((y) => y !== x))));
  for (const x of f.roles) chipsEl.append(chip(x, () => (f.roles = f.roles.filter((y) => y !== x))));
  for (const x of f.states) chipsEl.append(chip(STATE_NAMES[x] ?? x, () => (f.states = f.states.filter((y) => y !== x))));
  for (const x of f.places) chipsEl.append(chip(f.within ? `${x} + ${f.within} miles` : x, () => (f.places = f.places.filter((y) => y !== x))));
  if (f.orRemote && (f.places.length || f.states.length)) chipsEl.append(chip('Or remote', () => (f.orRemote = false)));
  for (const x of f.kinds) chipsEl.append(chip(KIND_LABELS[x], () => (f.kinds = f.kinds.filter((y) => y !== x))));
  for (const x of f.terms) chipsEl.append(chip(`${TERM_LABELS[x]} internships`, () => (f.terms = f.terms.filter((y) => y !== x))));
  if (f.posted) chipsEl.append(chip(POSTED_LABELS[f.posted], () => (f.posted = '')));
  if (f.payMin) chipsEl.append(chip(f.payMin === PAY_LISTED ? 'Lists pay' : `${payLabel(f.payMin)}+${f.payUnknown ? ' or not listed' : ''}`, () => (f.payMin = 0)));
  if (f.visa) chipsEl.append(chip(f.visa === 'ok' ? 'Hide “won’t sponsor”' : 'Sponsors visas', () => (f.visa = '')));
  if (f.noExperience) chipsEl.append(chip('No experience required', () => (f.noExperience = false)));
  if (f.willTrain) chipsEl.append(chip('Will train', () => (f.willTrain = false)));
  for (const x of f.shifts ?? []) chipsEl.append(chip(SHIFT_LABELS[x], () => (f.shifts = f.shifts!.filter((y) => y !== x))));
  if (f.hiringNow) chipsEl.append(chip('Hiring right away', () => (f.hiringNow = false)));
  for (const x of f.offers ?? []) chipsEl.append(chip(OFFER_LABELS[x], () => (f.offers = f.offers!.filter((y) => y !== x))));
  if (f.shortForm) chipsEl.append(chip(SHORT_LABEL, () => (f.shortForm = false)));
  if (f.liveIn) chipsEl.append(chip(`Open to ${STATE_NAMES[f.liveIn]}`, () => (f.liveIn = '')));
  if (f.quickApply) chipsEl.append(chip('Quick apply', () => (f.quickApply = false)));
  if (f.noDegree) chipsEl.append(chip('No degree needed', () => (f.noDegree = false)));
  if (f.degree) chipsEl.append(chip(f.degree === 'none' ? 'Degree: none required' : `Degree: up to ${DEGREE_LABELS[f.degree]}`, () => (f.degree = '')));
  if (f.degree && f.degreeUnknown === false) chipsEl.append(chip('Hiding jobs with no stated degree', () => (f.degreeUnknown = true)));
  if (chipsEl.childElementCount > 1) {
    const clearAll = document.createElement('button');
    clearAll.type = 'button';
    clearAll.className = 'link';
    clearAll.textContent = 'Clear all';
    clearAll.addEventListener('click', () => startOver());
    chipsEl.append(clearAll);
  }
}

/** The role boxes: whatever is picked, then the most common roles among the jobs the other filters leave, 3 in all at least. */
const ROLE_BOXES = 3;
function renderRoleTop(c: ReturnType<typeof facetCounts>) {
  const top = [...c.roles.entries()].filter(([r]) => !f.roles.includes(r)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, Math.max(0, ROLE_BOXES - f.roles.length));
  roleTop.innerHTML = [...f.roles.map((r) => [r, roleCount(r, c)] as const), ...top].map(([r, n]) => `<label class="opt"><input type="checkbox" name="role" value="${esc(r)}"${f.roles.includes(r) ? ' checked' : ''}><span>${esc(r)}</span><span class="n">${fmt(n)}</span></label>`).join('');
}
/** A typed role ("Nurse") counts every job whose title names it, not only those whose role is exactly that. */
const roleCount = (r: string, c: ReturnType<typeof facetCounts>) => c.roles.get(r) ?? jobsMatching(jobs, { ...f, roles: [r] }, day).length;

function showCounts(c: ReturnType<typeof facetCounts>) {
  renderRoleTop(c);
  for (const label of filtersEl.querySelectorAll<HTMLLabelElement>('label.opt')) {
    const input = label.querySelector('input');
    const n = label.querySelector('.n');
    if (!input || !n || input.name === 'role') continue; // role boxes are counted by renderRoleTop
    const map = { field: c.fields, workplace: c.workplaces, level: c.levels, place: c.places, state: c.states, posted: c.posted, kind: c.kinds, term: c.terms, shift: c.shifts }[input.name as 'field'];
    n.textContent = fmt((map ? map.get(input.value) : c.says.get(input.name === 'offers' ? input.value : input.name)) ?? 0);
  }
  lastCounts = c;
}

/** The jobs show first; the numbers beside the filters follow a moment later, counted in steps: on a slow phone they take as long again. */
let counting = 0;
let counted: Promise<void> = Promise.resolve();
function countsSoon() {
  const run = ++counting;
  counted = (async () => {
    const [all, chosen, c] = [mayMatch(jobs, f), f, noCounts()];
    for (let from = 0; from < all.length; from += STEP) {
      await breathe();
      if (run !== counting) return; // the filters changed again: that count is on its way
      facetCounts(all.slice(from, from + STEP), chosen, day, c);
    }
    showCounts(c);
  })();
}
function countsNow() {
  counting++;
  showCounts(facetCounts(mayMatch(jobs, f), f, day));
}

/** What "Clear" in each menu of the row takes off. */
const CLEAR: Record<string, () => Partial<Filters>> = {
  where: () => ({ workplaces: [], liveIn: '', places: [], within: 0, states: [], orRemote: false }),
  posted: () => ({ posted: '', hiringNow: false }),
  kind: () => ({ kinds: [], terms: [], shifts: [], offers: (f.offers ?? []).filter((x) => x !== 'weekendsoff') }),
  pay: () => ({ payMin: 0, payUnknown: false, offers: (f.offers ?? []).filter((x) => x !== 'health' && x !== 'retirement') }),
  more: () => ({ levels: [], noExperience: false, noDegree: false, willTrain: false, fields: [], roles: [], degree: '', degreeUnknown: true, quickApply: false, shortForm: false, visa: '', exact: false, region: 'us', offers: (f.offers ?? []).filter((x) => x !== 'record' && x !== 'experience') }),
};

/** How many options each filter has picked, shown on its button or line. */
function renderGroups(openActive: boolean) {
  const picked: Record<string, number> = {
    field: f.fields.length,
    state: f.states.length,
    role: f.roles.length,
    where: f.workplaces.length + (f.liveIn ? 1 : 0) + f.places.length + f.states.length,
    kind: f.kinds.length + f.terms.length + (f.shifts?.length ?? 0) + (f.offers?.includes('weekendsoff') ? 1 : 0),
    level: f.levels.length + (f.noExperience ? 1 : 0) + (f.noDegree ? 1 : 0) + (f.willTrain ? 1 : 0),
    posted: (f.posted ? 1 : 0) + (f.hiringNow ? 1 : 0),
    pay: (f.payMin ? 1 : 0) + (f.offers ?? []).filter((x) => x === 'health' || x === 'retirement').length,
    degree: (f.degree ? 1 : 0) + (f.offers?.includes('experience') ? 1 : 0),
    apply: (f.quickApply ? 1 : 0) + (f.shortForm ? 1 : 0) + (f.offers?.includes('record') ? 1 : 0),
    visa: f.visa ? 1 : 0,
    hide: hiddenCos.size + (hideApplied ? 1 : 0),
  };
  // What is picked in the groups folded away under "More filters". Hidden companies say so under "For you".
  picked.more = picked.level! + picked.field! + picked.role! + picked.degree! + picked.apply! + picked.visa! + (f.exact ? 1 : 0) + (hideSeen ? 1 : 0) + (f.region === 'any' ? 1 : 0);
  for (const d of filtersEl.querySelectorAll<HTMLDetailsElement>('details.fgroup')) {
    const n = picked[d.dataset.group!] ?? 0;
    if (d.dataset.group === 'you') continue; // says how many jobs are new in the saved searches (renderSearches)
    // The count is visible text with " picked" for screen readers, so the summary's name matches what it shows.
    d.querySelector('.picked')!.innerHTML = n ? `${n}<span class="sr"> picked</span>` : '';
    d.classList.toggle('on', n > 0);
    const clear = d.querySelector<HTMLButtonElement>(`[data-clear="${d.dataset.group}"]`);
    if (clear) clear.disabled = !n;
    // Only those inside "More filters": a menu of the row would cover the jobs.
    else if (openActive && n && d.dataset.group !== 'hide') d.open = true;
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
/** The same list with a job posted in many places on one row, and the ones the visitor opened out. */
let folded = foldRepeats([]);
const opened = new Set<string>();
let lastCounts: ReturnType<typeof facetCounts> | null = null;
let knownPlaces: string[] = [];
/** How many jobs each of them has. */
let jobsIn: ReadonlyMap<string, number> = new Map();

/** Nothing found: the filters that hide the most jobs, each a button that takes that one off, with what it would show. */
function waysOut(): Array<{ i: number; label: string; n: number }> {
  const now = f;
  const found = active.map(({ label, clear }, i) => {
    f = { ...now };
    clear();
    const n = jobsMatching(jobs, f, day).filter(notHidden).length;
    return { i, label, n };
  });
  f = now;
  return found.filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 3);
}
function emptyHtml(): string {
  const ways = active.length > 1 ? waysOut() : [];
  const buttons = ways.map((w) => `<button type="button" class="btn ghost" data-without="${w.i}">Without ${esc(w.label)} <span class="muted">${fmt(w.n)}</span></button>`);
  if (active.length) buttons.push('<button type="button" class="btn ghost" data-start-over>See all jobs</button>');
  return `<li class="empty"><p><strong>No jobs match${active.length > 1 ? ' all of these' : ''}.</strong></p><p class="muted">${ways.length ? 'Take one filter off:' : `Try fewer or simpler words${f.region === 'us' ? ', or choose “Everywhere”' : ''}.`}</p><p class="ways">${buttons.join('')}</p>${f.q ? `<p class="small"><a href="${base}feedback/#search=${encodeURIComponent(f.q)}">Should we have this? Tell us</a></p>` : ''}</li>`;
}
const startOver = () => {
  f = { ...filtersFromQuery(''), sort: f.sort, region: f.region };
  apply(true);
};
rowsEl.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-without], [data-start-over]');
  if (!b) return;
  if (b.dataset['without'] === undefined) return startOver();
  active[Number(b.dataset['without'])]?.clear();
  apply(true);
});

/** With a search on: the skills this job was found by, when its title, company and place don't hold the search. */
const askedFor = (j: Job) => (f.q && !f.exact ? skillsFoundBy(j, f.q) : []);

function rowOf(j: Job, state?: TrackState): string {
  const m = profile ? matchCache.get(j.id) : undefined;
  return rowHtml(j, day, base, m && { score: m.score, full: m.full, why: whyFits(j, profile!, myFields) }, state, askedFor(j), 'on', foundNear(j, f));
}

/** Someone who searched and has read a few results is asked for a resume once there; "No thanks" ends it for good. */
const OFFER_AFTER = 5;
const offersResume = (rows: number) => loaded && !profile && !pageNo && rows > OFFER_AFTER && !isDefault() && !getTipsOff().includes('resume');
// The search goes along after a "#", so saving the resume comes back to it, ranked.
const resumeOffer = () =>
  `<li class="row-offer"><p><strong>Which of these fit you best?</strong> Add your resume to see. It stays in your browser.</p><a class="btn ghost" href="${base}resume/#back=${encodeURIComponent(filtersToQuery(f))}">Rank them for me</a> <button type="button" class="linkish" data-no-resume>No thanks</button></li>`;
rowsEl.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('[data-no-resume]')) return;
  setTipsOff([...getTipsOff(), 'resume']);
  rowsEl.querySelector('.row-offer')?.remove();
  rowsEl.querySelectorAll<HTMLElement>('a.row-link')[OFFER_AFTER]?.focus({ preventScroll: true });
});

function renderRows() {
  const tracked = getTracked();
  const pages = Math.max(1, Math.ceil(folded.rows.length / PAGE));
  pageNo = Math.min(pageNo, pages - 1);
  const from = pageNo * PAGE;
  const slice = folded.rows.slice(from, from + PAGE);
  const one = (j: Job) => (hiddenJobs.has(j.id) ? hiddenRowHtml(j, whyNot(j, f)) : rowOf(j, tracked[j.id]?.state));
  const offer = offersResume(slice.length);
  rowsEl.innerHTML = slice.length
    ? slice
        .map((j, i) => {
          const rest = folded.more.get(j.id);
          const before = offer && i === OFFER_AFTER ? resumeOffer() : '';
          if (!rest) return before + one(j);
          const open = opened.has(j.id);
          return `${before}${one(j)}${moreHtml(j, rest, open ? 'open' : 'shut')}${open ? rest.map(one).join('') : ''}`;
        })
        .join('')
    : newestIn || olderComing
      ? `<li class="empty"><p><strong>Nothing in the newest jobs.</strong></p><p class="muted">Looking through older jobs…</p></li>`
      : emptyHtml();
  fillLogos(rowsEl, base);
  showingEl.textContent = current.length ? `Showing ${fmt(from + 1)} to ${fmt(from + slice.length)} of ${fmt(folded.rows.length)}${folded.more.size ? ' different jobs' : ''}` : '';
  pagerEl.hidden = pages < 2;
  prevBtn.disabled = pageNo === 0;
  nextBtn.disabled = pageNo >= pages - 1;
  nextBtn.textContent = `Next ${Math.min(PAGE, folded.rows.length - from - slice.length) || PAGE} →`;
  pageNoEl.textContent = `Page ${fmt(pageNo + 1)} of ${fmt(pages)}`;
  markViewed();
}

/** Where cities are: one file, the same for everyone, fetched the first time a distance is used. */
let cities: ReturnType<typeof readCities> | null = null;
let citiesDue: Promise<boolean> | null = null;
function readCitiesOnce(): Promise<boolean> {
  citiesDue ??= fetchAgain(dataUrl(base, 'data/cities.js'))
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      cities = readCities((await r.json()) as CityFile);
      useCities(cities);
      return true;
    })
    .catch(() => {
      citiesDue = null; // the next change tries again
      cityMsg.textContent = 'Couldn’t load distances. Showing jobs in the city itself.';
      return false;
    });
  return citiesDue;
}

/**
 * The list with nothing chosen, kept from the first time: it is every job, so it takes longest, and it is what a
 * visit starts with and what clearing the filters goes back to. Not with a resume, or with jobs hidden.
 */
let startView: { current: Job[]; folded: typeof folded } | null = null;
const isStartView = () => !profile && !onlyNew && !hideSeen && !(hideApplied && applied.size) && !hiddenCos.size && !hiddenJobs.size && !hiddenRoles.size && filtersToQuery(f) === filtersToQuery(filtersFromQuery(''));
async function inSteps<T>(steps: Generator<undefined, T, undefined>): Promise<T> {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    await breatheIfDue();
  }
}
/** Works it out in steps, so a phone can scroll meanwhile. */
async function makeStartView() {
  if (profile) return; // with a resume the list is ranked for it
  const start = filtersFromQuery('');
  const all = jobs;
  const sorted = await inSteps(orderInSteps(all, start, day));
  const view = { current: sorted, folded: await inSteps(foldInSteps(sorted)) };
  if (all === jobs) startView = view; // else more jobs came in meanwhile
  await breathe();
}

/** Not put away by the person, and new when only new ones are asked for. */
const notHidden = (j: Job) => (!onlyNew || isNew(j)) && !hiddenCos.has(j.company) && !hiddenJobs.has(j.id) && !(hiddenRoles.size && hiddenRoles.has(roleOf(j.title))) && (!hideSeen || !seen.has(j.id)) && !(hideApplied && applied.has(j.id));

const pageTitle = document.title;
function apply(pushUrl: boolean) {
  if (newFor && filtersToQuery({ ...f, sort: 'rel' }) !== filtersToQuery({ ...filtersFromQuery(newFor.query), sort: 'rel' })) {
    newFor = null;
    onlyNew = false;
  }
  if (!isDefault() || onlyNew) showTools();
  // With nothing chosen, the rows built ahead of time are already the whole list's: they stay until it is in.
  if (newestIn && pushUrl) touched = true;
  if (newestIn && !isStartView()) loaded = true;
  // The first search or filter on a phone that held the older jobs back: now they are worth the wait.
  if (pushUrl && loaded) bringOlder?.();
  if (!loaded) {
    // Too early to filter: keep the choice (controls and URL) and apply it once the list arrives.
    if (pushUrl) history.replaceState(null, '', filtersToQuery(f));
    return;
  }
  if (f.within && f.places.length && !cities) void readCitiesOnce().then((ok) => ok && apply(false));
  pageNo = 0;
  readApplied(); // it may have changed in another tab
  const list = startView && isStartView() ? [] : jobsMatching(jobs, f, day).filter(notHidden);
  if (startView && isStartView()) ({ current, folded } = startView);
  else {
    current = sortJobs(list, f, day, profile ? matchOf : undefined);
    folded = foldRepeats(current);
  }
  // Few from the last weeks: the rest are fetched, and the count says so meanwhile.
  if (pushUrl && bringRest && wantsRest()) bringRest();
  countEl.innerHTML = `<strong>${fmt(current.length)}</strong> ${current.length === 1 ? 'job' : 'jobs'}${olderNote}`;
  document.title = f.q ? `${f.q} · Jobs · ApplyPilot` : pageTitle;
  for (const b of doneBtns) b.textContent = `Show ${fmt(current.length)} ${current.length === 1 ? 'job' : 'jobs'}`;
  clearAll.hidden = isDefault() && !onlyNew && !hideSeen;
  renderPayNote();
  renderChips();
  countsSoon();
  renderGroups(!pushUrl);
  syncControls();
  renderRows();
  renderQuick();
  renderElsewhere();
  renderPlain();
  narrowSoon();
  noteEl.hidden = true;
  if (allIn()) for (const go of waiting.splice(0)) go();
  if (pushUrl) {
    history.replaceState(null, '', filtersToQuery(f));
    const q = filtersToQuery({ ...f, sort: filtersFromQuery('').sort });
    saveLastSearch(q === filtersToQuery(filtersFromQuery('')) ? null : filtersToQuery(f));
    saveLastPage(day, 0);
  }
}

/** The whole list is in, older jobs too, and what waits for that. */
const allIn = () => loaded && !newestIn && !olderComing;
const waiting: Array<() => void> = [];

const isDefault = () => filtersToQuery({ ...f, sort: 'rel' }) === filtersToQuery({ ...filtersFromQuery(''), sort: 'rel' });
/** A short name for a saved search, from what it filters on. */
function searchName(g = f) {
  const f = g;
  const parts = [f.q && `“${f.q}”`, f.company, ...f.roles, ...f.fields.map((x) => FIELD_LABELS[x]), ...f.workplaces.map((x) => WORKPLACE_LABELS[x]), ...f.levels.map((x) => LEVEL_LABELS[x]), f.noExperience && 'No experience', f.noDegree && 'No degree needed', f.willTrain && 'Will train', ...(f.shifts ?? []).map((x) => SHIFT_LABELS[x]), f.hiringNow && 'Hiring right away', ...(f.offers ?? []).map((x) => OFFER_LABELS[x]), f.shortForm && SHORT_LABEL, f.liveIn && `Remote from ${STATE_NAMES[f.liveIn]}`, f.quickApply && 'Quick apply', ...f.states.map((x) => STATE_NAMES[x] ?? x), ...f.places.map((x) => (f.within ? `${x} + ${f.within} mi` : x)), f.payMin === PAY_LISTED ? 'Lists pay' : f.payMin ? `${payLabel(f.payMin)}+` : '', ...f.kinds.map((x) => KIND_LABELS[x]), ...f.terms.map((x) => TERM_LABELS[x]), f.posted && POSTED_LABELS[f.posted], f.visa === 'ok' ? 'Hide “won’t sponsor”' : f.visa && 'Sponsors visas', f.degree && DEGREE_LABELS[f.degree], f.orRemote && 'Or remote'].filter(Boolean);
  return parts.join(' · ').slice(0, 60) || 'My search';
}
/** The name for one more saved search: long ones can be cut to the same words, so a second gets a number. */
function newSearchName(taken: string[]): string {
  const name = searchName();
  let x = name;
  for (let n = 2; taken.includes(x); n++) x = `${name} (${n})`;
  return x;
}
/** A minimum pay leaves out jobs that don't say what they pay, which is about half of them: say how many, and offer them. */
const payNoteEl = $<HTMLElement>('#pay-note');
function renderPayNote() {
  const unsaid = f.payMin > PAY_LISTED && !f.payUnknown ? jobsMatching(jobs, { ...f, payMin: 0 }, day).filter((j) => !j.pay).length : 0;
  payNoteEl.hidden = !unsaid;
  payNoteEl.innerHTML = unsaid ? `${fmt(unsaid)} more ${unsaid === 1 ? 'job doesn’t' : 'jobs don’t'} list pay. <button type="button" class="linkish">Show ${unsaid === 1 ? 'it' : 'them'} too</button>` : '';
}
payNoteEl.addEventListener('click', (e) => {
  if (!(e.target as HTMLElement).closest('button')) return;
  f.payUnknown = true;
  apply(true);
  countEl.focus({ preventScroll: true });
});
/** Saved searches, each with how many of its jobs this site first listed after it was last opened. */
const searchesEl = $<HTMLElement>('#searches');
const youNew = $<HTMLElement>('[data-group=you] .picked');
const newIn = (s: SavedSearch) => jobsMatching(jobs, filtersFromQuery(s.query), day).filter(isNewIn(s)).length;
/** Marks a search as opened now, so only later jobs count as new in it. */
const asOpened = (s: Pick<SavedSearch, 'name' | 'query'>) => openedNow(s, jobsMatching(jobs, filtersFromQuery(s.query), day), newestDay(jobs, day));
/** Opens a saved search on its new jobs, or on all of them when none are new. */
function openSearch(s: SavedSearch) {
  onlyNew = newIn(s) > 0;
  newFor = onlyNew ? s : null;
  isNewFor = isNewIn(s);
  f = filtersFromQuery(s.query);
  setSearches(getSearches().map((x) => (x.query === s.query ? asOpened(x) : x)));
  apply(true);
  renderSearches();
}
/** From a reminder: the first saved search with new jobs, or a word that there are none. */
function openReminder() {
  const list = getSearches();
  const s = list.find((x) => newIn(x)) ?? list[0];
  if (s) openSearch(s);
  if (!onlyNew) {
    noteEl.textContent = s ? 'No new jobs in your searches yet. Here are all of them.' : 'No saved searches in this browser. Search, then press “Save this search”.';
    noteEl.hidden = false;
  }
}
/** The reminder's two choices, the phone's or computer's own calendar first. */
let remindOpen = false;
function reminderHtml() {
  const google = `<a class="btn ghost sm" href="${esc(googleReminder(`${location.origin}${base}`, day))}" target="_blank" rel="noopener">Google Calendar</a>`;
  const other = `<a class="btn ghost sm" href="${base}new-jobs.ics">Apple or other calendar</a>`;
  return `<div class="remind"><span class="small">Every day at 9 AM, your calendar brings you to your new jobs.</span> ${/iPhone|iPad|Macintosh/.test(navigator.userAgent) ? other + google : google + other}<span class="muted small">Change or delete it in your calendar.</span></div>`;
}
function renderSearches() {
  renderKeep();
  const list = getSearches();
  // Folded away with the rest of "For you", so its button says when one of them has new jobs.
  const fresh = loaded ? list.reduce((n, s) => n + newIn(s), 0) : 0;
  youNew.innerHTML = fresh ? `${fmt(fresh)}<span class="sr"> new in your searches</span>` : '';
  if (!list.length || !loaded) {
    searchesEl.hidden = true;
    showYou();
    return;
  }
  searchesEl.hidden = false;
  showYou();
  searchesEl.innerHTML =
    `<h3>Your searches</h3>` +
    list
      .map((s, i) => {
        const n = newIn(s);
        return `<span class="saved-search"><button type="button" class="linkish" data-search="${i}">${esc(s.name)}${n ? ` <b class="new-n">${fmt(n)} new</b>` : ''}</button><button type="button" class="linkish x" data-unsave="${i}" aria-label="Delete saved search ${esc(s.name)}">×</button></span>`;
      })
      .join('') +
    `<button type="button" class="linkish" data-remind aria-expanded="${remindOpen}">Remind me daily</button>${remindOpen ? reminderHtml() : ''}`;
}
searchesEl.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-remind]')) {
    remindOpen = !remindOpen;
    renderSearches();
    searchesEl.querySelector<HTMLElement>('[data-remind]')!.focus({ preventScroll: true });
    return;
  }
  const open_ = t.closest<HTMLElement>('[data-search]');
  const del = t.closest<HTMLElement>('[data-unsave]');
  const list = getSearches();
  if (open_) openSearch(list[Number(open_.dataset.search)]!);
  else if (del) {
    setSearches(list.filter((_, i) => i !== Number(del.dataset.unsave)));
    renderSearches();
  }
});

/** Jobs already opened get a "Viewed" mark. */
function markViewed() {
  for (const a of rowsEl.querySelectorAll<HTMLAnchorElement>('a.row-link')) {
    const id = new URL(a.href).searchParams.get('id');
    if (id && seen.has(id)) a.classList.add('viewed');
  }
}

/** The page number goes in the link, so Back from a job returns to the same page. */
function pageToUrl() {
  const p = new URLSearchParams(location.search);
  if (pageNo) p.set('page', String(pageNo + 1));
  else p.delete('page');
  history.replaceState(null, '', `?${p.toString()}`);
  saveLastPage(day, pageNo);
}

/**
 * "New since your last visit", beside the count: how many of the jobs in the list are new. One press shows only those.
 */
const newEl = $<HTMLElement>('#new-jobs');
function renderNew() {
  const fresh = since === null && !newFor ? [] : current.filter((j) => isNew(j) && !hiddenJobs.has(j.id));
  const had = newEl.contains(document.activeElement);
  // When every job is new there is nothing to pick out.
  newEl.hidden = !onlyNew && (!fresh.length || fresh.length === current.length);
  if (newEl.hidden) return newEl.replaceChildren();
  // A saved search opened on its new jobs counts from when it was last opened, not from the last visit.
  newEl.innerHTML = `<b>${fmt(fresh.length)}</b> ${newFor ? 'new in this search' : 'new since your last visit'} <button type="button" class="linkish" data-new>${onlyNew ? 'Show all jobs' : 'See them'}</button>`;
  if (had) newEl.querySelector<HTMLElement>('[data-new]')!.focus({ preventScroll: true });
}
newEl.addEventListener('click', (e) => {
  if (!(e.target as HTMLElement).closest('[data-new]') || !(loaded || newestIn)) return;
  onlyNew = !onlyNew;
  apply(true);
});
/** Under the count, where a phone shows it too ("For you" is past the edge of its screen): keep this search, then the daily reminder. */
const keepEl = $<HTMLElement>('#keep');
let keepRemind = false;
let keepDrawn = '';
function renderKeep() {
  const kept = getSearches().some((s) => s.query === filtersToQuery(f));
  if (!kept) keepRemind = false;
  keepEl.hidden = isDefault() || !(loaded || newestIn);
  const html = keepEl.hidden ? '' : kept ? `Search saved. <button type="button" class="linkish" data-keep="remind" aria-expanded="${keepRemind}">Remind me daily</button>${keepRemind ? reminderHtml() : ''}` : `<button type="button" class="linkish" data-keep="save">Save this search</button>`;
  if (html === keepDrawn) return;
  const had = keepEl.contains(document.activeElement);
  keepEl.innerHTML = keepDrawn = html;
  if (had) keepEl.querySelector<HTMLElement>('[data-keep]')?.focus({ preventScroll: true });
}
keepEl.addEventListener('click', (e) => {
  const what = (e.target as HTMLElement).closest<HTMLElement>('[data-keep]')?.dataset.keep;
  if (!what || !(loaded || newestIn)) return;
  if (what === 'save') return saveThisSearch();
  keepRemind = !keepRemind;
  renderKeep();
});
const clearAll = $<HTMLButtonElement>('#clear-all');
clearAll.addEventListener('click', () => {
  onlyNew = hideSeen = false;
  f = { ...f, region: 'us' };
  startOver();
  countEl.focus({ preventScroll: true }); // the button hides itself
});
const quickEl = $<HTMLElement>('#quick');
/** On the home page "For you" shows only once it holds something of the person's: a resume, a search, or a job opened or hidden. */
const showYou = () => document.body.classList.toggle('for-you', Boolean(profile || quickEl.firstChild || !searchesEl.hidden || !$('#left-off').hidden));
let quickDrawn = '';
function saveThisSearch() {
  const all = getSearches().filter((s) => s.query !== filtersToQuery(f));
  setSearches([asOpened({ name: newSearchName(all.map((s) => s.name)), query: filtersToQuery(f) }), ...all]);
  renderSearches();
  if (!allIn() || bringRest) void markWhole(filtersToQuery(f));
}
/** Saved before every job was in: the older ones are fetched, so none of them counts as new the next time. */
async function markWhole(query: string) {
  for (let bring = bringRest; bring || !allIn(); bring = bringRest) {
    bring?.();
    if (!allIn()) await new Promise<void>((go) => waiting.push(go));
  }
  setSearches(getSearches().map((s) => (s.query === query ? asOpened(s) : s)));
  renderSearches();
}
function renderQuick() {
  drawHidden();
  renderNew();
  renderKeep();
  // Drawn afresh on every change: keep the keyboard on the button just pressed.
  const focused = quickEl.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.quick : undefined;
  const html =
    (hiddenCos.size ? `<span>${fmt(hiddenCos.size)} ${hiddenCos.size === 1 ? 'company' : 'companies'} hidden · <button type="button" class="linkish" data-quick="unhide">Show them again</button></span>` : '') +
    (hiddenJobs.size ? `<span class="hidden-jobs">${fmt(hiddenJobs.size)} ${hiddenJobs.size === 1 ? 'job' : 'jobs'} hidden · <button type="button" class="linkish" data-quick="unhide-jobs">Show ${hiddenJobs.size === 1 ? 'it' : 'them'} again</button></span>` : '') +
    (applied.size ? `<span class="applied-jobs">${fmt(applied.size)} ${applied.size === 1 ? 'job' : 'jobs'} you applied to · <button type="button" class="linkish" data-quick="applied">${hideApplied ? 'Show' : 'Hide'} ${applied.size === 1 ? 'it' : 'them'}</button></span>` : '') +
    (hiddenRoles.size ? `<span>${fmt(hiddenRoles.size)} ${hiddenRoles.size === 1 ? 'kind' : 'kinds'} of job hidden · <button type="button" class="linkish" data-quick="unhide-roles">Show ${hiddenRoles.size === 1 ? 'it' : 'them'} again</button></span>` : '') +
    (isDefault() ? '' : `<button type="button" class="linkish" data-quick="save">Save this search</button>`);
  if (html === quickDrawn) return;
  quickEl.innerHTML = quickDrawn = html;
  showYou();
  if (focused) quickEl.querySelector<HTMLElement>(`[data-quick="${focused}"]`)?.focus({ preventScroll: true });
}
quickEl.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-quick]');
  if (!b || !(loaded || newestIn)) return;
  const id = b.dataset.quick!;
  if (id === 'unhide') {
    setHiddenCompanies([]);
    hiddenCos = new Set();
  } else if (id === 'unhide-jobs') {
    setHiddenJobs([]);
    hiddenJobs.clear();
  } else if (id === 'applied') {
    setHideApplied((hideApplied = !hideApplied));
  } else if (id === 'unhide-roles') {
    setHiddenRoles([]);
    hiddenRoles = new Set();
  } else if (id === 'save') {
    return saveThisSearch();
  }
  apply(true);
});

// "Same job in 12 more places": lists them under the row, or puts them away again.
rowsEl.addEventListener('click', (e) => {
  const id = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-same]')?.dataset.same;
  if (!id || !loaded) return;
  if (!opened.delete(id)) opened.add(id);
  renderRows();
  rowsEl.querySelector<HTMLElement>(`[data-same="${id}"]`)?.focus({ preventScroll: true });
});

// Save and "Not for me" on each row, by button or by swipe. Both stay in this browser.
type RowAct = 'save' | 'hide' | 'unhide';
/** Saves a job to My jobs, or takes a saved one off again. False when it stays as it was. */
function keepJob(j: Job, on: boolean): boolean {
  const { id } = j;
  const was = getTracked()[id];
  if (!on) {
    if (was?.state !== 'saved') return true;
    if ((was.notes || was.next) && !confirm('Take this job off My jobs? Your notes for it go too.')) return false;
    setTracked(id, null);
  } else if (!was && !setTracked(id, { state: 'saved', day: personsDay(day), job: { id, title: j.title, company: j.company, location: j.location } })) {
    alert('This browser isn’t letting the site save anything (private window or storage turned off).');
    return false;
  }
  return true;
}
/** Marks jobs "Not for me", or takes the mark off. */
function putAway(put: string[], hide: boolean) {
  // Read again before writing, so jobs hidden in another tab stay hidden.
  const ids = getHiddenJobs().filter((x) => !put.includes(x));
  for (const id of put) hide ? hiddenJobs.add(id) : hiddenJobs.delete(id);
  setHiddenJobs(hide ? [...ids, ...put] : ids);
}
function actOn(li: Element, id: string, act: RowAct): boolean {
  const j = current.find((x) => x.id === id);
  if (!j || !loaded) return false;
  // As saved now: another tab may have moved the job since this row was drawn.
  if (act === 'save') {
    if (!keepJob(j, getTracked()[id]?.state !== 'saved')) return false;
  } else {
    putAway([id], act === 'hide');
    renderQuick();
  }
  // Only this row changes: the list keeps its place.
  li.outerHTML = hiddenJobs.has(id) ? hiddenRowHtml(j, whyNot(j, f)) : rowOf(j, getTracked()[id]?.state);
  markViewed();
  if (act === 'save') drawPicked();
  return true;
}
rowsEl.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-save], [data-hide], [data-unhide]');
  const li = b?.closest('li');
  if (!b || !li) return;
  const act: RowAct = b.dataset.save ? 'save' : b.dataset.hide ? 'hide' : 'unhide';
  const id = b.dataset.save ?? b.dataset.hide ?? b.dataset.unhide!;
  if (!actOn(li, id, act)) return;
  // The keyboard stays where it was.
  const next = { save: 'save', hide: 'unhide', unhide: 'hide' }[act];
  (rowsEl.querySelector<HTMLElement>(`[data-${next}="${id}"]`) ?? rowsEl.querySelector<HTMLElement>(`[data-hide="${id}"]`))?.focus();
});

// "Why not?" on a job just hidden: one press takes the others like it off the list too, with a way back.
rowsEl.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-why]');
  const j = b && current.find((x) => x.id === b.dataset.job);
  if (j) void notThese(j, b.dataset.why as Reason);
});
async function notThese(j: Job, why: Reason) {
  const before = { f, cos: getHiddenCompanies(), roles: getHiddenRoles(), n: current.length };
  let said = '';
  if (why === 'role') {
    const role = roleOf(j.title);
    setHiddenRoles([...before.roles, role]);
    hiddenRoles = new Set([...hiddenRoles, role]);
    said = `No more ${role} jobs`;
  } else if (why === 'company') {
    setHiddenCompanies([...before.cos, j.company]);
    hiddenCos = new Set([...hiddenCos, j.company]);
    said = `No more jobs at ${j.company}`;
  } else if (why === 'far') {
    const around = profile ? await placeFilters() : {};
    if (!around.places?.length && !around.states?.length) return askState(true);
    f = { ...f, ...around };
    said = `Jobs near ${around.places?.[0] ?? STATE_NAMES[around.states![0]!]}`;
  } else {
    f = { ...f, levels: levelsWithout(j, why, f.levels) };
    said = why === 'senior' ? 'Senior jobs are off the list' : why === 'junior' ? 'Junior jobs are off the list' : 'Internships are off the list';
  }
  const page = pageNo;
  showTools(); // where the way back is
  apply(true);
  // Fewer jobs in the same order: the list stays on the page it was on.
  if (page && (why === 'role' || why === 'company')) {
    pageNo = page;
    renderRows();
    pageToUrl();
  }
  noteEl.innerHTML = `<strong tabindex="-1">${esc(said)}</strong> <button type="button" class="linkish">Undo</button>`;
  noteEl.hidden = false;
  noteEl.querySelector('button')!.addEventListener('click', () => {
    setHiddenCompanies(before.cos);
    setHiddenRoles(before.roles);
    hiddenCos = new Set(before.cos);
    hiddenRoles = new Set(before.roles);
    f = before.f;
    apply(true);
    countEl.focus({ preventScroll: true });
  });
  // The button pressed went with its row.
  noteEl.querySelector('strong')!.focus({ preventScroll: true });
}

// On a phone: swipe a job right to save it, left to hide it. The buttons do the same.
const tipEl = $<HTMLElement>('#swipe-tip');
const swipeKnown = () => {
  setKnowsSwipe();
  tipEl.hidden = true;
};
tipEl.querySelector('button')!.addEventListener('click', swipeKnown);
const swipeTip = () => (tipEl.hidden = knowsSwipe() || !matchMedia('(pointer: coarse)').matches || !rowsEl.querySelector('[data-hide]'));
// Back on a phone for another visit: offer the home screen, once.
const appTipEl = $<HTMLElement>('#app-tip');
const appTip = () => (appTipEl.hidden = since === null || getTipsOff().includes('app') || !matchMedia(TOUCH_ONLY).matches || matchMedia('(display-mode: standalone)').matches || !tipEl.hidden);
appTipEl.addEventListener('click', (e) => {
  if (!(e.target as Element).closest('a, button')) return;
  setTipsOff([...getTipsOff(), 'app']);
  appTipEl.hidden = true;
});
onSwipe(rowsEl, {
  // A swipe only ever saves; taking a job off again is the star's work.
  can: (li, way) => loaded && Boolean(li.querySelector(way === 'right' ? '[data-save][aria-pressed="false"]' : '[data-hide]')),
  done: (li, way) => {
    const id = li.querySelector<HTMLElement>('[data-hide]')?.dataset.hide;
    if (id && actOn(li, id, way === 'right' ? 'save' : 'hide')) swipeKnown();
  },
});

/** What "Why not?" just changed, until the list next changes. */
const noteEl = document.createElement('div');
noteEl.className = 'step-bar';
noteEl.setAttribute('role', 'status');
noteEl.hidden = true;
rowsEl.closest('section')!.append(noteEl);
/** After a star is pressed: how many jobs are saved, and the way to apply to them one after another. */
const pickedEl = document.createElement('div');
pickedEl.className = 'step-bar picked';
pickedEl.setAttribute('role', 'status');
pickedEl.hidden = true;
rowsEl.closest('section')!.append(pickedEl);
/** Newest first, as on My jobs; one typed in from another site has no page here to go to. */
const savedIds = () =>
  Object.entries(getTracked())
    .filter(([, t]) => t.state === 'saved' && !(t.job as { own?: boolean }).own)
    .sort((a, b) => b[1].day.localeCompare(a[1].day))
    .map(([id]) => id);
function drawPicked() {
  const n = savedIds().length;
  pickedEl.hidden = !n;
  pickedEl.innerHTML = `<strong>★ ${fmt(n)}<span class="word"> saved</span></strong> <button type="button" class="btn solid sm" data-start-list>${n === 1 ? 'Apply now' : 'Apply one by one'}</button> ${SEND_BUTTON_SHORT}<span class="small" data-sent></span>`;
}
pickedEl.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-send-list]'))
    return void sendList(base, savedIds()).then((said) => {
      const at = pickedEl.querySelector('[data-sent]');
      if (at) at.textContent = said;
    });
  if (!(e.target as HTMLElement).closest('[data-start-list]')) return;
  const list = newApplyList(savedIds());
  if (list.ids[0] && setApplyList(list)) location.href = `${base}job/?id=${list.ids[0]}`;
});

/** "remote nurse jobs in Texas over $80k": offers the filters a typed sentence names. */
const plainEl = document.createElement('div');
plainEl.className = 'plain small';
plainEl.setAttribute('role', 'status');
form.after(plainEl);
/** "Walmart": a big employer whose jobs aren't here gets its own careers page. */
const elsewhereEl = document.createElement('p');
elsewhereEl.className = 'elsewhere small';
elsewhereEl.setAttribute('role', 'status');
plainEl.after(elsewhereEl);
/** "Driver" is many jobs: the most common kinds, one press away. One question at a time: not while the page asks where. */
const narrowEl = $<HTMLElement>('#narrow');
let kinds: ReturnType<typeof narrowers> = [];
function renderNarrow() {
  const asking = plainEl.firstChild || document.querySelector('#state-pick:not([hidden])');
  kinds = asking || !loaded || newestIn ? [] : narrowers(current, f);
  narrowEl.innerHTML = kinds.length ? `<div role="group" aria-label="Which kind?"><b>Which kind?</b>${kinds.map((k, i) => ` <button type="button" class="qchip" data-kind="${i}">${esc(k.label)}</button>`).join('')}</div>` : '';
}
let narrowing = 0;
/** After the list is on screen: the question reads thousands of its jobs. */
function narrowSoon() {
  const run = ++narrowing;
  void breathe().then(() => run === narrowing && renderNarrow());
}
narrowEl.addEventListener('click', (e) => {
  const k = kinds[Number((e.target as HTMLElement).closest<HTMLButtonElement>('[data-kind]')?.dataset.kind ?? -1)];
  if (!k) return;
  f = { ...f, ...k.set };
  apply(true);
  renderGroups(true);
  countEl.focus({ preventScroll: true });
});
let employersHere: Set<string> | undefined;
function renderElsewhere() {
  const big = f.q && !f.company && !newestIn ? bigEmployer(f.q, nameKey) : null;
  // Once the whole list is in: an employer that is listed after all needs no pointer elsewhere.
  if (big) employersHere ??= new Set(jobs.map((j) => employerKey(j.company)));
  const show = big && !employersHere!.has(nameKey(big.name)) && !(big.name === FEDERAL_GOVERNMENT && FEDERAL_EMPLOYERS.size) ? big : null;
  elsewhereEl.innerHTML = show ? `Jobs at ${esc(show.name)} aren’t listed here. <a href="${esc(show.url)}" target="_blank" rel="noopener">See its careers page ↗</a>` : '';
}
/** Words of the listed titles and companies, for putting a misspelled search right. Read the first time a search finds nothing. */
let titleWords: Promise<Map<string, number>> | null = null;
async function readTitleWords() {
  const seen = new Map<string, number>();
  let done = 0;
  for (const j of jobs) {
    if (++done % 5_000 === 0) await breathe();
    learnWords(seen, `${j.title} ${j.company}`);
  }
  return seen;
}
const countOf = (g: Filters) => jobsMatching(jobs, g, day).length;
/** The sentence last read as filters, the filters before it, and the list it made. */
let readFrom: { typed: string; list: string; before: Filters } | null = null;
/** The filters the last search's own words set. They belong to that search: "entry level analyst", then "nurse", is not asking for entry-level nurses. */
let fromWords = resumed || location.search === getLastSearch() ? getSearchWords() : null;
/** `g` without what an earlier search's words set, unless the person has changed it since. */
function withoutLastWords(g: Filters, forget = true): Filters {
  if (!fromWords) return g;
  const out: Record<string, unknown> = { ...g };
  const before = fromWords.before as Record<string, unknown>;
  for (const [k, v] of Object.entries(fromWords.set)) if (k !== 'q' && JSON.stringify(out[k]) === JSON.stringify(v)) out[k] = before[k];
  if (!forget) return out as unknown as Filters;
  fromWords = null;
  saveSearchWords(null);
  return out as unknown as Filters;
}
/** The search box and filters as they stand; a new search leaves the last one's words behind, one made longer or shorter keeps them. */
function readSearch(): Filters {
  const g = readControls();
  const [was, now] = [fromWords?.q.toLowerCase() ?? '', g.q.trim().toLowerCase()];
  return !was || now.includes(was) || (now && was.startsWith(now)) ? g : withoutLastWords(g);
}
/** So few found may be other people's slips: "nurse practioner" stands in two titles, "practitioner" in thousands. */
const FEW = 5;
/** Next to nothing found: perhaps a slip. Offered only when the search put right finds far more here. */
/** A misspelled search that was put right, and one its person wanted as typed. */
let slip: { typed: string; q: string } | null = null;
let asTyped = '';
async function offerRespell(q: string) {
  const fixed = respell(q, await (titleWords ??= readTitleWords()));
  if (!fixed || f.q !== q || current.length > FEW) return; // searched for something else meanwhile
  // A small employer's own name, spelled right, is not a slip.
  const typed = q.toLowerCase().split(/\s+/).filter((w) => !fixed.split(' ').includes(w));
  if (current.some((j) => typed.some((w) => j.company.toLowerCase().includes(w)))) return;
  // "data analist remote": put right, it may still hold a filter, which pressing the offer then uses.
  const p = readPlain(fixed, knownPlaces);
  const n = Math.max(countOf({ ...f, q: fixed }), p ? countOf({ ...f, ...p }) : 0);
  // Nothing at all under the word as typed: show what was meant at once, with the way back.
  if (n && !current.length && q !== asTyped && allIn()) {
    slip = { typed: q, q: fixed };
    f = { ...f, q: fixed };
    apply(true);
    void plainIfBetter();
    return;
  }
  if (n > current.length * 20) plainEl.innerHTML = `Did you mean <button type="button" class="linkish" data-respell>${esc(fixed)}</button>? <span class="muted">(${fmt(n)} ${n === 1 ? 'job' : 'jobs'})</span>`;
}
/** A search someone asked to keep as its words, after its filters were used. */
let asWords = '';
const plainNow = () => (f.q && !f.exact ? readPlain(f.q, knownPlaces, isTown) : null);
/** For a city typed in a search: how many titles use its name, and how many jobs are at companies whose name starts with it. */
const townWords = new Map<string, { titles: number; companies: number }>();
/** "Nurse mobile", "line cook" and "enterprise" name a city too, but far more titles use the word for the work. With its state typed there is less doubt. */
function isTown({ place, coded, rest }: BareTown): boolean {
  const said = townWords.get(place);
  // "Corning" alone is the company as much as the city: the words find both.
  return Boolean(said) && (jobsIn.get(place) ?? 0) * (coded ? 10 : 1) > said!.titles + (rest ? 0 : said!.companies);
}
/** Counts what `isTown` needs for the city in a search, if there is one. In steps: it looks at every title. */
async function learnTown(q: string) {
  let place = '';
  readPlain(q, knownPlaces, (t) => ((place = t.place), false));
  if (!place || townWords.has(place)) return;
  const name = place.slice(0, -4).toLowerCase();
  const word = new RegExp(`\\b${name.replace(/[^a-z0-9 ]/g, '.')}\\b`, 'i');
  const list = jobs;
  const said = { titles: 0, companies: 0 };
  for (let from = 0; from < list.length; from += STEP) {
    await breatheIfDue();
    for (const j of list.slice(from, from + STEP)) {
      if (word.test(j.title)) said.titles++;
      if (j.company.toLowerCase().startsWith(name)) said.companies++;
    }
  }
  if (list === jobs) townWords.set(place, said);
}
/** "Warehouse jobs near me", with no place chosen: the words don't say where, and the page never asks the browser. */
const nearMe = () => (f.q && !f.exact && !f.places.length && !f.states.length ? readNearMe(f.q, knownPlaces) : null);
function renderPlain() {
  // "Near me": jobs from all over would only be in the way until the place is known.
  const asksWhere = Boolean(nearMe());
  document.body.toggleAttribute('data-asks-where', asksWhere);
  if (asksWhere) {
    if (!plainEl.querySelector('#near-me')) plainEl.innerHTML = `<form id="near-me" class="state-pick"><label for="near-me-in">Near where?</label> <input id="near-me-in" type="text" list="city-list" placeholder="City, state or ZIP code" autocomplete="off"> <button type="submit" class="btn solid sm">Show jobs</button> <button type="button" class="linkish" data-everywhere>Show jobs everywhere</button> <span id="near-me-msg" class="state-msg small" role="alert"></span></form>`;
    // The first visit's own "where?" box would ask the same thing twice.
    document.querySelector('#state-pick')?.setAttribute('hidden', '');
    enterSubmits(plainEl.querySelector('form')!, plainEl.querySelector('input')!);
    return;
  }
  const p = plainNow();
  if (!p) {
    plainEl.replaceChildren();
    const read = readFrom?.list === filtersToQuery(f);
    if (!read && slip?.q === f.q) {
      plainEl.innerHTML = `Showing “${esc(slip.q)}”. <button type="button" class="linkish" data-typed>Search “${esc(slip.typed)}” instead</button>`;
      return;
    }
    if (read) plainEl.innerHTML = `Reading “${esc(readFrom!.typed)}” as filters. <button type="button" class="linkish" data-words>Search the words instead</button>`;
    if (f.q && current.length <= (read ? 0 : FEW) && !newestIn && !elsewhereEl.firstChild) void offerRespell(f.q);
    return;
  }
  if (p.within && !cities) void readCitiesOnce().then((ok) => ok && renderPlain());
  const g = { ...f, ...p };
  const parts = [
    p.q && `“${p.q}”`,
    ...(p.workplaces ?? []).map((x) => WORKPLACE_LABELS[x]),
    ...(p.levels ?? []).map((x) => LEVEL_LABELS[x]),
    ...(p.kinds ?? []).map((x) => KIND_LABELS[x]),
    ...(p.places ?? []).map((x) => (p.within ? `Within ${p.within} miles of ${x}` : x)),
    ...(p.states ?? []).map((x) => STATE_NAMES[x] ?? x),
    p.payMin && (p.payMin === PAY_LISTED ? 'Lists pay' : `${payLabel(p.payMin)}+`),
    p.posted && POSTED_LABELS[p.posted],
    p.visa && 'Sponsors visas',
    p.noDegree && 'No degree needed',
    p.noExperience && 'No experience required',
    p.quickApply && 'Quick apply',
    p.willTrain && 'Will train',
    ...(p.shifts ?? []).map((x) => SHIFT_LABELS[x]),
    p.hiringNow && 'Hiring right away',
    ...(p.offers ?? []).map((x) => OFFER_LABELS[x]),
  ].filter(Boolean);
  const n = countOf(g);
  if (!n && !current.length && !newestIn) {
    // Its filters find nothing either: a slip is likelier than a sentence.
    plainEl.replaceChildren();
    if (!elsewhereEl.firstChild) void offerRespell(f.q);
    return;
  }
  plainEl.innerHTML = `Did you mean <button type="button" class="linkish" data-plain>${esc(parts.join(' · '))}</button> <span class="muted">(${fmt(n)} ${n === 1 ? 'job' : 'jobs'})</span>`;
}
function usePlain(typed = true) {
  const p = plainNow();
  if (!p) return;
  const before = withoutLastWords(f);
  const g = { ...before, ...p };
  readFrom = { typed: f.q, list: filtersToQuery(g), before };
  fromWords = { q: g.q, set: p, before };
  saveSearchWords(fromWords);
  f = g;
  apply(typed);
  // A link someone opened is not their own last search: only the address changes.
  if (!typed) history.replaceState(null, '', filtersToQuery(f));
  renderGroups(true);
}
/** "Part time jobs" as words finds only the titles that say so: when the filters are sure and find more, Enter uses them. */
async function plainIfBetter() {
  const q = f.q;
  // "Warehouse 75201": the ZIP code is a place, and the towns around it.
  const zip = f.exact ? null : zipIn(q);
  const at = zip && (await placeIn(zip.zip));
  if (f.q !== q) return;
  if (zip && at) {
    f = { ...f, ...at, q: isAnyJob(zip.rest) ? '' : zip.rest };
    apply(true);
    renderGroups(true);
    return plainIfBetter();
  }
  const near = nearMe();
  if (near) {
    // The place on the resume is where "me" is; with none, the page asks.
    const around = profile ? await placeFilters() : {};
    if (f.q !== q) return;
    if (around.places?.length || around.states?.length) {
      f = { ...f, ...near, ...around };
      apply(true);
      renderGroups(true);
    } else plainEl.querySelector<HTMLInputElement>('#near-me-in')?.focus();
    return;
  }
  await learnTown(q);
  if (f.q !== q) return;
  const p = plainNow();
  if (!p || q === asWords) {
    // "Jobs that pay weekly" is in no title; "pay weekly" is.
    const bare = !current.length && !f.exact ? withoutFiller(q) : '';
    if (bare && bare !== q && countOf({ ...f, q: bare })) {
      f = { ...f, q: bare };
      apply(true);
    } else renderPlain();
    return;
  }
  if (!current.length) return usePlain();
  // "Cashier texas" finds the same jobs either way, but as words it puts "Texas" in a title first.
  const byState = endsInState(q, p);
  if (!byState && !isSure(q, p)) return;
  if (p.within && !cities) await readCitiesOnce();
  if (f.q !== q) return;
  const n = countOf({ ...f, ...p });
  // As words "new york" is found in the whole state's jobs, Rochester's first: more, but not what was asked.
  const asCity = p.places?.includes('New York, NY') && n >= FEW;
  if (n > current.length || asCity || (p.states?.length && n >= current.length * 0.9)) return usePlain();
  renderPlain();
}
/** A search sent before every job was in, or before any was: read again once the rest are, since its filters may find more only then. */
let sentEarly = '';
/** The state is asked for once every job is in: until then a city typed may not be known as one. */
let askLater = false;
async function readAgain() {
  if (olderComing || !sentEarly || f.q !== sentEarly || pageNo) return;
  sentEarly = '';
  await plainIfBetter();
  if (askLater && f.q) askState();
  askLater = false;
}
plainEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = plainEl.querySelector<HTMLInputElement>('#near-me-in');
  const near = nearMe();
  if (!input || !near) return;
  const place = await placeIn(input.value.trim());
  if (!place) {
    plainEl.querySelector('#near-me-msg')!.textContent = input.value.trim() ? notFound(input.value.trim()) : 'Type a city or state.';
    input.focus();
    return;
  }
  setStateAsked();
  f = { ...f, ...near, ...place };
  apply(true);
  renderGroups(true);
  qEl.focus();
});
plainEl.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-words]') && readFrom) {
    f = readFrom.before;
    asWords = f.q;
    readFrom = null;
    apply(true);
    renderGroups(true);
    qEl.focus();
    return;
  }
  if ((e.target as HTMLElement).closest('[data-typed]') && slip) {
    asTyped = slip.typed;
    slip = null;
    f = { ...f, q: asTyped };
    apply(true);
    qEl.focus();
    return;
  }
  const near = (e.target as HTMLElement).closest('[data-everywhere]') ? nearMe() : null;
  if (near) {
    f = { ...f, ...near };
    apply(true);
    renderGroups(true);
    qEl.focus();
    return;
  }
  const fixed = (e.target as HTMLElement).closest('[data-respell]')?.textContent;
  if (fixed) {
    f = { ...f, q: fixed };
    apply(true);
    void plainIfBetter();
    return;
  }
  if (!(e.target as HTMLElement).closest('[data-plain]')) return;
  usePlain();
  qEl.focus();
});

/** A person with fewer jobs than this around their city sees a wider circle, and then the whole country. */
const ENOUGH_NEAR = 20;
/** The place on the resume page as filters, in the smallest circle that has enough jobs. */
async function placeFilters(): Promise<Partial<Filters>> {
  const p = profile!;
  const none = { places: [], within: 0, states: [], orRemote: false };
  if (p.states.length) return { ...none, states: [...p.states], orRemote: p.remoteOk };
  const state = Object.keys(STATE_NAMES).find((c) => STATE_NAMES[c] === stateNamed(p.near ?? ''));
  if (state) return { ...none, states: [state], orRemote: p.remoteOk };
  const zipped = zipIn(p.near ?? '')?.rest === '' ? await zipCity(p.near!) : null;
  const places = zipped ? [zipped] : busiest(placesFor(p.near ?? '', knownPlaces));
  if (!places.length || !(await readCitiesOnce())) return none;
  for (const within of MILES.filter((m) => m >= NEARBY)) {
    const around: Filters = { ...f, ...none, places, within };
    if (countOf(around) >= ENOUGH_NEAR) return { ...none, places, within, orRemote: p.remoteOk };
  }
  return none;
}

const mineEl = $<HTMLElement>('#mine');
function personalBanner() {
  if (!profile) return;
  document.body.classList.add('has-resume', 'for-you');
  const mine = [...new Set(profile.titles)].slice(0, 6);
  const wanted = titlesWanted(profile);
  // One job title alone can't be turned off, so there is nothing to press.
  const titles = mine.map((t) => (mine.length < 2 ? `<span>${esc(t)}</span>` : `<label class="opt"><input type="checkbox" data-title="${esc(t)}"${wanted.includes(t) ? ' checked' : ''}><span>${esc(t)}</span></label>`)).join('');
  mineEl.innerHTML = `<div class="my-titles" role="group" aria-label="Jobs you want more of"><h3>Ranked for your resume <a href="${base}resume/">Edit</a></h3>${titles}</div>`;
}
/** A box beside one of the resume's job titles turns it off or on for matching. The last one stays on. */
mineEl.addEventListener('change', async (e) => {
  e.stopPropagation(); // among the filters, but not one of them
  const title = (e.target as HTMLElement).closest<HTMLElement>('[data-title]')?.dataset.title;
  if (!title || !profile) return;
  if (!loaded || newestIn || rescoring) return personalBanner(); // too early: the box goes back to how it was
  const on = titlesWanted(profile).includes(title);
  const skip = on ? [...(profile.skip ?? []), title] : (profile.skip ?? []).filter((t) => t !== title);
  if (profile.titles.every((t) => skip.includes(t))) return personalBanner();
  rescoring = true;
  profile.skip = skip;
  // Another tab may have changed the rest of the profile since.
  saveProfile({ ...(getProfile() ?? profile), skip });
  personalBanner();
  document.querySelector<HTMLElement>(`[data-title="${CSS.escape(title)}"]`)?.focus({ preventScroll: true });
  myFields = fieldsOf(profile);
  matchCache.clear();
  for (let i = 0; i < jobs.length; i += STEP) {
    await breathe();
    for (const j of jobs.slice(i, i + STEP)) matchOf(j);
  }
  rescoring = false;
  apply(true);
});
let rescoring = false;

/** Jobs handled before the page gets a turn to scroll and react: a phone would otherwise freeze for seconds. */
const STEP = 2_000;
/** By message, not setTimeout, which makes every pause after the fifth wait 4 ms: a second or more over a long list. */
const turns: Array<() => void> = [];
const { port1, port2 } = new MessageChannel();
port1.onmessage = () => turns.shift()!();
let lastTurn = 0;
const breathe = () => new Promise<void>((r) => (turns.push(r), port2.postMessage(0))).then(() => void (lastTurn = performance.now()));
/** Between small pieces of work: a pause only when the page has had none for 30 ms. */
const breatheIfDue = async () => {
  if (performance.now() - lastTurn > 30) await breathe();
};

/**
 * Reads an index file in steps, scoring each job for the resume on the way when there is one. Someone waiting for a
 * search gets the jobs alone: the few it finds are asked about when shown, and `readyAll` asks about the rest after.
 */
async function decodeInSteps(file: IndexFile | PackedIndex): Promise<Job[]> {
  const out: Job[] = [];
  for (let from = 0; from < jobCount(file); from += STEP) {
    await breatheIfDue();
    const searching = Boolean(f.q);
    for (const j of decodeIndex(file, from, from + STEP)) {
      if (!searching) {
        matchOf(j);
        readyToList(j);
      }
      out.push(j);
    }
  }
  await breathe();
  return out;
}
/** The newest and the older jobs as one list, its search text read in steps when someone is searching: all at once froze a phone for seconds. */
async function oneList(newest: readonly Job[], older: readonly Job[]): Promise<Job[]> {
  for (;;) {
    const far = abroad;
    const all = [...newest, ...older, ...far];
    if (f.q) await readyForSearch(all);
    if (far === abroad) return all; // else "Everywhere" was picked meanwhile
  }
}
async function readyForSearch(all: readonly Job[]) {
  for (let from = 0; from < all.length; ) {
    from = readyToSearch(all, from);
    await breatheIfDue();
  }
}
/** What the next search or filter will ask of every job, worked out while the person reads the first results. */
async function readyAll() {
  const all = jobs;
  await counted;
  await readyForSearch(all);
  for (let from = 0; from < all.length && all === jobs; from += STEP) {
    await breatheIfDue();
    for (const j of all.slice(from, from + STEP)) {
      matchOf(j);
      readyToList(j);
    }
  }
  if (all === jobs && !startView) await makeStartView();
}

/** Jobs only outside the US, once asked for. */
let abroad: Job[] = [];

/** What the filters need to know about the jobs that are in: every city any of them lists, and the fields by size. */
async function learnJobs() {
  const all = jobs;
  const n = new Map<string, number>();
  const perField = new Map<string, number>();
  for (let from = 0; from < all.length; from += STEP) {
    await breatheIfDue();
    for (const j of all.slice(from, from + STEP)) {
      for (const p of [j.place, ...j.otherPlaces]) if (p) n.set(p, (n.get(p) ?? 0) + 1);
      perField.set(j.field, (perField.get(j.field) ?? 0) + 1);
    }
  }
  jobsIn = n;
  townWords.clear();
  knownPlaces = [...n.keys()].sort((a, b) => n.get(b)! - n.get(a)! || (a < b ? -1 : 1));
  // The 300 busiest cities are suggested; any other city still works when typed.
  document.getElementById('city-list')!.innerHTML = knownPlaces.slice(0, 300).map((p) => `<option value="${esc(p)}"></option>`).join('');
  fieldOrder = FIELDS.filter((x) => perField.has(x)).sort((a, b) => perField.get(b)! - perField.get(a)!);
}

/** The older jobs were left for later (see `savesData`): what brings them in, once. */
let bringOlder: (() => void) | null = null;
let olderComing = false;
const REFRESH_NOTE = `<span class="where"> among the newest jobs. Refresh to load older ones.</span>`;

/** The newest jobs alone, to put the older ones after. */
let newestJobs: Job[] = [];
/** The older jobs, asked for once; again only after a failure. */
let olderJobs: Promise<Job[] | null> | null = null;
/** A phone gets the older jobs in two parts (OLDER_PARTS); this is the first, or all of them elsewhere. */
let inParts = false;
const olderFile = () => (inParts ? OLDER_PARTS[0] : LIST_FILES[1]);
const readOlder = () => (olderJobs ??= readList(base, olderFile()).then(decodeInSteps).catch(() => ((olderJobs = null), null)));
/** What brings in the second part, while it is still out. */
let bringRest: (() => void) | null = null;
const PART_NOTE = `<span class="older-note"> from the last ${PART_DAYS / 7} weeks. <button type="button" class="linkish" id="all-jobs">Add older ones</button></span>`;
/** The first part is in: the second waits until a search finds few without it. */
function restWaits(have: readonly Job[]) {
  olderNote = PART_NOTE;
  bringRest = () => {
    bringRest = null;
    void addOlder(have, () => readList(base, OLDER_PARTS[1]).then(decodeInSteps).catch(() => null));
  };
}
/** Fewer than this from the last weeks: older ones are worth the download. */
const FEW_RECENT = 20;
/** Ads that go last don't count: 25 of them hid the four real data entry jobs from the month before. */
const fewRecent = () => {
  let n = 0;
  return !current.some((j) => !goesLast(j, f.q) && ++n >= FEW_RECENT);
};
const wantsRest = () => !isDefault() && (fewRecent() || f.posted === '30' || f.region === 'any');

/** Adds the older jobs to a list that started with only the newest, keeping the visitor's page. The caller shows the newest meanwhile. */
async function addOlder(have: readonly Job[] = newestJobs, read: () => Promise<Job[] | null> = readOlder) {
  const first = inParts && read === readOlder;
  olderNote = '<span class="older-note"> so far, loading older ones…</span>';
  olderComing = true;
  const more = await read();
  const all = more && (await oneList(have, more));
  olderNote = all ? '' : REFRESH_NOTE;
  olderComing = false;
  if (all && first) restWaits([...have, ...more]);
  if (all) jobs = all;
  await learnJobs();
  await breathe();
  await inSteps(searchInSteps(jobs, readControls()));
  const page = pageNo;
  f = readControls();
  // The view with nothing chosen was worked out from the newest jobs alone.
  if (all) {
    startView = null;
    if (isStartView()) await makeStartView();
  }
  apply(false);
  if (bringRest && (wantAll || wantsRest())) return void (bringRest(), apply(false));
  await readAgain();
  if (all) void readyAll();
  if (page) {
    pageNo = page;
    renderRows();
    pageToUrl();
  }
}

/** "Show all" was tapped: both parts, one after the other. */
let wantAll = false;
async function load() {
  if (!isDefault() || startNear || startPage) document.body.classList.remove('home', 'simple');
  syncControls();
  personalBanner();
  // The older jobs are ten times the newest: about 10 MB to download and a few hundred MB once read. A phone, or
  // any device that saves data, gets them at the first search or filter, or when asked, not just for opening the page.
  // Anyone who arrives with a search, a page number, a saved search or a resume gets the whole list, so counts are never short.
  const touchOnly = matchMedia(TOUCH_ONLY).matches;
  inParts = savesData(navigator as DeviceHints, touchOnly) && !getSearches().length && !startPage && !profile;
  const later = inParts && isDefault() && !resumed && !startNear;
  // Asked for at once, after the newest: a failure is dealt with when its turn comes.
  // On a phone only once the newest are on screen: the two downloads would share a slow connection.
  const askOlder = () => readList(base, olderFile(), { priority: 'low' }).catch(() => null);
  const early = later || touchOnly ? null : askOlder();
  try {
    const newest = await decodeInSteps(await readList(base, 'data/list.js', {}, askedEarly));
    jobs = newestJobs = newest;
    if (f.region === 'any') await loadIntl();
    if ((f.within && f.places.length) || getSearches().some((s) => /[?&]within=/.test(s.query))) await readCitiesOnce();
    await learnJobs();
    await breathe();
    await inSteps(searchInSteps(jobs, readControls()));
    guideBtn.hidden = false;
    quickStart.disabled = false;
    for (const b of pickLine.querySelectorAll('button')) b.disabled = false;
    newestIn = true;
    olderNote = '<span class="where"> so far, loading older ones…</span>';
    f = readControls(); // anything changed while the list was loading (already in the URL)
    if (startNear) f = { ...f, ...(await placeFilters()) };
    apply(false);
    document.body.dataset.newest = '1';

    const rest = later ? null : await (early ?? askOlder());
    const more = rest && (await decodeInSteps(rest));
    olderNote = more ? '' : later ? `<span class="older-note"> · newest only. <button type="button" class="linkish" id="all-jobs">Show all${usJobs ? ` ${fmt(usJobs)}` : ''}</button></span>` : REFRESH_NOTE;
    if (more && inParts) restWaits([...newest, ...more]);
    if (inParts)
      countEl.addEventListener('click', (e) => {
        const bring = bringOlder ?? bringRest;
        if (!(e.target as Element).closest('#all-jobs') || !bring) return;
        wantAll = true;
        bring();
        apply(false);
        countEl.focus({ preventScroll: true }); // the button is gone
      });
    if (later && !more) {
      bringOlder = () => {
        if (!bringOlder) return;
        bringOlder = null;
        void addOlder();
      };
      // A tap on the search box says a search is coming: the download runs while it is typed. Not for someone who saves data.
      if (!savesData(navigator as DeviceHints)) qEl.addEventListener('focus', () => bringOlder && void readOlder(), { once: true });
    }
    jobs = await oneList(newest, more ?? []);
    await learnJobs();
    await breathe();
  } catch {
    countEl.textContent = 'Couldn’t load the full job list. Showing the newest jobs; refresh to try again.';
    // Search and filters need the list: turn them off rather than show "no jobs match".
    for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('#search input, #search select, #search button, #filters input, #filters select, #filters button')) el.disabled = true;
    document.body.dataset.ready = 'error';
    for (const go of waiting.splice(0)) go();
    return;
  }
  if (isStartView()) await makeStartView();
  await inSteps(searchInSteps(jobs, readControls()));
  // Someone already using the newest jobs keeps their page and their place in the list.
  const page = loaded ? pageNo : 0;
  const link = loaded && document.activeElement?.closest<HTMLAnchorElement>('#rows a')?.href;
  newestIn = false;
  loaded = true;
  f = readControls();
  if (startNear && !touched) f = { ...f, ...(await placeFilters()) };
  startNear = false;
  apply(!touched && Boolean(resumed));
  if (bringRest && wantsRest()) {
    if (f.q) sentEarly = f.q;
    bringRest();
    apply(false);
  }
  // A link with a sentence in it ("?q=warehouse near Dallas") does what Enter does with the same words.
  if (!touched && !resumed && !sentEarly && !current.length) {
    await learnTown(f.q);
    usePlain(false);
  }
  // On a phone the older jobs wait for a search: one sent before the newest were in couldn't ask for them yet.
  if (sentEarly && bringOlder) {
    (bringOlder as () => void)();
    apply(false);
  }
  await readAgain();
  renderSearches();
  if (fromReminder && !touched) openReminder();
  if (page || (!touched && startPage)) {
    pageNo = page || startPage;
    renderRows();
    pageToUrl();
  }
  if (link) [...rowsEl.querySelectorAll('a')].find((a) => a.href === link)?.focus({ preventScroll: true });
  renderLeftOff();
  swipeTip();
  appTip();
  if (startPick) void pick(startPick);
  await breathe();
  await suggestTitles();
  await counted;
  document.body.dataset.ready = '1';
  await readyAll();
}

/** The most common job titles: the search box suggests from these as you type ("soft" → Software Engineer…). */
async function suggestTitles() {
  const t = new Map<string, number>();
  const all = jobs;
  for (let from = 0; from < all.length; ) {
    await breatheIfDue();
    from = readyToSearch(all, from);
  }
  let done = 0;
  for (const j of all) {
    if (++done % 5_000 === 0) await breathe();
    const title = j.title.replace(/\s*([(\[,]|\s[–—|-]\s).*$/, '').trim();
    if (title.length >= 3 && title.length <= 60) t.set(title, (t.get(title) ?? 0) + 1);
  }
  // Most titles are one job's own: putting those in order too froze a phone for a third of a second.
  const shared = [...t].filter(([, n]) => n >= 5);
  document.getElementById('title-list')!.innerHTML = (shared.length < 400 ? [...t] : shared).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 400).map(([x]) => `<option value="${esc(x)}"></option>`).join('');
}

/** Typed cities that are real: ones with jobs, or on the list of US cities. "Dalas, TX" is a slip, not a town with no jobs. */
const realCities = (found: string[]) => found.filter((p) => knownPlaces.includes(p) || !cities || spotOf(cities, p));
/** "Memphis" on its own is the one with the most jobs, as in the search box, not every town of that name: Memphis, IN is next to Louisville. `knownPlaces` is busiest first. */
const busiest = (found: string[]) => (found.length > 1 ? [knownPlaces.find((p) => found.includes(p)) ?? found[0]!] : found);

const notFound = (text: string) => `We couldn’t find “${text}”. Try a city with its state, like “Dallas, TX”, a ZIP code, or a state’s full name.`;
/** Which city a ZIP code is in: one file, the same for everyone, fetched when a ZIP code is typed, so the code is sent nowhere. */
let zips: Promise<CityFile> | null = null;
async function zipCity(text: string): Promise<string | null> {
  try {
    zips ??= fetchAgain(dataUrl(base, 'data/zips.js')).then((r) => (r.ok ? (r.json() as Promise<CityFile>) : Promise.reject(new Error(String(r.status)))));
    const at = cityOfZip(await zips, zipIn(text)!.zip);
    if (!at) return null;
    // Spelled as the listings do ("St. Louis"), when they name it.
    return knownPlaces.find((p) => p.endsWith(`, ${at[1]}`) && cityKey(p.slice(0, -4)) === at[0]) ?? placesFor(at.join(', '), knownPlaces)[0] ?? null;
  } catch {
    zips = null; // the next try asks again
    return null;
  }
}
/** The place a person typed: a ZIP code, a state's full name or code, then a city with the towns around it, then any part of a name that fits exactly one state ("tex"). */
async function placeIn(text: string): Promise<Partial<Filters> | null> {
  if (!text) return null;
  if (zipIn(text)?.rest === '') {
    const city = await zipCity(text);
    return city && (await readCitiesOnce()) ? { places: [city], within: NEARBY } : null;
  }
  const named = Object.entries(STATE_NAMES).find(([, n]) => n === stateNamed(text))?.[0];
  let places = named ? [] : placesFor(text, knownPlaces);
  if (places.length) {
    await readCitiesOnce();
    places = busiest(realCities(places));
  }
  const code = named ?? (!places.length && statesMatching(text).length === 1 ? statesMatching(text)[0] : undefined);
  return code ? { states: [code] } : places.length ? { places, within: NEARBY } : null;
}

/** Jobs the visitor opened last, to go back to: still listed, and not hidden or applied to since. Read from the list already here. */
function renderLeftOff() {
  const el = $<HTMLElement>('#left-off');
  if (!seen.size || (location.search && !resumed)) return;
  const tracked = getTracked();
  const last = [...seen].reverse().slice(0, 30);
  const byId = new Map(jobs.filter((j) => last.includes(j.id)).map((j) => [j.id, j]));
  const back = last.flatMap((id) => byId.get(id) ?? []).filter((j) => !hiddenJobs.has(j.id) && !hiddenCos.has(j.company) && (tracked[j.id]?.state ?? 'saved') === 'saved').slice(0, 3);
  if (!back.length) return;
  el.innerHTML = `<h3>Pick up where you left off</h3><ul>${back.map((j) => `<li><a href="${base}job/?id=${esc(j.id)}">${esc(j.title)} <span>${esc(j.company)}</span></a></li>`).join('')}</ul>`;
  el.hidden = false;
  showYou();
}

/** After the first search, when it names no place: ask where, once. A state, or a city with the towns around it. A phone shows its own picker for the list. */
/** A place in the filters, or in the words themselves ("nurse jobs in Texas", "Dallas"). */
function saysWhere(): boolean {
  const p = plainNow();
  const named = (g: Partial<Filters>) => Boolean(g.places?.length || g.states?.length || g.workplaces?.length);
  return named(f) || (p !== null && named(p)) || Boolean(nearMe() || stateNamed(f.q) || placesFor(f.q, knownPlaces).length);
}
let askedBefore = false;
function askState(anyway = false) {
  const box = document.querySelector<HTMLFormElement>('#state-pick');
  if (!box || (!anyway && (!box.hidden || stateAsked() || saysWhere()))) return;
  const input = box.querySelector<HTMLInputElement>('#state-pick-in')!;
  const msg = box.querySelector<HTMLElement>('#state-pick-msg')!;
  // The states are in the page already; the busiest cities join them now that the list is in.
  if (!askedBefore) document.getElementById('state-pick-list')!.insertAdjacentHTML('beforeend', knownPlaces.slice(0, 100).map((p) => `<option value="${esc(p)}"></option>`).join(''));
  // The city on their resume is filled in: one tap when it is the answer.
  if (!input.value && profile?.near) input.value = profile.near;
  box.hidden = false;
  renderNarrow();
  if (anyway) {
    box.scrollIntoView({ block: 'center' });
    input.focus({ preventScroll: true });
  }
  if (askedBefore) return; // its buttons already work
  askedBefore = true;
  const close = () => {
    setStateAsked();
    box.hidden = true;
  };
  box.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    const place = await placeIn(text);
    if (!place) {
      msg.textContent = text ? notFound(text) : 'Type a city or state, or press Not now.';
      input.focus();
      return;
    }
    f = { ...readControls(), ...place };
    close();
    apply(true);
  });
  enterSubmits(box, input);
  box.querySelector('#state-pick-skip')!.addEventListener('click', () => {
    close();
    renderNarrow();
  });
}

/** Type in the State filter to narrow its 51 boxes: "tex" shows Texas, "TX" too. Ticked states stay ticked while hidden. */
function setupStateFind() {
  const find = document.querySelector<HTMLInputElement>('#state-find');
  const msg = document.querySelector<HTMLElement>('#state-find-msg');
  if (!find || !msg) return;
  const rows = [...filtersEl.querySelectorAll<HTMLLabelElement>('#state-list label.opt')];
  const narrow = () => {
    const show = new Set(statesMatching(find.value));
    let n = 0;
    for (const row of rows) {
      const on = show.has(row.querySelector('input')!.value);
      row.hidden = !on;
      if (on) n++;
    }
    msg.textContent = !find.value.trim() ? '' : n ? `${n} ${n === 1 ? 'state' : 'states'} shown` : `No state matches “${find.value.trim()}”.`;
  };
  find.addEventListener('input', narrow);
  find.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // not a form submit; with one match left, Enter ticks it
    const only = rows.filter((r) => !r.hidden);
    if (only.length === 1) only[0]!.querySelector('input')!.click();
  });
}
setupStateFind();

/**
 * WebKit lets an open datalist swallow Enter (no keypress, so no implicit submit). Browsers that do submit natively do
 * so before the next tick; if none has by then, submit the value the input holds now.
 */
function enterSubmits(box: HTMLFormElement, input: HTMLInputElement) {
  let submitted = false;
  box.addEventListener('submit', () => (submitted = true), true);
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    submitted = false;
    setTimeout(() => {
      if (!submitted && !box.hidden && box.isConnected) box.requestSubmit();
    }, 0);
  });
}

enterSubmits(form, qEl);
let typing: number | undefined;
form.addEventListener('submit', (e) => {
  e.preventDefault();
  countStep('search');
  const teens = document.querySelector<HTMLAnchorElement>('a[href$="/teens/"]');
  const teen = teens && !qEl.form!.querySelector<HTMLInputElement>('#exact')?.checked && teenPage(qEl.value, knownPlaces, isTown);
  if (teen) {
    const p = new URLSearchParams({ ...(teen.age && { age: String(teen.age) }), ...(teen.state && { state: teen.state }) });
    location.assign(`${teens.href}${p.size ? `?${p}` : ''}`);
    return;
  }
  clearTimeout(typing);
  showTools();
  f = readSearch();
  if (isAnyJob(f.q)) f = { ...f, q: '' };
  apply(true);
  // "Full time", then "internship": what the last search left on hides nearly all of this one.
  if (fromWords && f.q !== fromWords.q && current.length <= FEW * 2) {
    const free = withoutLastWords(f, false);
    if (!current.length || countOf(free) > current.length * 20) {
      f = withoutLastWords(f);
      apply(true);
    }
  }
  // A sentence whose words find nothing, or less than the filters it plainly names, is read as filters.
  sentEarly = allIn() ? '' : f.q;
  if (loaded && !newestIn) void plainIfBetter().then(() => (olderComing ? (askLater = true) : f.q && askState()));
});
qEl.addEventListener('input', () => {
  clearTimeout(typing);
  if (simple()) return; // the first search waits for the button or Enter
  typing = window.setTimeout(() => {
    f = readSearch();
    apply(true);
  }, 250);
});
filtersEl.addEventListener('change', (e) => {
  // "Also show remote jobs" sits under both State and City: one setting, so keep the two boxes alike.
  const t = e.target as HTMLInputElement;
  if (t.name === 'seen') hideSeen = t.checked;
  if (t.name === 'applied') setHideApplied((hideApplied = t.checked));
  if (t.name === 'orRemote' || t.name === 'orRemoteState') for (const b of filtersEl.querySelectorAll<HTMLInputElement>('input[name=orRemote], input[name=orRemoteState]')) b.checked = t.checked;
  f = readControls();
  // "Remote jobs I can do from Texas" is about remote jobs: the two go on and off together.
  if (t.name === 'livein' && f.liveIn) f.workplaces = ['remote'];
  if (t.name === 'workplace' && !f.workplaces.includes('remote')) f.liveIn = '';
  apply(true);
});
sortEl.addEventListener('change', () => {
  f = readControls();
  apply(true);
});
exactEl.addEventListener('change', (e) => {
  e.stopPropagation(); // it sits in the filters; this handler is its only one
  f = readControls();
  apply(true);
});
regionEl.addEventListener('change', async (e) => {
  e.stopPropagation(); // in the filters too: the jobs abroad have to be read first
  f = readControls();
  if (f.region === 'any') await loadIntl();
  apply(true);
});
/** Jobs only outside the US: a separate file, fetched the first time "Everywhere" is picked. */
let intl: Promise<void> | null = null;
function loadIntl(): Promise<void> {
  intl ??= fetchAgain(dataUrl(base, 'data/index-intl.js'))
    .then((r) => (r.ok ? (r.json() as Promise<IndexFile>) : null))
    .then(async (file) => {
      if (file) {
        const more = await decodeInSteps(file);
        abroad = more;
        jobs = [...jobs, ...more];
      }
    })
    .catch(() => undefined);
  return intl;
}
function turnPage(by: number) {
  pageNo += by;
  renderRows();
  pageToUrl();
  // Back to the top of the list, with keyboard focus on its first role.
  countEl.scrollIntoView({ block: 'start' });
  rowsEl.querySelector<HTMLAnchorElement>('a')?.focus({ preventScroll: true });
}
prevBtn.addEventListener('click', () => turnPage(-1));
nextBtn.addEventListener('click', () => turnPage(1));
// Type any US city: "Dallas, Texas", "dallas tx", or just "Dallas".
const cityIn = $<HTMLInputElement>('#city-in');
const cityMsg = $<HTMLElement>('#city-msg');
async function addCity() {
  const text = cityIn.value.trim();
  if (!text) return;
  if (!loaded && !newestIn) {
    cityMsg.textContent = 'Still loading the job list. Try again in a moment.';
    return;
  }
  const zipped = zipIn(text)?.rest === '' ? await zipCity(text) : null;
  let found = zipped ? [zipped] : placesFor(text, knownPlaces);
  // A state on its own ("Texas", "tx"): every job there. (A city that shares the name, like New York, wins above.)
  const state = !found.length ? stateNamed(text) : '';
  if (state) found = [STATEWIDE(state)];
  if (!state && found.length) {
    await readCitiesOnce();
    found = busiest(realCities(found));
  }
  if (!found.length) {
    cityMsg.textContent = `We couldn’t find “${text}” as a US city. Add the state, like “Plano, Texas”, or type just a state, like “Texas”, for every job there.`;
    return;
  }
  // The first city typed starts with the towns around it, as most people would drive there; the box below changes that.
  const within = state ? f.within : f.places.length ? f.within : f.within || NEARBY;
  f = { ...readControls(), places: [...new Set([...f.places, ...found])], within };
  apply(true);
  cityIn.value = '';
  countsNow(); // the message below says how many jobs the city has
  const n = state || within ? current.length : found.reduce((s, p) => s + (lastCounts?.places.get(p) ?? 0), 0);
  cityMsg.textContent = n ? `Added ${found.join(' and ')}${within && cities && !state ? ` and places within ${within} miles` : ''}.` : `No jobs listed in ${found.join(' or ')} yet. Remote jobs may still fit: tick “Also show remote jobs”.`;
}
$('#city-btn').addEventListener('click', addCity);

// Companies the visitor never wants to see: typed here, or "Not this company" on a job.
const hideIn = $<HTMLInputElement>('#hide-in');
const hideMsg = $<HTMLElement>('#hide-msg');
const hiddenEl = $<HTMLElement>('#hidden-cos');
let companyNames: string[] = [];
const namesNow = () => (companyNames.length ? companyNames : loaded ? (companyNames = [...new Set(jobs.map((j) => j.company))]) : [...new Set(jobs.map((j) => j.company))]);
function drawHidden() {
  hiddenEl.innerHTML = [...hiddenCos].sort((a, b) => a.localeCompare(b)).map((c) => `<li><span>${esc(c)}</span> <button type="button" class="linkish" data-show="${esc(c)}" aria-label="Show ${esc(c)} again">Show again</button></li>`).join('');
}
/** Read again before writing, so a company hidden in another tab stays hidden. */
function hideCompany(name: string, on: boolean) {
  const all = getHiddenCompanies().filter((c) => c !== name);
  setHiddenCompanies(on ? [...all, name] : all);
  hiddenCos = new Set(on ? [...all, name] : all);
  apply(true);
}
function addHidden() {
  const text = hideIn.value.trim().toLowerCase();
  if (!text) return;
  const starts = namesNow().filter((c) => c.toLowerCase().startsWith(text));
  const name = starts.find((c) => c.toLowerCase() === text) ?? (starts.length === 1 ? starts[0] : undefined);
  if (!name) {
    hideMsg.textContent = starts.length ? `${fmt(starts.length)} companies start with that. Pick one from the list.` : 'No company here has that name.';
    return;
  }
  hideCompany(name, true);
  hideIn.value = '';
  hideMsg.textContent = `${name} is hidden.`;
}
hideIn.addEventListener('input', (e) => {
  e.stopPropagation();
  const text = hideIn.value.trim().toLowerCase();
  $('#hide-list').innerHTML = text.length < 2 ? '' : namesNow().filter((c) => c.toLowerCase().includes(text)).sort((a, b) => +b.toLowerCase().startsWith(text) - +a.toLowerCase().startsWith(text) || a.localeCompare(b)).slice(0, 12).map((c) => `<option value="${esc(c)}">`).join('');
});
hideIn.addEventListener('change', (e) => e.stopPropagation());
hideIn.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  addHidden();
});
$('#hide-btn').addEventListener('click', addHidden);
hiddenEl.addEventListener('click', (e) => {
  const name = (e.target as HTMLElement).closest<HTMLElement>('[data-show]')?.dataset.show;
  if (!name) return;
  hideCompany(name, false);
  hideMsg.textContent = `${name} is back in the list.`;
  hideIn.focus({ preventScroll: true });
});

// Type any role: "registered nurse" picks the listed "Registered Nurse"; anything else is matched in titles as typed.
const roleTop = $<HTMLElement>('#role-top');
const roleIn = $<HTMLInputElement>('#role-in');
const knownRoles = () => [...document.querySelectorAll<HTMLOptionElement>('#role-list option')].map((o) => o.value);
function addRole() {
  const text = roleIn.value.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!text) return;
  const role = knownRoles().find((r) => r.toLowerCase() === text.toLowerCase()) ?? (text === text.toLowerCase() ? text.replace(/(^|\s)([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) : text);
  f = { ...readControls(), roles: [...new Set([...f.roles, role])].slice(0, 10) };
  apply(true);
  roleIn.value = '';
}
$('#role-btn').addEventListener('click', addRole);
roleIn.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    addRole();
  }
});
roleIn.addEventListener('change', (e) => e.stopPropagation());

// Long groups show their first options; "Show all" opens the rest (and a picked hidden option shows anyway).
filtersEl.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button.more-btn');
  if (!b) return;
  const fs = b.closest('fieldset')!;
  const open = fs.classList.toggle('all');
  b.setAttribute('aria-expanded', String(open));
  b.textContent = open ? 'Show fewer' : `Show all ${fs.querySelectorAll('label.opt .n').length}`;
});
cityIn.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    void addCity();
  }
});
cityIn.addEventListener('change', (e) => e.stopPropagation());

// "Help me search": a few questions that set the filters.
let fieldOrder = FIELDS;
const guideBtn = $<HTMLButtonElement>('#guide-open');
const quickStart = $<HTMLButtonElement>('#quick-start');
const guideMe = () => {
  void readCitiesOnce();
  openGuide($<HTMLDialogElement>('#guide'), {
    start: f,
    fields: fieldOrder,
    mine: profile?.titles ?? [],
    near: profile?.near ?? '',
    place: placeIn,
    notFound,
    // As the list will read it: words that find nothing but plainly name filters ("work from home") count as those.
    count: (g) => {
      const n = countOf(g);
      const p = !n && g.q && !g.exact ? readPlain(g.q, knownPlaces) : null;
      return p ? countOf({ ...g, ...p }) : n;
    },
    done: (g) => {
      f = g;
      setStateAsked(); // one of the questions was where
      showTools();
      apply(true);
      for (const d of filtersEl.querySelectorAll<HTMLDetailsElement>('details.fgroup')) d.open = false;
      renderGroups(true);
      countEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      countEl.focus({ preventScroll: true });
      // "Part time cashier", typed as the job, holds a filter too.
      if (loaded && !newestIn) void plainIfBetter();
      if (pickAfter) void pick(pickAfter, true);
    },
  });
};
guideBtn.addEventListener('click', guideMe);
quickStart.addEventListener('click', guideMe);

// One tap on the home page starts a list: a kind of work, remote, entry level, or near a place asked for once.
document.querySelector('.start')!.addEventListener('click', (e) => {
  const { tap, work } = (e.target as HTMLElement).closest<HTMLElement>('[data-tap], [data-work]')?.dataset ?? {};
  const own = e as MouseEvent;
  if (!(tap || work) || own.metaKey || own.ctrlKey || own.shiftKey) return; // a new tab opens the link itself
  e.preventDefault();
  showTools();
  if (tap === 'near') return askState(true);
  f = { ...readControls(), ...(work ? { fields: [work as Field] } : tap === 'remote' ? { workplaces: ['remote'] } : { levels: ['entry'] }) };
  apply(true);
  countEl.scrollIntoView({ block: 'nearest' });
  countEl.focus({ preventScroll: true });
});
// "My 5 best jobs today" and "Swipe yes or no" (picks.ts). Both go by the search on the list, or by the resume and its place.
const pickLine = $<HTMLElement>('#pick-line');
const picksEl = $<HTMLDialogElement>('#picks');
// Its button sits in a menu that has closed since, so the keyboard goes back to the menu's own button.
picksEl.addEventListener('close', () => setTimeout(() => (document.activeElement ?? document.body) === document.body && $<HTMLElement>('[data-group=you] > summary').focus({ preventScroll: true })));
/** Opened from the questions: which of the two to go on to once they are answered. */
let pickAfter: PickMode | null = null;
let pickChanged = false;
async function pickPool(): Promise<PickPool | null> {
  if (!allIn()) await new Promise<void>((go) => waiting.push(go));
  if (document.body.dataset.ready === 'error') return null;
  const g: Filters = { ...f, ...(profile && isDefault() ? await placeFilters() : {}), sort: profile ? 'match' : f.sort };
  const same = filtersToQuery(g) === filtersToQuery(f);
  const { rows, more } = same ? folded : foldRepeats(sortJobs(jobsMatching(jobs, g, day).filter(notHidden), g, day, profile ? matchOf : undefined));
  const name = filtersToQuery({ ...g, sort: 'rel' }) === filtersToQuery(filtersFromQuery('')) ? '' : searchName(g);
  // Another resume, or other titles picked from it, makes another five.
  const mine = profile ? [...titlesWanted(profile), profile.skills.length, profile.years].join('|') : '';
  return { rows, more, key: `${filtersToQuery({ ...g, sort: 'rel' })} ${onlyNew ? 'new ' : ''}${mine}`, label: [profile ? 'For your resume' : 'From your search', name].filter(Boolean).join(' · ') };
}
async function pick(mode: PickMode, anyway = false) {
  const { openPicks } = await import('./picks.ts');
  pickAfter = null;
  await openPicks(mode, {
    dialog: picksEl,
    base,
    listDay: day,
    today: personsDay(day),
    score: profile ? matchOf : undefined,
    why: (j) => (profile ? whyFits(j, profile, myFields) : askedFor(j).length ? `Asks for ${askedFor(j).slice(0, 2).join(', ')}` : ''),
    ask: !anyway && !profile && isDefault() && !onlyNew,
    guide: () => {
      picksEl.close();
      guideMe();
      pickAfter = mode;
    },
    pool: pickPool,
    find: (id) => jobs.find((j) => j.id === id),
    opened: (j) => seen.has(j.id),
    state: (j) => {
      const at = getTracked()[j.id]?.state;
      return at ? (at === 'saved' ? 'saved' : 'moved') : hiddenJobs.has(j.id) ? 'hidden' : null;
    },
    save: (j, on) => ((pickChanged = true), keepJob(j, on)),
    hide: (ids, on) => {
      pickChanged = true;
      putAway(ids, on);
    },
  });
}
pickLine.addEventListener('click', (e) => {
  const mode = (e.target as HTMLElement).closest<HTMLElement>('[data-pick]')?.dataset.pick as PickMode | undefined;
  if (mode) void pick(mode);
});
// Closed without an answer: the next time the questions are opened, they are only questions.
$('#guide').addEventListener('close', () => (pickAfter = null));
picksEl.addEventListener('close', () => {
  if (/^#(?:five|swipe)$/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  if (!pickChanged) return;
  pickChanged = false;
  const page = pageNo;
  apply(false);
  if (page) {
    pageNo = page;
    renderRows();
  }
  if (savedIds().length) drawPicked();
});
/** Back from a job opened there, or a link to one of the two. */
const startPick = (/^#(five|swipe)$/.exec(location.hash)?.[1] ?? null) as PickMode | null;

// The quick tour, from its link or from "How it works" (/#tour).
const tourMe = async () => {
  const dialog = $<HTMLDialogElement>('#tour');
  (await import('./tour.ts')).openTour(dialog, base, Boolean(profile));
};
if (since !== null || profile || getSearches().length) $('.tour-line').hidden = true; // been here before
$('#tour-open').addEventListener('click', () => void tourMe());
if (location.hash === '#tour') {
  history.replaceState(null, '', location.pathname + location.search); // a reload doesn't open it again
  void tourMe();
}

// From the search box straight to the results, past the row of filters.
$('#to-jobs').addEventListener('click', (e) => {
  e.preventDefault(); // the address keeps the search, not "#count"
  countEl.scrollIntoView({ block: 'start' });
  countEl.focus({ preventScroll: true });
});

// The row of filters: one menu open at a time, closed by its button, "Show jobs", Escape, or a press or Tab anywhere else.
const menus = [...filtersEl.querySelectorAll<HTMLDetailsElement>('.fbtn')];
const closeMenus = (but?: Element | null) => {
  for (const d of menus) if (d !== but && d.open) d.open = false;
};
const menuOf = (t: EventTarget | null) => (t as Element | null)?.closest?.('.fbtn') ?? null;
document.addEventListener('click', (e) => {
  // A chip or box drawn anew by its own press is no longer on the page: that press was not outside.
  if ((e.target as Element).isConnected) closeMenus(menuOf(e.target));
});
document.addEventListener('focusin', (e) => closeMenus(menuOf(e.target)));
$('#fshade').addEventListener('click', () => closeMenus());
for (const d of menus) {
  const button = d.querySelector('summary')!;
  const box = d.querySelector<HTMLElement>('.fmenu')!;
  const shut = () => {
    d.open = false;
    button.focus({ preventScroll: true });
  };
  // Under its button, moved left as far as it takes to stay on the screen.
  const place = () => {
    box.style.left = '0';
    const over = box.getBoundingClientRect().right - (document.documentElement.clientWidth - 12);
    if (over > 0) box.style.left = `${-over}px`;
  };
  // Opened here rather than by the browser, so the menu is in its place before it is first drawn.
  button.addEventListener('click', (e) => {
    e.preventDefault();
    d.open = !d.open;
    if (d.open) place();
  });
  d.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !d.open) return;
    e.preventDefault();
    shut();
  });
  // "For you" holds links, not choices, so it has neither.
  d.querySelector('[data-done]')?.addEventListener('click', shut);
  d.querySelector('[data-clear]')?.addEventListener('click', () => {
    const key = d.dataset.group!;
    if (key === 'more') hideSeen = false;
    f = { ...readControls(), ...CLEAR[key]!() };
    // "Clear" turns itself off, which would drop the keyboard out of the menu.
    d.querySelector<HTMLElement>('[data-done]')!.focus({ preventScroll: true });
    apply(true);
  });
}

void load();
