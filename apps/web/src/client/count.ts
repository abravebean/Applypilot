/**
 * How many people use the site, without knowing who: a browser asks our own site for one tiny file the first time it is
 * here (count/new.js) and one on each day it is used (count/day.js). Cloudflare counts those requests, like any other.
 * Somebody new who came by the link in one of our posts (/ig/) is counted for that place too (count/new-ig.js).
 * Also how far people get: that somebody searched, opened a job or tapped Apply, each at most once a day per browser, never
 * which search or job (count/search.js, job.js, apply.js).
 * No cookie, id or outside script; the request says nothing the page's own request didn't. Told on the privacy page.
 */
import { channelOf } from '../channels.ts';
import { getCounted, getSteps, setCounted, setSteps } from './local.ts';

const ROBOT = /bot|crawl|spider|headless|lighthouse|inspectiontool|preview/i;

const robot = () => navigator.webdriver || ROBOT.test(navigator.userAgent);
const utcDay = () => new Date().toISOString().slice(0, 10); // the same day for everyone
// This file is served from assets/, beside count/.
const ask = (file: string) => void fetch(new URL(`../count/${file}.js`, import.meta.url), { cache: 'no-store', keepalive: true }).catch(() => {});

export type Step = 'search' | 'job' | 'apply';
/** Somebody got this far today. Once a day each, so ten searches by one person are one. */
export function countStep(step: Step) {
  if (robot()) return;
  const day = utcDay();
  const had = getSteps();
  const done = had?.day === day && Array.isArray(had.done) ? had.done : [];
  if (done.includes(step) || !setSteps({ day, done: [...done, step] })) return;
  ask(step);
}

function count() {
  if (robot()) return;
  if (/\/(?:job|j)\//.test(location.pathname)) countStep('job');
  const today = utcDay();
  const last = getCounted();
  // Where the browser keeps nothing, every page would count as somebody new, so nobody is counted.
  if (last === today || !setCounted(today)) return;
  if (!last) {
    ask('new');
    const from = channelOf(location.pathname);
    if (from) ask(`new-${from}`);
  }
  ask('day');
}

/** What only somebody at the page does. A search engine's robot runs scripts too, but it doesn't touch anything. */
const BY_HAND = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'] as const;

/** Counts once the person moves, taps, scrolls or types, so a page that was only loaded is no visitor. */
export function countVisit() {
  let rests = '';
  const seen = (e: Event) => {
    if (!e.isTrusted) return; // made by a script
    if (e.type === 'pointermove') {
      // A browser also sends one for a mouse that only rests, when the page is drawn anew under it. So it takes a second place.
      const at = `${(e as PointerEvent).clientX},${(e as PointerEvent).clientY}`;
      const moved = rests !== '' && rests !== at;
      rests = at;
      if (!moved) return;
    }
    for (const k of BY_HAND) removeEventListener(k, seen, true);
    count();
  };
  for (const k of BY_HAND) addEventListener(k, seen, { capture: true, passive: true });
}
