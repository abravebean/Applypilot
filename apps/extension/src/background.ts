import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { formUrl } from '@applypilot/core/apply/form-url.ts';
import { dailyCheck, nextMorning } from './alerts.ts';
import { markApplied } from './applications.ts';
import { fillPayload } from './fill-context.ts';
import { SITE } from './index-feed.ts';
import { pickFromSite, SITE_FILL_MESSAGES } from './site-fill.ts';
import { chromeKV } from './store.ts';
import { DEV, watchForNewBuild } from './dev-reload.ts';

/**
 * ApplyPilot's service worker: the toolbar button shows the resume-scan popup, the first install opens setup, and
 * once a day (8:00 local) it refreshes the job feed and notifies the person about new strong matches.
 * It keeps no data of its own; everything is in chrome.storage.local.
 */
const APP = 'app.html';
const ALARM = 'daily-feed';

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

async function schedule(): Promise<void> {
  if (!(await chrome.alarms.get(ALARM))) await chrome.alarms.create(ALARM, { when: nextMorning(), periodInMinutes: 24 * 60 });
}

// The toolbar button opens the resume-scan popup (popup.html); the popup links to the full app.
chrome.runtime.onInstalled.addListener(async (d) => {
  void schedule();
  if (d.reason === 'install') void openApp('#/setup');
  // Development: after a self-reload, bring the app page back where it was.
  if (DEV && d.reason === 'update') {
    const { devReopen } = await chrome.storage.local.get('devReopen');
    if (typeof devReopen === 'string') void openApp(devReopen);
  }
});

// Development: the worker sleeps when idle, so the open app page also watches (see app.ts).
if (DEV) watchForNewBuild();
chrome.runtime.onStartup.addListener(() => void schedule());

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== ALARM) return;
  try {
    const alert = await dailyCheck(chromeKV, new PoliteHttp({ userAgent: 'ApplyPilot/0.1 (browser extension)', minIntervalMs: 500 }));
    if (alert) {
      await chrome.notifications.create('new-matches', { type: 'basic', iconUrl: 'icons/128.png', title: alert.title, message: alert.message, priority: 1 });
    }
  } catch {
    // A failed morning check just waits for tomorrow; the person can always press Find new jobs.
  }
});
chrome.notifications.onClicked.addListener((id) => {
  if (id === 'new-matches') void openApp('#/jobs?fresh=1');
  void chrome.notifications.clear(id);
});

// The form filler on a company's page asks for the person's own data here; it never gets more than this.
chrome.runtime.onMessage.addListener((msg: { type?: string; url?: string; jobId?: string; id?: string }, sender, reply) => {
  if (!sender.tab) return false; // only content scripts in a tab
  // "Fill with extension" on the website's job page: only from that page, and only a job id.
  if (msg.type === 'ap-site-fill') {
    if (!sender.url?.startsWith(`${SITE}/job/`) || typeof msg.id !== 'string') return false;
    const http = new PoliteHttp({ userAgent: 'ApplyPilot/0.1 (browser extension)', minIntervalMs: 500, retries: 1, timeoutMs: 15_000 });
    pickFromSite(chromeKV, http, msg.id)
      .then(async (r) => {
        if (r.ok) await chrome.tabs.create({ url: formUrl(r.url), ...(sender.tab?.index !== undefined ? { index: sender.tab.index + 1 } : {}) });
        else if (r.reason === 'setup') await openApp('#/setup');
        return r;
      })
      .then(reply, () => reply({ ok: false, reason: 'unavailable', message: SITE_FILL_MESSAGES.unavailable }));
    return true;
  }
  if (msg.type === 'ap-fill' && typeof msg.url === 'string') {
    fillPayload(chromeKV, msg.url).then(reply, () => reply({ ok: false, reason: 'setup' }));
    return true;
  }
  if (msg.type === 'ap-applied' && typeof msg.jobId === 'string') {
    markApplied(chromeKV, msg.jobId).then(
      () => reply({ ok: true }),
      (e: Error) => reply({ ok: false, error: e.message }),
    );
    return true;
  }
  if (msg.type === 'ap-open-setup') void openApp('#/setup');
  return false;
});
