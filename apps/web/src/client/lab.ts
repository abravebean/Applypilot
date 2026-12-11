/**
 * Mission control (/lab/): pick a job (a sample, a link to a job on this site, or pasted text) and a resume
 * (a fictional person, or your own from /resume/), then watch eight agents work. The mission is computed at
 * once by lab/mission.ts; this page replays its trace line by line so it can be read, with the real times.
 * Nothing is sent anywhere and nothing typed here is stored.
 */
import { configFromSetup } from '@applypilot/core/onboard/setup.ts';
import { decodeIndex, esc, safeUrl, type IndexFile, type Job } from '../shared.ts';
import { PERSONAS, personaById, SAMPLE_JOBS } from '../lab/personas.ts';
import { runMission, type AgentRun, type LabJob, type LabPerson, type Mission } from '../lab/mission.ts';
import { boardRef, idForRef } from '../lab/url.ts';
import { fieldOf } from '@applypilot/crawler/src/classify.ts';
import { boot, getProfile, getResume } from './local.ts';

const { base, day } = boot();
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(location.search);

type Detail = Job & { description: string; url: string; locations?: string[] };

// ---------------------------------------------------------------- inputs

function personFor(choice: string): LabPerson | null {
  if (choice === 'mine') {
    const r = getResume();
    const p = getProfile();
    if (!r) return null;
    return { master: r.master, titles: p?.titles?.length ? p.titles : r.master.experience.map((e) => e.title), years: p?.years ?? 0, config: null, fictional: false, states: p?.states ?? [] };
  }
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

const PERSONA_FIELD: Record<string, Job['field']> = { swe: 'software', data: 'data', rn: 'healthcare' };

/** Resolves the job source the visitor chose into a posting, or a message saying why it couldn't. */
async function resolveJob(personaChoice: string): Promise<LabJob | string> {
  const mode = ($<HTMLInputElement>('input[name="src"]:checked')?.value ?? 'sample') as 'sample' | 'live' | 'url' | 'paste';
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
    const mine = getProfile()?.titles?.[0];
    const field = personaChoice === 'mine' ? (mine ? fieldOf(mine) : undefined) : PERSONA_FIELD[personaChoice];
    const pool = jobs.filter((j) => j.country !== 'intl' && (!field || j.field === field) && j.skills.length >= 3);
    const pick = (pool.length ? pool : jobs)[Math.floor(Math.random() * (pool.length || jobs.length))];
    const d = pick && (await jobFile(pick.id));
    return d ? fromDetail(d) : 'That job could not be opened. Press Launch again for another.';
  }
  if (mode === 'url') {
    const raw = $<HTMLInputElement>('#lab-url').value.trim();
    const own = /\/job\/?\?(?:.*&)?id=([a-z0-9]+)/i.exec(raw);
    const ref = boardRef(raw);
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

// ---------------------------------------------------------------- rendering

const ICON: Record<string, string> = { think: '›', tool: 'ƒ', ok: '✓', warn: '!', gap: '−', stop: '■' };
const ms = (n: number) => (n < 1 ? '<1 ms' : `${n.toFixed(n < 10 ? 1 : 0)} ms`);
const sleep = (t: number) => new Promise((r) => setTimeout(r, t));

function rail(m: Mission | null, active = -1) {
  const agents = m?.agents ?? [];
  $('#lab-rail').innerHTML = agents
    .map((a, i) => `<li class="agent ${i < active ? `done s-${a.status}` : i === active ? 'live' : 'idle'}" data-agent="${a.id}"><span class="dot" aria-hidden="true"></span><span class="an">${esc(a.name)}</span><span class="ar">${esc(a.role)}</span><span class="am">${i < active ? ms(a.ms) : i === active ? 'running' : ''}</span>${i < active ? `<span class="ah">${esc(a.headline)}</span>` : ''}</li>`)
    .join('');
}

function line(kind: string, text: string, agent: string) {
  const li = document.createElement('li');
  li.className = `tl k-${kind}`;
  li.innerHTML = `<span class="tg">${esc(agent)}</span><span class="ti" aria-hidden="true">${ICON[kind] ?? '›'}</span><span class="tt">${esc(text)}</span>`;
  const log = $('#lab-log');
  log.append(li);
  log.scrollTop = log.scrollHeight;
}

function ring(score: number, label: string) {
  const c = 2 * Math.PI * 42;
  return `<svg viewBox="0 0 100 100" class="ring" role="img" aria-label="${esc(label)}: ${score} out of 100"><circle cx="50" cy="50" r="42" class="rt"/><circle cx="50" cy="50" r="42" class="rv" style="stroke-dasharray:${((score / 100) * c).toFixed(1)} ${c.toFixed(1)}"/><text x="50" y="55" text-anchor="middle">${score}</text></svg>`;
}

function spark(values: number[]) {
  if (values.length < 2) values = [values[0] ?? 0, values[0] ?? 0];
  const lo = Math.min(...values) - 2, hi = Math.max(...values) + 2;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 200).toFixed(1)},${(48 - ((v - lo) / (hi - lo)) * 44).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 200 50" class="spark" role="img" aria-label="Score by generation: ${values.join(', ')}"><polyline points="${pts}"/>${values.map((v, i) => `<circle cx="${((i / (values.length - 1)) * 200).toFixed(1)}" cy="${(48 - ((v - lo) / (hi - lo)) * 44).toFixed(1)}" r="2.6"/>`).join('')}</svg>`;
}

const bar = (x: number, label: string) => `<span class="mbar" title="${esc(label)} ${Math.round(x * 100)}%"><i style="width:${Math.round(x * 100)}%"></i></span>`;

const PANELS: Record<string, (m: Mission) => string> = {
  skills: (m) => `<h3>Fit</h3><div class="fitrow">${ring(m.fit.score, 'Fit')}<div><p class="big">${m.fit.score}<small>/100</small></p><p class="muted small">${m.fit.matched.length} of ${m.asked.length} asked skills on the resume</p></div></div>
<ul class="chips">${m.asked.map((s) => `<li class="chip ${s.have ? 'have' : 'miss'} c-${s.context}" title="${s.context}, weight ${s.weight}">${s.have ? '✓' : '·'} ${esc(s.skill)}</li>`).join('')}</ul>
${m.fit.gaps.length ? `<ul class="gaps">${m.fit.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}`,
  walls: (m) => `<h3>Deal-breakers</h3>${m.checks.length ? `<ul class="gaps">${m.checks.map((c) => `<li><strong>${esc(c.title)}</strong><q>${esc(c.evidence)}</q>${c.you ? `<span class="muted"> ${esc(c.you)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="okline">None found: no clearance, citizenship, sponsorship, degree-only or spam wording.</p>'}`,
  odds: (m) => {
    const o = m.odds;
    if (!o) return '<h3>Interview odds</h3><p class="muted">Needs your work-authorization answers, which a resume doesn’t state, so it is skipped rather than guessed.</p>';
    if (o.kind === 'excluded') return `<h3>Interview odds</h3><p class="stopline">Excluded: ${o.walls.map((w) => esc(w.id)).join(', ')}</p>`;
    return `<h3>Interview odds</h3><p class="big">${o.odds.toFixed(2)}×<small> a typical application · ${esc(o.tier)}</small></p>
<ul class="factors">${o.reasons.map((r) => `<li class="e-${r.effect}"><span class="fx">×${r.multiplier.toFixed(2)}</span><span>${esc(r.text)}</span><span class="basis b-${r.basis}">${r.basis}</span></li>`).join('')}</ul>
<p class="muted small">Multipliers start as labelled priors (“guess”, or “observed” from public data) and are tuned only by a person's real outcomes.</p>`;
  },
  swarm: (m) => {
    const s = m.swarm;
    const rows = [...s.candidates].sort((a, b) => b.wins - a.wins || b.screen.total - a.screen.total);
    return `<h3>Tailoring swarm <span class="pill">simulated screeners</span></h3>
<table class="board-t"><thead><tr><th scope="col">Strategy</th><th scope="col">ATS</th><th scope="col">Manager</th><th scope="col">Skim</th><th scope="col">Score</th><th scope="col">Wins</th></tr></thead><tbody>
${rows.map((c) => `<tr class="${c.id === s.champion ? 'champ' : ''}"><th scope="row">${esc(c.name)}<span class="muted small">${esc(c.idea)}</span></th><td>${bar(c.screen.ats, 'ATS')}</td><td>${bar(c.screen.manager, 'Manager')}</td><td>${bar(c.screen.skim, 'Skim')}</td><td class="num">${c.valid ? c.screen.total : '✕'}</td><td class="num">${c.wins}</td></tr>`).join('')}
</tbody></table>
<div class="evo"><div><p class="muted small">Champion evolves: ${s.generations.length - 1} generation${s.generations.length === 2 ? '' : 's'}, ${s.generations.reduce((n, g) => n + g.tried, 0)} mutants, each checked by the validator</p>${spark(s.generations.map((g) => g.best))}</div>
<div class="ab"><span class="muted small">A/B vs production default</span><p class="big ${s.lift > 0 ? 'up' : ''}">${s.lift >= 0 ? '+' : ''}${s.lift}</p><span class="muted small">${s.baseline.screen.total} → ${s.evolved.screen.total}</span></div></div>
<ol class="moves">${s.generations.slice(1).map((g) => `<li><span class="num">${g.best}</span> ${esc(g.move)}</li>`).join('')}</ol>`;
  },
  proof: (m) => `<h3>Every line is yours <span class="pill ok">${m.violations.length ? 'refused' : 'validator passed'}</span></h3>
<ol class="prov">${m.provenance.map((p) => `<li><span class="pw">${esc(p.where)}</span><span class="pt">${esc(p.text)}</span><span class="ps">✓ ${esc(p.source)}</span></li>`).join('')}</ol>
<div class="dl"><button class="btn solid" type="button" id="lab-pdf">Download tailored resume (PDF)</button><span class="muted small" id="lab-pdf-note"></span></div>`,
  writer: (m) => `<h3>Cover letter</h3><pre class="lab-letter">${esc(m.letter.text)}</pre>${m.letter.tone.length ? `<p class="muted small">Tone hints: ${m.letter.tone.map(esc).join('; ')}</p>` : '<p class="okline">Tone check: nothing machine-sounding.</p>'}`,
  pilot: (m) => `<h3>Form pilot <span class="pill">dry run · mock form</span></h3>
<table class="form-t"><tbody>${m.form.map((r) => `<tr class="o-${r.outcome}"><th scope="row">${esc(r.label)}${r.required ? ' <span aria-label="required">*</span>' : ''}</th><td>${r.outcome === 'filled' ? esc(r.value) : r.outcome === 'asks-you' ? '<span class="ask">Left for you</span>' : '<span class="muted">Skipped</span>'}<span class="muted small">${esc(r.why)}</span></td></tr>`).join('')}</tbody></table>
<p class="wall"><button class="btn" type="button" disabled aria-describedby="wall-why">Submit</button><span id="wall-why">Blocked. Nothing is ever sent from this page; real submissions need the person.</span></p>`,
};

function panel(a: AgentRun, m: Mission) {
  const html = PANELS[a.id]?.(m);
  if (!html) return;
  const el = document.createElement('section');
  el.className = `card lab-p p-${a.id}`;
  el.innerHTML = html;
  $('#lab-panels').append(el);
  if (a.id === 'proof') el.querySelector('#lab-pdf')?.addEventListener('click', () => void downloadPdf(m));
}

async function downloadPdf(m: Mission) {
  const note = $('#lab-pdf-note');
  note.textContent = 'Typesetting…';
  const { renderResumePdf, resumeFileName } = await import('@applypilot/core/tailoring/resume-pdf.ts');
  const { pdf, pages } = await renderResumePdf(m.final);
  const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: resumeFileName(m.final.contact.name, m.job.company) });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  note.textContent = `${pages} page${pages === 1 ? '' : 's'}, made in your browser.`;
}

function exportTrace(m: Mission) {
  const data = { tool: 'ApplyPilot mission control', day, job: { title: m.job.title, company: m.job.company }, person: m.person.fictional ? m.person.name : 'your resume', totalMs: Math.round(m.totalMs * 10) / 10, agents: m.agents.map((a) => ({ id: a.id, ms: Math.round(a.ms * 10) / 10, status: a.status, headline: a.headline, trace: a.lines })) };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'mission-trace.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---------------------------------------------------------------- the run

let runId = 0;
async function launch() {
  const id = ++runId;
  const status = $('#lab-status');
  const choice = $<HTMLSelectElement>('#lab-person').value;
  const person = personFor(choice);
  if (!person) {
    status.textContent = 'No resume saved in this browser yet. Add one on “Match my resume”, or pick a sample person.';
    return;
  }
  status.textContent = 'Resolving the job…';
  $('#lab-go').setAttribute('disabled', '');
  const job = await resolveJob(choice === 'mine' ? 'mine' : choice);
  $('#lab-go').removeAttribute('disabled');
  if (typeof job === 'string') {
    status.textContent = job;
    return;
  }
  let m: Mission;
  try {
    m = runMission(job, person, { today: day });
  } catch (e) {
    status.textContent = `This resume can’t be tailored yet: ${e instanceof Error ? e.message.slice(0, 160) : 'check it on the resume page'}.`;
    return;
  }
  document.body.dataset.mission = 'running';
  $('#lab-stage').hidden = false;
  $('#lab-log').innerHTML = '';
  $('#lab-panels').innerHTML = '';
  $('#lab-report').hidden = true;
  $('#lab-target').innerHTML = `<span class="muted">Target</span> <strong>${esc(job.title)}</strong> · ${esc(job.company)}${job.url && job.url !== '#' ? ` · <a href="${esc(job.url)}" rel="noopener nofollow" target="_blank">posting ↗</a>` : ''} <span class="muted">· Candidate</span> <strong>${esc(m.person.name)}</strong>${m.person.fictional ? ' <span class="pill">fictional</span>' : ' <span class="pill ok">your resume</span>'}`;
  status.textContent = `Computed in ${ms(m.totalMs)}. Replaying the trace…`;
  const fast = reduced || $<HTMLInputElement>('#lab-instant').checked;
  const pace = Number(params.get('pace') ?? (fast ? 0 : 28));
  for (let i = 0; i < m.agents.length; i++) {
    if (id !== runId) return;
    const a = m.agents[i]!;
    rail(m, i);
    for (const l of a.lines) {
      line(l.kind, l.text, a.name);
      if (pace) await sleep(pace);
      if (id !== runId) return;
    }
    panel(a, m);
    if (pace) await sleep(pace * 4);
  }
  rail(m, m.agents.length);
  const s = m.swarm;
  $('#lab-report').hidden = false;
  $('#lab-report-body').innerHTML = `<div class="kpis">
<div><span class="kv">${m.fit.score}</span><span class="kl">fit / 100</span></div>
<div><span class="kv">${m.odds && m.odds.kind === 'ranked' ? `${m.odds.odds.toFixed(1)}×` : '—'}</span><span class="kl">interview odds</span></div>
<div><span class="kv">${s.lift >= 0 ? '+' : ''}${s.lift}</span><span class="kl">swarm lift vs default</span></div>
<div><span class="kv">${m.provenance.length}/${m.provenance.length}</span><span class="kl">lines verbatim</span></div>
<div><span class="kv">${m.form.filter((r) => r.outcome === 'asks-you').length}</span><span class="kl">questions left for the person</span></div>
<div><span class="kv">${ms(m.totalMs)}</span><span class="kl">compute, in your browser</span></div></div>`;
  $('#lab-trace').onclick = () => exportTrace(m);
  status.textContent = `Done. ${m.agents.length} agents, ${m.agents.reduce((n, a) => n + a.lines.length, 0)} trace lines, ${ms(m.totalMs)} of compute, 0 network calls after the job loaded.`;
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
    void launch();
  });
  document.body.dataset.ready = '1';
  if (params.get('autorun') === '1' || job) void launch();
}

init();
