/**
 * What in a posting's own words is worth checking before someone shares details or money. Postings with the plainest
 * scam asks never reach the site (the crawler's `trust.ts`); these are the ones a real employer could also write, so
 * they are shown with what the posting says and what to do, never as an accusation. Read sentence by sentence, and a
 * sentence that says the company does NOT do this is the opposite of a sign.
 */

import { says } from './quick.ts';

export interface ScamSign {
  key: 'pay' | 'mail' | 'chat' | 'papers' | 'account';
  /** What the posting says, as a short sentence. */
  says: string;
  /** What to do about it. */
  check: string;
}

const linesOf = (text: string) => text.split(/(?<=[.!?])\s+|\n+/);

/** The company says what it doesn't do, or what to beware of. */
const DENIES = /\b(?:never|not?|cannot|none|nor|without|incorrect|fraud\w*|scam\w*|phishing|beware|impersonat\w*|suspicious|caution)\b|n['’]t\b/i;

const YOU = String.raw`\b(?:you|candidates?|applicants?|new hires?|trainees?)`;
const START_COST = String.raw`(?:(?:the|your|their|an?|own|initial|required|pre-employment|criminal|online|cost of|costs of|for) ){0,5}(?:training(?: course| program| materials?| fee)?|background check|starter kit|onboarding|drug (?:test|screen(?:ing)?))`;

const SIGNS: readonly (ScamSign & { re: RegExp; unless?: RegExp })[] = [
  {
    key: 'pay',
    says: 'It asks you to pay for something before you start.',
    check: 'Ask the company why, and don’t pay until you have a signed offer.',
    re: new RegExp(
      [
        String.raw`${YOU} (?:must|will|will have to|will need to|are required to|need to|have to|is required to|are expected to) (?:first )?(?:pay|cover|purchase|buy) (?:for )?${START_COST}\b`,
        String.raw`${YOU} (?:is|are|will be) (?:financially )?responsible for (?:paying (?:for )?|the costs? of |all costs of |covering )${START_COST}\b`,
        String.raw`\b(?:refundable|upfront|up-front) (?:training |security |equipment |registration )?(?:deposit|fee|payment) (?:is |of \$?[\d,]+ (?:is )?)?(?:required|due|needed)\b`,
      ].join('|'),
      'i',
    ),
  },
  {
    key: 'mail',
    says: 'It asks you to write to a personal email address.',
    check: 'Use the Apply button instead, or call the company to check the address.',
    re: /\b(?:send|e-?mail|submit|forward)\w*\b[^.\n]{0,50}\b(?:resum[eé]s?|cv|applications?|cover letter)\b[^\n]{0,160}\b[a-z0-9._%+-]+@(?:gmail|yahoo|outlook|hotmail|aol|icloud|ymail|live|msn|proton(?:mail)?)\.(?:com|me)\b/i,
  },
  {
    key: 'chat',
    says: 'It says the interview is only by text or chat.',
    check: 'Ask for a call or a video interview before you share personal details.',
    re: /\b(?:text|chat|messag\w+|messenger)[- ](?:only |based )?interviews? (?:will|is|are|only)\b|\binterviews? (?:is|are|will be) (?:held |conducted |done |completed )?(?:only |entirely |solely )?(?:via|by|over|through|on) (?:text|chat|sms|instant messag\w+|im\b|messenger|telegram|whatsapp|signal|google (?:chat|hangouts?))/i,
  },
  {
    key: 'papers',
    says: 'It asks for bank, ID or Social Security details when you apply.',
    check: 'Share these only after a signed offer, on the company’s own site.',
    re: /\b(?:send|email|submit|provide|include|attach|text|upload)\b[^.\n]{0,80}\b(?:social security (?:number|card)|ssn|bank (?:account|details|information|statement)|routing number|(?:copy|photo|picture|scan) of (?:your |a |the )?(?:valid |current )?(?:driver['’]?s licen[sc]e|passport|id\b|photo id|government))[^.\n]{0,80}\b(?:with (?:your|the|their) (?:application|resume)|when (?:you )?apply(?:ing)?|to apply|to be considered|before (?:the |your )?interview)\b/i,
  },
  {
    key: 'account',
    says: 'It asks you to move money or goods through your own account or home.',
    check: 'Real employers don’t need this. Call the company before you agree.',
    re: /\b(?:receive|accept|transfer|process|deposit)\b[^.\n]{0,60}\b(?:payments?|funds|money|checks?)\b[^.\n]{0,40}\b(?:your|their) (?:own |personal )+(?:bank |checking |paypal |venmo |cash app )?account\b|\buse (?:of )?your (?:own |personal )+(?:bank|checking|paypal|venmo) account\b|\b(?:receive|inspect|repackage|forward)\b[^.\n]{0,30}\b(?:packages|parcels)\b[^.\n]{0,30}\b(?:at|from) (?:your )?(?:own )?home\b/i,
  },
];

/**
 * The sentences that ask for something, leaving out what the company says it does not do: a sentence with a denying
 * word, and the bullets under a heading with one ("We will never:" / "- Send you a check in advance").
 */
export function linesNotDenied(text: string, denies: RegExp): string[] {
  const kept: string[] = [];
  let under = false;
  for (const line of linesOf(text)) {
    if (/:\s*$/.test(line)) under = denies.test(line);
    else if (!(under && /^\s*[-•*·–]/.test(line))) under = false;
    if (!under && !denies.test(line)) kept.push(line);
  }
  return kept;
}

/** The first thing worth checking, or null. Clear asks only: "daily pay" or "unlimited earnings" are how real employers write. */
export function scamSign(title: string, text: string): ScamSign | null {
  const all = `${title}\n${text}`;
  const maybe = SIGNS.filter((s) => says(s.re, all));
  if (!maybe.length) return null;
  for (const line of linesNotDenied(all, DENIES)) {
    const hit = maybe.find((s) => s.re.test(line));
    if (hit) return { key: hit.key, says: hit.says, check: hit.check };
  }
  return null;
}

const HIRING = String.raw`(?:job|recruit\w*|hiring|employment|offer|interview|career)`;
const FAKES = new RegExp(
  [
    String.raw`\b(?:${HIRING}s?)[ -](?:\w+ )?(?:scam|fraud|phishing|impersonat)\w*`,
    String.raw`\b(?:fake|fraudulent|bogus|phony|unauthorized) (?:\w+ ){0,2}(?:${HIRING}s?|messages|communications?|emails?)\b`,
    String.raw`\b(?:impersonat\w+|posing as|pos(?:e|es) as|pretend(?:ing|s)? to be|claim(?:ing|s)? to be|falsely represent\w*)\b[^.\n]{0,80}\b(?:${HIRING}\w*|HR|human resources|our (?:company|team|employees))\b`,
    String.raw`\b(?:scammers?|fraudsters?|bad actors|individuals|people)\b[^.\n]{0,60}\b(?:impersonat\w+|posing as|pretending to be)\b`,
  ].join('|'),
  'i',
);
/** Spoken to the reader, not a duty of the job ("investigate recruitment fraud"). */
const TO_READER = /\b(?:we|our|us|you|your|please|beware|be aware|candidates?|applicants?|job seekers?)\b/i;
/** Said of an address: real emails come from here. */
const REAL = /\b(?:only|official\w*|legitimate|authentic|genuine|valid|verified|always|exclusively|strictly|(?:will |would )?(?:come|comes|originate|originates) from|sent from|reach out to you (?:directly )?from|end(?:s|ing)? (?:in|with)|use|uses|using|utilizing)\b/i;
/** Said of an address: fakes come from here, or the sentence is about something else. */
const NOT_REAL = /\b(?:not?|never|fake|fraud\w*|scam\w*|incorrect|illegitimate|examples?|suspicious|beware|other than|instead of|rather than)\b|n['’]t\b/i;
/** "... and will never ask for payment", "..., never via text message": the rest of the sentence is about something else. */
const AND_NEVER = /(?:,| and| or)(?: we| they)?(?: will)? never (?:ask|request|via|by|through|over)\b.*$|;.*$/is;
/** "Beware of recruiting scams: Acme will only contact you from ...": a heading, not what is said of the address. */
const LABEL = /^(?![^:]*\b(?:not?|never|fake|fraudulent|incorrect)\b)[^:.]{0,50}\b(?:scams?|fraud|notice|alert|warning|note|important|beware)\b[^:.]{0,20}:\s/i;
const FREE_MAIL = /^(?:gmail|yahoo|outlook|hotmail|aol|icloud|proton(?:mail)?|live|msn|ymail|example)\./i;
/** A job system's own mail server: true, but it tells nobody whose email it is. */
const JOB_SYSTEM = /(?:^|\.)(?:greenhouse(?:-mail)?\.io|us-greenhouse-mail\.io|lever\.co|ashbyhq\.com|guide\.co|applytojob\.com|myworkday\.com|icims\.com|smartrecruiters\.com|breezy\.hr|bamboohr\.com|linkedin\.com|docusign\.net|frompersona\.com|withpersona\.com)$/i;
const ADDRESS = /@((?:[a-z0-9-]+\.)+[a-z]{2,})\b/gi;

/**
 * A company that warns people of fakes using its name, and the address its real emails come from when it says so.
 * Helps on every job of an honest company that scammers copy, which is far more common than a scam on its own board.
 * An address is given only from a sentence that says real emails come from it and denies nothing: naming a
 * scammer's address as the real one would be the worst mistake this page could make.
 */
export function warnsOfFakes(text: string): { from: string[] } | null {
  if (!/scam|fraud|phish|impersonat|posing|pose|pretend|fake|bogus|phony|claiming to be|falsely/i.test(text)) return null;
  const lines = linesOf(text);
  const at = lines.findIndex((l) => FAKES.test(l) && TO_READER.test(l));
  if (at < 0) return null;
  const from = new Set<string>();
  const fake = new Set<string>();
  // The notice is one passage: the address stands in the same or a neighboring sentence.
  for (const whole of lines.slice(Math.max(0, at - 5), at + 9)) {
    const line = whole.replace(LABEL, '').replace(AND_NEVER, '');
    const said = [...line.matchAll(ADDRESS)].map((m) => m[1]!.toLowerCase());
    if (NOT_REAL.test(line)) for (const d of [...whole.matchAll(ADDRESS)].map((m) => m[1]!.toLowerCase())) fake.add(d);
    else if (REAL.test(line)) for (const d of said) if (!FREE_MAIL.test(d) && !JOB_SYSTEM.test(d)) from.add(d);
  }
  const real = [...from].filter((d) => !fake.has(d));
  return { from: real.length <= 2 ? real : [] };
}
