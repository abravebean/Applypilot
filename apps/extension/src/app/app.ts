import { redated } from '@applypilot/core/onboard/dates.ts';
import { cityList, LANGUAGE_LEVELS, type LanguageLevel } from '@applypilot/core/onboard/setup.ts';
import { highSchoolAnswers, keepable, keepablePast, knowsHighSchool, remember } from '@applypilot/core/apply/remembered.ts';
import { educationFrom, schoolsFrom } from '@applypilot/core/onboard/education.ts';
import { stateCode } from '@applypilot/core/config/states.ts';
import { namePartsOf } from '@applypilot/core/onboard/name-parts.ts';
import { parseResume, textLines, type ResumeDraft } from '@applypilot/core/onboard/parse-resume.ts';
import { getSetup, saveSetup } from '../profile.ts';
import { resumeFileLines } from '../read-resume.ts';
import { chromeKV, deleteAllData, getPrefs, getRemembered, KEYS, setAutoFill, setPrefs, type KV, type Setup } from '../store.ts';
import { cannotKeep, getOwnResume, OWN_RESUME_ACCEPT, saveOwnResume } from '../own-resume.ts';
import { toBase64 } from '../fill-context.ts';
import { loadSetupFile, MOST_FILE_BYTES, setupFile } from '../setup-file.ts';
import { listSent, MOST_FORMS, removeSent, type SentForm } from '../sent.ts';
import { AUTO_SITES, askForJobSites, jobSitesOn, leaveJobSites } from '../sites.ts';
import { DEV, watchForNewBuild } from '../dev-reload.ts';

/**
 * The extension's setup page, for the Fill button only: the person's resume and the answers that only they can give.
 * The extension doesn't look for jobs; the ApplyPilot website does. No framework: views return HTML strings, and
 * every stored value goes through esc() before it reaches innerHTML. It never submits an application.
 */
const kv: KV = chromeKV;
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
// Someone is watching the button: one quick retry and a 15-second limit, not the bot's minutes of patient retries.
function toast(msg: string, bad = false) {
  const el = document.createElement('div');
  el.className = `toast${bad ? ' toast-bad' : ''}`;
  el.textContent = msg;
  $('#toasts')!.append(el);
  setTimeout(() => el.remove(), 3600);
}
function title(t: string, sub = '', actions = '') {
  $('#page-title')!.textContent = t;
  $('#page-sub')!.textContent = sub;
  $('#topbar-actions')!.innerHTML = actions;
  document.title = `${t} · ApplyPilot`;
}

const wiz: { step: number; draft: (ResumeDraft & { suggest: { firstName: string; lastName: string; city: string; state: string; titles: string[] } }) | null; v: Record<string, any>; file: File | null } = {
  step: 1,
  draft: null,
  v: {},
  file: null,
};
/** Fields picked in setup, and catalog companies she unticked. */
const STEPS = ['Your resume', 'Confirm 5 things'];
const field = (name: string, label: string, value: unknown = '', attrs = '') =>
  `<label class="field"><span>${esc(label)}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
/** An optional question has a third choice, "Leave for me": unanswered, the Fill button leaves it to the person. */
const yesNo = (name: string, label: string, value: unknown, optional = false, unset = 'Leave for me') =>
  `<fieldset class="field yn"><legend>${esc(label)}</legend>
    <label><input type="radio" name="${name}" value="yes"${optional ? '' : ' required'}${value === true ? ' checked' : ''}> Yes</label>
    <label><input type="radio" name="${name}" value="no"${value === false ? ' checked' : ''}> No</label>${
      optional ? `\n    <label><input type="radio" name="${name}" value=""${typeof value !== 'boolean' ? ' checked' : ''}> ${esc(unset)}</label>` : ''
    }</fieldset>`;

/** On-site and hybrid questions are answered Yes only for offices in these cities or the person's own. */
const nearbyField = (value: unknown) => field('nearby', 'Other cities you could commute to (optional, e.g. Aurora, Lakewood)', value, 'maxlength="600"');

/** Every yes/no answer: the form field, where it's saved, and its question. Setup and the Fill page both use this list. */
const YES_NO = [
  { name: 'authorized', key: 'authorizedToWorkInUs', label: 'Legally authorized to work in the US?' },
  { name: 'sponsorship', key: 'requiresSponsorship', label: 'Will need visa sponsorship now or later?' },
  { name: 'citizen', key: 'usCitizen', label: 'A US citizen?', optional: true },
  { name: 'greencard', key: 'greenCard', label: 'Have a US green card (permanent resident)?', optional: true },
  { name: 'over18', key: 'over18', label: 'At least 18 years old?', optional: true },
  { name: 'relative', key: 'relativeAtCompany', label: 'A relative works at a company you apply to?', optional: true },
  { name: 'background', key: 'backgroundCheckOk', label: 'OK with a background check?', optional: true },
  { name: 'relocate', key: 'willingToRelocate', label: 'Willing to relocate?', optional: true },
  { name: 'before', key: 'workedForThemBefore', label: 'Worked before for companies you apply to?', optional: true, unset: 'Ask me' },
  { name: 'texts', key: 'textsOk', label: 'May employers text you about your application?', optional: true, unset: 'Not set (counts as No)' },
  { name: 'duties', key: 'essentialDutiesOk', label: 'Can do the essential duties of jobs you apply for, with or without accommodation?', optional: true },
  { name: 'transport', key: 'reliableTransportation', label: 'Have reliable transportation to work?', optional: true },
  { name: 'drug', key: 'drugScreenOk', label: 'OK with a drug screen?', optional: true },
  { name: 'noncompete', key: 'boundByNonCompete', label: 'Bound by a non-compete or non-solicit agreement?', optional: true },
  { name: 'license', key: 'driversLicense', label: "Have a valid driver's license?", optional: true },
  { name: 'clearance', key: 'activeClearance', label: 'Hold an active security clearance now?', optional: true },
  { name: 'travel', key: 'willingToTravel', label: 'Willing to travel for work?', optional: true },
] as const;
const yesNoFields = (value: Record<string, unknown>, optional: boolean) =>
  YES_NO.filter((q) => 'optional' in q === optional)
    .map((q) => yesNo(q.name, q.label, value[q.key], optional, 'unset' in q ? q.unset : undefined))
    .join('\n        ');
/** The form's yes/no choices; a question left for the person is left out. */
function readYesNo(f: FormData): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const q of YES_NO) if (f.get(q.name) === 'yes' || f.get(q.name) === 'no') out[q.key] = f.get(q.name) === 'yes';
  return out;
}


/** The languages they know: only what they type and pick here, never read from the resume or guessed. */
const LEVEL_NAMES: Record<LanguageLevel, string> = { basic: 'Basic', conversational: 'Conversational (intermediate)', fluent: 'Fluent', native: 'Native' };
const COMMON_LANGUAGES = ['English', 'Spanish', 'Vietnamese', 'Chinese', 'Mandarin', 'Cantonese', 'Tagalog', 'Arabic', 'French', 'Korean', 'Russian', 'Portuguese', 'Haitian Creole', 'Hindi', 'German', 'Polish', 'Italian', 'Urdu', 'Japanese', 'American Sign Language'];
const languageFields = (list: Array<{ language: string; level?: LanguageLevel }>) =>
  `<fieldset class="field langs"><legend>Languages you know, and how well</legend>
          ${Array.from({ length: Math.min(5, Math.max(3, list.length + 1)) }, (_, i) => `<div class="pay"><input name="lang" list="lang-list" aria-label="Language ${i + 1}" value="${esc(list[i]?.language ?? '')}" maxlength="60"><select name="langlevel" aria-label="How well, language ${i + 1}"><option value="">How well?</option>${LANGUAGE_LEVELS.map((l) => `<option value="${l}"${list[i]?.level === l ? ' selected' : ''}>${LEVEL_NAMES[l]}</option>`).join('')}</select></div>`).join('')}
          <datalist id="lang-list">${COMMON_LANGUAGES.map((l) => `<option value="${l}"></option>`).join('')}</datalist>
        </fieldset>`;
function readLanguages(f: FormData): Array<{ language: string; level?: LanguageLevel }> {
  const levels = f.getAll('langlevel').map(String);
  const all = f.getAll('lang').map((l, i) => {
    const level = LANGUAGE_LEVELS.find((x) => x === levels[i]);
    return { language: trimmed(l), ...(level ? { level } : {}) };
  });
  return all.filter((l, i) => l.language && all.findIndex((o) => o.language.toLowerCase() === l.language.toLowerCase()) === i);
}

type Values = Record<string, any>;
const trimmed = (x: unknown) => String(x ?? '').trim();

/** Every answer of step 3 and the Fill page, from what the person typed or from their saved setup. */
function answerFields(v: Values): string {
  const arr: string[] = v['arrangements'] ?? [];
  return `<div class="form-grid">
        ${yesNoFields(v['yesNo'] ?? {}, false)}
      </div>
      <h3 class="wiz-h">Optional <span class="subtle">· each answer saves you a question on forms</span></h3>
      <div class="form-grid">
        <fieldset class="field yn"><legend>Work arrangements you accept</legend>
          ${['remote', 'hybrid', 'onsite'].map((a) => `<label><input type="checkbox" name="arr" value="${a}"${arr.includes(a) ? ' checked' : ''}> ${a[0]!.toUpperCase() + a.slice(1)}</label>`).join('')}
        </fieldset>
        ${field('notice', 'Weeks of notice you give (0: can start now)', v['notice'] ?? '', 'type="number" min="0" max="26"')}
        <div class="field"><span>Pay you expect (USD)</span><div class="pay"><input name="salary" aria-label="Pay you expect (USD)" value="${esc(v['salary'] ?? '')}" type="number" min="0" step="any"><select name="per" aria-label="Per year or per hour"><option value="year">per year</option><option value="hour"${v['per'] === 'hour' ? ' selected' : ''}>per hour</option></select></div></div>
        ${field('hear', 'How you hear about jobs (e.g. Company website, Job board)', v['hear'] ?? '', 'maxlength="80"')}
        ${nearbyField(v['nearby'])}
        ${languageFields(v['languages'] ?? [])}
        ${yesNoFields(v['yesNo'] ?? {}, true)}
      </div>
      <p class="subtle">“Worked before”: with No, ApplyPilot still asks you when a company on your resume is named.</p>
      <label class="check"><input type="checkbox" name="consent"${v['consent'] ? ' checked' : ''}> ApplyPilot may tick required "I agree to the privacy policy" boxes on application forms</label>`;
}
const readAnswers = (f: FormData): Values => ({
  yesNo: readYesNo(f), languages: readLanguages(f), arrangements: f.getAll('arr'), notice: f.get('notice'), salary: f.get('salary'), per: f.get('per'), hear: f.get('hear'), nearby: f.get('nearby'), consent: f.get('consent') === 'on',
});
/** The same values from a saved setup, to show them again. */
const answersFrom = (s: Setup): Values => ({
  yesNo: s.answers, languages: s.answers.languages ?? [], arrangements: s.answers.arrangements, notice: s.answers.noticeWeeks, salary: s.answers.salaryUsd ?? s.answers.hourlyUsd ?? '', per: !s.answers.salaryUsd && s.answers.hourlyUsd ? 'hour' : 'year',
  hear: s.answers.howDidYouHear ?? '', nearby: s.targets.nearbyCities.join('; '), consent: s.answers.consentDataProcessing, street: s.location.street, zip: s.location.zip,
});
const savedAnswers = (v: Values) => ({
  ...v['yesNo'],
  salaryUsd: v['salary'] && v['per'] !== 'hour' ? Math.round(Number(v['salary'])) : null,
  hourlyUsd: v['salary'] && v['per'] === 'hour' ? Number(v['salary']) : null,
  howDidYouHear: trimmed(v['hear']) || null,
  ...(trimmed(v['notice']) ? { noticeWeeks: Number(v['notice']) } : {}),
  ...(v['languages']?.length ? { languages: v['languages'] } : {}),
  arrangements: v['arrangements'] ?? [], consentDataProcessing: v['consent'] === true,
});
const placeOf = (v: Values) => ({
  city: trimmed(v['city']), state: trimmed(v['state']).toUpperCase(), ...(trimmed(v['street']) ? { street: trimmed(v['street']) } : {}), ...(trimmed(v['zip']) ? { zip: trimmed(v['zip']) } : {}),
});
const addressFields = (street: unknown, zip: unknown) => `${field('street', 'Street address (optional)', street, 'autocomplete="street-address" maxlength="200"')}
        ${field('zip', 'ZIP code (optional)', zip, 'autocomplete="postal-code" maxlength="12"')}`;

/** How the Fill button will answer School, Degree and Field of study, so a wrong reading is seen before it is used. */
function educationNote(m: ResumeDraft['master']): string {
  const e = educationFrom(m.education);
  const parts = [e.school && `School: ${e.school}`, e.degree && `Degree: ${e.degree}`, e.discipline && `Field of study: ${e.discipline}`].filter(Boolean);
  return `<div class="subtle" data-education>On forms: ${parts.length ? esc(parts.join(' · ')) : 'school and degree questions are left for you'}</div>`;
}

const loadButton = (label: string) => `<label class="btn btn-ghost">${label}<input type="file" accept="application/json,.json" data-load-setup hidden></label>`;

function viewSetup(): string {
  title('Set up the Fill button', 'About a minute. ApplyPilot fills application forms with your own answers. Nothing is guessed.');
  const d = wiz.draft;
  const v = wiz.v;
  const stepper = `<ol class="stepper">${STEPS.map((s, i) => `<li class="${i + 1 < wiz.step ? 'done' : i + 1 === wiz.step ? 'now' : ''}"><span>${i + 1}</span>${esc(s)}</li>`).join('')}</ol>`;
  let body = '';
  if (wiz.step === 1 || !d) {
    body = `<form class="card card-pad wiz" data-wiz="1">
      <h2>Start with your resume</h2>
      <label class="drop" id="drop"><input type="file" name="file" accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden>
        <span class="ico ico-file" aria-hidden="true"></span><b>Choose your resume (PDF or Word)</b><span class="subtle">or drop it here</span><span class="drop-name" id="drop-name"></span></label>
      <details class="table-toggle"><summary>Or paste your resume as text</summary><textarea name="text" rows="8" placeholder="Paste the whole resume here"></textarea></details>
      <p class="subtle">Your resume is read inside this browser and stays on this computer.</p>
      <div class="wiz-actions"><span></span><button class="btn btn-primary" type="submit">Read resume</button></div>
    </form>
    <p class="subtle">Have a Fill setup file? ${loadButton('Load it')}</p>`;
  } else if (wiz.step === 2) {
    const m = d.master;
    const DATE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
    const datesMissing = m.experience.some((e) => !DATE.test(e.start) || !(DATE.test(e.end) || e.end === 'present'));
    const five = (n: number, what: string, fields: string, half = false) => `<section class="five${half ? ' half' : ''}"><h3><span>${n}</span>${what}</h3><div class="form-grid">${fields}</div></section>`;
    // What the resume's own words can't settle is worth a look; a missing email or phone is already an empty box here.
    const look = d.warnings.filter((w) => !/^(No (email|phone|"City|summary)|Could not find the name)/.test(w));
    body = `<form class="card card-pad wiz" data-wiz="2">
      <h2>Confirm 5 things</h2>
      <p class="subtle">These go on applications in your name.</p>
      <div class="fives">
      ${five(1, 'Legal name', field('firstName', 'First name', v['firstName'] ?? d.suggest.firstName, 'required') + field('lastName', 'Last name', v['lastName'] ?? d.suggest.lastName, 'required'))}
      ${five(2, 'Email', field('email', 'Email', v['email'] ?? d.email, 'type="email" required'), true)}
      ${five(3, 'Phone', field('phone', 'Phone', v['phone'] ?? d.phone, 'required'), true)}
      ${five(4, 'Where you live', field('city', 'City', v['city'] ?? d.suggest.city, 'required') + field('state', 'State (2 letters)', v['state'] ?? d.suggest.state, 'required maxlength="2" pattern="[A-Za-z]{2}"'))}
      ${five(5, 'Working in the US', yesNoFields(v['yesNo'] ?? {}, false))}
      </div>
      <details class="table-toggle" data-read ${datesMissing || look.length ? 'open' : ''}><summary>What was read from your resume</summary>
      ${look.length ? `<div class="callout"><b>Please check:</b><ul class="plain cons">${look.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
      <div class="form-grid">
        ${field('linkedin', 'LinkedIn', v['linkedin'] ?? d.linkedin)}
        ${field('years', 'Years of experience', v['years'] ?? d.experienceYears, 'type="number" min="0" max="60" step="0.5" required')}
      </div>
      <label class="field"><span>Summary (top of every resume, optional)</span><textarea name="summary" rows="3">${esc(v['summary'] ?? m.summaries[0]?.text ?? '')}</textarea></label>
      <h3 class="wiz-h">From your resume <span class="subtle">· used word for word, never changed or added to</span></h3>
      <div class="resume-preview">
        <div><b>Skills</b> ${m.skills.map((s) => `<div class="subtle">${esc(s.category)}: ${esc(s.items.join(', '))}</div>`).join('') || '<div class="subtle">none found</div>'}</div>
        ${m.experience
          .map(
            (e, i) => `<div><b>${esc(e.title)}</b> · ${esc(e.company)}${e.location ? ` <span class="subtle">· ${esc(e.location)}</span>` : ''}
              <div class="role-dates">
                <label class="field"><span>Start (YYYY-MM or YYYY)</span><input name="start-${i}" value="${esc(v['dates']?.[i]?.start ?? e.start)}" required pattern="\\d{4}(-(0[1-9]|1[0-2]))?"></label>
                <label class="field"><span>End (YYYY-MM, YYYY or present)</span><input name="end-${i}" value="${esc(v['dates']?.[i]?.end ?? e.end)}" required pattern="\\d{4}(-(0[1-9]|1[0-2]))?|[Pp]resent"></label>
              </div><ul>${e.bullets.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul></div>`,
          )
          .join('')}
        ${m.education.length ? `<div><b>Education</b>${m.education.map((x) => `<div class="subtle">${esc(x.line)}</div>`).join('')}${educationNote(m)}</div>` : ''}
      </div>
      </details>
      <div class="wiz-actions"><button class="btn btn-ghost" type="button" data-wiz-back>Back</button><button class="btn btn-primary" type="submit">Start filling</button></div>
    </form>`;
  }
  return `<div class="wiz-wrap">${stepper}${body}</div>`;
}

async function readResume(form: HTMLFormElement) {
  const file = $<HTMLInputElement>('input[type=file]', form)!.files?.[0];
  const text = String(new FormData(form).get('text') ?? '');
  if (!file && !text.trim()) throw new Error('Choose your resume, or paste the text');
  let draft: ResumeDraft;
  if (file) {
    draft = parseResume(await resumeFileLines(file));
  } else draft = parseResume(textLines(text));
  wiz.file = file ?? null;
  const { first: firstName, middle, last } = namePartsOf(draft.name);
  const lastName = [middle, last].filter(Boolean).join(' ');
  const [city = '', region = ''] = draft.location.split(/,\s*/);
  const state = stateCode(region) || (/^[A-Z]{2}$/.test(region) ? region : '');
  const titles = [...new Set(draft.master.experience.map((e) => e.title).filter(Boolean))].slice(0, 3);
  wiz.draft = { ...draft, suggest: { firstName, lastName, city, state, titles } };
  // A new resume keeps the answers they gave before.
  const had = await getSetup(kv);
  wiz.v = had ? answersFrom(had) : {};
}


const keepOwn = async (file: File) => saveOwnResume(kv, { name: file.name, base64: toBase64(new Uint8Array(await file.arrayBuffer())) });

async function finishSetup() {
  const v = wiz.v;
  const d = wiz.draft!;
  const name = `${v['firstName']} ${v['lastName']}`;
  const master = structuredClone(d.master);
  master.contact = { ...master.contact, name, email: v['email'], phone: v['phone'], location: `${v['city']}, ${v['state']}`, ...(v['linkedin'] ? { linkedin: v['linkedin'] } : {}) };
  master.summaries = [{ id: 'sum-resume', approved: true, text: String(v['summary']).trim() }];
  master.experience = master.experience.map((e, i) => redated(e, v['dates']?.[i]?.start ?? e.start, v['dates']?.[i]?.end ?? e.end));
  await saveSetup(kv, {
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    contact: { firstName: v['firstName'], lastName: v['lastName'], email: v['email'], phone: v['phone'], ...(v['linkedin'] ? { linkedin: v['linkedin'] } : {}) },
    location: placeOf(v),
    experienceYears: Number(v['years']),
    master,
    // The extension no longer searches for jobs; these only label the jobs sent from the website's "Fill with extension".
    targets: { titles: d.suggest.titles.length ? d.suggest.titles : ['Any'], nearbyCities: cityList(String(v['nearby'] ?? '')), remoteUs: true, industries: [], qaPreset: false, employers: [] },
    answers: savedAnswers(v),
  });
  // The file as it is, so Fill can attach it when they want their own. Pasted text has none, and an old one is out of date.
  await (wiz.file && !cannotKeep(wiz.file.name, wiz.file.size) ? keepOwn(wiz.file) : kv.remove(KEYS.ownResume)).catch(() => undefined);
  Object.assign(wiz, { step: 1, draft: null, v: {}, file: null });
  toast(`You're set up, ${v['firstName']}.`);
  scrollTo(0, 0);
  location.hash = '#/settings';
}

async function wizardSubmit(form: HTMLFormElement) {
  const step = Number(form.dataset['wiz']);
  const f = new FormData(form);
  const btn = $<HTMLButtonElement>('button[type=submit]', form)!;
  if (step === 1) {
    btn.disabled = true;
    btn.textContent = 'Reading…';
    try {
      await readResume(form);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Read resume';
    }
  } else if (step === 2) {
    Object.assign(wiz.v, {
      firstName: f.get('firstName'), lastName: f.get('lastName'), email: f.get('email'), phone: f.get('phone'),
      city: f.get('city'), state: String(f.get('state')).toUpperCase(), linkedin: f.get('linkedin'), years: f.get('years'),
      summary: f.get('summary'),
      yesNo: { ...wiz.v['yesNo'], ...readYesNo(f) },
      dates: wiz.draft!.master.experience.map((_, i) => ({ start: String(f.get(`start-${i}`)).trim(), end: String(f.get(`end-${i}`)).trim().toLowerCase() })),
    });
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      return await finishSetup();
    } finally {
      btn.disabled = false;
      btn.textContent = 'Start filling';
    }
  }
  wiz.step = step + 1;
  await render();
}


// ---------------------------------------------------------------- settings
/** One sent form: folded up, with every answer inside. */
function sentRow(f: SentForm): string {
  const name = [f.title || 'Application', f.company].filter(Boolean).join(' · ');
  const day = new Date(f.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return `<li data-sent-row><details><summary><b>${esc(name)}</b> <span class="subtle">${esc(day)}</span></summary>
      ${f.resume ? `<p class="subtle">Resume: ${esc(f.resume.name)}${f.resume.made ? ', made for this job' : ', your own'}</p>` : ''}
      <dl class="sent">${f.answers.map((a) => `<dt>${esc(a.label)}</dt><dd>${a.hidden ? '<span class="subtle">Private, so not saved</span>' : esc(a.value)}</dd>`).join('')}</dl>
      <p>${/^https?:/i.test(f.url) ? `<a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">Open the form</a> ` : ''}<button class="btn btn-ghost" type="button" data-unsend="${esc(f.id)}" aria-label="Delete: ${esc(name)}">Delete</button></p></details></li>`;
}
function sentCard(sent: SentForm[], on: boolean): string {
  return `<div class="card card-pad" data-sent>
    <div class="card-head"><h2>Answers you sent</h2></div>
    <label class="check"><input type="checkbox" data-save-sent ${on ? 'checked' : ''}> Save a copy when I press Submit</label>
    ${sent.length ? `<ul class="plain">${sent.map(sentRow).join('')}</ul>${sent.length > 1 ? '<button class="btn btn-ghost" type="button" data-unsend-all>Delete all</button>' : ''}` : '<p class="subtle">None yet. Use Fill on a form, press its Submit, and your answers show up here.</p>'}
    <p class="subtle">Only on this computer, for your last ${MOST_FORMS} forms. Never saved: health, race, gender or ID numbers.</p>
  </div>`;
}
function resumeCard(own: string | null, attach: 'made' | 'own'): string {
  const mine = own !== null && attach === 'own';
  return `<div class="card card-pad" data-attach>
    <div class="card-head"><h2>Resume to attach</h2></div>
    <label class="check"><input type="radio" name="attach" value="made"${mine ? '' : ' checked'}> One made for each job, from your own lines</label>
    <label class="check"><input type="radio" name="attach" value="own"${mine ? ' checked' : ''}${own === null ? ' disabled' : ''}> My own file${own === null ? '' : `: ${esc(own)}`}</label>
    <p class="subtle">You can switch on each form too.</p>
    <label class="btn btn-ghost">${own === null ? 'Choose my file' : 'Choose another file'}<input type="file" data-own-file accept="${OWN_RESUME_ACCEPT}" class="sr-file"></label>
  </div>`;
}
/** A resume often leaves it out, and forms still ask. Kept like a school they typed on a form, so Fill adds it after the resume's. */
const highSchoolForm = `<form data-high-school>
      <h3 class="wiz-h">Your high school</h3>
      <p class="subtle">Not on your resume? Add it once, and Fill adds it on forms that ask for every school.</p>
      <div class="form-grid">
        ${field('school', 'High school name', '', 'required maxlength="200"')}
        ${field('discipline', 'Area of study (optional)', '', 'maxlength="100"')}
        ${field('city', 'City (optional)', '', 'maxlength="100"')}
        ${field('state', 'State (2 letters, optional)', '', 'maxlength="2" pattern="[A-Za-z]{2}"')}
        ${yesNo('graduated', 'Did you graduate?', undefined, true)}
      </div>
      <button class="btn btn-ghost" type="submit">Add high school</button>
    </form>`;
async function saveHighSchool(form: HTMLFormElement) {
  const f = new FormData(form);
  const say = (name: string) => trimmed(f.get(name));
  const graduated = say('graduated');
  const answers = highSchoolAnswers(say('school'), {
    discipline: say('discipline'), city: say('city'), state: say('state').toUpperCase(),
    ...(graduated === 'yes' ? { graduated: 'Yes', degree: 'High School' } : graduated === 'no' ? { graduated: 'No' } : {}),
  });
  await kv.set(KEYS.remembered, remember(await getRemembered(kv), answers));
  await render();
  toast('High school added');
}
async function viewSettings(): Promise<string> {
  const s = (await getSetup(kv))!;
  const kept = Object.entries(await getRemembered(kv));
  const { rememberAnswers: remembering, autoFillSites, attachResume, saveSent } = await getPrefs(kv);
  const [own, sent] = [await getOwnResume(kv), await listSent(kv)];
  const sitesOn = await jobSitesOn();
  // Every site they turned on, also one turned on from a form.
  const autoSites = [...AUTO_SITES.filter((a) => sitesOn || a.always || autoFillSites.includes(a.site)), ...autoFillSites.filter((x) => !AUTO_SITES.some((a) => a.site === x)).map((x) => ({ site: x, name: x }))];
  const open = YES_NO.filter((q) => 'optional' in q && (s.answers as Record<string, unknown>)[q.key] === undefined).length;
  title('Fill button', 'Your details for filling company application forms.');
  return `<div class="grid two-col">
    <div class="card card-pad">
      <div class="card-head"><h2>Ready to fill</h2></div>
      <p>Press <b>Fill with ApplyPilot</b> on the form. No button there? Click the ApplyPilot icon and press <b>Fill this form</b>. You check every answer and press Submit yourself.</p>
      <p class="subtle">Long form, like Workday? Press Fill once. Each time you press Next, the new page is filled too.</p>
      ${sitesOn ? '<p class="subtle">The Fill button shows by itself on Workday, BambooHR, iCIMS and other job sites. <button class="btn btn-ghost" type="button" data-sites="off">Turn off</button></p>' : '<p>The button shows by itself on Greenhouse, Lever and Ashby.</p><button class="btn btn-ghost" type="button" data-sites="on">Show it on Workday, BambooHR, iCIMS and more</button>'}
      <p class="subtle">Filling as ${esc(s.contact.firstName)} ${esc(s.contact.lastName)} · ${esc(s.contact.email)}</p>
      ${s.master.sections ? '' : '<p class="subtle">Set up before December 21, 2026? Press Change my resume and choose your resume again so tailored resumes keep your own section headings.</p>'}
      ${open > 9 ? '<p>Want fewer questions left on forms? <a href="#more" data-more>Answer a few more here</a>.</p>' : ''}
      <a class="btn btn-primary" href="https://applypilot.kevinvtran.dev/" target="_blank" rel="noopener">Find jobs on the ApplyPilot website</a>
    </div>
    <div class="card card-pad">
      <div class="card-head"><h2>Your data</h2></div>
      <p class="subtle">Your resume and answers are kept only in this browser's storage on this computer. They go onto a form only when Fill fills it. Many sites upload a resume as soon as it is attached; you press Next and Submit yourself.</p>
      <p class="subtle">What you type on a form after Fill is kept two weeks, so a closed page can be put back. Never kept: health, race, gender or ID numbers.</p>
      <p class="subtle">New computer? Save your setup, then load it there. The file has your resume and answers, so keep it private.</p>
      <button class="btn btn-ghost" type="button" data-save-setup>Save my setup</button>
      ${loadButton('Load a setup')}
      <button class="btn btn-ghost" type="button" data-redo-setup>Change my resume</button>
      <button class="btn btn-ghost" type="button" data-delete-all>Delete all my data</button>
    </div>
  </div>
  ${resumeCard(own?.name ?? null, attachResume)}
  <div class="card card-pad" data-auto>
    <div class="card-head"><h2>Fill as soon as a form opens</h2></div>
    <p class="subtle">On these sites, a form fills when you reach it, without pressing Fill. You still press Next and Submit.</p>
    ${autoSites.map((a) => `<label class="check"><input type="checkbox" data-auto-site="${esc(a.site)}"${autoFillSites.includes(a.site) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('\n    ')}
  </div>
  <form class="card card-pad" data-answers id="more">
    <div class="card-head"><h2>Your details and answers</h2></div>
    <p class="subtle">Fill uses these on every form. "Leave for me" leaves that question to you.</p>
    <div class="form-grid">
        ${field('firstName', 'Legal first name', s.contact.firstName, 'required')}
        ${field('lastName', 'Legal last name', s.contact.lastName, 'required')}
        ${field('email', 'Email', s.contact.email, 'type="email" required')}
        ${field('phone', 'Phone', s.contact.phone, 'required')}
        ${field('city', 'City', s.location.city, 'required')}
        ${field('state', 'State (2 letters)', s.location.state, 'required maxlength="2" pattern="[A-Za-z]{2}"')}
        ${addressFields(s.location.street, s.location.zip)}
        ${field('linkedin', 'LinkedIn', s.contact.linkedin)}
    </div>
    <h3 class="wiz-h">Questions</h3>
    ${answerFields(answersFrom(s))}
    <button class="btn btn-primary" type="submit">Save answers</button>
  </form>
  <div class="card card-pad" data-remembered>
    <div class="card-head"><h2>Remembered answers</h2></div>
    <label class="check"><input type="checkbox" data-remember-on ${remembering ? 'checked' : ''}> Remember what I answer on forms</label>
    ${
      kept.length
        ? `<p class="subtle">Filled when a form asks the same question, and offered for close ones. Change one by typing over it.</p><ul class="plain">${kept
            .map(([k, r]) => `<li class="kept"><label class="field"><span>${esc(r.label)}${r.instead !== undefined ? ` (your setup says ${esc(r.instead)})` : ''}</span>${r.value.length > 60 ? `<textarea rows="3" data-kept="${esc(k)}">${esc(r.value)}</textarea>` : `<input data-kept="${esc(k)}" value="${esc(r.value)}">`}</label><button class="btn btn-ghost" type="button" data-forget="${esc(k)}" aria-label="Remove: ${esc(r.label)}">Remove</button></li>`)
            .join('')}</ul>${kept.length > 1 ? '<button class="btn btn-ghost" type="button" data-forget-all>Remove all</button>' : ''}`
        : '<p class="subtle">None yet. Press Fill on a form, answer what is left, and your answers show up here.</p>'
    }
    ${knowsHighSchool(Object.fromEntries(kept)) || (schoolsFrom(s.master.education) ?? []).some((x) => x.degree === 'High School' || /high ?school/i.test(x.school)) ? '' : highSchoolForm}
    <p class="subtle">Never kept: pay, health, race, gender, ID numbers, signatures, or answers about one company.</p>
  </div>
  ${sentCard(sent, saveSent)}`;
}

/** Saves the Fill page's details and answers. Contact lines on the resume change only where they were changed here. */
async function saveAnswers(form: HTMLFormElement) {
  const s = (await getSetup(kv))!;
  const f = new FormData(form);
  const v = readAnswers(f);
  const say = (name: string) => trimmed(f.get(name));
  const place = placeOf(Object.fromEntries(['city', 'state', 'street', 'zip'].map((k) => [k, say(k)])));
  const { firstName, lastName, email, phone, linkedin } = Object.fromEntries(['firstName', 'lastName', 'email', 'phone', 'linkedin'].map((k) => [k, say(k)])) as Record<string, string>;
  const { linkedin: oldLink = '', ...contact } = s.contact;
  const { linkedin: shownLink, ...top } = s.master.contact;
  const link = linkedin === oldLink ? shownLink : linkedin;
  const master = {
    ...s.master,
    contact: {
      ...top,
      ...(link ? { linkedin: link } : {}),
      ...(firstName !== s.contact.firstName || lastName !== s.contact.lastName ? { name: `${firstName} ${lastName}` } : {}),
      ...(email !== s.contact.email ? { email } : {}),
      ...(phone !== s.contact.phone ? { phone } : {}),
      ...(place.city !== s.location.city || place.state !== s.location.state ? { location: `${place.city}, ${place.state}` } : {}),
    },
  };
  await saveSetup(kv, {
    ...s,
    contact: { ...contact, firstName, lastName, email, phone, ...(linkedin ? { linkedin } : {}) },
    location: place,
    master,
    targets: { ...s.targets, nearbyCities: cityList(trimmed(v['nearby'])) },
    answers: savedAnswers(v),
  });
  toast('Answers saved');
}

// ---------------------------------------------------------------- router
let token = 0;
async function render() {
  const t = ++token;
  const setup = await getSetup(kv);
  const route = (location.hash.replace('#/', '') || 'settings').split('?')[0]!;
  const needsSetup = !setup || route === 'setup';
  document.body.classList.toggle('setup-mode', needsSetup);
  let html: string;
  try {
    html = needsSetup ? viewSetup() : await viewSettings();
  } catch (err) {
    html = `<div class="card empty"><strong>Couldn't load this page</strong>${esc((err as Error).message)}</div>`;
  }
  if (t !== token) return;
  $('#view')!.innerHTML = html;
  document.querySelectorAll<HTMLAnchorElement>('nav a').forEach((a) => a.classList.toggle('active', route.startsWith(a.dataset['route']!)));
  if (setup) $('#brand-sub')!.textContent = `${setup.contact.firstName} ${setup.contact.lastName}`;
}

document.addEventListener('click', async (e) => {
  const t = (e.target as Element).closest<HTMLElement>('[data-wiz-back],[data-redo-setup],[data-save-setup],[data-delete-all],[data-forget],[data-forget-all],[data-sites],[data-more],[data-unsend],[data-unsend-all]');
  if (!t) return;
  const d = t.dataset;
  try {
    if (d['more'] !== undefined) {
      e.preventDefault(); // the hash is the page's address here
      $('[data-answers] .wiz-h:last-of-type')!.scrollIntoView({ behavior: 'smooth' });
    } else if (d['sites'] !== undefined) {
      if (d['sites'] === 'on' ? !(await askForJobSites()) : !(await leaveJobSites())) return;
      await render();
    } else if (d['wizBack'] !== undefined) {
      wiz.step = Math.max(1, wiz.step - 1);
      await render();
    } else if (d['forget'] !== undefined) {
      const { [d['forget']]: _, ...rest } = await getRemembered(kv);
      await kv.set(KEYS.remembered, rest);
      await render();
      toast('Removed');
    } else if (d['forgetAll'] !== undefined) {
      if (!confirm('Remove every remembered answer? This cannot be undone.')) return;
      await kv.remove(KEYS.remembered);
      await render();
      toast('Removed');
    } else if (d['unsend'] !== undefined) {
      if (!confirm('Delete your copy of these answers? This cannot be undone.')) return;
      await removeSent(kv, d['unsend']);
      await render();
      toast('Deleted');
    } else if (d['unsendAll'] !== undefined) {
      if (!confirm('Delete your copies of every form you sent? This cannot be undone.')) return;
      await kv.remove(KEYS.sent);
      await render();
      toast('Deleted');
    } else if (d['saveSetup'] !== undefined) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([await setupFile(kv)], { type: 'application/json' }));
      a.download = 'applypilot-fill-setup.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('Saved to your downloads');
    } else if (d['redoSetup'] !== undefined) {
      location.hash = '#/setup';
    } else if (d['deleteAll'] !== undefined) {
      if (!confirm('Delete your resume and answers from this browser? This cannot be undone.')) return;
      await deleteAllData(kv);
      Object.assign(wiz, { step: 1, draft: null, v: {}, file: null });
      location.hash = '#/setup';
      toast('Deleted');
    }
  } catch (err) {
    toast((err as Error).message, true);
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target as HTMLFormElement;
  if (!form.matches('[data-wiz],[data-answers],[data-high-school]')) return;
  e.preventDefault();
  try {
    if (form.matches('[data-answers]')) return await saveAnswers(form);
    if (form.matches('[data-high-school]')) return await saveHighSchool(form);
    await wizardSubmit(form);
  } catch (err) {
    toast((err as Error).message, true);
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target as HTMLElement;
  if (t.matches('#drop input[type=file]')) $('#drop-name')!.textContent = (t as HTMLInputElement).files?.[0]?.name ?? '';
  if (t.dataset['autoSite']) {
    const site = t.dataset['autoSite'];
    const on = (t as HTMLInputElement).checked;
    await setAutoFill(kv, site, on);
    toast(on ? 'Forms there fill as soon as you reach them' : 'Forms there wait for you to press Fill');
  }
  if (t.matches('[name=attach]')) {
    const attachResume = (t as HTMLInputElement).value === 'own' ? 'own' : 'made';
    await setPrefs(kv, { attachResume });
    toast(attachResume === 'own' ? 'Fill attaches your own file' : 'Fill attaches a resume made for each job');
  }
  if (t.matches('[data-own-file]')) {
    const file = (t as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const no = cannotKeep(file.name, file.size);
      if (no) throw new Error(no);
      await keepOwn(file);
      await render();
      toast('Saved');
    } catch (err) {
      toast((err as Error).message, true);
    }
  }
  if (t.matches('[data-load-setup]')) {
    const input = t as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // the same file can be picked again after a fix
    if (!file) return;
    try {
      if (file.size > MOST_FILE_BYTES) throw new Error('That file is too big to be a Fill setup file.');
      const text = await file.text();
      if ((await getSetup(kv)) && !confirm('Replace the resume and answers saved here with the ones in this file?')) return;
      const { name } = await loadSetupFile(kv, text);
      Object.assign(wiz, { step: 1, draft: null, v: {}, file: null });
      if (location.hash === '#/settings') await render();
      else location.hash = '#/settings';
      toast(`You're set up, ${name}.`);
    } catch (err) {
      toast((err as Error).message, true);
    }
  }
  if (t.matches('[data-save-sent]')) {
    const on = (t as HTMLInputElement).checked;
    await setPrefs(kv, { saveSent: on });
    toast(on ? 'A copy is saved when you press Submit' : 'No copies will be saved');
  }
  if (t.matches('[data-remember-on]')) {
    const on = (t as HTMLInputElement).checked;
    await setPrefs(kv, { rememberAnswers: on });
    toast(on ? 'Fill will remember new answers' : 'Fill won’t remember new answers');
  }
  const key = t.dataset['kept'];
  if (key !== undefined) {
    const box = t as HTMLInputElement;
    const saved = await getRemembered(kv);
    const old = saved[key];
    if (!old) return;
    if (!(old.past ? keepablePast(old.past, box.value) : keepable(old.label, box.value))) {
      toast(box.value.trim() ? 'That answer can’t be kept' : 'To delete it, press Remove', true);
      box.value = old.value;
      return;
    }
    await kv.set(KEYS.remembered, { ...saved, [key]: { ...old, value: box.value.trim(), at: new Date().toISOString() } });
    toast('Saved');
  }
});
// A box that stops the form from being sent must be visible to say so.
document.addEventListener('invalid', (e) => (e.target as Element).closest('details')?.setAttribute('open', ''), true);
for (const type of ['dragover', 'drop'] as const) {
  document.addEventListener(type, (e) => {
    const drop = (e.target as Element).closest?.('#drop');
    if (!drop) return;
    e.preventDefault();
    const files = (e as DragEvent).dataTransfer?.files;
    if (type === 'drop' && files?.[0]) {
      $<HTMLInputElement>('input', drop)!.files = files;
      $('#drop-name')!.textContent = files[0].name;
    }
  });
}

window.addEventListener('hashchange', () => void render());
void render();

// Development: remember this page, so it reopens after the extension reloads itself on a new build.
if (DEV) {
  watchForNewBuild();
  const remember = () => void chrome.storage.local.set({ devReopen: location.hash || '#/settings' }); // local: session storage is wiped by the reload
  remember();
  window.addEventListener('hashchange', remember);
}
