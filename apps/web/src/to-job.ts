/**
 * A crawled posting → the job the site shows. Reading a posting (its skills, flags and level) takes about 2 ms, and
 * there are 260,000 of them, so the build reads each one once and shares the work between the machine's processors.
 */
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { inThreads } from '@applypilot/crawler/src/threads.ts';
import { applyMinutes } from '@applypilot/core/apply/form-time.ts';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { bodyWork, boundToPlace, countryOf, fieldOf, handsOnPlaces, isHandsOn, levelFor, levelOf, neverSaysRemote, outThere, remoteByText, settleWorkplace, statesIn } from '@applypilot/crawler/src/classify.ts';
import { openAcrossUS } from './anywhere.ts';
import { hiresOnlyAbroad, mustLiveAbroad, mustLiveIn, openElsewhere, placesToLive, type LivesIn } from './live-in.ts';
import { FROM_HOME, placesIn, townsOnLine } from './place-words.ts';
import { postedDay } from '@applypilot/crawler/src/store.ts';
import { withoutRate } from '@applypilot/crawler/src/title-ads.ts';
import { calmCaps, tidyTitle, withoutPastYear } from '@applypilot/crawler/src/title.ts';
import { tellsNothing } from '@applypilot/crawler/src/readable.ts';
import type { Field, IndexedJob } from '@applypilot/crawler/src/types.ts';
import { hourlyInTitle, otherPay, yearlyInTitle } from '@applypilot/core/discovery/pay-other.ts';
import { parsePay, payEdge, paysOnlyCommission, payWithoutSign } from '@applypilot/core/discovery/pay.ts';
import { scamSign } from '@applypilot/core/discovery/scam-signs.ts';
import { considersRecord, offersHealth, offersRetirement } from '@applypilot/core/discovery/benefits.ts';
import { weekendsOff } from '@applypilot/core/discovery/weekends-off.ts';
import { hiringNow } from '@applypilot/core/discovery/hiring-now.ts';
import { shiftsOf } from '@applypilot/core/discovery/shifts.ts';
import { willTrain } from '@applypilot/core/discovery/will-train.ts';
import { countsCommission, employerUnnamed, isOwnContractor, startsIfWon } from '@applypilot/core/discovery/strings-attached.ts';
import { countsStudentYears, experienceIsAPlus, extractYearsRequired, needsNoExperience, saysEntryLevel } from '@applypilot/core/discovery/normalize.ts';
import { takesNewGraduates } from '@applypilot/core/discovery/starters.ts';
import { isTemporary, workTypeOf } from '@applypilot/core/discovery/job-type.ts';
import { takesExperience } from '@applypilot/core/ranking/blockers.ts';
import { askedSkills, postingSkills } from '@applypilot/core/ranking/score.ts';
import { classifyLines } from '@applypilot/core/ranking/sections.ts';
import { SKILL_KIND } from '@applypilot/core/ranking/skills.ts';
import { abroadByName, abroadByText, foreignLetters, germanJob, offshoreStaff, inHolland, officeOnly, onlyAbroad, paidAbroad, namesPlace, placesAbroad, soundsAbroad, remoteAbroad, settleAbroad, titleAbroad, titleCityAbroad, workAbroad } from './abroad.ts';
import { payHere } from './pay-here.ts';
import { fieldBySeries } from './federal.ts';
import { fieldByText } from './field-by-text.ts';
import { fieldAtSchool, withoutSchoolYear } from './school-jobs.ts';
import type { Line } from './read-before.ts';
import { asPosted, borrowsState, citiesIn, cityAbroad, cityAlone, cityInTitle, cityInWords, known, likelyStates, onlyTownIn, townsInTitle, townToldIn, withoutPlace, withState, writtenOut } from './place.ts';
import { degreeOf, FEDERAL, FLAG, minutesFlag, OFFER, postingFlags, shortPlace, yearlyPay, type Job } from './shared.ts';

function skillsOf(raw: IndexedJob): string[] {
  // Strongest first: tools and licenses, then kinds of work in the order the posting stresses them.
  // The index keeps only the first few kinds of work (encodeIndex); the job's own file keeps all.
  const found = postingSkills(raw.title, raw.description, raw.company);
  const weight = askedSkills(raw.title, raw.description, [], raw.company, new Set(found));
  const rank = (s: string) => (SKILL_KIND.get(s) === 'practice' ? 0 : 2) + (weight.get(s) ?? 0);
  return found.sort((a, b) => rank(b) - rank(a) || (a < b ? -1 : 1));
}

/** Systems that give pay as its own field, which wins over the text: what was saved from them stands. */
const OWN_PAY = new Set<IndexedJob['ats']>(['ashby', 'hireology', 'isolved', 'lever', 'usajobs']);
/** Work that is never paid $150 an hour or half a million a year: there the number is a typo, a day's pay or a bonus. */
const PLAIN_PAY = new Set<Job['field']>(['trades', 'hospitality', 'admin']);
/**
 * Pay worth showing. "$60,000 - $960,000", "$19 - $221 an hour" and "$49,996.80 - $290,004.00" (one employer's range for
 * every job, from support to engineers) are slips or say nothing, and they would lead every list sorted by pay. The posting's own words still show on the job's page.
 */
export function sanePay(pay: Job['pay'], field: Job['field']): Job['pay'] {
  if (!pay) return null;
  if (pay.max >= pay.min * 5) return null;
  if (pay.period !== 'hour' && pay.period !== 'year') return pay;
  if (PLAIN_PAY.has(field) && pay.max > (pay.period === 'hour' ? 150 : 500_000)) return null;
  // "$475 per hour" to sell car rentals from Kingston is in Jamaican dollars.
  if (field === 'sales' && pay.period === 'hour' && pay.max > 250) return null;
  if (field === 'engineering' && pay.max > (pay.period === 'hour' ? 300 : 700_000)) return null;
  return pay;
}
/** A caregiver's "$300 /hr" is for a whole day, and a psychiatrist's "$20,000 - $25,000" is the bonus. */
const CAREGIVER = /\b(?:cna|caregivers?|home health aides?|hha|nurs(?:e|ing) (?:aide|assistant)s?|companions?)\b/i;
const DOCTOR = /^(?!.*\b(?:assistant|liaison|recruit\w*|coordinator|scheduler|relations|resident|residency|fellow\w*|scribe|part[- ]time)\b).*\b(?:psychiatrist|physician|surgeon|anesthesiologist|dentist)\b/i;
const likely = (title: string, pay: Job['pay']): Job['pay'] =>
  pay && ((pay.period === 'hour' && pay.max > 100 && CAREGIVER.test(title)) || (pay.period === 'year' && pay.max < 60_000 && DOCTOR.test(title))) ? null : pay;

/** "$1,400 - $1,800 per week", "$80 per visit": as the posting says it. */
const byOther = (raw: Pick<IndexedJob, 'title' | 'description'>): Job['pay'] => otherPay(raw.title, raw.description);

/**
 * "Compensation: $1,200 - $1,500 per week" is the board's own pay field, saved as a line of its own. A "$20/hour" further
 * down that can't add up to it in a 50-hour week is the training wage or another rate. "$75-$125 per visit" isn't by the
 * hour because the text says the same amounts again next to one.
 */
const BOARD_LINE = /^Compensation: \$[^\n]{1,60} per (?:week|day|visit|session|class)\s*$/im;
function byBoardLine(raw: Pick<IndexedJob, 'description'>, read: Job['pay']): Job['pay'] {
  const line = read?.period === 'hour' ? BOARD_LINE.exec(raw.description) : null;
  const said = line && otherPay('', line[0]);
  if (!said) return read;
  return (said.period === 'week' && read!.max * 50 < said.min) || (said.min === read!.min && said.max === read!.max) ? said : read;
}

/** "Compensation: 80k-100k" on a job in the US. */
function unsigned(raw: Pick<IndexedJob, 'description'>): IndexedJob['pay'] {
  const p = payWithoutSign(raw.description);
  return p && { min: p.min, max: p.max, period: p.period };
}

/** "Compensation: $26-429 per hour" from a slip of the finger, and "$26–$29 per hour" further down: the second one. */
function notTheTypo(text: string, pay: ReturnType<typeof parsePay>): ReturnType<typeof parsePay> {
  if (!pay || pay.max < pay.min * 5) return pay;
  const same = (line: string) => { const read = line.includes('$') ? parsePay(line) : null; return read?.min === pay.min && read.max === pay.max; };
  const again = parsePay(text.split('\n').filter((line) => !same(line)).join('\n'));
  return again && again.max < again.min * 5 && again.period === pay.period && (again.min === pay.min || again.max === pay.max) ? again : pay;
}

/** The pay the rules read today. The crawler read the whole posting, so pay it found past the saved part of the text stands. */
export function payOf(raw: Pick<IndexedJob, 'ats' | 'title' | 'description' | 'pay'>): IndexedJob['pay'] {
  if (!raw.description || (OWN_PAY.has(raw.ats) && raw.pay)) return raw.pay;
  const text = `${raw.title}\n${raw.description}`;
  const now = notTheTypo(text, parsePay(text));
  // Cut inside its range ("is $137,500 -…"): the crawler read the other end.
  const half = now && raw.pay && now.min === now.max && raw.pay.min === now.min && raw.pay.max > now.max && /\$[\d,.]+k?\s*(?:-|–|—|to)?\s*…/i.test(text);
  if (now) return half ? raw.pay : { min: now.min, max: now.max, period: now.period };
  if (!raw.pay) return null;
  const { min } = raw.pay;
  const written = [min.toLocaleString('en-US'), min.toFixed(2), String(min), ...(min % 1000 === 0 ? [`${min / 1000}k`] : [])];
  // A long posting is saved cut short, with its pay line kept after the cut but not the heading that said what it was:
  // "$17—$20 USD". The crawler read both.
  const cut = text.lastIndexOf('…\n');
  if (cut > 0 && !written.some((w) => text.slice(0, cut).toLowerCase().includes(`$${w}`))) {
    const line = text.slice(cut).toLowerCase().split('\n').find((l) => written.some((w) => l.includes(`$${w}`)));
    if (line && line.length <= 60) return raw.pay;
  }
  // The amount is in the text read here, and is no longer taken for pay.
  return written.some((w) => text.toLowerCase().includes(`$${w}`)) ? null : raw.pay;
}

/** "TX", "SC, United States": the state's name. "GA" alone may be a country, and `statesIn` knows. */
const stateInFull = (place: string): string => place.replace(/^[A-Z]{2}(?=$|, United States$)/, (code) => (statesIn(place)[0] === code ? STATE_NAMES[code]! : code));
const A_STATE = new Set(Object.values(STATE_NAMES).map((name) => name.toLowerCase()));

/**
 * One place, said once. Boards list the place and then the office's name, the state or the country ("665 Clyde Avenue,
 * Mountain View, CA" and "Mountain View, CA", "Dallas, TX" and "Dallas Division", "Denver, CO" and "HQ - US"), so one
 * job in six looked like it was in two places.
 */
function eachOnce(listed: string[], remote: boolean): string[] {
  if (listed.length < 2) return listed;
  const read = listed.map((text) => {
    const cities = citiesIn(text);
    return { text, cities, states: statesIn(text), country: countryOf([text]), plain: cities.length === 1 && shortPlace(text) === cities[0], exact: /\d[NSEW]?\.? \p{L}/u.test(text) && !/^\d{3,4}-\d{3,4}\b/.test(text), remote: /\b(?:remote|hybrid|virtual|anywhere)\b/i.test(text) };
  });
  const towns = new Set(read.flatMap((p) => p.cities));
  const states = new Set([...towns].map((c) => c.slice(-2)));
  const out = read.filter((p) => {
    // "Pecos, Texas, United States" and "PECOS", "Brooklyn Park, MN" and "Brooklyn Park" (read as Brooklyn, NY). A bare "Vancouver" beside "Vancouver, WA" may be the one in Canada, and "Washington" the state.
    if (!p.text.includes(',') && !p.remote && !A_STATE.has(p.text.toLowerCase())) {
      const fuller = read.filter((q) => q.text.toLowerCase().startsWith(`${p.text.toLowerCase()}, `));
      if (fuller.length && (p.country !== 'intl' || fuller.some((q) => q.country === 'intl'))) return false;
    }
    if (p.cities.length > 1) return true;
    if (p.cities.length === 1) {
      const same = read.filter((q) => q !== p && q.cities.length === 1 && q.cities[0] === p.cities[0]);
      // "NVNLC - North Las Vegas, NV: Losee Pkwy": the same words again behind a code.
      if (same.some((q) => !q.plain && q.text !== p.text && p.text.includes(q.text))) return false;
      if (p.exact) return true;
      return !same.some((q) => q.exact) && (p.plain ? !same.some((q) => q.plain && read.indexOf(q) < read.indexOf(p)) : !same.some((q) => q.plain));
    }
    if (!/\p{L}{2}/u.test(p.text)) return false;
    if (/^\W*(?:hybrid|on-?site|in[- ]?office)\W*$/i.test(p.text)) return false;
    if (p.remote && !remote && read.some((q) => q.country === 'us' && !q.remote && !q.cities.length && !q.states.length)) return false;
    if (p.remote) return !(/^\W*remote\W*$/i.test(p.text) && read.some((q) => q !== p && q.remote && q.text !== p.text));
    // A state or the country a town here is in.
    if (p.states.length) return !p.states.every((s) => states.has(s));
    // "United States" and then "Dragos USA": the country, and the office's name for it.
    const before = read.slice(0, read.indexOf(p));
    if (p.country === 'us' && !p.remote && before.some((q) => (JUST_US.test(q.text) || (JUST_US.test(p.text) && q.country === 'us' && !q.remote && !q.cities.length && !q.states.length)))) return false;
    if (p.country === 'us') return remote ? !read.some((q) => q !== p && q.remote && q.country === 'us') : !towns.size && !read.some((q) => q !== p && q.states.length);
    if (p.country !== 'unknown') return true;
    // Neither a town, a state nor a country: the office's or the team's own name, unless it is a town in one of these states.
    if (REGION.test(p.text) && before.some((q) => q.cities.length || q.states.length)) return false;
    if (!states.size) {
      if (remote && read.some((q) => q.remote)) return false;
      // The first is the job's own place, even when we can't place it: "Tysons", then "United States".
      if (!before.length || p.exact) return true;
      // "All of New York State" and "Empire ABA", "United States" and "National Team".
      const named = before.flatMap((q) => q.states);
      if (named.length) return named.some((s) => known(p.text, s));
      return !before.some((q) => q.country === 'us') || likelyStates(p.text).length > 0;
    }
    const here = [...states].map((s) => `${p.text}, ${s}`);
    return !here.some((c) => towns.has(c)) && [...states].some((s) => known(p.text, s));
  });
  // A job that is not remote is where its town is: "Dearborn, MI" before "Remote (United States)", not behind it as "+1".
  if (!remote) out.sort((a, b) => Number(a.remote && !a.cities.length) - Number(b.remote && !b.cities.length));
  return out.length ? out.map((p) => p.text) : listed;
}

/** Where a job is, as its page and its row both say it: towns with their state, and none of a board's stand-ins. */
export function placesShown(posting: IndexedJob): string[] {
  const places = eachOnce(placesRead(posting), posting.workplace === 'remote');
  if (posting.workplace !== 'onsite' || places.length < 2 || !places.some((p) => A_REMOTE_PLACE.test(p))) return places;
  // "Reston, VA" and "Remote (United States)" on a posting that says "fully on-site, no remote option available", or on a painter's, whose board means "no office".
  const towns = places.filter((p) => !A_REMOTE_PLACE.test(p));
  const { title, description } = posting;
  return towns.length && (isHandsOn(title, description) || outThere(title) || boundToPlace(title, description) || settleWorkplace(title, description, 'remote') === 'onsite') ? towns : places;
}
const A_REMOTE_PLACE = /^\W*(?:(?:united states|us|usa)\W+)?(?:fully )?remote(?: (?:location|office))?(?:\W+(?:united states|us|usa|north america))*\W*$/i;

/** "California City, California" on a remote job: the board's form asked for a city, and the recruiter meant the state. */
const STATE_AS_CITY = /^(Ohio|California|Colorado|Florida|Texas|Illinois|Arizona|Virginia) City, (?:\1|[A-Z]{2})(?=, United States$|$)/;

/** A part of a state or of the country, as an office list names it beside the job's own town. */
const REGION = /^(?:(?:north|south|mid)?-?(?:north|south|east|west|central|midwest|northeast|northwest|southeast|southwest|atlantic)(?:ern)?)(?: region)?$/i;
/** The country and nothing else. */
const JUST_US = /^(?:the )?(?:united states(?: of america)?|usa?)$/i;

/** "Territory Manager - Tacoma, WA" under "Remote (United States)": done from a home in that town, not from anywhere. */
function homeInTitle({ title, locations }: Pick<IndexedJob, 'title' | 'locations'>): LivesIn | null {
  const towns = townsInTitle(title);
  return towns.length && towns.length <= 3 && countryOf(locations) !== 'intl' && countryOf(locations) !== 'mixed' ? { states: [...new Set(towns.map((t) => t.slice(-2)))].sort(), towns } : null;
}

/** Where a remote job's own text says one has to live, or its title. Asked only of work that is remote. */
const livesIn = (posting: IndexedJob): LivesIn | null => (posting.workplace === 'remote' && settleWorkplace(posting.title, posting.description, 'remote') === 'remote' ? (mustLiveIn(posting.description) ?? homeInTitle(posting) ?? openElsewhere(posting.description)) : null);
const namesState = (locations: readonly string[]): boolean => locations.some((l) => statesIn(l).length > 0);

/** "Millwright Foreman - Iowa", "Primary Care Physician: Mercer County, NJ". */
const STATE_AT_END = new RegExp(String.raw`(?:,\s*([A-Z]{2})|\s[-–|]\s*(${Object.values(STATE_NAMES).join('|')}))$`);

/** Where hands-on work a board calls remote is done: the towns it lists, or else the one its title ends with ("Certified Caregiver | Greater Orlando"). */
function handsOnAt(p: IndexedJob): string[] | null {
  const listed = handsOnPlaces(p.title, p.description, p.locations);
  if (listed || namesState(p.locations) || countryOf(p.locations) === 'intl' || (!isHandsOn(p.title, p.description) && !boundToPlace(p.title, p.description) && !bodyWork(p.title, p.description))) return listed;
  const title = tidyTitle(p.title).replace(/\bGreater (?=\p{Lu})/u, '');
  const town = cityInTitle(title) || cityInWords(title) || cityAlone(title);
  const towns = town ? [] : townsInTitle(title);
  if (town) return [town];
  if (towns.length && towns.length <= 3) return towns;
  // A field technician or a deckhand sent all over the country: no town, and no work from home either.
  if ((!outThere(p.title) && !neverSaysRemote(p.description)) || countryOf(p.locations) !== 'us') return null;
  // "Orchard Park", "Buffalo": towns listed without their state are found on the map later.
  const near = p.locations.filter((l) => /^(?!.*\bremote\b).+, (?:united states|usa?)$/i.test(l) && !STATE_NAMES[l.split(',')[0]!.trim()]);
  if (near.length) return near;
  const inTitle = STATE_AT_END.exec(title);
  const named = inTitle && (inTitle[1] ? STATE_NAMES[inTitle[1]] : inTitle[2]);
  if (named) return [`${named}, United States`];
  const state = p.locations.flatMap((l) => (STATE_NAMES[l.trim()] ? [`${STATE_NAMES[l.trim()]}, United States`] : []));
  return state.length ? state : ['United States'];
}

/** "Carolina, PR" is a place of its own, though it is in no state. */
const ISLANDS = /\b(?:PR|VI|GU|MP|AS|Puerto Rico|Guam|Virgin Islands|Saipan|Samoa)\b/;

/** What our readers of these boards add after a remote job's own places ("New Jersey", then "Remote (US)"): the mark, no second place. */
const REMOTE_MARK = /^Remote \([^()]+\)$/;
/** Ashby names the place and gives an address: for one called only "Remote", the address is the head office's. */
const NAMED_REMOTE = /^(?:fully )?remote, [^,]+, (?:united states|usa?)$/i;
const JUST_REMOTE = /^remote(?: \(united states\))?$/i;
function remotePlaces({ ats, locations }: Pick<IndexedJob, 'ats' | 'locations'>): string[] {
  if (ats === 'greenhouse') return locations;
  const own = ats === 'ashby' ? locations.map((l) => (NAMED_REMOTE.test(l) ? 'Remote (United States)' : l)) : locations;
  return own.length > 1 && REMOTE_MARK.test(own.at(-1)!) && own.slice(0, -1).some((l) => statesIn(l).length || citiesIn(l).length) ? own.slice(0, -1) : own;
}

function placesRead(posting: IndexedJob): string[] {
  const towns = posting.workplace === 'remote' ? handsOnAt(posting) : null;
  // "Munroe Falls, Ohio, United States" and "Munroe Falls, OH" are one place.
  const listed = [...new Map((towns ?? (posting.workplace === 'remote' ? remotePlaces(posting) : posting.locations)).flatMap(placesIn).map((l) => (posting.workplace === 'remote' && !towns ? l.replace(STATE_AS_CITY, '$1') : l)).map((l) => withState(l, posting.description)).map(stateInFull).map((l) => [shortPlace(l), l])).values()];
  // A remote job's title names a territory, not where the work is.
  if (posting.workplace === 'remote' && !towns) {
    const only = namesState(listed) || countryOf(listed) === 'intl' ? null : livesIn(posting);
    if (only) return placesToLive(only);
    // The head office's town on "telecommute from anywhere within the U.S.".
    if (listed.some((l) => statesIn(l).length) && countryOf(listed) === 'us' && !livesIn(posting) && openAcrossUS(posting.title, posting.description, listed)) return ['Remote (United States)'];
    // "Illinois" on "Sales Specialist - Chicago, IL".
    const home = listed.length < 3 && countryOf(listed) === 'us' && !listed.some((l) => citiesIn(l).length) ? homeInTitle(posting) : null;
    if (home && home.states.every((s) => listed.flatMap(statesIn).includes(s))) return home.towns;
    // "United States" and "Remote" are one answer in two boxes.
    return listed.some((l) => JUST_US.test(l)) && listed.some((l) => JUST_REMOTE.test(l)) ? ['Remote (United States)', ...listed.filter((l) => !JUST_US.test(l) && !JUST_REMOTE.test(l))] : listed;
  }
  if (countryOf(listed) === 'intl') return listed;
  // "Water/WW" and "City Hall" at The City of Fort Worth: its departments, all in that town.
  const seat = countryOf(listed) === 'unknown' ? /^(?:the )?(?:city|town|village) of (\p{L}[\p{L} .'’-]*)$/iu.exec(posting.company)?.[1] : undefined;
  const states = seat ? likelyStates(seat) : [];
  if (states.length === 1) return [`${seat}, ${states[0]}`];
  if (listed.some((l) => citiesIn(l).length)) return asPosted(listed, posting.title, posting.description);
  const title = tidyTitle(posting.title);
  // "Join Our Team in Willingboro, NJ: Part Time Technician" under "All of New York State": the title names the town.
  const inWords = listed.length < 3 ? cityInWords(posting.title) : '';
  if (inWords) return [inWords];
  // "United States" or "Texas" on a job titled "Field Rep - Tulsa, OK".
  const inTitle = listed.length < 3 ? cityInTitle(title) || (listed.length === 1 && JUST_US.test(listed[0]!) ? cityAlone(title) : '') : '';
  if (inTitle) return statesIn(listed.join('; ')).some((s) => !inTitle.endsWith(s)) ? listed : [inTitle];
  // "Ohio" on "Store Manager - Toledo, OH Store", "Federal Services Division" on "Security Officer Honolulu, HI (Nights)".
  const anywhere = listed.length < 3 ? townsInTitle(title) : [];
  const theirs = listed.flatMap(statesIn);
  if (anywhere.length && anywhere.length <= 5 && anywhere.every((t) => !theirs.length || theirs.includes(t.slice(-2)))) return anywhere;
  // "West Park Bilingual Academy": a name, and the text says which town it is in.
  const town = listed.length === 1 && countryOf(listed) === 'unknown' && namesPlace(listed) && !cityAbroad(listed[0]!) ? onlyTownIn(posting.description) : '';
  if (town) return [`${listed[0]}, ${town}`];
  // "South Carolina" or "United States", and the text says "join our Emergency Department team in Florence, SC".
  const told = listed.length === 1 && countryOf(listed) === 'us' && !ISLANDS.test(listed[0]!) ? townToldIn(posting.title, posting.description, statesIn(listed[0]!)) : '';
  if (told) return [told];
  const line = listed.every((l) => countryOf([l]) !== 'intl' && !citiesIn(l).length && !ISLANDS.test(l)) ? townsOnLine(posting.description) : [];
  return line.length && line.every((t) => !theirs.length || theirs.includes(t.slice(-2))) ? line : listed;
}

/** "Entry-Level Auto Technician" listed with "Experienced Technician (min 5 years)": the second line is another job. */
/** Work where "experience is a plus, but not required" means a beginner can have it. In other work a degree or years are taken for granted. */
const LEARNED_ON_THE_JOB: ReadonlySet<Field> = new Set(['hospitality', 'trades', 'support', 'healthcare', 'admin']);
const NEEDS_LICENSE = /\b(?:nurse|rn|lpn|lvn|np|pa|aprn|pmhnp|crna|physicians?|doctor|dentist|dental hygienist|therapists?|pathologist|psycholog\w+|psychiatr\w+|pharmacists?|social worker|msw|lcsw|clinician|counselor|bcba|dietitian|sonographer|technologist|surgical|licensed|certified|cna|cma|emt|paramedic|journeyman|electrician|plumber|welder|mechanic|cdl|experienced|assistant manager|supervisor|coordinator)\b/i;
/** "Must have prior housekeeping experience", "Previous cleaning experience required": no years named, but no first job either. */
const WANTS_SOME = /\bmust have (?:prior|previous|minimal|some) [^.\n]{0,40}\bexperience\b|\b(?:prior|previous) [^.\n]{0,40}\bexperience (?:is )?(?:required|necessary|a must)\b/i;
const FIRST_JOB = /\bentry[- ]level\b|\bapprentice\b|\btrainee\b/i;
const HIGHER_RUNG = /^[^\p{L}\n]*(?:experienced|senior|master|lead|journey\w*)\s[^\n]*$/gimu;
/** The years the rules read today. The crawler read the whole posting, so for a text cut to length its reading stands. */
export function yearsOf(raw: Pick<IndexedJob, 'title' | 'description' | 'yearsMin'>): number | null {
  if (!raw.description) return raw.yearsMin;
  const said = yearsSaid(raw);
  // "The firm's 15 years", "6 years of school": nobody asks an intern for five years of work. SkillBridge is for people leaving the military.
  if (said !== null && said >= 5 && AN_INTERN.test(raw.title)) return null;
  // "No experience? No problem! We will train you" beside "minimum one year work experience" for one of its forms.
  return said !== null && said > 0 && said <= 3 && (NONE_NEEDED.test(raw.title) || TRAINS_ANYONE.test(raw.description)) ? null : said;
}
const AN_INTERN = /^(?!.*skill ?bridge).*\b(?:intern|internship|co-?op|extern|externship)\b(?!.*\b(?:manager|coordinator|recruiter|supervisor|director)\b)/i;
const NONE_NEEDED = /\bno (?:prior |previous )?experience\b(?: (?:is )?(?:needed|required|necessary))?/i;
/** The plainest ways of saying that beginners are welcome. */
const TRAINS_ANYONE = /\bno (?:prior |previous )?experience(?: (?:is )?(?:needed|required|necessary))?\W{1,5}(?:no problem|(?:we|we['’]ll|we will|will)(?: provide)? train)/i;
function yearsSaid(raw: Pick<IndexedJob, 'title' | 'description' | 'yearsMin'>): number | null {
  if (FIRST_JOB.test(raw.title) && (raw.yearsMin ?? 0) >= 3) return extractYearsRequired(raw.description.replace(HIGHER_RUNG, ''));
  const now = extractYearsRequired(raw.description);
  return /…(?:\n|$)/.test(raw.description) ? (raw.yearsMin ?? now) : now;
}

/** Recruiters whose every posting is for a startup it doesn't name: "Join an early-stage AI team building software". */
const MATCHMAKERS = new Set(['Clera', 'True Talent Solutions Partners', 'Kimmel & Associates', 'Altius Search Group']);

/** A "Community Manager" of an apartment community, not of an online one. */
const HOMES = /\b(?:apartments?|residents?|residential|leasing|tenants?|HOA|homeowners?|property (?:management|services)|real estate)\b/i;
const runsHomes = (raw: Pick<IndexedJob, 'title' | 'company' | 'description'>): boolean =>
  /^\W*(?:senior |sr\.? )?community manager\b/i.test(raw.title) && [raw.title, raw.company, raw.description].some((s) => HOMES.test(s));

/** "Automation Engineer" says nothing of what is automated: machines on a plant's floor, unless the text is about software. */
function automates(raw: Pick<IndexedJob, 'title' | 'description'>): Job['field'] | null {
  if (!/\bautomation engineers?\b/i.test(raw.title) || fieldOf(raw.title) !== 'qa' || /\b(?:qa|test\w*|quality|sdet)\b/i.test(raw.title)) return null;
  if (!raw.description || /\bPLCs?\b|\bSCADA\b|\bHMIs?\b|\bservos?\b/.test(raw.description)) return 'engineering';
  return /\btest (?:automation|cases?|plans?|suites?|frameworks?)\b|\bautomated tests?\b|\bselenium\b|\bplaywright\b|\bcypress\b/i.test(raw.description) ? null : 'software';
}

/** At this bank an "Associate" is the rank after three years as an analyst. "Analyst / Associate" takes both. */
const BANK_ASSOCIATE = /^(?!.*\banalyst\b).*\bassociate\b/i;

export function toJob(crawled: IndexedJob, day: string): Job {
  // "Work From Home", "Virtual" and "Distributed" as the place, on a board that has no field for remote work.
  // Greenhouse sends the job's own place first: "Distributed", with the sales territory's office behind it.
  const fromHome = (l: string) => FROM_HOME.test(l.trim());
  const posting = crawled.workplace === 'onsite' && crawled.locations.length > 0 && (crawled.locations.every(fromHome) || (crawled.ats === 'greenhouse' && fromHome(crawled.locations[0]!)) || remoteByText(crawled.title, crawled.description, crawled.locations)) ? { ...crawled, workplace: 'remote' as const } : crawled;
  const raw: IndexedJob = { ...posting, yearsMin: yearsOf(posting), ...(posting.workplace === 'remote' && handsOnAt(posting) ? { workplace: 'onsite' as const } : {}) };
  // Classification and skills are re-read at build time, so rule fixes and new skills reach every job tonight,
  // not when its board is next read.
  const title = withoutPastYear(tidyTitle(raw.title), day);
  const locations = placesShown(posting);
  const stated = livesIn(raw);
  // "Remote (Texas)" that is closed to Californians is a job in Texas, not in 50 states.
  // A job in London under "for US-based roles we hire in these states" stays in London: that line is about other jobs.
  const only = (stated?.byName && namesState(locations)) || countryOf(raw.locations) === 'intl' ? null : stated;
  const named = only && !namesState(locations) ? 'us' : countryOf(locations);
  const country = (named === 'unknown' && (placesAbroad(raw) || soundsAbroad(raw) || abroadByText(locations, raw.description) || paidAbroad(raw.title, locations, raw.description) || abroadByName(raw) || foreignLetters(raw) || titleAbroad(raw) || onlyAbroad(raw.description) || offshoreStaff(raw))) || ((raw.workplace === 'remote' || named === 'unknown') && named !== 'intl' && !only && hiresOnlyAbroad(raw.description)) || (named === 'mixed' && officeOnly(raw)) || (raw.workplace === 'remote' && named !== 'intl' && !namesState(locations) && !only && mustLiveAbroad(raw.description)) || (named !== 'intl' && (inHolland(raw.locations) || (!namesState(locations) && foreignLetters(raw)) || germanJob(raw) || remoteAbroad(raw.title, locations) || workAbroad(raw.title) || titleCityAbroad(raw))) ? 'intl' : named;
  // Pay is parsed as US dollars only, so a "$" amount on a job abroad is likely pesos or rupees: show none.
  const listed = [...new Set(locations.flatMap(statesIn))].sort();
  // "Remote in 18 states only": the row counts them, and the filters need to know which.
  const states = listed.length ? listed : (only?.states ?? []);
  const field = runsHomes(raw) ? 'operations' : automates(raw) ?? fieldAtSchool(raw, fieldBySeries(raw, fieldByText(raw, fieldOf(raw.title))));
  const read = country === 'intl' ? null : (likely(raw.title, sanePay(byBoardLine(raw, payOf(raw)), field)) ?? (country === 'us' ? sanePay(unsigned(raw), field) : null) ?? byOther(raw) ?? (country === 'us' ? (hourlyInTitle(raw.title) ?? yearlyInTitle(raw.title)) : null));
  // "Home Health Aide | Per Visit" on a board whose only field is by the hour.
  const here = read && !OWN_PAY.has(raw.ats) ? payHere(raw.description, read, states, locations) : read;
  const said = here?.period === 'hour' && /\bper visit\b/i.test(raw.title) ? { ...here, period: 'visit' as const } : here;
  const j = { ...raw, locations, states, country, pay: said, field, level: levelOf(raw.title) };
  // A job in the US and abroad leads with its US location, since the site lists US + remote by default.
  // "Baytown: Garth Rd; Houston, TX" leads with the place a reader can find.
  const lead = j.country === 'us' && raw.workplace !== 'remote' && j.locations.length > 1 && countryOf(j.locations.slice(0, 1)) === 'unknown' ? j.locations.find((l) => statesIn(l).length > 0) : undefined;
  const saidPlace = lead ?? (j.country === 'mixed' ? (j.locations.find((l) => statesIn(l).length > 0) ?? j.locations.find((l) => countryOf([l]) === 'us')) : undefined) ?? j.locations[0] ?? '';
  const place = citiesIn(saidPlace)[0] ?? '';
  const location = writtenOut(saidPlace, place);
  const otherPlaces = [...new Set(j.locations.flatMap(citiesIn).filter((x) => x !== place && !borrowsState(x)))];
  // A senior title that waives one kind of experience ("no crypto experience required") still wants plenty of another.
  const noExperience = j.level !== 'senior' && j.level !== 'lead' && (needsNoExperience(j.description, j.yearsMin) || (j.yearsMin === null && LEARNED_ON_THE_JOB.has(field) && !NEEDS_LICENSE.test(raw.title) && experienceIsAPlus(j.description)));
  const entry = noExperience || ((j.yearsMin ?? 0) <= 2 && (Boolean(raw.starter) || saysEntryLevel(j.description))) || ((j.yearsMin ?? 0) <= 1 && takesNewGraduates(raw.title, j.description)) || (j.yearsMin !== null && j.yearsMin <= 2 && !/\b(?:ii|2)\b/i.test(raw.title) && countsStudentYears(j.description));
  // No description (BambooHR, Breezy HR, Workday): say so, so the site never pretends it read the posting.
  const flags = postingFlags(withoutSchoolYear(j)) | (raw.told === 'onsite' ? FLAG.onsite : 0) | (tellsNothing(j.description) ? FLAG.noText : 0) | (noExperience ? FLAG.noExperience : 0) | (NO_ACCOUNT.has(j.ats) ? FLAG.quickApply : 0) | (j.form ? minutesFlag(applyMinutes(j.form)) : 0);
  const edge = j.pay && payEdge(`${raw.title}\n${raw.description}`, j.pay);
  const edgeFlag = edge === 'most' ? FLAG.payMost : edge === 'least' ? FLAG.payLeast : 0;
  // Nothing says it: the site says the type isn't stated.
  const type = workTypeOf(raw.title, raw.workType, withoutSchoolYear(j));
  const shifts = shiftsOf(raw.title, raw.description);
  const typeFlags =
    (type ? (type.part ? FLAG.partTime : 0) | (type.full ? FLAG.fullTime : 0) | (type.contract ? FLAG.contract : 0) : 0) |
    (isTemporary(raw.title) || isOwnContractor(raw.title, raw.description) ? FLAG.contract : 0) |
    (startsIfWon(raw.title, raw.description) ? FLAG.ifWon : 0) |
    (employerUnnamed(raw.title, raw.description) || MATCHMAKERS.has(raw.company) ? FLAG.unnamed : 0) |
    (paysOnlyCommission(raw.title, raw.description) ? FLAG.commission : j.pay && countsCommission(raw.description, j.pay, raw.title) ? FLAG.notAllBase : 0) |
    (only && states.length && states.every((s) => only.states.includes(s)) ? FLAG.livesThere : 0) |
    (scamSign(raw.title, raw.description) ? FLAG.checkFirst : 0) |
    (willTrain(raw.title, raw.description, { yearsMin: j.yearsMin, degree: (degreeOf({ flags }) ?? 0) > 0 }) ? FLAG.willTrain : 0) |
    (shifts.night ? FLAG.nights : 0) |
    (shifts.weekend ? FLAG.weekends : 0) |
    (hiringNow(raw.title, raw.description) ? FLAG.hiringNow : 0);
  const partTime = type !== null && type.part && !type.full;
  const offers = (offersHealth(raw.description, partTime) ? OFFER.health : 0) | (offersRetirement(raw.description, partTime) ? OFFER.retirement : 0) | (considersRecord(raw.description, states) ? OFFER.record : 0) | (!shifts.weekend && weekendsOff(raw.title, raw.description) ? OFFER.weekendsoff : 0) | (/\bexperience\b/i.test(raw.description) && /\b(?:degree|bachelor|associate|BS|BA)/i.test(raw.description) && takesExperience(classifyLines(raw.description)) ? OFFER.experience : 0) | (raw.ats === 'usajobs' ? FEDERAL : 0);
  return {
    id: j.id,
    // "DIRECTOR DISTRIBUTION - Jacksonville, FL" is all capitals once its town is gone.
    title: calmCaps(withoutPlace(withoutRate(title, j.pay), otherPlaces.length ? '' : place)),
    company: j.company,
    location,
    moreLocations: Math.max(0, j.locations.length - 1),
    states: j.states,
    country: j.country,
    workplace: settleWorkplace(raw.title, j.description, j.workplace),
    field: j.field,
    level: BANK_ASSOCIATE.test(raw.title) && raw.company === 'Goldman Sachs' ? 'mid' : levelFor(raw.title, j.yearsMin ?? (WANTS_SOME.test(j.description) ? 1 : null), entry, j.pay && edge !== 'most' ? yearlyPay({ ...j.pay, max: j.pay.min }) : 0),
    pay: j.pay,
    posted: postedDay(raw, day) ?? '',
    skills: skillsOf(raw),
    yearsMin: j.yearsMin,
    place,
    otherPlaces,
    firstSeen: j.firstSeen,
    ...(offers ? { offers } : {}),
    ...(flags | typeFlags | edgeFlag ? { flags: flags | typeFlags | edgeFlag } : {}),
  };
}

/**
 * Job systems whose application form opens from the posting, with no account to create first. Left out: Workday and
 * iSolved and AppliTrack (an account), Oracle (an emailed code), and Hireology, Paylocity and SmartRecruiters (long or varying).
 */
const NO_ACCOUNT = new Set<IndexedJob['ats']>(['greenhouse', 'lever', 'ashby', 'workable', 'recruitee', 'bamboohr', 'breezy', 'personio', 'gem', 'teamtailor', 'jazzhr']);

/** Jobs handed to a worker at a time: few enough that only a small part of the postings is copied at once. */
const BATCH = 1_000;

/** Some places are only settled once the employer's other jobs are read. */
const settled = (jobs: Job[], raws: IndexedJob[]): Job[] => {
  settleAbroad(jobs, raws);
  return jobs;
};

/** A posting without the day it was last seen on its board: that changes with every crawl, and nothing read here depends on it. */
const asRead = ({ lastSeen: _, ...rest }: IndexedJob) => rest as IndexedJob;

interface Batch {
  jobs: Job[];
  /** Every place of each job, as its page shows them (`placesShown`). */
  places: string[][];
  /** For the next build, where asked: each job's line, or null when `before` still holds. */
  lines: Array<Line | null>;
}

/** Out of a batch of 1,000. */
const MOST_ODD = 10;
/** A posting our rules stumble over is listed by its title and employer alone: one odd posting must not keep the whole site from going up. */
function readOne(raw: IndexedJob, day: string, stumbled: string[]): { job: Job; places: string[] } {
  try {
    return { job: toJob(raw, day), places: placesShown(raw) };
  } catch (e) {
    // Many at once is a fault of ours, not an odd posting: better yesterday's site than one with its facts gone.
    if (stumbled.push(raw.id) > MOST_ODD) throw e;
    console.log(`::warning::${raw.id} could not be read (${raw.board}): ${e instanceof Error ? e.message : String(e)}`);
    const bare = { ...raw, locations: [], description: '' };
    return { job: toJob(bare, day), places: placesShown(bare) };
  }
}

/** Runs in a worker. `before` holds what an earlier build read from these postings; without it nothing is kept for the next. */
export function readBatch(raws: IndexedJob[], day: string, before?: Array<Line | undefined>): Batch {
  const batch: Batch = { jobs: [], places: [], lines: [] };
  const stumbled: string[] = [];
  raws.forEach((posting, i) => {
    const raw = asRead(posting);
    const hash = before && createHash('sha1').update(JSON.stringify(raw)).digest('base64');
    const known = before?.[i];
    if (known && known[0] === hash) {
      // The one fact that depends on today: a posting's date counts once the day has come.
      const { job, places } = JSON.parse(known[1]) as { job: Job; places: string[] };
      batch.jobs.push({ ...job, posted: postedDay(raw, day) ?? '' });
      batch.places.push(places);
      batch.lines.push(null);
      return;
    }
    const { job, places } = readOne(raw, day, stumbled);
    batch.jobs.push(job);
    batch.places.push(places);
    if (hash) batch.lines.push([hash, JSON.stringify({ job, places })]);
  });
  return batch;
}

/**
 * `toJob` for every posting, in the same order. Short lists are read here: starting workers takes longer than that.
 * `before` holds the lines an earlier build kept (read-before.ts); it is brought up to date with this one's.
 * `places` is filled with every place of each job, by its id.
 */
export async function toJobs(raws: IndexedJob[], day: string, workers = raws.length < 5 * BATCH ? 0 : availableParallelism(), { before, places }: { before?: Map<string, Line> | undefined; places?: Map<string, string[]> } = {}): Promise<Job[]> {
  const part = (n: number, size = BATCH): Parameters<typeof readBatch> => {
    const some = raws.slice(n * size, (n + 1) * size);
    return [some, day, before && some.map((r) => before.get(r.id))];
  };
  const batches = workers < 2 ? [readBatch(...part(0, raws.length))] : await inThreads<Parameters<typeof readBatch>, Batch>(new URL('./to-job.worker.ts', import.meta.url), Math.ceil(raws.length / BATCH), (n) => part(n), workers);
  const jobs = batches.flatMap((b) => b.jobs);
  if (places) for (const [i, shown] of batches.flatMap((b) => b.places).entries()) places.set(raws[i]!.id, shown);
  if (before) {
    const lines = batches.flatMap((b) => b.lines);
    const now = raws.map((r, i) => [r.id, lines[i] ?? before.get(r.id)!] as const);
    before.clear();
    for (const [id, line] of now) before.set(id, line);
  }
  return settled(jobs, raws);
}
