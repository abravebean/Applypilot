import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { formUrl } from '@applypilot/core/apply/form-url.ts';
import { findEmployerBoard, type EmployerLookup } from '@applypilot/core/discovery/employer-lookup.ts';
import { asEmployer, CATALOG, CATALOG_CHECKED, catalogFor, INDUSTRIES, verifyCatalogEntry } from '@applypilot/core/discovery/catalog.ts';
import { formatPay } from '@applypilot/core/discovery/pay.ts';
import { parseWorkdayUrl } from '@applypilot/core/discovery/sources/workday.ts';
import type { Employer } from '@applypilot/core/config/schema.ts';
import { parseResume, pdfLines, textLines, type ResumeDraft } from '@applypilot/core/onboard/parse-resume.ts';
import { listApplications, markApplied, setApplicationStatus } from '../applications.ts';
import { browseJobs, DEFAULT_FILTERS, isFresh, refreshFeed, setJobStatus, type FeedResult, type JobFilters } from '../feed.ts';
import { addCatalogCompanies, addWorkdaySite, getConfig, getSetup, saveSetup, setEmployers } from '../profile.ts';
import { APPLICATION_STATUSES, chromeKV, deleteAllData, getJobs, getPrefs, getResumes, KEYS, postedOf, setPrefs, type ApplicationStatus, type KV, type StoredJob } from '../store.ts';
import { resumeFileName, tailorJob } from '../tailor.ts';
import { DEV, watchForNewBuild } from '../dev-reload.ts';

/**
 * ApplyPilot's app page. No framework: views return HTML strings, and every value from storage or a job
 * board goes through esc() before it reaches innerHTML. It never submits an application: it finds and ranks
 * jobs, builds resumes, opens the company's form, and records what the person says they sent.
 */
const kv: KV = chromeKV;
const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const safeUrl = (u: string | null | undefined) => (/^https:\/\//i.test(u ?? '') ? u! : null);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const list = (s: unknown) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean);
// Someone is watching the button: one quick retry and a 15-second limit, not the bot's minutes of patient retries.
const http = () => new PoliteHttp({ userAgent: 'ApplyPilot/0.1 (browser extension)', minIntervalMs: 500, retries: 1, timeoutMs: 15_000 });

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

const DECISION: Record<string, [string, string]> = { auto: ['chip-good', 'Strong match'], review: ['chip-warn', 'Worth a look'], skip: ['chip-neutral', 'Weak match'] };
const BLOCKER: Record<string, string> = {
  degree: 'Degree required', clearance: 'Security clearance', citizenship: 'Citizenship required', sponsorship: 'No visa sponsorship',
  suspicious: 'Looks like a job-spam posting', senior: 'Senior level',
};
const APP_STATUS: Record<ApplicationStatus, string> = { applied: 'Applied', response: 'Response', interview: 'Interview', offer: 'Offer', rejected: 'Rejected', withdrawn: 'Withdrawn' };
const band = (s: number) => (s >= 80 ? 'good' : s >= 60 ? 'warn' : 'low');
const chip = ([cls, label]: [string, string]) => `<span class="chip ${cls}">${esc(label)}</span>`;

// ---------------------------------------------------------------- setup wizard
const wiz: { step: number; draft: (ResumeDraft & { suggest: { firstName: string; lastName: string; city: string; state: string; titles: string[] } }) | null; v: Record<string, any>; lookups: Array<{ name: string; employer: Employer | null; note: string; picked?: boolean }> } = {
  step: 1,
  draft: null,
  v: {},
  lookups: [],
};
/** Fields picked in setup, and catalog companies she unticked. */
const pick = { industries: new Set<string>(), off: new Set<string>() };
const ago = (iso: string) => {
  const h = (Date.now() - Date.parse(iso)) / 3_600_000;
  return h < 1 ? 'just now' : h < 24 ? `${Math.round(h)}h ago` : `${Math.round(h / 24)}d ago`;
};
const STEPS = ['Your resume', 'Check it', 'Your answers', 'Where to look'];
const field = (name: string, label: string, value: unknown = '', attrs = '') =>
  `<label class="field"><span>${esc(label)}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const yesNo = (name: string, label: string, value: unknown) =>
  `<fieldset class="field yn"><legend>${esc(label)}</legend>
    <label><input type="radio" name="${name}" value="yes" required${value === true ? ' checked' : ''}> Yes</label>
    <label><input type="radio" name="${name}" value="no"${value === false ? ' checked' : ''}> No</label></fieldset>`;

function lookupList() {
  if (!wiz.lookups.length) return '';
  return `<ul class="lookups">${wiz.lookups
    .map(
      (l, i) => `<li>${
        l.employer
          ? `<label class="check"><input type="checkbox" data-pick="${i}"${l.picked === false ? '' : ' checked'}> <b>${esc(l.name)}</b> <span class="chip chip-good">${esc(l.employer.ats)}</span></label>`
          : `<b>${esc(l.name)}</b> <span class="chip chip-neutral">not found</span>`
      }<div class="subtle">${esc(l.note)}</div></li>`,
    )
    .join('')}</ul>`;
}

function viewSetup(): string {
  title('Welcome to ApplyPilot', 'Four short steps. Everything comes from your resume and your own answers, and nothing is guessed.');
  const d = wiz.draft;
  const v = wiz.v;
  const stepper = `<ol class="stepper">${STEPS.map((s, i) => `<li class="${i + 1 < wiz.step ? 'done' : i + 1 === wiz.step ? 'now' : ''}"><span>${i + 1}</span>${esc(s)}</li>`).join('')}</ol>`;
  let body = '';
  if (wiz.step === 1 || !d) {
    body = `<form class="card card-pad wiz" data-wiz="1">
      <h2>Start with your resume</h2>
      <label class="drop" id="drop"><input type="file" name="file" accept="application/pdf,.pdf" hidden>
        <span class="ico ico-file" aria-hidden="true"></span><b>Choose your resume (PDF)</b><span class="subtle">or drop it here</span><span class="drop-name" id="drop-name"></span></label>
      <details class="table-toggle"><summary>Or paste your resume as text</summary><textarea name="text" rows="8" placeholder="Paste the whole resume here"></textarea></details>
      <p class="subtle">Your resume is read inside this browser and stays on this computer.</p>
      <div class="wiz-actions"><span></span><button class="btn btn-primary" type="submit">Read resume</button></div>
    </form>`;
  } else if (wiz.step === 2) {
    const m = d.master;
    body = `<form class="card card-pad wiz" data-wiz="2">
      <h2>Check what was read</h2>
      ${d.warnings.length ? `<div class="callout"><b>Please check:</b><ul class="plain cons">${d.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>` : '<div class="callout callout-ok">Everything was found. Give it a quick look.</div>'}
      <div class="form-grid">
        ${field('firstName', 'Legal first name', v['firstName'] ?? d.suggest.firstName, 'required')}
        ${field('lastName', 'Legal last name', v['lastName'] ?? d.suggest.lastName, 'required')}
        ${field('email', 'Email', v['email'] ?? d.email, 'type="email" required')}
        ${field('phone', 'Phone', v['phone'] ?? d.phone, 'required')}
        ${field('city', 'City', v['city'] ?? d.suggest.city, 'required')}
        ${field('state', 'State (2 letters)', v['state'] ?? d.suggest.state, 'required maxlength="2" pattern="[A-Za-z]{2}"')}
        ${field('linkedin', 'LinkedIn', v['linkedin'] ?? d.linkedin)}
        ${field('years', 'Years of experience', v['years'] ?? d.experienceYears, 'type="number" min="0" max="60" step="0.5" required')}
      </div>
      <label class="field"><span>Summary (top of every resume)</span><textarea name="summary" rows="3" required>${esc(v['summary'] ?? m.summaries[0]?.text ?? '')}</textarea></label>
      <h3 class="wiz-h">Jobs to look for</h3>
      <div class="form-grid">
        ${field('titles', 'Job titles, comma separated', v['titles'] ?? d.suggest.titles.join(', '), 'required')}
        ${field('nearby', 'Nearby cities that also count, comma separated', v['nearby'] ?? '')}
        ${field('industries', 'Industries that are a plus, comma separated', v['industries'] ?? '')}
        <label class="check"><input type="checkbox" name="remote"${v['remote'] === false ? '' : ' checked'}> Include remote (US) jobs</label>
        <label class="check"><input type="checkbox" name="qa"${v['qa'] ? ' checked' : ''}> Use the built-in software-testing (QA) title rules <span class="subtle">· only for QA jobs</span></label>
      </div>
      <h3 class="wiz-h">From your resume <span class="subtle">· used word for word, never changed or added to</span></h3>
      <div class="resume-preview">
        <div><b>Skills</b> ${m.skills.map((s) => `<div class="subtle">${esc(s.category)}: ${esc(s.items.join(', '))}</div>`).join('') || '<div class="subtle">none found</div>'}</div>
        ${m.experience
          .map(
            (e, i) => `<div><b>${esc(e.title)}</b> · ${esc(e.company)}${e.location ? ` <span class="subtle">· ${esc(e.location)}</span>` : ''}
              <div class="role-dates">
                <label class="field"><span>Start (YYYY-MM)</span><input name="start-${i}" value="${esc(v['dates']?.[i]?.start ?? e.start)}" required pattern="\\d{4}-(0[1-9]|1[0-2])"></label>
                <label class="field"><span>End (YYYY-MM or present)</span><input name="end-${i}" value="${esc(v['dates']?.[i]?.end ?? e.end)}" required pattern="\\d{4}-(0[1-9]|1[0-2])|[Pp]resent"></label>
              </div><ul>${e.bullets.map((b) => `<li>${esc(b.text)}</li>`).join('')}</ul></div>`,
          )
          .join('')}
        ${m.education.length ? `<div><b>Education</b>${m.education.map((x) => `<div class="subtle">${esc(x.line)}</div>`).join('')}</div>` : ''}
      </div>
      <div class="wiz-actions"><button class="btn btn-ghost" type="button" data-wiz-back>Back</button><button class="btn btn-primary" type="submit">Next</button></div>
    </form>`;
  } else if (wiz.step === 3) {
    const arr: string[] = v['arrangements'] ?? [];
    body = `<form class="card card-pad wiz" data-wiz="3">
      <h2>Your answers</h2>
      <p class="subtle">These go on applications in your name. A question not covered here is never guessed: ApplyPilot leaves it for you.</p>
      <div class="form-grid">
        ${yesNo('authorized', 'Legally authorized to work in the US?', v['authorized'])}
        ${yesNo('sponsorship', 'Will need visa sponsorship now or later?', v['sponsorship'])}
        ${yesNo('over18', 'At least 18 years old?', v['over18'])}
        ${yesNo('background', 'OK with a background check?', v['background'])}
        ${yesNo('relocate', 'Willing to relocate?', v['relocate'])}
        <fieldset class="field yn"><legend>Work arrangements you accept</legend>
          ${['remote', 'hybrid', 'onsite'].map((a) => `<label><input type="checkbox" name="arr" value="${a}"${arr.includes(a) ? ' checked' : ''}> ${a[0]!.toUpperCase() + a.slice(1)}</label>`).join('')}
        </fieldset>
        ${field('notice', 'Notice period (weeks)', v['notice'] ?? 2, 'type="number" min="0" max="26" required')}
        ${field('salary', 'Expected salary (USD, optional; only used when a form requires it)', v['salary'] ?? '', 'type="number" min="0" step="1000"')}
      </div>
      <label class="check"><input type="checkbox" name="consent"${v['consent'] ? ' checked' : ''}> ApplyPilot may tick required "I agree to the privacy policy" boxes on application forms</label>
      <p class="subtle">Demographic questions (gender, race, veteran, disability) are always answered "decline to self-identify".</p>
      <div class="wiz-actions"><button class="btn btn-ghost" type="button" data-wiz-back>Back</button><button class="btn btn-primary" type="submit">Next</button></div>
    </form>`;
  } else {
    const picks = catalogFor([...pick.industries]);
    body = `<form class="card card-pad wiz" data-wiz="4">
      <h2>Where should ApplyPilot look?</h2>
      <p class="subtle">ApplyPilot already searches every company on the ApplyPilot jobs site for your titles. Companies you pick here are also read straight from their own job boards.</p>
      <h3 class="wiz-h">Pick your fields</h3>
      <div class="chips-row">${INDUSTRIES.map((i) => `<label class="pill"><input type="checkbox" data-industry="${esc(i)}"${pick.industries.has(i) ? ' checked' : ''}> ${esc(i)}</label>`).join('')}</div>
      ${
        picks.length
          ? `<ul class="lookups catalog">${picks.map((c) => `<li><label class="check"><input type="checkbox" data-catalog="${esc(c.board)}"${pick.off.has(c.board) ? '' : ' checked'}> <b>${esc(c.name)}</b> <span class="subtle">${esc(c.industries.join(' · '))}</span></label></li>`).join('')}</ul>`
          : pick.industries.size
            ? '<p class="subtle">No companies in the built-in list for that field yet. Add your own below.</p>'
            : ''
      }
      <p class="subtle">The built-in list covers companies with open job boards (checked ${esc(CATALOG_CHECKED)}); it's strongest for tech and startups. Hospitals, schools and big retailers often use systems ApplyPilot can't read, so add any company you want below.</p>
      <h3 class="wiz-h">Any other companies</h3>
      <p class="subtle">One per line. ApplyPilot finds their public Greenhouse, Lever or Ashby job boards.</p>
      <label class="field"><span>Companies</span><textarea name="companies" rows="4" placeholder="Denver Health&#10;UCHealth">${esc(v['companies'] ?? '')}</textarea></label>
      <div class="wiz-actions" style="justify-content:flex-start"><button class="btn" type="button" data-lookup>Find their job boards</button></div>
      ${lookupList()}
      <div class="wiz-actions"><button class="btn btn-ghost" type="button" data-wiz-back>Back</button><button class="btn btn-primary" type="submit">Finish setup</button></div>
    </form>`;
  }
  return `<div class="wiz-wrap">${stepper}${body}</div>`;
}

async function readResume(form: HTMLFormElement) {
  const file = $<HTMLInputElement>('input[type=file]', form)!.files?.[0];
  const text = String(new FormData(form).get('text') ?? '');
  if (!file && !text.trim()) throw new Error('Choose your resume PDF, or paste the text');
  let draft: ResumeDraft;
  if (file) {
    if (file.size > 5_000_000) throw new Error('That file is over 5 MB');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new Error('That file is not a PDF');
    draft = parseResume(await pdfLines(bytes));
  } else draft = parseResume(textLines(text));
  const [firstName = '', ...rest] = draft.name.split(/\s+/);
  const [city = '', state = ''] = draft.location.split(/,\s*/);
  const titles = [...new Set(draft.master.experience.map((e) => e.title).filter(Boolean))].slice(0, 3);
  wiz.draft = { ...draft, suggest: { firstName, lastName: rest.join(' '), city, state, titles } };
  wiz.v = { companies: wiz.v['companies'] }; // a new resume keeps the companies already chosen
}

async function lookup(text: string) {
  const names = [...new Set(text.split(/\n|,/).map((x) => x.trim()).filter(Boolean))].slice(0, 20);
  if (!names.length) throw new Error('Type at least one company name');
  const known = new Set(wiz.lookups.map((l) => l.name.toLowerCase()));
  const h = http();
  for (const n of names.filter((x) => !known.has(x.toLowerCase()))) wiz.lookups.push(await findEmployerBoard(n, h));
}

async function finishSetup() {
  const v = wiz.v;
  const d = wiz.draft!;
  // Names typed after the last "Find their job boards" are looked up too (known ones are skipped).
  if (String(v['companies'] ?? '').trim()) await lookup(String(v['companies']));
  const employers = wiz.lookups.filter((l) => l.employer && l.picked !== false).map((l) => l.employer!);
  // Built-in companies are re-checked live before they're used; a board that moved is skipped.
  const h = http();
  const skipped: string[] = [];
  for (const c of catalogFor([...pick.industries]).filter((c) => !pick.off.has(c.board))) {
    if (employers.some((e) => e.ats === c.ats && e.board === c.board)) continue;
    if (await verifyCatalogEntry(c, h)) employers.push(asEmployer(c));
    else skipped.push(c.name);
  }
  if (skipped.length) toast(`Skipped ${skipped.join(', ')}: their job board couldn't be checked right now`, true);
  const name = `${v['firstName']} ${v['lastName']}`;
  const master = structuredClone(d.master);
  master.contact = { ...master.contact, name, email: v['email'], phone: v['phone'], location: `${v['city']}, ${v['state']}`, ...(v['linkedin'] ? { linkedin: v['linkedin'] } : {}) };
  master.summaries = [{ id: 'sum-resume', approved: true, text: String(v['summary']).trim() }];
  master.experience = master.experience.map((e, i) => ({ ...e, ...(v['dates']?.[i] ?? {}) }));
  await saveSetup(kv, {
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    contact: { firstName: v['firstName'], lastName: v['lastName'], email: v['email'], phone: v['phone'], ...(v['linkedin'] ? { linkedin: v['linkedin'] } : {}) },
    location: { city: v['city'], state: v['state'] },
    experienceYears: Number(v['years']),
    master,
    targets: { titles: list(v['titles']), nearbyCities: list(v['nearby']), remoteUs: v['remote'], industries: list(v['industries']).map((x) => x.toLowerCase()), qaPreset: Boolean(v['qa']), employers },
    answers: {
      authorizedToWorkInUs: v['authorized'], requiresSponsorship: v['sponsorship'], salaryUsd: v['salary'] ? Number(v['salary']) : null,
      noticeWeeks: Number(v['notice']), willingToRelocate: v['relocate'], arrangements: v['arrangements'], over18: v['over18'],
      backgroundCheckOk: v['background'], consentDataProcessing: v['consent'],
    },
  });
  await setPrefs(kv, { industries: [...pick.industries] });
  Object.assign(wiz, { step: 1, draft: null, v: {}, lookups: [] });
  toast(`You're set up, ${v['firstName']}. Finding jobs now…`);
  location.hash = '#/jobs';
  await runFeed();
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
      summary: f.get('summary'), titles: f.get('titles'), nearby: f.get('nearby'), industries: f.get('industries'), remote: f.get('remote') === 'on', qa: f.get('qa') === 'on',
      dates: wiz.draft!.master.experience.map((_, i) => ({ start: String(f.get(`start-${i}`)).trim(), end: String(f.get(`end-${i}`)).trim().toLowerCase() })),
    });
  } else if (step === 3) {
    const yn = (k: string) => f.get(k) === 'yes';
    Object.assign(wiz.v, {
      authorized: yn('authorized'), sponsorship: yn('sponsorship'), over18: yn('over18'), background: yn('background'), relocate: yn('relocate'),
      arrangements: f.getAll('arr'), notice: f.get('notice'), salary: f.get('salary'), consent: f.get('consent') === 'on',
    });
  } else {
    wiz.v['companies'] = f.get('companies');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      return await finishSetup();
    } finally {
      btn.disabled = false;
      btn.textContent = 'Finish setup';
    }
  }
  wiz.step = step + 1;
  await render();
}

// ---------------------------------------------------------------- job feed
let feedBusy = false;
let progress = '';
async function runFeed() {
  const config = await getConfig(kv);
  if (!config) return;
  if (feedBusy) return toast('Already looking. Give it a moment.');
  feedBusy = true;
  progress = 'Starting…';
  await render();
  try {
    const r = await refreshFeed(kv, config, http(), new Date(), (company, i, n) => {
      progress = `Reading ${company} (${i} of ${n})…`;
      const sub = $('#page-sub');
      if (sub && location.hash.startsWith('#/jobs')) sub.textContent = progress;
    });
    toast(`${r.newJobs} new job${r.newJobs === 1 ? '' : 's'} from ${r.stats.companies} compan${r.stats.companies === 1 ? 'y' : 'ies'}`, r.errors.length > 0);
  } catch (err) {
    toast(`Couldn't finish the search: ${(err as Error).message}`, true);
  } finally {
    feedBusy = false;
    progress = '';
    await render();
  }
}

/** Why a search found what it found, in words, with the fix one click away. */
function searchSummary(r: FeedResult | undefined, open: number, titles: string[], where: string): string {
  if (!r?.stats) return '';
  const { companies, postings, otherTitles, otherPlaces } = r.stats;
  const errs = r.errors.length
    ? `<div class="callout callout-bad" style="margin-top:8px">Couldn't read ${r.errors.map((e) => `<b>${esc(e.company)}</b> <span class="subtle">(${esc(e.error.slice(0, 80))})</span>`).join(', ')}. ${companies === 0 ? 'Check your internet connection and try again.' : 'The others were read fine.'}</div>`
    : '';
  if (open > 0 && !r.errors.length) return '';
  return `<div class="card card-pad search-summary">
    <b>Last search:</b> ${companies} compan${companies === 1 ? 'y' : 'ies'} read · ${postings.toLocaleString()} open jobs.
    ${postings ? `${otherTitles.toLocaleString()} weren't for your titles (${esc(titles.join(', '))})${otherPlaces ? ` and ${otherPlaces.toLocaleString()} were outside ${esc(where)}` : ''}.` : ''}
    ${open === 0 && postings > 0 ? `<div class="subtle" style="margin-top:6px">To see more: add more job titles or turn on remote jobs, or add companies that hire for your role.</div><div class="detail-actions"><a class="btn btn-sm" href="#/settings">Change titles or area</a></div>` : ''}
    ${errs}
  </div>`;
}

function jobRow(j: StoredJob) {
  const where = j.workplace === 'onsite' ? j.locations.join('; ') || 'Onsite' : `${j.workplace[0]!.toUpperCase()}${j.workplace.slice(1)}${j.locations.length && j.workplace !== 'remote' ? ` · ${j.locations[0]}` : ''}`;
  return `<div class="feed-row${j.status === 'new' ? '' : ' dim'}" data-job="${esc(j.id)}" role="button" tabindex="0">
    <span class="score ${band(j.ranking.score)}">${j.ranking.score}</span>
    <span><span class="row-title">${esc(j.title)}</span>${isFresh(j) && j.status === 'new' ? ' <span class="chip chip-accent">New</span>' : ''}<br>
      <span class="row-meta">${esc(j.company)} · ${esc(where)} · ${esc(ago(postedOf(j)))}${j.pay ? ` · <b class="pay">${esc(formatPay(j.pay))}</b>` : ''}</span></span>
    <span>${j.status === 'applied' ? chip(['chip-accent', 'Applied']) : j.status === 'dismissed' ? chip(['chip-neutral', 'Not interested']) : j.status === 'closed' ? chip(['chip-neutral', 'Closed']) : chip(DECISION[j.ranking.decision]!)}${j.ranking.blockers.length ? ` <span class="chip chip-warn">Needs a look</span>` : ''}</span>
  </div>`;
}

let filters: JobFilters = { ...DEFAULT_FILTERS };
const select = (name: keyof JobFilters, label: string, opts: Array<[string, string]>) =>
  `<label class="filter"><span>${esc(label)}</span><select data-filter="${name}">${opts.map(([v, l]) => `<option value="${v}"${String(filters[name]) === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;

async function viewJobs(): Promise<string> {
  if (/[?&]fresh=1/.test(location.hash)) {
    filters = { ...filters, postedWithinDays: 1 };
    history.replaceState(null, '', '#/jobs');
  }
  const all = await getJobs(kv);
  const jobs = browseJobs(all, filters);
  const meta = await kv.get<FeedResult>(KEYS.feed);
  const setup = (await getSetup(kv))!;
  const where = `${setup.location.city}${setup.targets.nearbyCities.length ? ` (or ${setup.targets.nearbyCities.join(', ')})` : ''}${setup.targets.remoteUs ? ' or remote' : ''}`;
  const open = Object.values(all).filter((j) => j.status === 'new').length;
  const summary = feedBusy ? '' : searchSummary(meta, open, setup.targets.titles, where);
  const fresh = Object.values(all).filter((j) => j.status === 'new' && isFresh(j)).length;
  title(
    'Jobs',
    feedBusy ? progress : meta ? `Updated ${ago(meta.at)} · ${fresh} new in the last 24 hours · scored 0-100 against your resume` : 'Scored 0-100 against your resume',
    `<button class="btn btn-primary" type="button" data-refresh${feedBusy ? ' disabled' : ''}>${feedBusy ? '<span class="spinner" aria-hidden="true"></span> Looking…' : 'Find new jobs'}</button>`,
  );
  const bar = `<div class="filters card">
    ${select('postedWithinDays', 'Posted', [['0', 'Any time'], ['1', 'Last 24 hours'], ['7', 'Past week'], ['30', 'Past month']])}
    ${select('workplace', 'Where', [['any', 'Anywhere'], ['remote', 'Remote'], ['hybrid', 'Hybrid'], ['onsite', 'Onsite']])}
    ${select('minScore', 'Match', [['0', 'All matches'], ['60', '60+'], ['80', 'Strong (80+)']])}
    ${select('sort', 'Sort', [['match', 'Best match'], ['newest', 'Newest'], ['pay', 'Highest pay']])}
  </div>`;
  if (!Object.keys(all).length) {
    return `${summary}<div class="card empty"><strong>${feedBusy ? 'Looking for jobs…' : 'No matching jobs yet'}</strong>${feedBusy ? esc(progress) : 'Press Find new jobs, or add companies in Settings.'}</div>`;
  }
  return `${summary}${bar}${
    jobs.length
      ? `<div class="card">${jobs.map(jobRow).join('')}</div>${filters.sort === 'pay' ? '<p class="subtle">Jobs whose posting states no pay are listed after those that do.</p>' : ''}`
      : '<div class="card empty"><strong>Nothing matches these filters</strong>Try "Any time" or "Anywhere".</div>'
  }`;
}

async function viewJob(id: string): Promise<string> {
  const j = (await getJobs(kv))[id];
  if (!j) return '<div class="card empty"><strong>That job is no longer in your list</strong></div>';
  const r = j.ranking;
  const resume = (await getResumes(kv))[id];
  const setup = await getSetup(kv);
  const max = { skills: 40, seniority: 20, domain: 15, location: 15, title: 10 } as Record<string, number>;
  const link = safeUrl(j.applyUrl) ?? safeUrl(j.listingUrl);
  const apply = link ? formUrl(link) : link;
  title(j.title, [j.company, j.locations.join('; '), j.workplace[0]!.toUpperCase() + j.workplace.slice(1), j.pay ? formatPay(j.pay) : null, `posted ${ago(postedOf(j))}`].filter(Boolean).join(' · '));
  const bd = (['skills', 'seniority', 'domain', 'location', 'title'] as const)
    .map((k) => [k, r.breakdown[k]] as const)
    .map(([k, v]) => `<div class="bd"><span>${esc(k[0]!.toUpperCase() + k.slice(1))}</span><span class="bd-track"><span class="bd-fill" style="width:${max[k] ? (v / max[k]!) * 100 : 0}%"></span></span><span><b>${v}</b> / ${max[k]}</span></div>`)
    .join('');
  return `<div class="grid two-col">
    <div class="card card-pad">
      <div class="card-head"><h2><span class="score ${band(r.score)}" style="display:inline-grid;margin-right:10px">${r.score}</span>${chip(DECISION[r.decision]!)}</h2><a href="#/jobs">All jobs</a></div>
      <div class="detail-actions">
        <button class="btn btn-primary" type="button" data-resume="${esc(id)}">Download my resume for this job</button>
        ${apply ? `<a class="btn" href="${esc(apply)}" target="_blank" rel="noopener noreferrer">Open the application</a>` : ''}
        ${j.status === 'applied' ? '' : `<button class="btn btn-good" type="button" data-applied="${esc(id)}">I applied</button>`}
        ${j.status === 'new' ? `<button class="btn btn-ghost" type="button" data-dismiss="${esc(id)}">Not interested</button>` : j.status === 'dismissed' ? `<button class="btn btn-ghost" type="button" data-undismiss="${esc(id)}">Show again</button>` : ''}
      </div>
      <p class="subtle">Open the application, use ApplyPilot's fill button on the company's form, check every answer, and press the site's Submit yourself. Then come back and press I applied.</p>
      ${r.blockers.length ? `<div class="section"><h3>Needs a look</h3>${r.blockers.map((b) => `<div class="callout${b.kind === 'suspicious' ? ' callout-bad' : ''}" style="margin-bottom:6px"><b>${esc(BLOCKER[b.kind] ?? b.kind)}</b><br><q>${esc(b.evidence)}</q></div>`).join('')}</div>` : ''}
      <div class="section"><h3>Score breakdown</h3>${bd}</div>
      <div class="section"><h3>Why it fits</h3><ul class="plain pros">${r.reasons.map((x) => `<li>${esc(x)}</li>`).join('') || '<li class="subtle">–</li>'}</ul></div>
      <div class="section"><h3>Gaps</h3><ul class="plain cons">${r.gaps.map((x) => `<li>${esc(x)}</li>`).join('') || '<li class="subtle">None found</li>'}</ul></div>
      <div class="section"><h3>Resume</h3>${
        resume
          ? resume.ok
            ? `<p style="margin:0">One-page resume built ${fmtDate(resume.builtAt)} for ${esc(setup?.contact.firstName ?? 'you')}. Every line comes from your own resume.</p>`
            : `<div class="callout callout-bad">Couldn't build a resume that follows the rules: ${esc(resume.violations.map((v) => v.detail).join('; '))}</div>`
          : '<p class="subtle" style="margin:0">Built when you download it.</p>'
      }</div>
    </div>
    <div class="card card-pad"><div class="card-head"><h2>The posting</h2>${safeUrl(j.listingUrl) ? `<a href="${esc(safeUrl(j.listingUrl))}" target="_blank" rel="noopener noreferrer">On ${esc(j.company)}'s site</a>` : ''}</div>
      <div class="desc">${esc(j.descriptionText.slice(0, 8000))}</div></div>
  </div>`;
}

async function downloadResume(id: string) {
  const config = await getConfig(kv);
  if (!config) throw new Error('Set up your profile first');
  const r = await tailorJob(kv, config, id);
  if (!r.ok || !r.pdf) throw new Error(`Couldn't build a one-page resume: ${r.violations.map((v) => v.detail).join('; ')}`);
  const url = URL.createObjectURL(new Blob([r.pdf as BlobPart], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = resumeFileName(config.profile.display_name);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---------------------------------------------------------------- applications
async function viewApplications(): Promise<string> {
  const apps = await listApplications(kv);
  title('Applications', 'Every job you told ApplyPilot you applied to. Update the status as you hear back.');
  if (!apps.length) return '<div class="card empty"><strong>No applications yet</strong>When you submit one, press I applied on the job.</div>';
  return `<div class="card"><table class="data-table"><thead><tr><th>Job</th><th>Applied</th><th>Status</th></tr></thead><tbody>${apps
    .map(
      (a) => `<tr><td><a href="#/job/${encodeURIComponent(a.jobId)}"><b>${esc(a.title)}</b></a><br><span class="subtle">${esc(a.company)}</span></td><td>${esc(fmtDate(a.appliedAt))}</td>
        <td><select data-status-for="${esc(a.jobId)}" aria-label="Status for ${esc(a.title)}">${APPLICATION_STATUSES.map((s) => `<option value="${s}"${s === a.status ? ' selected' : ''}>${APP_STATUS[s]}</option>`).join('')}</select></td></tr>`,
    )
    .join('')}</tbody></table></div>`;
}

// ---------------------------------------------------------------- settings
async function viewSettings(): Promise<string> {
  const s = (await getSetup(kv))!;
  const prefs = await getPrefs(kv);
  title('Settings', 'Where ApplyPilot looks for jobs, alerts, and your data.');
  return `<div class="grid two-col">
    <div class="card card-pad">
      <div class="card-head"><h2>Companies</h2><span class="subtle">${s.targets.employers.length}</span></div>
      ${s.targets.employers.length ? `<ul class="lookups">${s.targets.employers.map((e, i) => `<li><b>${esc(e.name)}</b> <span class="chip chip-good">${esc(e.ats)}</span> <button class="btn btn-sm btn-ghost" type="button" data-remove-employer="${i}">Remove</button></li>`).join('')}</ul>` : '<div class="empty-sm">No companies yet.</div>'}
      <label class="field"><span>Add companies, one per line</span><textarea id="add-companies" rows="3"></textarea></label>
      <button class="btn" type="button" data-add-companies>Find and add</button>
      <div id="add-result"></div>
      <details class="table-toggle" id="workday-box"><summary>Add a Workday career site</summary>
        <p class="subtle">Hospitals, schools and big employers often list jobs on Workday. Paste a link to the company's Workday jobs page (it looks like https://company.wd5.myworkdayjobs.com/Careers). ApplyPilot reads its public job list from this browser, slowly, and follows its robots.txt. Chrome asks you once to let it read that site. Applying there still needs your own Workday account; ApplyPilot never signs in for you.</p>
        <label class="field"><span>Company name</span><input id="workday-name" maxlength="120" autocomplete="off"></label>
        <label class="field"><span>Workday jobs link</span><input id="workday-link" type="url" placeholder="https://company.wd5.myworkdayjobs.com/Careers" autocomplete="off"></label>
        <button class="btn" type="button" data-add-workday>Add Workday site</button>
      </details>
    </div>
    <form class="card card-pad" data-search-form>
      <div class="card-head"><h2>What you're looking for</h2></div>
      ${field('titles', 'Job titles, comma separated', s.targets.titles.join(', '), 'required')}
      ${field('nearby', 'Nearby cities that also count, comma separated', s.targets.nearbyCities.join(', '))}
      <label class="check"><input type="checkbox" name="remote"${s.targets.remoteUs ? ' checked' : ''}> Include remote (US) jobs</label>
      <p class="subtle">Your city: ${esc(s.location.city)}, ${esc(s.location.state)}. Changes apply to the next search.</p>
      <button class="btn btn-primary" type="submit">Save and search again</button>
    </form>
    <div class="card card-pad">
      <div class="card-head"><h2>Daily alert</h2></div>
      <label class="check"><input type="checkbox" data-alert${prefs.dailyAlert ? ' checked' : ''}> Each morning, check for new jobs and tell me about new strong matches</label>
      <p class="subtle">Applying in the first days after a job is posted gives you the best chance of an interview.</p>
    </div>
    <div class="card card-pad">
      <div class="card-head"><h2>Companies by field</h2><span class="subtle">checked ${esc(CATALOG_CHECKED)}</span></div>
      ${INDUSTRIES.map((i) => {
        const cs = catalogFor([i]);
        return `<details class="table-toggle"${prefs.industries.includes(i) ? ' open' : ''}><summary>${esc(i)} <span class="subtle">${cs.length}</span></summary>
          <ul class="lookups">${cs.map((c) => `<li><b>${esc(c.name)}</b> ${s.targets.employers.some((e) => e.ats === c.ats && e.board === c.board) ? '<span class="chip chip-good">Added</span>' : `<button class="btn btn-sm" type="button" data-add-catalog="${esc(c.board)}">Add</button>`}</li>`).join('')}</ul></details>`;
      }).join('')}
    </div>
    <div class="card card-pad">
      <div class="card-head"><h2>Your data</h2></div>
      <p class="subtle">Your resume, answers, jobs and applications are kept only in this browser's storage on this computer. ApplyPilot reads public job boards and the ApplyPilot jobs site's job list, and sends nothing about you anywhere (the site's host sees which job files were downloaded, never your resume or answers). Your details reach an employer only when you submit their form yourself.</p>
      <p class="subtle">Looking for: ${esc(s.targets.titles.join(', '))} · ${esc(s.location.city)}, ${esc(s.location.state)}${s.targets.remoteUs ? ' or remote' : ''}</p>
      <button class="btn btn-ghost" type="button" data-redo-setup>Redo setup</button>
      <button class="btn btn-ghost" type="button" data-delete-all>Delete all my data</button>
    </div>
  </div>`;
}

// ---------------------------------------------------------------- router
let token = 0;
async function render() {
  const t = ++token;
  const setup = await getSetup(kv);
  const route = (location.hash.replace('#/', '') || 'jobs').split('?')[0]!;
  const needsSetup = !setup || route === 'setup';
  document.body.classList.toggle('setup-mode', needsSetup);
  let html: string;
  try {
    if (needsSetup) html = viewSetup();
    else if (route.startsWith('job/')) html = await viewJob(decodeURIComponent(route.slice(4)));
    else if (route === 'applications') html = await viewApplications();
    else if (route === 'settings') html = await viewSettings();
    else html = await viewJobs();
  } catch (err) {
    html = `<div class="card empty"><strong>Couldn't load this page</strong>${esc((err as Error).message)}</div>`;
  }
  if (t !== token) return;
  $('#view')!.innerHTML = html;
  document.querySelectorAll<HTMLAnchorElement>('nav a').forEach((a) => a.classList.toggle('active', route.startsWith(a.dataset['route']!)));
  if (setup) {
    const jobs = Object.values(await getJobs(kv));
    $('#nav-jobs')!.textContent = String(jobs.filter((j) => j.status === 'new').length || '');
    $('#nav-apps')!.textContent = String((await listApplications(kv)).length || '');
    $('#brand-sub')!.textContent = `${setup.contact.firstName} ${setup.contact.lastName}`;
  }
}

document.addEventListener('click', async (e) => {
  const t = (e.target as Element).closest<HTMLElement>(
    '[data-job],[data-refresh],[data-resume],[data-industry],[data-catalog],[data-add-catalog],[data-alert],[data-applied],[data-dismiss],[data-undismiss],[data-wiz-back],[data-lookup],[data-pick],[data-add-companies],[data-add-workday],[data-remove-employer],[data-redo-setup],[data-delete-all]',
  );
  if (!t) return;
  const d = t.dataset;
  try {
    if (d['job']) location.hash = `#/job/${encodeURIComponent(d['job'])}`;
    else if (d['industry']) {
      const on = (t as HTMLInputElement).checked;
      if (on) pick.industries.add(d['industry']);
      else pick.industries.delete(d['industry']);
      wiz.v['companies'] = $<HTMLTextAreaElement>('[name=companies]')?.value ?? wiz.v['companies'];
      await render();
    } else if (d['catalog']) {
      if ((t as HTMLInputElement).checked) pick.off.delete(d['catalog']);
      else pick.off.add(d['catalog']);
    } else if (d['addCatalog']) {
      const c = CATALOG.find((x) => x.board === d['addCatalog'])!;
      t.setAttribute('disabled', '');
      t.textContent = 'Checking…';
      const r = await addCatalogCompanies(kv, [c], http());
      toast(r.added.length ? `Added ${c.name}` : `Couldn't confirm ${c.name}'s job board right now`, !r.added.length);
      await render();
    } else if (d['alert'] !== undefined) {
      await setPrefs(kv, { dailyAlert: (t as HTMLInputElement).checked });
      toast((t as HTMLInputElement).checked ? 'Daily alert on' : 'Daily alert off');
    }
    else if (d['refresh'] !== undefined) await runFeed();
    else if (d['resume']) {
      t.setAttribute('disabled', '');
      t.textContent = 'Building…';
      try {
        await downloadResume(d['resume']);
        toast('Resume downloaded. Attach it to the application.');
      } finally {
        await render();
      }
    } else if (d['applied']) {
      await markApplied(kv, d['applied']);
      toast('Recorded. Good luck!');
      await render();
    } else if (d['dismiss'] || d['undismiss']) {
      await setJobStatus(kv, (d['dismiss'] ?? d['undismiss'])!, d['dismiss'] ? 'dismissed' : 'new');
      await render();
    } else if (d['wizBack'] !== undefined) {
      wiz.step = Math.max(1, wiz.step - 1);
      await render();
    } else if (d['lookup'] !== undefined) {
      wiz.v['companies'] = $<HTMLTextAreaElement>('[name=companies]')!.value;
      t.setAttribute('disabled', '');
      t.textContent = 'Looking…';
      try {
        await lookup(String(wiz.v['companies']));
      } finally {
        await render();
      }
    } else if (d['pick'] !== undefined) {
      wiz.lookups[Number(d['pick'])]!.picked = (t as HTMLInputElement).checked;
    } else if (d['addCompanies'] !== undefined) {
      const names = $<HTMLTextAreaElement>('#add-companies')!.value.split(/\n|,/).map((x) => x.trim()).filter(Boolean).slice(0, 20);
      if (!names.length) throw new Error('Type at least one company name');
      t.setAttribute('disabled', '');
      t.textContent = 'Looking…';
      const h = http();
      const found: EmployerLookup[] = [];
      for (const n of names) found.push(await findEmployerBoard(n, h));
      const s = (await getSetup(kv))!;
      const have = s.targets.employers;
      const add = found.flatMap((f) => (f.employer && !have.some((x) => x.ats === f.employer!.ats && x.board === f.employer!.board) ? [f.employer] : []));
      if (add.length) await setEmployers(kv, [...have, ...add]);
      await render();
      $('#add-result')!.innerHTML = `<ul class="lookups">${found.map((f) => `<li><b>${esc(f.name)}</b> <span class="subtle">${esc(f.note)}</span></li>`).join('')}</ul>`;
    } else if (d['addWorkday'] !== undefined) {
      const name = $<HTMLInputElement>('#workday-name')!.value;
      const site = parseWorkdayUrl($<HTMLInputElement>('#workday-link')!.value);
      if (!site) throw new Error('That link isn’t a Workday career site (it looks like https://company.wd5.myworkdayjobs.com/Careers)');
      if (!name.trim()) throw new Error('Type the company name');
      // Asked first, while the click still counts as the person's: Chrome allows the request only then.
      // Only this one company's site, never every Workday site.
      const granted = await chrome.permissions.request({ origins: [`https://${site.host}/*`] });
      if (!granted) throw new Error('ApplyPilot can’t read that site without your permission');
      await addWorkdaySite(kv, name, $<HTMLInputElement>('#workday-link')!.value);
      toast(`Added ${name.trim()}. Press Find new jobs to read it.`);
      await render();
    } else if (d['removeEmployer'] !== undefined) {
      const s = (await getSetup(kv))!;
      const gone = s.targets.employers[Number(d['removeEmployer'])];
      const rest = s.targets.employers.filter((_, i) => i !== Number(d['removeEmployer']));
      await setEmployers(kv, rest);
      // A Workday site's read permission goes with it, unless another company in the list uses the same site.
      const host = gone?.ats === 'workday' ? gone.workday?.host : undefined;
      if (host && !rest.some((e) => e.workday?.host === host)) await chrome.permissions.remove({ origins: [`https://${host}/*`] }).catch(() => false);
      await render();
    } else if (d['redoSetup'] !== undefined) {
      // Keep the companies they already have; the last step shows them ticked.
      const s = await getSetup(kv);
      wiz.lookups = (s?.targets.employers ?? []).map((e) => ({ name: e.name, employer: e, note: 'Already in your list' }));
      wiz.v = { companies: (s?.targets.employers ?? []).map((e) => e.name).join('\n') };
      location.hash = '#/setup';
    } else if (d['deleteAll'] !== undefined) {
      if (!confirm('Delete your resume, answers, jobs and applications from this browser? This cannot be undone.')) return;
      await deleteAllData(kv);
      const origins = (await chrome.permissions.getAll()).origins?.filter((o) => /myworkday(jobs|site)\.com\//.test(o)) ?? [];
      if (origins.length) await chrome.permissions.remove({ origins }).catch(() => false);
      Object.assign(wiz, { step: 1, draft: null, v: {}, lookups: [] });
      pick.industries.clear();
      pick.off.clear();
      location.hash = '#/setup';
      toast('Deleted');
    }
  } catch (err) {
    toast((err as Error).message, true);
  }
});

document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.key === 'Enter' && t.matches('[data-job]')) location.hash = `#/job/${encodeURIComponent(t.dataset['job']!)}`;
});

document.addEventListener('submit', async (e) => {
  const form = e.target as HTMLFormElement;
  if (form.matches('[data-search-form]')) {
    e.preventDefault();
    try {
      const f = new FormData(form);
      const s = (await getSetup(kv))!;
      const titles = list(f.get('titles'));
      if (!titles.length) throw new Error('Add at least one job title');
      await saveSetup(kv, { ...s, targets: { ...s.targets, titles, nearbyCities: list(f.get('nearby')), remoteUs: f.get('remote') === 'on' } });
      toast('Saved. Searching with your new titles…');
      location.hash = '#/jobs';
      await runFeed();
    } catch (err) {
      toast((err as Error).message, true);
    }
    return;
  }
  if (!form.matches('[data-wiz]')) return;
  e.preventDefault();
  try {
    await wizardSubmit(form);
  } catch (err) {
    toast((err as Error).message, true);
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target as HTMLElement;
  if (t.matches('#drop input[type=file]')) $('#drop-name')!.textContent = (t as HTMLInputElement).files?.[0]?.name ?? '';
  const f = t.closest<HTMLSelectElement>('[data-filter]');
  if (f) {
    const k = f.dataset['filter'] as keyof JobFilters;
    const v = f.value;
    filters = { ...filters, [k]: k === 'workplace' || k === 'sort' ? v : Number(v) } as JobFilters;
    return void render();
  }
  const sel = t.closest<HTMLSelectElement>('[data-status-for]');
  if (sel) {
    try {
      await setApplicationStatus(kv, sel.dataset['statusFor']!, sel.value as ApplicationStatus);
      toast(`Moved to ${APP_STATUS[sel.value as ApplicationStatus]}`);
    } catch (err) {
      toast((err as Error).message, true);
    }
  }
});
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
  const remember = () => void chrome.storage.local.set({ devReopen: location.hash || '#/jobs' }); // local: session storage is wiped by the reload
  remember();
  window.addEventListener('hashchange', remember);
}
