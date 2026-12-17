import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { formUrl } from '@applypilot/core/apply/form-url.ts';
import { markApplied } from './applications.ts';
import { fillPayload } from './fill-context.ts';
import { SITE } from './index-feed.ts';
import { pickFromSite, SITE_FILL_MESSAGES } from './site-fill.ts';
import { chromeKV } from './store.ts';
import { DEV, watchForNewBuild } from './dev-reload.ts';

/**
 * ApplyPilot's service worker: the toolbar button shows the resume-scan popup, and the form filler asks here for the
 * person's answers. It doesn't look for jobs (the website does). It keeps no data of its own; everything is in
 * chrome.storage.local.
 */
const APP = 'app.html';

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
  // Earlier versions kept a daily job check; clear it.
  void chrome.alarms?.clearAll();
  // Development: after a self-reload, bring the app page back where it was.
  if (DEV && d.reason === 'update') {
    const { devReopen } = await chrome.storage.local.get('devReopen');
    if (typeof devReopen === 'string') void openApp(devReopen);
  }
});

// Development: the worker sleeps when idle, so the open app page also watches (see app.ts).
if (DEV) watchForNewBuild();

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
