/**
 * Job titles as people read them: "** RN CASE MANAGER - FULL TIME - 10506 **" becomes "RN Case Manager - Full Time".
 * Ads and job numbers go (title-ads.ts); field, level and matching still use the title as the employer wrote it.
 */
import { rightLetters } from './readable.ts';
import { withoutAds } from './title-ads.ts';

/** Written in capitals even in a title that isn't. */
const ACRONYMS = new Set(
  ('RN LPN LVN CNA CMA RMA CRNA NP PA PRN MD DO DDS DMD OD PT PTA OT OTA COTA SLP CCC CF RBT BCBA ABA LCSW LMFT LMSW LPC MSW LMHC LCPC QMHP QMHA PSR DSP HHA PCA PCT CCMA EMT EMS ICU NICU PICU PACU CVICU ER ED OR OB GYN MRI CT RRT RDH RD MDS DON ADON ADL EEG EKG ECG MA HIM HIV LTC SNF IDD ' +
    'IT HR QA QC PR UI UX AI ML AP AR FP&A CPA CFO CEO COO CTO CIO CISO VP SVP EVP AVP GM AGM PM BI SQL AWS GCP SAP ERP CRM SEO SEM PPC API SDK IOS SRE SOC NOC ISSO ISSM SDR BDR SMB B2B B2C KAM RFP PMO PMP ' +
    'MIG TIG ASME SRNA CHHA LISW MLRO AV HVAC CDL CNC EHS HSE OTR LTL PLC CAD BIM CAM EV AC DC HV MEP NDT CWI CMM ASE NICET FT TS SCI TS/SCI ' +
    'US USA UK EU UAE NYC LA SF DC DFW ATL NW NE SW SE EMEA APAC LATAM ' +
    'AM CST EST PST MST UPS USPS FBI NASA TSA VA DOD KFC BMW GMC IHOP YMCA YWCA JROTC ROTC ESL ELL ESE SPED PE ELA STEM GED K12 PK MS HS ' +
    'I II III IV V VI VII VIII').split(' '),
);
const STATE_CODES = new Set('AL AK AZ AR CA CO CT DE FL GA ID IL IN IA KS KY MD MA MI MN MO MT NV NH NJ NM NY NC ND OH OK PA RI SC SD TN TX UT VT VA WA WV WI WY PR'.split(' '));
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with', 'per', 'de', 'del', 'y']);
/** Short words that are words even alone in parentheses, where most are letters ("(DACH)"). */
const NOT_LETTERS = new Set(['DAY', 'DAYS', 'FULL', 'PART', 'EAST', 'WEST', 'TEMP', 'EVE', 'EVES', 'LEAD', 'NEW']);

function calm(word: string, first: boolean, place: boolean): string {
  const lower = word.toLowerCase();
  if (place && STATE_CODES.has(word)) return word;
  // "OR" is a word far more often than an operating room or Oregon.
  if (!first && SMALL.has(lower)) return lower;
  if (ACRONYMS.has(word)) return word;
  // No vowel at all: letters, not a word ("MSTC", "PSW").
  if (word.length > 1 && word.length < 6 && !/[AEIOUY]/.test(word)) return word;
  return word[0]! + lower.slice(1);
}

/** A title with no small letters, in normal case. One short word may be an acronym, so it stays. */
export function calmCaps(title: string): string {
  const words = title.match(/[A-Z]+/g) ?? [];
  // "DISTRICT MANAGER in CULLMAN AL"
  if (/\p{Ll}/u.test(title.replace(/\b(?:in|of|and|or|at|the|to|for|with)\b/g, '')) || /[^\x00-\x7F–—’‘“”•·]/.test(title) || words.filter((w) => w.length > 3).length < 1 || title.length < 8) return title;
  let first = true;
  return title.replace(/[A-Z]+(?:['’][A-Z]+)?|\d+(?:ST|ND|RD|TH)\b/g, (w, at: number) => {
    // "1ST SHIFT"; a letter beside a digit is part of a code ("F16", "K-12").
    if (/^\d/.test(w)) return w.toLowerCase();
    if (/\d/.test(title[at - 1] ?? '') || /\d/.test(title[at + w.length] ?? '')) return w;
    const before = title.slice(0, at);
    const after = title.slice(at + w.length);
    if (w.length < 5 && /\($/.test(before) && /^\)/.test(after) && !NOT_LETTERS.has(w)) return w;
    // A state stands after a comma, or last after a dash.
    const out = calm(w, first || /[(\-–—:/|]\s*$/.test(before), /,\s*$/.test(before) || (/\s[-–—|]\s*$|\sin [A-Z][A-Z .'’-]+ $/.test(before) && !after.trim()));
    first = false;
    return out;
  });
}

/** A job number: "10506", "R-0012345", "JR104482", "2026-11873", "REQ#4471", but not a year, a store's short number or pay. */
const NUMBER = String.raw`(?:(?:job|req|requisition|posting|position|ref)?\.?\s*(?:id|no|number)?\.?\s*[#:]?\s*)(?:(?!(?:19|20)\d\d\b)(?:JR|R|REQ|ID)?[-_#]?\d{5,10}|20\d\d-(?!20\d\d)\d{3,6})`;
/** "00731 Store Manager", "Claims Representative 612725": a long number with nothing between, but not "Territory 756241". */
const BARE_LEADING = /^\s*#?\d{5,10}\s+(?=\p{Lu}\p{L})/u;
const BARE_TRAILING = /(?<!\b(?:territory|store|zone|route|unit|district|region|zip|branch|location|site|suite|room|code|series|group|area))\s+\d{6,10}\s*$/i;
const TRAILING = new RegExp(String.raw`\s*(?:[-–—|:,]\s*${NUMBER}|\(\s*#?${NUMBER}\s*\)|\[\s*#?${NUMBER}\s*\]|(?:[-–—|:,]\s*)?(?:\b(?:job|req|requisition|posting|ref)\.?\s*(?:id|no)?\.?\s*)?#\s*\d{4,10})\s*$`, 'i');
const LEADING = new RegExp(String.raw`^\s*(?:${NUMBER}\s*[-–—|:]\s*|\(\s*#?${NUMBER}\s*\)\s*|\[\s*#?${NUMBER}\s*\]\s*|#\d{4,10}\s*[-–—|:]?\s*)(?=\p{L})`, 'iu');
/** "26-1749 Mental Health Therapist", "Designer (18639-1)", "Shift Leader 11.28.26", "Planner (Job ID: ANTCEL1EA)", "[Mid Level] Recruiter". */
const CODE_LEADING = /^\s*(?:\d{2}-(?:\d{4,5}[A-Z]?|0\d{2})|\(\d{3}\)|#\d{1,3}(?=\s+[-–—]))\s+[-–—:]?\s*(?=\p{Lu}\p{L})/u;
const CODE_TRAILING = /\s*(?:\(\d{5,}-\d{1,2}\)|\((?:job|req|requisition|posting)\.?\s*(?:id|no|number|#)\.?\s*[:#]?\s*[\w-]+\)|(?<!\b(?:starts?|starting|through|thru|until|till|to|by|on|from|begins?|ending|ends|event|&|and|-)\s*)[-–—]?\s*\(?(?:(?:closes?|closing|posted|updated|apply by)(?: date)?:?\s*)?\b(?:0?[1-9]|1[0-2])[./](?:0?[1-9]|[12]\d|3[01])[./](?:20)?2\d\)?)\s*$/i;
const LEVEL_LEADING = /^\s*\[(?:entry|mid|senior|junior|executive)[ -]level\]\s*(?=\p{L})/iu;
/** A staffing board's client codes: "RN: CDL-A Local Driver" is a truck driver, "JB:CDL-A Intermodal Driver" too. */
const CLIENT_CODE = /^\s*[A-Z]{2}\s?[:-]\s?(?=(?:[A-Z]\w+ ){0,3}CDL\b)/;
/** "Lube Technician (612)", "Direct Care Staff LPH20260921", "Mechanic I - (27-MS-811006-189)", "Research Scientist (210-2026-58)", "School Counselor-elementary.1503" */
const CODE_LAST = /\s*[-–—]\s*[JLRS]\d{3,4}$|\s*(?:[-–—]\s*)?\((?=[^)]*\d{3})\d{2,3}(?:-[A-Z\d]{1,6}){1,2}-\d{2,3}\)\s*$|(?<=\p{L}{3})\.\d{3,5}$|\s[A-Z]{2,5}20\d{6}$|\s*\(\d{3}\)$|\s+-\d{4}(?:-\d{1,2}){1,2}$|\s*#20\d\d-\d{2,4}$|\s\(\d{4}\)(?=\s\()/u;
/** A school district's "Asst.Nutrition Services", "Elementary.School Counselor": a full stop where a space or a dash goes. "Node.JS" and "ASP.Net" are names. */
const DOT_JOINED = /(?<=\p{L}{3})\.(?=\p{Lu}\p{Ll}{3})/gu;
const SHORTENED = /\b(?:asst|assoc|dept|asso|admin|coord|spec|supv|supt|tech|instr)$/i;
/** "Nutrition Services- Old Center", "RN -ICU": a dash with a space on one side only. "Part- Time" is one word. */
const LOPSIDED = /(?<=[\p{L})]{2})(?<!\b(?:[Ee]ntry|[Pp]art|[Ff]ull|[Hh]alf|[Mm]id|[Pp]re|[Pp]ost|[Nn]on|[Mm]ulti|[Cc]o|[Ss]emi|[Oo]n|[Oo]ff|[Ii]n|[Ss]elf|[Ll]ong|[Ss]hort|[Pp]er|[Ss]ub|X|[Ee]|[Ff]ollow|[Ss]tart|[Pp]ick|[Dd]rop|[Cc]heck))- (?=\p{Lu}|\$)|(?<=[\p{L})]{2}) [-–](?=\p{Lu}\p{L})/gu;
/** "0000000178.Program Manager.Road and Bridge" */
const DOTTED = /^\s*\d{9,}\.(?=\p{L})/u;
/** One chain's titles: "LEAD SALES ASSOCIATE-PT - 21 and older only - in WESTPORT WA S21154". The town is the job's place. */
const CHAIN_STORE = /^(.+?)(?:-(PT|FT))?(?:\s+-\s+(\d\d) and older only\s+-)?\s+in\s+[A-Z][A-Z .'’-]+\s[A-Z]{2}\s+S\d{5}$/;
/** "Technician - Store 1178", "Store Manager #10410 Gainesville VA", "Beauty Advisor Sally Beauty 00519": which of a chain's stores. */
const STORE_LAST = /\s*[-–—,(|]\s*(?:store|location|shop|branch|restaurant|site)\s*(?:no\.?|number)?\s*#?\s*\d{2,7}\)?\s*$|\s+0\d{3,4}\s*$/i;
const HASH = /\s*(?:[-–—|(]\s*)?#\s?\d{3,6}\)?(?=\s*$|\s+\p{Lu})/u;
/** The employer's own number for the opening: "(R6107)", "(BT-26219)", "- RID00272", "[640]", "JT923 - Laborer", "JR157 Superintendent", "9002 - Substitute Teacher". */
const OWN_LAST = /\s*(?:\((?:(?!(?:AZ|SC|MS|AI|DP|PL|SAA|NFPA|ISO|AS|IATF|API|ASTM|SAE|MIL|CIP|NERC|PMP)[- ]?\d)[A-Z]{1,4}[- ]?\d{4,9}|[A-Z]{3}\d{3}|#\d{3,6}[A-Z]?|(?!10(?:31|40|99)\)|(?:19|20)\d\d\))\d{4,9}|0\d{2,8})\)|\[\d{2,9}\]|[-–—|]\s*(?:(?:RID|REQ|JR|JT|CPT|ID)-?\d{3,9}|(?!(?:AZ|SC|MS|AI|DP|PL|CIP|AS|FAA|ISO)\d)[A-Z]{2,4}\d{3,5}))\s*$/;
/** "Pizza Crew Member-6019", "Director 10760", "Beauty Advisor 2639": four or more digits last are the employer's own, unless the word before says what they number. */
const BARE_LAST = /(?<!\b(?:territory|store|zone|route|unit|district|region|zip|branch|location|site|suite|room|code|series|group|area|grade|building|bldg|level|hwy|highway|street|iso|as|section|title|class|model|form|dynamics|windows|server|oracle|sap|nfpa|api|local)\s*[-–—#]?\s*|,\s?[A-Z]{2}\s*)(?:\s*[-–—]\s*|\s+)(?!1099\b|(?:19|20)\d\d\b)\d{4,6}\.?\s*$/i;
const OWN_FIRST = /^\s*(?:(?:JR|JT|RID|REQ|(?:B-)?CPT)-?\d{3,9}\s*[-–—:]?\s+|(?![MO]365\b)[A-Z]{1,3}\d{3,5}\s+[-–—:]\s+|(?!1099\b|(?:19|20)\d\d\b)\d{3,5}\s+[-–—:]\s+)(?=\p{Lu})/u;
/** "3148 Dairy Manager": four digits first and nothing between, unless they are part of the words ("1099 Driver", "1500 Ton Press Operator"). */
const FOUR_FIRST = /^(?!10(?:31|40|99)\b|(?:19|20)\d\d\b)\d{4}\s+(?=\p{Lu}[\p{L}/&.]*\s+\p{L}{2})(?!(?:Tons?|Hours?|Lbs?|Pounds?|Sq|Volts?|Gallons?|Hrs?|Series|Class|Bed|Seat|Watt|[NSEW]\.?|North|South|East|West|Bar|Steakhouse|Grill|Restaurant|Tavern|Kitchen|Club|Caf[eé])\b)(?!.*\b(?:St|Ave|Avenue|Street|Rd|Road|Blvd|Hwy|Expressway|Pkwy|Dr)\b)/iu;
/** "Store Manager 03222 Houma, LA", "Direct Support Professional, FT -56210#" */
const STORE_BEFORE_PLACE = /(?<!\b[A-Z]{2})\s+0\d{4}(?=\s+\p{Lu}\p{L})|\s*-?\s*\d{4,6}#$/u;
/** "General Manager6013": a store's number run into the last word. */
const GLUED = /(?<=\p{Ll}{3})\d{4,6}$/u;
/** "Job ID: 1350556", "Technical Writer - 26-038", "Janitor (41-00)" but not the school year "(27-28)", "202701_Handyman", "Podcast VA" under "P-CPT-0024". */
const JOB_ID = /\s*(?:[-–—|(]\s*)?\bjob id\s*[:#]\s*#?\d{4,}\)?/i;
const YEAR_DASH = /\s*(?:[-–—,]\s*)?(?:(?<=[-–—,]\s?)(\d\d)-(\d{3})\b|\((\d\d)-(\d\d)\)\s*$)/;
const FIRST_CODE = /^\s*(?:20\d{4}_|[A-Z]{1,4}-CPT-\d{3,6}\s+)(?=\p{L})/u;
/** "Sales Consultant_2MA", "Hourly Technician_2 (West)". */
const UNDER_CODE = /(?<=\p{L})_[A-Z]{0,2}\d{1,4}[A-Z]{0,2}(?=$|\s|,)/gu;
/** School districts number every opening: "SPED Teacher (13-298)", "Bus Operator (001-065-C)", "Aide - 4.223.198.03", "Bus Driver 26-385", "Counselor (DKY) 27-246", "ELA Coordinator - PCN 543", "Paraprofessional (ID 254)", "Tennis Coach - JOB# 4667". */
const SCHOOL_LAST =
  /\s*\((?:[A-Z]{3}-\d{3}|(?!\d\d-\d\d\))\d{2,3}-\d{2,3}(?:-[A-Z])?|ID \d{2,5})\)\s*$|\s*[-–—]\s*\d\.\d{3}\.\d{3}\.\d{2}$|(?<=[\p{Ll})]\s?)\s(?:2[5-8])-\d{3}$|\s*[-–—]?\s*\bPCN\s?#?\d{2,5}$|\s*[-–—]?\s*\bjob (?:id|#|# ?id)\s*[:#]?\s*\d{3,}(?=$|\s*[-–—])|\s*[-–—]?\s+[SPX]\d\d-\d{3}-\d{2,3}$/iu;
/** "26-167; Assistant Coach", "P27-302-67 Classroom Teacher", "P270419 Speech Language Pathologist", "027-283 Library Specialist", "38217 5th Grade Bilingual", "8389- Special Education Teacher", "(302-8) PT Cafeteria", "ID 6875 Food Services Assistant". */
const SCHOOL_FIRST = /^\s*(?:2[5-8]-\d{3};|[SPX]\d\d-\d{3}-\d{2,3}\b|P\d{6}\b|0\d\d-\d{3}\b|3\d{4}(?= \d(?:st|nd|rd|th) )|(?!10(?:31|40|99)|(?:19|20)\d\d)\d{4}\s?[-:](?= \p{Lu})|\(\d{3}-\d{1,2}\)|ID \d{4})[\s:–—-]*(?=[\p{Lu}\d])/u;
/** "(Job 1540)", "[Job - 33038] Creative Director", "(#11157737)", "– Job Code 83517074": the employer's own number for it. */
const OWN_NUMBER = /\s*[([]\s*(?:(?:job|req)\b[\s.#:-]*|job(?=\d)|#)\s*(?:\d{4,}|(?<=#)\d{3,}[A-Z]?-[A-Z]{2})\s*[)\]]|\s*[-–—,]?\s*\bjob code\s*[:#]?\s*\d{4,}|\s*[-–—]\s*job\.? req\s*#\s?[A-Z]{2,4}\d{2,}$/gi;
/** "CNA $1500 Sign On Bonus for FT 3rd shift", "Instructor - $5,000 Sign-On Bonus or Relocation Assistance Available", "$5000 Sign on-Nurse". */
const BONUS_WITHIN =
  /\s*[-–—|*,([]*\s*(?:(?:up to|plus|with)\s+)?\$?\d[\d,.]*k?\+?\s+sign(?:ing)?[\s-]*on(?:[\s-]*bonus(?:es)?(?:\s+or\s+relocation\s+assistance\s+available|\s+(?:doe|available|based on experience|with industry experience|including implant course))?|(?=-\p{Lu}))!*[)\]]?(?:\s*[-–—|*,]+|\s+for\b)?\s*/iu;
function withoutBonus(t: string): string {
  const open = t.replace(/\s*\(\s*(?:up to\s+)?\$\d[\d,.]*k?\s+sign[\s-]*on\s+bonus\b[^()]*\)/gi, '');
  const m = BONUS_WITHIN.exec(open);
  if (!m) return open;
  const before = open.slice(0, m.index);
  const after = open.slice(m.index + m[0].length);
  // In the middle of a bracket or a sentence ("$250, $500, or $800 Sign On Bonus") the rest would not read right alone.
  if (before.split('(').length > before.split(')').length || /\b(?:or|an?|w)$/i.test(before)) return open;
  if (!before.trim()) return after;
  // "& Lodging Stipend", "; Relocation", "Based on Years": more about the offer.
  return !after || /^(?:[;&+/]|(?:or|upon|based)\b)/i.test(after) ? before.replace(/[\s;,]+$/, '') : `${before} - ${after}`;
}
/** "Ultrasound Tech I Full Time I Weekends": a capital I drawn as a line, twice or before a city and its state; one alone is a grade. */
export const drawnLines = (t: string): string =>
  (t.match(/(?<=\S) I (?=[\p{Lu}\d])/gu)?.length ?? 0) >= 2 && !/\bI I\b|\bI(?:,| or| &| and|\/) ?II\b/.test(t) ? t.replace(/(?<=\S) I (?=[\p{Lu}\d])/gu, ' | ') : t;
/** "Beauty Advisor - Beauty Advisor, Herald Square": the same words twice in a row. Two grades ("Engineer / Engineer II") stay. */
const SAID_TWICE = /^((?:\p{L}[\p{L}'’.&]*[ -]){1,5}\p{L}[\p{L}'’.&]*)\s*[-–—,]?\s*(?=\1(?![\p{L}\d]))|^(\p{L}{6,}) [-–—] (?=\2$)/u;
/** "(2 positions)", "| Multiple Positions Open", " 2 openings". */
const HOW_MANY = /(?<!\/)\s*[-–—|:,(]*\s*(?:\b\d{1,2}|\bmultiple|\bseveral|\btwo|\bthree)\s+(?:open(?:ing)?\s+)?(?:positions?|openings?|vacanc(?:y|ies))(?:\s+(?:available|open))?\s*\)?\s*$/i;
/** "Dental Assistant: Open Until Filled", "Facilities Manager - Jefferson (Repost)": about the posting, not the job. */
const ABOUT_POSTING = /\s*[-–—|:,(]+\s*(?:(?:position )?open until (?:position (?:is )?)?filled|re-?post(?:ed|ing)?)\s*\)?\s*$/i;
/** Typed without one capital: "cook", "school van driver". */
const NO_CAPITALS = /^(?=.*[a-z]{4})[^\p{Lu}\d]+$/u;
const withoutCodes = (t: string) =>
  t
    .replace(/\\(?=['"])/g, '')
    .replace(/\s*[│┃]\s*/g, ' | ')
    .replace(JOB_ID, '')
    .replace(SCHOOL_FIRST, '')
    .replace(SCHOOL_LAST, '')
    .replace(FIRST_CODE, '')
    .replace(OWN_NUMBER, '')
    // "Med Tech--Sun-Thurs", "Technician // 1st Shift", "Los Angeles,, CA", "Engineering- - Personalization"
    .replace(/(?<=\p{L})\/\/(?=\p{L})/gu, '/')
    .replace(/(?<=[^\s-])\s*(?:-{2,}|\/{2,}|- -)\s*(?=[^\s-])/g, ' - ')
    .replace(/,\s*,/g, ',')
    .replace(YEAR_DASH, (all: string, _a, _b, from?: string, to?: string) => (from && Number(to) === Number(from) + 1 ? all : ''))
    .replace(UNDER_CODE, '')
    .replace(/(?<=\p{L}{2,}|\))_\s?(?=\p{L}{2})/gu, ' - ')
    .replace(/^\{template[^}]*\}\s*/i, '');
/** Emoji anywhere, and stars and lines around the words. */
const EMOJI = /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\u{FE0F}|\u{FE0F}|\u{200D}|\u{200B}|[★☆●►▶⋮✨])+/gu;
const BEFORE = /^(?:[\s_~=|•·!<>«»]|[-–—:,.](?=\s))+/;
const AFTER = /[\s_~=|•·<>«»\-–—:,]+$/;

export function tidyTitle(raw: string): string {
  const trim = (s: string) => s.replace(BEFORE, '').replace(AFTER, '');
  // One star between letters is German for both genders ("Projektleiter*in").
  const signs = rightLetters(raw).replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '').replace(EMOJI, ' ').replace(/\*{2,}/g, ' ').replace(/(?<!\p{L})\*|\*(?!\p{L})/gu, ' ').replace(/!{2,}/g, '!');
  // "Copy of": left by the job system when someone started from an older posting.
  // "Michigan: Forklift Operator MI-->3rd Shift", "Sales Manager_Austin, TX", "Swim Instructor - Palm Harbor^"
  let t = trim(signs.replace(/\s*(?<![<=-])[-=]+>+\s*/g, ' - ').replace(/^(\p{Lu}?\p{Ll}+)_(?=\p{Lu}\p{Ll})/u, '$1 ').replace(/(?<=\p{Ll}{2})_(?=\p{Lu}\p{Ll})/gu, ' - ').replace(/[\^\\]+(?=\s*$)/, '').replace(/\s+/g, ' ')).replace(/^(?:copy of|job (?:title|description):)\s+/i, '').replace(/(?:\s*\(copy(?: \d+)?\))+$/i, '');
  // "02671100-315-15011-Floral Designer-RMPPTX-WP"
  t = withoutCodes(drawnLines(t).replace(/^\d{6,9}-\d{2,4}-\d{4,6}-(\p{Lu}.+?)-[A-Z\d]{4,8}-[A-Z]{2}$/u, '$1'));
  if (DOTTED.test(t)) t = t.replace(DOTTED, '').replace(/(?<=\p{L})\.(?=\p{Lu})/gu, ' - ');
  const chain = CHAIN_STORE.exec(t);
  if (chain) t = `${chain[1]!.replace(/\bMGR\b/, 'MANAGER').replace(/\bASST\b/, 'ASSISTANT')}${chain[2] ? ` - ${chain[2] === 'PT' ? 'PART TIME' : 'FULL TIME'}` : ''}${chain[3] ? `, ${chain[3]}+` : ''}`;
  t = t.replace(OWN_FIRST, '').replace(FOUR_FIRST, '').replace(STORE_BEFORE_PLACE, '').replace(CODE_LAST, '');
  t = t.replace(DOT_JOINED, (_, at: number, all: string) => (SHORTENED.test(all.slice(0, at)) ? '. ' : ' - '));
  // "CARRINGTON, ND 58421 Onsite Nurse Assessor": the town and its ZIP stand beside the title already.
  t = t.replace(/^\p{Lu}[\p{L} .'’-]{2,30}, [A-Z]{2} \d{5}(?:-\d{4})?\s+(?=\p{Lu}\p{L}{2})/u, '');
  // "REMOTE: Sales Director", "Onsite - Call Center Agent": the job's own label says it.
  t = t.replace(/^\s*(?:remote|hybrid|on-?site)\s*(?:[:|]\s*|[-–—]\s+)(?=\p{L}{3})/iu, '');
  t = t.replace(LEVEL_LEADING, '').replace(CLIENT_CODE, '').replace(CODE_LEADING, '').replace(CODE_TRAILING, '');
  t = trim(trim(t.replace(LEADING, '').replace(BARE_LEADING, '')).replace(TRAILING, '').replace(BARE_TRAILING, ''));
  t = trim(t.replace(OWN_LAST, '').replace(STORE_LAST, '').replace(HASH, '').replace(GLUED, '').replace(BARE_LAST, ''));
  t = trim(trim(withoutBonus(trim(withoutAds(t)))).replace(OWN_LAST, '').replace(HOW_MANY, '').replace(ABOUT_POSTING, '')).replace(SAID_TWICE, '');
  t = calmCaps(t.replace(LOPSIDED, ' - ').replace(/\s+,\s*/g, ', ').replace(/\s+\)/g, ')').replace(/\(\s+/g, '('));
  // "(01/19/2027 - 05/26/2027)" with its end date tidied away, "… Lakes Circle (", "High-Performance Team | Relocation or Sign-On Bonus"
  t = trim(t.replace(/\s*\((?:\s*\d{1,2}\/\d{1,2}\/\d{2,4})?\s*$/, '').replace(/\s*[|–—-]\s*relocation (?:or|and|&|\+)\s*$/i, '').replace(/[!\s]*\$\d[\d,.]*k?\s+sob\W*$/i, ''));
  // "Certified Nursing Assistant (CNA": the bracket nobody closed.
  if (/^[^()]+\([^()（）[\]]*[\p{L}\d][^()（）[\]]*$/u.test(t)) t += ')';
  t = t.replace(/^\(([^()]+)$/, '$1');
  // "Epic Analyst RN 40 hours per week)": one that was never opened. "Direct Support Professional ()" says nothing.
  t = t.replace(/\s*\(\s*\)/g, '').replace(/^([^()]*[^()\d\s])\)(?=[^()]*$)/, '$1');
  t = t.replace(/\b(?:Rn|Lpn|Lvn|Cna|Cdl|Hvac|Cnc|Icu|Prn)\b/g, (w) => w.toUpperCase());
  if (NO_CAPITALS.test(t) && /^[a-z ,/&-]+$/.test(t)) t = t.replace(/(?<![a-z])(?!(?:and|of|for|the|in|to|at|or)\b)[a-z]/g, (c) => c.toUpperCase()).replace(/\b(?:Am|Pm|Hr|It|Cna|Lpn|Rn|Cdl)\b/g, (w) => w.toUpperCase());
  // Nothing left but signs or numbers: the employer's own words are better than none.
  return /\p{L}{2}/u.test(t) ? t : raw.trim();
}

/** What a year belongs to when it says when the job starts, ends or whom it is for, or is part of a product's name. */
const YEAR_MATTERS = /\b(?:spring|summer|fall|autumn|winter|seasons?|seasonal|holidays?|christmas|grads?|graduat\w*|graduation|class|cohort|intern\w*|co-?ops?|fellow\w*|program\w*|start\w*|rotation\w*|academic|school|sy|fy|tax|camps?|elections?|olympics|world cup|conference|expo|events?|fair|jan\w*|feb\w*|mar|march|apr\w*|may|june?|july?|aug\w*|sept?\w*|oct\w*|nov\w*|dec\w*|q[1-4]|dynamics|windows|server|office|exchange|sharepoint|sql|act|iso|area|suite|room|route|highway|hwy|unit|store|ave\w*|street|st|rd|road|blvd|drive)\b/i;

/** "Bus Driver 2026", "Automotive Detailer - 2024", "2026 AI Enablement Trainer": the year someone wrote the posting makes an open job look old. Its date is shown beside it. */
export function withoutPastYear(title: string, today: string): string {
  if (!/\b20[12]\d\b/.test(title) || YEAR_MATTERS.test(title) || (title.match(/\b20\d\d\b/g) ?? []).length > 1) return title;
  const past = (all: string, y: string) => (Number(y) <= Number(today.slice(0, 4)) ? '' : all);
  const bare = title.replace(/\s*(?:[-–—,|]\s*|\()?(?<![\d/.#-])\b(20[12]\d)\)?$/, past).replace(/^(20[12]\d)(?![-/.\d])\s*[-–—:|]?\s+(?=\p{Lu}[\p{L}/]+\s)/u, past);
  return /\p{L}{3}/u.test(bare) ? bare : title;
}
