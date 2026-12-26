/**
 * Jobs that leave the weekend free, as the posting says it: "Monday - Friday", "M-F, 8 to 5", "No weekends". A posting
 * that also speaks of working a Saturday, or whose Monday to Friday are the hours to call, doesn't count.
 */

const WEEK = String.raw`(?:mon(?:day)?s?\.?\s*(?:-|–|—|to|thru|through|until)\s*fri(?:day)?s?\b|\bm\s?(?:-|–|—|to|thru|through)\s?f\b)`;
const FREE = String.raw`(?:\bno (?:nights?,? ?(?:or|and|&|\/|,) ?)?weekends?\b(?! differential| premium| pay| rate)|\bweekends (?:are )?(?:off|free)\b|\b(?:nights|evenings),? (?:and|&) weekends off\b|\bweekdays only\b)`;
const SAYS = new RegExp(`\\b${WEEK}|${FREE}`, 'gi');

/** The hours of a store, a phone line, the crew one looks after or a class, not of the job. */
const OTHER_HOURS = /\b(?:store|office|clinic|business|operating|operation|front desk|lobby|branch|contact|call|phone|email|e-mail|text us|reach|recruit\w*|hotline|help ?desk|human resources|hr (?:department|office|team)|call hr|customer service|apply (?:in|at|on)|interviews?|walk[- ]ins?|open to|we are open|open from|training|orientation|excluding|except|classes|event|voicemail|respond|response|available from)\b/i;
/** A weekend spoken of as work: anything but "no weekends", "weekends off". */
const WEEKEND = /\b(?:week-?ends?|wknds?|saturdays?|sat|sundays?|sun|7 days a week|seven days a week|24\/7|rotating (?:shifts?|schedule)|every other)\b/gi;
const FREE_BEFORE = /\b(?:no|not|never|without|free|off|closed|zero)\b[^.!?;:•|\n]{0,40}$/i;
const FREE_AFTER = /^[^.!?;:•|\n]{0,25}\b(?:off|closed|free)\b/i;

const MAY_SAY = /\bfri(?:day)?s?\b|\bm ?(?:-|–|—|to|thru|through) ?f\b|\bweekdays only\b|\bno (?:nights?,? ?)?(?:or |and |& ?)?weekends?\b|\bweekends (?:are )?(?:off|free)\b/i;

/** The caller knows whether the job is a weekend shift (`shiftsOf`), which wins. */
export function weekendsOff(title: string, text: string): boolean {
  // Most postings say nothing about it, and this is asked of every job.
  if (!MAY_SAY.test(text) && !MAY_SAY.test(title)) return false;
  let said = false;
  for (const line of `${title}\n${text}`.split('\n')) {
    for (const m of line.matchAll(WEEKEND)) {
      if (!FREE_BEFORE.test(line.slice(0, m.index)) && !FREE_AFTER.test(line.slice(m.index + m[0].length))) return false;
    }
    if (said) continue;
    for (const m of line.matchAll(SAYS)) {
      const near = line.slice(Math.max(0, m.index - 90), m.index + m[0].length + 60);
      if (!OTHER_HOURS.test(near)) said = true;
    }
  }
  return said;
}
