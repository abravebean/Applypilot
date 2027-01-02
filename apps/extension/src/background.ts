import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { readStories } from '@applypilot/core/tailoring/story.ts';
import { isPast, type Past } from '@applypilot/core/apply/past.ts';
import { forget, remember, type RememberedAnswers } from '@applypilot/core/apply/remembered.ts';
import { formUrl } from '@applypilot/core/apply/form-url.ts';
import { markApplied } from './applications.ts';
import { fillPayload, MADE_KEY, toBase64, type MadeResume, type PayloadFile } from './fill-context.ts';
import { saveOwnResume } from './own-resume.ts';
import { hidePrivate, saveSent, type SentPage } from './sent.ts';
import { resumeFileName, tailorPosting } from './tailor.ts';
import type { Posting } from './filler/posting.ts';
import { INDEX_KEY, SITE } from './index-feed.ts';
import { expectForm, forgetTab, formArrived, nextInQueue, queueLength, setQueue } from './queue.ts';
import { pickFromSite, SITE_FILL_MESSAGES } from './site-fill.ts';
import { checkSpelling } from './spell.ts';
import { dropPlace, placeFor, savePlace, tidyPlaces } from './places.ts';
import { getConfig, getSetup } from './profile.ts';
import { fillSite, syncJobSites } from './sites.ts';
import type { Opened } from './content/auto.ts';
import { follow, followed, stopFollowing } from './following.ts';
import type { FillNow } from './content/filler.ts';
import { chromeKV, getApplications, getPrefs, KEYS, sessionKV, setAutoFill } from './store.ts';
import { DEV, watchForNewBuild } from './dev-reload.ts';

/**
 * ApplyPilot's service worker: the toolbar button shows the resume-scan popup, and the form filler asks here for the
 * person's answers. It doesn't look for jobs (the website does). It keeps no data of its own; everything is in
 * chrome.storage.local.
 */
const APP = 'app.html';

// Chrome lets scripts on web pages read this storage unless told not to. Fill's own get what they need by message.
void chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => undefined);

async function openApp(hash = ''): Promise<void> {
  const url = chrome.runtime.getURL(APP);
  const [tab] = await chrome.tabs.query({ url: `${url}*` });
  if (tab?.id !== undefined) {
    await chrome.tabs.update(tab.id, { active: true, ...(hash ? { url: `${url}${hash}` } : {}) });
    if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: `${url}${hash}` });
  }
}

// The toolbar button opens the resume-scan popup (popup.html); the popup links to the website and to Fill setup.
chrome.runtime.onInstalled.addListener(async (d) => {
  void syncJobSites();
  // Earlier versions kept a daily job check; clear it.
  void chrome.alarms?.clearAll();
  // What an earlier version kept is held to today's rule on private answers.
  if (d.reason === 'update') void changeRemembered((saved) => remember(saved, [])).catch(() => undefined);
  void changeSent(() => hidePrivate(chromeKV)).catch(() => undefined);
  void changePlaces(() => tidyPlaces(chromeKV)).catch(() => undefined);
  // Development: after a self-reload, bring the app page back where it was.
  if (DEV && d.reason === 'update') {
    const { devReopen } = await chrome.storage.local.get('devReopen');
    if (typeof devReopen === 'string') void openApp(devReopen);
  }
});

// The Fill button shows by itself on job sites only while the person allows it.
chrome.runtime.onStartup.addListener(() => void syncJobSites());
chrome.permissions.onAdded.addListener(() => void syncJobSites());
chrome.permissions.onRemoved.addListener(() => void syncJobSites());

// Development: the worker sleeps when idle, so the open app page also watches (see app.ts).
if (DEV) watchForNewBuild();

/** One change at a time, so two answers given quickly don't overwrite each other. */
let lastChange: Promise<unknown> = Promise.resolve();
function changeRemembered(change: (saved: RememberedAnswers) => RememberedAnswers | Promise<RememberedAnswers>): Promise<void> {
  const run = async () => chromeKV.set(KEYS.remembered, await change((await chromeKV.get<RememberedAnswers>(KEYS.remembered)) ?? {}));
  const next = lastChange.then(run, run);
  lastChange = next;
  return next;
}

/** One change at a time, or two quick ones would each save without the other. */
let placing: Promise<void> = Promise.resolve();
const changePlaces = (change: () => Promise<void>): Promise<void> => (placing = placing.catch(() => undefined).then(change));

let sending: Promise<void> = Promise.resolve();
const changeSent = (change: () => Promise<void>): Promise<void> => (sending = sending.catch(() => undefined).then(change));

/** A one-page resume for the posting the filler read on the form's page, from the person's own lines. */
async function resumeForPosting(p: Partial<Posting> | undefined): Promise<PayloadFile | null> {
  const config = await getConfig(chromeKV);
  if (!config || typeof p?.title !== 'string' || typeof p.company !== 'string' || typeof p.text !== 'string') return null;
  const pdf = await tailorPosting(config, { title: p.title.slice(0, 300), company: p.company.slice(0, 200), text: p.text.slice(0, 60_000) });
  return pdf && { name: resumeFileName(config.profile.display_name), base64: toBase64(pdf) };
}

// The form filler on a company's page asks for the person's own data here; it never gets more than this.
chrome.runtime.onMessage.addListener((msg: { type?: string; url?: string; jobId?: string; id?: string; next?: unknown; answers?: unknown; stories?: unknown; texts?: unknown; label?: string; page?: string; attached?: boolean; on?: boolean; posting?: Partial<Posting>; file?: PayloadFile }, sender, reply) => {
  if (!sender.tab) return false; // only content scripts in a tab
  // "Fill with extension" on the website's job page: only from that page, and only a job id.
  if (msg.type === 'ap-site-stories') {
    // Read again here: only stories in the known shape are kept, and none is one the page could make Fill type by itself.
    if (sender.url?.startsWith(`${SITE}/job/`)) void chromeKV.set(KEYS.stories, readStories(msg.stories));
    return false;
  }
  if (msg.type === 'ap-site-fill') {
    if (!sender.url?.startsWith(`${SITE}/job/`) || typeof msg.id !== 'string') return false;
    const http = new PoliteHttp({ userAgent: 'ApplyPilot/0.1 (browser extension)', minIntervalMs: 500, retries: 1, timeoutMs: 15_000 });
    pickFromSite(chromeKV, http, msg.id)
      .then(async (r) => {
        // Going through saved jobs one by one: the ones after this. Any other job ends that list.
        if (r.ok) await setQueue(Array.isArray(msg.next) ? msg.next : []).catch(() => undefined);
        if (r.ok) await chrome.tabs.create({ url: formUrl(r.url), ...(sender.tab?.index !== undefined ? { index: sender.tab.index + 1 } : {}) });
        else if (r.reason === 'setup') await openApp('#/setup');
        // Allowed on job sites: the button is on the form itself there too.
        if (r.ok && r.from === 'popup' && (await chrome.permissions.contains({ origins: [`${new URL(r.url).origin}/*`] }))) return { ...r, from: 'page' as const };
        return r;
      })
      .then(reply, () => reply({ ok: false, reason: 'unavailable', message: SITE_FILL_MESSAGES.unavailable }));
    return true;
  }
  if (msg.type === 'ap-fill' && typeof msg.url === 'string') {
    const url = msg.url;
    chrome.storage.session
      .get(MADE_KEY)
      .then((s) => fillPayload(chromeKV, url, s[MADE_KEY] as MadeResume | undefined))
      .then(reply, () => reply({ ok: false, reason: 'setup' }));
    return true;
  }
  if (msg.type === 'ap-tailor') {
    resumeForPosting(msg.posting).then(reply, () => reply(null));
    return true;
  }
  if (msg.type === 'ap-own-resume' && typeof msg.file?.name === 'string' && typeof msg.file.base64 === 'string') {
    saveOwnResume(chromeKV, msg.file).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  // They pressed the form's own Next or Submit: their copy of what was on it.
  if (msg.type === 'ap-sent' && typeof msg.url === 'string' && Array.isArray(msg.answers)) {
    const page = msg as unknown as SentPage;
    changeSent(async () => {
      if ((await getPrefs(chromeKV)).saveSent) await saveSent(chromeKV, sessionKV, page);
    }).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  // Forms with several pages: which tab's application they pressed Fill on, so its next page is filled too.
  const from = sender.tab.id;
  if (msg.type === 'ap-follow' && typeof msg.url === 'string' && from !== undefined) {
    void follow(from, { url: msg.url, attached: msg.attached === true });
    return false;
  }
  if (msg.type === 'ap-unfollow' && from !== undefined) {
    void stopFollowing(from);
    return false;
  }
  if (msg.type === 'ap-following' && typeof msg.url === 'string' && from !== undefined) {
    followed(from, msg.url).then(reply, () => reply(null));
    return true;
  }
  // A form opened: is its site one to fill by itself, and did they start this one before?
  if (msg.type === 'ap-opened' && typeof msg.url === 'string') {
    const site = fillSite(sender.url ?? '');
    const tab = sender.tab.id;
    Promise.all([getSetup(chromeKV), getPrefs(chromeKV), placeFor(chromeKV, msg.url), queueLength().catch(() => 0), tab === undefined ? false : formArrived(tab, msg.url).catch(() => false)]).then(
      ([setup, prefs, place, next, arrived]) => reply({ site, auto: Boolean(setup && site && prefs.autoFillSites.includes(site)), place: place !== null, next, arrived: Boolean(setup) && arrived } satisfies Opened),
      () => reply(null),
    );
    return true;
  }
  if (msg.type === 'ap-auto') {
    const site = fillSite(sender.url ?? '');
    const on = msg.on === true;
    if (!site) return false;
    setAutoFill(chromeKV, site, on).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  if (msg.type === 'ap-place' && typeof msg.url === 'string' && msg.answers && typeof msg.answers === 'object') {
    const { url, answers } = msg;
    changePlaces(() => savePlace(chromeKV, url, answers as Record<string, unknown>)).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  }
  // "I submitted it, next job": the next saved job the extension can fill opens in this same tab.
  if (msg.type === 'ap-next' && from !== undefined) {
    openNext(from).then((ok) => reply({ ok }), () => reply({ ok: false }));
    return true;
  }
  if (msg.type === 'ap-applied' && typeof msg.jobId === 'string') {
    markApplied(chromeKV, msg.jobId).then(
      () => {
        tellSite(msg.jobId!);
        if (sender.url) void changePlaces(() => dropPlace(chromeKV, sender.url!)).catch(() => undefined);
        reply({ ok: true });
      },
      (e: Error) => reply({ ok: false, error: e.message }),
    );
    return true;
  }
  // What they answered on a form after Fill: only questions and answers as text; core decides which may be kept.
  if (msg.type === 'ap-remember' && Array.isArray(msg.answers)) {
    const answers = msg.answers.slice(0, 50).filter((a): a is { label: string; value: string; instead?: string; past?: Past } => typeof a?.label === 'string' && typeof a?.value === 'string' && ['string', 'undefined'].includes(typeof a?.instead) && (a.past === undefined || isPast(a.past)));
    changeRemembered(async (saved) => ((await getPrefs(chromeKV)).rememberAnswers ? remember(saved, answers) : saved)).then(
      () => reply({ ok: true }),
      (e: Error) => reply({ ok: false, error: e.message }),
    );
    return true;
  }
  if (msg.type === 'ap-spell' && Array.isArray(msg.texts)) {
    const texts = msg.texts.slice(0, 50).map((t) => (typeof t === 'string' ? t.slice(0, 10_000) : ''));
    getSetup(chromeKV)
      .then((setup) => checkSpelling(texts, JSON.stringify(setup?.master ?? '')))
      .then(reply, () => reply([]));
    return true;
  }
  if (msg.type === 'ap-forget' && typeof msg.label === 'string') {
    const label = msg.label;
    changeRemembered((saved) => forget(saved, label)).then(
      () => reply({ ok: true }),
      (e: Error) => reply({ ok: false, error: e.message }),
    );
    return true;
  }
  if (msg.type === 'ap-open-setup') void openApp(msg.page === 'answers' ? '#/settings' : '#/setup');
  return false;
});

/** Opens the form of the next job on the list that can be filled and wasn't applied to. False: the list is done. */
async function openNext(tab: number): Promise<boolean> {
  const http = new PoliteHttp({ userAgent: 'ApplyPilot/0.1 (browser extension)', minIntervalMs: 500, retries: 1, timeoutMs: 15_000 });
  for (let id = await nextInQueue(), tries = 0; id !== null && tries < 10; id = await nextInQueue(), tries++) {
    const r = await pickFromSite(chromeKV, http, id);
    if (!r.ok || (await getApplications(chromeKV))[r.jobId]) continue; // never a job twice
    const url = formUrl(r.url);
    await expectForm(tab, url);
    await chrome.tabs.update(tab, { url });
    return true;
  }
  return false;
}

/** The website's page of a job they recorded as submitted marks it applied on My jobs. It is told the job, nothing else. */
function tellSite(jobId: string): void {
  if (!jobId.startsWith(`${INDEX_KEY}:`)) return;
  const id = jobId.slice(INDEX_KEY.length + 1);
  void chrome.tabs
    .query({ url: `${SITE}/job/*` })
    .then((tabs) => {
      for (const t of tabs) if (t.id !== undefined) void chrome.tabs.sendMessage(t.id, { type: 'ap-site-applied', id }).catch(() => undefined);
    })
    .catch(() => undefined);
}

// A followed form whose next page is a new document, on a site reached from the toolbar popup: Chrome still lets the
// filler onto the same site in that tab. Anywhere else this is refused, and nothing happens.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status !== 'complete') return;
  void (async () => {
    if (!(await followed(tabId))) return;
    const target = { tabId };
    const [r] = await chrome.scripting.executeScript({ target, func: () => typeof (globalThis as typeof globalThis & { applypilotFill?: FillNow }).applypilotFill });
    if (r?.result === 'undefined') await chrome.scripting.executeScript({ target, files: ['content/filler.js'] });
  })().catch(() => undefined);
});
chrome.tabs.onRemoved.addListener((tabId) => {
  void stopFollowing(tabId);
  void forgetTab(tabId).catch(() => undefined);
});
