/**
 * Pay and workplace, read from what a posting itself says. Nothing is estimated: a posting that states no
 * pay gets none. Pay is US dollars only; amounts outside believable salary or hourly bounds (funding rounds,
 * 401k, sign-on bonuses, budgets) are ignored.
 */
export interface Pay {
  min: number;
  max: number;
  period: 'year' | 'hour';
  currency: 'USD';
}

const ANNUAL = { lo: 20_000, hi: 1_000_000 };
const HOURLY = { lo: 10, hi: 500 };
/** The federal minimum wage; a server's $2.13 before tips is not what the job pays. */
const LEGAL_MINIMUM = 7.25;

/** "$120,000", "$120k", "$38.50" → number; null when not a dollar amount. */
function amount(raw: string): number | null {
  const m = /^\$?\s*([\d,]+(?:\.\d+)?)\s*([kK])?$/.exec(raw.trim());
  if (!m) return null;
  // "$80,0000" and "$170,00" are slips: which digit is wrong can't be known.
  if (m[1]!.includes(',') && !/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(m[1]!)) return null;
  const n = Number(m[1]!.replace(/,/g, ''));
  // "$115,000K" is a slip for $115,000.
  return Number.isFinite(n) ? (m[2] && n < 1000 ? n * 1000 : n) : null;
}

const MONEY = String.raw`\$\s?\d(?:[\d,]*\d)?(?:\.\d+)?\s?[kK]?`;
/** A unit between the two ends: "$25/hr - $30/hr", "$120,000 USD - $150,000 USD". */
const UNIT = String.raw`(\s*(?:USD|\/?\s?[hy]r\b\.?|hour\b|\/\s?(?:hour|year|h)\b|per\s+(?:hour|hr\b\.?|year|annum)|an\s+hour|a\s+year|hourly|annually)\s*)?`;
const RANGE = new RegExp(String.raw`(${MONEY})${UNIT}\s*(?:-|–|—|(?:up\s+)?to|and|&)\s*(${MONEY.replace('\\$', '\\$?')})(?!\d|\s?\([kb]\)|\s*days?\b)`, 'gi');
const ONE_SIGN = /(?<![\d.,$€£]\s?)(?<!\b(?:CAD|AUD|NZD|EUR|GBP|CA|C|A)\s?)(\d{2,3},\d{3}|\d{2}\.\d{2})(\s*(?:-|–|—|to)\s*)\$\s?(\d[\d,]*(?:\.\d+)?)/g;
const SINGLE = new RegExp(String.raw`(${MONEY})`, 'g');
const HOURLY_WORDS = /^\s*\+?\s*(?:USD\s*)?[(–-]?\s*(?:\/\s?(?:per\s+)?(?:hr|hour)|hr\b|hour\b|(?:paid\s+)?per\s+(?:hour|hr\b)|an\s+hour|hourly|\/h\b)/i;
const YEARLY_WORDS = /^\s*\+?\s*(?:USD\s*)?(?:\/\s?(?:yr|year)|per\s+(?:year|annum)|annually|a\s+year)/i;
/** "Hourly range: $30.00-$35.00": the unit comes first. */
const HOURLY_BEFORE = /\bhour(?:ly)?\b[^.$]{0,50}$/i;
/** Paid by another unit: "$300 - $400 per day", "$20K to $100K a month". "$90,000 - $160,000 + Per Diem" adds one. */
const OTHER_UNIT = /^(?!\s*\+\s+per diem)\s*\+?\s*(?:[A-Z]{3}\s*)?(?:(?:\/\s*|per\s+)(?!(?:per\s+)?(?:the|hour|hr|year|yr|annum|annual|h\b))[a-z]|(?:an?|each)\s+(?:month|week|day|shift|visit|session|class)\b)/i;
/** "Daily rate: $110.40 - $133.84", "Weekly pay: $900": the other unit comes first. "Weekly pay: $22 - $25" says when, not how much. */
const OTHER_BEFORE = /\b(?:daily|per diem|(?:bi-?)?weekly|monthly)\s+(?:(?:base|starting|pay)\s+)?(?:rate|pay|wages?|salary)(?:\s+(?:of pay|range))?\s*(?:is|of|from|:|-|–|—)*\s*$/i;
const byOther = (before: string, values: readonly number[]): boolean => OTHER_BEFORE.test(before) && values.every((v) => v >= 60 && v < ANNUAL.lo);
/** "($400 weekly)", but not "$70,000 + monthly bonus". */
const BY_WEEK = /^\s*(?:bi-?)?(?:weekly|monthly)\b(?!\s+(?:pay|bonus|commission|variable|incentive))/i;
/** Words right before an amount that say it isn't pay. */
const NOT_PAY = /(?:(?:raised|funding|series\s+[a-z]|revenue|valuation|bonus|budget(?!ed (?:(?:pay|salary|compensation) )?(?:range|for \$)|ed for\s*$|ed pay|(?:ed)? for (?:this|the) (?:position|role|job) is)|stipend|allowance|reimburse|repayment|forgiveness|relocation|401\s?\(?k|equity|grant|invest)[^.$]{0,40}|bonus(?:es)?\.\s*\(\s*)$/i;
/** What the job handles or covers, not what it pays: "deals of $50,000-$200,000", "$100,000 - $500,000 contracts". */
const NOT_PAY_BEFORE = /\b(?:(?:sales|annual|revenue|production|monthly)\s+(?:goals?|quotas?|targets?)\s+(?:of|from|between)|quota(?:\s+(?:of|from|between))?|(?:doing|generat(?:es?|ing)|grossing)\s+(?:over|more\s+than|at\s+least)(?=[^.]*$)|totall?ing(?:\s+(?:over|up\s+to))?|(?:grew|grow|growing)\s+[^.$]{0,30}\s+from|(?:deals?|loans|contracts|projects|accounts|insurance|coverage)\s+(?:size[sd]?\s+)?(?:of|from|between|worth|valued(?:\s+at)?|ranging(?:\s+from)?|up\s+to))\s*$|\b(?:deals?|contract\s+(?:values?|renewals?)|book\s+of\s+business|sales\s+will\s+be|ACVs?|clients\s+commit|commitments\s+of|paying\s+out|earning\s+(?:under|less)|(?:estimated|total)\s+value|up\s+to\s+a\s+maximum)\b[^.$]{0,40}$|\bclos(?:ing|ed)\b[^.$:]{0,30}$|\bspend(?:s|ing)?\s+(?:over\s+|up\s+to\s+|more\s+than\s+)?$/i;
const NOT_PAY_AFTER = /^\s*(?:in|of|towards?|for)\s+(?:your\s+)?(?:student\s+loans?|tuition)\b|^\s*(?:(?!plus\b|and\b|with\b)[a-z]+\s+){0,2}(?:stipend|allowance)\b|^\s*bonus\s+(?:after|upon|once|when|paid|at|every)\b|^\s*(?:for|during|in)\s+(?:the\s+|your\s+)?first\s+[\d-]+\s+weeks?\b|^(?:\+\s?|\s)opportunities\b(?!\s+(?:for|to)\b)|^\s*(?:equity\s+|USD\s+)?(?:grant(?!-funded)|investment)\b|^\s*\+?\s*(?:ACV|ARR|TCV|FDV|GMV|in\s+annual\s+contract|(?:in|or\s+more\s+in)\s+(?:new\s+sales|incentives|commissions?)|(?:(?:net[- ]new|annual)\s+)?deals|contracts|deals|loans|projects|budgets?|portfolios?|accounts|in\s+(?:revenue|sales|funding|assets)|(?:life\s+)?insurance|sign[- ]on|signing|(?:residential\s+|commercial\s+)?book\s+of)\b|^(?:\s*(?:\/|per\s+|an?\s+)\s?(?:year|yr)|\s*annually)?\s+in\s+(?:annual\s+|new\s+)?(?:revenue|sales|funding|assets)\b/i;
/** Life insurance: "1x annual salary up to $100k", "equal to one-time annual salary, up to $500,000". */
const TIMES_SALARY = /\b(?:\d(?:\.\d)?\s?x|times|one[- ]time)\s+(?:your\s+)?(?:annual\s+|base\s+)*(?:salary|pay|earnings)\b[^.$]{0,25}$/i;
/** Dollars of another country, before ("CAD $", "C$") or after the amount. */
const FOREIGN = 'CAD|AUD|NZD|SGD|HKD|MXN|TWD|ISK|INR|PHP|COP|CLP|BRL|ZAR';
const FOREIGN_BEFORE = new RegExp(`\\b(?:(?:${FOREIGN})\\s*|CA?|AU?|NZ|SG?|HK|MX|NT)$`);
const FOREIGN_AFTER = new RegExp(`^\\s*(?:(?:/\\s?|per |a )(?:year|annum|hour|hr)|annually)?\\s*\\(?(?:in )?(?:${FOREIGN})\\b`);
/** "$130,500 AUD base with on-target earnings at $217,500", "Canada: $140,000": still the other country's dollars, unless USD follows. */
const FOREIGN_NEAR = new RegExp(`\\b(?:${FOREIGN})\\b[^.$:]{0,40}$|\\bCanad(?:a|ian)(?: (?:only|range|residents))?\\s*:\\s*$`);
const DOLLARS_AFTER = /^\s*\(?USD\b/;
/** A label that starts afresh: "relocation assistance Salary: $180,000" is a salary, not relocation money. */
const PAY_LABEL = /.*\b(?:salary(?: and bonus)?|compensation|pay range|base pay|hourly rate)\b/i;
/** Words near an amount that say it is pay. */
const PAY_WORDS = /\b(salary|pay|compensation|wage|base|rate|range|ote|earn)[^.$]{0,40}$/i;

/** "$71,000-$80,000/salary", "$52,138 - $90,816/Prorated": the slash names no other unit. */
const SLASH_SALARY = /^\s?\/\s?(?:salary|salaried|prorated|pro-rated)\b/i;
/** "$100,000 salary": the word comes after. */
const SALARY_AFTER = /^\s*(?:(?:annual|base|yearly|starting)\s+)*salary\b(?!\s*(?:range\s*)?:)/i;
/** What a label calls pay: "Base Salary", "hourly pay rate", "Earnings Potential". */
const PAID = String.raw`(?:(?:hourly|annual|base|pay|starting)\s+)*(?:salary(?:\/hourly\s+rate)?|compensation|pay(?:\s+range)?|rate|wages?|earnings?(?:\s+potential)?)`;
const FIGURE = String.raw`\s*:?\s*\$?\s?(\d[\d,]*(?:\.\d+)?)`;
const UNIT_SAID = String.raw`(?:\s*(?:per hour|\/\s?(?:hr|hour|yr|year)|annually|per year))?`;
/** Both ends, each with its own label: "Minimum Salary: $28,480 Maximum Salary: $52,093", "Base Salary Min: 83000 Base Salary Max: 175000". */
const LABELLED_ENDS = new RegExp(
  String.raw`\b(?:(?:min(?:imum)?|starting)\s+${PAID}|${PAID}\s+min(?:imum)?)${FIGURE}${UNIT_SAID}[\s,;|–—-]*(?:mid(?:point)?\s+${PAID}\s*:?\s*\$?\s?\d[\d,.]*${UNIT_SAID}[\s,;|–—-]*)?(?:max(?:imum)?\s+${PAID}|${PAID}\s+max(?:imum)?)${FIGURE}(?![\d,])`,
  'gi',
);
/** "$82,477 (Minimum) - $115,974 (Midpoint) - $149,471 (Maximum)". */
const ENDS_IN_BRACKETS = /(\$\s?\d[\d,.]*)\s*\(min(?:imum)?\)(?:[\s,;–—-]|\band\b|\bto\b)*(?:\$\s?\d[\d,.]*\s*\(mid(?:-?point)?\)[\s,;–—-]*)?(\$\s?\d[\d,.]*)\s*\(max(?:imum)?\)/gi;
/** What an employer says of one end of its range, right after it: "$34.89 (Step 1) per hour to $42.08 (Step 10)", "$140,000 in our lowest geographic market to". */
const SAID_OF_END = /(\$\s?\d[\d,.]*\d(?:\s?\/\s?(?:hr|hour|yr|year))?|\b\d{5,6})\s*(?:\((?:step\s\d+|l\d\s(?:start|full)|(?:highly\s|non[\s_-]?)?experienced|entry[\s-]level)\)|in\s+(?:our|the)\s+(?:lowest|highest)\s+(?:geographic|cost)\s+(?:market|area|region)s?)/gi;
/** "Min $105k - Max $120k", "Low: $17.50/hour and High: $22.50/hour". */
const NAMED_ENDS = /\b(?:min(?:imum)?|low)\s*[:–-]?\s*(\$\s?\d[\d,.]*\d\s?k?(?:\s?\/\s?(?:hr|hour|yr|year))?)\s*(?:[-–—,;|l]|\bto\b|\band\b)?\s*(?:max(?:imum)?|high)\s*[:–-]?\s*(?=\$)/gi;
/** A salary field with no dollar sign: "Salary Description 65,000-75,000". Followed by a currency, it is that one. */
const BARE_RANGE = /\b((?:salary|pay|compensation)(?:\s+(?:description|range))?\s*:?\s*)(\d{2,3},\d{3})\s*(?:-|–|—|to)\s*(\d{2,3},\d{3})\b(?!\s*(?:[€£¥₹]|kr\b|(?!USD)[A-Z]{3}\b))/gi;

/**
 * "Pay Range $20—$24 USD", "Pay: $27.70": pay with no unit, common for shift work. Nobody is paid $24 a year, so it is
 * by the hour. But "$55 - $65" may be thousands, so a whole-dollar amount must be small, or the posting must speak of
 * hourly pay somewhere, or it is Greenhouse's own pay field ("$47—$60 USD"), which holds full amounts. A unit it does name ("$40 per visit") is never read as an hour.
 */
const NO_UNIT = { lo: 10, whole: 45, cents: 90, exact: 150 };
const PAY_NAMED = String.raw`\b(?:pay|comp range|salary|compensation|wages?|(?:base|hourly|starting|pay)\s+(?:rate|range))\b`;
const RANGE_LABEL = new RegExp(String.raw`${PAY_NAMED}[^.$]{0,45}$`, 'i');
const SINGLE_LABEL = new RegExp(String.raw`${PAY_NAMED}(?:\s+(?:rate|range|scale|description|transparency|starting|for this (?:[\w-]+ )?(?:role|position|job)|across the U\.?S\.?))*\s*(?:is|of|at|:?\s*(?:starts|begins|starting|beginning) at:?|[:–-](?:\s*start(?:s|ing)?(?:\s+(?:at|from))?)?)?\s*$`, 'i');
const SAYS_HOURLY = /\b(?:hourly|per hour|an hour|non-?exempt)\b/i;
const GREENHOUSE_FIELD = /^\$\d+(?:\.\d+)?—\$\d+(?:\.\d+)?$/;
const NOT_AN_HOUR = /^\s?\d{3}\b|^\.?\d|^\s*\+?\s*(?:million|billion|trillion|[mbt]\b|[mb]m\b|%|[\/x×]|USD\/|one[- ]time|gift|card|out of pocket|(?:half|full)[- ]day)|^[^.$\d]{0,25}(?:\b(?:per(?! the\b)|each|every)\b|\ba\s+(?:visit|day|week|month|session|shift|class|unit|point))/i;
const NOT_WAGES = /\b(?:(?:patients?|members?|customers?|clients?|you(?:['’]ll)?) pay|per|run rate|lunch|meal|diem|mileage|differential|premium|co-?pay|fee|discount|tips?|additional|extra|save)\b[^.$]{0,45}$/i;

function hourlyWithoutUnit(before: string, said: string, after: string, a: number, b: number, single: boolean, text: string): boolean {
  if (a < NO_UNIT.lo || b < a || b > a * 3) return false;
  if (byOther(before, [a, b])) return false;
  if (!(single ? SINGLE_LABEL : RANGE_LABEL).test(before) || NOT_WAGES.test(before) || NOT_AN_HOUR.test(after)) return false;
  // "$38.00 - $58.00": nobody writes the cents of a salary in thousands. "$73.00 - $115.00" for a manager may be one.
  const exact = !Number.isInteger(a) || !Number.isInteger(b) || (b <= NO_UNIT.cents && /\.\d\d(?!\d)/.test(said)) || (GREENHOUSE_FIELD.test(said.trim()) && /^\s?USD\b/.test(after));
  return b <= (exact || SAYS_HOURLY.test(text) ? NO_UNIT.exact : NO_UNIT.whole);
}

/** "Night shift differential – $10.00/hr", "$4/hour weekend differential": paid on top of a wage the posting doesn't say. "Pay with differential: $32/hr" is the wage. */
const DIFFERENTIAL_BEFORE = /(?<!\b(?:with|including|includes|incl\.?|plus|\+) (?:\w+ ){0,3})\bdifferentials?(?: pay| rate)?(?: \([^)]*\))?\s*(?:[:–—-]|of|is|are)?\s*(?:(?:up to|from|an?|additional|extra) )*$/i;
const DIFFERENTIAL_AFTER = /^\s*(?:\/\s?|per\s+|an\s+)?(?:hour(?:ly)?|hr)\s+(?:(?:night|evening|weekend|overnight|shift|2nd|3rd|second|third)\s+){0,3}differentials?\b(?!\s*(?:pay\s*)?(?:[-:–—=(]|of\b|\$))/i;
/** The small part of a travel nurse's pay that isn't a stipend. */
const TAXABLE_PART = /^\s*(?:\/\s?|per\s+|an\s+)?(?:hour(?:ly)?|hr)\s+taxable\b/i;

function period(before: string, after: string, values: number[]): 'year' | 'hour' | null {
  if (HOURLY_WORDS.test(after)) {
    // "earn up to an additional $10 per hour": a shift's extra, on top of a wage the posting doesn't say.
    if (/\b(?:additional|extra)\s*$/i.test(before)) return null;
    if (DIFFERENTIAL_BEFORE.test(before) || TAXABLE_PART.test(after) || (DIFFERENTIAL_AFTER.test(after) && !RANGE_LABEL.test(before))) return null;
    // Under $10 an hour is a wage only where the posting calls it one: "an extra $8 per hour" is on top of it.
    const lo = RANGE_LABEL.test(before) && !NOT_WAGES.test(before) ? LEGAL_MINIMUM : HOURLY.lo;
    return values.every((v) => v >= lo && v <= HOURLY.hi) ? 'hour' : null;
  }
  if ((OTHER_UNIT.test(after) && !SLASH_SALARY.test(after)) || BY_WEEK.test(after)) return null;
  if (byOther(before, values)) return null;
  if (HOURLY_BEFORE.test(before) && values.every((v) => v >= HOURLY.lo && v <= HOURLY.hi)) return 'hour';
  // "Compensation: $760,000 - $1,100,000 annually" for a surgeon.
  if (YEARLY_WORDS.test(after) && RANGE_LABEL.test(before) && values.length > 1 && values[0]! >= 300_000 && values[1]! <= 2 * values[0]! && values[1]! <= 2_000_000) return 'year';
  if (YEARLY_WORDS.test(after) || values.every((v) => v >= ANNUAL.lo && v <= ANNUAL.hi)) {
    return values.every((v) => v >= ANNUAL.lo && v <= ANNUAL.hi) ? 'year' : null;
  }
  return null;
}

/** "Total package: $184,500 - $100,000 salary": a dash between two amounts, not a range up to the second. */
const endsHigher = (before: string, a: number) => (amount(/(\$[\d,.]+\s?k?)\s*\D{1,3}$/i.exec(before)?.[1] ?? '') ?? 0) > a;

/** "Salary Range: $85,800 - $141,900" on a line of its own. */
const PAY_LINE = new RegExp(
  String.raw`^[^\p{L}\n$]{0,6}(?:(?:base|annual|hourly|target|starting|expected|estimated|typical)[ -]*)*(?:salary|pay ?(?:rate|scale)|pay|compensation|wages?|rate)(?: (?:range|rate|scale))?(?: \([^)\n]{1,30}\))?[ \t]*:[^\n$]{0,30}\$[^\n]*$`,
  'gimu',
);
const FOREIGN_WORD = new RegExp(`\\b(?:${FOREIGN}|Canad\\w+|Ontario|Toronto|Vancouver|Australia\\w*|Singapore|Mexico)\\b|\\bC\\$`);

/**
 * The line that names the pay, read by itself: a "sign-on bonus" above it or "per week" under it is about something else.
 * Only where the whole text gave nothing, and never under a heading for another country.
 */
function payOnItsLine(text: string): Pay | null {
  for (const m of text.matchAll(PAY_LINE)) {
    if (FOREIGN_WORD.test(text.slice(Math.max(0, m.index - 80), m.index + m[0].length))) continue;
    const line = m[0]
      .replace(/ \([^)]*\)(?=\s*:)/, '')
      .replace(/^([^:]*?)\b(?:pay ?)?(?:rate|scale)(?=[^:]*:)/i, '$1Pay rate')
      .replace(/:\s*from\s+(?=\$)/i, ': starting at ')
      .replace(/\/USD\/(annual|hour)ly/i, (_, unit: string) => (unit.toLowerCase() === 'annual' ? ' per year' : ' per hour'))
      .replace(/(,000)\/K\b/g, '$1')
      .replace(/(\$\d\d(?:\.\d+)?\s*[-–—]\s*\$?\d\d(?:\.\d+)?) per other\b/i, '$1');
    const pay = readPay(line);
    if (pay) return pay;
  }
  return null;
}

/** "The salary range for internal candidates is $24.39 to $28.91 per hour": not what someone from outside is paid. */
const FOR_STAFF = new RegExp(String.raw`(?<!\b(?:external|outside|new)\b[^.\n$]{0,40}|\b(?:placement|pay|data) (?:of|on|for) (?:our |current )?)\binternal (?:candidates?|applicants?|employees?|hires?|transfers?)\b(?![^.\n$]{0,40}\b(?:external|new|all)\b)[^.\n$]{0,50}${MONEY}(?:\s*(?:-|–|—|to|and)\s*\$?\s?\d[\d,]*(?:\.\d+)?)?(?:\s*(?:per hour|an hour|\/\s?(?:hr|hour|yr|year)|per year|annually|a year)(?!\w))?`, 'gi');

/** "$27 - $32 per other" at a posting that pays by the visit, the half day or the mile is no hour's pay. */
const BY_THE_PIECE = /\bper (?:visit|session|patient|mile|stop|unit|class|game)\b|\bhalf[- ]day\b|\bCPM\b/i;
const PER_OTHER = /(\$\d{2,3}(?:\.\d+)?) per other\b/gi;

/** A school's posting that counts days: "Salary: $106.00 - $126.16, 187 days per year", "the per diem rate will be $150.00". */
const COUNTS_DAYS = /\bdaily rate\b|\bper diem rate\b|\b(?:1[5-9]|2[0-6])\d days (?:per|a|\/) ?year\b|\bdays: ?(?:1[5-9]|2[0-6])\d\b/i;
const HUNDRED_AN_HOUR = /\$\s?1\d\d(?:\.\d\d)?\s*(?:\/\s?|per |an )h(?:ou)?r(?!ly rate)|\bhourly[^$\n]{0,40}\$\s?1\d\d(?!\d|,)/i;
/** $100 or more an hour is a day's pay where the posting counts days and never says an hour. */
const byTheDay = (pay: Pay | null, text: string): boolean => pay?.period === 'hour' && pay.min >= 100 && COUNTS_DAYS.test(text) && !HUNDRED_AN_HOUR.test(text);

export function parsePay(said: string): Pay | null {
  const whole = said.includes('per other') && BY_THE_PIECE.test(said) ? said.replace(PER_OTHER, '$1 per visit') : said;
  const text = /\binternal\b/i.test(whole) ? whole.replace(FOR_STAFF, '') : whole;
  const pay = readPay(text) ?? payOnItsLine(text);
  return byTheDay(pay, text) ? null : pay;
}

/**
 * "- $25 per hour" with "- $500 bonus" or "- $150 per night" on the next line: that dash starts a line of a list, it is
 * no "to". A range broken over two lines keeps its dash.
 */
const NEXT_LINE = /(\$\s?[\d,.]*\d\s?k?)([^\n$]{0,30}\n\s*)[-–—](?=\s*(\$\s?[\d,.]*\d\s?k?)([^\n]*))/gi;
const OTHER_THING = /^[^\n]{0,40}\b(?:nights?|days?|weeks?|months?|visits?|sessions?|shifts?|bonus\w*|referral|sign[- ]?on|retention|overtime|holidays?|weekends?|differential|stipend|allowance|reimburse\w*|mile|training|orientation)\b/i;
const listDash = (text: string): string =>
  text.replace(NEXT_LINE, (all, first: string, gap: string, second: string, after: string) => {
    const [a, b] = [amount(first), amount(second)];
    if (a === null || b === null) return all;
    return b >= a * 4 || (b >= a && OTHER_THING.test(after)) ? `${first}${gap}•` : all;
  });

function readPay(text: string): Pay | null {
  // "US$120,000" and "USD 120,000" are plain dollars.
  // "Pay Range: $65,000 - $120,000" with "HR Division: Sales" on the next line: human resources, not hours.
  // Nashville's schools: "Starting At: $53,610.04", a line of its own.
  const t = listDash(text).replace(/^([^\p{L}\n$]{0,4})starting at\s*:\s*(?=\$\s?\d[\d,.]*\s*$)/gimu, '$1Starting pay: starting at ').replace(/\u2011/g, '-').replace(/\n\s*HR\b/g, ' Human Resources').replace(/\s+/g, ' ').replace(/\b(?:USD?\s?\$|USD\s?(?=\d))/g, '$')
    // "$23 p/h", "$70/-hr", "$23.24 per/hr", "$41.02/USD/hourly", "$49.50 per [hour]".
    .replace(/(\d)\s*(?:p\s?\/\s?h(?:(?:ou)?r)?|\/-\s?hr|per\s?\/\s?h(?:ou)?r|\/\s?USD\/\s?hour(?:ly)?|per \[hour\])(?![a-z])/gi, '$1 per hour')
    // "Pay Range: $32.93 $60.00".
    .replace(/(\brange:? ?\$\s?\d[\d,.]*\d) (?=\$\s?\d)/gi, '$1 - ')
    // "$23.79/hr. $43.99/hr.", after "the salary range is".
    .replace(/(\brange\b[^$]{0,80}\$\d\d\.\d\d\s?\/\s?hr)\.? (?=\$\d\d\.\d\d\s?\/\s?hr)/gi, '$1 - ')
    // "$24.67. - $30.83", "$150,000/- to $200,000/-", "$17.50/hourly".
    .replace(/(\$\s?\d[\d,]*\d(?:\.\d\d)?)\.(?=\s*[-–—]\s*\$\s?\d)/g, '$1')
    .replace(/(\$\s?\d[\d,]*\d)\/-(?!\s?\d)/g, '$1')
    .replace(/(\d\s?\/\s?hour)ly\b/gi, '$1')
    // "$36.30 ++ per hour", "$20-27 salary/per hour", "$73,268.14-$115,000,00", "$35.39 plus a shift differential".
    .replace(/(\$\s?\d[\d,.]*\d) ?\+\+(?= (?:per|an) hour)/gi, '$1')
    .replace(/(\d) salary ?\/ ?(?=per hour)/gi, '$1 ')
    .replace(/(\$\d{2,3},\d{3}),00(?![\d,])/g, '$1')
    .replace(/(\$\s?\d[\d.]*\d) plus an? (?=(?:\w+ )?shift differential)/gi, '$1 plus ')
    // "$30.54 /$45.87 hour".
    .replace(/(?<!\/ ?)(\$\d\d\.\d\d) ?\/ ?(?=\$\d\d\.\d\d(?! ?\/ ?\$))/g, '$1 - ')
    // Hilton's "$140K/USD/Salary", "$160,000/USD/Salaried".
    .replace(/(\d\s?k?)\s?\/\s?USD\s?\/\s?salar(?:y|ied)\b/gi, '$1 per year')
    .replace(SAID_OF_END, '$1 ')
    // "$80,000 ~ $98,000", "$115,000 through $136,000", "starting at $19.00 and pays up to $22.50".
    .replace(/(\$\s?\d[\d,.]*\d\s?k?(?:\s+per\s+hour)?)\s*(?:~|\bthrough\b|and (?:pays up to|tops out at))\s*(?=\$\s?\d)/gi, '$1 - ')
    // "$71, 106–$78,488", "$121, 000 - $150, 000", "$98.000 – $140,000": one slip of the finger in a salary.
    .replace(/(\$\s?\d{2,3}), (\d{3})(?=\s*(?:-|–|—|to\b)\s*\$?\s?\d{2,3}, ?\d{3}\b)/g, '$1,$2')
    .replace(/(\$\s?\d{2,3},\d{3}(?:\.\d\d)?\s*(?:-|–|—|to)\s*\$?\s?\d{2,3}), (\d{3})\b/g, '$1,$2')
    // "between $144 000 and $240 000"; form lines left around the amount: "___$17.38____ - ___$27.63____".
    .replace(/(\$\d{2,3}) (?=000\b)/g, '$1,')
    .replace(/_{2,}(?=\s*(?:[-–—]|\$|to\b))|(?<=\d)_{2,}/g, ' ')
    .replace(/(\$\s?\d{2,3})\.000(?=\s*(?:-|–|—|to)\s*\$?\s?\d{2,3}(?:,\d{3}|\.000)\b)/g, '$1,000')
    .replace(/(\$\s?\d{2,3},\d{3}\s*(?:-|–|—|to)\s*\$?\s?\d{2,3})\.000\b/g, '$1,000')
    // Truck drivers' "Average Annualized= $73, 056, Top Annualized= $103,607": the average, not the best year.
    .replace(/\b(?:average|avg\.?) annualized ?[=:] ?(\$\d{2,3}), ?(\d{3})\b(?!,\d)(?:,? ?top annualized ?[=:] ?\$\d{2,3}, ?\d{3}\b)?/gi, 'Average pay: $1,$2 per year')
    // "$85,000 - $95,000 DOQ/DOE"; "$70,000 - $110,000 USD/CAD" is the US range.
    .replace(/\bDO[EQ]\s?\/\s?DO[EQ]\b/g, 'DOE')
    .replace(/\bUSD\s?\/\s?CAD\b/g, 'USD')
    // JazzHR's own unit list: "$13 per base + tips", "$50,000 - $60,000 per other".
    // Two digits are an hour's base; a year's has five or more.
    .replace(/((?:\$(?:[7-9]|\d\d)(?:\.\d+)?\s*-\s*)?\$\d\d(?:\.\d+)?) per base \+ (?=commission|tips|bonus)/gi, '$1 per hour plus ')
    .replace(/ per base \+ (?=commission|tips|bonus)/gi, ' plus ')
    .replace(/(\$\d{2,3},\d{3}(?:\.\d\d)?) per other\b/gi, '$1')
    // "$60,000 - 401K, PTO": the retirement plan, not the top of a range.
    .replace(/\s*(?:[-–—]|\band\b|&)\s*(?=401\s?\(?k\b)/gi, ', ')
    // A posting saved cut short may be cut inside its range: "$170,000 -… $270,000".
    .replace(/\s*…?\s*([-–—])\s*…?\s*(?=\$\s?\d)/g, (all, dash: string) => (all.includes('…') ? ` ${dash} ` : all))
    // "86,400 - $108,000", "18.50-$19 hourly": the sign is on the second end only.
    .replace(ONE_SIGN, (all, first: string, dash: string, second: string) => {
      const [a, b] = [amount(first), amount(second)];
      return a !== null && b !== null && a <= b && b <= a * 3 ? `$${first}${dash}$${second}` : all;
    })
    .replace(LABELLED_ENDS, (all, first: string, second: string) => {
      const [a, b] = [amount(first), amount(second)];
      if (a === null || b === null || a > b) return all;
      // "Minimum Salary: 18.29 Maximum Salary: 22.99" is an hour's, whatever it is called.
      const cents = b < 250 && first.includes('.') && second.includes('.');
      return `${cents || /hour/i.test(all) ? 'Hourly pay' : 'Salary'}: $${first} - $${second}${cents ? ' per hour' : ''}`;
    })
    .replace(ENDS_IN_BRACKETS, '$1 - $2')
    // "$604,136.00 Minimum- $944,258.00".
    // "$53,395 Min to $80,093 Max per year"
    .replace(/(\$\s?\d[\d,.]*\d(?:\s?\/\s?(?:hr|hour|yr|year))?)\s+min(?:imum)?\.?\s*(?=(?:[-–—]|to\b)\s*\$)/gi, '$1 ')
    // "$24 Min - $35 Max per hour"
    .replace(/(\$\s?\d[\d,.]*\d)\s+max(?:imum)?\.?(?=\s*(?:\/|per|an?)\s*(?:hr|hour|yr|year)\b)/gi, '$1')
    // "$62,500 Minimum pay rate, $75,000 Maximum pay rate".
    .replace(/(\$\s?\d[\d,.]*\d)\s+min(?:imum)?\s+(?:pay|salary)(?:\s+rate)?\s*[,;–—-]?\s*(?=\$\s?\d[\d,.]*\d\s+max)/gi, 'Salary: $1 - ')
    .replace(NAMED_ENDS, 'Salary: $1 - ')
    .replace(BARE_RANGE, '$1$$$2 - $$$3');
  const pick = (re: RegExp, single: boolean, noUnit = false, backwards = false): Pay | null => {
    re.lastIndex = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      const before = t.slice(Math.max(0, m.index - 60), m.index);
      const after = t.slice(m.index + m[0].length, m.index + m[0].length + 40);
      // "Pay & bonuses: $28 - $38/hour" is pay: nothing else is stated by the hour.
      if ((NOT_PAY.test(before.replace(PAY_LABEL, '')) && !HOURLY_WORDS.test(after) && !SALARY_AFTER.test(after)) || NOT_PAY_BEFORE.test(before.replace(PAY_LABEL, '')) || TIMES_SALARY.test(before) || NOT_PAY_AFTER.test(after)) continue;
      if (FOREIGN_BEFORE.test(before) || FOREIGN_AFTER.test(after) || (FOREIGN_NEAR.test(before) && !DOLLARS_AFTER.test(after))) continue;
      // "$90,000 and $110,000" are two amounts unless "between" (or "ranges from") comes first.
      if (!single && /(?:\sand|&)\s*\$?\s?[\d,.]+\s?k?$/i.test(m[0]) && !/\b(?:between|ranges?\s+(?:from|is|for\s+this\s+(?:role|position|job)\s+is))\s*$/i.test(before)) continue;
      let a = amount(m[1]!);
      let b = single ? a : amount(m[3]!);
      if (a === null || b === null) continue;
      // "$29-$25 Hourly": the higher end first.
      if (backwards && m[3]!.startsWith('$') && b < a && a <= b * 1.6 && !/[kK]/.test(m[0]) && (HOURLY_WORDS.test(after) || YEARLY_WORDS.test(after))) [a, b] = [b, a];
      // "$120k-150" style: the second number shares the first's k.
      if (!single && /[kK]/.test(m[1]!) && !/[kK]/.test(m[3]!) && b < 1000) b *= 1000;
      // "$170 - $190k": the first shares the second's.
      if (!single && /[kK]/.test(m[3]!) && !/[kK]/.test(m[1]!) && a < 1000 && a * 1000 <= b) a *= 1000;
      // "$42-$45,000/year": the first is in thousands too.
      if (!single && !m[2] && Number.isInteger(a) && a >= 20 && a < 1000 && b >= 20_000 && b % 1000 === 0 && a * 1000 <= b && b <= a * 2000 && !/\bOTE\b/.test(before.slice(-20))) a *= 1000;
      // One end of a range that could not be read is not the pay.
      if (single && (/^(?:\/\s?(?:hour|hr|year|yr)(?=\s*to\s*\$))?\s*(?:USD\s*)?(?:-|–|—|\.?to\b|(?:and|&)(?=\s*\$\s?[\d,.]+\s?k?\s*\(?(?:CAD|AUD)\b))\s*(?:C|CA|CAD)?\s*\$?\s?\d/i.test(after) || (/\d\s*(?:-|–|—|to)\s*$/i.test(before) && !(SALARY_AFTER.test(after) && endsHigher(before, a))))) continue;
      // The unit may follow the first end only: "$25/hr - $30".
      const unit = single ? '' : (m[2] ?? '').replace(/^\s*USD\s*$/, '');
      if (noUnit) {
        if (!unit && !/[kK]$/.test(m[0]) && hourlyWithoutUnit(before, m[0], after, a, b, single, t)) return { min: a, max: b, period: 'hour', currency: 'USD' };
        continue;
      }
      const p = period(before, unit || after, [a, b]);
      if (!p || b < a) continue;
      // A lone amount must be labelled as pay, or say it's hourly, to count.
      if (single && p === 'year' && !PAY_WORDS.test(before) && !YEARLY_WORDS.test(after) && !SALARY_AFTER.test(after)) continue;
      return { min: a, max: b, period: p, currency: 'USD' };
    }
    return null;
  };
  return pick(RANGE, false) ?? pick(SINGLE, true) ?? pick(RANGE, false, true) ?? pick(SINGLE, true, true) ?? pick(RANGE, false, false, true);
}

/** What a posting calls pay, right before a number that has no sign: "Compensation: 80k-100k", "The salary range is 170,000 - 200,000". */
const PAY_NAME = String.raw`(?:^|(?<=[\s\-•*(|]))(?:(?:annual|base|starting|hourly|target|expected|total)\s+){0,2}(?:compensation(?:\s+details)?|salary|pay|wages?|(?:hourly|pay)\s+rate)(?:\s+(?:range|rate|scale))?(?:\s*\((?![^)]*\b(?:hours|weekly|per week|days?|monthly|visits?)\b)[^()\n]{1,40}\))?(?:\s+(?:for|of)\s+this\s+(?:role|position|job))?(?:\s*:|\s+(?:is|of|range\s+is))\s*(?:(?:from|between|around|approximately|starting\s+at)\s+)?`;
const BARE_K = String.raw`\d{2,3}(?:\.\d)?\s?k?\s*(?:-|–|—|to|and)\s*\d{2,3}(?:\.\d)?\s?k\b|\d{2,3}(?:\.\d)?\s?k\b`;
const BARE_FULL = String.raw`\d{2,3},\d{3}(?:\.\d\d)?(?:\s*(?:-|–|—|to|and)\s*\d{2,3},\d{3}(?:\.\d\d)?)?|\d{5,6}(?:\s*(?:-|–|—|to)\s*\d{5,6})?`;
const BARE_HOUR = String.raw`\d{2}\.\d{2}(?:\s*(?:-|–|—|to|and)\s*\d{2,3}\.\d{2})?|\d{2}\s*(?:-|–|—|to)\s*\d{2}\.\d{2}|\d{2}(?:\s*(?:-|–|—|to|and)\s*\d{2})?(?=\s*(?:USD\s*)?(?:\/\s?|per\s+|an\s+)?(?:hr|hour|hourly|hrly)\b)`;
/** Not US pay by the year or the hour: another currency, a share, days, a month. */
const BARE_OTHER = String.raw`(?!\s*(?:%|(?:-|–|—|to)\s*\d|[€£¥₹]|zł|\+?\s*(?:PLN|EUR|GBP|CAD|AUD|NZD|INR|PHP|MXN|SGD|HKD|CHF|SEK|NOK|DKK|CZK|HUF|RON|AED|SAR|ZAR|BRL|JPY|TRY|ILS)\b|(?:per|a|\/)\s*(?:day|week|month|visit|mo\b|wk\b)|(?:monthly|weekly|daily|bi-?weekly)|(?:days?|people|years?|weeks?|months?|percent|accounts|points)\b)|[\d,.]*\d)`;
const BARE_PAY = new RegExp(`(${PAY_NAME})(${BARE_K}|${BARE_FULL}|${BARE_HOUR})${BARE_OTHER}`, 'gim');

const PAY_WORD = String.raw`(?:base |hourly |annual )?(?:salary|pay|wage|rate|compensation)`;
const payEnd = (end: string): string =>
  String.raw`(?:${PAY_WORD}(?: (?:range|rate|scale))? ${end}|${end} ${PAY_WORD}(?:\/(?:salary|range|rate))?(?: (?:range|rate))?)\*?[ \t]*:[ \t]*\$?(\d[\d,]*(?:\.\d+)?)[ \t]*\*?`;
/** "Salary Range Minimum: 18.00" and, on the next line, "Salary Range Maximum: 22.44": every job at Macy's, Northwell and Warby Parker. */
const TWO_LINES = new RegExp(String.raw`^\W{0,4}${payEnd('min(?:imum)?')}\s{0,3}\n\W{0,4}${payEnd('max(?:imum)?')}[ \t]*$`, 'im');
function payOnTwoLines(text: string): Pay | null {
  const ends = /\bmin/i.test(text) ? TWO_LINES.exec(text) : null;
  if (!ends) return null;
  const [min, max] = [ends[1]!, ends[2]!].map((n) => Number(n.replace(/,/g, ''))) as [number, number];
  // 8,180 is a month's pay and 1,976 two weeks', and the posting doesn't say which.
  const hourly = min >= 7 && max <= 250;
  if (!hourly && min < 15_000) return null;
  // "Pay Basis: Annually" under 18.00 would be a slip of the pen.
  if ((hourly ? /\bpay basis: *(?:annual|year|month|week|da[iy])/i : /\bpay basis: *(?:hour|month|week|da[iy])/i).test(text)) return null;
  const money = (n: number): string => `$${n.toLocaleString('en-US', hourly ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
  return max < min || max > min * 4 ? null : parsePay(`${hourly ? 'Hourly pay' : 'Salary'}: ${money(min)} - ${money(max)} per ${hourly ? 'hour' : 'year'}`);
}

/** "16.50 Hourly, plus tips", "13.25 per hour", "Starting Pay 23.52": a line that says nothing but the rate. */
const HOUR_LINE = /^[^\w\n$€£]{0,4}(?:(\d{2}\.\d{2})(?:\s*[-–—]\s*(\d{2}\.\d{2}))?\s?(?:\/\s?|per |an |, )?(?:hour(?:ly)?|hr)\b(?=[^\n\d]{0,40}$)|(?:[\w ]{1,24}: )?starting pay:? (\d{2}\.\d{2})[ \t]*$)/im;

/**
 * Pay written with no dollar sign, right after the word for it. Only for a job in the US, where a number called the
 * salary is in dollars; anywhere else the currency would be a guess.
 */
export function payWithoutSign(text: string): Pay | null {
  const [, low, high = low, starting] = HOUR_LINE.exec(text) ?? [];
  if (low ?? starting) return parsePay(`Hourly pay: $${low ?? starting} - $${high ?? starting} per hour`);
  if (!/\b(?:compensation|salary|pay|wages?|rate)\b/i.test(text)) return payInThousands(text);
  const twoLines = payOnTwoLines(text);
  if (twoLines) return twoLines;
  // "86,800 USD - 165,200 USD": the currency or the unit stands between the two ends.
  for (const m of text.replace(/(\d)\s?(?:USD|\/\s?hr\.?)(?=\s*(?:-|–|—|to|and)\s*\d)/g, '$1').matchAll(BARE_PAY)) {
    const said = m[2]!.replace(/(\d)\s+k\b/gi, '$1k').replace(/\d[\d,.]*/g, (n) => `$${n}`);
    const hourly = /^\$\d{2}(?:\.\d{2})?(?![\d,.k])/i.test(said) && !/k\b/i.test(said);
    const pay = parsePay(`${hourly ? 'Hourly pay' : 'Salary'}: ${said}${hourly ? ' per hour' : ''}`);
    if (pay) return pay;
  }
  return payInThousands(text);
}

/** Two ends in thousands: "275-400k", "135K-160K". */
const K_RANGE = /(?<![\w$€£¥₹.,+-]|[$€£¥₹] )(\d{2,3})\s?k?\s?(?:-|–|—|to|and)\s?(\d{2,3})\s?k\b(?!\s*(?:-|–|—|to)\s*\d)/gi;
const K_CALLED_PAY = /\b(?:compensation|comp|salary|salaries|pay|(?:base|hiring|pay) range)\b[^.\d]{0,60}$/i;
const K_PAY_AFTER = /^\+?[\s(/-]*(?:USD\s*)?(?:DO[EQ]\b|(?:annual\w*\s+)?(?:base|salary)\b|annual(?:ly)?\b|(?:per|a)\s+year\b|(?:yr|year)\b|\+\s*(?:\w+\s+)?(?:bonus|equity|overtime|commission)\b)/i;
/** Another currency, or what one may earn with commission: not the salary. */
const K_NOT_SALARY = /^\+?\s*(?:€|£|EUR|GBP|CAD|AUD|AED|PLN|INR|CHF|SEK|(?:\w+\s+){0,2}(?:OTE|earning)\b|(?:sq|square|people|employees|customers|users|members|units|lines|homes|miles|steps|tons|orders)\b)/i;
/** "ACVs in the 60k-100k range", "average first year producer is 75-85k", "projects with investment of". */
const K_OF_ELSE = /[€£]|\b(?:EUR|GBP|CAD|AUD|AED|OTE|on[- ]target|EU|UK|Canada|ACVs?|deals?|contracts?|values?|bonus\w*|average|producers?|up to|first[- ]year|investments?|volume|budgets?|users|earnings?|total comp\w*)\b[^.]*$/i;

/** "The base salary range for this full-time position is 275-400k", "- 135K-160K base salary", "Salary Description 70-85k". */
function payInThousands(text: string): Pay | null {
  for (const m of text.matchAll(K_RANGE)) {
    // The text before it on its line, or the heading right above: "Salary Description" and "70-85k" on the next line.
    const line = /[^\n]*(?:\n\s*)?$/.exec(text.slice(Math.max(0, m.index - 90), m.index))![0];
    const after = /^[^\n]*/.exec(text.slice(m.index + m[0].length, m.index + m[0].length + 60))![0];
    const [low, high] = [Number(m[1]), Number(m[2])];
    if (low < 20 || high < low || high > low * 3 || K_NOT_SALARY.test(after) || K_OF_ELSE.test(line)) continue;
    // "Georgetown, TX | Full-Time | 70k-85k | On-Site", above the text.
    const inHeading = m.index < 400 && /\|\s*$/.test(line) && /^\s*(?:\||$)/.test(after);
    if (K_CALLED_PAY.test(line) || K_PAY_AFTER.test(after) || inHeading) return parsePay(`Salary: $${low}k - $${high}k per year`);
  }
  return null;
}

/** "Earn up to $100 per hour", "as much as $80k": the most it can be. */
const CEILING = /\b(?:up\s+to(?:\s+(?:about|around|approximately))?|as\s+(?:much|high)\s+as|max(?:imum)?(?:\s+(?:salary|pay|rate|wage))?(?:\s+(?:is|of))?)\s*:?\s*$/i;
/** "Starting at $22", "minimum salary: $28,480", "$20+ per hour", "$60,000 and up": the least. */
const FLOOR = /\b(?:(?:start|begin)(?:s|ing)?(?:\s+(?:base|hourly|annual|pay|wage|salary|rate))*(?:\s+for\s+this\s+(?:role|position|job))?(?:\s+(?:is|at|from|of))*|(?:pay|salary|wages?|compensation|rates?)\s*:?\s+from|min(?:imum)?(?:\s+(?:salary|pay|rate|wage))?(?:\s+(?:is|of))?|at\s+least|no\s+less\s+than)\s*:?\s*$/i;
/** A plus right on the amount. "$16/hour + weekly bonuses" adds something else. */
const FLOOR_AFTER = /^\+|^\s*(?:\/\s?|per\s+|an?\s+)(?:hr|hour|yr|year)\+|^\s*(?:(?:\/|per|an?)\s*(?:hr|hour|yr|year)\s*)?(?:and\s+up|or\s+more|minimum)\b/i;

/**
 * Whether a lone amount is the most or the least the posting offers. "Up to $100 an hour" shown as "$100 an hour" is a
 * promise nobody made. Null for a range, and for an amount the posting states plainly.
 */
export function payEdge(text: string, pay: Pick<Pay, 'min' | 'max'>): 'most' | 'least' | null {
  if (pay.min !== pay.max) return null;
  SINGLE.lastIndex = 0;
  for (const m of text.matchAll(SINGLE)) {
    if (amount(m[1]!) !== pay.min) continue;
    const before = text.slice(Math.max(0, m.index - 50), m.index).replace(/\s+/g, ' ');
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 30).replace(/\s+/g, ' ');
    if (NOT_PAY.test(before)) continue;
    // "Minimum Salary: $24.00 Maximum Salary: $24.00" is $24.
    if (new RegExp(String.raw`^.{0,20}\bmax(?:imum)?\b.{0,20}${m[1]!.replace(/[$.]/g, '\\$&')}`, 'i').test(text.slice(m.index + m[0].length, m.index + m[0].length + 60).replace(/\s+/g, ' '))) return null;
    if (CEILING.test(before)) return 'most';
    return FLOOR.test(before) || FLOOR_AFTER.test(after) ? 'least' : null;
  }
  return null;
}

/**
 * Pay a board gives as its own field beside the text (Lever's `salaryRange`, Ashby's salary component), under the
 * same rules as pay in the text: US dollars, by the year or the hour, believable amounts, both ends stated.
 * `interval` is the board's wording: "per-year-salary", "per-hour-wage", "1 YEAR", "1 HOUR".
 */
export function payFromField(f: { min?: unknown; max?: unknown; currency?: unknown; interval?: unknown }): Pay | null {
  const { min, max } = f;
  if (f.currency !== 'USD' || typeof min !== 'number' || typeof max !== 'number' || max < min) return null;
  const unit = /^(?:per-|1 )(year|hour)\b/i.exec(String(f.interval ?? ''))?.[1]?.toLowerCase() as 'year' | 'hour' | undefined;
  if (!unit) return null;
  const { lo, hi } = unit === 'year' ? ANNUAL : HOURLY;
  return min >= lo && max <= hi ? { min, max, period: unit, currency: 'USD' } : null;
}

/** Yearly value for sorting: hourly pay × 2080 hours. Uses the top of the range. */
export const annualPay = (p: Pay | null | undefined) => (p ? (p.period === 'hour' ? p.max * 2080 : p.max) : 0);

export function formatPay(p: Pay): string {
  const f = (n: number) => (p.period === 'year' ? `$${Math.round(n / 1000)}k` : `$${Number.isInteger(n) ? n : n.toFixed(2)}`);
  const range = p.min === p.max ? f(p.min) : `${f(p.min)}–${f(p.max)}`;
  return p.period === 'hour' ? `${range}/hr` : range;
}

export type Workplace = 'remote' | 'hybrid' | 'onsite';

/** Remote, hybrid or onsite, from the locations first and then clear statements in the text. */
export function workplaceOf(locations: string[], text: string): Workplace {
  const loc = locations.join(' | ');
  if (/\bhybrid\b/i.test(loc)) return 'hybrid';
  if (/\bremote\b/i.test(loc)) return 'remote';
  if (/\b(this is a|is a|role is|position is|in a)\s+hybrid\b|\bhybrid (role|position|schedule|work)\b|\b\d\s*days?\s*(a week\s*)?in[- ](the\s*)?office\b/i.test(text)) return 'hybrid';
  if (/\b(this is a|is a|role is|position is|fully|100%)\s+remote\b|\bremote (role|position|first|-first)\b|\bwork from (anywhere|home)\b/i.test(text)) return 'remote';
  return 'onsite';
}

const ALL_COMMISSION =
  /\b(?:100\s?%|100 percent|straight|purely|strictly|solely|entirely) commission(?:s|ed)?\b|\bcommission[- ]only\b|\b(?:full|fully) commission(?:ed)? (?:structure|only|pay|based|role|position)\b|\buncapped, full commission\b|\b1099\b[^.\n]{0,40}\bcommission[- ]based\b|\bcommission[- ]based\b[^.\n]{0,10}\b1099\b/i;
/** One way to be paid among others, or about something else than this job's pay. */
const NOT_ALL = /\b(?:options?|optional|advanc\w+|promot\w+|(?:is|are)n['’]t|or (?:salary|hourly|base)|base (?:salary )?(?:plus|\+|and|or)|experience|whichever|not (?:a )?(?:100|commission)|cycle|credit)\b|\d[k+]? ?\+ ?(?:\d+ ?% )?commission/i;
/** "You keep 60% of the dispatch fee. Earnings are not guaranteed": commission by another name. */
const SHARE_OF_FEES = /\byou(?:r share is|r cut is| keep| earn| receive| get) (?:[\w-]+ ){0,3}\d{1,2}\s?% of (?:each|every|the|all) (?:[\w-]+ ){0,2}(?:fees?|sales?|commissions?|premiums?)\b/i;
const NOT_PROMISED = /\b(?:nothing is|not|no) guaranteed?\b|\bwhat you (?:make|earn) depends\b/i;

/** The posting says all the pay is commission, so any figure it gives is what someone might earn, not a wage. */
export function paysOnlyCommission(title: string, description: string): boolean {
  if (SHARE_OF_FEES.test(description) && NOT_PROMISED.test(description)) return true;
  return `${title}\n${description}`.split(/(?<=[.!?])\s+|\n+/).some((line) => ALL_COMMISSION.test(line) && !NOT_ALL.test(line));
}
