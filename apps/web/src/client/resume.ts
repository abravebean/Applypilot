import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { redated } from '@applypilot/core/onboard/dates.ts';
import { parseResume, pdfLines, textLines, toYearMonth } from '@applypilot/core/onboard/parse-resume.ts';
import { asWritten, profileFromDraft, skillSources, type MatchProfile, type SkillSource } from '../match.ts';
import { profileAfterEdit } from '../profile-edit.ts';
import { esc } from '../shared.ts';
import { readyForPdf } from './pdf-help.ts';
import { DATE, firstJob, headingsNote, resumeProblems } from '../resume-checks.ts';
import { addResume, boot, deleteEverything, listResumes, MAX_RESUMES, removeResume, renameResume, useResume, getGoogle, getProfile, getResume, getTipsOff, saveGoogle, saveProfile, saveResume, setTipsOff } from './local.ts';
import { showGoogleButton } from './google.ts';
import { draftFromEdit, draftFromForm, formFromMaster, limitsFor, MAX_JOBS, type StartJob } from '@applypilot/core/onboard/start-resume.ts';
import { resumeTips, type ResumeTip } from '@applypilot/core/onboard/resume-tips.ts';
import { canPrint, NAME_LETTERS } from '@applypilot/core/tailoring/printable.ts';
import { fullResume } from '@applypilot/core/tailoring/validator.ts';

const { base, google } = boot();
const root = document.getElementById('resume-root')!;
const MAX_BYTES = 10 * 1024 * 1024;
const NO_STORAGE = 'This browser isn’t letting the site save anything (private window or storage turned off).';
/** True while the resume on screen is the one saved in this browser (so a change to it is saved right away). */
let inBrowser = false;
/** True while a second resume is being added: saving keeps the one here beside it. */
let adding = false;
/** A new screen starts at its top: the long form's buttons are far down the page. */
const toTop = () => {
  window.scrollTo(0, 0);
  // The button pressed is gone with the old screen: a keyboard or screen reader goes on from the new one's title.
  intro[0]!.tabIndex = -1;
  intro[0]!.focus({ preventScroll: true });
};
/** What was saved when this screen was drawn, to notice a change made on another page or tab since. */
let drawn = '';
const stamp = () => JSON.stringify([getResume(), getProfile()]);
/**
 * True when what is saved changed elsewhere since this screen was drawn (a keyword added on a job page in another
 * tab, say). The screen then shows the latest and says so, instead of saving its older copy over it.
 */
function movedOn(): boolean {
  if (!inBrowser || drawn === stamp()) return false;
  drawn = stamp();
  const p = getProfile();
  if (p) {
    reviewView(p);
    root.insertAdjacentHTML('afterbegin', '<p class="note" role="status" id="moved-on">Your resume changed on another page. This is the latest.</p>');
  } else {
    inBrowser = false;
    pickView();
  }
  toTop();
  return true;
}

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

/** The page's title and introduction: how to add a resume, or the one already here. */
const intro = [...document.querySelectorAll<HTMLElement>('#resume-app > h1, #resume-app > .lede')];
function heading(have: boolean) {
  intro[0]!.textContent = have ? 'My resume' : 'Add my resume';
  if (intro[1]) intro[1].hidden = have;
}

function pickView(error = '') {
  heading(false);
  const have = Boolean(getProfile());
  if (!have) adding = false;
  const back = have ? `<p class="crumbs"><button type="button" class="linkish" id="keep-mine">← Back to my resume</button></p>${adding ? '<p class="small">This one is kept beside the resume you have. You choose which one to use.</p>' : '<p class="small">This one takes the place of the resume you have, once you save it.</p>'}` : '';
  // Name and email from Google are an extra: the resume comes first, and the word that they are in stands above it.
  const fromGoogle = Boolean(getGoogle());
  root.innerHTML = `${back}${fromGoogle ? googleBox() : ''}
<div class="card drop">
<label class="file"><input type="file" id="pdf" accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"><span class="btn solid">Choose your resume (PDF or Word)</span></label>
<p class="muted small">Your file isn’t uploaded or kept. What you confirm next is saved only in this browser.</p>
<p class="start-cta"><strong>No resume yet?</strong> <button class="btn ghost" type="button" id="start">Start one here</button> <span class="muted small">2 minutes.</span></p>
<details><summary>Or paste your resume as text</summary><label class="sr" for="paste">Resume text</label><textarea id="paste" rows="10" placeholder="Paste your resume here"></textarea><button class="btn ghost" type="button" id="use-text">Use this text</button></details>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
</div>${fromGoogle ? '' : googleBox()}`;
  wireGoogle();
  root.querySelector('#keep-mine')?.addEventListener('click', showMine);
  root.querySelector<HTMLInputElement>('#pdf')!.addEventListener('change', async (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (file.size > MAX_BYTES) return pickView('That file is over 10 MB. A resume PDF is usually well under 1 MB.');
    root.innerHTML = '<p class="muted" role="status">Reading your resume…</p>';
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Word files are zips ("PK"); everything else is read as a PDF.
      const word = bytes[0] === 0x50 && bytes[1] === 0x4b;
      const lines = word ? await (await import('../docx.ts')).docxLines(bytes) : (readyForPdf(), await pdfLines(bytes));
      if (lines.length < 3) return pickView(word ? 'No text found in that Word file. Paste your resume as text instead.' : 'No text found in that PDF (it may be a scanned image). Paste your resume as text instead.');
      fresh(parseResume(lines));
    } catch {
      pickView('That file couldn’t be read. Save it as PDF or Word (.docx), or paste the text.');
    }
  });
  root.querySelector('#start')!.addEventListener('click', () => startView());
  root.querySelector('#use-text')!.addEventListener('click', () => {
    const text = root.querySelector<HTMLTextAreaElement>('#paste')!.value;
    if (text.trim().length < 40) return pickView('Paste the whole resume: job titles, dates and skills.');
    fresh(parseResume(textLines(text)));
  });
}

/** The resume saved here, as it is now. */
function showMine() {
  adding = false;
  const p = getProfile();
  if (!p) return pickView();
  inBrowser = true;
  drawn = stamp();
  reviewView(p);
  toTop();
}

/** The resumes kept here, when there is more than one: which is in use, and a tap to use, rename or delete another. */
function shelfHtml(): string {
  const all = listResumes();
  if (!inBrowser || all.length < 2) return '';
  return `<section class="card shelf" aria-labelledby="shelf-h"><h2 id="shelf-h">Your resumes</h2><ul>${all
    .map((r) => `<li${r.inUse ? ' class="on"' : ''}><span class="shelf-name">${esc(r.name)}</span>${r.inUse ? '<span class="tag">In use</span>' : `<button type="button" class="btn ghost sm" data-use="${esc(r.id)}" aria-label="Use ${esc(r.name)}">Use</button>`}<button type="button" class="linkish small" data-rename="${esc(r.id)}" aria-label="Rename ${esc(r.name)}">Rename</button><button type="button" class="linkish small" data-drop="${esc(r.id)}" aria-label="Delete ${esc(r.name)}">Delete</button></li>`)
    .join('')}</ul></section>`;
}
function wireShelf() {
  root.querySelector('.shelf')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (movedOn()) return;
    const { use, rename, drop } = b.dataset;
    const named = (id: string) => listResumes().find((r) => r.id === id)?.name ?? '';
    if (use !== undefined) {
      if (!useResume(use)) return void alert(NO_STORAGE);
      showMine();
      root.querySelector<HTMLElement>('#shelf-h')?.scrollIntoView({ block: 'nearest' });
    } else if (rename !== undefined) {
      const li = b.closest('li')!;
      li.innerHTML = `<form class="shelf-edit"><label class="sr" for="shelf-new">Name of this resume</label><input id="shelf-new" maxlength="40" value="${esc(named(rename))}"><button class="btn ghost sm">Save</button></form>`;
      const input = li.querySelector('input')!;
      input.focus();
      input.select();
      li.querySelector('form')!.addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (!renameResume(rename, input.value)) return void alert(NO_STORAGE);
        drawShelf();
      });
    } else if (drop !== undefined && confirm(`Delete the resume “${named(drop)}”? Your saved jobs stay.`)) {
      if (!removeResume(drop)) return void alert(NO_STORAGE);
      if (drop) drawShelf();
      else showMine();
    }
  });
}
function drawShelf() {
  root.querySelector('.shelf')?.remove();
  root.insertAdjacentHTML('afterbegin', shelfHtml());
  wireShelf();
}

/** A resume just read or typed: shown for checking, and not saved until the person says so. */
function fresh(draft: ReturnType<typeof parseResume>) {
  inBrowser = false;
  reviewView(profileFromDraft(draft), false, draft.master);
  toTop();
}

/** A resume being changed on the form: what it holds now, and whether it is already saved in this browser. */
interface Editing {
  master: MasterResume;
  profile: MatchProfile;
  saved: boolean;
  /** The field a checkup tip pointed at: a field's name, or `job:<n>` / `dates:<n>`. */
  focus?: string;
  /** Skills that tip puts in the skills box, for the person to keep or take out before saving. */
  add?: string[];
}

/** One job on the form; the first is open, the others are folded until needed. Filled in when a resume is being edited. */
function jobFields(i: number, job?: StartJob, open = i === 0): string {
  const f = (name: string, label: string, attrs = '', value = '') => `<label>${label}<input name="${name}-${i}" ${attrs} value="${esc(value)}"></label>`;
  // A month picker holds a month. A year alone, as some resumes give, is kept as typed in a plain box.
  const date = (name: string, label: string, hint: string, value = '') => f(name, label, /^(\d{4}-\d{2})?$/.test(value) ? `type="month" placeholder="${hint}"` : `placeholder="${hint} or 2021"`, value);
  const title = job ? [job.title, job.company].filter(Boolean).join(' at ') : '';
  return `<details class="start-job"${open ? ' open' : ''}><summary>${title ? esc(title) : i === 0 ? 'Your most recent job' : `Another job (${i + 1})`}</summary>
<p class="muted small">Volunteer, school and family work count too.${i === 0 && !job ? ' No work yet? Leave this empty.' : ''}</p>
${f('title', 'Job title', 'placeholder="Cashier" autocomplete="organization-title"', job?.title)}${f('company', 'Where', 'placeholder="Corner Mart"', job?.company)}${f('location', 'City <span class="muted small">(optional)</span>', 'placeholder="Tulsa, OK"', job?.location)}
<div class="dates">${date('start', 'Started', 'Jun 2021', job?.start)}${date('end', 'Ended', 'Jun 2023', job?.end)}<label class="check"><input type="checkbox" name="now-${i}"${job?.now ? ' checked' : ''}> I still work here</label></div>
<label>What you did <span class="muted small">(one per line, e.g. “Served 200 customers a day”)</span><textarea name="did-${i}" rows="${Math.max(4, (job?.did.split('\n').length ?? 0) + 1)}">${esc(job?.did ?? '')}</textarea></label>
${job ? '<button class="linkish small" type="button" data-clear-job>Remove this job</button>' : ''}</details>`;
}

/**
 * "No resume yet?": a short form in the person's own words, read into the same draft a resume file gives.
 * The same form, filled in, changes a resume that is already here (typed or read from a file).
 */
function startView(edit?: Editing) {
  heading(Boolean(edit));
  const g = getGoogle();
  const was = edit ? formFromMaster(edit.master) : null;
  const jobCount = edit ? limitsFor(edit.master).jobs : MAX_JOBS;
  const focusJob = Number(edit?.focus?.match(/^(?:job:|dates:|title-)(\d+)$/)?.[1] ?? -1);
  const adding = edit?.add ?? [];
  const kept = edit ? [edit.master.projects.length && 'projects', edit.master.certifications.length && 'certifications'].filter(Boolean).join(' and ') : '';
  root.innerHTML = `<form class="card review" id="start-form">
<p class="lede">${edit ? 'Change anything. Your words stay exactly as you type them.' : 'Fill in what you can. You can fix it next.'}</p>
${kept ? `<p class="muted small">Your ${kept} stay as they are.</p>` : ''}
<fieldset><legend>About you</legend>
<label>Name<input name="name" required autocomplete="name" value="${esc(was?.name ?? g?.name ?? '')}"></label>
<label>Email<input name="email" type="email" autocomplete="email" value="${esc(was?.email ?? g?.email ?? '')}"></label>
<label>Phone<input name="phone" autocomplete="tel" value="${esc(was?.phone ?? '')}"></label>
<label>City and state<input name="location" placeholder="Tulsa, OK" autocomplete="address-level2" value="${esc(was?.location ?? '')}"></label>
<label>A sentence about you <span class="muted small">(optional; the top of your resume)</span><textarea name="summary" rows="${was && was.summary.length > 160 ? 4 : 2}" placeholder="Dependable team member with two years in retail.">${esc(was?.summary ?? '')}</textarea></label></fieldset>
<fieldset><legend>Work</legend>${Array.from({ length: jobCount }, (_, i) => jobFields(i, was?.jobs[i], i === 0 || i === focusJob)).join('')}</fieldset>
<fieldset><legend>School and skills</legend>
<label>School, training or certificates <span class="muted small">(one per line)</span><textarea name="education" rows="${Math.max(2, (was?.education.split('\n').length ?? 0) + 1)}" placeholder="Central High School, diploma, 2021">${esc(was?.education ?? '')}</textarea></label>
<label>Skills <span class="muted small">(separate with commas)</span><input name="skills" placeholder="Cash handling, customer service, Spanish" value="${esc([was?.skills, ...adding].filter(Boolean).join(', '))}"${adding.length ? ' aria-describedby="added"' : ''}></label>${adding.length ? `<p class="ok small" id="added">Added at the end: ${esc(adding.join(', '))}. Take out any you don’t want, then save.</p>` : ''}</fieldset>
<p class="error" role="alert" id="start-err" hidden></p>
<div class="row-actions"><button class="btn solid" type="submit">${edit ? (edit.saved ? 'Save changes' : 'Done') : 'Next: check it'}</button><button class="btn ghost" type="button" id="back">${edit ? 'Cancel' : 'Back'}</button></div></form>`;
  root.querySelector('#back')!.addEventListener('click', () => {
    if (!edit) pickView();
    else if (movedOn()) return;
    else reviewView(edit.profile, false, edit.master);
    toTop();
  });
  // Emptied here, the job is gone once the form is saved (Cancel keeps it).
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-clear-job]'))
    b.addEventListener('click', () => {
      const box = b.closest('details')!;
      for (const el of box.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
        if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = false;
        else el.value = '';
      }
      const summary = box.querySelector('summary')!;
      summary.textContent = 'Job removed';
      box.open = false;
      b.remove();
      summary.focus();
    });
  // A checkup tip opens the form at the box that fixes it.
  const name = edit?.focus?.replace(/^job:/, 'did-').replace(/^dates:/, 'start-');
  const field = name ? root.querySelector<HTMLElement>(`[name="${CSS.escape(name)}"]`) : null;
  if (field) {
    field.focus();
    field.scrollIntoView({ block: 'center' });
  } else toTop();
  root.querySelector<HTMLFormElement>('#start-form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const v = (k: string) => String(fd.get(k) ?? '');
    const jobs: StartJob[] = Array.from({ length: jobCount }, (_, i) => ({ title: v(`title-${i}`), company: v(`company-${i}`), location: v(`location-${i}`), start: v(`start-${i}`), end: v(`end-${i}`), now: fd.get(`now-${i}`) === 'on', did: v(`did-${i}`) }));
    const input = { name: v('name'), email: v('email'), phone: v('phone'), location: v('location'), summary: v('summary'), jobs, education: v('education'), skills: v('skills') };
    const draft = edit ? draftFromEdit(edit.master, input) : draftFromForm(input);
    // Nothing typed is dropped quietly: a half-filled job or a missing name is shown here, with the form kept as typed.
    if (draft.warnings.length) {
      const err = root.querySelector<HTMLElement>('#start-err')!;
      err.textContent = draft.warnings.join(' ');
      err.hidden = false;
      err.scrollIntoView({ block: 'center' });
      return;
    }
    if (edit) {
      // Changed on another page while this form was open: saving would undo that, so it waits (what was typed stays).
      if (edit.saved && drawn !== stamp()) {
        const err = root.querySelector<HTMLElement>('#start-err')!;
        err.textContent = 'Your resume changed on another page while this was open. Press Cancel to see the latest, then make your change again.';
        err.hidden = false;
        err.scrollIntoView({ block: 'center' });
        return;
      }
      const profile = profileAfterEdit(edit.profile, edit.master, draft.master);
      // A resume that was already saved is saved again right away; a new one still waits for "Save and see matches".
      if (edit.saved && !(saveProfile(profile) && saveResume({ v: 1, master: draft.master }))) return void alert(NO_STORAGE);
      if (edit.saved) drawn = stamp();
      reviewView(profile, edit.saved, draft.master);
    } else fresh(draft);
    toTop();
  });
}

/** How many fixes the resume check shows at once: do or skip one and the next takes its place. */
const TIPS_SHOWN = 3;
/** Without these an employer can't reach them or a tailored resume can't be made, so they can't be skipped. */
const NEEDED: ReadonlySet<string> = new Set(['name', 'email', 'dates']);
/** What "Skip" remembers: the kind of fix, and for a spelling the word itself. */
const tipKey = (t: ResumeTip) => (t.rule === 'spelling' || t.rule === 'unlisted' ? `${t.rule}:${t.text}` : t.rule);

/** The resume check: the three changes that help most, each with a button that opens the form at the right box. */
function checkHtml(m: MasterResume): string {
  const all = resumeTips(m);
  const off = new Set(getTipsOff());
  const left = all.filter((t) => NEEDED.has(t.rule) || !off.has(tipKey(t)));
  const tips = left.slice(0, TIPS_SHOWN);
  const skipped = all.length - left.length;
  const back = skipped ? `<button class="linkish small" type="button" id="tips-back">Show ${skipped} skipped</button>` : '';
  if (!tips.length) return `<p class="ok small" id="kit-ok">${skipped ? '✓ Nothing left to fix.' : '✓ Looks good. Nothing to fix.'}${back && ` ${back}`}</p>`;
  const quote = (t: ResumeTip) => (t.line ? `<q>${esc(t.line.length > 70 ? `${t.line.slice(0, 69).trimEnd()}…` : t.line)}</q>${t.more ? ` <span class="muted">+${t.more} more</span>` : ''}<br>` : '');
  return `<h3 class="kit-fix" id="fixes" tabindex="-1">Resume check: ${tips.length} quick ${tips.length === 1 ? 'fix' : 'fixes'}</h3>
<ol class="tips">${tips.map((t, i) => `<li><button type="button" class="tip" data-tip="${i}">${quote(t)}${esc(t.text)}</button>${NEEDED.has(t.rule) ? '' : `<button type="button" class="linkish small tip-skip" data-skip="${esc(tipKey(t))}" aria-label="Skip: ${esc(t.text)}">Skip</button>`}</li>`).join('')}</ol>
${left.length > tips.length || back ? `<p class="muted small" id="tips-more">${left.length > tips.length ? `${left.length - tips.length} more after ${tips.length === 1 ? 'this' : 'these'}. ` : ''}${back}</p>` : ''}`;
}

/** "Your resume": download it, change it, and the resume check. */
function kitHtml(m: MasterResume): string {
  return `<section class="card kit" aria-labelledby="kit-h"><h2 id="kit-h">Your resume</h2>
<div class="row-actions"><button class="btn solid" type="button" id="kit-pdf">Download PDF</button><button class="btn ghost" type="button" id="kit-edit">Edit</button></div>
<p class="small" id="kit-note" role="status"></p>
<div id="resume-check">${checkHtml(m)}</div></section>`;
}

let pdfUrl = '';
/** The whole resume as a PDF, made in this browser and saved to the device. */
async function downloadPdf(m: MasterResume, button: HTMLButtonElement, note: HTMLElement) {
  if (!canPrint(m.contact.name)) return void (note.textContent = `${NAME_LETTERS}, then try again.`);
  button.disabled = true;
  note.textContent = 'Making your PDF…';
  try {
    const { renderResumePdf, resumeFileName } = await import('@applypilot/core/tailoring/resume-pdf.ts');
    const { pdf, pages } = await renderResumePdf(fullResume(m));
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    pdfUrl = URL.createObjectURL(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }));
    const file = resumeFileName(m.contact.name);
    // The link stays on the page, for browsers that don't start a download by themselves.
    note.innerHTML = `Downloaded${pages > 1 ? ` (${pages} pages)` : ''}. <a href="${esc(pdfUrl)}" download="${esc(file)}">Get it again</a>${pages > 1 ? '<br>Each job page can make a one-page version for that job.' : ''}`;
    note.querySelector('a')!.click();
  } catch {
    note.textContent = 'The PDF couldn’t be made. Refresh the page and try again.';
  }
  button.disabled = false;
}

function reviewView(p: MatchProfile, saved = false, master: MasterResume | null = getResume()?.master ?? null) {
  let skills = [...p.skills];
  // Google's name and email fill what the resume leaves blank, here as in the fields below.
  const g = getGoogle();
  const shown = master && { ...master, contact: { ...master.contact, name: master.contact.name || g?.name || '', email: master.contact.email || g?.email || '' } };
  heading(true);
  // Someone new checks and saves first; their resume to download and fix comes after that.
  const kit = shown ? kitHtml(shown) : '';
  root.innerHTML = `${shelfHtml()}
${saved ? `<p class="ok" role="status">Saved in this browser. <a href="${base}?sort=match#near">See your matches →</a></p>` : '<p class="lede">Check what was found. Fix anything that’s wrong, then save.</p>'}
${saved || inBrowser ? kit : ''}
<form class="card review" id="review">
<label>Job titles you’ve held or want <span class="muted small">(one per line)</span><textarea name="titles" rows="4" required>${esc(p.titles.join('\n'))}</textarea></label>
${p.titles.length ? '' : `<div class="first-jobs" role="group" aria-label="First jobs"><p class="muted small">${master?.experience.length ? 'What work would you like? Tap any:' : 'No jobs on your resume yet? That’s fine. Tap work you’d like:'}</p>${FIRST_JOBS.map((j) => `<button type="button" class="qchip" data-first-job="${j}" aria-pressed="false">${j}</button>`).join(' ')}</div>`}
<fieldset><legend>Skills on your resume</legend><p class="muted small">Tap a skill to remove it.</p><div class="tags" id="skills"></div>
<div class="add"><label class="sr" for="add-skill">Add a skill</label><input id="add-skill" placeholder="Add a skill you have"><button class="btn ghost" type="button" id="add">Add</button></div></fieldset>
<label>Years of experience<input type="number" name="years" min="0" max="60" step="0.5" value="${p.years}"></label>
<label>Where do you want to work? <span class="muted small">(empty for anywhere)</span><input name="near" value="${esc(p.near ?? master?.contact.location ?? '')}" placeholder="Phoenix, AZ" autocomplete="address-level2"></label>
<details class="more-states"${p.states.length ? ' open' : ''}><summary>Or pick whole states</summary><fieldset class="states"><legend class="sr">US states</legend>
<p class="muted small" id="states-hint">Ticked states are used instead of the city. <span id="states-count" role="status"></span> <button class="linkish" type="button" id="states-clear">Clear all</button></p>
<div class="state-grid" aria-describedby="states-hint">${Object.entries(STATE_NAMES)
    .map(([code, name]) => `<label class="state"><input type="checkbox" name="state" value="${code}"${p.states.includes(code) ? ' checked' : ''}><span>${esc(name)}</span></label>`)
    .join('')}</div></fieldset></details>
<label class="check"><input type="checkbox" name="remote" ${p.remoteOk ? 'checked' : ''}> Remote jobs are fine</label>
${tailorFields(master, saved)}
<div class="row-actions"><button class="btn solid" type="submit">Save and see matches</button>${inBrowser ? '' : '<button class="btn ghost" type="button" id="replace">Choose another file</button>'}</div>
${inBrowser ? `<div class="row-actions more-resumes">${listResumes().length < MAX_RESUMES ? '<button class="btn ghost" type="button" id="add-another">Add another resume</button>' : `<span class="muted small">You have ${MAX_RESUMES} resumes, the most this browser keeps.</span>`}<button class="btn ghost" type="button" id="replace">Replace this resume</button></div>` : ''}
</form>
${saved || inBrowser ? '' : kit}
<section class="card danger"><h2>Your data</h2><p class="small">Everything above, including your resume’s text, is stored only in this browser. Deleting it also clears your saved and applied jobs.</p><button class="btn ghost" type="button" id="delete">Delete my data</button></section>`;
  wireShelf();
  root.querySelector('#add-another')?.addEventListener('click', () => {
    if (movedOn()) return;
    adding = true;
    pickView();
    toTop();
  });
  const tags = root.querySelector('#skills')!;
  const words = master ? asWritten(master) : new Map<string, string>();
  const sources = master ? skillSources(master) : new Map<string, Set<SkillSource>>();
  const GROUPS: Array<[SkillSource | 'other', string]> = [
    ['skills', 'In your Skills section'],
    ['experience', 'Used in your work experience'],
    ['projects', 'Used in your projects'],
    ['rest', 'Elsewhere on your resume'],
    ['other', 'Added by you'],
  ];
  const drawSkills = () => {
    if (!skills.length) {
      tags.innerHTML = '<p class="muted small">No skills found. Add the ones you have.</p>';
      return;
    }
    // Each skill sits under the first place it appears (Skills list, then experience, then projects).
    const placed = (s: string): SkillSource | 'other' => (['skills', 'experience', 'projects', 'rest'] as const).find((k) => sources.get(s)?.has(k)) ?? 'other';
    const chip = (s: string) => `<button type="button" class="tag removable" data-s="${esc(s)}" aria-label="Remove ${esc(words.get(s) ?? s)}">${esc(words.get(s) ?? s)} ×</button>`;
    tags.innerHTML = GROUPS.map(([key, label]) => ({ label, items: skills.filter((s) => placed(s) === key) }))
      .filter((g) => g.items.length)
      .map((g) => `<div class="skill-group"><h3 class="small">${g.label}</h3>${g.items.map(chip).join(' ')}</div>`)
      .join('');
  };
  drawSkills();
  const stateBoxes = [...root.querySelectorAll<HTMLInputElement>('input[name="state"]')];
  const countStates = () => {
    const n = stateBoxes.filter((b) => b.checked).length;
    root.querySelector('#states-count')!.textContent = n ? `${n} selected.` : 'None.';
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
      const at = [...tags.querySelectorAll<HTMLElement>('[data-s]')].findIndex((b) => b.dataset.s === s);
      skills = skills.filter((x) => x !== s);
      drawSkills();
      // The button pressed is gone: the keyboard goes on from the next skill.
      const left = tags.querySelectorAll<HTMLElement>('[data-s]');
      (left[Math.min(at, left.length - 1)] ?? addInput).focus();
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
  const titlesBox = root.querySelector<HTMLTextAreaElement>('textarea[name="titles"]')!;
  const listed = () => titlesBox.value.split('\n').map((t) => t.trim()).filter(Boolean);
  const firstJobs = root.querySelectorAll<HTMLButtonElement>('[data-first-job]');
  const drawFirstJobs = () => firstJobs.forEach((b) => b.setAttribute('aria-pressed', String(listed().includes(b.dataset.firstJob!))));
  for (const b of firstJobs)
    b.addEventListener('click', () => {
      const job = b.dataset.firstJob!;
      titlesBox.value = (listed().includes(job) ? listed().filter((t) => t !== job) : [...listed(), job]).join('\n');
      drawFirstJobs();
    });
  titlesBox.addEventListener('input', drawFirstJobs);
  addInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
  for (const b of root.querySelectorAll('#replace, [data-replace]')) b.addEventListener('click', () => {
      if (inBrowser) adding = false;
      pickView();
    });
  root.querySelector('#delete')!.addEventListener('click', () => {
    if (!confirm('Delete your resume profile and saved jobs from this browser?')) return;
    deleteEverything();
    inBrowser = false;
    root.innerHTML = `<p class="ok" role="status">Deleted. Nothing from your resume is stored here any more.</p>`;
    setTimeout(() => pickView(), 1500);
  });
  const form = root.querySelector<HTMLFormElement>('#review')!;
  /** The profile as the form has it now, saved or not. */
  const readProfile = (fd: FormData): MatchProfile => ({
    v: 1,
    titles: String(fd.get('titles') ?? '').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 10),
    ...(p.skip ? { skip: p.skip } : {}),
    // Skills the person removed are dropped; skills they typed are kept as their own words.
    skillItems: [...new Set([...p.skillItems.filter((i) => skills.includes(i.toLowerCase()) || skills.some((s) => i.toLowerCase().includes(s))), ...skills.filter((s) => !p.skills.includes(s))])],
    skills,
    years: Math.max(0, Math.min(60, Number(fd.get('years')) || 0)),
    ...(p.study ? { study: p.study } : {}),
    near: String(fd.get('near') ?? '').trim().slice(0, 80),
    states: [...new Set(fd.getAll('state').map(String).filter((s) => s in STATE_NAMES))],
    remoteOk: fd.get('remote') === 'on',
  });
  if (master) {
    // Both use the resume as the fields below have it now, so nothing typed there is left behind.
    const now = () => withEdits(master, new FormData(form));
    const edit = (tip?: ResumeTip) => {
      if (!movedOn()) startView({ master: now(), profile: readProfile(new FormData(form)), saved: inBrowser, ...(tip ? { focus: tip.field } : {}), ...(tip?.add ? { add: tip.add } : {}) });
    };
    root.querySelector('#kit-edit')!.addEventListener('click', () => edit());
    const check = root.querySelector<HTMLElement>('#resume-check')!;
    check.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || !shown) return;
      const off = getTipsOff();
      if (b.dataset.tip) return edit(resumeTips(shown).filter((t) => NEEDED.has(t.rule) || !off.includes(tipKey(t)))[Number(b.dataset.tip)]);
      setTipsOff(b.dataset.skip ? [...off, b.dataset.skip] : []);
      check.innerHTML = checkHtml(shown);
      // The button pressed is gone: a keyboard or screen reader goes on from the new list.
      const next = check.querySelector<HTMLElement>('#fixes') ?? check.querySelector<HTMLElement>('#tips-back');
      next?.focus();
    });
    const pdf = root.querySelector<HTMLButtonElement>('#kit-pdf')!;
    pdf.addEventListener('click', () => {
      if (!movedOn()) void downloadPdf(now(), pdf, root.querySelector<HTMLElement>('#kit-note')!);
    });
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (movedOn()) return;
    const fd = new FormData(form);
    const next = readProfile(fd);
    const nextMaster = master ? withEdits(master, fd) : null;
    if (adding && !inBrowser && getProfile() ? !addResume(next, nextMaster ? { v: 1, master: nextMaster } : null) : !saveProfile(next) || (nextMaster && !saveResume({ v: 1, master: nextMaster }))) {
      alert(NO_STORAGE);
      return;
    }
    // The button says "Save and see matches", so it goes straight to them (ranked for this resume).
    // "#near" starts the list around the place typed above. The place itself is not in the link: links are sent to the host.
    // Coming back shows what is saved: pressing Save there again must not add the same resume twice.
    adding = false;
    inBrowser = true;
    drawn = '';
    // From a search on the list ("Rank them for me"), it goes back to that search instead, which has its own place.
    const back = new URLSearchParams(new URLSearchParams(location.hash.slice(1)).get('back') ?? '');
    back.set('sort', 'match');
    back.delete('page');
    location.assign(String(back) !== 'sort=match' ? `${base}?${back}` : `${base}?sort=match#near`);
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
  const note = headingsNote(m);
  // Read from the resume and rarely wrong, so it is folded; open when something in it needs the person.
  const open = problems.length > 0 || Boolean(dates) || !c.email || !c.phone;
  return `<details class="more-states" id="resume-details"${open ? ' open' : ''}><summary>Name, contact, education</summary><fieldset><legend class="sr">Name, contact, education</legend>
<p class="small">${firstJob(m) ? `No jobs found, and that’s fine for a first job. On each job page you can build a one-page resume from your education, skills and activities.${m.sections?.length ? ' If your resume does list jobs, add it again as a PDF.' : ''}` : `Found ${roles} ${roles === 1 ? 'role' : 'roles'} with ${lines} bullet ${lines === 1 ? 'point' : 'points'}. Resumes made for a job use only these lines, word for word.`}</p>
<label>Name<input name="c-name" value="${esc(c.name)}" autocomplete="name"></label>
<label>Email<input name="c-email" value="${esc(c.email)}" autocomplete="email"></label>
<label>Phone<input name="c-phone" value="${esc(c.phone)}" autocomplete="tel"></label>
<label>City and state or province <span class="muted small">(from the top of your resume)</span><input name="c-location" value="${esc(c.location)}" placeholder="Dallas, TX or Toronto, ON" autocomplete="address-level2"></label>
<label>Summary <span class="muted small">(the top of every tailored resume; your own words)</span><textarea name="summary" rows="3">${esc(m.summaries.find((x) => x.approved)?.text ?? m.summaries[0]?.text ?? '')}</textarea></label>
${dates}
<label>Education <span class="muted small">(one per line: school, degree, dates; shown as written on your resume)</span><textarea name="education" rows="${Math.max(3, m.education.length + 1)}" placeholder="State University, B.S. Biology, 2019">${esc(m.education.map(eduText).join('\n'))}</textarea></label>
${ownSections(m)}
${problems.length ? `<div class="${saved ? 'error' : 'note'} small" role="${saved ? 'alert' : 'note'}"><p>Before you can tailor:</p><ul>${problems.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
</fieldset></details>${note ? `<p class="note small" id="headings-note">${esc(note)}</p>` : ''}`;
}

const eduText = (e: MasterResume['education'][number]) => (e.detail ? `${e.line} | ${e.detail}` : e.line);

/** The resume's other sections (Clubs, Volunteering, ...), named so the person sees they are kept, each on its own. */
function ownSections(m: MasterResume): string {
  const other = (m.sections ?? []).filter((s) => s.kind === 'other' && s.lines?.length).map((s) => s.heading);
  const kept = other.length ? `<p class="small" id="own-sections">Also kept as their own sections, word for word: ${other.map(esc).join(', ')}.</p>` : '';
  return kept;
}

/** Work that asks for no experience, offered to someone whose resume lists no job yet. */
const FIRST_JOBS = ['Cashier', 'Retail Associate', 'Stocker', 'Barista', 'Server', 'Host', 'Warehouse Associate', 'Receptionist', 'Caregiver', 'Customer Service Representative', 'Cleaner'];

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
      fd.has(`start-${i}`) ? redated(e, month(v(`start-${i}`)), fd.get(`now-${i}`) === 'on' ? 'present' : month(v(`end-${i}`))) : e,
    ),
  };
}

const existing = getProfile();
if (existing) {
  inBrowser = true;
  drawn = stamp();
  reviewView(existing);
} else pickView();
// Back to this page after a change made on another one: show what is saved now.
window.addEventListener('pageshow', (e) => {
  if (!e.persisted || !root.querySelector('#review')) return;
  if (inBrowser && !drawn) showMine();
  else movedOn();
});
