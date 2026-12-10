import { fitReport, postingChecks, type ResumeFacts } from '../fit.ts';
import { fullMatch, quickMatch } from '../match.ts';
import { esc, FIELD_LABELS, formatPay, jobType, LEVEL_LABELS, postedLabel, safeUrl, WORKPLACE_LABELS, type Job } from '../shared.ts';
import { hue, initials } from '../render.ts';
import type { TailorOutcome } from '../tailor.ts';
import { boot, getProfile, getResume, getTracked, setTracked, type TrackState } from './local.ts';

const { base, day } = boot();
const root = document.getElementById('job')!;
const id = new URLSearchParams(location.search).get('id') ?? '';

type Detail = Job & { locations: string[]; description: string; url: string; ats: string };

/** A summary, not the whole posting: the full text belongs to the employer, on their site. */
const EXCERPT = 1400;

function excerpt(text: string): string {
  if (text.length <= EXCERPT) return text;
  const cut = text.slice(0, EXCERPT);
  const end = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '));
  return `${cut.slice(0, end > EXCERPT * 0.6 ? end + 1 : EXCERPT).trim()} …`;
}


/** This visit's tailored resume, so saving the job doesn't throw it away. Never stored. */
let tailored: { out: TailorOutcome; url: string; file: string } | null = null;
let tailorProblems: string[] = [];
let tailorError = '';

function tailorBox(): string {
  const stored = getResume();
  if (!stored) {
    return `<section class="match-box" aria-labelledby="tailor-h"><h2 id="tailor-h">Tailored resume</h2><p class="small">Get a one-page resume for this job, made only from lines on your own resume. Add your resume first; it stays in this browser.</p><a class="btn ghost" href="${base}resume/">Add my resume</a></section>`;
  }
  return `<section class="match-box" aria-labelledby="tailor-h"><h2 id="tailor-h">Tailored resume</h2>
<p class="small">Picks the lines on your resume that fit this job best and fits them on one page. Every line is copied word for word; nothing is added or reworded. Made in this browser.</p>
<button class="btn solid" type="button" id="tailor">${tailored ? 'Tailor again' : 'Tailor my resume'}</button>
<div id="tailor-out" aria-live="polite"></div></section>`;
}

async function tailor(d: Detail) {
  const out = root.querySelector('#tailor-out');
  const stored = getResume();
  if (!out || !stored) return;
  const button = root.querySelector<HTMLButtonElement>('#tailor');
  if (button) button.disabled = true;
  out.innerHTML = '<p class="muted small" role="status">Building your resume…</p>';
  tailorError = '';
  try {
    const [{ resumeProblems, tailorResume }, { renderResumePdf, resumeFileName }] = await Promise.all([import('../tailor.ts'), import('@applypilot/core/tailoring/resume-pdf.ts')]);
    tailorProblems = resumeProblems(stored.master);
    if (tailored) URL.revokeObjectURL(tailored.url);
    tailored = null;
    if (!tailorProblems.length) {
      const res = await tailorResume(stored, getProfile()?.titles ?? [], { title: d.title, description: d.description ?? '' }, renderResumePdf);
      const url = res.pdf ? URL.createObjectURL(new Blob([res.pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })) : '';
      tailored = { out: res, url, file: resumeFileName(stored.master.contact.name, d.company) };
    }
  } catch {
    tailorProblems = [];
    tailorError = 'Something went wrong building the PDF. Refresh the page and try again.';
  }
  if (button) button.disabled = false;
  void drawTailored();
}

async function drawTailored() {
  const box = root.querySelector('#tailor-out');
  if (!box) return;
  if (tailorError) {
    box.innerHTML = `<p class="error small" role="alert">${esc(tailorError)}</p>`;
    return;
  }
  if (tailorProblems.length) {
    box.innerHTML = `<div class="error small" role="alert"><p>Your resume needs a few things first:</p><ul>${tailorProblems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul><p><a href="${base}resume/">Fix them on the resume page</a></p></div>`;
    return;
  }
  if (!tailored) return;
  const { out, url, file } = tailored;
  if (!out.ok || !url) {
    const { explainViolation } = await import('../tailor.ts');
    box.innerHTML = `<div class="error small" role="alert"><p>No resume was made:</p><ul>${out.violations.map((v) => `<li>${esc(explainViolation(v))}</li>`).join('')}</ul></div>`;
    return;
  }
  const r = out.resume;
  const list = (items: Array<{ title: string; bullets: Array<{ text: string }> }>) =>
    items.filter((x) => x.bullets.length).map((x) => `<p class="small"><strong>${esc(x.title)}</strong></p><ul class="small">${x.bullets.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul>`).join('');
  box.innerHTML = `<p class="ok small" role="status">Ready: one page, ${out.used} of your ${out.total} bullet points, picked for this job.</p>
<a class="btn solid" href="${esc(url)}" download="${esc(file)}">Download PDF</a>
<details class="tailored"><summary class="small">What’s on it</summary>
<p class="small">${esc(r.summary.text)}</p>
${list(r.experience.map((e) => ({ title: [e.title, e.company].filter(Boolean).join(", "), bullets: e.bullets })))}
${list(r.projects.map((p) => ({ title: p.name, bullets: p.bullets })))}
</details>
<p class="muted small">Read it over before you send it. Want different lines? Edit your resume, add it again, and tailor again.</p>`;
}

function resumeFacts(): ResumeFacts | undefined {
  const r = getResume()?.master;
  if (!r) return undefined;
  const text = [...r.summaries.map((x) => x.text), ...r.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]), ...r.skills.flatMap((x) => x.items), ...r.certifications].join('\n');
  return { education: r.education.map((e) => [e.line, e.detail].filter(Boolean).join(', ')), text };
}

/** Requirements that can rule someone out, quoted from the posting. Shown to every visitor; compared with the resume only in this browser. */
function checksBox(d: Detail): string {
  const checks = postingChecks(d.description ?? '', resumeFacts());
  if (!checks.length) return '';
  return `<section class="match-box checks" aria-labelledby="checks-h"><h2 id="checks-h">Check before you apply</h2><ul class="fit-list">${checks
    .map((c) => `<li><strong>${esc(c.title)}</strong><q class="quote">${esc(c.evidence)}</q>${c.you ? `<span class="muted">${esc(c.you)}</span>` : ''}</li>`)
    .join('')}</ul><p class="muted small">Quoted from the posting. Read the full posting to be sure.</p></section>`;
}

/** The Save and "I applied" buttons' pressed state and wording. */
function drawTrack(id: string) {
  const state = getTracked()[id]?.state;
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-track]')) {
    const on = b.dataset.track === state;
    b.setAttribute('aria-pressed', String(on));
    b.textContent = b.dataset.track === 'saved' ? (on ? 'Saved ✓' : 'Save') : on ? 'Applied ✓' : 'I applied';
  }
}

function render(d: Detail) {
  document.title = `${d.title} at ${d.company} · ApplyPilot`;
  const profile = getProfile();
  const tracked = getTracked()[d.id];
  const pay = formatPay(d.pay);
  const m = profile ? (d.description ? fullMatch(d, d.description, profile) : quickMatch(d, profile)) : null;
  const fit = profile ? fitReport(d, d.description ? d.description : null, profile) : null;
  const facts = [
    ['Location', d.locations.length ? d.locations.join(' · ') : d.workplace === 'remote' ? 'Remote' : 'Not listed'],
    ['Workplace', WORKPLACE_LABELS[d.workplace]],
    ['Type', jobType(d)],
    ['Level', LEVEL_LABELS[d.level]],
    ['Field', FIELD_LABELS[d.field]],
    ['Pay', pay || 'Not listed'],
    ['Posted', postedLabel(d.posted, day)],
  ];
  root.innerHTML = `
<p class="crumbs"><a href="${base}">← All jobs</a></p>
<header class="job-head">
<span class="logo big" style="--h:${hue(d.company)}" aria-hidden="true">${esc(initials(d.company))}</span>
<div><h1>${esc(d.title)}</h1><p class="lede"><a href="${base}?company=${encodeURIComponent(d.company)}&sort=new">${esc(d.company)}</a></p></div>
</header>
<div class="job-actions">
<a class="btn solid" href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener">Apply on ${esc(d.company)}’s site ↗</a>
<button class="btn ghost" type="button" data-track="saved" aria-pressed="${tracked?.state === 'saved'}">${tracked?.state === 'saved' ? 'Saved ✓' : 'Save'}</button>
<button class="btn ghost" type="button" data-track="applied" aria-pressed="${tracked?.state === 'applied'}">${tracked?.state === 'applied' ? 'Applied ✓' : 'I applied'}</button>
</div>
<div class="job-grid">
<section class="job-body" aria-labelledby="about-h">
<h2 id="about-h">About the role</h2>
${d.description ? `<div class="desc">${esc(excerpt(d.description))}</div>` : '<p class="muted">This company’s job board lists the details on the posting itself.</p>'}
<p><a href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener">Read the full posting on ${esc(d.company)}’s site ↗</a></p>
</section>
<aside class="job-side">
<dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v!)}</dd></div>`).join('')}</dl>
${
  m
    ? `<section class="match-box" aria-labelledby="fit-h"><h2 id="fit-h">Your fit: <span class="match ${m.score >= 70 ? 'hi' : m.score >= 50 ? 'mid' : 'lo'}">${m.score}%</span></h2>
${fit && fit.reasons.length ? `<h3 class="fit-h">Why it fits</h3><ul class="fit-list ok-list">${fit.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
${fit && fit.gaps.length ? `<h3 class="fit-h">Gaps</h3><ul class="fit-list gap-list">${fit.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
<p class="muted small">${m.full ? '' : 'Estimated from the title and listed skills; the company’s posting has the full requirements. '}Worked out in this browser from your resume. Only add a skill to your resume if you really have it.</p></section>`
    : `<section class="match-box"><h2>How well do you fit?</h2><p class="small">Add your resume to see a match score for every job. It stays in your browser.</p><a class="btn ghost" href="${base}resume/">Match my resume</a></section>`
}
${checksBox(d)}
${tailorBox()}
<p class="muted small">Listing read from ${esc(d.company)}’s public job board. Something wrong? <a href="${base}bot/#removal">Report it</a>.</p>
</aside></div>`;
  root.querySelector('#tailor')?.addEventListener('click', () => void tailor(d));
  void drawTailored();
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-track]')) {
    b.addEventListener('click', () => {
      const state = b.dataset.track as TrackState;
      const now = getTracked()[d.id];
      const ok = setTracked(d.id, now?.state === state ? null : { state, day, job: { id: d.id, title: d.title, company: d.company, location: d.locations[0] ?? '', url: d.url } });
      if (!ok) alert('This browser isn’t letting the site save anything (private window or storage turned off).');
      drawTrack(d.id); // in place: keeps focus and leaves a resume being tailored alone
    });
  }
}

async function load() {
  if (!/^[0-9a-z]{6,20}$/.test(id)) {
    root.innerHTML = `<h1>Job not found</h1><p><a href="${base}">See all open jobs</a></p>`;
    return;
  }
  try {
    const res = await fetch(`${base}d/${id}.json`);
    if (res.status === 404) {
      const t = getTracked()[id];
      root.innerHTML = `<h1>This job has closed</h1><p>${t ? `${esc(t.job.title)} at ${esc(t.job.company)} is no longer listed on the company’s board. ` : 'The company took this posting down. '}<a href="${base}">See open jobs</a></p>`;
      return;
    }
    if (!res.ok) throw new Error(String(res.status));
    render((await res.json()) as Detail);
  } catch {
    root.innerHTML = `<h1>Couldn’t load this job</h1><p>Check your connection and refresh. <a href="${base}">All jobs</a></p>`;
  }
}

void load();
