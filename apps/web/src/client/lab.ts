/**
 * Mission control (/lab/): pick a job (a sample, a random live job, a link to a job on this site, or pasted
 * text) and a resume (a fictional person, or your own from /resume/), then watch twelve agents work. The
 * mission is computed at once by lab/mission.ts; this page replays its trace line by line, with real times.
 * The engine is loaded after the page paints, so the page itself stays small. Nothing typed here is stored
 * or sent anywhere.
 */
import { decodeIndex, esc, safeUrl, type IndexFile, type Job } from '../shared.ts';
import { PERSONAS, personaById, SAMPLE_JOBS } from '../lab/personas.ts';
import type { AgentRun, LabJob, LabPerson, Mission } from '../lab/mission.ts';
import { boardRef, idForRef } from '../lab/url.ts';
import { boot, getProfile, getResume } from './local.ts';
import type { Embedder, Ort } from '../lab/embed/minilm.ts';

const { base, day } = boot();
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);
const paceParam = Number(params.get('pace'));

type Detail = Job & { description: string; url: string };
type Source = 'sample' | 'live' | 'url' | 'paste';
const SOURCES: readonly Source[] = ['sample', 'live', 'url', 'paste'];
const isSource = (v: unknown): v is Source => SOURCES.includes(v as Source);

const engine = () => Promise.all([import('../lab/mission.ts'), import('@applypilot/core/onboard/setup.ts')]);

// ---------------------------------------------------------------- on-device model

interface ModelCard { name: string; license: string; source: string; sha256: string; bytes: number; worstCosineVsFp32: number }
const MODEL = `${base}models/minilm/`;
let card: ModelCard | null = null;
let embedder: Promise<Embedder> | null = null;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Download with a progress callback (bytes so far). */
async function bytesOf(url: string, onBytes: (n: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${res.status}`);
  const parts: Uint8Array[] = [];
  let n = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes((n += value.length));
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const p of parts) (all.set(p, at), (at += p.length));
  return all;
}

/** Loads ONNX Runtime and the model from this site, checks the model's SHA-256, and keeps it for later runs. */
function loadModel(onStatus: (t: string) => void): Promise<Embedder> {
  embedder ??= (async () => {
    const c = card!;
    let live = true;
    const say = (t: string) => live && onStatus(t);
    const mb = (n: number) => (n / 1e6).toFixed(1);
    // The runtime is a file on this site, imported at run time so the page bundle stays small.
    const ortUrl = `${base}ort/ort.wasm.min.mjs`;
    const [ort, model, vocabText, { loadEmbedder }, { parseVocab }] = await Promise.all([
      import(/* webpackIgnore: true */ ortUrl) as Promise<Ort & { env: { wasm: { wasmPaths: string; numThreads: number } } }>,
      bytesOf(`${MODEL}minilm-int8.onnx`, (n) => say(`Downloading the on-device model: ${mb(n)} of ${mb(c.bytes)} MB…`)),
      fetch(`${MODEL}vocab.txt`).then((r) => r.text()),
      import('../lab/embed/minilm.ts'),
      import('../lab/embed/wordpiece.ts'),
    ]).finally(() => (live = false));
    if (hex(await crypto.subtle.digest('SHA-256', model)) !== c.sha256) throw new Error('model checksum mismatch');
    ort.env.wasm.wasmPaths = `${base}ort/`;
    ort.env.wasm.numThreads = 1;
    onStatus('Starting the model on this device…');
    return loadEmbedder(ort, model, parseVocab(vocabText));
  })();
  embedder.catch(() => (embedder = null));
  return embedder;
}

/** Shows the model switch only when this build ships the model. */
async function offerModel() {
  try {
    const r = await fetch(`${MODEL}model.json`);
    if (!r.ok) return;
    card = (await r.json()) as ModelCard;
    const box = $('#lab-model-box');
    box.hidden = false;
    $('#lab-model-size').textContent = `${Math.round((card.bytes + 15e6) / 1e6)} MB, once`;
    if (params.get('model') === '1') $<HTMLInputElement>('#lab-model').checked = true;
  } catch {
    // No model in this build: the lexical matcher runs.
  }
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
};

// ---------------------------------------------------------------- inputs

async function personFor(choice: string): Promise<LabPerson | null> {
  if (choice === 'mine') {
    const r = getResume();
    const p = getProfile();
    if (!r) return null;
    return { master: r.master, titles: p?.titles?.length ? p.titles : r.master.experience.map((e) => e.title), years: p?.years ?? 0, config: null, fictional: false, states: p?.states ?? [] };
  }
  const [, { configFromSetup }] = await engine();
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
  return { id: 'pasted', title, company: $<HTMLInputElement>('#lab-company').value.trim() || 'the company', description: text.slice(0, 20000), location: '', workplace: /\bremote\b/i.test(text) ? 'remote' : 'onsite', posted: '', url: '' };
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
    .map((a, i) => `<li class="agent ${i < active ? `done s-${a.status}` : i === active ? 'live' : 'idle'}" data-agent="${a.id}"${i === active ? ' aria-current="step"' : ''}><span class="dot" aria-hidden="true"></span><span class="an">${esc(a.name)}</span><span class="ar">${esc(a.role)}</span><span class="am">${i < active ? ms(a.ms) : i === active ? 'running' : ''}</span>${i < active ? `<span class="ah">${esc(a.headline)}</span>` : ''}</li>`)
    .join('');
}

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

const bar = (x: number, label: string) => `<span class="mbar" role="img" aria-label="${esc(label)} ${Math.round(x * 100)}%"><i style="width:${Math.round(x * 100)}%"></i></span>`;

/** Every page the optimizer scored (binned), its Pareto front, the production default and the pick. */
function pareto(m: Mission) {
  const o = m.optimum;
  if (!o) return '';
  const X = (a: number) => 24 + a * 266;
  const Y = (b: number) => 168 - b * 150;
  const b0 = m.swarm.baseline.screen;
  const pick = m.critic.final.screen;
  return `<svg viewBox="0 0 300 190" class="pareto" role="img" aria-label="${plural(o.searched, 'page')} scored; Pareto front of ${o.front.length}; the pick scores ${Math.round(pick.ats * 100)}% keywords and ${Math.round(pick.manager * 100)}% manager">
<line x1="24" y1="168" x2="295" y2="168" class="ax"/><line x1="24" y1="14" x2="24" y2="168" class="ax"/>
<text x="295" y="184" text-anchor="end" class="lbl">keyword coverage →</text><text x="28" y="11" class="lbl">manager score ↑</text>
${o.cloud.map(([a, b]) => `<circle cx="${X(a).toFixed(1)}" cy="${Y(b).toFixed(1)}" r="1.8" class="pt"/>`).join('')}
<polyline class="front" points="${o.front.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join(' ')}"/>
<circle cx="${X(b0.ats).toFixed(1)}" cy="${Y(b0.manager).toFixed(1)}" r="5" class="base"/>
<path class="star" transform="translate(${X(pick.ats).toFixed(1)} ${Y(pick.manager).toFixed(1)})" d="M0,-8 2.3,-2.4 8,-2.4 3.4,1.2 5.1,7.4 0,3.8 -5.1,7.4 -3.4,1.2 -8,-2.4 -2.3,-2.4Z"/>
</svg>`;
}

function heatmap(m: Mission) {
  const ev = m.evidence;
  const cols = [...new Set(ev.pairs.flatMap((p) => (p.unit === null ? [] : [p.unit])))].slice(0, 10);
  if (!ev.reqs.length || !cols.length) return '<p class="muted">The posting names no requirement lines to map.</p>';
  return `<div class="heat-wrap"><table class="heat"><caption class="sr">Similarity of each requirement (rows) to resume lines (numbered columns, listed below); outlined cells are the pairing.</caption>
<thead><tr><th scope="col">Posting asks</th>${cols.map((j, i) => `<th scope="col" class="hc" title="${esc(ev.units[j]!.text)}">${i + 1}</th>`).join('')}<th scope="col">Best evidence</th></tr></thead><tbody>
${ev.reqs.map((r, i) => {
    const p = ev.pairs[i]!;
    return `<tr class="ctx-${r.context}"><th scope="row">${esc(cut(r.text, 70))}</th>${cols.map((j) => {
      const s = ev.sim[i]![j]!;
      return `<td class="hcell${p.unit === j ? ' pick' : ''}" style="--s:${s.toFixed(2)}" title="${s.toFixed(2)}"><span class="sr">${s.toFixed(2)}</span></td>`;
    }).join('')}<td class="be">${p.unit !== null ? `${esc(cut(ev.units[p.unit]!.text, 64))} <span class="muted">${p.sim.toFixed(2)}</span>` : '<span class="ask">no evidence</span>'}</td></tr>`;
  }).join('')}
</tbody></table></div>
<ol class="heat-key">${cols.map((j) => `<li><span class="muted">${esc(ev.units[j]!.where)}:</span> ${esc(cut(ev.units[j]!.text, 90))}</li>`).join('')}</ol>
<ol class="pairs" aria-label="Each requirement and its best evidence">${ev.reqs.map((r, i) => {
    const p = ev.pairs[i]!;
    return `<li class="ctx-${r.context}"><span class="pq">${esc(cut(r.text, 90))}</span>${p.unit !== null ? `<span class="pa"><b style="--s:${p.sim.toFixed(2)}">${p.sim.toFixed(2)}</b> ${esc(cut(ev.units[p.unit]!.text, 90))}</span>` : '<span class="pa ask">no evidence</span>'}</li>`;
  }).join('')}</ol>`;
}

function interval(ci: { mean: number; lo: number; hi: number }) {
  const span = Math.max(4, Math.abs(ci.lo), Math.abs(ci.hi)) * 1.25;
  const X = (v: number) => (150 + (v / span) * 135).toFixed(1);
  return `<svg viewBox="0 0 300 50" class="ci" role="img" aria-label="Evidence lift ${signed(ci.mean)} points, 95% interval ${signed(ci.lo)} to ${signed(ci.hi)}">
<line x1="10" y1="26" x2="290" y2="26" class="ax"/><line x1="150" y1="12" x2="150" y2="40" class="zero"/>
<line x1="${X(ci.lo)}" y1="26" x2="${X(ci.hi)}" y2="26" class="band"/><circle cx="${X(ci.mean)}" cy="26" r="5" class="mean"/>
<text x="150" y="49" text-anchor="middle" class="lbl">0</text><text x="${X(ci.lo)}" y="12" text-anchor="middle" class="lbl">${signed(ci.lo)}</text><text x="${X(ci.hi)}" y="12" text-anchor="middle" class="lbl">${signed(ci.hi)}</text></svg>`;
}

const PANELS: Partial<Record<AgentRun['id'], (m: Mission) => string>> = {
  skills: (m) => `<h3>Fit</h3><div class="fitrow"><div class="ringbox">${ring(m.fit.score, 'Fit')}<span>${m.fit.score}</span></div><div><p class="big">${m.fit.score}<small>/100</small></p><p class="muted small">${m.fit.matched.length} of ${m.asked.length} asked skills on the resume</p></div></div>
<ul class="chips">${m.asked.map((s) => `<li class="chip ${s.have ? 'have' : 'miss'} c-${s.context}" title="${s.context}, weight ${s.weight}">${s.have ? '✓' : '·'} ${esc(s.skill)}</li>`).join('')}</ul>
${m.fit.gaps.length ? `<ul class="gaps">${m.fit.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}`,
  odds: (m) => {
    const o = m.odds;
    const walls = m.checks.length
      ? `<ul class="gaps">${m.checks.map((c) => `<li><strong>${esc(c.title)}</strong><q>${esc(c.evidence)}</q>${c.you ? `<span class="muted"> ${esc(c.you)}</span>` : ''}</li>`).join('')}</ul>`
      : '<p class="okline small">No deal-breakers: no clearance, citizenship, sponsorship, degree-only or spam wording.</p>';
    if (!o) return `<h3>Risk and odds</h3>${walls}<p class="muted">Interview odds need your work-authorization answers, which a resume doesn’t state, so they are skipped rather than guessed.</p>`;
    if (o.kind === 'excluded') return `<h3>Risk and odds</h3>${walls}<p class="stopline">Excluded: ${o.walls.map((w) => esc(w.text || w.id)).join('; ')}</p>`;
    return `<h3>Risk and odds</h3>${walls}<p class="big">${o.odds.toFixed(2)}×<small> a typical application · ${esc(o.tier)}</small></p>
<ul class="factors">${o.reasons.map((r) => `<li class="e-${r.effect}"><span class="fx">×${r.multiplier.toFixed(2)}</span><span>${esc(r.text)}</span><span class="basis b-${r.basis}">${r.basis}</span></li>`).join('')}</ul>
<p class="muted small">Each multiplier is a labelled prior (“guess”, or “observed” in public data) until a person’s own outcomes tune it.</p>`;
  },
  evidence: (m) => `<h3>Evidence matrix <span class="pill">${m.matcher.mode === 'semantic' ? 'MiniLM on this device' : 'lexical'}</span></h3><p class="muted small">Each requirement line against each resume line${m.matcher.mode === 'semantic' ? ' (sentence embeddings from a neural model running in this tab, fused with trigram TF-IDF, word overlap and skill links by a calibrated logistic model)' : ' (character-trigram TF-IDF, word overlap, skill links)'}, then paired one-to-one by the Hungarian algorithm so one line can’t claim everything. Years are checked against the role dates. The optimizer never sees this score.</p>${heatmap(m)}${modelCard(m)}`,
  swarm: (m) => {
    const s = m.swarm;
    const rows = [...s.candidates].sort((a, b) => b.wins - a.wins || b.screen.total - a.screen.total);
    return `<h3>Strategy swarm <span class="pill">simulated screeners</span></h3>
<table class="board-t"><thead><tr><th scope="col">Strategy</th><th scope="col" class="m-hide">Keywords</th><th scope="col" class="m-hide">Manager</th><th scope="col" class="m-hide">Skim</th><th scope="col">Score</th><th scope="col">Wins</th></tr></thead><tbody>
${rows.map((c) => `<tr class="${c.id === s.champion ? 'champ' : ''}"><th scope="row">${esc(c.name)}<span class="muted small">${esc(c.idea)}</span></th><td class="m-hide">${bar(c.screen.ats, 'Keywords')}</td><td class="m-hide">${bar(c.screen.manager, 'Manager')}</td><td class="m-hide">${bar(c.screen.skim, 'Skim')}</td><td class="num">${c.valid ? c.screen.total : '✕'}</td><td class="num">${c.wins}</td></tr>`).join('')}
</tbody></table><p class="muted small">${s.votes} head-to-head votes from three deterministic screeners: a keyword screen, a hiring manager who wants on-topic results, and a six-second skim. They are not people and promise no outcome.</p>`;
  },
  optimizer: (m) => {
    const o = m.optimum;
    if (!o) return '<h3>Exact optimizer</h3><p class="muted">No page fit the length budget, so the champion strategy stands.</p>';
    return `<h3>Exact optimizer <span class="pill ok">${o.complete ? 'proven optimum' : 'best of strongest lines'}</span></h3>
<div class="opt"><div>${pareto(m)}</div><div class="opt-k"><p class="big">${plural(o.searched, 'page')}</p><p class="muted small">scored in ${ms(m.agents.find((a) => a.id === 'optimizer')!.ms)}: every subset of every role’s lines, every lead line, every approved summary${o.complete ? '' : ' (each role first cut to its strongest lines)'}.</p>
<p><span class="big">${o.screen.total}</span><small class="muted"> vs production default ${m.swarm.baseline.screen.total}</small></p><p class="muted small"><span class="key-star">★</span> the pick · <span class="key-base">●</span> the production default · line: the Pareto front (${plural(o.front.length, 'page')})</p></div></div>`;
  },
  critic: (m) => {
    const c = m.critic;
    return `<h3>Critic <span class="pill">evidence judge</span></h3>
<p class="muted small">Scores pages with the evidence matrix. The optimizer never saw it, so its page’s lift (${signed(c.ciOptimizer.mean)}, 95% interval ${signed(c.ciOptimizer.lo)} to ${signed(c.ciOptimizer.hi)}) is a held-out test. The critic then uses the matrix on purpose to fill must-have gaps, so the final number below is a measured gain, not a held-out one. Bootstrap: 1,000 resamples of the posting’s requirement lines.</p>
<div class="crit"><div><p class="big ${c.ci.lo > 0 ? 'up' : ''}">${signed(c.ci.mean)}<small> points vs the production default</small></p>${interval(c.ci)}<p class="muted small">95% interval ${signed(c.ci.lo)} to ${signed(c.ci.hi)}: ${c.ci.lo > 0 ? 'a real gain' : c.ci.hi < 0 ? 'a loss, reported as is' : 'within noise, reported as is'}.</p></div>
<div>${c.rounds.length ? `<ol class="moves">${c.rounds.map((r) => `<li class="${r.accepted ? 'acc' : 'rej'}">${r.accepted ? 'Accepted' : 'Rejected'}: “${esc(cut(r.ask, 80))}” → asked for “${esc(cut(r.line, 80))}” (evidence ${r.heldBefore}→${r.heldAfter}${r.screenCost === null ? '' : `, screeners ${r.screenCost > 0 ? '−' : '+'}${Math.abs(r.screenCost)}`})</li>`).join('')}</ol>` : '<p class="okline small">Every must-have the resume can answer is answered on the page.</p>'}
${c.gaps.length ? `<p class="small"><strong>Not on the resume at all</strong> (nothing is invented; these are yours to address):</p><ul class="gaps">${c.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}</div></div>`;
  },
  proof: (m) => `<h3>Every line is yours <span class="pill ${m.violations.length ? 'bad' : 'ok'}">${m.violations.length ? 'refused' : 'validator passed'}</span></h3>
<ol class="prov">${m.provenance.map((p) => `<li class="${p.ok ? '' : 'bad'}"><span class="pw">${esc(p.where)}</span><span class="pt">${esc(p.text)}</span><span class="ps">${p.ok ? '✓' : '✕'} ${esc(p.source)}</span></li>`).join('')}</ol>
<div class="dl"><button class="btn solid" type="button" id="lab-pdf">Download tailored resume (PDF)</button><span class="muted small" id="lab-pdf-note" role="status"></span></div>`,
  writer: (m) => `<h3>Cover letter</h3><pre class="lab-letter">${esc(m.letter.text)}</pre>${m.letter.tone.length ? `<p class="muted small">Tone hints: ${m.letter.tone.map(esc).join('; ')}</p>` : '<p class="okline small">Tone check: nothing machine-sounding.</p>'}`,
  pilot: (m) => `<h3>Form pilot <span class="pill">dry run · mock form</span></h3>
<table class="form-t"><tbody>${m.form.map((r) => `<tr class="o-${r.outcome}"><th scope="row">${esc(r.label)}${r.required ? ' <span aria-label="required">*</span>' : ''}</th><td>${r.outcome === 'filled' ? esc(cut(r.value, 70)) : r.outcome === 'asks-you' ? '<span class="ask">Left for you</span>' : '<span class="muted">Skipped</span>'}<span class="muted small">${esc(r.why)}</span></td></tr>`).join('')}</tbody></table>
<p class="wall"><button class="btn" type="button" disabled aria-describedby="wall-why">Submit</button><span id="wall-why">Blocked. Nothing is ever sent from this page; a real submission needs the person.</span></p>`,
};

function modelCard(m: Mission): string {
  const { test, lexicalTest, mode, weights } = m.matcher;
  const row = (name: string, t: typeof test) => `<tr><th scope="row">${name}</th><td class="num">${t.auc.toFixed(2)}</td><td class="num">${pct(t.precision)}</td><td class="num">${pct(t.recall)}</td><td class="num">${t.f1.toFixed(2)}</td></tr>`;
  return `<details class="mcard"${mode === 'semantic' ? ' open' : ''}><summary>Model card: how well the matcher tells proof from look-alikes</summary>
<table class="board-t"><thead><tr><th scope="col">Matcher</th><th scope="col">AUC</th><th scope="col">Precision</th><th scope="col">Recall</th><th scope="col">F1</th></tr></thead><tbody>${mode === 'semantic' ? row('MiniLM + lexical', test) : ''}${row('Lexical only', lexicalTest)}</tbody></table>
<p class="muted small">Scored on held-out pairs from a hand-labelled set of 46 fictional requirements (each with a true proof line, a pun that shares its words but not its meaning, and two unrelated lines), split by requirement: half trains, half tests. ${mode === 'semantic' ? `Weights, all non-negative so more similarity never lowers a score: ${weights.map((w) => w.toFixed(2)).join(', ')} (bias, lexical, semantic, both).` : 'Turn on the on-device model to see the neural matcher’s numbers.'}</p>
${card ? `<p class="muted small">${esc(card.name)}, ${esc(card.license)}, ${(card.bytes / 1e6).toFixed(1)} MB, quantized from the published ONNX export (worst cosine vs full precision ${card.worstCosineVsFp32}). SHA-256 <code>${esc(card.sha256.slice(0, 16))}…</code>, checked in your browser before it runs. It runs with ONNX Runtime WebAssembly in this tab; no text leaves the page.</p>` : ''}</details>`;
}

function panel(a: AgentRun, m: Mission) {
  const html = PANELS[a.id]?.(m);
  if (!html) return;
  const el = document.createElement('section');
  el.className = `card lab-p p-${a.id}`;
  el.setAttribute('aria-label', a.name);
  el.innerHTML = html;
  $('#lab-panels').append(el);
  if (a.id === 'proof') el.querySelector('#lab-pdf')?.addEventListener('click', () => void downloadPdf(m));
}

async function downloadPdf(m: Mission) {
  const note = $('#lab-pdf-note');
  note.textContent = 'Typesetting…';
  try {
    const { renderResumePdf, resumeFileName } = await import('@applypilot/core/tailoring/resume-pdf.ts');
    const { pdf, pages } = await renderResumePdf(m.final);
    const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
    Object.assign(document.createElement('a'), { href: url, download: resumeFileName(m.final.contact.name, m.job.company) }).click();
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
  const kpis: Array<[number, (n: number) => string, string]> = [
    [m.fit.score, (n) => String(Math.round(n)), 'skill fit / 100'],
    [m.odds?.kind === 'ranked' ? m.odds.odds : 0, (n) => (m.odds?.kind === 'ranked' ? `${n.toFixed(1)}×` : '—'), 'interview odds'],
    [m.evidence.pairs.filter((p) => p.unit !== null).length, (n) => `${Math.round(n)}/${m.evidence.reqs.length}`, 'requirements evidenced'],
    [m.optimum?.searched ?? 0, (n) => Math.round(n).toLocaleString('en-US'), 'pages searched'],
    [m.critic.ci.mean, (n) => signed(n), 'evidence lift (points)'],
    [m.verified, (n) => `${Math.round(n)}/${m.provenance.length}`, 'lines verified'],
  ];
  $('#lab-report').className = `card lab-report v-${v.call}`;
  $('#lab-report-body').innerHTML = `<p class="verdict"><span class="vc">${CALL[v.call]}</span> ${esc(v.text)}.</p><p class="muted small">${esc(v.why.join(' · '))} · ${plural(v.left, 'question')} left for the person · Submit never pressed</p>
<div class="kpis">${kpis.map(([, , label], i) => `<div><span class="kv" data-k="${i}">0</span><span class="kl">${esc(label)}</span></div>`).join('')}</div>`;
  kpis.forEach(([to, fmt], i) => countUp(document.querySelector<HTMLElement>(`[data-k="${i}"]`)!, to, fmt, fast));
  $('#lab-trace').hidden = false;
}

// ---------------------------------------------------------------- the run

let runId = 0;
let fellBack = false;
async function launch(scroll: boolean) {
  const id = ++runId;
  const status = $('#lab-status');
  const go = $<HTMLButtonElement>('#lab-go');
  const choice = $<HTMLSelectElement>('#lab-person').value;
  go.disabled = true;
  let m: Mission;
  try {
    const person = await personFor(choice);
    if (!person) {
      status.textContent = 'No resume saved in this browser yet. Add one on “Match my resume”, or pick a sample person.';
      return;
    }
    status.textContent = 'Loading the job…';
    const job = await resolveJob(choice);
    const url = $<HTMLInputElement>('#lab-url');
    url.removeAttribute('aria-invalid');
    if (typeof job === 'string') {
      status.textContent = job;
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
    const [{ runMission, textsToEmbed }] = await engine();
    fellBack = false;
    let cosine: ((a: string, b: string) => number | undefined) | undefined;
    if (card && $<HTMLInputElement>('#lab-model').checked) {
      try {
        const emb = await loadModel((t) => (status.textContent = t));
        status.textContent = 'Embedding the posting and the resume on this device…';
        const texts = textsToEmbed(job, person.master);
        const vecs = await emb.embed(texts);
        const by = new Map(texts.map((t, i) => [t, vecs[i]!]));
        cosine = (a, b) => {
          const x = by.get(a);
          const y = by.get(b);
          return x && y ? dot(x, y) : undefined;
        };
      } catch {
        fellBack = true;
      }
    }
    try {
      m = runMission(job, person, { today: day, cosine });
    } catch (e) {
      status.textContent = `This resume can’t be tailored yet: ${e instanceof Error ? e.message.slice(0, 160) : 'check it on the resume page'}.`;
      return;
    }
  } catch {
    status.textContent = 'Something went wrong loading the mission. Reload the page and try again.';
    return;
  } finally {
    go.disabled = false;
  }
  if (id !== runId) return;
  document.body.dataset.mission = 'running';
  const stage = $('#lab-stage');
  stage.hidden = false;
  $('#lab-log').innerHTML = '';
  $('#lab-panels').innerHTML = '';
  $('#lab-trace').hidden = true;
  $('#lab-report').className = 'card lab-report running';
  $('#lab-report-body').innerHTML = '<p class="verdict"><span class="vc">Running</span> Agents at work…</p>';
  $('#lab-target').innerHTML = `<span class="muted">Target</span> <strong>${esc(m.job.title)}</strong> · ${esc(m.job.company)}${m.job.url && m.job.url !== '#' ? ` · <a href="${esc(m.job.url)}" rel="noopener nofollow" target="_blank">posting ↗</a>` : ''} <span class="muted">· Candidate</span> <strong>${esc(m.person.name)}</strong>${m.person.fictional ? ' <span class="pill">fictional</span>' : ' <span class="pill ok">your resume</span>'}`;
  if (scroll) stage.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  status.textContent = `${fellBack ? 'The on-device model couldn’t start in this browser, so the lexical matcher ran. ' : ''}Computed in ${ms(m.totalMs)}. Replaying the trace…`;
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

function syncSource() {
  const mode = $<HTMLInputElement>('input[name="src"]:checked')?.value;
  for (const el of document.querySelectorAll<HTMLElement>('[data-src]')) el.hidden = el.dataset.src !== mode;
}

function init() {
  const sel = $<HTMLSelectElement>('#lab-person');
  sel.innerHTML = PERSONAS.map((p) => `<option value="${p.id}">${esc(p.label)} (fictional)</option>`).join('') + (getResume() ? '<option value="mine">My resume (saved in this browser)</option>' : '');
  for (const r of document.querySelectorAll<HTMLInputElement>('input[name="src"]')) r.addEventListener('change', syncSource);
  const job = params.get('job');
  if (job) {
    $<HTMLInputElement>('input[name="src"][value="url"]').checked = true;
    $<HTMLInputElement>('#lab-url').value = `${location.origin}${base}job/?id=${job.replace(/[^a-z0-9]/gi, '')}`;
    if (getResume()) sel.value = 'mine';
  }
  syncSource();
  $('#lab-form').addEventListener('submit', (e) => {
    e.preventDefault();
    void launch(true);
  });
  document.body.dataset.ready = '1';
  void offerModel();
  // Fetch the engine once the page has painted, so Launch is instant.
  const warm = () => void engine().catch(() => undefined);
  if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 1500 });
  else setTimeout(warm, 300);
  if (params.get('autorun') === '1' || job) void launch(!!job);
}

init();
