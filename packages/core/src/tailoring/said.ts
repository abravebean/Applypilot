/**
 * How a person would say a posting's title, a company's name and a line of their own resume in a sentence. Nothing here
 * adds a fact: a title loses its hours and codes, a company its legal ending, and a resume line gains an "I".
 */
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const JOB_TERMS = String.raw`(?:full|part)[- ]?time|\bf\/?t\b|\bp\/?t\b|\bprn\b|\bpd\b|per diem|\b(?:days?|nights?|evenings?|weekends?|weekdays?|mornings?|overnights?)\b|\bshifts?\b|\bbonus\b|\bremote\b|\bhybrid\b|on-?site|\$\s?\d|\bhiring\b|\btemp(?:orary)?\b|\bcontract\b|\bseasonal\b|provided\b|\ballowance\b|\bbenefits\b.*!|\blocations?\b|\bper hour\b|\d\s?[ap]\.?m\b|\b20\d\d\s?-\s?(?:20)?\d\d\b|\b(?:all genders|gn|[mwfdx](?:\/[mwfdx]){1,3})\b|\breq(?:uisition)?\b|\bjob id\b|\brequired\b|\bmonth position\b|^[^\p{L}]*$`;
const IS_JOB_TERMS = new RegExp(JOB_TERMS, 'iu');
/** A part that is only an office code ("SPE", "G1"); "RN" and "CNA" are the job itself. */
const IS_CODE = /^(?!(?:RN|LPN|LVN|CNA|HHA|PCA|EMT|CDL|QA|HR|IT|ICU|ER|OR|SDET|UX|UI|MSW|LCSW)$)(?:[A-Z]{3,6}|[A-Z]\d{1,3})$/;
const PLACE = /,\s*[A-Z]{2}\.?$/;

/** The job's title as a person would say it: without its hours, bonus, place or number ("Registered Nurse (RN) - Full-Time - Days"). */
export function saidTitle(title: string, company = ''): string {
  const bare = squash(title)
    .replace(/\s*[([]([^()[\]]*)[)\]]/g, (all, inside: string) => (IS_JOB_TERMS.test(inside) ? '' : all))
    .replace(/\s*#\s?\d+\b/g, '')
    // "079 - Cashier", "NWN661 - Technician", and "Driver-6037" at the other end.
    .replace(/^[A-Z]{0,4}\d{2,}\s+[-–—:]\s*/, '')
    .replace(/(?<=\p{L})\s?-\s?\d{3,}$/u, '')
    .replace(/:\s[^:]*$/, (rest) => (/\d\s?[ap]\.?m\b/i.test(rest) ? '' : rest));
  // A dash with a space on either side starts a new part: "Service Rep- Rewards", "Attendant -Part-Time".
  const parts = bare.split(/\s+[-–—|]+\s*|(?<=[\p{L})])[-–—|]+\s+/u);
  // "$25 Hourly - Caregiver": the pay is not the job.
  while (parts.length > 1 && /^\$/.test(parts[0]!)) parts.shift();
  const [first = '', ...rest] = parts;
  const employer = letters(company);
  const names = (part: string) => employer.length > 3 && letters(part).length > 3 && (letters(part).startsWith(employer) || employer.startsWith(letters(part)));
  const more = rest.filter((part) => part && !IS_JOB_TERMS.test(part) && !PLACE.test(part) && !IS_CODE.test(part) && !names(part));
  const [head = '', ...tail] = first.split(/,\s+/);
  // ", Birmingham, AL" at the end of the first part, and ", 2nd Shift" or ", G1".
  const placed = PLACE.test(first) && tail.length > 1 ? tail.slice(0, -2) : tail;
  const main = [head, ...placed.filter((part) => !IS_JOB_TERMS.test(part) && !IS_CODE.test(part))].join(', ');
  const kept = [main, ...more]
    .join(' - ')
    .replace(/^(?:(?:part|full)[- ]time|ft|pt|prn|(?:1st|2nd|3rd|first|second|third) shift)\s+(?=\p{L})/iu, '')
    .replace(/(?<=\p{L}{3})[-\s]+(?:(?:part|full)[- ]time|ft|pt|prn|pd|(?:1st|2nd|3rd|first|second|third|swing|night|day|evening) shift)$/iu, '');
  return squash(kept).replace(/[\s,;:–—-]+$/, '') || squash(title);
}

export const LEGAL = /(?:,\s*|\s+)(?:inc(?:orporated)?|l\.?l\.?c|l\.?l\.?p|ltd|p\.?l\.?c|n\.?a|gmbh|pbc|corp)\.?$/i;
/** What a job board adds to an employer's name: "Acme Careers Page", "Acme (All)", "Acme / United States". */
const BOARD_WORDS = /\s+(?:global\s+)?(?:job board|careers?(?: (?:page|site)(?:\s+us)?)?|career opportunities|external (?:website|careers?|site)|\d{6,})$|\s*\((?:all|us|usa|careers)\)$|\s+\/\s+(?:united states|us|usa)$/i;
/** The company as people say it: "Acme, Inc." is "Acme". */
export function saidCompany(company: string): string {
  let said = squash(company);
  for (let was = ''; was !== said; ) {
    was = said;
    said = said.replace(LEGAL, '').replace(BOARD_WORDS, '').replace(/\s*[-–—]\s+[A-Z][\p{L}. ]*,\s[A-Z]{2}$/u, '').replace(/[,\s]+$/, '');
  }
  return said || squash(company);
}

/** Words that end like a past-tense verb and describe a thing or a person instead. */
const NOT_DONE = /^(?:experienced|skilled|certified|licensed|detailed|dedicated|advanced|motivated|required|based|united|registered|qualified|accomplished|seasoned|talented|related|limited|\w*eed|\w*[- ]\w*)$/i;
/** Said of the person whatever follows: "Awarded Employee of the Month", "Named top seller". "I awarded" would turn it around. */
const DONE_TO_THEM = /^(?:awarded|named|nominated|honou?red|rated|voted|elected|entrusted|tasked|employed|commended|credited)$/i;
/** Said of the person before these: "Promoted to lead", "Hired as a cook". "Promoted products" and "Hired staff" are their own doing. */
const DONE_BEFORE = /^(?:promoted|hired|recruited|appointed|selected|recogni[sz]ed|assigned|invited|trusted|asked|praised|transferred|considered)$/i;
const DONE_AFTER = /^(?:to|as|for|from|among|amongst|within|into|with|in|at|after|through|out|over|because|internally|once|twice|again)$/i;
const TIMES = /^times\b/i;
const doneToThem = (verb: string, next: string, then: string) => DONE_TO_THEM.test(verb) || (DONE_BEFORE.test(verb) && (DONE_AFTER.test(next) || TIMES.test(then)));
const PAST = /^(?:\w{2,}ed|led|built|ran|wrote|made|kept|took|taught|sold|won|grew|drove|oversaw|began|brought|cut|set|troubleshot|held|gave|met|spoke|found|dealt|put|sent|spent|did|got|rang|rebuilt|rewrote|undertook)$/i;
/** The line is told of now ("Answer 60 calls a day"), which is untrue of a job that has ended. */
export const saidOfNow = (line: string) => !line.split(' ').slice(0, 2).some((w) => PAST.test(w) || /^read$/i.test(w));
/** Verbs of a present job that can't be read as a thing at the start of a line. */
const NOW =
  /^(?:manage|develop|maintain|provide|assist|perform|create|prepare|ensure|coordinate|conduct|operate|write|teach|oversee|collaborate|deliver|analyze|investigate|execute|implement|supervise|organize|communicate|serve|resolve|identify|verify|diagnose|install|administer|assemble|keep|bring|build|make|give|run|take|carry|enter|translate|educate|explain|precept|mentor|sterilize|restock|inspect|unload|troubleshoot|negotiate|hire|handle|respond|connect|haul|secure|answer|greet|collect|reconcile|calculate|tutor|interview|fabricate|sell|drive)$/i;
/** Verbs that are things as often ("Lead a team", "Lead cook"): said as a verb only before a word that needs one. */
const NOW_OR_THING = /^(?:lead|help|own|clean|cook|close|repair|launch|partner|support|test|train|read|draft|design|order|move|load|ring|scan|stock|pack|care|patch|log|set|use|plan|process|request|review|report|schedule|track|monitor|update|check|file|e-file|chart|work|average|post|call|do|cut|act|triage|research)$/i;
const NEEDS_VERB = /^(?:an?|the|all|every|each|their|our|my|up|out|with|for|in|on|as|new|daily|weekly|monthly|incoming|over|about|between|closely|and|\d[\d,.%+$kKmM]*|\$\d.*)$/i;
/** With "and" and a second verb they are both verbs: "Load and unload trailers", "Scan and track inventory". */
const pair = (word: string, next: string, then: string) => /^and$/i.test(next) && (NOW.test(then) || NOW_OR_THING.test(then)) && NOW_OR_THING.test(word);
/** Before a word in the plural these few are always verbs: "Read blueprints", "Move pallets". "Order forms" and "Test cases" are things. */
const WITH_PLURAL = /^(?:read|move|train|scan|pack|help|clean|own|launch|close)$/i;
/** "Lead cook", "Support staff", "Order entry", "Design of": a thing or a person, whatever the lines around it say. */
const THING_AFTER = /^(?:of|entry|staff|desk|work|improvements?|management|automation|\w*(?:er|or|ist|ian|ant|cook|nurse|tech)s?)$/i;
/** "Test cases written", "Work orders closed": what was done to a thing, so the first words name it. */
const DONE = /^(?:\w{3,}ed|written|kept|built|made|run|sent|drawn|taken|given|held)$/i;
const thingDone = (word: string, next: string, then: string, after: string) => NOW_OR_THING.test(word) && /^[a-z]{3,}[^s\W]s$/i.test(next) && DONE.test(then) && !/^(?:by|in|at|from|on|to|with)$/i.test(after);
const isVerb = (word: string, next: string, then: string, amongVerbs: boolean) =>
  (amongVerbs && NOW_OR_THING.test(word) && !!next && !THING_AFTER.test(next)) ||
  // "Support for 40 users", "Work on time", "Report in Excel" can be things; "Care for 4 patients" and "Work with nurses" can't.
  PAST.test(word) || NOW.test(word) || (/^test$/i.test(word) && /^[A-Z]{2,}$/.test(next)) || pair(word, next, then) || (WITH_PLURAL.test(word) && /^[a-z]{3,}[^s\W]s$/.test(next)) || (NOW_OR_THING.test(word) && NEEDS_VERB.test(next) && (!/^(?:for|in|on|as|and|with)$/i.test(next) || /^(?:care|work|act)$/i.test(word)));

/**
 * "I cared for 4 patients": the line said in the first person, or null when it doesn't start with a plain verb.
 * `amongVerbs`: the job's other lines start with verbs, so "Design pump housings" is one too.
 */
export function firstPerson(line: string, amongVerbs = false): string | null {
  const [first = '', second = '', third = '', fourth = '', fifth = ''] = line.split(' ');
  const adverb = /^[a-z]+ly$/i.test(first);
  const verb = adverb ? second : first;
  const next = adverb ? third : second;
  const then = (adverb ? fourth : third).replace(/,$/, '');
  const after = adverb ? fifth : fourth;
  // "Trained by the lead": done to them, so "I trained by" would be wrong.
  if (/^by$/i.test(next) || doneToThem(verb, next, then)) return null;
  if (!/^[a-z]+(?:-[a-z]+)?$/i.test(verb) || NOT_DONE.test(verb.replace(/^e-file$/i, 'file')) || !isVerb(verb, next, /^of$/i.test(after) || !after ? '' : then, amongVerbs)) return null;
  if (thingDone(verb, next, then, after)) return null;
  // "LED lighting" and other names in capitals are no verb.
  if (first.length > 1 && first === first.toUpperCase()) return null;
  return `I ${first[0]!.toLowerCase()}${line.slice(1)}`;
}
