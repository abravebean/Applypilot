import { countryOf, namesUs, statesIn } from '@applypilot/core/config/places.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { cityAbroad } from './place.ts';
import type { Job } from './shared.ts';

/**
 * Places written without a country ("Cairo", "Manchester", "Wien") can be a US town or a city abroad, and the site
 * lists US and remote jobs first. The posting's own words and the rest of its board settle most of them. Only jobs
 * whose places don't say are judged here, and anything that points to the US keeps a job in the list.
 */

/** Everyday English words: about one word in five of an English posting, almost none of another language's. */
const ENGLISH = /\b(the|and|you|with|for|our|will|we|are|this|your|of|to|in)\b/gi;
const isEnglish = (text: string): boolean => {
  const words = text.split(/\s+/).length;
  return words < 40 || (text.match(ENGLISH)?.length ?? 0) / words > 0.08;
};

const STATE = new RegExp(`\\b(${Object.values(STATE_NAMES).filter((n) => n !== 'Georgia').join('|')})\\b`);
/** Things only a US job says: its benefits, forms, agencies, laws and ZIP codes, or an amount in plain dollars. */
const US_ONLY =
  /\b401\s?\(?k\)?|\bW-?2\b|\b1099\b|\bE-Verify\b|\bMedica(re|id)\b|\bOSHA\b|\bFMLA\b|\bHIPAA\b|\bGED\b|\bhigh school diploma\b|\bFLSA\b|\bEEOC?\b|\bequal opportunity employer\b|\b(federal|state),? (and|or|&) local law|\bveteran status\b|\b[A-Z]{2} \d{5}\b|(?<![A-Z]\s?|[A-Z]{2})\$\s?\d/;
/** Money, countries and working terms from elsewhere. */
const ELSEWHERE =
  /[£€₹₱₦₪₩]\s?\d|\d\s?(€|EUR|GBP|AED|SAR|EGP|INR|ZAR|KES|NGN|PHP|PLN|CHF|SEK|NOK|DKK|AUD|NZD|CAD|SGD|HKD|MYR|JPY)\b|\bright to work in the UK\b|\bNHS\b|\bDBS\b|\bsuperannuation\b|\bper annum\b|\bPAYE\b|\bbank holidays?\b|\bprovident fund\b|\bSSNIT\b|\bAccommodation provided\b|\bCDI\b|\b(United Kingdom|UK|England|Scotland|Wales|Ireland|Canada|Australia|New Zealand|Germany|Austria|Switzerland|France|Spain|Portugal|Italy|Greece|Cyprus|Malta|Netherlands|Belgium|Poland|Serbia|Israel|Egypt|Lebanon|Jordan|Saudi Arabia|KSA|UAE|Qatar|Pakistan|India|Bangladesh|Philippines|Indonesia|Japan|Korea|China|South Africa|Nigeria|Ghana|Kenya|Uganda|Rwanda|Tanzania|South Sudan|Congo|Jamaica|Bahamas|Barbados|Bermuda|Belize|Trinidad|Guyana|Suriname|Peru|Chile|Colombia|Mexico|M[ée]xico|Brazil|Brasil|Argentina|Panama|Costa Rica|Mauritius|Fiji|Papua New Guinea)\b/;
/** What is left of a place once words that name none are gone: "Remote", "HQ", "Hybrid", "Multiple locations". */
const NO_PLACE = /\b(remote|remoto|hybrid|onsite|on-site|global(ly)?|worldwide|anywhere|unspecified|various|multiple|states|locations?|headquarters?|hq|corporate|office|home|work|from|based|field|flexible|virtual|north america|americas|tbd|all|any|no|not|specified|network|team|the|and|or|in|of)\b|[^\p{L}]+/giu;
export const namesPlace = (locations: readonly string[]): boolean => locations.some((l) => l.replace(NO_PLACE, '').length > 2);

/**
 * BambooHR writes a US job's state out in full ("Austin, Texas"), so any other region after the city is abroad:
 * "Norwich, Norfolk", "Hakuba, Nagano". Other systems let people type anything there ("Pleasanton, Building 4").
 */
const inOtherRegion = (raw: IndexedJob): boolean =>
  raw.ats === 'bamboohr' && raw.locations.some((l) => /^[^,]+,\s*\p{L}[\p{L}\s.'’-]{3,}(\s\((hybrid|remote)\))?$/u.test(l) && !/\b(county|metro|area|region|campus|building|suite|remote|office)\b/i.test(l));

export const saysUs = (text: string): boolean => namesUs(text) || US_ONLY.test(text) || STATE.test(text);

/** A posting whose places don't say the country is abroad by its own words: another language, or money and terms from elsewhere. */
export function abroadByText(locations: readonly string[], description: string): boolean {
  if (saysUs(description) || !description) return false;
  if (!isEnglish(description)) return true;
  return namesPlace(locations) && ELSEWHERE.test(description);
}

/** Counties, regions and towns with no namesake in the US, on boards that leave the country out. */
const REGIONS_ABROAD =
  /\b(?:(?:oxford|cambridge|buckingham|hertford|bedford|northampton|leicester|nottingham|derby|stafford|shrop|warwick|worcester|gloucester|wilt|lanca|york)shire|(?:west|east) sussex|greater manchester|merseyside|tyne and wear|viet nam|selangor|castries|gros islet|ciudad ju[aá]rez|glasgow city)\b|,\s*cornwall$|^(?:nz|apj|asia|panama)$/i;
/** "Mapping Driver in Lasalle, France", "Product Quality Manager, Thailand": the title names the country the place leaves out. */
const TITLE_COUNTRY = /(?:\bin [^,(]+,|,| - | – )\s*([A-Z][\p{L} ]+?)(?:\s*\([^)]*\))?\s*$/u;
export function placesAbroad(raw: Pick<IndexedJob, 'title' | 'locations' | 'description'>): boolean {
  if (saysUs(raw.description)) return false;
  if (raw.locations.some((l) => REGIONS_ABROAD.test(l.replace(/\s*\((?:hybrid|remote)\)$/i, '')))) return true;
  const country = TITLE_COUNTRY.exec(raw.title.replace(/\s*\([^)]*\)\s*$/, ''))?.[1];
  return country !== undefined && countryOf([country]) === 'intl';
}

/** "Elektriker*in (m/w/d)": the letters German law asks for in a job title. No US employer writes them. */
const GERMAN_FORM = /\((?:[mwfdx]|gn|div)(?:\s*[/|,*]\s*(?:[mwfdx]|gn|div)){1,3}\)|\ball genders\b|\(gn\)/i;
/** A German title over a German text, whatever the place seems to say: "Kassel (DE)" is not in Delaware. */
export const germanJob = (raw: Pick<IndexedJob, 'title' | 'description'>): boolean => GERMAN_FORM.test(raw.title) && raw.description !== '' && !isEnglish(raw.description);

/** "SDR (Contract, Remote within South Africa)" listed under "United States": remote, for people somewhere else. */
export function remoteAbroad(title: string, locations: readonly string[]): boolean {
  const from = /\bremote\b\s*(?:[,:–—-]|within|in|from)\s*([^()|]+)/i.exec(title)?.[1];
  return Boolean(from) && locations.every((l) => !statesIn(l).length) && countryOf([from!]) === 'intl';
}

/** The employer's board is one country's ("JD Sports Netherlands"), or the title is, on a job whose place doesn't say. */
const BOARD_OF = /(?:^|[\s/(])(?:the )?(?:netherlands|nederland|deutschland|germany|united kingdom|uk|ireland|france|belgium|denmark|sweden|norway|switzerland|austria|spain|italy|poland|canada|australia|new zealand|india|singapore|philippines|japan)\)?$/i;
export const abroadByName = (raw: Pick<IndexedJob, 'title' | 'company' | 'description'>): boolean =>
  !saysUs(raw.description) && (BOARD_OF.test(raw.company) || GERMAN_FORM.test(raw.title));

/**
 * An employer with jobs known to be abroad and none known to be in the US: its unplaced cities are abroad too, and so
 * is a city whose name belongs to a much larger one abroad, unless all the employer's known jobs are in the US.
 * Changes the jobs in place. A "$" on a job abroad is rarely US dollars, so its pay goes.
 */
export function settleAbroad(jobs: readonly Job[], raws: readonly IndexedJob[]): void {
  const abroad = (i: number) => {
    jobs[i]!.country = 'intl';
    jobs[i]!.pay = null;
  };
  const boards = new Map<string, { us: number; abroad: number }>();
  jobs.forEach((j, i) => {
    if (j.country === 'unknown' && inOtherRegion(raws[i]!) && !saysUs(raws[i]!.description)) abroad(i);
    const board = raws[i]!.board;
    let n = boards.get(board);
    if (!n) boards.set(board, (n = { us: 0, abroad: 0 }));
    if (j.country === 'us' || j.country === 'mixed') n.us++;
    else if (j.country === 'intl') n.abroad++;
  });
  jobs.forEach((j, i) => {
    const raw = raws[i]!;
    const n = boards.get(raw.board)!;
    if (j.country !== 'unknown' || !namesPlace(raw.locations) || saysUs(raw.description)) return;
    // "Oxford" at an employer with only US jobs is more likely a small US town.
    if (n.us ? n.abroad && raw.locations.every(cityAbroad) : n.abroad || raw.locations.every(cityAbroad)) abroad(i);
  });
}
