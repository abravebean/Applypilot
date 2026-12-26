/**
 * How well the rules read real postings: places, titles, pay, years, degrees and visa wording, measured on a
 * crawl state (public postings only). It reads local files and prints a report; it writes nothing and contacts no one.
 *
 *   node apps/crawler/scripts/reading-report.ts --state <crawl-state> [--today yyyy-mm-dd] [--top 60]
 *
 * Each list shows what the rules could NOT read, or read in a way worth checking by eye, most common first.
 * A line that is wrong becomes a row in tests/places.test.ts, labeled.test.ts or core's wording tests.
 */
import { howToApply } from '@applypilot/core/discovery/how-to-apply.ts';
import { extractYearsRequired, needsNoExperience } from '@applypilot/core/discovery/normalize.ts';
import { parsePay } from '@applypilot/core/discovery/pay.ts';
import { NO_SPONSORSHIP, requiredDegree, visaSponsorship } from '@applypilot/core/ranking/blockers.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { countryOf, fieldOf, isPlaceholder, levelOf, levelFor, statesIn } from '../src/classify.ts';
import { cleanLocation } from '../src/crawl.ts';
import { FileStore, liveJobs } from '../src/store.ts';

const args = process.argv.slice(2);
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const stateDir = flag('state');
if (!stateDir) {
  console.error('usage: node reading-report.ts --state <crawl-state> [--today yyyy-mm-dd] [--top 60]');
  process.exit(2);
}
const today = flag('today', new Date().toISOString().slice(0, 10))!;
const TOP = Number(flag('top', '60'));

class Tally {
  private readonly n = new Map<string, number>();
  add(key: string) {
    this.n.set(key, (this.n.get(key) ?? 0) + 1);
  }
  print(title: string, top = TOP) {
    const rows = [...this.n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    console.log(`\n## ${title} (${rows.reduce((s, r) => s + r[1], 0)} jobs, ${rows.length} different)`);
    console.log(rows.slice(0, top).map(([k, c]) => `${k} ${c}`).join(' · ') || 'none');
  }
}
/** The posting's own words around a match, to judge it by eye; at most `max`, one per company. */
class Quotes {
  private readonly seen = new Set<string>();
  private readonly lines: string[] = [];
  private total = 0;
  private readonly max: number;
  constructor(max = TOP) {
    this.max = max;
  }
  add(company: string, text: string, at: number, note = '') {
    this.total++;
    if (this.lines.length >= this.max || this.seen.has(company)) return;
    this.seen.add(company);
    this.lines.push(`${note}…${text.slice(Math.max(0, at - 70), at + 90).replace(/\s+/g, ' ')}…`);
  }
  print(title: string) {
    console.log(`\n## ${title} (${this.total} jobs)\n${this.lines.join('\n') || 'none'}`);
  }
}

const countries = new Tally();
const fields = new Tally();
const levels = new Tally();
const degrees = new Tally();
const years = new Tally();
const unknown = new Tally();
const usNoState = new Tally();
const abroadCode = new Tally();
const newlyRead = new Tally();
const otherTitles = new Tally();
const missedPay = new Quotes();
const wideOrOdd = new Quotes();
/** Titles whose level the posting's own ask changes. */
const relevel = new Map<string, Tally>();
const hourlyRead = new Quotes(120);
/** Amounts labelled as pay that weren't read, by the unit the posting gives. */
const labelled = { month: new Quotes(25), week: new Quotes(25), day: new Quotes(25), 'visit, shift or session': new Quotes(25), 'none, under $500': new Quotes(60), 'none, $500 to $20,000': new Quotes(25), 'none, over $20,000': new Quotes(60) };
const PAY_LABELLED = /\b(?:salary|pay|compensation|wages?|hourly|rate|base|ote|earn(?:ings)?)\b[^.$]{0,40}\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k\b)?(?:\s*(?:-|–|—|to)\s*\$?\s?\d[\d,]*(?:\.\d+)?\s?k?\b)?(?!\s?(?:[mb]\b|million|billion))\+?([^.$]{0,30})/i;
const highYears = new Quotes(30);
/** 9, 11, 13 and 14 are rarely asked for: often a sign that something else was read. */
const rareYears = new Quotes(80);
const yearsUnread = new Quotes(60);
const highYearsRole = new Quotes(40);
const noExperience = new Quotes(80);
const noExperienceUnread = new Quotes(60);
const workplaces = new Tally();
const noVisa = new Quotes();
const degreeUnread = new Quotes();
const asksMore = new Map<string, string>();
let asksMoreJobs = 0;
let withText = 0;
let withPay = 0;

for (const j of await liveJobs(new FileStore(stateDir), today)) {
  const places = j.locations.map(cleanLocation).filter(Boolean);
  const country = countryOf(places);
  countries.add(country);
  for (const p of places) {
    const one = countryOf([p]);
    const states = statesIn(p);
    if (one === 'unknown') unknown.add(p);
    if (one === 'us' && !states.length) usNoState.add(p);
    if (one === 'intl' && /,\s*[A-Z]{2}$/.test(p)) abroadCode.add(p);
    // Read only because of the city list or a code with no comma.
    if (states.length && !/,\s*[A-Z]{2}\b/.test(p)) newlyRead.add(`${p} → ${states.join('/')}`);
  }
  if (country === 'intl' || isPlaceholder(j.title)) continue;
  const field = fieldOf(j.title);
  fields.add(field);
  levels.add(levelOf(j.title));
  if (field === 'other') otherTitles.add(j.title.replace(/\s*[-–,(|].*$/, '').toLowerCase());

  const text = j.description;
  if (!text.trim()) continue;
  withText++;
  const pay = parsePay(`${j.title}\n${text}`);
  const range = /\$\s?\d[\d,.]*\s?[kK]?[^.$\n]{0,25}\$\s?\d[\d,.]*/.exec(text);
  if (pay) {
    withPay++;
    if (pay.period === 'hour') {
      const n = Number.isInteger(pay.min) ? String(pay.min) : pay.min.toFixed(2);
      const at = text.search(new RegExp(`\\$\\s?${n.replace('.', '\\.')}`));
      // Only those whose unit isn't written right after the amount.
      if (at >= 0 && !/\bh(ou)?r/i.test(text.slice(at, at + 40))) hourlyRead.add(j.company, text, at, `[${pay.min}-${pay.max}] `);
    }
    if (pay.max > pay.min * 3 || (pay.period === 'year' && pay.max > 500_000)) wideOrOdd.add(j.company, text, Math.max(0, text.indexOf(pay.min.toLocaleString('en-US'))), `[${pay.min}-${pay.max}/${pay.period}] `);
  }
  const label = pay ? null : PAY_LABELLED.exec(text);
  if (label && !/bonus|equity|stipend|reimburse|401|match|fund|rais|series|revenue|relocat/i.test(label[0])) {
    const n = Number(label[1]!.replace(/,/g, '')) * (label[2] ? 1000 : 1);
    const unit = /\b(month|week|day|visit|shift|session)/i.exec(label[3]!)?.[1]?.toLowerCase();
    const kind = unit === 'month' || unit === 'week' || unit === 'day' ? unit : unit ? 'visit, shift or session' : n < 500 ? 'none, under $500' : n <= 20_000 ? 'none, $500 to $20,000' : 'none, over $20,000';
    labelled[kind].add(j.company, text, label.index);
  }
  if (!pay && range) missedPay.add(j.company, text, range.index);

  const y = extractYearsRequired(text);
  years.add(String(y ?? 'not stated'));
  const YEARS_WORD = /\b(\d{1,2}|one|two|three|four|five)\)?\s*(\+|plus|or more)?\s*((-|–|to)\s*\w+\s*)?\+?\s*(years?|yrs?)\b(?!['’]?s? (old|of age)| ago|-old)/i.exec(text);
  if (y === null && YEARS_WORD) yearsUnread.add(j.company, text, YEARS_WORD.index);
  // Asks for a lot although its title says entry level or an assistant's job.
  if (y !== null && y >= 5 && /\b(entry|junior|jr|assistant|associate|cashier|driver|clerk|technician|intern|representative)\b/i.test(j.title) && !/\b(director|vp|president|manager|counsel|attorney|professor|partner)\b/i.test(j.title)) {
    const at = [...text.matchAll(/\b\w+\)?\s*(\+|plus|or more)?[^.\n]{0,12}(years?|yrs?)[^.\n]{0,60}experience/gi)].find((m) => m[0].toLowerCase().startsWith(String(y)));
    highYearsRole.add(j.company, text, at?.index ?? 0, `[${y}] ${j.title}: `);
  }
  const none = /\bno [^.\n]{0,40}experience|\bexperience (is )?not (required|necessary|needed)|\b0\s*(-|–|to)\s*\d+ (years?|yrs?)/i.exec(text);
  const level = levelOf(j.title);
  if (needsNoExperience(text, y) && level !== 'senior' && level !== 'lead') noExperience.add(j.company, text, none?.index ?? 0, `[${y ?? '-'}] ${j.title}: `);
  else if (none && y === null) noExperienceUnread.add(j.company, text, none.index, `${j.title}: `);
  const shown = levelFor(j.title, y, needsNoExperience(text, y) && level !== 'senior' && level !== 'lead');
  if (shown !== level) {
    const key = `${level} by title, shown as ${shown}`;
    if (!relevel.has(key)) relevel.set(key, new Tally());
    relevel.get(key)!.add(`${j.title.slice(0, 70)} [${y ?? '-'}]`);
  }
  workplaces.add(j.workplace);
  if (y !== null && y >= 10) highYears.add(j.company, text, text.search(/\b(1\d|ten)\)?\s*(\+|plus|or more)?[^.\n]{0,12}(years?|yrs?)/i), `[${y}] `);

  if (y !== null && [9, 11, 13, 14].includes(y)) rareYears.add(j.company, text, text.search(new RegExp(`\\b(${y}|${{ 9: 'nine', 11: 'eleven', 13: 'thirteen', 14: 'fourteen' }[y]})\\)?\\s*(\\+|plus|or more)?[^.\\n]{0,12}(years?|yrs?)`, 'i')), `[${y}] ${j.title.slice(0, 40)}: `);

  const degree = requiredDegree(classifyLines(text));
  degrees.add(['', 'associate', 'bachelor', 'master', 'doctorate'][degree ?? 0] || 'not read');
  const named = /\b(bachelor|master['’]s|degree(?! of))\b/i.exec(text);
  if (degree === null && named && !/preferred|equivalent|experience|plus|desired/i.test(text.slice(named.index - 80, named.index + 120))) degreeUnread.add(j.company, text, named.index);

  const asks = howToApply(text);
  if (asks) {
    asksMoreJobs++;
    if (!asksMore.has(j.company)) asksMore.set(j.company, asks.replace(/\S+@\S+/g, '[email]'));
  }
  const visa = visaSponsorship(text) === 'no' ? NO_SPONSORSHIP.exec(text.replace(/\bU\.\s?S\.(?:\s?A\.)?/g, 'US').replace(/\s+/g, ' ')) : null;
  if (visa) noVisa.add(j.company, text.replace(/\bU\.\s?S\.(?:\s?A\.)?/g, 'US').replace(/\s+/g, ' '), visa.index);
}

countries.print('Country');
fields.print('Kind of work (US and remote)');
levels.print('Level');
years.print('Years asked for');
degrees.print('Degree asked for');
console.log(`\nPay read in ${withPay} of ${withText} postings with text.`);
unknown.print('Places with no country', TOP * 3);
usNoState.print('US places with no state');
abroadCode.print('Abroad, ending in a two-letter code');
newlyRead.print('States read without a comma and code');
otherTitles.print('Titles filed under Other', TOP * 3);
missedPay.print('Two dollar amounts, but no pay read');
for (const [unit, q] of Object.entries(labelled)) q.print(`Labelled as pay but not read, unit: ${unit}`);
hourlyRead.print('Read as hourly with no unit beside it');
wideOrOdd.print('Pay that looks odd');
highYears.print('Ten or more years');
rareYears.print('Years rarely asked for');
yearsUnread.print('Years are named, but none read');
highYearsRole.print('Five or more years for a junior-sounding title');
noExperience.print('Read as needing no experience');
noExperienceUnread.print('"No … experience" is named, but not read as needing none');
for (const [key, t] of relevel) t.print(`Level changed by the posting: ${key}`);
workplaces.print('Workplace');
degreeUnread.print('A degree is named, but none read');
noVisa.print('Read as not sponsoring visas');
console.log(`\n## Asked for beyond the form (${asksMoreJobs} jobs, one a company)\n${[...asksMore].filter((_, i) => i % Math.ceil(asksMore.size / 150) === 0).map(([c, s]) => `${c}: ${s}`).join('\n') || 'none'}`);
