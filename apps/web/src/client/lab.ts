/**
 * Mission control (/lab/): pick a job (a sample, a random live job, a link to a job on this site, or pasted
 * text) and a resume (a fictional person, or your own from /resume/), then watch twelve agents work. The
 * mission is computed at once by lab/mission.ts; this page replays its trace line by line, with real times.
 * The engine is loaded after the page paints, so the page itself stays small. Nothing typed here is stored
 * or sent anywhere.
 */
import { decodeIndex, esc, postedLabel, safeUrl, type IndexFile, type Job } from '../shared.ts';
import { PERSONAS, personaById, SAMPLE_JOBS } from '../lab/personas.ts';
import type { AgentRun, Engine, LabJob, LabPerson, Mission } from '../lab/mission.ts';
import { boardRef, idForRef } from '../lab/url.ts';
import { boot, getProfile, getResume, getTracked } from './local.ts';
import type { ResumeAdd } from '@applypilot/core/tailoring/resume-adds.ts';
/** Keyword placement helpers, loaded when first needed so the page script stays small. */
const adder = () => import('@applypilot/core/tailoring/resume-adds.ts');
import type { ModelCard } from '../lab/embed/card.ts';
import type { FromWorker, ToWorker } from './lab-worker.ts';
import { BOTS, arenaHtml, botSvg, pauseOffscreen, updateArena } from './arena.ts';

const { base, day, ext } = boot();
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const paceParam = Number(params.get('pace'));

type Detail = Job & { description: string; url: string };
type Source = 'sample' | 'live' | 'url' | 'paste' | 'saved';
const SOURCES: readonly Source[] = ['sample', 'live', 'url', 'paste', 'saved'];
const isSource = (v: unknown): v is Source => SOURCES.includes(v as Source);

const engine = () => import('@applypilot/core/onboard/setup.ts');

// ---------------------------------------------------------------- on-device model and worker

declare const __LAB_MODEL__: ModelCard | null;
const card: ModelCard | null = typeof __LAB_MODEL__ === 'undefined' ? null : __LAB_MODEL__;
const pct = (x: number) => `${Math.round(x * 100)}%`;

let worker: Worker | null = null;
const missionWorker = () => (worker ??= new Worker(`${base}assets/lab-worker.js${new URL(import.meta.url).search}`, { type: 'module' }));
let jobId = 0;

/** Runs a mission in the worker (model loading and embedding included); status lines arrive as it goes. */
function compute(job: LabJob, person: LabPerson, model: Engine | null, onStatus: (t: string, frac?: number) => void): Promise<{ mission: Mission; fellBack: boolean }> {
  const id = ++jobId;
  const w = missionWorker();
  return new Promise((resolve, reject) => {
    const onMessage = (e: MessageEvent<FromWorker>) => {
      const d = e.data;
      if (d.id !== id) return;
      if (d.type === 'status') return onStatus(d.text, d.frac);
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      if (d.type === 'done') resolve({ mission: d.mission, fellBack: d.fellBack });
      else reject(new Error(d.message));
    };
    const onError = () => {
      w.removeEventListener('message', onMessage);
      w.removeEventListener('error', onError);
      // A worker that failed (e.g. its module didn't load) is dropped, so the next run starts a fresh one.
      w.terminate();
      if (worker === w) worker = null;
      reject(new Error('worker failed'));
    };
    w.addEventListener('message', onMessage);
    w.addEventListener('error', onError);
    const msg: ToWorker = { type: 'run', id, base, job, person, today: day, model };
    w.postMessage(msg);
  });
}

/** Shows the model switch only when this build ships the model. */
function offerModel() {
  if (!card) return;
  $('#lab-model-box').hidden = false;
  $('#lab-model-size').textContent = `${Math.round(card.bytes / 1e6)} MB model + ${Math.round(card.runtimeBytes / 1e6)} MB engine, once`;
  // On by default (the page's evidence steps need it), except when the visitor asked to save data or is on a
  // very slow connection; ?model=0 or ?model=1 forces it.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const slow = !!conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? '');
  const q = params.get('model');
  $<HTMLInputElement>('#lab-model').checked = q === '1' || q === 'minilm' || q === 'nli' || (q !== '0' && !slow);
  if (card.nli) {
    $('#lab-nli-box').hidden = false;
    $('#lab-nli-size').textContent = `${Math.round(card.nli.bytes / 1e6)} MB`;
    // 172 MB for better suggestions: off unless the visitor turns it on (or ?model=nli).
    $<HTMLInputElement>('#lab-nli').checked = q === 'nli';
  }
}
/** The model the visitor chose: none, MiniLM, or the entailment model (which needs MiniLM for its shortlist). */
const modelChoice = (): Engine | null =>
  !card || !$<HTMLInputElement>('#lab-model').checked ? null : card.nli && $<HTMLInputElement>('#lab-nli').checked ? 'nli' : 'minilm';

// ---------------------------------------------------------------- inputs

/**
 * Keywords the person said they have, each placed where they used it (a line under a role or project, or the
 * skills list): added to the resume for the retry and always carried into the rewrite. Never saved.
 */
let adds: ResumeAdd[] = [];
/** Resume lines the person marked as Proof in "Your call": the rewrite always keeps them. */
const proven = new Set<string>();
/** What the last run included, so the rewrite button knows when to run again first. */
let ranWith = '';
const wants = () => JSON.stringify([adds, addedReqs, [...proven].sort()]);
let curMaster: LabPerson['master'] | null = null;
/** Requirement lines the person said they meet: each becomes its own "Added by you" line for the retry, never saved. */
let addedReqs: string[] = [];
let lastScore: number | null = null;
let fromScore: number | null = null;
const withAdded = async (p: LabPerson): Promise<LabPerson> => {
  const m = (await adder()).applyAdds(p.master, adds, 'mc');
  if (addedReqs.length) m.projects = [...m.projects, { id: 'added-by-you', name: 'Added by you', bullets: addedReqs.map((text, i) => ({ id: `r${i}`, text })) }];
  return { ...p, master: m };
};
async function personFor(choice: string): Promise<LabPerson | null> {
  const p = await basePerson(choice);
  if (!p) return null;
  const out = await withAdded(p);
  out.keep = [...adds.flatMap((a) => (a.where !== 'skills' && a.line?.trim() ? [a.line.trim()] : [])), ...proven];
  out.keepSkills = adds.filter((a) => a.where === 'skills').map((a) => a.kw);
  curMaster = out.master;
  ranWith = wants();
  return out;
}
async function basePerson(choice: string): Promise<LabPerson | null> {
  if (choice === 'mine') {
    const r = getResume();
    const p = getProfile();
    if (!r) return null;
    return { master: r.master, titles: p?.titles?.length ? p.titles : r.master.experience.map((e) => e.title), years: p?.years ?? 0, config: null, fictional: false, states: p?.states ?? [] };
  }
  const { configFromSetup } = await engine();
  const persona = personaById(choice);
  const config = configFromSetup(persona.setup);
  return { master: config.master, titles: persona.setup.targets.titles, years: persona.setup.experienceYears, config, fictional: true, states: [persona.setup.location.state] };
}

async function jobFile(id: string): Promise<Detail | null> {
  if (!/^[a-z0-9]{1,32}$/i.test(id)) return null;
  try {
    const res = await fetch(`${base}d/${id}.json`);
    return res.ok ? ((await res.json()) as Detail) : null;
  } catch {
    return null;
  }
}

const fromDetail = (d: Detail): LabJob => ({ id: d.id, title: d.title, company: d.company, description: d.description ?? '', location: d.location || (d.workplace === 'remote' ? 'Remote' : ''), workplace: d.workplace, posted: d.posted, url: safeUrl(d.url ?? '') });

let indexCache: Job[] | null = null;
async function liveIndex(): Promise<Job[]> {
  if (indexCache) return indexCache;
  const res = await fetch(`${base}data/index.json`);
  if (!res.ok) throw new Error('index');
  indexCache = decodeIndex((await res.json()) as IndexFile);
  return indexCache;
}

/** Fields for the fictional people only: a random job for your own resume is drawn from every job, so the job file fetched says nothing about you. */
const PERSONA_FIELD: Record<string, Job['field']> = { swe: 'software', data: 'data', rn: 'healthcare' };

async function resolveJob(personaChoice: string): Promise<LabJob | string> {
  const raw = $<HTMLInputElement>('input[name="src"]:checked')?.value;
  const mode: Source = isSource(raw) ? raw : 'sample';
  if (mode === 'sample') {
    const s = SAMPLE_JOBS.find((j) => j.persona === personaChoice) ?? SAMPLE_JOBS[0]!;
    return { id: s.id, title: s.title, company: s.company, description: s.description, location: s.location, workplace: s.workplace, posted: day, url: '' };
  }
  if (mode === 'live') {
    let jobs: Job[];
    try {
      jobs = await liveIndex();
    } catch {
      return 'The live job list could not be loaded. Try a sample job, or paste a posting.';
    }
    const field = PERSONA_FIELD[personaChoice];
    const all = jobs.filter((j) => j.country !== 'intl');
    const pool = field ? all.filter((j) => j.field === field && j.skills.length >= 3) : all;
    const from = pool.length ? pool : all;
    const pick = from[Math.floor(Math.random() * from.length)];
    const d = pick && (await jobFile(pick.id));
    return d ? fromDetail(d) : 'That job could not be opened. Press Launch again for another.';
  }
  if (mode === 'saved') {
    const id = $<HTMLSelectElement>('#lab-saved-job').value;
    if (!id) return 'No saved jobs yet. Save a few on the jobs list, then come back to compare them.';
    const d = await jobFile(id);
    return d ? fromDetail(d) : 'That saved job is no longer listed (it may have closed). Pick another one.';
  }
  if (mode === 'url') {
    const link = $<HTMLInputElement>('#lab-url').value.trim();
    const own = /\/job\/?\?(?:.*&)?id=([a-z0-9]+)/i.exec(link);
    const ref = boardRef(link);
    const id = own?.[1] ?? (ref ? idForRef(ref) : null);
    if (!id) return 'Paste a Greenhouse, Lever or Ashby job link, or a job link from this site.';
    const d = await jobFile(id);
    return d ? fromDetail(d) : 'That job isn’t in today’s index (it may be closed, or its company isn’t crawled yet). Paste its text instead; nothing is fetched from the employer.';
  }
  const text = $<HTMLTextAreaElement>('#lab-text').value.trim();
  if (text.length < 80) return 'Paste the whole posting (at least a few lines), including its requirements.';
  const title = $<HTMLInputElement>('#lab-title').value.trim() || text.split('\n').find((l) => l.trim())!.trim().slice(0, 90);
  const location = $<HTMLInputElement>('#lab-location').value.trim().slice(0, 120);
  return { id: 'pasted', title, company: $<HTMLInputElement>('#lab-company').value.trim() || 'the company', description: text.slice(0, 20000), location, workplace: /\bremote\b/i.test(`${text} ${location}`) ? 'remote' : 'onsite', posted: '', url: '' };
}

// ---------------------------------------------------------------- small views

const ICON: Record<string, string> = { think: '›', tool: 'ƒ', ok: '✓', warn: '!', gap: '−', stop: '■' };
const ms = (n: number) => (n < 1 ? '<1 ms' : `${n.toFixed(n < 10 ? 1 : 0)} ms`);
const sleep = (t: number) => new Promise((r) => setTimeout(r, t));
const signed = (x: number, d = 1) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(d)}`;
const plural = (n: number, w: string) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function rail(m: Mission, active: number) {
  $('#lab-rail').innerHTML = m.agents
    .map((a, i) => {
      const b = BOTS[a.id];
      const hp = i < active ? HP[a.status] : 100;
      return `<li class="agent ${i < active ? `done s-${a.status}` : i === active ? 'live' : 'idle'}" data-agent="${a.id}"${i === active ? ' aria-current="step"' : ''}${i < active ? ` tabindex="0" role="button" title="Show what ${esc(a.name)} found"` : ''}><span class="dot" aria-hidden="true"></span>${botSvg(b.hue, 'abot')}<span class="an"><span class="sr">${esc(a.name)}, </span>${b.code} <i class="jp" aria-hidden="true">${b.kanji}</i></span><span class="ar">${esc(b.what)}</span><span class="am">${i < active ? ms(a.ms) : i === active ? 'running' : ''}</span><span class="hp" aria-hidden="true"><i style="width:${hp}%"></i></span>${i < active ? `<span class="ah" title="${esc(a.headline)}">${esc(a.headline)}</span>` : ''}</li>`;
    })
    .join('');
  const radar = document.getElementById('lab-radar');
  if (radar?.firstElementChild) updateArena(radar, active, m.agents.length);
}
/** A bot's bar once its agent is done: full when it finished clean, lower when it raised a warning or stopped at a wall. */
const HP: Record<AgentRun['status'], number> = { ok: 100, warn: 66, stop: 40 };

function line(kind: string, text: string, agent: string) {
  const li = document.createElement('li');
  li.className = `tl k-${kind} cur`;
  li.innerHTML = `<span class="tg">${esc(agent)}</span><span class="ti" aria-hidden="true">${ICON[kind] ?? '›'}</span><span class="tt">${esc(text)}</span>`;
  const log = $('#lab-log');
  log.append(li);
  log.scrollTop = log.scrollHeight;
}

function ring(score: number, label: string) {
  const c = 2 * Math.PI * 42;
  return `<svg viewBox="0 0 100 100" class="ring" role="img" aria-label="${esc(label)}: ${score} out of 100"><circle cx="50" cy="50" r="42" class="rt"/><circle cx="50" cy="50" r="42" class="rv" style="stroke-dasharray:${((score / 100) * c).toFixed(1)} ${c.toFixed(1)}"/></svg>`;
}


/** Every page the optimizer scored (binned), its Pareto front, the production default and the pick. */
function pareto(m: Mission) {
  const o = m.optimum;
  if (!o) return '';
  const b0 = m.swarm.baseline.screen;
  const pick = m.critic.final.screen;
  const pts: Array<[number, number]> = [...o.cloud, ...o.front, [b0.ats, b0.manager], [pick.ats, pick.manager]];
  // Zoom to the pages that exist, on round 10% steps.
  const span = (v: number[]) => [Math.max(0, Math.floor(Math.min(...v) * 10 - 0.5) / 10), Math.min(1, Math.ceil(Math.max(...v) * 10 + 0.5) / 10)] as const;
  const [x0, x1] = span(pts.map((p) => p[0]));
  const [y0, y1] = span(pts.map((p) => p[1]));
  const L = 40, R = 292, T = 14, B = 160;
  const X = (a: number) => L + ((a - x0) / (x1 - x0 || 1)) * (R - L);
  const Y = (b: number) => B - ((b - y0) / (y1 - y0 || 1)) * (B - T);
  const ticks = (lo: number, hi: number) => Array.from({ length: Math.round((hi - lo) * 10) + 1 }, (_, k) => lo + k / 10);
  const f = (n: number) => n.toFixed(1);
  // The front as a staircase: from each page, right then down to the next (nothing beats it on both axes).
  const fr = [...o.front].sort((a, b) => a[0] - b[0]);
  const stair = fr.map(([a, b], k) => (k ? `H${f(X(a))}V${f(Y(b))}` : `M${f(X(a))},${f(Y(b))}`)).join('');
  const sx = X(pick.ats), sy = Y(pick.manager), bx = X(b0.ats), by = Y(b0.manager);
  const near = Math.hypot(sx - bx, sy - by) < 26;
  return `<svg viewBox="0 0 300 200" class="pareto" role="img" aria-label="${plural(o.searched, 'page')} scored; Pareto front of ${plural(o.front.length, 'page')}; the pick scores ${Math.round(pick.ats * 100)}% keywords and ${Math.round(pick.manager * 100)}% manager; the production default ${Math.round(b0.ats * 100)}% and ${Math.round(b0.manager * 100)}%">
${ticks(x0, x1).map((t) => `<line x1="${f(X(t))}" y1="${B}" x2="${f(X(t))}" y2="${T}" class="grid"/><text x="${f(X(t))}" y="${B + 12}" text-anchor="middle" class="tick">${Math.round(t * 100)}%</text>`).join('')}
${ticks(y0, y1).map((t) => `<line x1="${L}" y1="${f(Y(t))}" x2="${R}" y2="${f(Y(t))}" class="grid"/><text x="${L - 4}" y="${f(Y(t) + 3)}" text-anchor="end" class="tick">${Math.round(t * 100)}%</text>`).join('')}
<text x="${R}" y="196" text-anchor="end" class="lbl">keyword coverage →</text><text x="${L}" y="9" class="lbl">manager score ↑</text>
${o.cloud.map(([a, b]) => `<circle cx="${f(X(a))}" cy="${f(Y(b))}" r="1.8" class="pt"/>`).join('')}
<path class="front" d="${stair}"/>${fr.map(([a, b]) => `<circle cx="${f(X(a))}" cy="${f(Y(b))}" r="3" class="fp"/>`).join('')}
<circle cx="${f(bx)}" cy="${f(by)}" r="5" class="base"/><text x="${f(bx + 8)}" y="${f(by + (near ? 14 : 4))}" class="tag">default ${m.swarm.baseline.screen.total}</text>
<path class="star" transform="translate(${f(sx)} ${f(sy)})" d="M0,-8 2.3,-2.4 8,-2.4 3.4,1.2 5.1,7.4 0,3.8 -5.1,7.4 -3.4,1.2 -8,-2.4 -2.3,-2.4Z"/><text x="${f(sx + 10)}" y="${f(sy - 6)}" class="tag pick">pick ${pick.total}</text>
</svg>`;
}

/** The token pairs the model matched for a requirement's pairing (late interaction), when the model ran. */
const grounding = (m: Mission, i: number) => (m.ground[i]?.length ? `<span class="gr">${m.ground[i]!.map((g) => `<i>${esc(g.from)}</i>→<i>${esc(g.to)}</i>`).join(' ')}</span>` : '');

function heatmap(m: Mission) {
  const ev = m.evidence;
  const cols = [...new Set(ev.pairs.flatMap((p) => (p.unit === null ? [] : [p.unit])))].slice(0, 10);
  if (!ev.reqs.length || !cols.length) return '<p class="muted">The posting names no requirement lines to map.</p>';
  // Only the first few rows show (required lines first); the rest open with one button, so the panel stays short.
  const order = ev.reqs.map((_, i) => i).sort((a, b) => Number(ev.reqs[a]!.context !== 'required') - Number(ev.reqs[b]!.context !== 'required'));
  const shown = new Set(order.slice(0, HEAT_ROWS));
  const more = (i: number) => (shown.has(i) ? '' : ' more');
  const extra = ev.reqs.length - shown.size;
  // When the matcher's calls don't count (chance, or suggestions only), the colours are muted so they don't read as proof.
  return `<div class="heat-wrap${m.matcher.informative ? '' : m.matcher.ranks ? ' sugg' : ' off'}">${m.matcher.informative ? '' : `<p class="muted small">${m.matcher.ranks ? 'Shaded by topic similarity: suggestions, not proof.' : 'Word-overlap scores, shown for reference: no better than chance here, so not evidence.'}</p>`}<table class="heat"><caption class="sr">Similarity of each requirement (rows) to resume lines (numbered columns, listed below); outlined cells are the pairing.</caption>
<thead><tr><th scope="col">Posting asks</th>${cols.map((j, i) => `<th scope="col" class="hc" title="${esc(ev.units[j]!.text)}">${i + 1}</th>`).join('')}<th scope="col">Best evidence</th></tr></thead><tbody>
${order.map((i) => {
    const r = ev.reqs[i]!;
    const p = ev.pairs[i]!;
    return `<tr class="ctx-${r.context}${more(i)}"><th scope="row">${esc(cut(r.text, 70))}</th>${cols.map((j) => {
      const s = ev.sim[i]![j]!;
      return `<td class="hcell${p.unit === j ? (p.call === 'unsure' ? ' pick unsure' : ' pick') : ''}" style="--s:${s.toFixed(2)}" title="${s.toFixed(2)}" data-r="${i}" data-c="${j}" tabindex="0"><span class="sr">${s.toFixed(2)}</span></td>`;
    }).join('')}<td class="be">${p.unit !== null ? `${esc(cut(ev.units[p.unit]!.text, 64))} <span class="muted">${p.listed ? 'listed in skills' : p.sim.toFixed(2)}</span>${p.call === 'unsure' ? ' <span class="pill warn">unsure: yours to judge</span>' : ''}${grounding(m, i)}` : '<span class="ask">no evidence</span>'}</td></tr>`;
  }).join('')}
</tbody></table><p class="heat-pick muted small" aria-live="polite">Click any square to see which requirement and resume line it compares.</p></div>
<ol class="pairs" aria-label="Each requirement and its best evidence">${order.map((i) => {
    const r = ev.reqs[i]!;
    const p = ev.pairs[i]!;
    return `<li class="ctx-${r.context}${more(i)}"><span class="pq">${esc(cut(r.text, 90))}</span>${p.unit !== null ? `<span class="pa"><b class="${p.call}" style="--s:${p.sim.toFixed(2)}">${p.listed ? 'list' : p.sim.toFixed(2)}</b> ${esc(cut(ev.units[p.unit]!.text, 90))}${p.call === 'unsure' ? ' <span class="pill warn">unsure</span>' : ''}${grounding(m, i)}</span>` : '<span class="pa ask">no evidence</span>'}</li>`;
  }).join('')}</ol>
${extra > 0 ? `<button type="button" class="btn ghost small heat-all" aria-expanded="false" data-more="${extra}">Show all ${ev.reqs.length} requirements</button>` : ''}
<details class="heat-keyd"><summary>What columns 1–${cols.length} are</summary><ol class="heat-key">${cols.map((j) => `<li><span class="muted">${esc(ev.units[j]!.where)}:</span> ${esc(cut(ev.units[j]!.text, 90))}</li>`).join('')}</ol></details>`;
}
const HEAT_ROWS = 5;
/** The finished mission, for clicks on its panels. */
let lastMission: Mission | null = null;
/** Scroll to a section and mark it (and its jump link and bot) as the one picked. */
function focusSection(id: string, agent?: string) {
  const el = document.getElementById(id);
  if (!el) return;
  for (const x of document.querySelectorAll('.lab-p.picked, #lab-report.picked')) x.classList.remove('picked');
  void el.offsetWidth;
  el.classList.add('picked');
  for (const a of document.querySelectorAll<HTMLElement>('#lab-jump a')) a.classList.toggle('on', a.dataset.to === id);
  for (const li of document.querySelectorAll<HTMLElement>('#lab-rail .agent')) li.classList.toggle('sel', li.dataset.agent === agent);
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
}
function onRailPick(e: Event) {
  if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
  const li = (e.target as HTMLElement).closest<HTMLElement>('#lab-rail .agent.done');
  if (!li) return;
  e.preventDefault();
  const id = li.dataset.agent!;
  focusSection(document.getElementById(`panel-${id}`) ? `panel-${id}` : 'lab-report', id);
}
/** Click (or Enter on) a heatmap square: highlight its row and column and say in words what it compares. */
function onHeatPick(e: Event, m: Mission | null) {
  if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
  const td = (e.target as HTMLElement).closest<HTMLElement>('td.hcell');
  if (!td || !m) return;
  if (e instanceof KeyboardEvent) e.preventDefault();
  const table = td.closest('table')!;
  const r = Number(td.dataset.r);
  const c = Number(td.dataset.c);
  for (const el of table.querySelectorAll('.sel, .sel-row, .sel-col')) el.classList.remove('sel', 'sel-row', 'sel-col');
  td.classList.add('sel');
  td.closest('tr')!.classList.add('sel-row');
  for (const el of table.querySelectorAll<HTMLElement>(`td.hcell[data-c="${c}"]`)) el.classList.add('sel-col');
  const ev = m.evidence;
  const s = ev.sim[r]![c]!;
  const pair = ev.pairs[r]!;
  const chosen = pair.unit === c;
  const strength = s >= 0.75 ? 'close match' : s >= 0.5 ? 'partial match' : s >= 0.3 ? 'weak match' : 'unrelated';
  const kind = !chosen
    ? 'Not the line picked for this requirement.'
    : pair.call === 'unsure'
      ? 'Picked as the best line, but unsure: yours to judge.'
      : m.matcher.informative
        ? 'Picked as the proof for this requirement.'
        : 'Picked as the best line, as a suggestion only (not proof).';
  const out = table.parentElement!.querySelector<HTMLElement>('.heat-pick')!;
  out.classList.remove('muted');
  out.innerHTML = `<b>Selected:</b> “${esc(cut(ev.reqs[r]!.text, 90))}” vs resume line ${[...new Set(ev.pairs.flatMap((p) => (p.unit === null ? [] : [p.unit])))].slice(0, 10).indexOf(c) + 1}: “${esc(cut(ev.units[c]!.text, 90))}”. Similarity <b>${s.toFixed(2)}</b> (${strength}). ${kind}`;
}
function onHeatAll(e: Event) {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button.heat-all');
  if (!b) return;
  const open = b.getAttribute('aria-expanded') !== 'true';
  b.closest('.lab-p')!.classList.toggle('all', open);
  b.setAttribute('aria-expanded', String(open));
  b.textContent = open ? 'Show fewer' : `Show all ${b.closest('.lab-p')!.querySelectorAll('.heat tbody tr').length} requirements`;
}

/**
 * "Your call": the pairings the matcher left unsure, for the person to judge. Their answers change the count of proven
 * requirements on this page only; they are never sent anywhere and never change a score the agents computed.
 */
function judge(m: Mission) {
  if (!m.coverage || !m.unsure.length) return '';
  const ev = m.evidence;
  const yesN = m.unsure.filter((r) => proven.has(ev.units[ev.pairs[r]!.unit!]!.text)).length;
  return `<div class="judge" data-met="${m.coverage.met}" data-total="${m.coverage.total}"><h4>Your call</h4><div class="wd-tip"><img class="wd-mini" src="${base}waddles.svg" alt="" width="44" height="52"><p class="small"><span class="sr-only">Choco says: </span>Is each line proof of the requirement? Only your answers count.</p></div>
<ul>${m.unsure.map((r) => {
    const p = ev.pairs[r]!;
    return `<li data-line="${esc(ev.units[p.unit!]!.text)}"><span class="pq">${esc(cut(ev.reqs[r]!.text, 80))}</span><span class="pa">${esc(cut(ev.units[p.unit!]!.text, 90))}</span><span class="jb" role="group" aria-label="Is this proof?"><button type="button" class="btn ghost small" data-judge="yes" aria-pressed="${proven.has(ev.units[p.unit!]!.text)}">Proof</button><button type="button" class="btn ghost small" data-judge="no" aria-pressed="false">Not proof</button></span></li>`;
  }).join('')}</ul><p class="judged" aria-live="polite">${judgedText(m.coverage.met, yesN, m.unsure.length - yesN, m.coverage.total)}</p></div>`;
}
const judgedText = (met: number, yes: number, left: number, total: number) =>
  `Proven: <strong>${met + yes}/${total}</strong> requirements${yes ? ` (${yes} on your word)` : ''}${left ? ` · ${left} still yours to judge` : ''}.`;
function onJudge(e: Event) {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-judge]');
  if (!b) return;
  const li = b.closest('li')!;
  const on = b.getAttribute('aria-pressed') !== 'true';
  for (const x of li.querySelectorAll('button[data-judge]')) x.setAttribute('aria-pressed', 'false');
  b.setAttribute('aria-pressed', String(on));
  if (on) kunai(b);
  // Proof means this line answers the requirement: the rewrite keeps it.
  const line = (li as HTMLElement).dataset.line;
  if (line) {
    if (on && b.dataset.judge === 'yes') proven.add(line);
    else proven.delete(line);
  }
  const box = b.closest<HTMLElement>('.judge')!;
  const all = [...box.querySelectorAll('li')];
  const yes = all.filter((x) => x.querySelector('[data-judge="yes"][aria-pressed="true"]')).length;
  const left = all.filter((x) => !x.querySelector('[aria-pressed="true"]')).length;
  box.querySelector('.judged')!.innerHTML = judgedText(Number(box.dataset.met), yes, left, Number(box.dataset.total));
}

/** A kunai flies in and sticks into the picked button (green for Proof, red for Not proof), with a spark. Once per click. */
function kunai(b: HTMLButtonElement) {
  if (reduced) return;
  const c = b.dataset.judge === 'yes' ? '#34d399' : '#fb7185';
  b.insertAdjacentHTML('beforeend', `<svg class="kunai" viewBox="0 0 44 14" aria-hidden="true"><path d="M0 7l14-6v12z" fill="${c}"/><rect x="14" y="5.5" width="20" height="3" fill="#cbd5e1"/><circle cx="38" cy="7" r="4" fill="none" stroke="#cbd5e1" stroke-width="2"/></svg><i class="kspark" aria-hidden="true" style="--c:${c}"></i>`);
  const added = [...b.querySelectorAll('.kunai, .kspark')];
  setTimeout(() => added.forEach((x) => x.remove()), 1300);
}

function interval(ci: { mean: number; lo: number; hi: number }) {
  const span = Math.max(4, Math.abs(ci.lo), Math.abs(ci.hi)) * 1.25;
  const X = (v: number) => (150 + (v / span) * 135).toFixed(1);
  return `<svg viewBox="0 0 300 50" class="ci" role="img" aria-label="Evidence lift ${signed(ci.mean)} points, 95% interval ${signed(ci.lo)} to ${signed(ci.hi)}">
<line x1="10" y1="26" x2="290" y2="26" class="ax"/><line x1="150" y1="12" x2="150" y2="40" class="zero"/>
<line x1="${X(ci.lo)}" y1="26" x2="${X(ci.hi)}" y2="26" class="band"/><circle cx="${X(ci.mean)}" cy="26" r="5" class="mean"/>
<text x="150" y="49" text-anchor="middle" class="lbl">0</text><text x="${X(ci.lo)}" y="12" text-anchor="middle" class="lbl">${signed(ci.lo)}</text><text x="${X(ci.hi)}" y="12" text-anchor="middle" class="lbl">${signed(ci.hi)}</text></svg>`;
}

/** 1.31 → "About 31% more likely than a typical application to get an interview." */
function oddsSentence(odds: number): string {
  const pctDiff = Math.round(Math.abs(odds - 1) * 100);
  const how = pctDiff < 5 ? 'About as likely as a typical application' : odds > 1 ? `About <b>${pctDiff}% more likely</b> than a typical application` : `About <b>${pctDiff}% less likely</b> than a typical application`;
  return `${how} to get an interview. 1.00× is typical; 1.50× and up is strong, under 0.80× is weak.`;
}
/** A 0.25×–4× scale (log), with the weak / okay / strong bands and this job's marker. */
function oddsGauge(odds: number): string {
  const X = (v: number) => 10 + ((Math.log(Math.min(4, Math.max(0.25, v))) - Math.log(0.25)) / (Math.log(4) - Math.log(0.25))) * 280;
  const f = (n: number) => X(n).toFixed(1);
  return `<svg viewBox="0 0 300 46" class="odds-gauge" role="img" overflow="visible" aria-label="${odds.toFixed(2)} times a typical application, on a scale from 0.25 to 4">
<rect x="${f(0.25)}" y="14" width="${(X(0.8) - X(0.25)).toFixed(1)}" height="10" class="og-weak"/><rect x="${f(0.8)}" y="14" width="${(X(1.5) - X(0.8)).toFixed(1)}" height="10" class="og-okay"/><rect x="${f(1.5)}" y="14" width="${(X(4) - X(1.5)).toFixed(1)}" height="10" class="og-strong"/>
<line x1="${f(1)}" y1="10" x2="${f(1)}" y2="28" class="og-typ"/><text x="${f(1)}" y="40" text-anchor="middle" class="og-l">typical</text>
<text x="${f(0.4)}" y="40" text-anchor="middle" class="og-l">weak</text><text x="${f(2.6)}" y="40" text-anchor="middle" class="og-l">strong</text>
<path d="M${f(odds)},14 l-4,-5 h8z" class="og-me"/><text x="${f(odds)}" y="7" text-anchor="middle" class="og-v">${odds.toFixed(2)}×</text></svg>`;
}
/** What the person could change, from the factors that pull the odds down (and must-haves the resume doesn't show). */
function oddsChanges(m: Mission): string[] {
  const o = m.odds;
  if (!o || o.kind !== 'ranked') return [];
  const miss = m.asked.filter((a) => !a.have && a.context === 'required').map((a) => a.skill);
  const out: string[] = [];
  if (miss.length) out.push(`Show the must-have${miss.length === 1 ? '' : 's'} you really have: <b>${miss.slice(0, 4).map(esc).join(', ')}</b>. Tap a skill under Skill keywords to add it, then run again. Never add one you haven't used.`);
  for (const r of [...o.reasons].filter((x) => x.multiplier < 1).sort((a, b) => a.multiplier - b.multiplier)) {
    const lose = `<span class="fx">×${r.multiplier.toFixed(2)}</span>`;
    const tip: Partial<Record<typeof r.factor, string>> = {
      mustHaves: miss.length ? '' : 'The resume misses some must-haves. Add the ones you really have, word for word as the posting says them.',
      seniority: /intern|senior_title/.test(r.level) ? 'The title is a different level from your experience. A role one level closer to yours will rank higher.' : 'It asks for more years than your resume shows. Check every relevant role and its dates are on the resume, or aim one level down.',
      freshness: 'The posting is getting old. Apply today, or favour postings from the last few days.',
      repeats: 'The company lists this role many times. A referral or a note to the hiring manager helps more than one more application.',
      workplace: 'Remote roles draw far more applicants. Apply early, or look at hybrid and on-site roles you could do too.',
      wording: 'The posting is vague. Check the company’s own careers page before you spend time on it.',
      warmPath: 'You have no contact there. A referral is the single biggest lift: ask someone who works there.',
    };
    const t = tip[r.factor];
    if (t) out.push(`${lose} ${esc(r.text)}. ${t}`);
  }
  return out;
}

const PANELS: Partial<Record<AgentRun['id'], (m: Mission) => string>> = {
  skills: (m) => `<h3>Skill keywords</h3><div class="fitrow"><div class="ringbox">${ring(m.fit.skillScore, 'Skill keywords')}<span>${m.fit.skillScore}</span></div><div><p class="big">${m.fit.skillScore}<small>/100</small></p><p class="muted small">${m.fit.matched.length} of ${m.asked.length} asked skills on the resume</p></div></div>
<ul class="chips">${m.asked.map((s) => `<li class="chip ${s.have ? 'have' : 'miss'} c-${s.context}" title="${s.context}, weight ${s.weight}">${s.have ? '✓' : '·'} ${esc(s.skill)}</li>`).join('')}</ul>
${m.fit.gaps.length ? `<ul class="gaps">${m.fit.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}`,
  odds: (m) => {
    const o = m.odds;
    const walls = m.checks.length
      ? `<ul class="gaps">${m.checks.map((c) => `<li><strong>${esc(c.title)}</strong><q>${esc(c.evidence)}</q>${c.you ? `<span class="muted"> ${esc(c.you)}</span>` : ''}</li>`).join('')}</ul>`
      : '<p class="okline small">No deal-breakers: no clearance, citizenship, sponsorship, degree-only or spam wording.</p>';
    if (!o) return `<h3>Risk and odds</h3>${walls}<p class="muted">Interview odds need your work-authorization answers, which a resume doesn’t state, so they are skipped rather than guessed.</p>`;
    if (o.kind === 'excluded') return `<h3>Risk and odds</h3>${walls}<p class="stopline">Excluded: ${o.walls.map((w) => esc(w.text || w.id)).join('; ')}</p>`;
    const changes = oddsChanges(m);
    return `<h3>Risk and odds</h3>${walls}<p class="big">${o.odds.toFixed(2)}×<small> a typical application · ${esc(o.tier)}</small></p>
<p class="odds-say">${oddsSentence(o.odds)}</p>${oddsGauge(o.odds)}
<h4 class="odds-h">What would raise it</h4>${changes.length ? `<ol class="odds-fix">${changes.map((c) => `<li>${c}</li>`).join('')}</ol>` : '<p class="okline small">Nothing to change: every factor is typical or better. Apply while it’s fresh.</p>'}
<details class="mc-more"><summary>How ${o.odds.toFixed(2)}× is worked out</summary><p class="muted small">Start at 1.00× (a typical application), then multiply by each factor below.</p>
<ul class="factors">${o.reasons.map((r) => `<li class="e-${r.effect}"><span class="fx">×${r.multiplier.toFixed(2)}</span><span>${esc(r.text)}</span><span class="basis b-${r.basis}">${r.basis}</span></li>`).join('')}</ul>
<p class="muted small">Each multiplier is a labelled prior (“guess”, or “observed” in public data) until a person’s own outcomes tune it. It is a comparison, not a promise of an interview.</p></details>`;
  },
  evidence: (m) => `<h3>Evidence matrix <span class="pill">${m.engine === 'nli' ? 'DeBERTa NLI on this device' : m.matcher.mode === 'semantic' ? 'MiniLM on this device' : 'lexical'}</span></h3><p class="muted small">Each requirement line against each resume line${m.matcher.mode === 'semantic' ? ' (a neural sentence model running in this tab: whole-sentence and word-by-word similarity, turned into a probability by a model trained and cross-validated on a labelled set; the words it matched are shown under each pairing)' : ' (character-trigram TF-IDF, word overlap, skill links)'}, then paired one-to-one by the Hungarian algorithm so one line can’t claim everything. Years are checked against the role dates. The optimizer never sees this score.</p>${heatmap(m)}${m.unsure.length ? '<p class="muted small"><a href="#lab-act">Your call</a> on the unsure pairings is at the top, under the report.</p>' : ''}<details class="mc-more"><summary>Model card: how the matcher was tested</summary>${modelCard(m)}</details>`,
  swarm: (m) => {
    const s = m.swarm;
    const rows = [...s.candidates].sort((a, b) => b.wins - a.wins || b.screen.total - a.screen.total);
    const top = Math.max(1, ...rows.map((c) => c.screen.total));
    return `<h3>Strategy swarm</h3><p class="muted small">5 ways to build the page, scored by 3 simulated screeners.</p>
<table class="board-t swarm-t"><thead><tr><th scope="col">Strategy</th><th scope="col">Score</th><th scope="col">Wins</th></tr></thead><tbody>
${rows.map((c) => `<tr class="${c.id === s.champion ? 'champ' : ''}"><th scope="row" title="${esc(c.idea)}">${esc(c.name)}${c.id === s.champion ? ' <span class="pill ok">winner</span>' : ''}</th><td>${c.valid ? `<span class="sbar"><i style="width:${Math.round((100 * c.screen.total) / top)}%"></i></span><span class="num">${c.screen.total}</span>` : '<span class="muted">didn’t fit</span>'}</td><td class="num">${c.wins}</td></tr>`).join('')}
</tbody></table><details class="mc-more"><summary>How it’s scored</summary><p class="muted small">${s.votes} head-to-head votes from three deterministic screeners: a keyword screen, a hiring manager who wants on-topic results, and a six-second skim. They are not people and promise no outcome.</p></details>`;
  },
  optimizer: (m) => {
    const o = m.optimum;
    if (!o) return '<h3>Exact optimizer</h3><p class="muted">No page fit the length budget, so the champion strategy stands.</p>';
    return `<h3>Exact optimizer <span class="pill ok">${o.complete ? 'exact optimum' : 'best of strongest lines'}</span></h3>
<div class="opt"><div>${pareto(m)}</div><div class="opt-k"><p class="big">${plural(o.searched, 'page')}</p><p class="muted small">scored in ${ms(m.agents.find((a) => a.id === 'optimizer')!.ms)}: every subset of every role’s lines, every lead line, every approved summary${o.complete ? '' : ' (each role first cut to its strongest lines)'}.</p>
<p><span class="big">${o.screen.total}</span><small class="muted"> vs production default ${m.swarm.baseline.screen.total}${m.critic.final.screen.total !== o.screen.total ? ` · ${m.critic.final.screen.total} after the critic restored must-have proof` : ''}</small></p><p class="muted small"><span class="key-star">★</span> the pick · <span class="key-base">●</span> the production default · line: the Pareto front (${plural(o.front.length, 'page')})</p></div></div>`;
  },
  critic: (m) => {
    const c = m.critic;
    if (!c.usable) return `<h3>Critic <span class="pill warn">${m.matcher.ranks ? 'standing down' : 'needs the model'}</span></h3><p>${m.matcher.ranks ? 'The on-device model ranks lines by topic, but held out its “met” calls cite the right line too rarely to decide what counts as proof. So the critic asks for no proof and claims no lift; your confirmations in the evidence panel are what count.' : 'Word overlap alone is no better than chance at telling proof from look-alikes, so the critic asks for no proof and claims no lift. Turn on the on-device model to see suggested proofs.'}</p><p class="small"><strong>Robustness:</strong> the optimizer’s page beats or ties all five strategies under <strong>${pct(c.robust)}</strong> of 1,000 random weightings of the three screeners.</p>`;
    const restored = c.rounds.filter((r) => r.accepted).length;
    const lead = `The optimizer’s page scored ${signed(c.ciOptimizer.mean)} evidence points against the default${restored ? `; after the critic restored ${plural(restored, 'must-have proof')}, the final page scores ${signed(c.ci.mean)}` : ''}.`;
    return `<h3>Critic <span class="pill">evidence judge</span></h3><p class="lead">${lead}</p>
<p class="muted small">Scores pages with the evidence matrix. The optimizer never saw it (though both reward the posting’s skills), so its page’s lift (${signed(c.ciOptimizer.mean)}, 95% bootstrap range ${signed(c.ciOptimizer.lo)} to ${signed(c.ciOptimizer.hi)}) is an independent check, not a held-out test. The critic then uses the matrix on purpose to fill must-have gaps, so the final number below is a measured gain. The range comes from 1,000 resamples of this posting’s requirement lines: it shows how much the result depends on which lines the posting happened to list, not how often the matcher is wrong (that is in the model card).</p>
<div class="crit"><div><p class="big ${c.ci.lo > 0 ? 'up' : ''}">${signed(c.ci.mean)}<small> points vs the production default</small></p>${interval(c.ci)}<p class="muted small">95% bootstrap range ${signed(c.ci.lo)} to ${signed(c.ci.hi)}: ${c.ci.lo > 0 ? 'a real gain' : c.ci.hi < 0 ? 'a loss, reported as is' : 'within noise, reported as is'}.</p></div>
<div>${c.rounds.length ? `<ol class="moves">${c.rounds.map((r) => `<li class="${r.accepted ? 'acc' : 'rej'}">${r.accepted ? 'Accepted' : 'Rejected'}: “${esc(cut(r.ask, 80))}” → asked for “${esc(cut(r.line, 80))}” (evidence ${r.heldBefore}→${r.heldAfter}${r.screenCost === null ? '' : `, screeners ${r.screenCost > 0 ? '−' : '+'}${Math.abs(r.screenCost)}`})</li>`).join('')}</ol>` : '<p class="okline small">Every must-have the resume can answer is answered on the page.</p>'}
<p class="small"><strong>Robustness:</strong> the optimizer’s page beats or ties all five strategies under <strong>${pct(c.robust)}</strong> of 1,000 random weightings of the three screeners (it is tuned to one weighting, so this shows how much that choice matters).</p>
${c.loadBearing.length ? `<p class="small"><strong>Load-bearing lines</strong> (remove one and a requirement loses its proof):</p><ul class="gaps lb">${c.loadBearing.map((l) => `<li>“${esc(cut(l.line, 70))}” holds up “${esc(cut(l.req, 50))}” <span class="muted">(−${l.drop})</span></li>`).join('')}</ul>` : ''}
${c.gaps.length ? `<p class="small"><strong>Not on the resume at all</strong> (nothing is invented; these are yours to address):</p><ul class="gaps">${c.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}</div></div>`;
  },
  proof: (m) => `<h3>Resume rewrite <span class="pill ${m.violations.length ? 'bad' : 'ok'}">${m.violations.length ? 'refused' : 'validator passed'}</span></h3><p class="muted small">${plural(m.provenance.length, 'line')} picked and ordered for this job from your own resume. Every line is yours, word for word; nothing is invented.</p>
${m.final.skills.length ? `<p class="small rw-skills"><strong>Skills:</strong> ${m.final.skills.flatMap((g) => g.items).map(esc).join(', ')}</p>` : ''}
<ol class="prov">${m.provenance.map((p) => `<li class="${p.ok ? '' : 'bad'}"><span class="pw">${esc(p.where)}</span><span class="pt">${esc(p.text)}</span><span class="ps">${p.ok ? '✓' : '✕'} ${esc(p.source)}</span></li>`).join('')}</ol>
<div class="dl"><button class="btn solid" type="button" id="lab-pdf">Download resume (PDF)</button><span class="muted small" id="lab-pdf-note" role="status">Saves as ${esc(resumeName(m.final.contact.name))}</span></div>`,
  writer: (m) => `<h3>Cover letter</h3><pre class="lab-letter">${esc(m.letter.text)}</pre>${m.letter.tone.length ? `<p class="muted small">Tone hints: ${m.letter.tone.map(esc).join('; ')}</p>` : '<p class="okline small">Tone check: nothing machine-sounding.</p>'}`,
  pilot: (m) => `<h3>Form pilot <span class="pill">dry run · mock form</span></h3>
<table class="form-t"><tbody>${m.form.map((r) => `<tr class="o-${r.outcome}"><th scope="row">${esc(r.label)}${r.required ? ' <span aria-label="required">*</span>' : ''}</th><td>${r.outcome === 'filled' ? esc(cut(r.value, 70)) : r.outcome === 'asks-you' ? '<span class="ask">Left for you</span>' : '<span class="muted">Skipped</span>'}<span class="muted small">${esc(r.why)}</span></td></tr>`).join('')}</tbody></table>
<p class="wall"><button class="btn" type="button" disabled aria-describedby="wall-why">Submit</button><span id="wall-why">Blocked. Nothing is ever sent from this page; a real submission needs the person.</span></p>`,
};

/** Reliability diagram: predicted probability (x) against how often it was right (y), out of fold. */
function relPlot(m: Mission): string {
  const W = 160, P = 18;
  const x = (v: number) => P + v * (W - 2 * P);
  const y = (v: number) => W - P - v * (W - 2 * P);
  const dots = m.matcher.reliability.map((b) => `<circle cx="${x(b.p).toFixed(1)}" cy="${y(b.rate).toFixed(1)}" r="${(2 + Math.sqrt(b.n) / 2).toFixed(1)}"><title>${b.n} pairs: predicted ${pct(b.p)}, observed ${pct(b.rate)}</title></circle>`).join('');
  return `<svg viewBox="0 0 ${W} ${W}" class="rel" role="img" aria-label="Reliability diagram: predicted probability against observed rate"><line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}" class="diag"/><line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(0)}" class="ax"/><line x1="${x(0)}" y1="${y(0)}" x2="${x(0)}" y2="${y(1)}" class="ax"/><text x="${x(0.5)}" y="${W - 3}" text-anchor="middle">predicted</text><text x="4" y="${y(0.5)}" transform="rotate(-90 4 ${y(0.5)})" text-anchor="middle" dominant-baseline="hanging">observed</text>${dots}</svg>`;
}

function modelCard(m: Mission): string {
  const t = m.matcher;
  const row = (r: (typeof t.models)[number]) => `<tr class="${r.used ? 'used' : ''}"><th scope="row">${esc(r.name)}${r.used ? ' <span class="pill ok">in use</span>' : ''}</th><td class="num">${r.metrics.auc.toFixed(2)} <span class="muted">[${r.metrics.aucLo.toFixed(2)}–${r.metrics.aucHi.toFixed(2)}]</span></td><td class="num">${r.metrics.byKind.lookalike.toFixed(2)}</td><td class="num">${r.metrics.byKind.near.toFixed(2)}</td><td class="num">${r.metrics.byKind.other.toFixed(2)}</td><td class="num">${pct(r.metrics.top1)}</td><td class="num">${r.metrics.brier.toFixed(3)}</td><td class="num">${pct(r.metrics.precision)}</td><td class="num">${pct(r.metrics.recall)}</td><td class="num">${pct(r.metrics.unsure)}</td></tr>`;
  const used = t.models.find((x) => x.used)!.metrics;
  const limits = m.engine === 'nli'
    ? `<p class="lead small"><strong>How sure it is:</strong> it reads each requirement with its line, so it tells proof from look-alikes (AUC ${used.byKind.lookalike.toFixed(2)}) and near misses (${used.byKind.near.toFixed(2)}) better than a similarity model, and ranks the proof line first for ${pct(used.top1)} of requirements, so its suggestions are better. ${t.informative ? `Held out, ${pct(used.precision)} of its “met” calls cite the right line, so those count; the rest come to you.` : `But held out, only ${pct(used.precision)} of its “met” calls cite the right line, under the ${pct(0.5)} bar, so it still only suggests and you decide.`} It was chosen from 19 model setups scored on this same set, so treat its numbers as optimistic.</p>`
    : t.mode === 'semantic'
    ? `<p class="lead small"><strong>Where it fails:</strong> it separates proof from unrelated lines well (AUC ${used.byKind.other.toFixed(2)}), but not from look-alikes that share the requirement’s words (${used.byKind.lookalike.toFixed(2)}) or near misses such as “read about it” or “assisted” (${used.byKind.near.toFixed(2)}): a sentence model hears the topic, not who did what. That is why its calls don’t count on their own and come to you as “Your call”.${card?.nli ? ' Turn on the entailment model for calls that do.' : ''}</p>`
    : '';
  return `<details class="mcard"><summary>Model card: how well the matcher tells proof from look-alikes</summary>${limits}
<div class="tscroll"><table class="board-t"><thead><tr><th scope="col">Matcher</th><th scope="col">AUC per pair [95%]</th><th scope="col">vs look-alikes</th><th scope="col">vs near misses</th><th scope="col">vs other lines</th><th scope="col">Proof ranked first</th><th scope="col">Brier</th><th scope="col">Met: precision</th><th scope="col">Met: recall</th><th scope="col">Unsure</th></tr></thead><tbody>${t.models.map(row).join('')}</tbody></table></div>
<div class="mc-grid">${relPlot(m)}<div><p class="muted small">5-fold cross-validation grouped by requirement on ${t.items} hand-labelled fictional requirements (${t.pairs} pairs): each with a line that proves it, a look-alike that shares its words, often a near miss (read about it, assisted, did it by hand), and unrelated lines. One author wrote and labelled them, so treat this as a sanity check, not a benchmark. AUC intervals resample requirements.</p>
<p class="muted small">Calls use conformal cut-offs (α = ${t.alpha}): a requirement counts as met when its best line scores above ${m.evidence.hi.toFixed(2)} and as unmet below ${m.evidence.lo.toFixed(2)}; in between it is <strong>unsure</strong> and left to you. The cut-offs are set on each labelled requirement's best line among the lines labelled for it, so they answer the question the mission asks. Checked with cut-offs set without each requirement's fold: ${pct(t.falseYes)} of cited lines that weren’t the proof were called met. Of requirements that do have a proof line, ${pct(1 - t.falseNo)} were called met with that line, and ${pct(t.calledNo)} were called unmet; the rest were left unsure or pointed at the wrong line. Precision, recall and the unsure share are measured the same way. The matcher in use was picked by this same cross-validation, so its numbers lean slightly optimistic.</p>
<p class="muted small">Weights in use, averaged over the five fold models that score live (non-negative, so more similarity never lowers a score): ${t.weights.map(([n, w]) => `${esc(n)} ${w.toFixed(2)}`).join(' · ')}. A zero means that signal added nothing on this set.</p></div></div>
${m.engine === 'nli' && card?.nli ? `<p class="muted small">${esc(card.nli.name)}, ${esc(card.nli.license)}, ${(card.nli.bytes / 1e6).toFixed(0)} MB, the published int8 ONNX export at a pinned revision, served in parts; each part and the joined file are checked against SHA-256 values built into this page. The labelled set’s scores were computed once at build time with the same file; the posting’s pairs are read live in this tab, MiniLM’s 4 likeliest lines per requirement.</p>` : ''}${card ? `<p class="muted small">${esc(card.name)}, ${esc(card.license)}, ${(card.bytes / 1e6).toFixed(1)} MB, quantized from the published ONNX export (worst cosine vs full precision ${card.worstCosineVsFp32}). The SHA-256 of the model, its vocabulary and the ONNX Runtime files is built into this page and checked before anything runs. It runs in this tab; no text leaves the page.</p>` : '<p class="muted small">Turn on the on-device model to compare the neural matchers.</p>'}</details>`;
}

function panel(a: AgentRun, m: Mission) {
  const html = PANELS[a.id]?.(m);
  if (!html) return;
  const el = document.createElement('section');
  el.className = `card lab-p p-${a.id}`;
  el.id = `panel-${a.id}`;
  el.setAttribute('aria-label', a.name);
  el.innerHTML = html;
  $('#lab-panels').append(el);
  if (a.id === 'proof') el.querySelector('#lab-pdf')?.addEventListener('click', () => void downloadPdf(m, $('#lab-pdf-note')));
}

/** First_Last_Resume.pdf, the same rule as resumeFileName in core (kept here so the label needs no PDF engine). */
const resumeName = (name: string) => {
  const w = name.normalize('NFKD').replace(/[^A-Za-z0-9 ]/g, '').trim().split(/\s+/).filter(Boolean);
  return `${[...(w.length > 1 ? [w[0], w[w.length - 1]] : w), 'Resume'].join('_')}.pdf`;
};
async function downloadPdf(m: Mission, note: HTMLElement) {
  note.textContent = 'Typesetting…';
  try {
    const { renderResumePdf, resumeFileName } = await import('@applypilot/core/tailoring/resume-pdf.ts');
    const { pdf, pages } = await renderResumePdf(m.final);
    const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
    Object.assign(document.createElement('a'), { href: url, download: resumeFileName(m.final.contact.name) }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    note.textContent = `${pages} page${pages === 1 ? '' : 's'}, made in your browser.`;
  } catch {
    note.textContent = 'The PDF could not be made in this browser.';
  }
}

function exportTrace(m: Mission) {
  const data = {
    tool: 'ApplyPilot mission control', day, job: { title: m.job.title, company: m.job.company }, person: m.person.fictional ? m.person.name : 'your resume', verdict: m.verdict,
    totalMs: Math.round(m.totalMs * 10) / 10, agents: m.agents.map((a) => ({ id: a.id, ms: Math.round(a.ms * 10) / 10, status: a.status, headline: a.headline, trace: a.lines })),
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'mission-trace.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function countUp(el: HTMLElement, to: number, fmt: (n: number) => string, fast: boolean) {
  if (fast) {
    el.textContent = fmt(to);
    return;
  }
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 700);
    el.textContent = fmt(to * (1 - (1 - k) ** 3));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const CALL = { apply: 'Ready for you', review: 'Review first', skip: 'Skip' } as const;

function report(m: Mission, fast: boolean) {
  const v = m.verdict;
  const fixed = m.critic.rounds.filter((r) => r.accepted).length;
  const kpis: Array<[number, (n: number) => string, string]> = [
    m.critic.usable
      ? [m.critic.proven.after, (n) => `${Math.round(n)}/${m.critic.proven.total}`, `requirements proven on the page (default page ${m.critic.proven.before})`]
      : m.coverage
        ? [m.coverage.unsure, (n) => `${Math.round(n)}`, `suggested proofs for you to confirm${m.coverage.met ? ` (${m.coverage.met} listed in skills)` : ''}`]
        : [0, () => '—', 'requirements proven (needs the model)'],
    m.asked.length
      ? [m.critic.final.screen.total, (n) => `${Math.round(n)}`, `screener score (default ${m.swarm.baseline.screen.total})`]
      : [0, () => '—', 'screener score (no skills found in the posting)'],
    m.critic.usable
      ? [fixed, (n) => `${Math.round(n)}`, fixed === 1 ? 'must-have proof restored by the critic' : 'must-have proofs restored by the critic']
      : [0, () => '—', 'must-have proofs restored (critic off: matcher not reliable)'],
    [m.odds?.kind === 'ranked' ? m.odds.odds : 0, (n) => (m.odds?.kind === 'ranked' ? `${n.toFixed(1)}×` : '—'), m.odds?.kind === 'ranked' ? 'interview odds vs typical' : m.odds ? 'interview odds (a deal-breaker applies)' : 'interview odds (needs your work-authorization answers)'],
    [m.verified, (n) => `${Math.round(n)}/${m.provenance.length}`, 'lines kept word for word from your resume'],
  ];
  $('#lab-report').className = `card lab-report v-${v.call}`;
  // One line of "so what": what changed against the default, and what is left for the person.
  const pv = m.critic.proven;
  const takeaway = [
    !m.critic.usable && m.coverage ? `<strong>${m.coverage.unsure} to confirm below</strong>` : '',
    m.critic.usable ? `<strong class="${pv.after > pv.before ? 'up' : ''}">${pv.before} → ${pv.after} of ${pv.total} requirements proven on the page</strong>${pv.possible > pv.after ? ` (the resume can prove ${pv.possible})` : ''}` : '',
    m.critic.usable ? `${m.critic.robust >= 0.5 ? 'holds' : 'depends on weights'}: best under ${pct(m.critic.robust)} of screener weightings` : '',
    m.critic.gaps.length ? `proof missing: ${m.critic.gaps.slice(0, 2).map((g) => esc(cut(g, 40))).join('; ')}` : '',
    m.unsure.length && m.coverage?.byModel ? `${plural(m.unsure.length, 'pairing')} for you to judge` : '',
  ].filter(Boolean).join(' · ');
  $('#lab-report-body').innerHTML = `<p class="verdict"><span class="vc">${CALL[v.call]}</span> ${esc(v.text)}.</p><p class="takeaway">${takeaway}</p><p class="muted small">${esc(v.why.join(' · '))} · ${plural(v.left, 'question')} left for you</p>
<div class="kpis">${kpis.map(([, , label], i) => `<div><span class="kv" data-k="${i}">0</span><span class="kl">${esc(label)}</span></div>`).join('')}</div>
${gapsCard(m)}
<div class="rw-row">${document.getElementById('panel-proof') ? '<p class="rw-cta"><a class="btn solid rewrite" href="#panel-proof">Rewrite my resume for this job →</a></p>' : ''}${waddles(m, v.call)}</div>`;
  kpis.forEach(([to, fmt], i) => countUp(document.querySelector<HTMLElement>(`[data-k="${i}"]`)!, to, fmt, fast));
  $('#lab-trace').hidden = false;
  // What the person can do now sits right under the verdict: judge the unsure pairings, take the resume.
  const act = $('#lab-act');
  act.innerHTML = judge(m);
  act.hidden = !act.innerHTML;
  // A jump bar to the panels, once the mission is done.
  // Once the resume is done, the numbers come first: risk and odds, the skill metrics, then the optimizer's graph.
  const panels = $('#lab-panels');
  for (const id of ['panel-odds', 'panel-skills', 'panel-optimizer']) {
    const el = document.getElementById(id);
    if (el) panels.append(el);
  }
  for (const el of [...panels.children].filter((c) => !['panel-odds', 'panel-skills', 'panel-optimizer'].includes(c.id))) panels.append(el);
  const jumps: Array<[string, string]> = [['lab-report', 'Report'], ['panel-odds', 'Risk & odds'], ['panel-skills', 'Skills'], ['panel-evidence', 'Evidence'], ['panel-optimizer', 'Optimizer'], ['panel-critic', 'Critic'], ['panel-proof', 'Resume'], ['panel-writer', 'Letter'], ['panel-pilot', 'Form']];
  $('#lab-jump').innerHTML = jumps.filter(([id]) => document.getElementById(id)).map(([id, label]) => `<a href="#${id}" data-to="${id}">${label}</a>`).join('');
  lastMission = m;
  $('#lab-jump').hidden = false;
}

/** Choco: an original, derpy penguin sidekick with one line about the result. Decoration only: it repeats what the report says. */
const WADDLES = `<img class="wd-svg" src="${base}waddles.svg" alt="" width="104" height="121">`;
/** Blade: Choco's cyber-ninja penguin friend (original design). Shows up only on a good result: Ready for you, or fit 70+. */
const BLADE = `<img class="bl-svg" src="${base}blade.svg" alt="" width="112" height="120">`;
const isGood = (call: string, fit: number) => call === 'apply' || fit >= 70;
/** Everything the resume is missing for this posting: the keyword scan's words, then dictionary skills. */
function missingAll(m: Mission): string[] {
  const out = [...m.keywords.missing];
  const seen = new Set(out.map((k) => k.toLowerCase()));
  for (const a of m.asked) if (!a.have && !seen.has(a.skill.toLowerCase())) out.push(a.skill);
  return out;
}
/** Blade's line: a strong match only when nothing is missing; otherwise a ninja's honest jab. */
function bladeLine(fit: number, miss: readonly string[]): string {
  const b = (x: string) => `<b>${esc(x)}</b>`;
  if (!miss.length) return `strong match, fit ${b(String(fit))}. sharpen it and send it ⚔️`;
  if (miss.length === 1) return `fit ${b(String(fit))}. one blade short: ${b(miss[0]!)}. if it's true, add it. a ninja never ships dull ⚔️`;
  if (miss.length <= 3) return `fit ${b(String(fit))}? close. ${b(miss[0]!)} and ${b(miss[1]!)}${miss.length === 3 ? ' (+1)' : ''} are still in their sheath. add the true ones, then strike ⚔️`;
  return `fit ${b(String(fit))}. ${miss.length} keywords missing… even a ninja can't sneak past that many. start with ${b(miss[0]!)} ⚔️`;
}
function waddles(m: Mission, call: string): string {
  const miss = missingAll(m);
  const was = fromScore;
  const total = m.keywords.matched.length + m.keywords.missing.length || m.asked.length;
  const have = total - (m.keywords.matched.length + m.keywords.missing.length ? m.keywords.missing.length : miss.length);
  lastScore = have;
  const line = was !== null && was !== have
    ? `ooh! keywords matched went <b>${was} → ${have} of ${total}</b> (fit ${m.fit.score}). only keep what you really have, ok? 🐟`
    : m.checks.length
    ? `uh oh. ${esc(m.checks[0]!.title.toLowerCase())}. can't waddle past that 🧊`
    : miss.length > 1
      ? `uhh… you forgot <b>${esc(miss[0]!)}</b>. and ${esc(miss[1]!)}. have one? tap it, then retry 🐟`
      : miss.length === 1
        ? `just <b>${esc(miss[0]!)}</b> missing! have it? tap it, then retry 🐟`
        : call === 'apply'
          ? 'every skill is on there?? you\'re basically a penguin 🐧'
          : 'skills look good! the details below need a peek 👀';
  const blade = isGood(call, m.fit.score)
    ? `<div class="blade"><p class="wd-say bl-say"><span class="sr-only">Blade says: </span>${bladeLine(m.fit.score, miss)}</p>${BLADE}</div>`
    : '';
  return `${blade}<div class="waddles"><p class="wd-say"><span class="sr-only">Choco says: </span>${line}</p>${WADDLES}</div>`;
}

/**
 * What the person needs first, once the agents are done: the keywords and requirements the resume doesn't show
 * (each list one click to copy), the risk line, the odds and when the job was posted.
 */
function gapsCard(m: Mission): string {
  // The extension's job-analytics scan first (the posting's own words), then dictionary skills it didn't list.
  const fromScan = m.keywords.missing.map((skill) => ({ skill, context: 'other' as const }));
  const seen = new Set(m.keywords.missing.map((k) => k.toLowerCase()));
  const kw = [...fromScan, ...m.asked.filter((a) => !a.have && !seen.has(a.skill.toLowerCase())).map(({ skill, context }) => ({ skill, context }))];
  const kwHave = m.keywords.matched.length ? `<p class="muted small">On your resume: ${m.keywords.matched.map(esc).join(', ')}</p>` : '';
  const extTip = `<p class="muted small">For the fullest keyword scan, open the job on the company’s site with the free ApplyPilot Chrome extension. ${ext ? `<a href="${esc(ext)}" rel="noopener" target="_blank">Add to Chrome</a>` : `<a href="${base}about/#extension">About the extension</a>`}</p>`;
  const reqs = [...new Set([...m.critic.gaps, ...m.fit.gaps])];
  const o = m.odds;
  const risk = m.checks.length
    ? `<p class="stopline"><strong>${plural(m.checks.length, 'deal-breaker')}:</strong> ${m.checks.map((c) => esc(c.title)).join('; ')}</p>`
    : '<p class="okline">No deal-breakers: no clearance, citizenship, sponsorship, degree-only or spam wording.</p>';
  const odds = !o ? 'Odds skipped (needs your work-authorization answers)' : o.kind === 'excluded' ? 'Excluded by a deal-breaker' : `${o.odds.toFixed(1)}× a typical application · ${esc(o.tier)}`;
  const posted = m.job.posted ? `${new Date(`${m.job.posted}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} (${postedLabel(m.job.posted, day)})` : 'date not listed';
  const copyBtn = (what: string, text: string) => `<button type="button" class="btn ghost small copy" data-copy="${esc(text)}" aria-label="Copy ${what}">Copy</button>`;
  return `<div class="gapcard">
${kw.length || reqs.length ? `<p class="add-all"><button type="button" class="btn solid small" id="lab-add-all" data-kw="${esc(JSON.stringify(kw.map((k) => k.skill)))}" data-reqs="${esc(JSON.stringify(reqs))}">I have all of these: add ${plural(kw.length + reqs.length, 'item')} and retry</button> <span class="muted small">Only what you really have. Added for this run, never saved.</span></p>` : ''}
<div class="gc-col"><h4>Missing keywords <span class="n">${kw.length}</span>${kw.length ? copyBtn('missing keywords', kw.map((k) => k.skill).join(', ')) : ''}</h4>${kw.length ? `<ul class="chips">${kw.slice(0, 8).map((k) => `<li><button type="button" class="chip miss c-${k.context}" data-add="${esc(k.skill)}" aria-pressed="false">+ ${esc(k.skill)}</button></li>`).join('')}${kw.length > 8 ? `<li class="muted small">+${kw.length - 8} more</li>` : ''}</ul>` : '<p class="okline small">Every skill the posting names is on the resume.</p>'}${kwHave}${extTip}<form class="kw-add" id="mc-kw-form" hidden><p class="small"><strong>Where did you use <span id="mc-kw-name"></span>?</strong></p>
<label class="sr" for="mc-kw-where">Where</label><select id="mc-kw-where"></select>
<label class="sr" for="mc-kw-line">Line for your resume</label><input id="mc-kw-line" type="text" autocomplete="off"><div id="mc-kw-ex" class="kw-ex"></div>
<p><button class="btn solid small" type="submit">Add</button> <button class="btn ghost small" type="button" id="mc-kw-cancel">Cancel</button> <span class="muted small" id="mc-kw-note" role="status" aria-live="polite"></span></p></form>
${adds.length || addedReqs.length ? `<p class="added small">Added by you: ${[...adds.map((a) => a.kw), ...addedReqs.map((r) => cut(r, 60))].map(esc).join(', ')} <button type="button" class="btn ghost small" id="lab-undo">Undo</button></p>` : ''}</div>
<div class="gc-col"><h4>Missing requirements <span class="n">${reqs.length}</span>${reqs.length ? copyBtn('missing requirements', reqs.map((r) => `- ${r}`).join('\n')) : ''}</h4>${reqs.length ? `<ul class="gc-reqs">${reqs.slice(0, 5).map((r) => `<li><button type="button" class="chip miss req" data-addreq="${esc(r)}" aria-pressed="false">+ ${esc(cut(r, 110))}</button></li>`).join('')}${reqs.length > 5 ? `<li class="muted">+${reqs.length - 5} more ("I have all of these" adds them all)</li>` : ''}</ul>` : `<p class="okline small">${m.critic.usable ? 'Nothing required is left without a line on the resume.' : 'None found by years or skills (turn on the on-device model to check each line).'}</p>`}</div>
<div class="gc-col gc-meta"><h4>Recruiter scan</h4>${atsLines(m)}<h4>Risk, odds and date</h4>${risk}<p><strong>Odds:</strong> ${odds}</p><p><strong>Posted:</strong> ${posted}</p></div>
<p class="add-row" hidden><button type="button" class="btn solid small" id="lab-retry">Retry with <span>0</span> added</button></p>
</div>`;
}
/** Shows "Retry with N added" when there are keywords or requirements added since the last run. */
function syncRetry() {
  const reqs = document.querySelectorAll('#lab-report button[data-addreq][aria-pressed="true"]').length;
  const n = reqs + (wants() === ranWith ? 0 : adds.length);
  const row = document.querySelector<HTMLElement>('#lab-report .add-row');
  if (row) {
    row.hidden = !n;
    row.querySelector('span')!.textContent = String(n);
  }
}
let kwOpen = '';
/** The "where did you use it?" picker for one keyword, with example lines built from the person's own roles. */
async function openKeyword(kw: string) {
  const { placesFor, bestPlace } = await adder();
  const m = curMaster;
  const form = document.querySelector<HTMLFormElement>('#mc-kw-form');
  if (!m || !form) return;
  kwOpen = kw;
  const where = $<HTMLSelectElement>('#mc-kw-where');
  where.innerHTML = placesFor(m).map((p) => `<option value="${esc(p.value)}" title="${esc(p.label)}">${esc(cut(p.label, 42))}</option>`).join('');
  where.value = bestPlace(m, kw, lastMission?.job.description ?? '');
  $('#mc-kw-name').textContent = kw;
  $('#mc-kw-note').textContent = '';
  await syncLine();
  form.hidden = false;
  (where.value === 'skills' ? where : $<HTMLInputElement>('#mc-kw-line')).focus();
}
async function syncLine() {
  const { exampleLines } = await adder();
  if (!curMaster) return;
  const where = $<HTMLSelectElement>('#mc-kw-where').value as ResumeAdd['where'];
  const line = $<HTMLInputElement>('#mc-kw-line');
  const lines = exampleLines(curMaster, kwOpen, where);
  line.value = lines[0] ?? '';
  line.hidden = where === 'skills';
  $('#mc-kw-ex').innerHTML = lines.length ? `<span class="muted small">Tap an example, then edit it so it's true:</span>${lines.map((l) => `<button type="button" class="chip" data-ex>${esc(l)}</button>`).join('')}` : '';
}
function onKeywordSubmit(e: Event) {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('#mc-kw-form');
  if (!form) return;
  e.preventDefault();
  const where = $<HTMLSelectElement>('#mc-kw-where').value as ResumeAdd['where'];
  const text = $<HTMLInputElement>('#mc-kw-line').value.trim();
  if (where !== 'skills' && (text.length < 12 || /\b(to|with|for|and)$/i.test(text))) return void ($('#mc-kw-note').textContent = 'Finish the line so it says what you did.');
  adds = [...adds.filter((a) => a.kw.toLowerCase() !== kwOpen.toLowerCase()), { kw: kwOpen, where, ...(where === 'skills' ? {} : { line: text }) }];
  const chip = [...document.querySelectorAll<HTMLButtonElement>('#lab-report button[data-add]')].find((b) => b.dataset.add === kwOpen);
  chip?.setAttribute('aria-pressed', 'true');
  form.hidden = true;
  syncRetry();
}
/** Click a missing keyword to say "I have this" and where; then retry: it goes on the resume and into the rewrite. */
function onAdd(e: Event) {
  const t = e.target as HTMLElement;
  if (t.closest('#mc-kw-cancel')) return void ($<HTMLFormElement>('#mc-kw-form').hidden = true);
  const ex = t.closest<HTMLButtonElement>('#mc-kw-ex button[data-ex]');
  if (ex) {
    const line = $<HTMLInputElement>('#mc-kw-line');
    line.value = ex.textContent ?? '';
    return void line.focus();
  }
  const kw = t.closest<HTMLButtonElement>('button[data-add]');
  if (kw) return void openKeyword(kw.dataset.add!);
  const chip = t.closest<HTMLButtonElement>('button[data-addreq]');
  if (chip) {
    chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true'));
    return syncRetry();
  }
  const all = t.closest<HTMLButtonElement>('#lab-add-all');
  if (all || t.closest('#lab-retry') || t.closest('#lab-undo')) {
    fromScore = lastScore;
    const pressed = (attr: string) => [...document.querySelectorAll<HTMLButtonElement>(`#lab-report button[${attr}][aria-pressed="true"]`)].map((b) => b.getAttribute(attr)!);
    if (t.closest('#lab-undo')) {
      [adds, addedReqs] = [[], []];
      proven.clear();
    } else if (all) {
      const have = new Set(adds.map((a) => a.kw.toLowerCase()));
      adds = [...adds, ...(JSON.parse(all.dataset.kw ?? '[]') as string[]).filter((k) => !have.has(k.toLowerCase())).map((kw) => ({ kw, where: 'skills' as const }))];
      addedReqs = [...new Set([...addedReqs, ...(JSON.parse(all.dataset.reqs ?? '[]') as string[])])];
    } else {
      addedReqs = [...new Set([...addedReqs, ...pressed('data-addreq')])];
    }
    void launch(false);
  }
}
/** Applicant-tracking scan: the exact role title and company name, as a recruiter's search would look for them. */
function atsLines(m: Mission): string {
  const { title, company } = m.ats;
  const cp = (t: string) => `<button type="button" class="btn ghost small copy" data-copy="${esc(t)}" aria-label="Copy ${esc(t)}">Copy</button>`;
  const t = title.found === 'exact' ? `<li class="ok">✓ Role title “${esc(title.text)}”</li>` : `<li class="${title.found === 'role' ? 'mid' : 'no'}">${title.found === 'role' ? `≈ Has “${esc(title.role)}”, not the exact title` : '✗ Role title missing'}: “${esc(title.text)}” ${cp(title.text)}</li>`;
  const c = company.found ? `<li class="ok">✓ Company “${esc(company.text)}”</li>` : `<li class="no">✗ Company name missing: “${esc(company.text)}” ${cp(company.text)}</li>`;
  return `<ul class="ats">${t}${c}</ul>${title.found === 'exact' && company.found ? '' : '<p class="muted small">Scanners search for both words as written. Add them to your summary or cover letter, only where true.</p>'}`;
}
async function onCopy(e: Event) {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button.copy');
  if (!b) return;
  const text = b.dataset.copy ?? '';
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // No clipboard permission: select the text in a hidden box and copy that way.
    const t = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  b.textContent = 'Copied';
  setTimeout(() => (b.textContent = 'Copy'), 1500);
}

// ---------------------------------------------------------------- the run

let runId = 0;
/** Shows a problem as an alert, and greys out the previous mission so it isn't read as this one's result. */
function failWith(text: string) {
  const status = $('#lab-status');
  status.textContent = text;
  status.classList.add('err');
  $('#lab-stage').classList.add('stale');
}
let fellBack = false;
async function launch(scroll: boolean) {
  const id = ++runId;
  const status = $('#lab-status');
  const go = $<HTMLButtonElement>('#lab-go');
  const choice = $<HTMLSelectElement>('#lab-person').value;
  go.disabled = true;
  status.classList.remove('err');
  let m: Mission;
  try {
    const person = await personFor(choice);
    if (!person) {
      failWith('No resume saved in this browser yet. Add one on “Match my resume”, or pick a sample person.');
      return;
    }
    status.textContent = 'Loading the job…';
    const job = await resolveJob(choice);
    const url = $<HTMLInputElement>('#lab-url');
    url.removeAttribute('aria-invalid');
    if (typeof job === 'string') {
      failWith(job);
      if ($<HTMLInputElement>('input[name="src"]:checked')?.value === 'url') {
        url.setAttribute('aria-invalid', 'true');
        url.setAttribute('aria-describedby', 'lab-status');
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ghost small';
        b.textContent = 'Paste the text instead';
        b.onclick = () => {
          $<HTMLInputElement>('input[name="src"][value="paste"]').checked = true;
          syncSource();
          $('#lab-text').focus();
        };
        status.append(' ', b);
      }
      return;
    }
    try {
      const load = $('#lab-load');
      const onStatus = (t: string, frac?: number) => {
        status.textContent = t;
        load.hidden = frac === undefined;
        if (frac !== undefined) {
          load.setAttribute('aria-valuenow', String(Math.round(100 * frac)));
          load.querySelector('i')!.style.width = `${(100 * frac).toFixed(1)}%`;
        }
      };
      try {
        ({ mission: m, fellBack } = await compute(job, person, modelChoice(), onStatus));
      } finally {
        load.hidden = true;
      }
    } catch (e) {
      failWith(`This resume can’t be tailored yet: ${e instanceof Error ? e.message.slice(0, 160) : 'check it on the resume page'}.`);
      return;
    }
  } catch {
    failWith('Something went wrong loading the mission. Reload the page and try again.');
    return;
  } finally {
    go.disabled = false;
  }
  if (id !== runId) return;
  document.body.dataset.mission = 'running';
  const stage = $('#lab-stage');
  stage.hidden = false;
  stage.classList.remove('stale');
  $('#lab-jump').hidden = true;
  $('#lab-log').innerHTML = '';
  $('#lab-panels').innerHTML = '';
  $('#lab-trace').hidden = true;
  $('#lab-act').hidden = true;
  $('#lab-act').innerHTML = '';
  $('#lab-radar').innerHTML = arenaHtml(m.agents.map((a) => a.id));
  $('#lab-report').className = 'card lab-report running';
  $('#lab-report-body').innerHTML = '<p class="verdict"><span class="vc">Running</span> Agents at work…</p>';
  $('#lab-target').innerHTML = `<span class="muted">Target</span> <strong>${esc(m.job.title)}</strong> · ${esc(m.job.company)}${m.job.url && m.job.url !== '#' ? ` · <a href="${esc(m.job.url)}" rel="noopener nofollow" target="_blank">posting ↗</a>` : ''} <span class="muted">· Candidate</span> <strong>${esc(m.person.name)}</strong>${m.person.fictional ? ' <span class="pill">fictional</span>' : ' <span class="pill ok">your resume</span>'}`;
  if (scroll) stage.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  status.textContent = `${fellBack ? (m.engine ? 'The entailment model couldn’t start in this browser, so MiniLM ran. ' : 'The on-device model couldn’t start in this browser, so the lexical matcher ran. ') : ''}Computed in ${ms(m.totalMs)}. Replaying the trace…`;
  const fast = reduced || $<HTMLInputElement>('#lab-instant').checked;
  const pace = params.has('pace') && Number.isFinite(paceParam) ? Math.max(0, Math.min(500, paceParam)) : fast ? 0 : 24;
  const stages = [...document.querySelectorAll<HTMLElement>('.pipe .stg li')];
  for (let i = 0; i < m.agents.length; i++) {
    if (id !== runId) return;
    const a = m.agents[i]!;
    rail(m, i);
    stages.forEach((el, j) => el.classList.toggle('on', j === i));
    stages.forEach((el, j) => el.classList.toggle('did', j < i));
    $('#lab-report-body').innerHTML = `<p class="verdict"><span class="vc">Running</span> Agent ${i + 1} of ${m.agents.length}: ${esc(a.name)}</p><div class="prog" role="progressbar" aria-label="Mission progress" aria-valuemin="0" aria-valuemax="${m.agents.length}" aria-valuenow="${i}"><i style="width:${((100 * i) / m.agents.length).toFixed(1)}%"></i></div>`;
    for (const old of document.querySelectorAll('#lab-log .cur')) old.classList.remove('cur');
    for (const l of a.lines) {
      line(l.kind, l.text, a.name);
      if (pace) await sleep(pace);
      if (id !== runId) return;
    }
    panel(a, m);
    if (pace) await sleep(pace * 3);
  }
  rail(m, m.agents.length);
  for (const el of stages) (el.classList.remove('on'), el.classList.add('did'));
  report(m, fast || !pace);
  $('#lab-trace').onclick = () => exportTrace(m);
  status.textContent = `Done: ${m.agents.length} agents, ${m.agents.reduce((n, a) => n + a.lines.length, 0)} trace lines, ${ms(m.totalMs)} of compute in your browser.`;
  document.body.dataset.mission = 'done';
}

// ---------------------------------------------------------------- wiring

/** Saved jobs (saved, applied or anything tracked on the jobs list), newest first. */
const savedJobs = () => Object.entries(getTracked()).sort((a, b) => b[1].day.localeCompare(a[1].day)).map(([id, t]) => ({ ...t.job, id, state: t.state }));
function fillSaved() {
  const list = savedJobs();
  $<HTMLSelectElement>('#lab-saved-job').innerHTML = list.map((j) => `<option value="${esc(j.id)}">${esc(j.title)} · ${esc(j.company)}</option>`).join('');
  $<HTMLButtonElement>('#lab-compare').disabled = list.length < 2;
  $('#lab-saved-note').innerHTML = list.length ? `${plural(list.length, 'saved job')}. Pick one, or compare them all at once.` : `No saved jobs yet. Tap ☆ on any job in the <a href="${base}">jobs list</a> to save it.`;
}
const COMPARE_MAX = 12;
/** Runs a quick mission (no model) on every saved job for the chosen candidate and ranks them side by side. */
async function compareSaved() {
  const out = $('#lab-compare-out');
  const btn = $<HTMLButtonElement>('#lab-compare');
  const person = await personFor($<HTMLSelectElement>('#lab-person').value);
  if (!person) {
    out.innerHTML = '<p class="muted small">Pick a candidate first (or add your resume on “Match my resume”).</p>';
    return;
  }
  btn.disabled = true;
  const list = savedJobs().slice(0, COMPARE_MAX);
  const rows: Array<{ id: string; title: string; company: string; m: Mission | null }> = [];
  for (const [k, j] of list.entries()) {
    out.innerHTML = `<p class="muted small">Comparing ${k + 1} of ${list.length}…</p>`;
    const d = await jobFile(j.id);
    let m: Mission | null = null;
    if (d) {
      try {
        m = (await compute(fromDetail(d), person, null, () => undefined)).mission;
      } catch {
        m = null;
      }
    }
    rows.push({ id: j.id, title: j.title, company: j.company, m });
  }
  rows.sort((a, b) => (b.m?.fit.score ?? -1) - (a.m?.fit.score ?? -1));
  const odds = (m: Mission) => (m.odds?.kind === 'ranked' ? `${m.odds.odds.toFixed(1)}×` : '—');
  out.innerHTML = `<table class="cmp"><caption class="sr">Saved jobs compared</caption><thead><tr><th scope="col">Job</th><th scope="col">Call</th><th scope="col">Skill match</th><th scope="col">Missing</th><th scope="col">Odds</th><th scope="col"><span class="sr">Run</span></th></tr></thead><tbody>${rows.map((r) => (r.m
    ? `<tr><th scope="row">${esc(r.title)}<span class="muted small"> · ${esc(r.company)}</span></th><td><span class="call c-${r.m.verdict.call}">${CALL[r.m.verdict.call]}</span></td><td><span class="sbar"><i style="width:${r.m.fit.score}%"></i></span>${r.m.fit.score}</td><td>${r.m.asked.filter((x) => !x.have).length} keywords</td><td>${odds(r.m)}</td><td><button type="button" class="btn ghost small" data-run="${esc(r.id)}">Run</button></td></tr>`
    : `<tr><th scope="row">${esc(r.title)}<span class="muted small"> · ${esc(r.company)}</span></th><td colspan="5" class="muted small">No longer listed</td></tr>`)).join('')}</tbody></table><p class="muted small">Best skill match first. Quick check without the AI model; press Run for the full mission.</p>`;
  btn.disabled = false;
}

function syncSource() {
  const mode = $<HTMLInputElement>('input[name="src"]:checked')?.value;
  for (const el of document.querySelectorAll<HTMLElement>('[data-src]')) el.hidden = el.dataset.src !== mode;
}

function init() {
  const sel = $<HTMLSelectElement>('#lab-person');
  // With a resume saved, it's already in the list, so the dare to add one goes away.
  if (getResume()) $('#lab-dare').hidden = true;
  else $('#lab-dare').insertAdjacentHTML('afterbegin', `<img class="wd-mini" src="${base}waddles.svg" alt="" width="32" height="37">`);
  sel.innerHTML = PERSONAS.map((p) => `<option value="${p.id}">${esc(p.label)} (fictional)</option>`).join('') + (getResume() ? '<option value="mine">My resume (saved in this browser)</option>' : '');
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="src"]')) r.addEventListener('change', syncSource);
  const job = params.get('job');
  if (job) {
    $<HTMLInputElement>('input[name="src"][value="url"]').checked = true;
    $<HTMLInputElement>('#lab-url').value = `${location.origin}${base}job/?id=${job.replace(/[^a-z0-9]/gi, '')}`;
    if (getResume()) sel.value = 'mine';
  }
  fillSaved();
  syncSource();
  $('#lab-compare').addEventListener('click', () => void compareSaved());
  $('#lab-compare-out').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-run]');
    if (!b) return;
    $<HTMLSelectElement>('#lab-saved-job').value = b.dataset.run!;
    adds = [];
    addedReqs = [];
    proven.clear();
    fromScore = null;
    void launch(true);
  });
  $('#lab-stage').addEventListener('click', onJudge);
  $('#lab-report').addEventListener('click', (e) => void onCopy(e));
  $('#lab-report').addEventListener('click', onAdd);
  $('#lab-report').addEventListener('submit', onKeywordSubmit);
  $('#lab-report').addEventListener('change', (e) => (e.target as HTMLElement).id === 'mc-kw-where' && void syncLine());
  $('#lab-report').addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a.rewrite');
    if (!a || !document.getElementById('panel-proof')) return;
    e.preventDefault();
    void (async () => {
      // Keywords added or lines marked Proof since the last run: run again so the rewrite carries them.
      if (wants() !== ranWith) {
        a.textContent = 'Rewriting with your additions…';
        fromScore = lastScore;
        await launch(false);
      }
      const sec = document.getElementById('panel-proof');
      if (!sec) return;
      sec.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    sec.classList.remove('flash');
    void sec.offsetWidth;
    sec.classList.add('flash');
    sec.querySelector<HTMLButtonElement>('#lab-pdf')?.focus({ preventScroll: true });
    })();
  });
  $('#lab-panels').addEventListener('click', onHeatAll);
  $('#lab-panels').addEventListener('click', (e) => onHeatPick(e, lastMission));
  $('#lab-panels').addEventListener('keydown', (e) => onHeatPick(e, lastMission));
  $('#lab-rail').addEventListener('click', onRailPick);
  $('#lab-rail').addEventListener('keydown', onRailPick);
  $('#lab-jump').addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-to]');
    if (!a) return;
    e.preventDefault();
    focusSection(a.dataset.to!);
  });
  pauseOffscreen($('#lab-arena'));
  $('#lab-form').addEventListener('submit', (e) => {
    e.preventDefault();
    adds = [];
    addedReqs = [];
    proven.clear();
    fromScore = null;
    void launch(true);
  });
  document.body.dataset.ready = '1';
  offerModel();
  // Fetch the engine once the page has painted, so Launch is instant.
  const warm = () => {
    void engine().catch(() => undefined);
    missionWorker();
  };
  if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 1500 });
  else setTimeout(warm, 300);
  if (params.get('autorun') === '1' || job) void launch(!!job);
}

init();
