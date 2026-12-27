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

/** What only a US employer offers or asks for, whatever else the posting talks about. */
const US_WORK = /\b401\s?\(?k\)?|\bW-?2\b|\bE-Verify\b|\bMedica(?:re|id)\b|\bFLSA\b|\bFMLA\b|\bUSD\b|(?:^|\W)US\$/;
const DOLLARS = /(?<![A-Z]\s?|[A-Z]{2})\$\s?\d/;
/** Pay in another country's money: "£35,000", "CAD 98,000", "8000 PLN". A company's "€2bn" is not pay. */
const OTHER_MONEY =
  /(?:[£€₹]|(?<![A-Za-z])(?:CA|C|A|AU|NZ|HK|S|R)\$|\b(?:EUR|GBP|PLN|CAD|AUD|INR|CHF|SEK|NOK|DKK|BRL|MXN|SGD))\s?\d[\d.,]*(?![\d.,]|\s?(?:[mb]n?\b|million|billion|[+]))|\b\d[\d.,]*\s?(?:€|£|zł|(?:EUR|GBP|PLN|CAD|AUD|INR|CHF|SEK|NOK|DKK|BRL|MXN|SGD)\b)/;
/** "$115,000 - $130,000 AUD per year" is no pay in US dollars. */
const THEIR_DOLLARS = /\$\s?\d[\d,.]*k?(?:\s*(?:-|–|—|to)\s*\$?\s?\d[\d,.]*k?)?\s?(?:AUD|CAD|NZD|SGD|HKD)\b/gi;
/** A place that doesn't say its country, over a posting that pays in another country's money and never in dollars. */
export const paidAbroad = (title: string, locations: readonly string[], text: string): boolean =>
  OTHER_MONEY.test(text) && !namesUs(title) && !STATE.test(title) && !DOLLARS.test(text.replace(THEIR_DOLLARS, ' ')) && !US_WORK.test(text) && (namesPlace(locations) || !namesUs(text));

const THE_US = String.raw`(?:United States|USA?\b|U\.S\.)`;
/** "In select locations (including Seattle WA and the San Francisco Bay Area CA) ... $154,000—$243,600 CAD": Canada's dollars. */
const NOT_THEIRS = String.raw`(?![^\n]{0,24}\b(?:CAD|AUD|NZD|SGD|MXN)\b)`;
/** The posting itself takes people in the US: where they may live, or what it pays there. */
const OPEN_TO_US = new RegExp(
  String.raw`\b(?:based|located|resid\w+|live|living|authori[sz]ed to work|eligible to work|candidates?|applicants?|remote(?:ly)?|position|role|hiring|anywhere)\b[^.\n]{0,50}\b(?:in|within|from|across|throughout)\s[^.\n]{0,40}\b${THE_US}` +
    String.raw`|\$\s?\d{2,3}(?:,\d{3}|k)[^\n]{0,40}\bUSD\b|\bUSD\s?\$?\d{2}|(?:^|\W)US\$?\s?:?\s?\$\s?\d{2}|\b${THE_US}[^\n]{0,60}\$\s?\d{2,3}(?:,\d{3}|k)${NOT_THEIRS}|\b(?:New York|California|Colorado|San Francisco|Washington|Illinois)\b[^\n]{0,80}\$\s?\d{2,3}(?:,\d{3}|k)${NOT_THEIRS}`,
  'm',
);
/** "Georgia" beside "Poland" and "Ukraine" is the country, and "Remote, Oregon" is how one board writes "OR". */
const NOT_THE_STATE = /^(?:remote\W*)?georgia\W*$|^remote, (?:oregon|or), united states$/i;
/** Places that write their own money with a bare "$". Anywhere else "a salary of $130,000" is US pay. */
const OWN_DOLLARS = /\b(?:canada|canadian|ontario|quebec|toronto|montr[eé]al|vancouver|ottawa|calgary|alberta|british columbia|manitoba|new brunswick|nova scotia|mexico|m[eé]xico|australia|sydney|melbourne|new zealand|singapore|hong kong|latam|latin america|colombia|chile|argentina|uruguay|brazil)\b/i;
const DOLLAR_SALARY = /\b(?:salary|compensation|pay|range|OTE|base)\b[^\n]{0,60}\$\s?\d{2,3}(?:,\d{3}|k)/i;
const NEXT_TO_US = /\b(?:canada|ontario|quebec|toronto|mexico)\b/i;

/**
 * Greenhouse sends the job's own place first and then every office the job is filed under, so "Remote - Chile" with
 * "US" behind it is a job in Chile. It stays on the US list when the posting takes people here or pays in US dollars.
 */
export function officeOnly(raw: Pick<IndexedJob, 'ats' | 'title' | 'locations' | 'description'>): boolean {
  const own = raw.locations[0] ?? '';
  const here = raw.locations.filter((l) => countryOf([l]) === 'us');
  const ownAbroad = raw.ats === 'greenhouse' && countryOf([own]) === 'intl' && !namesUs(raw.title);
  // "Kouvola, Finland" with "Kouvola, Finland - DC" behind it, "Cairo, Egypt (US Operations)": the same place again, read as a US one.
  if (ownAbroad && here.length > 0 && here.every((l) => l.toLowerCase().startsWith(own.toLowerCase()))) return true;
  // "Senior Software Developer - Canada", "Support Engineer (UK)" or "Location: Lesser, Poland, Krakow" over a US employer's fine print.
  if (ownAbroad && !here.some((l) => own.toLowerCase().includes(l.split(',')[0]!.trim().toLowerCase())) && (titleEndsAbroad(raw.title) || raw.description.toLowerCase().includes(`location: ${own.toLowerCase()}`))) return true;
  if (OPEN_TO_US.test(raw.description) || US_WORK.test(raw.description.replace(/\bUSD\b|US\$/g, '')) || namesUs(raw.title)) return false;
  const elsewhere = raw.locations.filter((l) => countryOf([l]) === 'intl');
  if (elsewhere.some((l) => !NEXT_TO_US.test(l)) && here.every((l) => NOT_THE_STATE.test(l))) return true;
  if (!OWN_DOLLARS.test(own) && DOLLAR_SALARY.test(raw.description)) return false;
  // "Mexico, San Francisco" with the office "San Francisco": both are the job's own.
  return raw.ats === 'greenhouse' && countryOf([own]) === 'intl' && !here.some((l) => own.toLowerCase().includes(l.split(',')[0]!.trim().toLowerCase()));
}

/** Pay in plain dollars, a US state or what only US employers offer: the job itself is here, not just the company. */
const worksInUs = (text: string): boolean => US_WORK.test(text) || STATE.test(text) || DOLLARS.test(text);
export const saysUs = (text: string): boolean => namesUs(text) || US_ONLY.test(text) || STATE.test(text);

/** A posting whose places don't say the country is abroad by its own words: another language, or money and terms from elsewhere. */
export function abroadByText(locations: readonly string[], description: string): boolean {
  if (saysUs(description) || !description) return false;
  if (!isEnglish(description)) return true;
  return namesPlace(locations) && ELSEWHERE.test(description);
}

/** Spelling, money, terms of work and countries a job here has no reason to name again and again. "New England" is six of our states. */
const THEIR_WORDS =
  /£\s?\d|\borganis(?:e|ed|es|ing|ation|ations|ational)\b|\bprogrammes?\b|\bannual leave\b|\bbank holidays?\b|\bper annum\b|\bright to work\b|\bsuperannuation\b|\bNHS\b|\bUK\b|\bUnited Kingdom\b|(?<!\bNew )\bEngland\b|\bScotland\b|(?<!\bNew South )\bWales\b|\bIreland\b|\bAustralian?\b|\bNew Zealand\b|\bCanad(?:a|ian)\b|\bBermudan?\b|\bBarbados\b/g;
const OUR_WORDS = new RegExp(`${STATE.source}|\\bUnited States\\b|\\bU\\.?S\\.?A?\\b(?!\\$)|\\bAmerican?\\b`, 'g');
const TERMS_THERE = /\bannual leave\b|\bbank holidays?\b|\bper annum\b/;
/**
 * "Manchester", "Westport" or "Wellington" over a text in British spelling that never or hardly speaks of the US. A job
 * that says only "Remote" needs more: terms of work nobody has here, and not one word of ours.
 */
export function soundsAbroad(raw: Pick<IndexedJob, 'title' | 'locations' | 'description' | 'workplace'>): boolean {
  const text = raw.description;
  if (US_WORK.test(text) || namesUs(raw.title) || STATE.test(raw.title)) return false;
  const theirs = text.match(THEIR_WORDS)?.length ?? 0;
  if (!theirs) return false;
  const ours = text.match(OUR_WORDS)?.length ?? 0;
  if (raw.workplace === 'remote' || !namesPlace(raw.locations) || raw.locations.some((l) => /\btour\b|\bAMER\b/i.test(l))) return !ours && TERMS_THERE.test(text) && !saysUs(text);
  return !ours || (theirs >= 3 && theirs >= ours * 3);
}

/** A title that says where its people are: "Software Engineer (LatAm Only)", "Provider Specialist (Mexico)", "Principal Data Engineer - Canada". */
const TITLE_ENDS = /(?:[-–—|,:(]\s*)([\p{L}][\p{L}.'’& ]{2,40}?)\s*\)?\s*$/u;
const PART_OF_WORLD = /^(?:latam|latin america|south america|apac|emea|europe|asia|africa|middle east)$/i;
/** "Preference given to candidates based in LATAM" */
const PEOPLE_THERE = /\b(?:based|located|living|residing) in (?:the )?(?:latam|latin america|south america|apac|emea|europe|asia|africa|middle east)\b/i;
const ONLY_THERE = /\s+(?:only|based|applicants only|candidates only|residents|remote)$/i;
/** "Non-US - Technical Product Owner". */
const NOT_US = /^(?!.*\bU\.?S\.?\s*-?\s*based\b(?<!non-U\.?S\.?\s*-?\s*based)).*\bnon-U\.?S\b/i;
/** Work that is often done from here for customers there: a "Sales Manager, LATAM" in Miami. A "Video Editor (LATAM)" lives there. */
const FOR_THERE = /\b(?:sales|account|partner\w*|customer|client|market\w*|business|growth|director|manager|head|vp|president|chief|lead|solutions|support|sdr|bdr|counsel|trials?|recruiter|regional|country)\b/i;
/** "Graphic Designer (Africa/Europe) (DTC)", "Growth Lead - Europe (Fully remote, UTC to UTC+1)", "Senior Engineer - Remote Europe/International": the same with more around it. */
const TITLE_PARTS = /[-–—|,:(]\s*(?:remote\s+)?((?:latam|latin america|south america|apac|emea|europe|asia|africa|middle east)(?:\s*(?:\/|&|and)\s*(?:latam|latin america|south america|apac|emea|europe|asia|africa|middle east|international))?)\s*\)?\s*(?:\([^()]*\)?\s*)?$/i;
/** The title's last piece is a country or a part of the world: "... - Canada", "... (UK)", "... - EMEA". */
function titleEndsAbroad(title: string): boolean {
  const where = TITLE_ENDS.exec(title)?.[1]?.trim().replace(ONLY_THERE, '').trim() ?? '';
  return isCountry(where) || PART_OF_WORLD.test(where) || /[-–—|,(]\s*(?:UK|UAE|EU)\s*\)?\s*$/.test(title);
}
const SALES_ABROAD = /\b(?:EMEA|APAC|APJ|ANZ|DACH|Benelux|Nordics|Iberia|MENA)\b/;
/** Asked only when no place says the country. A company's "EMEA" manager paid in dollars may well sit in the US; one for "Mexico" does not. */
export function titleAbroad(raw: Pick<IndexedJob, 'title' | 'locations' | 'description'>): boolean {
  if (NOT_US.test(raw.title)) return true;
  // "Account Executive - EMEA East" in "Geneva".
  if (SALES_ABROAD.test(raw.title) && raw.locations.length && raw.locations.every(cityAbroad)) return true;
  if (namesUs(raw.title) || STATE.test(raw.title)) return false;
  const part = TITLE_PARTS.exec(raw.title);
  if (part && (!FOR_THERE.test(raw.title.slice(0, part.index)) || /\bremote\b/i.test(raw.title.slice(part.index)))) return true;
  if (/[-–—|,(]\s*(?:UK|UAE|EU)\s*\)?\s*$/.test(raw.title)) return !US_WORK.test(raw.description);
  // "AUS - Customer Success Manager", "UK | Account Manager".
  if (/^\s*[([]?(?:UK|AUS|UAE|EU)[)\]]?\s*[-–—|:]\s/.test(raw.title)) return !US_WORK.test(raw.description);
  // "Mexico: Spanish Interpreter".
  const first = /^\s*(\p{Lu}[\p{L} ]{2,30}):\s/u.exec(raw.title)?.[1];
  if (first && isCountry(first)) return !US_WORK.test(raw.description);
  const said = TITLE_ENDS.exec(raw.title)?.[1]?.trim();
  if (!said) return false;
  const only = ONLY_THERE.test(said);
  const where = said.replace(ONLY_THERE, '').trim();
  if (PART_OF_WORLD.test(where)) return only || !saysUs(raw.description) || PEOPLE_THERE.test(raw.description);
  return isCountry(where) && (only || !US_WORK.test(raw.description));
}
/** "Licensed Clinical Social Worker in Okinawa, Japan", listed in the recruiter's own Seattle. */
/** "International Remote Executive Assistant" for $5 an hour, "Senior PostgreSQL DBA (Outside US)", "Laravel Developer - Remote, Latin America". */
const FOR_OTHERS = /\binternational remote\b|\(outside (?:of )?(?:the )?U\.?S\.?A?\.?\)|\bremote,? latin america\s*\)?$/i;
export const workAbroad = (title: string): boolean => {
  if (FOR_OTHERS.test(title)) return true;
  if (namesUs(title)) return false;
  if (IN_COUNTRY.test(title)) return true;
  if (STATE.test(title) || /\b(?:US|U\.S\.|Alaska|Hawaii|Guam|Puerto Rico)\b/.test(title)) return false;
  return OVERSEAS.test(title) || DONE_AT.test(title) || TOWN_AND_COUNTRY.test(title) || OWN_PIECE.test(title);
};
const COUNTRY =
  '(?:japan|germany|italy|spain|(?:south |republic of )?korea|united kingdom|england|france|mexico|canada|india|china|philippines|australia|brazil|poland|portugal|ireland|egypt|djibouti|bahrain|kuwait|qatar|saudi arabia|united arab emirates|iraq|israel|greece|romania|belgium|netherlands|norway|singapore|thailand|kenya|honduras|greenland)';
const IN_COUNTRY = new RegExp(`\\bin (?:\\p{Lu}[\\p{L}.' ]+, )?${COUNTRY}$`, 'iu');
/** "Generator Technician (Overseas)", "Project Manager II (OCONUS)": military words for a base outside the country. */
const OVERSEAS = /\((?:overseas|oconus)\b[^()]*\)|[-–—,]\s*(?:overseas|oconus)\s*$/i;
/** "Pharmacy Technician On Site Okinawa, Japan", "(Position Located at Kunsan Air Base, Republic of Korea)", "(Relocation to Djibouti)": listed in the recruiter's own town. */
const DONE_AT = new RegExp(`\\b(?:on[- ]?site|located(?: on-?site)? (?:at|in)|relocation to)\\b.*[\\s,]${COUNTRY}\\s*\\)?\\s*$`, 'i');
/** "Registered Nurse - Kadena, Japan - DHA Contract", "Port Engineer (Alexandria, Egypt)". */
const TOWN_AND_COUNTRY = new RegExp(`[-–—|(]\\s*[\\p{L}.' ]+, ${COUNTRY}\\s*(?:\\)|\\s[-–—|]\\s)`, 'iu');
/** "Clinical Psychologist - Japan - DHA Contract", "Mobile Engineer | Canada | Remote". */
const OWN_PIECE = new RegExp(`\\s[-–—|]\\s*${COUNTRY}\\s*[-–—|]\\s`, 'i');
/** Large cities abroad with no namesake a US job would mean. */
const CITY_ABROAD =
  's[aã]o paulo|singapore|bangalore|bengaluru|hyderabad|mumbai|pune|chennai|gurgaon|gurugram|noida|tel aviv|dubai|abu dhabi|riyadh|barcelona|stockholm|z[uü]rich|seoul|tokyo|osaka|mexico city|bogot[aá]|buenos aires|manila|cebu|nairobi|toronto|montr[eé]al|calgary|sydney|brisbane|auckland|munich|frankfurt|hamburg|antwerp|brussels|copenhagen|helsinki|prague|budapest|bucharest|kuala lumpur|jakarta|bangkok|hanoi|shanghai|beijing|shenzhen|hong kong|taipei|istanbul|greater london|london metro';
/** Cities abroad that share a name with US towns: only when the job is listed abroad too. */
const CITY_EITHER = 'london|paris|madrid|berlin|dublin|amsterdam|milan|rome|lisbon|warsaw|krak[oó]w|oslo|vienna|melbourne|ottawa|vancouver|manchester|cambridge|edinburgh|geneva|birmingham';
const titleCity = (names: string) => new RegExp(`(?:^\\(\\s*|[-–—|:(]\\s*|,\\s+|\\(for )(${names})(?:[- ]based| metro| office| area)?\\s*(?:[);]|$)|(?<=[-–—|(),] ?)(${names})[- ]based\\b`, 'iu');
const IN_CITY_ABROAD = titleCity(CITY_ABROAD);
const IN_CITY_EITHER = titleCity(CITY_EITHER);
/** "Product Manager - London" listed in New York and London, "Account Director - São Paulo" listed as "Remote (United States)": the title says which. */
export function titleCityAbroad(raw: Pick<IndexedJob, 'title' | 'locations'>): boolean {
  if (namesUs(raw.title) || STATE.test(raw.title)) return false;
  const here = (city: string) => raw.locations.some((l) => l.toLowerCase().includes(city.toLowerCase()) && statesIn(l).length > 0);
  const sure = IN_CITY_ABROAD.exec(raw.title);
  if (sure) return !here(sure[1] ?? sure[2]!);
  const either = IN_CITY_EITHER.exec(raw.title);
  return either !== null && !here(either[1] ?? either[2]!) && raw.locations.some((l) => countryOf([l]) === 'intl');
}
/** "Location: Philippines Only". */
const TEXT_ONLY_THERE = /\blocation\s*:\s*(?:remote\W+)?([A-Z][\p{L} ]{3,30}?) only\b/iu;
/** "Must be a Filipino citizen currently residing in the Philippines". */
const CITIZEN_THERE = /\b[Mm]ust be an? \p{Lu}\p{L}+ (?:citizen|national),? (?:and |who is )?(?:currently )?(?:resid|liv)ing in (?:the )?(\p{Lu}[\p{L} ]{3,30})/u;
export const onlyAbroad = (text: string): boolean => {
  const where = (TEXT_ONLY_THERE.exec(text) ?? CITIZEN_THERE.exec(text))?.[1];
  return where !== undefined && (PART_OF_WORLD.test(where) || countryOf([where]) === 'intl');
};

/** A title in Greek, Thai, Armenian, Cyrillic or Hebrew letters with no words of ours beside it, where the place says only "Remote". */
const OTHER_LETTERS = /[\p{Script=Greek}\p{Script=Thai}\p{Script=Armenian}\p{Script=Cyrillic}\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Georgian}\p{Script=Devanagari}]{3,}/u;
export const foreignLetters = (raw: Pick<IndexedJob, 'title' | 'description'>): boolean => OTHER_LETTERS.test(raw.title) && !saysUs(raw.description);

/** "Amsterdam, NH": Noord-Holland, not New Hampshire, which has no towns by these names. */
const NORTH_HOLLAND = /^(?:amsterdam|haarlem|hilversum|hoofddorp|schiphol|zaandam|alkmaar|amstelveen),? NH\b/i;
export const inHolland = (locations: readonly string[]): boolean => locations.length > 0 && locations.every((l) => NORTH_HOLLAND.test(l.trim()));

/** Counties, regions and towns with no namesake in the US, on boards that leave the country out. */
const REGIONS_ABROAD =
  /\b(?:(?:oxford|cambridge|buckingham|hertford|bedford|northampton|leicester|nottingham|derby|stafford|shrop|warwick|worcester|gloucester|wilt|lanca|york)shire|(?:west|east) sussex|greater manchester|merseyside|tyne and wear|viet nam|selangor|castries|gros islet|ciudad ju[aá]rez|glasgow city|inverness, highland|george town, grand(?: cayman)?)\b|,\s*(?:cornwall|surrey|west lothian|new south wales|queensland|south australia|western australia|tasmania|baden-w[uü]rttemberg|jalisco|incheon|kanagawa|shizuoka|pichincha)$/i;
/** The same, found by reading every place on the live list that no reader knew (December 2026). */
const FAR_PLACES =
  /\b(?:british virgin islands|australian capital territory|newcastle upon tyne|via vittorio emanuele|calle xxii marzo|colonia centro|yucat[aá]n|petach tikva|st\.? helier|lake tekapo|narre warren|richeterre|labuan|lysaker|paradera|coyol|barra bonita|abuta-gun|sangju|marshall islands|rishon lezion|bolzano|chihuahua|steele?s ave(?:nue)? w|kelburn|sheppard ave(?:nue)? w)\b|,\s*(?:victoria|hokkaido|guanajuato|alajuela|cluj|im\d|jersey|ox|16, bh)$|^(?:anz\b.*|eu|gb|tr|pk|be|fr|it|es|pl|jp|cn|kr|za|sa|ae|sg|remote \((?:jm|filipinas|ph)\)|remote, (?:lebanon|jordan))$/i;
/** "Associate Dentist – Barrie, ON", "Dental Hygienist – Regina, Saskatchewan", over a place that says only the town. */
const TITLE_CANADA = /\p{L}{3,}, (?:ON|Ontario|Saskatchewan|Alberta|Manitoba|British Columbia|Nova Scotia|New Brunswick|Qu[eé]bec)\b/u;
const FAR_AWAY = /^(?:nz|apj|asia|northeast asia|europe)$/i;
/** "Mapping Driver in Lasalle, France", "Product Quality Manager, Thailand": the title names the country the place leaves out. */
const TITLE_COUNTRY = /(?:\bin [^,(]+,|,| - | – )\s*([A-Z][\p{L} ]+?)(?:\s*\([^)]*\))?\s*$/u;
/** "Security Engineer, GRC" is governance, not Greece, and "Teacher, French" is a language. */
const isCountry = (name: string): boolean => name.length > 3 && /\p{Script=Latin}/u.test(name) && !/^[A-Z]+$/.test(name) && !/^(?:french|german|dutch|greek|spanish|italian|portuguese|polish|chinese|japanese|korean|arabic|russian|turkish|hebrew|hindi|thai|vietnamese)$/i.test(name) && countryOf([name]) === 'intl';
export function placesAbroad(raw: Pick<IndexedJob, 'title' | 'locations' | 'description'>): boolean {
  const bare = raw.locations.map((l) => l.replace(/\s*\((?:hybrid|remote)\)$/i, ''));
  // An American employer's posting speaks of the US wherever the job is; "Banbury, Oxfordshire" is in England all the same.
  if (bare.some((l) => REGIONS_ABROAD.test(l)) || (bare.length > 0 && raw.locations.every((l) => FAR_PLACES.test(l.trim())))) return true;
  if (namesPlace(raw.locations) && TITLE_CANADA.test(raw.title) && !statesIn(raw.title).length) return true;
  if (saysUs(raw.description)) return false;
  if (bare.some((l) => FAR_AWAY.test(l))) return true;
  const country = TITLE_COUNTRY.exec(raw.title.replace(/\s*\([^)]*\)\s*$/, ''))?.[1];
  return country !== undefined && isCountry(country);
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
export const abroadByName = (raw: Pick<IndexedJob, 'ats' | 'title' | 'company' | 'locations' | 'workplace' | 'description'>): boolean => {
  if (!saysUs(raw.description) && (BOARD_OF.test(raw.company) || GERMAN_FORM.test(raw.title))) return true;
  const somewhere = namesPlace(raw.locations);
  // "Service Techniker (m/w/d)" in "Witten, NW", whatever its American employer says of itself.
  if (somewhere && GERMAN_FORM.test(raw.title)) return true;
  // A European job system, or a "Ltd" or "B.V.", with a town nobody here knows and no word of the US.
  return ((somewhere && raw.description !== '' && COMPANY_ABROAD.test(raw.company)) || (raw.ats === 'personio' && raw.workplace !== 'remote')) && !worksInUs(raw.description);
};
/** How a company's name ends elsewhere. An American one may be an "Ltd" too, but its town is one we know. */
const COMPANY_ABROAD = /\b(?:Ltd|Limited|GmbH|B\.?V|Pty|ApS|AB)\.?$/i;

/** "LauLau Offshore and Nearshore", "Offshore Launch": firms that hire abroad for American clients, on a job that says only "Remote". */
const OFFSHORE_FIRM = /\bnearshore\b|\boffshore (?:launch|staff\w*|talent|teams?)\b/i;
export const offshoreStaff = (raw: Pick<IndexedJob, 'company' | 'workplace'>): boolean => raw.workplace === 'remote' && OFFSHORE_FIRM.test(raw.company);

/** Nobody outside the US is offered these. */
const US_BENEFITS = /\b401\s?\(?k\)?|\bW-?2\b|\bFMLA\b|\bFLSA\b|\bE-Verify\b/;
const ALL_ABROAD = 3;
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
  // One opening posted once for each country it can be done from ("Portugal", "Romania", "United States"), every copy
  // filed under the US office: the copy whose own place is the US is the one for people here.
  const ownPlace = (raw: IndexedJob) => (raw.ats === 'greenhouse' ? countryOf(raw.locations.slice(0, 1)) : 'unknown');
  const opening = (raw: IndexedJob) => `${raw.board}|${raw.title.trim().toLowerCase()}`;
  const postedHere = new Set(raws.filter((r) => ownPlace(r) === 'us').map(opening));
  // "Georgia" with copies for Armenia, Estonia and Latvia, and none for another US place, is the country.
  const georgia = (raw: IndexedJob) => ownPlace(raw) === 'us' && /^georgia$/i.test(raw.locations[0]!.trim());
  const georgias = new Set(raws.filter(georgia).map(opening));
  const besideGeorgia = new Map<string, { us: number; abroad: number }>();
  if (georgias.size)
    for (const r of raws) {
      if (!georgias.has(opening(r)) || georgia(r)) continue;
      const n = besideGeorgia.get(opening(r)) ?? { us: 0, abroad: 0 };
      if (ownPlace(r) === 'us') n.us++;
      else if (ownPlace(r) === 'intl') n.abroad++;
      besideGeorgia.set(opening(r), n);
    }
  const boards = new Map<string, { us: number; abroad: number }>();
  jobs.forEach((j, i) => {
    if (j.country === 'unknown' && inOtherRegion(raws[i]!) && !worksInUs(raws[i]!.description)) abroad(i);
    if (j.country === 'mixed' && ownPlace(raws[i]!) === 'intl' && postedHere.has(opening(raws[i]!))) abroad(i);
    if (georgia(raws[i]!)) {
      const beside = besideGeorgia.get(opening(raws[i]!));
      if (beside && !beside.us && beside.abroad >= ALL_ABROAD) abroad(i);
    }
    const board = raws[i]!.board;
    let n = boards.get(board);
    if (!n) boards.set(board, (n = { us: 0, abroad: 0 }));
    if (j.country === 'us' || j.country === 'mixed') n.us++;
    else if (j.country === 'intl') n.abroad++;
  });
  jobs.forEach((j, i) => {
    const raw = raws[i]!;
    const n = boards.get(raw.board)!;
    // "Manchester" at a British employer whose posting mentions an equal opportunity policy or a US office is still in England.
    const likely = raw.locations.every(cityAbroad) || (n.abroad > 0 && !n.us);
    // An employer with this many jobs abroad and none here: a place nobody knows is abroad too, whatever its fine print
    // says short of a 401(k), and so is a job with no place whose posting never speaks of the US.
    if (j.country === 'unknown' && !n.us && n.abroad >= ALL_ABROAD && (namesPlace(raw.locations) ? !US_BENEFITS.test(raw.description) : j.workplace !== 'remote' && raw.description && !saysUs(raw.description))) return abroad(i);
    if (j.country !== 'unknown' || !namesPlace(raw.locations) || (likely ? worksInUs : saysUs)(raw.description)) return;
    // "Oxford" at an employer with only US jobs is more likely a small US town.
    if (n.us ? n.abroad && raw.locations.every(cityAbroad) : n.abroad || raw.locations.every(cityAbroad)) abroad(i);
  });
}
