/**
 * How many people use the site, without knowing who: a browser asks our own site for one tiny file the first time it is
 * here (count/new.js) and one on each day it is used (count/day.js). Cloudflare counts those requests, like any other.
 * No cookie, id or outside script; the request says nothing the page's own request didn't. Told on the privacy page.
 */
import { getCounted, setCounted } from './local.ts';

const ROBOT = /bot|crawl|spider|headless|lighthouse|inspectiontool|preview/i;

function count() {
  if (navigator.webdriver || ROBOT.test(navigator.userAgent)) return;
  const today = new Date().toISOString().slice(0, 10); // the same day for everyone
  const last = getCounted();
  // Where the browser keeps nothing, every page would count as somebody new, so nobody is counted.
  if (last === today || !setCounted(today)) return;
  // This file is served from assets/, beside count/.
  const ask = (file: string) => void fetch(new URL(`../count/${file}.js`, import.meta.url), { cache: 'no-store', keepalive: true }).catch(() => {});
  if (!last) ask('new');
  ask('day');
}

/** Counted once the page is on screen: one the browser only loaded ahead of time was not a visit. */
export function countVisit() {
  if (document.visibilityState === 'visible') return count();
  document.addEventListener('visibilitychange', countVisit, { once: true });
}
