import { readFileSync } from 'node:fs';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { HttpError } from '@applypilot/core/discovery/http.ts';
import { htmlToText } from '@applypilot/core/discovery/normalize.ts';
import { readCities, spotOf, type CityFile, type Spot } from '../../../web/src/near.ts';
import { MAX_AGE_DAYS } from '../store.ts';
import type { BoardRead, Posting, Seed } from '../types.ts';
import type { ReadContext } from './index.ts';

/**
 * AppliTrack (Frontline Recruiting and Hiring), where about 1,900 US school districts post their jobs: teachers, aides,
 * bus drivers, cooks, custodians, nurses. A district's page loads one script that writes every open job with its text,
 * so a visit is one request. The script names the school, never the town, so the town comes from the address at the foot
 * of the district's page, read once and kept with the board (and read again while no map knows the town).
 */
const ROOT = 'https://www.applitrack.com';
const MONTH_DAY_YEAR = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/;
/** Many districts write one text for years: past this a posting is mostly the district's own rules. */
const TEXT_MAX = 6_000;

/** The page a script writes: the strings given to document.write, joined. Read by hand, as one can be millions of letters long. */
export function writtenBy(js: string): string {
  const CALL = "document.write('";
  let out = '';
  for (let at = js.indexOf(CALL); at >= 0; at = js.indexOf(CALL, at)) {
    let from = (at += CALL.length);
    for (; at < js.length && js[at] !== "'"; at++) {
      if (js[at] !== '\\') continue;
      const next = js[at + 1] ?? '';
      out += js.slice(from, at) + ('nrt'.includes(next) ? ' ' : next);
      from = ++at + 1;
    }
    out += js.slice(from, at);
  }
  return out;
}

const plain = (html: string) => htmlToText(html).replace(/\s+/g, ' ').trim();
const isoDay = (text: string | undefined): string | null => {
  const m = MONTH_DAY_YEAR.exec(text ?? '');
  return m ? `${m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}` : null;
};
/** "GAINESVILLE" → "Gainesville"; a town written the usual way is left alone. */
const townName = (t: string) => (t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : t);

let cities: Map<string, Spot> | undefined;
const onTheMap = (place: string): boolean =>
  spotOf((cities ??= readCities(JSON.parse(readFileSync(new URL('../../../web/data/us-cities.json', import.meta.url), 'utf8')) as CityFile)), place) !== undefined;

/** The page breaks some addresses inside the town's name: "750 S Merritt Mill Rd Chapel </a><li>Hill, NC 27516" is Chapel Hill. */
function wholeTown(town: string, state: string, lineBefore: string): string {
  if (onTheMap(`${town}, ${state}`)) return town;
  const words = lineBefore.split(' ');
  return [1, 2].map((n) => `${townName(words.slice(-n).join(' '))} ${town}`).find((longer) => onTheMap(`${longer}, ${state}`)) ?? town;
}

/** The district's name and town, from the address at the foot of its page ("<li>Milford, PA 18337</li>"). */
export function parseDistrict(html: string): { name?: string; place?: string } {
  const foot = html.slice(Math.max(0, html.indexOf('id="contactInfo"')));
  const name = plain(/<li>\s*<a [^>]*>([^<]+)<\/a>/.exec(foot)?.[1] ?? '') || plain(/<title>([^<]*?)(?: - Frontline Recruitment)?\s*<\/title>/i.exec(html)?.[1] ?? '');
  // Some districts are in Canada: "Melfort, SK S0E 1A0".
  const at = html.includes('id="contactInfo"') ? /<li>\s*([^<>,\d]{2,40}?)\s*,\s*([A-Z]{2})\.?\s*(?:(\d{5})|([A-Z]\d[A-Z])|<)/i.exec(foot) : null;
  const state = at?.[2]!.toUpperCase() ?? '';
  const known = at?.[4] ? CANADA.test(state) : Boolean(STATE_NAMES[state]);
  if (!at || !known) return name ? { name } : {};
  const said = townName(plain(at[1]!));
  const town = at[4] ? said : wholeTown(said, state, plain(foot.slice(foot.lastIndexOf('<a', at.index), at.index)));
  return { ...(name ? { name } : {}), place: `${town}, ${state}${at[4] ? ', Canada' : ''}` };
}

const CANADA = /^(?:AB|BC|MB|N[BLSTU]|ON|PE|QC|SK|YT)$/;

/** Where a school's name says nothing about a place: "District Wide", "To Be Determined". */
const NO_SCHOOL = /^(?:(?:district|division|county|system)[\s-]*wide|multiple|various|tb[da]|to be determined|n\/?a|all (?:schools|buildings|locations)|district)\b/i;

export function parseAppliTrack(js: string, slug: string, district: { name?: string; place?: string }, today: string): Posting[] {
  // The service writes some spaces without their semicolon, which would be read as letters.
  const parts = writtenBy(js).replace(/&nbsp(?!;)/g, ' ').split(/<ul class='postingsList' id='p(\d+)_[^']*'>/);
  const postings: Posting[] = [];
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const id = parts[i]!;
    const html = parts[i + 1]!;
    // A board that several districts share also lists jobs of districts with a board of their own, which is read itself.
    if (/applyForOutsideDistrict\(/.test(html)) continue;
    const title = plain(/<td id='wrapword'[^>]*>([\s\S]*?)<\/td>/.exec(html)?.[1] ?? '');
    if (!title) continue;
    const textAt = html.search(/<span>\s+<\/span>/);
    const head = textAt < 0 ? html : html.slice(0, textAt);
    const field = (label: string) => plain(new RegExp(String.raw`<span class=["']label["']\s*>\s*${label}:?\s*</span>\s*<br\s*/?>([\s\S]*?)(?:<br\s*/?>\s*<br|</li>|$)`, 'i').exec(head)?.[1] ?? '');
    const closes = field('Closing Date');
    if ((isoDay(closes) ?? today) < today) continue;
    let text = textAt < 0 ? '' : html.slice(textAt);
    text = text.slice(0, Math.min(...[text.indexOf("<img src='https://www.applitrack.com/clear.gif'"), text.indexOf("<div class='label' align='right'"), text.length].filter((n) => n >= 0)));
    // The button that folds the text open, and the label before it.
    text = text.replace(/<span class="label"\s*>\s*Additional Information:[\s\S]*?<\/a><\/span>/, '');
    const type = field('Position Type').split('/').map((t) => t.trim()).filter((t, n, all) => t && all.indexOf(t) === n).join(', ');
    const school = field('Location');
    const own = field('District');
    // On a shared board the address is the group's own, so only the state is sure.
    const elsewhere = own && district.name && own.toLowerCase() !== district.name.toLowerCase();
    const place = elsewhere ? STATE_NAMES[/, ([A-Z]{2})$/.exec(district.place ?? '')?.[1] ?? ''] : district.place;
    const facts = [
      type && `Kind of job: ${type}`,
      school && !NO_SCHOOL.test(school) && `School or building: ${school}${/, [A-Z]{2}\b/.test(place ?? '') && !elsewhere ? ` (the town shown is the district office's)` : ''}`,
      isoDay(closes) && `Application deadline: ${closes}`,
    ].filter(Boolean);
    postings.push({
      sourceJobId: id,
      title,
      locations: [place ? `${place}${elsewhere ? ', United States' : ''}` : 'United States'],
      description: [facts.join('\n'), htmlToText(text).slice(0, TEXT_MAX).trim()].filter(Boolean).join('\n\n'),
      url: `${ROOT}/${encodeURIComponent(slug)}/onlineapp/default.aspx?AppliTrackJobId=${id}&AppliTrackLayoutMode=detail&AppliTrackViewPosting=1`,
      postedAt: isoDay(field('Date Posted')),
      ...(own ? { company: own } : {}),
    });
  }
  return postings;
}

/** Where a district's whole list is read. */
export const appliTrackList = (slug: string) => `${ROOT}/${encodeURIComponent(slug)}/onlineapp/jobpostings/Output.asp?all=1`;

export async function applitrack(seed: Seed, { http, now, knownCompany, siteId }: ReadContext): Promise<BoardRead> {
  const url = appliTrackList(seed.slug);
  const js = await (await http.request(url, { headers: { Accept: '*/*' }, redirect: 'manual' })).text();
  if (!js.includes("document.write('")) throw new HttpError(404, url, 'no AppliTrack job list here');
  const today = now.toISOString().slice(0, 10);
  const cutoff = new Date(now.getTime() - MAX_AGE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const recent = (all: Posting[]) => all.filter((p) => !p.postedAt || p.postedAt >= cutoff);
  let district = { ...(knownCompany ? { name: knownCompany } : {}), ...(siteId ? { place: siteId } : {}) } as { name?: string; place?: string };
  const settled = district.place && (district.place.endsWith(', Canada') || onTheMap(district.place));
  if (!settled && recent(parseAppliTrack(js, seed.slug, district, today)).length) {
    try {
      const page = await http.request(`${ROOT}/${encodeURIComponent(seed.slug)}/onlineapp/default.aspx`, { headers: { Accept: 'text/html' }, redirect: 'manual' });
      district = { ...district, ...parseDistrict(await page.text()) };
    } catch (err) {
      // A few districts send this page elsewhere: their jobs are still theirs, with no town.
      if (!district.place && !(err instanceof HttpError && err.status < 500 && err.status !== 429)) throw err;
    }
  }
  const all = parseAppliTrack(js, seed.slug, district, today);
  const postings = recent(all);
  return { ...(district.name ? { company: district.name } : {}), ...(district.place ? { siteId: district.place } : {}), postings, tooOld: all.filter((p) => !postings.includes(p)).map((p) => p.sourceJobId) };
}
