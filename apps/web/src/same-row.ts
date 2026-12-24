/**
 * One row for what a visitor would read as one job. Some employers post a job once for each country or office code it can
 * be done from ("Indonesia; US", "Vietnam; US"), so the site showed 52 rows with one company, title, place and text.
 */
import { normalizeTitle } from '@applypilot/core/discovery/normalize.ts';
import { FLAG, type Job } from './shared.ts';

/** Shorter texts say too little to call two postings one. */
const ENOUGH = 300;
/** Posted the same day with this much of the text alike, two postings differ only in the legal lines at the end. Any less, and it can be the clinic or the sales region. */
const SAME_START = 4_000;
/** Numbers other than money: a clinic's street and ZIP at the end of the text make it another job. */
const numbersIn = (text: string) => [...new Set(text.replace(/\$\s?[\d,.]+/g, ' ').match(/\b\d{3,}\b/g) ?? [])].sort().join(' ');

const samePay = (a: Job, b: Job): boolean => !a.pay || !b.pay || (a.pay.min === b.pay.min && a.pay.max === b.pay.max);

/**
 * The ids to leave out. Jobs with another pay are other jobs. One whose text was never read gives a visitor nothing to tell it
 * from the row above it ("Field Inspector – Contractor", remote, 28 times), so it goes until its text is here. An employer that
 * lists one title in one town on two boards is moving from one job system to another, or has a second board for the same
 * jobs (Klaviyo on Ashby and Greenhouse): one of them stays.
 */
export function sameRows(jobs: Job[], textOf: (id: string) => string, boardOf: (id: string) => string = () => ''): Set<string> {
  const kept = new Map<string, Job>();
  const out = new Set<string>();
  const rows = new Map<string, Job[]>();
  for (const j of jobs) {
    const k = `${j.company}|${j.title.toLowerCase()}|${j.location.toLowerCase()}|${j.workplace}`;
    const row = rows.get(k);
    if (row) row.push(j);
    else rows.set(k, [j]);
  }
  for (const row of rows.values()) {
    if (row.length < 2) continue;
    kept.clear();
    // The one that says its pay, then the one seen first, so the row stays the same from day to day.
    row.sort((a, b) => Number(!a.pay) - Number(!b.pay) || ((a.firstSeen ?? '') < (b.firstSeen ?? '') ? -1 : (a.firstSeen ?? '') > (b.firstSeen ?? '') ? 1 : a.id < b.id ? -1 : 1));
    const boards = new Map<string, Job[]>();
    for (const j of row) boards.set(boardOf(j.id), [...(boards.get(boardOf(j.id)) ?? []), j]);
    if (boards.size > 1) {
      // The board with the most openings of that title stays; between equals, the one that says more.
      const [stay, ...others] = [...boards.values()].sort((a, b) => b.length - a.length || textOf(b[0]!.id).length - textOf(a[0]!.id).length);
      for (const j of others.flat()) if (stay!.some((k) => samePay(j, k))) out.add(j.id);
    }
    const unread = (j: Job) => textOf(j.id).trim() === '';
    for (const j of row) if (unread(j) && !out.has(j.id) && row.some((k) => k !== j && !out.has(k.id) && samePay(j, k) && (!unread(k) || row.indexOf(k) < row.indexOf(j)))) out.add(j.id);
    for (const j of row) {
      if (out.has(j.id)) continue;
      const text = textOf(j.id).replace(/\s+/g, ' ').trim();
      if (text.length < ENOUGH) continue;
      // Under one title in one town, texts of the very same words and numbers (a comma or the order apart) are one job.
      const words = [...new Set(text.toLowerCase().match(/\p{L}+|\d+/gu) ?? [])].sort().join(' ');
      const start = j.posted && text.length >= SAME_START ? `${j.posted}|${numbersIn(text)}|${text.slice(0, SAME_START)}` : words;
      const first = kept.get(words) ?? kept.get(start);
      if (!first) kept.set(words, j).set(start, j);
      else if (!j.pay || (first.pay && samePay(j, first))) out.add(j.id);
    }
  }
  return out;
}

/**
 * Job sites repost an employer's opening without its name ("listed on behalf of a partner company"). When the employer's
 * own posting is here too, with the same title and the same pay range, the copy goes: applying directly is better.
 */
export function repostedElsewhere(jobs: readonly Job[]): Set<string> {
  const keyOf = (j: Job) => (j.pay && j.pay.min !== j.pay.max ? `${normalizeTitle(j.title)}|${j.pay.period}|${j.pay.min}|${j.pay.max}` : '');
  const unnamed = (j: Job) => ((j.flags ?? 0) & FLAG.unnamed) !== 0;
  const direct = new Set(jobs.filter((j) => !unnamed(j)).map(keyOf));
  direct.delete('');
  return new Set(jobs.filter((j) => unnamed(j) && direct.has(keyOf(j))).map((j) => j.id));
}
