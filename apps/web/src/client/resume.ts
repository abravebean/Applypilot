import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { parseResume, pdfLines, textLines, toYearMonth } from '@applypilot/core/onboard/parse-resume.ts';
import { profileFromDraft, skillSources, type MatchProfile, type SkillSource } from '../match.ts';
import { esc } from '../shared.ts';
import { DATE, resumeProblems } from '../resume-checks.ts';
import { boot, deleteEverything, getGoogle, getProfile, getResume, saveGoogle, saveProfile, saveResume } from './local.ts';
import { showGoogleButton } from './google.ts';
import { draftFromForm, MAX_JOBS, type StartJob } from '@applypilot/core/onboard/start-resume.ts';

const { base, google } = boot();
const root = document.getElementById('resume-root')!;
const MAX_BYTES = 10 * 1024 * 1024;

/** Optional: fill name and email from Google first. Google's script loads only after this button is pressed. */
function googleBox(): string {
  if (!google) return '';
  const g = getGoogle();
  return `<div class="card g-setup">${g ? `<p class="ok small" role="status">Using ${esc(g.name || g.email)}${g.name && g.email ? ` (${esc(g.email)})` : ''} from Google. Now choose your resume.</p>` : `<p class="small"><strong>Set up faster with Google</strong> <span class="muted">(optional)</span>: fills your name and email. Only those two are kept, in this browser.</p><div id="g-slot"><button type="button" class="btn ghost" id="g-start">Continue with Google</button></div>`}</div>`;
}
function wireGoogle() {
  const start = root.querySelector<HTMLButtonElement>('#g-start');
  if (!start || !google) return;
  start.addEventListener('click', async () => {
    start.disabled = true;
    start.textContent = 'Loading Google…';
    try {
      await showGoogleButton(google, root.querySelector<HTMLElement>('#g-slot')!, (p) => {
        saveGoogle(p);
        pickView();
      });
    } catch (e) {
      start.disabled = false;
      start.textContent = 'Continue with Google';
      root.querySelector('#g-slot')!.insertAdjacentHTML('beforeend', `<p class="error" role="alert">${esc((e as Error).message)}</p>`);
    }
  });
}

function pickView(error = '') {
  root.innerHTML = `${googleBox()}
<div class="card drop">
<label class="file"><input type="file" id="pdf" accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"><span class="btn solid">Choose your resume (PDF or Word)</span></label>
<p class="muted small">Read in this browser; the file itself isn’t kept. What you confirm next (your resume’s text, used for matching and tailored resumes) is saved only in this browser.</p>
<p class="start-cta"><strong>No resume yet?</strong> <button class="btn ghost" type="button" id="start">Start one here</button> <span class="muted small">2 minutes.</span></p>
<details><summary>Or paste your resume as text</summary><label class="sr" for="paste">Resume text</label><textarea id="paste" rows="10" placeholder="Paste your resume here"></textarea><button class="btn ghost" type="button" id="use-text">Use this text</button></details>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
</div>`;
  wireGoogle();
  root.querySelector<HTMLInputElement>('#pdf')!.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > MAX_BYTES) return pickView('That file is over 10 MB. A resume PDF is usually well under 1 MB.');
    root.innerHTML = '<p class="muted" role="status">Reading your resume…</p>';
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Word files are zips ("PK"); everything else is read as a PDF.
      const word = bytes[0] === 0x50 && bytes[1] === 0x4b;
      const lines = word ? textLines((await (await import('../docx.ts')).docxLines(bytes)).join('\n')) : await pdfLines(bytes);
      if (lines.length < 3) return pickView(word ? 'No text found in that Word file. Paste your resume as text instead.' : 'No text found in that PDF (it may be a scanned image). Paste your resume as text instead.');
      const draft = parseResume(lines);
      reviewView(profileFromDraft(draft), false, draft.master);
    } catch {
      pickView('That file couldn’t be read. Save it as PDF or Word (.docx), or paste the text.');
    }
  });
  root.querySelector('#start')!.addEventListener('click', () => startView());
  root.querySelector('#use-text')!.addEventListener('click', () => {
    const text = root.querySelector<HTMLTextAreaElement>('#paste')!.value;
    if (text.trim().length < 40) return pickView('Paste the whole resume: job titles, dates and skills.');
    const draft = parseResume(textLines(text));
    reviewView(profileFromDraft(draft), false, draft.master);
  });
}

/** One job on the start form; the first is open, the others are folded until needed. */
function jobFields(i: number): string {
  const f = (name: string, label: string, attrs = '') => `<label>${label}<input name="${name}-${i}" ${attrs}></label>`;
  return `<details class="start-job"${i === 0 ? ' open' : ''}><summary>${i === 0 ? 'Your most recent job' : `Another job (${i + 1})`}</summary>
<p class="muted small">Volunteer, school and family work count too.</p>
${f('title', 'Job title', 'placeholder="Cashier" autocomplete="organization-title"')}${f('company', 'Where', 'placeholder="Corner Mart"')}${f('location', 'City <span class="muted small">(optional)</span>', 'placeholder="Tulsa, OK"')}
<div class="dates">${f('start', 'Started', 'type="month" placeholder="Jun 2021"')}${f('end', 'Ended', 'type="month" placeholder="Jun 2023"')}<label class="check"><input type="checkbox" name="now-${i}"> I still work here</label></div>
<label>What you did <span class="muted small">(one per line, e.g. “Served 200 customers a day”)</span><textarea name="did-${i}" rows="4"></textarea></label></details>`;
}

/** "No resume yet?": a short form in the person's own words, read into the same draft a resume file gives. */
function startView() {
  const g = getGoogle();
  root.innerHTML = `<form class="card review" id="start-form">
<p class="lede">Fill in what you can. You can fix it next.</p>
<fieldset><legend>About you</legend>
<label>Name<input name="name" required autocomplete="name" value="${esc(g?.name ?? '')}"></label>
<label>Email<input name="email" type="email" autocomplete="email" value="${esc(g?.email ?? '')}"></label>
<label>Phone<input name="phone" autocomplete="tel"></label>
<label>City and state<input name="location" placeholder="Tulsa, OK" autocomplete="address-level2"></label>
<label>A sentence about you <span class="muted small">(optional; the top of your resume)</span><textarea name="summary" rows="2" placeholder="Dependable team member with two years in retail."></textarea></label></fieldset>
<fieldset><legend>Work</legend>${Array.from({ length: MAX_JOBS }, (_, i) => jobFields(i)).join('')}</fieldset>
<fieldset><legend>School and skills</legend>
<label>School, training or certificates <span class="muted small">(one per line)</span><textarea name="education" rows="2" placeholder="Central High School, diploma, 2021"></textarea></label>
<label>Skills <span class="muted small">(separate with commas)</span><input name="skills" placeholder="Cash handling, customer service, Spanish"></label></fieldset>
<p class="error" role="alert" id="start-err" hidden></p>
<div class="row-actions"><button class="btn solid" type="submit">Next: check it</button><button class="btn ghost" type="button" id="back">Back</button></div></form>`;
  root.querySelector('#back')!.addEventListener('click', () => pickView());
  root.querySelector<HTMLFormElement>('#start-form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const v = (k: string) => String(fd.get(k) ?? '');
    const jobs: StartJob[] = Array.from({ length: MAX_JOBS }, (_, i) => ({ title: v(`title-${i}`), company: v(`company-${i}`), location: v(`location-${i}`), start: v(`start-${i}`), end: v(`end-${i}`), now: fd.get(`now-${i}`) === 'on', did: v(`did-${i}`) }));
    const draft = draftFromForm({ name: v('name'), email: v('email'), phone: v('phone'), location: v('location'), summary: v('summary'), jobs, education: v('education'), skills: v('skills') });
    // Nothing typed is dropped quietly: a half-filled job or a missing name is shown here, with the form kept as typed.
    if (draft.warnings.length) {
      const err = root.querySelector<HTMLElement>('#start-err')!;
      err.textContent = draft.warnings.join(' ');
      err.hidden = false;
      err.scrollIntoView({ block: 'center' });
      return;
    }
    reviewView(profileFromDraft(draft), false, draft.master);
  });
}

function reviewView(p: MatchProfile, saved = false, master: MasterResume | null = getResume()?.master ?? null) {
  let skills = [...p.skills];
  root.innerHTML = `
${saved ? `<p class="ok" role="status">Saved in this browser. <a href="${base}?sort=match">See your matches →</a></p>` : '<p class="lede">Check what was found. Fix anything that’s wrong, then save.</p>'}
<form class="card review" id="review">
<label>Job titles you’ve held or want <span class="muted small">(one per line)</span><textarea name="titles" rows="4" required>${esc(p.titles.join('\n'))}</textarea></label>
<fieldset><legend>Skills on your resume</legend><p class="muted small">Grouped by where they appear on your resume. Tap a skill to remove it.</p><div class="tags" id="skills"></div>
<div class="add"><label class="sr" for="add-skill">Add a skill</label><input id="add-skill" placeholder="Add a skill you have"><button class="btn ghost" type="button" id="add">Add</button></div></fieldset>
<label>Years of experience<input type="number" name="years" min="0" max="60" step="0.5" value="${p.years}"></label>
<fieldset class="states"><legend>Where would you work? <span class="muted small">(US states)</span></legend>
<p class="muted small" id="states-hint">Tick the states you’d take a job in. Leave all unticked if anywhere is fine. <span id="states-count" role="status"></span> <button class="linkish" type="button" id="states-clear">Clear all</button></p>
<div class="state-grid" aria-describedby="states-hint">${Object.entries(STATE_NAMES)
    .map(([code, name]) => `<label class="state"><input type="checkbox" name="state" value="${code}"${p.states.includes(code) ? ' checked' : ''}><span>${esc(name)}</span></label>`)
    .join('')}</div></fieldset>
<label class="check"><input type="checkbox" name="remote" ${p.remoteOk ? 'checked' : ''}> Remote jobs are fine</label>
${tailorFields(master, saved)}
<div class="row-actions"><button class="btn solid" type="submit">Save and see matches</button><button class="btn ghost" type="button" id="replace">Use a different resume</button></div>
</form>
<section class="card danger"><h2>Your data</h2><p class="small">Everything above, including your resume’s text, is stored only in this browser. Deleting it also clears your saved and applied jobs.</p><button class="btn ghost" type="button" id="delete">Delete my data</button></section>`;
  const tags = root.querySelector('#skills')!;
  const sources = master ? skillSources(master) : new Map<string, Set<SkillSource>>();
  const GROUPS: Array<[SkillSource | 'other', string]> = [
    ['skills', 'In your Skills section'],
    ['experience', 'Used in your work experience'],
    ['projects', 'Used in your projects'],
    ['other', 'Added by you'],
  ];
  const drawSkills = () => {
    if (!skills.length) {
      tags.innerHTML = '<p class="muted small">No skills found. Add the ones you have.</p>';
      return;
    }
    // Each skill sits under the first place it appears (Skills list, then experience, then projects).
    const placed = (s: string): SkillSource | 'other' => (['skills', 'experience', 'projects'] as const).find((k) => sources.get(s)?.has(k)) ?? 'other';
    const chip = (s: string) => `<button type="button" class="tag removable" data-s="${esc(s)}" aria-label="Remove ${esc(s)}">${esc(s)} ×</button>`;
    tags.innerHTML = GROUPS.map(([key, label]) => ({ label, items: skills.filter((s) => placed(s) === key) }))
      .filter((g) => g.items.length)
      .map((g) => `<div class="skill-group"><h3 class="small">${g.label}</h3>${g.items.map(chip).join(' ')}</div>`)
      .join('');
  };
  drawSkills();
  const stateBoxes = [...root.querySelectorAll<HTMLInputElement>('input[name="state"]')];
  const countStates = () => {
    const n = stateBoxes.filter((b) => b.checked).length;
    root.querySelector('#states-count')!.textContent = n ? `${n} selected.` : 'Anywhere.';
  };
  for (const b of stateBoxes) b.addEventListener('change', countStates);
  root.querySelector('#states-clear')!.addEventListener('click', () => {
    for (const b of stateBoxes) b.checked = false;
    countStates();
  });
  countStates();
  tags.addEventListener('click', (e) => {
    const s = (e.target as HTMLElement).closest<HTMLElement>('[data-s]')?.dataset.s;
    if (s) {
      skills = skills.filter((x) => x !== s);
      drawSkills();
    }
  });
  const addInput = root.querySelector<HTMLInputElement>('#add-skill')!;
  const add = () => {
    const v = addInput.value.trim().toLowerCase();
    if (v && !skills.includes(v)) skills = [...skills, v].sort();
    addInput.value = '';
    drawSkills();
  };
  root.querySelector('#add')!.addEventListener('click', add);
  addInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
  for (const b of root.querySelectorAll('#replace, [data-replace]')) b.addEventListener('click', () => pickView());
  root.querySelector('#delete')!.addEventListener('click', () => {
    if (!confirm('Delete your resume profile and saved jobs from this browser?')) return;
    deleteEverything();
    root.innerHTML = `<p class="ok" role="status">Deleted. Nothing from your resume is stored here any more.</p>`;
    setTimeout(() => pickView(), 1500);
  });
  root.querySelector<HTMLFormElement>('#review')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const states = fd.getAll('state').map(String).filter((s) => s in STATE_NAMES);
    const next: MatchProfile = {
      v: 1,
      titles: String(fd.get('titles') ?? '').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 10),
      // Skills the person removed are dropped; skills they typed are kept as their own words.
      skillItems: [...new Set([...p.skillItems.filter((i) => skills.includes(i.toLowerCase()) || skills.some((s) => i.toLowerCase().includes(s))), ...skills.filter((s) => !p.skills.includes(s))])],
      skills,
      years: Math.max(0, Math.min(60, Number(fd.get('years')) || 0)),
      states: [...new Set(states)],
      remoteOk: fd.get('remote') === 'on',
    };
    const nextMaster = master ? withEdits(master, fd) : null;
    if (!saveProfile(next) || (nextMaster && !saveResume({ v: 1, master: nextMaster }))) {
      alert('This browser isn’t letting the site save anything (private window or storage turned off).');
      return;
    }
    // The button says "Save and see matches", so it goes straight to them (ranked for this resume).
    location.assign(`${base}?sort=match`);
  });
}


/** The parts of the resume that go on a tailored copy and that the person may need to fill in or fix. */
function tailorFields(m: MasterResume | null, saved: boolean): string {
  if (!m) {
    return `<fieldset><legend>Tailored resumes</legend><p class="small">To build a one-page resume for a job from your own resume, <button class="linkish" type="button" data-replace>add your resume again</button>. Your current matching profile stays as it is until you save.</p></fieldset>`;
  }
  // Google's name and email fill what the resume leaves blank; the resume's own wins.
  const g = getGoogle();
  const c = { ...m.contact, name: m.contact.name || g?.name || '', email: m.contact.email || g?.email || '' };
  const roles = m.experience.length;
  const lines = [...m.experience, ...m.projects].reduce((n, x) => n + x.bullets.length, 0);
  const problems = resumeProblems(m);
  const dates = m.experience
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => !DATE.test(e.start) || !DATE.test(e.end))
    .map(
      ({ e, i }) => `<div class="dates"><span class="small">${esc([e.title, e.company].filter(Boolean).join(' at '))}</span>
<label>Started<input name="start-${i}" value="${esc(e.start === 'present' ? '' : e.start)}" placeholder="Jun 2015 or 2015"></label>
<label>Ended<input name="end-${i}" value="${esc(e.end === 'present' ? '' : e.end)}" placeholder="Dec 2018 or 2018"></label>
<label class="check"><input type="checkbox" name="now-${i}" ${e.end === 'present' ? 'checked' : ''}> I still work here</label></div>`,
    )
    .join('');
  return `<fieldset><legend>Tailored resumes</legend>
<p class="small">Found ${roles} ${roles === 1 ? 'role' : 'roles'} with ${lines} bullet points. On each job page you can build a one-page resume that uses only these lines, word for word.</p>
<label>Name<input name="c-name" value="${esc(c.name)}" autocomplete="name"></label>
<label>Email<input name="c-email" value="${esc(c.email)}" autocomplete="email"></label>
<label>Phone<input name="c-phone" value="${esc(c.phone)}" autocomplete="tel"></label>
<label>City and state or province <span class="muted small">(from the top of your resume)</span><input name="c-location" value="${esc(c.location)}" placeholder="Dallas, TX or Toronto, ON" autocomplete="address-level2"></label>
<label>Summary <span class="muted small">(the top of every tailored resume; your own words)</span><textarea name="summary" rows="3">${esc(m.summaries.find((x) => x.approved)?.text ?? m.summaries[0]?.text ?? '')}</textarea></label>
${dates}
<label>Education <span class="muted small">(one per line: school, degree, dates; shown as written on your resume)</span><textarea name="education" rows="${Math.max(3, m.education.length + 1)}" placeholder="State University, B.S. Biology, 2019">${esc(m.education.map(eduText).join('\n'))}</textarea></label>
${problems.length ? `<div class="${saved ? 'error' : 'note'} small" role="${saved ? 'alert' : 'note'}"><p>Before you can tailor:</p><ul>${problems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
</fieldset>`;
}

const eduText = (e: MasterResume['education'][number]) => (e.detail ? `${e.line} | ${e.detail}` : e.line);

/** The resume with what the person typed in the review form. Bullets, titles and companies are never edited here. */
function withEdits(m: MasterResume, fd: FormData): MasterResume {
  const v = (k: string) => String(fd.get(k) ?? '').trim();
  const summary = v('summary').replace(/\s+/g, ' ');
  // Whatever the person typed, read the same way as dates on a resume; a month is never filled in for them.
  const month = (s: string) => (s ? toYearMonth(s).slice(0, 40) : '');
  return {
    ...m,
    contact: { ...m.contact, name: v('c-name'), email: v('c-email'), phone: v('c-phone'), location: v('c-location') },
    summaries: [{ id: m.summaries[0]?.id ?? 'sum-resume', approved: true, text: summary }],
    education: String(fd.get('education') ?? '')
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim().slice(0, 300))
      .filter(Boolean)
      .map((l) => m.education.find((e) => eduText(e) === l) ?? { line: l }),
    experience: m.experience.map((e, i) =>
      fd.has(`start-${i}`) ? { ...e, start: month(v(`start-${i}`)), end: fd.get(`now-${i}`) === 'on' ? 'present' : month(v(`end-${i}`)) } : e,
    ),
  };
}

const existing = getProfile();
if (existing) reviewView(existing);
else pickView();
