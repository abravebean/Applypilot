/**
 * Night and weekend jobs, as the posting says it: in the title, in its shift or schedule line, or as "night shift".
 * "Must be able to work nights, weekends and holidays" is about being available, "overnight travel" is no shift, and
 * "no nights or weekends" is the opposite: none of those count.
 */
export interface Shifts {
  night: boolean;
  weekend: boolean;
}

const NIGHT_WORD = String.raw`(?:nights?|over-?nights?|noc|graves?|graveyard|(?:3rd|third)(?: shift)?(?! (?:weekend|week|sat|sun|holiday|floor|grade|party|year)))`;
const WEEKEND_WORD = String.raw`(?:(?:double )?weekend(?:s|er)?|wknds?)`;
const SAT = String.raw`sat(?:urday)?s?`;
const SUN = String.raw`sun(?:day)?s?`;
/** "Sat & Sun", "Fri-Sun", "Saturday through Monday", "Saturdays only". Not "Monday to Saturday" or "Sunday - Thursday": a work week. */
const WEEKEND_DAYS = String.raw`${SAT}\s*(?:&|and|\/|,|-|–|—)\s*${SUN}\b(?!\s*(?:-|–|—|to|thru|through)\s*(?:tue|wed|thu|fri))|\bfri(?:day)?s?\s*(?:-|–|—|to|thru|through|&|\/)\s*(?:${SAT}|${SUN}|mon(?:day)?)|\b${SAT}\s*(?:-|–|—|to|thru|through)\s*(?:${SUN}|mon(?:day)?)\b|\b${SUN}\s*(?:&|and|\/)\s*${SAT}|\b(?:${SAT}|${SUN})\s*only`;

const NIGHT_TITLE = /\b(?:nights?|over[- ]?nights?|noc|nocturnists?|graves|graveyard|3rd shift|third shift|(?:2nd|second) (?:and|&|or) 3rd|1st,? (?:&|and|or|2nd,? (?:&|and|or)?) ?3rd)\b/i;
/** A network operations center, a camp, a bar's Friday night, a trip. */
const NOT_NIGHT_TITLE = /\bNOC (?:engineer|analyst|operator|manager|lead|specialist|support|supervisor|administrator)|\b(?:network|engineer\w*|analyst|tier \d)\b[^()]{0,30}\bNOC\b(?! shift)|\bNOC\b.*\bnetwork|\bnetwork operations\b|\b(?:night ?life|night ?clubs?|fright nights?|night market|night school|game nights?|overnight (?:\w+ )?camps?|overnight (?:travel|trips?))\b|(?<!\bin[- ])\bhome (?:every |most )?nights?\b|\bhome nightly\b/i;
const WEEKEND_TITLE = new RegExp(String.raw`\b${WEEKEND_WORD}\b|\b(?:${WEEKEND_DAYS})`, 'i');
/** "Saturday Receptionist", "Team Member (Sundays 2p-6p)": a weekend day and no other. */
const ONE_WEEKEND_DAY = /\b(?:saturdays?|sundays?)\b/i;
const OTHER_DAY = /\b(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri)(?:days?)?\b|\b(?:every|e\/o) other\b|\bweekdays?\b|\bafter[- ]school\b/i;
/** "Home Weekend Reset", "weekend rotation", "every other weekend": a week's work with some weekends in it. */
const NOT_WEEKEND_TITLE = /\bhome (?:on |every |most )?weekends?\b|\bweekends? (?:home(?! health| care| hospice)|off|reset|rotat\w+)|\brotating weekends?|\b(?:every|e\/o) (?:other|\d\w\w|third|fourth) weekends?|\beoweo?\b|\bdays? off\b|\bweekends? (?:getaway|sale|warriors? camp)/i;
/** "No nights, weekends or holidays", "nights and weekends off", "closed Sundays". Up to the end of its own clause. */
const NONE = /\b(?:no|not|never|without|zero|free of|n['’]t|don['’]t|isn['’]t)\b[^.!?;:•|\n(]{0,60}$|\bclosed\b[^.!?;•|\n]{0,20}$/i;
/** "Nights 7 on/7 off" is a week of nights and a week free. */
const OFF = /^(?![^.!?;:•|\n]{0,20}\bon\b[^.!?;:•|\n]{0,20}\boff\b)[^.!?;:•|\n]{0,30}\b(?:off|closed|free|optional)\b|^(?: \w+)?\s*:\s*(?:no|none|n\/a)\b/i;

/** Being available, now and then, or what is paid on top: not the job's own hours. */
const MAYBE = /\b(?:(?:many|some|most) of our|abl(?:e|ility)|ability|willing\w*|flexib\w*|availab(?:le|ility) (?:to|for|on|during)|open availability|may|might|could|occasional\w*|sometimes|if (?:needed|necessary|required)|as (?:needed|required|necessary)|when (?:needed|necessary|required)|on[- ]call|rotat\w+|periodic\w*|including|to include|inclusive|cover(?:age|ing)?|differentials?|premiums?|bonus(?:es)?|incentives?|extra pay|additional (?:pay|compensation)|travel\w*|stays?|guests?|quiet|varied|varying|variable|supervis\w+ of|some|includes|at least|minimum|per month|a month|increase|than|1 in \d|every third|days? off|step\w* away|tired of|optional|per night|each night|a night|overnight camps?|camp|support campers|every other|alternat\w+|e\/o|(?:one|a|1|single|(?:one|two|2) out of) weekend|(?:three|four|[34])[- ]day weekends?|\d\w\w weekend|third weekend|fourth weekend)\b/i;
/** Words that only make sense of another shift: "3rd shift: +$2.00", "$1.75 for nights". */
const PAID_MORE = /\+ ?\$|\$ ?\d[\d.]*(?:\/hr|\/hour| per hour| an hour)? (?:extra|more|for|on|shift)/i;

/** The line that names the job's hours: "Shift: Nights", "Work Schedule: Fri-Sun 7p-7a", "Hours - overnight". */
const FIELD = /^\W*(?:(?:job|work|working|primary|scheduled|available|open|current|position|employee|assigned|typical|standard|weekly|the|our) )*(?:tour of duty|shifts?|schedule|hours|work days|days)(?: (?:type|available|availability|details|times?|schedule|hours|days|requirements?|needed|and schedule|\/ ?schedule))*(?: ?\([^)]{0,30}\))?\s*(?::|-|–|—|is\b|are\b)\s*(.{2,120})/i;
/** What a line adds about weekends, days off or overtime, which must not hide its hours: "7pm-7:30am with rotating weekends", "(3 days on, 2 days off)". */
const BY_THE_WAY = new RegExp(
  [
    String.raw`\((?=[^()\n]*(?:\$|overtime|\bOT\b|rotat|\bdays? (?:on|off)|weekend|weekly|bi-?weekly))(?![^()\n]*\d ?[ap]\.?m)[^()\n]*\)`,
    String.raw`(?:[,;|–-] ?)?\b(?:(?:with|plus|and|working|including|to include|incl\.?|w\/) ?){0,2}(?:(?:off|some|rotating|alternating|occasional|every|other|third|3rd|2nd|4th|e\/o) ?){0,3}\b(?:weekends?|holidays?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)\b(?:,? ?(?:and|&|\/)? ?(?:some )?(?:weekends?|holidays?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)\b)*(?: (?:rotating|rotations?|required|off))*`,
    String.raw`\b(?:consecutive )?days? off\b|\b\d days? on\b|\brotating (?=(?:over-?)?nights?\b|3rd|third)|\bvariable days\b|\bthree 12[- ]hour shifts\b`,
    String.raw`\bmust be (?:available|able) to work(?= [^.;\n]{0,40}\d ?p\.?m)|\bbe willing to work(?= [^.;\n]{0,40}\d ?p\.?m)`,
  ].join('|'),
  'gi',
);
/** "6am-6pm or 6pm-6am", "2 PM to 10 PM": other hours beside the night ones. */
const DAY_CLOCK = /\b\d{1,2}(?::\d\d)? ?[ap]?\.?m?\.? ?(?:-|–|—|to|until|till|thru|through) ?\d{1,2}(?::\d\d)? ?p\.?m?\b|\bdays?[- ]shift/i;
/** The next field of a run-on line: "Shift: Day Weekend Requirement: As Needed". */
const NEXT_FIELD = /\s+[A-Z][\w/]*(?: [A-Z][\w/]*){0,3}\s*:.*$/;

/** "Approximately 1 hour per night. Flexible start after 5:30pm": offices cleaned in the evening. */
const AN_EVENING = /\b(?:[1-5](?:\.\d+)?|one|two|three|four|five) ?(?:hours?|hrs?) (?:per|a|each|every) night\b/gi;

/** Late evening to morning: "11pm-7am", "7P-7:30A", "22:45-07:15", "10 PM to 6:30 AM". */
const CLOCK = /(?:\b|(?<=\b(?:mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)(?:day)?))(?:(?:6|7|8|9|10|11)(?::?[0-5]\d)? ?p\.?m?\.?|12(?::?[0-5]\d)? ?(?:a\.?m?\.?|midnight)|(?:18|19|20|21|22|23):?[0-5]\d|5(?::?[0-5]\d)? ?p\.?m?\.?(?= ?(?:-|–|—|to|until|till|thru|through) ?5(?!\d))) ?(?:-|–|—|to|until|till|thru|through) ?(?:(?:0?[4-9]|10)(?::?[0-5]\d)? ?a\.?m?\b|0[5-9]:?[0-5]\d\b)/i;

const NIGHT_SHIFT = /\b(?:over-?nights?|nights?|noc|graveyard|3rd|third)[- ](?:shifts?|position|schedule)\b|\b(?:days?|evenings?|swings?|2nd|second)(?: shifts?)? ?(?:,|&|and|or|\/)+ ?(?:and |or )?(?:over-?nights?|nights?|3rd|third) shifts?\b|\b(?:over-?nights?|nights?) ?(?:,|&|and|\/)+ ?(?:and |& )?weekends? shifts?\b/gi;
const WEEKEND_SHIFT = new RegExp(String.raw`\bweekend(?:[- ](?:only|day|night|morning|evening|overnight|double|part[- ]time))*[- ](?:shifts?|position|package|program|warriors?|crew|schedule|option)\b|\b(?:only|just) (?:on )?weekends\b|\bweekends only\b|\bevery weekend\b|\bdouble weekends?\b`, 'gi');

/** Which other hours a title names: "(1st Shift)", "Day Shift", "PM Part-Time". Then the text's other shifts are other jobs. */
const OTHER_HOURS = /\b(?:1st|first|2nd|second|day|days|daytime|morning|afternoon|evening|evenings|swing|am|pm)(?:[- ]shift)?\b/i;
const OTHER_SHIFT = /\b(?:1st|first|2nd|second|day|daytime|morning|afternoon|evening|swing)[- ]shift\b|\b(?:days|evenings|daytime)\b|[-–—,(|] ?day\)?$/i;
const WEEKDAYS = /\bmon(?:day)?s? ?(?:-|–|—|to|thru|through) ?fri(?:day)?s?\b|\bweekdays?\b/i;

/** The clause around a match, so "may" in the next sentence says nothing about it. */
const around = (line: string, at: number, length: number): { before: string; after: string } => ({
  before: /(?:[^.!?;•|]|\.(?=\d))*$/.exec(line.slice(Math.max(0, at - 110), at))![0],
  after: /^(?:[^.!?;•|]|\.(?=\d))*/.exec(line.slice(at + length, at + length + 70))![0],
});
/** "Saturday and Sunday, 9:00 AM - 5:00 PM" on a line of its own, under "Schedule:". */
const WEEKEND_LINE = new RegExp(String.raw`^\W*(?:${SAT}\s*(?:&|and|\/|-|–|—|to)\s*${SUN}|fri(?:day)?s?\s*(?:-|–|—|to|thru|through)\s*${SUN})\b[^a-z]{0,6}(?:\d|flexible|day|evening|night|only|$)`, 'i');
/** "Sat7:00 AM - 7:00 PM": a security company's list of the days worked, one a line, day and hour run together. */
const DAY_LINE = /^\W*(mon|tue|wed|thu|fri|sat|sun)[a-z]{0,6}\d{1,2}:\d\d ?[ap]\.?m/i;
const plainly = (line: string, at: number, length: number): boolean => {
  const { before, after } = around(line, at, length);
  if (/^\W*availability\b/i.test(after) || /\b(?:off|one|a|1|single|every other|\d\w\w|(?:three|four|[34])[- ]day)\s*$/i.test(before)) return false;
  return !NONE.test(before) && !OFF.test(after) && !MAYBE.test(before + ' ' + after) && !PAID_MORE.test(before + after);
};
const saysShift = (line: string, re: RegExp): boolean => [...line.matchAll(re)].some((m) => plainly(line, m.index, m[0].length));

const titled = (title: string, re: RegExp, not: RegExp): boolean => {
  const m = re.exec(title);
  return !!m && !not.test(title) && !NONE.test(title.slice(0, m.index)) && !OFF.test(title.slice(m.index + m[0].length));
};
const NIGHT_FIELD = new RegExp(String.raw`\b${NIGHT_WORD}\b`, 'i');
const WEEKEND_FIELD = new RegExp(String.raw`\b${WEEKEND_WORD}\b|\b(?:${WEEKEND_DAYS})`, 'i');

export function shiftsOf(title: string, text: string): Shifts {
  // "Certified Nursing Assistant (Full Time, 11pm - 7am)" says it in hours alone.
  const night = titled(title, NIGHT_TITLE, NOT_NIGHT_TITLE) || titled(title, CLOCK, NOT_NIGHT_TITLE);
  const weekend = titled(title, WEEKEND_TITLE, NOT_WEEKEND_TITLE) || (titled(title, ONE_WEEKEND_DAY, NOT_WEEKEND_TITLE) && !OTHER_DAY.test(title));
  const out = { night, weekend };
  if ((night && weekend) || !/\b(?:nights?|over-?nights?|noc|grave|3rd|third|weekend|wknd|sat|sun|saturdays?|sundays?|[ap]\.?m?)\b|\d[ap]m?\b|\d:\d\d/i.test(text)) return out;
  // The title settles the hours it names; what the text lists beside them are the company's other shifts.
  const nightOpen = !night && !OTHER_SHIFT.test(title) && !(OTHER_HOURS.test(title) && /\bshift\b/i.test(title));
  const weekendOpen = !weekend && !WEEKDAYS.test(title) && !NOT_WEEKEND_TITLE.test(title) && !WEEKEND_TITLE.test(title);
  const days = new Set<string>();
  for (const line of text.split('\n')) {
    const day = DAY_LINE.exec(line)?.[1]?.toLowerCase();
    if (day) days.add(day);
  }
  // Only weekend days are on the list.
  if (weekendOpen && days.size && [...days].every((d) => d === 'sat' || d === 'sun')) out.weekend = true;
  const nightIn = (line: string): boolean => {
    const field = FIELD.exec(line)?.[1]?.replace(NEXT_FIELD, '').replace(AN_EVENING, ' ');
    const m = field ? NIGHT_FIELD.exec(field) : null;
    if ((m && plainly(field!, m.index, m[0].length)) || saysShift(line, NIGHT_SHIFT)) return true;
    const clock = CLOCK.exec(line);
    return !!clock && plainly(line, clock.index, clock[0].length) && !/\b(?:open|store|quiet|noise|curfew|call|between)\b/i.test(line);
  };
  for (const line of text.split('\n')) {
    if (out.night && out.weekend) break;
    const field = FIELD.exec(line)?.[1]?.replace(NEXT_FIELD, '').replace(AN_EVENING, ' ');
    if (weekendOpen && !out.weekend) {
      const m = field ? WEEKEND_FIELD.exec(field) : null;
      if ((m && plainly(field!, m.index, m[0].length)) || saysShift(line, WEEKEND_SHIFT) || (WEEKEND_LINE.test(line) && plainly(line, 0, 1))) out.weekend = true;
    }
    if (nightOpen && !out.night) out.night = nightIn(line) || (CLOCK.test(line) && !DAY_CLOCK.test(line) && nightIn(line.replace(BY_THE_WAY, ' ')));
  }
  return out;
}
