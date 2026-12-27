import { fitReport, postingChecks, type ResumeFacts } from '../fit.ts';
import { fullMatch, ownLines, quickMatch } from '../match.ts';
import { profileAfterEdit } from '../profile-edit.ts';
import type { TypicalPay } from '../typical-pay.ts';
import { postingHtml } from '../posting-text.ts';
import { readPack } from './asked.ts';
import { atsScan, canUnpack, closedStates, companyUrl, dataUrl, esc, extensionFills, fetchAgain, FIELD_LABELS, FLAG, formatPay, fromPack, inWords, OFFER, OFFER_LABELS, offersIn, onUsajobs, siteOf, payTheOtherWay, SHIFT_LABELS, shiftsIn, jobType, levelSaid, whose, minutesToApply, moreLinks, packOf, postedLabel, safeUrl, shortPlace, WORKPLACE_LABELS, wpOf, type Job, type More } from '../shared.ts';
import { hue, initials, TIME_NOTE } from '../render.ts';
import type { TailorOutcome } from '../tailor.ts';
import { contactAnswers } from '../answers.ts';
import { appliedIn, restOf, stepOf } from '../apply-list.ts';
import { copyFrom } from './copy.ts';
import { askAfterAFew, askQuickFeedback } from './quick-feedback.ts';
import { reportHtml, setupReport } from './report.ts';
import { lengthChips, mountStory } from './story.ts';
import { minutesLabel } from '@applypilot/core/apply/form-time.ts';
import { boot, resumePicker, useResume, getAnswers, getApplyList, getGoogle, getProfile, getResume, getTracked, saveProfile, saveResume, setApplyList, setTracked, type Tracked, type TrackState, markSeen, getHiddenCompanies, setHiddenCompanies } from './local.ts';
import { appliedBefore } from '../history.ts';
import { glassdoorInterviewUrl, interviewPrep, standardQuestions } from '../interview.ts';
import { linkedinJobTitleUrl, linkedinPeopleUrl, linkedinRecruitersUrl } from '../linkedin.ts';
import { personsDay, recruiterNote, referralNote, shortDay } from '../follow-up.ts';
import type { LeftJob } from '../left-jobs.ts';
import { leftPackOf } from '../packs.ts';
import { alsoAsks, askLabel } from '../also-asks.ts';
import { PAY_CHECK_LABELS, payAnswer, payCheck, payNote } from '../pay-check.ts';
import { setupWords } from './words.ts';
import { proofFor } from '@applypilot/core/tailoring/why-here.ts';
import { deadlineOf } from '@applypilot/core/discovery/deadline.ts';
import { paysOnlyCommission } from '@applypilot/core/discovery/pay.ts';
import { applyByEmail, howToApply } from '@applypilot/core/discovery/how-to-apply.ts';
import { reportsTo } from '@applypilot/core/discovery/reports-to.ts';
import { scamSign, warnsOfFakes } from '@applypilot/core/discovery/scam-signs.ts';
import { countsCommission, employerUnnamed, isOwnContractor, startsIfWon } from '@applypilot/core/discovery/strings-attached.ts';
import { scan as keywordScan } from '@applypilot/core/ranking/keyword-scan.ts';
import type { StoryLength } from '@applypilot/core/tailoring/story.ts';
import type { Lengths } from '@applypilot/core/tailoring/why-here.ts';
import { applyAdds, bestPlace, exampleLines, placesFor, type ResumeAdd } from '@applypilot/core/tailoring/resume-adds.ts';

const { base, day, ext, report } = boot();
const root = document.getElementById('job')!;
const id = new URLSearchParams(location.search).get('id') ?? '';

type Detail = Job & { locations: string[]; description: string; url: string; form?: string; /** Its job system is offline: Apply opens an error page. */ down?: true; ats: string; lastSeen?: string; typical?: TypicalPay; more?: More[] };

/** This visit's tailored resume, so saving the job doesn't throw it away. Never stored. */
let tailored: { out: TailorOutcome; url: string; file: string; letter: Letter | null } | null = null;
/** `text` is what the person sees (their edits included); `made` is the text the current PDF was made from. */
type Letter = { text: string; made: string; url: string; file: string; tone: string[]; /** The "why do you want to work here?" answer in each length, edits included, and the one shown; null when nothing on the resume fits. */ why: (Lengths & { shown: StoryLength }) | null };
let tailorProblems: string[] = [];
let tailorError = '';
/** Counts the builds: one that was overtaken by a newer one is thrown away. */
let building = 0;

function dropTailored() {
  building++;
  if (tailored) {
    URL.revokeObjectURL(tailored.url);
    if (tailored.letter) URL.revokeObjectURL(tailored.letter.url);
  }
  tailored = null;
  tailorProblems = [];
  tailorError = '';
}

/** A picture beside words that already say it: seen, never read out. */
const icon = (mark: string) => `<i class="emo" aria-hidden="true">${mark}</i>`;

/** How long the form takes, when its length is known, and that it needs no account. */
function applyLabel(flags = 0): string {
  const minutes = minutesToApply({ flags });
  const quick = flags & FLAG.quickApply;
  if (!minutes && !quick) return '';
  const label = minutes ? `${minutesLabel(minutes)}${quick ? ', no account' : ' to apply'}` : 'Quick apply';
  const why = [minutes ? `${TIME_NOTE}.` : '', quick ? 'The form opens from the posting. You don’t make an account first.' : ''].filter(Boolean).join(' ');
  return `<span title="${esc(why)}">${icon('⚡')} ${esc(label)}</span>`;
}

/**
 * The apply kit: a resume and cover letter for this job, and the person's usual answers to copy into the form.
 * One button opens it. The resume lines are their own, word for word; the answers are the ones they typed.
 */
let kitOpen = false;
function kitBox(d: Detail): string {
  const has = !!getResume();
  return `<section class="card kit" id="kit" aria-labelledby="kit-h"${kitOpen ? '' : ' hidden'}><h2 id="kit-h" tabindex="-1">Your apply kit</h2>
<div class="kit-part"${has ? ' id="tailor-out" aria-live="polite"' : ''}>${has ? '' : `<p class="small"><a href="${base}resume/">Add my resume</a> to get a resume and cover letter made for this job.</p>`}</div>
<div class="kit-part" id="kit-story"></div>
<div class="kit-part" id="kit-answers">${answersHtml()}</div>
${payHelp(d)}
<p class="kit-go"><a class="btn solid" href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener">Open the application ↗</a></p></section>`;
}

/** "Pay you want" is the box people stop at: what this job or similar ones say, as a sentence to copy or change. */
function payHelp(d: Detail): string {
  const a = payAnswer(d, d.typical);
  if (!a) return '';
  return `<div class="kit-part" id="kit-pay"><h3 class="kit-h">If they ask what pay you want</h3><p class="small muted">${d.typical && d.pay ? `Similar jobs pay ${esc(formatPay(d.typical))}. ` : ''}Copy this if it is true for you, or type your own number.</p><ul class="copy-chips"><li><button type="button" class="chip" data-copy-answer="${esc(a)}"><span data-copy-label>${esc(a)}</span></button></li></ul></div>`;
}

function answersHtml(): string {
  const typed = getAnswers();
  const all = [...contactAnswers(getResume()?.master.contact), ...typed];
  const edit = `<a href="${base}answers/">${typed.length ? 'Edit my answers' : 'Save answers to common questions'}</a>`;
  return `<h3 class="kit-h">Your answers</h3>${all.length ? `<p class="small muted">Tap one to copy it.</p><ul class="copy-chips">${all.map((x) => `<li><button type="button" class="chip" data-copy-answer="${esc(x.a)}"><b>${esc(x.q)}</b> <span data-copy-label>${esc(x.a.length > 60 ? `${x.a.slice(0, 59).trimEnd()}…` : x.a)}</span></button></li>`).join('')}</ul>` : ''}<p class="small">${edit}</p>`;
}

/** Shows the kit, and makes the resume and letter when there is a resume and they aren't made yet. */
function openKit(d: Detail, focus: boolean) {
  kitOpen = true;
  const kit = root.querySelector<HTMLElement>('#kit')!;
  kit.hidden = false;
  if (focus) {
    kit.scrollIntoView({ behavior: 'smooth', block: 'start' });
    root.querySelector<HTMLElement>('#kit-h')!.focus({ preventScroll: true });
  }
  mountStory(root.querySelector<HTMLElement>('#kit-story')!, base, d);
  if (getResume()) void tailor(d);
}

async function tailor(d: Detail) {
  const out = root.querySelector('#tailor-out');
  const stored = getResume();
  if (!out || !stored) return;
  const button = root.querySelector<HTMLButtonElement>('#tailor');
  if (button) button.disabled = true;
  out.innerHTML = '<p class="muted small" role="status">Building your resume…</p>';
  dropTailored();
  const mine = building;
  try {
    const [{ resumeProblems, tailorResume, coverLetter }, { renderResumePdf, renderCoverLetterPdf, resumeFileName }, { coverLetterFileName }] = await Promise.all([
      import('../tailor.ts'),
      import('@applypilot/core/tailoring/resume-pdf.ts'),
      import('@applypilot/core/tailoring/cover-letter.ts'),
    ]);
    if (mine !== building) return;
    tailorProblems = resumeProblems(stored.master);
    if (!tailorProblems.length) {
      const res = await tailorResume(stored, getProfile()?.titles ?? [], { title: d.title, description: d.description ?? '', company: d.company }, renderResumePdf);
      if (mine !== building) return;
      const pdfUrl = (b: Uint8Array) => URL.createObjectURL(new Blob([b as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }));
      const url = res.pdf ? pdfUrl(res.pdf) : '';
      // Only a resume that passed every check gets a letter: the letter is built from its lines.
      const cl = res.ok && res.pdf ? await coverLetter(res.resume, { title: d.title, company: d.company, description: d.description ?? '' }, renderCoverLetterPdf) : null;
      if (mine !== building) return;
      const letter = cl ? { text: cl.text, made: cl.text, url: pdfUrl(cl.pdf), file: coverLetterFileName(stored.master.contact.name, d.company), tone: cl.tone, why: cl.why && { ...cl.why, shown: 'medium' as const } } : null;
      tailored = { out: res, url, file: resumeFileName(stored.master.contact.name), letter };
    }
  } catch {
    if (mine !== building) return;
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
  const { out, url, file, letter } = tailored;
  if (!out.ok || !url) {
    const { explainViolation } = await import('../tailor.ts');
    box.innerHTML = `<div class="error small" role="alert"><p>No resume was made:</p><ul>${out.violations.map((v) => `<li>${esc(explainViolation(v))}</li>`).join('')}</ul></div>`;
    return;
  }
  const r = out.resume;
  const list = (items: Array<{ title: string; bullets: Array<{ text: string }> }>) =>
    items.filter((x) => x.bullets.length).map((x) => `<p class="small"><strong>${esc(x.title)}</strong></p><ul class="small">${x.bullets.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul>`).join('');
  box.innerHTML = `<h3 class="kit-h">Resume</h3>${shown?.description ? '' : '<p class="muted small">We haven’t read this posting, so the lines are picked from the job title only.</p>'}<p class="ok small" role="status">Ready: ${out.pages > 1 ? 'two pages (one could not hold every job)' : 'one page'}, ${out.total ? `${out.used} of your ${out.total} bullet point${out.total === 1 ? '' : 's'}, picked for this job` : `with your ${r.experience.length ? 'jobs, ' : ''}education and skills`}.</p>
<a class="btn solid" id="resume-pdf" href="${esc(url)}" download="${esc(file)}">Download resume PDF</a>
<details class="tailored"><summary class="small">What’s on it</summary>
${r.summary.text ? `<p class="small">${esc(r.summary.text)}</p>` : ''}
${list(r.experience.map((e) => ({ title: [e.title, e.company].filter(Boolean).join(", "), bullets: e.bullets })))}
${list(r.projects.map((p) => ({ title: p.name, bullets: p.bullets })))}
</details>
<p class="muted small">Read it before you send it. <a href="${base}resume/">Edit your resume</a> to change a line.</p>${letter ? letterHtml(letter) : ''}`;
  wireLetter();
}

/** Copy, and a PDF that follows the person's own edits to the letter (made in this browser, like the first one). */
function wireLetter() {
  const t = root.querySelector<HTMLTextAreaElement>('#letter-text');
  const a = root.querySelector<HTMLAnchorElement>('#letter-pdf');
  const letter = tailored?.letter;
  if (!t || !a || !letter) return;
  t.addEventListener('input', () => (letter.text = t.value));
  a.addEventListener('click', async (e) => {
    if (t.value === letter.made) return;
    e.preventDefault();
    const { renderCoverLetterPdf } = await import('@applypilot/core/tailoring/resume-pdf.ts');
    const { pdf } = await renderCoverLetterPdf({ text: t.value }, tailored?.out.resume.contact.name ?? '');
    URL.revokeObjectURL(letter.url);
    letter.url = URL.createObjectURL(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }));
    a.href = letter.url;
    letter.made = t.value;
    a.click();
  });
  const why = root.querySelector<HTMLTextAreaElement>('#why-text');
  const said = letter.why;
  if (why && said) {
    why.addEventListener('input', () => (said[said.shown] = why.value));
    for (const b of root.querySelectorAll<HTMLElement>('#why-lengths [data-length]'))
      b.addEventListener('click', () => {
        said.shown = b.dataset['length'] as StoryLength;
        why.value = said[said.shown] ?? '';
        for (const x of root.querySelectorAll<HTMLElement>('#why-lengths [data-length]')) x.setAttribute('aria-pressed', String(x === b));
      });
  }
  const whyCopy = root.querySelector<HTMLButtonElement>('#why-copy');
  if (why) whyCopy?.addEventListener('click', () => void copyFrom(whyCopy, why.value, () => why.select()));
  const copy = root.querySelector<HTMLButtonElement>('#letter-copy');
  copy?.addEventListener('click', () => {
    const fold = t.closest('details');
    void copyFrom(copy, t.value, () => {
      if (fold) fold.open = true;
      t.select();
    });
  });
}

function whyHtml(l: Letter): string {
  const h = '<h3 class="kit-h" id="why-h">Why do you want to work here?</h3>';
  if (l.why === null) return `${h}<p class="muted small">Your resume and this posting share too little to write this one from. Say it in your own words.</p>`;
  return `${h}<div id="why-lengths">${lengthChips(l.why.shown, l.why.long ? undefined : ['short', 'medium'])}</div><textarea id="why-text" class="letter" rows="6" spellcheck="true" aria-labelledby="why-h">${esc(l.why[l.why.shown] ?? '')}</textarea>
<div class="row-btns"><button class="btn solid" type="button" id="why-copy">Copy answer</button></div>
<p class="muted small">Made from your resume and this posting. Add one thing you like about them.</p>`;
}

function letterHtml(l: Letter): string {
  const tone = l.tone.length
    ? `<p class="muted small">Some wording on your resume can read as stock to recruiters: ${esc(l.tone.join(', '))}. It was left as you wrote it; change it on your resume if you like.</p>`
    : '';
  return `<h3 class="kit-h" id="letter-h">Cover letter</h3>
<div class="row-btns"><button class="btn solid" type="button" id="letter-copy">Copy text</button> <a class="btn ghost" id="letter-pdf" href="${esc(l.url)}" download="${esc(l.file)}">Download cover letter PDF</a></div>
<details class="letter-fold" id="letter-fold"><summary class="small">Read or edit it</summary>
<label class="sr-only" for="letter-text">Cover letter text</label>
<textarea id="letter-text" class="letter" rows="14" spellcheck="true">${esc(l.text)}</textarea>
${tone}</details>
${whyHtml(l)}`;
}

/**
 * "Fill with extension", for jobs whose form the ApplyPilot extension fills. The extension's own script on this
 * page marks the page and handles the button (it opens the company's form); the page never asks it anything
 * and learns nothing about the person, only a status line. Without the extension, a short note says what it does.
 */
function extensionBox(d: Detail): string {
  // Once the extension is in the Chrome Web Store, EXTENSION_URL at build time adds an "Add to Chrome" link.
  const add = ext ? ` <a class="btn ghost sm" href="${esc(ext)}" rel="noopener" target="_blank">Add to Chrome, free</a>` : '';
  const from = extensionFills(d.url);
  // Going through saved jobs one by one: the extension is told which come next, so the form can open the next one.
  const rest = restOf(getApplyList(), id);
  // Phones can't add the extension; the Fill bookmark does the same there.
  if (matchMedia('(pointer: coarse) and (max-width: 640px)').matches)
    return `<section class="match-box" data-ext="phone" aria-labelledby="ext-h"><h2 id="ext-h">Fill the application</h2>
<p class="small">On your phone, a bookmark fills most forms from your answers. You check and submit.</p><p><a class="btn ghost" href="${base}phone/">Set up Fill on my phone</a></p></section>`;
  if (!from)
    return `<section class="match-box" data-ext="off" aria-labelledby="scan-h"><h2 id="scan-h">Scan this posting against your resume</h2>
<p class="small">Our free Chrome extension scores your resume against any job page you open and lists the missing keywords. It can fill in the form too, for you to check and submit. <a href="${base}extension/">About the extension</a>${add}</p></section>`;
  return `<section class="match-box" aria-labelledby="ext-h"><h2 id="ext-h">Fill the application</h2>
<div data-ext="on" hidden><p class="small">Opens ${esc(whose(d.company))} form, fills in your answers and attaches a resume made for this job. You check it and press Submit.</p>${from === 'popup' ? `
<p class="small">On the company’s page, press the Fill button if you see it. If not, click the ApplyPilot icon in Chrome’s toolbar and press <strong>Fill this form</strong>.</p>` : ''}
<button class="btn solid" type="button" data-applypilot-fill="${esc(id)}"${rest.length ? ` data-applypilot-next="${esc(rest.join(','))}"` : ''}>Fill with extension</button>${rest.length ? `
<p class="small muted">After you submit, press “I submitted it, next job” on the form. Your next saved job opens there.</p>` : ''}
<p class="small muted" data-applypilot-status role="status" aria-live="polite"></p></div>
<div data-ext="off"><p class="small">Our Chrome extension fills in this form and attaches a resume made for this job. You check it and submit. <a href="${base}extension/">About the extension</a>${add}</p></div></section>`;
}

function showExtension() {
  const on = document.documentElement.dataset['applypilotExtension'] === '1';
  for (const el of root.querySelectorAll<HTMLElement>('[data-ext]')) el.hidden = (el.dataset['ext'] === 'on') !== on;
  for (const el of root.querySelectorAll<HTMLElement>('[data-ext-hint]')) el.hidden = on;
}
document.addEventListener('applypilot-extension', showExtension);
// The extension says this job was recorded as submitted on the company's form: My jobs and the list say so too.
document.addEventListener('applypilot-applied', () => {
  if (document.documentElement.dataset['applypilotApplied'] !== id || !shown) return;
  const now = getTracked()[id];
  if ((!now || now.state === 'saved') && !setTracked(id, trackedAs(shown, 'applied', now))) return;
  drawTrack(id);
  const list = getApplyList();
  if (list && stepOf(list, id)) setApplyList(appliedIn(list, id));
});

function resumeFacts(): ResumeFacts | undefined {
  const r = getResume()?.master;
  if (!r) return undefined;
  const text = [...r.summaries.map((x) => x.text), ...r.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]), ...r.skills.flatMap((x) => x.items), ...r.certifications, ...ownLines(r)].join('\n');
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

/** The resume as one text, projects included: what the keyword scan reads. */
function resumeText(): string {
  const r = getResume()?.master;
  if (!r) return '';
  return [...r.summaries.map((x) => x.text), ...r.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]), ...r.projects.flatMap((p) => p.bullets.map((b) => b.text)), ...r.skills.flatMap((x) => x.items), ...r.certifications].join('\n');
}

/** Keywords shown before "more": a long posting can name fifty. */
const KW_FIRST = 12;
const kwChip = (w: string) => `<li><button type="button" class="chip miss" data-kw="${esc(w)}">+ ${esc(w)}</button></li>`;
const tone = (score: number) => (score >= 70 ? 'hi' : score >= 50 ? 'mid' : 'lo');

/**
 * Missing keywords, the same scan as the extension's job analytics. Each one opens "where did you use it?": the
 * person's own roles and projects, the likeliest one picked (word overlap with the posting, on this computer), and
 * a line they finish in their own words. Only what they save goes on the resume saved in this browser.
 */
function keywordsBox(d: Detail): string {
  const text = resumeText();
  if (!text || !d.description) return '';
  const k = keywordScan(text, d.description, d.title, d.company);
  return `<section class="match-box kw-box" aria-labelledby="kw-h"><h2 id="kw-h">Missing keywords <span class="muted small">${k.matched.length} of ${k.matched.length + k.missing.length} on your resume</span></h2>
${k.missing.length ? `<p class="small">Tap one you really have to add it to your resume.</p><ul class="chips">${k.missing.slice(0, KW_FIRST).map(kwChip).join('')}</ul>${k.missing.length > KW_FIRST ? `<details class="kw-more"><summary>${k.missing.length - KW_FIRST} more</summary><ul class="chips">${k.missing.slice(KW_FIRST).map(kwChip).join('')}</ul></details>` : ''}` : '<p class="okline small">Every keyword the posting names is on your resume.</p>'}
<form class="kw-add" id="kw-form" hidden><p class="small"><strong>Where did you use <span id="kw-name"></span>?</strong></p>
<label class="sr" for="kw-where">Where</label><select id="kw-where"></select>
<label class="sr" for="kw-line">Line for your resume</label><input id="kw-line" type="text" autocomplete="off"><div id="kw-ex" class="kw-ex"></div>
<p><button class="btn solid small" type="submit">Add to my resume</button> <button class="btn ghost small" type="button" id="kw-cancel">Cancel</button></p></form>
<p class="muted small" id="kw-note" role="status" aria-live="polite">${k.matched.length ? `On your resume: ${k.matched.map(esc).join(', ')}` : ''}</p></section>`;
}

/** Recruiter-style scan, in this browser only: does the resume name this exact role title? The company is named only when it is there: nobody lists the place they are applying to. */
function atsBox(d: Detail): string {
  const f = resumeFacts();
  if (!f) return '';
  const { title, company } = atsScan(f.text, d.title, d.company);
  const li = (ok: boolean | 'mid', what: string) => `<li class="${ok === true ? 'ok' : ok ? 'mid' : 'no'}">${ok === true ? '✓' : ok ? '≈' : '✗'} ${what}</li>`;
  return `<section class="match-box ats-box" aria-labelledby="ats-h"><h2 id="ats-h">Recruiter scan</h2><ul class="ats">${li(title.found === 'exact' || (title.found === 'role' && 'mid'), title.found === 'exact' ? `Role title “${esc(title.text)}” is on your resume` : title.found === 'role' ? `Has “${esc(title.role)}”, not the exact title “${esc(title.text)}”` : `Role title “${esc(title.text)}” isn’t on your resume`)}${company.found ? li(true, `Company “${esc(company.text)}” is on your resume`) : ''}</ul>${title.found === 'exact' ? '' : '<p class="muted small">Recruiters often search by job title. Add it to your summary, only where true.</p>'}</section>`;
}

/** Interview practice: open when the job is marked Interview, folded otherwise. Built here; nothing is stored. */
function prepBox(d: Detail, interview: boolean): string {
  const items = d.description ? interviewPrep(d.description, getResume()?.master ?? null) : [];
  const hasResume = !!getResume();
  const gd = glassdoorInterviewUrl(d.company);
  const item = (q: string, extra = '') => `<li><p class="prep-q">${esc(q)}</p>${extra}</li>`;
  return `<details class="prep" id="prep"${interview ? ' open' : ''}><summary><h2 class="prep-h">Prepare for the interview</h2></summary>
${gd ? `<p class="small prep-real"><a href="${esc(gd)}" target="_blank" rel="noopener noreferrer">Real interview questions for ${esc(d.company)} on Glassdoor</a> <span class="muted">(opens Glassdoor in a new tab; reports from past candidates)</span></p>` : ''}
<h3 class="prep-sub">Practice questions</h3>
<p class="small">Practice questions made from this posting, not ones ${esc(d.company)} said it will ask. Answer each with a real story: <b>situation</b>, <b>what you did</b>, <b>result</b>.</p>
<ol class="prep-list">${standardQuestions(d.company).map((q) => item(q)).join('')}${items
    .map((i) =>
      item(
        i.question,
        `<p class="muted small">Asks: “${esc(i.ask)}”</p>${
          i.line ? `<p class="small prep-line">Talk about: <q>${esc(i.line.text)}</q> <span class="muted">(${esc(i.line.where)})</span></p>` : i.skill && i.listedOnly ? `<p class="small prep-gap">${esc(i.skill)} is on your resume. Think of a time you used it.</p>` : i.skill && hasResume ? `<p class="small prep-gap">Not on your resume. Have an example, or say how you’d learn it.</p>` : ''
        }`,
      ),
    )
    .join('')}</ol>
${hasResume ? '' : `<p class="muted small"><a href="${base}resume/">Add your resume</a> to see what to talk about.</p>`}
</details>`;
}

/**
 * A message to send to someone at the company: its recruiter, or someone they know. Built here from the posting, their
 * name and, for a recruiter, one line of their resume; nothing is stored or sent.
 */
type Reader = 'recruiter' | 'friend';
function messageBox(d: Detail): string {
  const friends = linkedinPeopleUrl(d.company);
  const recruiters = linkedinRecruitersUrl(d.company);
  const boss = reportsTo(d.description ?? '');
  const find = (who: Reader, url: string, label: string) =>
    url ? `<p class="small prep-real" data-for="${who}"${who === 'recruiter' ? '' : ' hidden'}><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a> <span class="muted">(opens LinkedIn in a new tab)</span></p>` : '';
  return `<details class="prep refer" id="refer"><summary><h2 class="prep-h">Message someone at ${esc(d.company)}</h2></summary>
<div class="lengths" role="group" aria-label="Who it is for"><button type="button" class="chip" data-reader="recruiter" aria-pressed="true">A recruiter</button><button type="button" class="chip" data-reader="friend" aria-pressed="false">Someone I know</button></div>
${find('recruiter', recruiters, `Find recruiters at ${d.company} on LinkedIn`)}${boss ? find('recruiter', linkedinJobTitleUrl(d.company, boss), `Or the person this job reports to: ${boss}`) : ''}${find('friend', friends, `See who you know at ${d.company} on LinkedIn`)}
<label class="sr" for="refer-note">Your message</label><textarea id="refer-note" rows="14"></textarea>
<p class="small muted" id="refer-tip"></p>
<button class="btn ghost sm" type="button" id="refer-copy">Copy text</button> <span class="muted small" role="status" id="refer-status"></span></details>`;
}

function setupMessage(d: Detail) {
  const box = root.querySelector<HTMLElement>('#refer')!;
  const text = box.querySelector<HTMLTextAreaElement>('#refer-note')!;
  const master = getResume()?.master;
  const name = master?.contact.name || getGoogle()?.name || '';
  const proof = master ? proofFor(master, d) : null;
  // Each keeps its edits while the other is shown.
  const notes: Record<Reader, string> = { recruiter: recruiterNote(d, name, proof, isApplied(d.id)), friend: referralNote(d, name) };
  let reader: Reader = 'recruiter';
  const draw = () => {
    text.value = notes[reader];
    for (const b of box.querySelectorAll<HTMLElement>('[data-reader]')) b.setAttribute('aria-pressed', String(b.dataset['reader'] === reader));
    for (const p of box.querySelectorAll<HTMLElement>('[data-for]')) p.hidden = p.dataset['for'] !== reader;
    box.querySelector('#refer-tip')!.innerHTML =
      reader === 'friend' ? 'Fill in the [brackets], then send it yourself.' : proof ? 'Has a line from your resume. Fill in the [brackets], then send it yourself.' : master ? 'Fill in the [brackets], then send it yourself.' : `<a href="${base}resume/">Add my resume</a> to put a line from it here.`;
    box.querySelector('#refer-status')!.textContent = '';
  };
  text.addEventListener('input', () => (notes[reader] = text.value));
  for (const b of box.querySelectorAll<HTMLElement>('[data-reader]'))
    b.addEventListener('click', () => {
      reader = b.dataset['reader'] as Reader;
      draw();
    });
  draw();
}

const monthDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Before they apply: earlier applications at this company from My jobs, so nobody sends the same one twice by accident. */
/**
 * What to check before sharing details or money, in the posting's own terms. Never an accusation: the first says what
 * the posting asks for, the second passes on the company's own warning about people who pretend to be it.
 */
function checkHtml(d: Detail): string {
  const sign = scamSign(d.title, d.description);
  const fakes = sign ? null : warnsOfFakes(d.description);
  if (sign) return `<p class="before small check-first" id="check-first"><strong>Worth checking first.</strong> ${esc(sign.says)} ${esc(sign.check)}</p>\n`;
  if (!fakes) return '';
  const from = fakes.from.map((x) => `@${x}`).join(' or ');
  return `<p class="before small check-first" id="check-first"><strong>Check who contacts you.</strong> ${esc(d.company)} warns that scammers pretend to be its recruiters.${from ? ` It says its real emails come from ${esc(from)}.` : ''}</p>\n`;
}

/** An email, a cover letter or a code word the posting asks for near its end, where most people miss it. */
function asksHtml(d: Detail): string {
  const asks = howToApply(d.description);
  const email = asks && !scamSign(d.title, d.description) ? emailLink(d) : null;
  return asks ? `<p class="before small" id="also-asks"><strong>Before you apply, the posting asks:</strong> “${esc(asks)}”${email ? ` <a id="email-them" href="${esc(email)}">Write the email</a>` : ''}</p>\n` : '';
}

/** Some mail programs drop a longer address, and with it the whole message. */
const MAX_MAILTO = 1900;

/**
 * The email a posting asks for ("send your resume to ..."), opened in the person's own mail program: the posting's
 * address, its job code in the subject, and the letter made here when it fits. Nothing is sent, and the resume is theirs to attach.
 */
function emailLink(d: Detail): string | null {
  const asked = applyByEmail(d.description);
  if (!asked) return null;
  const name = tailored?.out.resume.contact.name ?? '';
  const subject = `${d.title} application${asked.code ? `, ${asked.code}` : ''}${name ? `: ${name}` : ''}`;
  const short = `Hello,\n\nI am applying for the ${d.title} position. My resume is attached.\n\nThank you for your time.${name ? `\n\n${name}` : ''}`;
  const to = (body: string) => `mailto:${encodeURIComponent(asked.to).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
  const full = tailored?.letter ? to(tailored.letter.text) : null;
  return full && full.length <= MAX_MAILTO ? full : to(short);
}

function beforeHtml(d: Detail): string {
  const { same, others } = appliedBefore(getTracked(), d);
  const link = (t: Tracked) => `<a href="${base}${t.job.own ? 'saved/' : `job/?id=${encodeURIComponent(t.job.id)}`}">${esc(t.job.title)}</a>${t.job.location ? `, ${esc(t.job.location)}` : ''} (${esc(monthDay(t.applied ?? t.day))})`;
  if (same.length)
    return `<p class="before before-same"><strong>You may have applied to this already.</strong> My jobs has the same title at ${esc(d.company)}: ${link(same[0]!)}. Check that it’s a different opening before you apply again.</p>`;
  if (others.length) return `<p class="before small">You’ve applied at ${esc(d.company)} before: ${others.slice(0, 3).map(link).join(' · ')}${others.length > 3 ? ` and ${others.length - 3} more` : ''}.</p>`;
  return '';
}

/** Past "applied", a job moves only on My jobs, so this page can't undo an interview or an offer by mistake. */
const LATER: Partial<Record<TrackState, string>> = { interview: 'Interview', offer: 'Offer', closed: 'Not selected' };

/** Where the job stands as saved right now: the Save and Applied buttons, or past "applied" a link to My jobs. */
function trackHtml(id: string): string {
  const t = getTracked()[id];
  if (t && LATER[t.state]) return `<a class="stage-link" href="${base}saved/">✓ ${LATER[t.state]} · on My jobs</a>`;
  return `<button class="linkish" type="button" data-track="saved" aria-pressed="${t?.state === 'saved'}">${t?.state === 'saved' ? '★ Saved' : '☆ Save for later'}</button>
<button class="linkish" type="button" data-track="applied" aria-pressed="${t?.state === 'applied'}">${t?.state === 'applied' ? '✓ Applied' : 'Mark as applied'}</button>`;
}

/** Redraws them in place (a resume being tailored is left alone); `focus` keeps the keyboard on the button just pressed. */
function drawTrack(id: string, focus?: string) {
  const box = root.querySelector('#track');
  if (!box) return;
  box.innerHTML = trackHtml(id);
  if (focus) (box.querySelector<HTMLElement>(`[data-track="${focus}"]`) ?? box.querySelector<HTMLElement>('a'))?.focus();
}

/** The job as My jobs keeps it, now at `state`; notes and the next-step date written there stay with it. */
function trackedAs(d: Detail, state: TrackState, now: Tracked | undefined): Tracked {
  const kept = now ? { ...(now.notes ? { notes: now.notes } : {}), ...(now.next ? { next: now.next } : {}) } : {};
  const today = personsDay(day);
  return { ...kept, state, day: today, ...(state === 'applied' ? { applied: today } : {}), job: { id: d.id, title: d.title, company: d.company, location: d.locations[0] ?? '', url: d.url } };
}
const CANT_SAVE = 'This browser isn’t letting the site save anything (private window or storage turned off).';

/** Going through saved jobs one by one: where this one is, and the way to the next. It stays at the bottom of the screen. */
const stepBar = document.createElement('div');
stepBar.className = 'step-bar';
stepBar.setAttribute('role', 'region');
stepBar.setAttribute('aria-label', 'Apply one by one');
stepBar.hidden = true;
root.after(stepBar);
function drawStep(d: Detail | null) {
  const step = stepOf(getApplyList(), id);
  stepBar.hidden = !step;
  if (!step) return void delete document.body.dataset['applyList'];
  document.body.dataset['applyList'] = '1';
  const last = !step.next;
  stepBar.innerHTML = `<strong>Job ${step.at} of ${step.of}</strong> ${d ? `<button class="btn solid sm" type="button" data-step="applied">I applied${last ? '' : ', next'}</button>` : ''}<button class="btn ghost sm" type="button" data-step="skip">${last ? 'Finish' : d ? 'Skip' : 'Next'}</button><button class="linkish small" type="button" data-step="stop">Stop</button>`;
}
stepBar.addEventListener('click', (e) => {
  const what = (e.target as HTMLElement).closest<HTMLElement>('[data-step]')?.dataset['step'];
  let list = getApplyList();
  const step = stepOf(list, id);
  if (!what || !list || !step) return;
  if (what === 'applied' && shown) {
    const now = getTracked()[id];
    // Marked applied already, or further along: it keeps its day.
    if ((!now || now.state === 'saved') && !setTracked(id, trackedAs(shown, 'applied', now))) return void alert(CANT_SAVE);
    drawTrack(id);
    list = appliedIn(list, id);
  }
  if (what !== 'stop' && step.next) {
    setApplyList(list);
    location.href = `${base}job/?id=${step.next}`;
    return;
  }
  setApplyList(null);
  delete document.body.dataset['applyList'];
  const n = list.applied.length;
  stepBar.innerHTML = `<strong role="status" tabindex="-1">${n ? `Done. You applied to ${n} ${n === 1 ? 'job' : 'jobs'}.` : 'Stopped. Your saved jobs are still on My jobs.'}</strong> <a class="btn ghost sm" href="${base}saved/">My jobs</a>`;
  stepBar.querySelector<HTMLElement>('strong')!.focus({ preventScroll: true });
});

/** The job on screen and the resume it was drawn with, to draw it again when the Back button brings the page back after a change. */
let shown: Detail | null = null;
let drawnWith = '';
const resumeNow = () => JSON.stringify([getResume(), getProfile()]);

function render(d: Detail) {
  shown = d;
  drawnWith = resumeNow();
  document.title = `${d.title} at ${d.company} · ApplyPilot`;
  const profile = getProfile();
  const tracked = getTracked()[d.id];
  const pay = formatPay(d.pay, d.flags);
  const commission = paysOnlyCommission(d.title, d.description);
  const notAllBase = !commission && d.pay && countsCommission(d.description, d.pay, d.title);
  const fair = commission || notAllBase || isOwnContractor(d.title, d.description) ? null : payCheck(d, d.typical);
  const m = profile ? (d.description ? fullMatch(d, d.description, profile) : quickMatch(d, profile)) : null;
  const fit = profile ? fitReport(d, d.description ? d.description : null, profile) : null;
  // Hourly and yearly side by side, for the person who thinks in the other one.
  const otherWay = commission || notAllBase ? '' : payTheOtherWay(d);
  const benefits = offersIn(d).filter((x) => x !== 'record' && x !== 'experience').map((x) => OFFER_LABELS[x]).join(' · ');
  const asks = alsoAsks(d.description, d.title);
  // A day that has passed stays unsaid: the next build leaves the job out.
  const last = deadlineOf(d.description, d.posted || null);
  const applyBy = last && last >= day ? new Date(`${last}T12:00:00Z`) : null;
  const byDay = (o: Intl.DateTimeFormatOptions) => applyBy!.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC', ...o });
  const facts = [
    ...(employerUnnamed(d.title, d.description) ? [['Employer', 'Not named', `${d.company} posted this for another company. Ask who the employer is before you share personal details.`]] : []),
    ['Location', d.locations.length ? d.locations.map(shortPlace).join(' · ') : d.workplace === 'remote' ? 'Remote' : 'Not listed', ...((d.flags ?? 0) & FLAG.livesThere ? [closedStates(d.states).length ? `The posting says they don’t hire in ${inWords(closedStates(d.states))}.` : `The posting says you have to live in ${inWords(d.states)}.`] : [])],
    ['Workplace', WORKPLACE_LABELS[wpOf(d)]],
    ['Type', jobType(d) || 'Not stated', ...(isOwnContractor(d.title, d.description) ? ['Independent contractor (1099): not an employee, so no taxes are taken out of your pay, and benefits are not usual.'] : [])],
    ...(shiftsIn(d).length ? [['Shift', shiftsIn(d).map((s) => SHIFT_LABELS[s]).join(' and ')]] : []),
    ['Level', levelSaid(d) || 'Not stated'],
    ...((d.flags ?? 0) & FLAG.willTrain ? [['Training', 'The posting says they train you']] : []),
    ...(asks.length ? [['Also asked', asks.map(askLabel).join(' · '), 'From the posting’s own words. Read that part before you apply.']] : []),
    ...(benefits ? [['Benefits', benefits]] : []),
    ...((d.offers ?? 0) & OFFER.experience ? [['Degree', 'Experience will do instead', 'The posting names a degree, and says work experience can stand in for it. No degree? Say in your first lines how many years you have.']] : []),
    ...((d.offers ?? 0) & OFFER.record ? [['With a record', 'The posting says they consider people with an arrest or conviction record']] : []),
    ['Field', FIELD_LABELS[d.field]],
    ['Pay', pay || (commission ? 'Commission only' : 'Not listed'), ...(commission ? [`The posting says pay is all commission: it depends on what you sell or finish, not on hours.${pay ? ' The figure is what they say you could earn.' : ''}`] : notAllBase ? ['The posting says this is what you could make in all, with commission, bonuses or tips. Ask what the base pay is.'] : otherWay ? [otherWay] : [])],
    ...(d.typical ? [['Similar jobs pay', formatPay(d.typical), payNote(d.typical, fair)]] : []),
    ['Posted', postedLabel(d.posted, day)],
    ...(applyBy ? [['Apply by', byDay({ weekday: 'long', month: 'long', ...(last!.slice(0, 4) === day.slice(0, 4) ? {} : { year: 'numeric' }) }), 'The last day, as the posting gives it. Many close sooner when enough people apply.']] : []),
    // A row that only says "not stated" tells nothing: those stand together in one, below.
  ].filter(([, v, note]) => v !== 'Not stated' || note);
  // So a posting that says little doesn't look like a page that lost something. Without its text, the page says that instead.
  const unsaid = d.description ? [...(jobType(d) || isOwnContractor(d.title, d.description) ? [] : ['job type']), ...(levelSaid(d) ? [] : ['level'])] : [];
  if (unsaid.length) facts.push(['Not stated', `We didn’t find the ${inWords(unsaid)} in the posting`, 'Good to ask before an interview.']);
  // "Remote · Atlanta, GA": the board ties the work to a town or a state, for its customers, its trips or its payroll.
  const tiedTo = d.locations[0] && !/\bremote\b|\banywhere\b|^(?:the )?(?:united states|usa?|u\.s\.a?\.?)\b/i.test(d.locations[0]) ? ` · ${shortPlace(d.locations[0])}${d.locations.length > 1 ? ` +${d.locations.length - 1}` : ''}` : '';
  // The few things people check first, in one line under the title.
  const summary = [
    pay ? ['💰', `${pay}${commission ? ' (commission only)' : notAllBase ? ' (not all base pay)' : ''}`] : ['💰', commission ? 'Commission only' : 'Pay not listed'],
    ['📍', `${d.workplace === 'remote' ? ((d.flags ?? 0) & FLAG.livesThere ? (closedStates(d.states).length ? `Remote, not in ${inWords(closedStates(d.states))}` : `Remote, if you live in ${d.states.length > 3 ? `one of ${d.states.length} states` : inWords(d.states)}`) : `Remote${tiedTo}`) : `${wpOf(d) === 'unstated' ? '' : WORKPLACE_LABELS[wpOf(d)]}${d.locations[0] ? `${wpOf(d) === 'unstated' ? '' : ' · '}${shortPlace(d.locations[0])}${d.locations.length > 1 ? ` +${d.locations.length - 1}` : ''}` : ''}`}`],
    (d.flags ?? 0) & FLAG.noExperience ? ['🎓', 'No experience required'] : d.yearsMin ? ['🎓', `${d.yearsMin}+ years asked`] : levelSaid(d) ? ['🎓', levelSaid(d)] : null,
    ['🗓️', `Posted ${postedLabel(d.posted, day).toLowerCase()}`],
    applyBy && applyBy.getTime() - Date.parse(day) < 15 * 86_400_000 ? ['⏰', `Apply by ${byDay({})}`] : null,
  ].filter(Boolean) as Array<[mark: string, text: string]>;
  // When the company's own board last listed it: the nightly read, not when this page was built.
  const checked = d.lastSeen ? (d.lastSeen >= day ? 'today' : new Date(`${d.lastSeen}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : '';
  const fitLink = `<a class="btn ghost" id="to-lab" href="${base}lab/?job=${encodeURIComponent(d.id)}">Job fit report for this job</a>`;
  markSeen(d.id);
  root.innerHTML = `
<p class="crumbs"><a href="${base}" data-back>← Back to jobs</a></p>
<header class="job-head">
<span class="logo big" style="--h:${hue(d.company)}" aria-hidden="true">${esc(initials(d.company))}</span>
<div><h1>${esc(d.title)}</h1><p class="lede"><a href="${esc(companyUrl(base, d.company))}">${esc(d.company)}</a></p></div>
</header>
<p class="job-summary">${m ? `<a class="match ${tone(m.score)}" href="#fit-h">${m.score}% match</a>` : ''}${summary.map(([mark, x], i) => `<span>${icon(mark)} ${esc(x)}</span>${i === 0 && fair ? `<a class="pay-check ${fair}" href="#similar-pay">${PAY_CHECK_LABELS[fair]}</a>` : ''}`).join('')}${checked ? `<span class="checked" title="The last time ${esc(whose(d.company))} own job board still listed this job">${icon('✓')} Still listed ${esc(checked)}</span>` : ''}${applyLabel(d.flags)}</p>
${resumePicker('which-resume')}
${startsIfWon(d.title, d.description) ? '<p class="before small"><strong>This job may not start.</strong> The posting says it depends on a contract the company hasn’t won yet.</p>\n' : ''}${d.down ? `<p class="before small" id="down" role="status"><strong>Apply may not open right now.</strong> The system ${esc(d.company)} takes applications on is offline. Save this job and try again in a few days.</p>\n` : ''}${checkHtml(d)}${asksHtml(d)}${beforeHtml(d)}
<div class="job-actions">
<a class="btn solid big" id="apply" href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener">Apply on ${esc(siteOf(d))} ↗</a>
<button class="btn ghost big" type="button" id="${getResume() ? 'tailor' : 'kit-open'}">Get my apply kit</button>
<p class="asked" id="asked" role="status"></p>
</div>

<p class="trust-line small"><span aria-hidden="true">✓</span> You apply directly with <strong>${esc(d.company.replace(/\.$/, ''))}</strong>. A real employer never asks you to pay, buy gift cards, or chat on WhatsApp or Telegram.</p>
${d.form ? `<p class="small muted" id="form-link">Don’t see the job on their page? <a href="${esc(safeUrl(d.form))}" target="_blank" rel="noopener">Open the form directly ↗</a></p>` : ''}
${kitBox(d)}
<div class="job-actions-2"><span id="track">${trackHtml(d.id)}</span>
<button class="linkish" type="button" id="share">Share</button><span class="muted" id="share-status" role="status"></span>
<button class="linkish" type="button" data-hide-company>Hide jobs from ${esc(d.company)}</button>
${reportHtml()}
${ext ? `<span class="ext-hint" data-ext-hint><span aria-hidden="true">🧩</span> The free <a href="${base}extension/">ApplyPilot Chrome extension</a> can scan any job page against your resume${extensionFills(d.url) ? ' and fill this form for you' : ''}.</span>` : ''}</div>
<div id="quick-fb"></div>
<div class="job-grid">
<section class="job-body" aria-labelledby="about-h">
<h2 id="about-h">About the role</h2>
${d.description ? `<div class="desc">${postingHtml(d.description, d.company)}</div>` : `<p class="no-text"><strong>Full description on ${esc(whose(d.company))} page.</strong> Their job list gave us only the title, place and link, so we haven’t read the posting. Open it to see the duties, requirements and pay before you apply.</p>`}
<p><a href="${esc(safeUrl(d.url))}" target="_blank" rel="noopener">Read the full posting on ${esc(siteOf(d))} ↗</a></p>
${moreLinks(d).map((m) => `<p><a href="${esc(base + m.query)}" data-more>${esc(m.label)} →</a></p>`).join('')}
${messageBox(d)}
${prepBox(d, tracked?.state === 'interview')}
</section>
<aside class="job-side">
<dl class="facts">${facts.map(([k, v, note]) => `<div${k === 'Similar jobs pay' ? ' id="similar-pay"' : ''}><dt>${k}</dt><dd>${esc(v!)}${note ? `<small class="fact-note">${esc(note)}</small>` : ''}</dd></div>`).join('')}</dl>
${
  m
    ? `<section class="match-box" aria-labelledby="fit-h"><h2 id="fit-h">Your fit: <span class="match ${tone(m.score)}">${m.score}%</span></h2>
${fit && fit.reasons.length ? `<h3 class="fit-h">Why it fits</h3><ul class="fit-list ok-list">${fit.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
${fit && fit.gaps.length ? `<h3 class="fit-h">Gaps</h3><ul class="fit-list gap-list">${fit.gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
<p class="muted small">${m.full ? '' : d.description ? 'Estimated from the title and listed skills; the company’s posting has the full requirements. ' : 'Estimated from the job title alone: we haven’t read the posting, so requirements, years and skills it asks for are not counted. '}Worked out in this browser from your resume. Only add a skill to your resume if you really have it.</p>${fitLink}</section>`
    : `<section class="match-box"><h2>How well do you fit?</h2><p class="small">Add your resume to see a match score for every job. It stays in your browser.</p><a class="btn ghost" href="${base}resume/">Add my resume</a> ${fitLink}</section>`
}
${checksBox(d)}
${atsBox(d)}
${keywordsBox(d)}
${extensionBox(d)}
<p class="muted small">Listing read from ${onUsajobs(d.url) ? 'USAJOBS, the federal government’s job site' : `${esc(whose(d.company))} public job board`}. Something wrong? <button type="button" class="linkish" data-report>Report it</button>.</p>
<div id="end-fb"></div>
</aside></div>`;
  showExtension();
  setupWords(root);
  setupMessage(d);
  // Back to the list goes back in history when we came from it, so its page and filters are kept.
  root.querySelector('[data-back]')?.addEventListener('click', (e) => {
    if (document.referrer.startsWith(location.origin + base) && !document.referrer.includes('/job/') && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });
  // Made again on the tap: the letter for this job may be ready by now.
  root.querySelector<HTMLAnchorElement>('#email-them')?.addEventListener('click', (e) => {
    (e.currentTarget as HTMLAnchorElement).href = emailLink(d) ?? '';
  });
  root.querySelector('#tailor, #kit-open')!.addEventListener('click', () => openKit(d, true));
  root.querySelector('#kit-answers')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-copy-answer]');
    if (b) void copyFrom(b, b.dataset['copyAnswer']!);
  });
  setupReport(root, d, base, report ?? '');
  root.querySelector('[data-hide-company]')?.addEventListener('click', (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    const hidden = getHiddenCompanies();
    const on = hidden.includes(d.company);
    setHiddenCompanies(on ? hidden.filter((c) => c !== d.company) : [...hidden, d.company]);
    b.textContent = on ? `Hide jobs from ${d.company}` : `Hidden from your list · Undo`;
  });
  const kwForm = root.querySelector<HTMLFormElement>('#kw-form');
  const stored = getResume();
  if (kwForm && stored) {
    const where = root.querySelector<HTMLSelectElement>('#kw-where')!;
    const line = root.querySelector<HTMLInputElement>('#kw-line')!;
    let kw = '';
    where.innerHTML = placesFor(stored.master).map((p) => `<option value="${esc(p.value)}" title="${esc(p.label)}">${esc(p.label.length > 42 ? `${p.label.slice(0, 41).trimEnd()}…` : p.label)}</option>`).join('');
    const ex = root.querySelector<HTMLElement>('#kw-ex')!;
    const sync = () => {
      const lines = exampleLines(stored.master, kw, where.value as ResumeAdd['where']);
      line.value = lines[0] ?? '';
      line.hidden = where.value === 'skills';
      ex.innerHTML = lines.length ? `<span class="muted small ex-note"><b>These are only suggestions.</b> Tap one, then change it so it’s exactly true for you:</span>${lines.map((l) => `<button type="button" class="chip">${esc(l)}</button>`).join('')}` : '';
      for (const b of ex.querySelectorAll('button')) b.addEventListener('click', () => (line.value = b.textContent ?? '', line.focus()));
    };
    where.addEventListener('change', sync);
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-kw]'))
      b.addEventListener('click', () => {
        kw = b.dataset.kw!;
        root.querySelector('#kw-name')!.textContent = kw;
        where.value = bestPlace(stored.master, kw, d.description ?? '');
        sync();
        kwForm.hidden = false;
        (where.value === 'skills' ? where : line).focus();
      });
    root.querySelector('#kw-cancel')!.addEventListener('click', () => (kwForm.hidden = true));
    kwForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const w = where.value as ResumeAdd['where'];
      const text = line.value.trim();
      const note = root.querySelector('#kw-note')!;
      if (w !== 'skills' && (text.length < 12 || /\b(to|with|for|and)$/.test(text))) return void (note.textContent = 'Finish the line so it says what you did.');
      // The resume as saved now, not as it was when this page was drawn: it may have been edited on another page
      // since, and saving the older copy back would undo that.
      const latest = getResume();
      const master = latest && applyAdds(latest.master, [{ kw, where: w, ...(w === 'skills' ? {} : { line: text }) }], `added-${Date.now().toString(36)}`);
      const added = !!master && JSON.stringify(master) !== JSON.stringify(latest.master);
      if (added) {
        saveResume({ ...latest, master });
        // The match follows the resume: the new skill counts in "Your fit" here and in the jobs list.
        const profile = getProfile();
        if (profile) saveProfile(profileAfterEdit(profile, latest.master, master));
      }
      renderAnew(d);
      // Nothing added: the skill is already listed, or the job picked is no longer on the resume.
      const say = added ? `Added “${kw}” to your resume. Rescanned.` : w === 'skills' && latest ? `“${kw}” is already in your skills.` : 'Your resume changed on another page. Pick the keyword again.';
      const out = root.querySelector('#kw-note');
      if (out) out.textContent = say;
    });
  }
  void drawTailored();
  root.querySelector('#share')!.addEventListener('click', async () => {
    // The job and nothing else: not the search, the place or the match the page was opened with.
    const link = { title: `${d.title} at ${d.company}`, url: `${location.origin}${base}job/?id=${encodeURIComponent(d.id)}` };
    const say = (text: string) => (root.querySelector('#share-status')!.textContent = text);
    try {
      if (navigator.share) await navigator.share(link);
      else {
        await navigator.clipboard.writeText(`${link.title}: ${link.url}`);
        say('Link copied.');
      }
    } catch (err) {
      // Closing the phone's share sheet is not a failure.
      if ((err as Error).name !== 'AbortError') say('Copy the address from the top of your browser.');
    }
  });
  root.querySelector('#refer-copy')!.addEventListener('click', () => {
    const say = (text: string) => (root.querySelector('#refer-status')!.textContent = text);
    const manual = () => say('Press Ctrl+C (or ⌘C) to copy.');
    if (navigator.clipboard) navigator.clipboard.writeText(root.querySelector<HTMLTextAreaElement>('#refer-note')!.value).then(() => say('Copied.'), manual);
    else manual();
  });
  root.querySelector('#track')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-track]');
    if (!b) return;
    const state = b.dataset.track as TrackState;
    // As saved now: the job may have moved on My jobs (another tab, or before pressing Back) since this page was drawn.
    const now = getTracked()[d.id];
    if (!(now && LATER[now.state])) {
      const off = now?.state === state;
      // Taking the job off the list takes its notes too, so that asks first.
      if (off && (now.notes || now.next) && !confirm('Take this job off My jobs? Your notes for it go too.')) return;
      if (!setTracked(d.id, off ? null : trackedAs(d, state, now))) alert(CANT_SAVE);
    }
    drawTrack(d.id, state);
    root.querySelector('#asked')!.innerHTML = '';
    if (state !== 'applied' || !isApplied(d.id)) return;
    // One at a time: the same question at the end of the page makes way, unless it is being answered there.
    const end = root.querySelector<HTMLElement>('#end-fb')!;
    if (end.querySelector('.q-more:not([hidden])')) return;
    if (end.querySelector('.quick-fb')) end.innerHTML = '';
    askQuickFeedback(root.querySelector<HTMLElement>('#quick-fb')!, base, report ?? '');
  });
  askAfterAFew(root.querySelector<HTMLElement>('#end-fb')!, base, report ?? '');
  askApplied(d);
}

/** Back from the company's site: asks once per visit there whether they applied, so My jobs keeps itself up to date. */
let left: Detail | null = null;
function askApplied(d: Detail) {
  const box = root.querySelector<HTMLElement>('#asked')!;
  root.querySelector('#apply')!.addEventListener('click', () => (left = d));
  box.addEventListener('click', (e) => {
    const answer = (e.target as HTMLElement).closest<HTMLElement>('[data-asked]')?.dataset.asked;
    if (!answer) return;
    if (answer === 'yes' && !isApplied(d.id)) root.querySelector<HTMLElement>('[data-track="applied"]')?.click();
    box.innerHTML = answer === 'yes' && isApplied(d.id) ? `<span>Added to <a href="${base}saved/">My jobs</a>. Follow up in a week.</span>` : '';
  });
}
const isApplied = (id: string) => (getTracked()[id]?.state ?? 'saved') !== 'saved';
function backFromApply() {
  // Going through the apply list, its own bar asks.
  if (!left || document.visibilityState !== 'visible' || document.body.dataset.applyList !== undefined) return;
  const d = left;
  left = null;
  const box = root.querySelector('#asked');
  if (box && !isApplied(d.id)) box.innerHTML = `<strong>Did you apply?</strong> <button class="btn solid sm" type="button" data-asked="yes">Yes</button> <button class="btn ghost sm" type="button" data-asked="no">Not yet</button>`;
}
document.addEventListener('visibilitychange', backFromApply);
window.addEventListener('focus', backFromApply);

// Changed elsewhere, shown here: the job's stage when another tab moves it or the Back button brings this page
// back as it was left, and the whole page (fit, keywords) when the resume changed meanwhile. With no change,
// what is on screen (a tailored resume, a note being typed) stays.
let redraw = 0;
window.addEventListener('storage', () => {
  drawTrack(id, document.activeElement instanceof HTMLElement ? document.activeElement.dataset.track : undefined);
  // Another resume, or an edit to this one, in another tab. It is saved in parts, so the page waits for the last.
  clearTimeout(redraw);
  redraw = window.setTimeout(() => {
    if (!shown || drawnWith === resumeNow()) return;
    renderAnew(shown);
    drawStep(shown);
  }, 100);
});
/** Another resume is in use: a PDF or letter made from the one before must not stay on the page. */
function renderAnew(d: Detail) {
  dropTailored();
  render(d);
  if (kitOpen) openKit(d, false);
}
root.addEventListener('change', (e) => {
  const sel = e.target as HTMLSelectElement;
  if (sel.id !== 'which-resume' || !shown || !useResume(sel.value)) return;
  renderAnew(shown);
  drawStep(shown);
  root.querySelector<HTMLElement>('#which-resume')?.focus();
});
window.addEventListener('pageshow', (e) => {
  if (!e.persisted || !shown) return;
  if (drawnWith !== resumeNow()) renderAnew(shown);
  else drawTrack(id);
  drawStep(shown);
  const answers = root.querySelector('#kit-answers');
  if (answers) answers.innerHTML = answersHtml();
});

/** What the site still knows of a job that left the list; null when that is nothing, or it can't be read. */
async function whatLeft(): Promise<LeftJob | null> {
  try {
    const res = await fetchAgain(dataUrl(base, leftPackOf(id)));
    return res.ok ? await fromPack<LeftJob>(res, id) : null;
  } catch {
    return null;
  }
}
function showLeft(j: LeftJob): void {
  const day = shortDay(j.day, new Date().toISOString().slice(0, 10));
  const where = j.workplace === 'remote' ? ' (remote)' : j.place ? ` in ${esc(j.place)}` : '';
  document.title = `${j.title} at ${j.company} · ApplyPilot`;
  const job = `<strong>${esc(j.title)}</strong> at ${esc(j.company)}${where}`;
  root.innerHTML = `${
    j.old
      ? `<h1>This job is over 60 days old</h1><p>${job} was posted ${esc(day)}. Old postings are often filled already, so we no longer list it. <a href="${esc(safeUrl(j.old))}" target="_blank" rel="noopener">See if it’s still open ↗</a></p>`
      : `<h1>This job has closed</h1><p>${job} left the company’s job board. We last saw it there ${esc(day)}.</p>`
  }<h2>Open jobs like it</h2><ul class="left-links">${[...moreLinks(j).map((m) => [base + m.query, m.label.replace(/^More (.)/, (_, c: string) => c.toUpperCase())]), ...(j.hiring ? [[companyUrl(base, j.company), `Open jobs at ${j.company}`]] : []), [base, 'All open jobs']].map(([href, label]) => `<li><a href="${esc(href!)}">${esc(label!)} →</a></li>`).join('')}</ul>`;
}

async function load() {
  if (!/^[0-9a-z]{6,20}$/.test(id)) {
    root.innerHTML = `<h1>Job not found</h1><p><a href="${base}">See all open jobs</a></p>`;
    return;
  }
  try {
    if (!canUnpack()) {
      root.innerHTML = `<h1>This browser is too old to show jobs</h1><p>Update it, or open this page in another browser.</p>`;
      return;
    }
    const job = await readPack<Detail>(base, packOf(id), id);
    if (!job) {
      drawStep(null);
      const left = await whatLeft();
      if (left) return showLeft(left);
      const t = getTracked()[id];
      // Only a job this visitor tracked is known to have existed; any other id may just be mistyped.
      root.innerHTML = t
        ? `<h1>This job has closed</h1><p>${esc(t.job.title)} at ${esc(t.job.company)} is no longer listed on the company’s board. <a href="${base}">See open jobs</a></p>`
        : `<h1>Job not found</h1><p>This job may have closed, or the link may be wrong. <a href="${base}">See open jobs</a></p>`;
      if (!t) document.title = 'Job not found · ApplyPilot';
      return;
    }
    render(job);
    drawStep(job);
    // One job after another: the kit is ready without asking for it each time.
    if (stepOf(getApplyList(), id)) openKit(job, false);
    // The link from My jobs to the interview practice lands on it (this page is built after it loads).
    if (location.hash === '#prep') document.getElementById('prep')?.scrollIntoView();
  } catch {
    root.innerHTML = `<h1>Couldn’t load this job</h1><p>Check your connection and refresh. <a href="${base}">All jobs</a></p>`;
  }
}

void load();
