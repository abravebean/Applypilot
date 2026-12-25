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

/** Two texts with this share of their words in common are one text, but for the line that names the job's number or date. */
const ONE_TEXT = 0.95;
const wordsOf = (text: string): Set<string> => new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
const inCommon = (a: Set<string>, b: Set<string>): number => {
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return both / Math.max(1, a.size, b.size);
};
/** Where a text first names an employer, as a word of its own; -1 when it never does. */
function namedAt(text: string, company: string): number {
  const name = company.toLowerCase();
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) if (!/[\p{L}\d]/u.test((text[at - 1] ?? ' ') + (text[at + name.length] ?? ' '))) return at;
  return -1;
}

/**
 * A group that posts its brands' openings on its own board too ("Guild Garage Group" and "Gator Garage Doors", "Mammoth
 * Brands" and "Flamingo") put one job on the site twice. It is one when the title, places, pay and text are the same and both
 * texts name the same employer first: that one stays. Two car dealers or nursing homes that share a text each name themselves, or
 * nobody, and keep a job each.
 */
export function brandCopies(jobs: readonly Job[], textOf: (id: string) => string, boardOf: (id: string) => string): Set<string> {
  const groups = new Map<string, Job[]>();
  for (const j of jobs) {
    const k = [normalizeTitle(j.title), j.location.toLowerCase(), j.moreLocations ?? 0, j.workplace, j.pay ? `${j.pay.period}${j.pay.min}-${j.pay.max}` : ''].join('|');
    const l = groups.get(k);
    if (l) l.push(j);
    else groups.set(k, [j]);
  }
  const out = new Set<string>();
  for (const l of groups.values()) {
    if (l.length < 2 || l.length > 12 || new Set(l.map((j) => j.company)).size < 2) continue;
    const texts = new Map(l.map((j) => [j.id, textOf(j.id).toLowerCase()]));
    const words = new Map(l.map((j) => [j.id, wordsOf(textOf(j.id))]));
    for (const [i, a] of l.entries())
      for (const b of l.slice(i + 1)) {
        if (a.company === b.company || boardOf(a.id) === boardOf(b.id) || out.has(a.id) || out.has(b.id) || texts.get(a.id)!.length < ENOUGH || inCommon(words.get(a.id)!, words.get(b.id)!) < ONE_TEXT) continue;
        const first = [a, b].map((j) => {
          const [x, y] = [namedAt(texts.get(j.id)!, a.company), namedAt(texts.get(j.id)!, b.company)];
          // "Norm" and "Norm Law" start at one spot: the longer name is the one written there.
          if (x === y) return x < 0 ? null : a.company.length > b.company.length ? a : b;
          return y < 0 || (x >= 0 && x < y) ? a : b;
        });
        if (first[0] && first[0] === first[1]) out.add(first[0] === a ? b.id : a.id);
      }
  }
  return out;
}

/** Words that tell one job's text from another's: a reworded copy keeps its tools, numbers and duties. */
const tellingWords = (text: string): Set<string> => new Set(text.toLowerCase().match(/[a-z][a-z0-9+#.-]{3,}[a-z0-9]|\d[\d,.]*\d/g) ?? []);
/** How much of the copy's own words the employer's text has, rare words counting more. Unrelated jobs score under 0.2, copies 0.4 to 0.8. */
const COPY_AT = 0.42;
const CLEARLY = 0.1;
const SAMPLE = 8000;

/**
 * Job sites repost an employer's opening without its name ("listed on behalf of a partner company"), often in other words. When
 * the employer's own posting is here too, with the same title and either the same pay range or much the same words, the
 * copy goes: applying directly is better. So do a site's own repeats of one remote job under several cities.
 */
export function repostedElsewhere(jobs: readonly Job[], textOf: (id: string) => string): Set<string> {
  const out = new Set<string>();
  const unnamed = (j: Job) => ((j.flags ?? 0) & FLAG.unnamed) !== 0;
  const copies = jobs.filter(unnamed);
  if (!copies.length) return out;
  const titles = new Set(copies.map((j) => normalizeTitle(j.title)));
  const direct = new Map<string, Job[]>();
  for (const j of jobs) {
    if (unnamed(j) || j.country === 'intl') continue;
    const title = normalizeTitle(j.title);
    if (titles.has(title)) (direct.get(title) ?? direct.set(title, []).get(title)!).push(j);
  }
  const read = new Map<string, Set<string>>();
  const wordsOf = (id: string) => read.get(id) ?? read.set(id, tellingWords(textOf(id))).get(id)!;
  // How common each word is, from an even sample of the list.
  const seen = new Map<string, number>();
  const step = Math.max(1, Math.floor(jobs.length / SAMPLE));
  let sampled = 0;
  for (let i = 0; i < jobs.length; i += step, sampled++) for (const w of tellingWords(textOf(jobs[i]!.id))) seen.set(w, (seen.get(w) ?? 0) + 1);
  const weight = (w: string) => Math.log((sampled + 1) / (1 + (seen.get(w) ?? 0)));
  const alike = (copy: Set<string>, own: Set<string>, title: Set<string>) => {
    let all = 0;
    let both = 0;
    for (const w of copy) {
      if (title.has(w)) continue;
      all += weight(w);
      if (own.has(w)) both += weight(w);
    }
    return all > 0 ? both / all : 0;
  };
  const sameRange = (a: Job, b: Job) => !!a.pay && !!b.pay && a.pay.min !== a.pay.max && a.pay.period === b.pay.period && a.pay.min === b.pay.min && a.pay.max === b.pay.max;
  const kept = new Map<string, Job[]>();
  for (const j of copies) {
    const title = normalizeTitle(j.title);
    const own = direct.get(title) ?? [];
    if (own.some((o) => sameRange(j, o))) {
      out.add(j.id);
      continue;
    }
    const words = wordsOf(j.id);
    const inTitle = tellingWords(j.title);
    // A few words can be alike by chance.
    if (words.size >= 60) {
      const best = new Map<string, number>(); // by employer
      for (const o of own) if (j.workplace === 'remote' || j.location === o.location) best.set(o.company, Math.max(best.get(o.company) ?? 0, alike(words, wordsOf(o.id), inTitle)));
      const [first = 0, second = 0] = [...best.values()].sort((a, b) => b - a);
      if (first >= COPY_AT && first - second >= CLEARLY) {
        out.add(j.id);
        continue;
      }
      const mine = `${j.company}|${title}`;
      const before = kept.get(mine) ?? kept.set(mine, []).get(mine)!;
      if (j.workplace === 'remote' && before.some((o) => alike(words, wordsOf(o.id), inTitle) >= 0.7)) out.add(j.id);
      else if (j.workplace === 'remote') before.push(j);
    }
  }
  return out;
}
