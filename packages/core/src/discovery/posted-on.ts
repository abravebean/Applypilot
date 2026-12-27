import { dayOf } from './deadline.ts';
import { says } from './quick.ts';

/**
 * The day a job was first put up, as the posting's own text says it. A board gives a job a new date each time the employer
 * renews it: in December 2026 "Job Posting Date: October 20, 2026" stood under a board's date of December 23.
 */

const GAP = String.raw`(?:\s|&nbsp;|<[^>]{1,80}>|[:*.–—-]){1,12}`;
const DAY_NAME = String.raw`(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,? )?`;
const DATE = String.raw`((?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?,? ?20\d\d|\d{1,2}/\d{1,2}/(?:20)?\d\d|20\d\d-\d\d-\d\d)(?![\d/])`;
const LABEL = [
  // "Posting Date", "Job Posting Date", "Posted Date", "Posting Open Date", "Posting Start Date"
  'post(?:ed|ing) (?:open |start )?date',
  // "Date Posted", "JOB POSTED"; and "Details Posted: September 2", a line of its own
  '(?:date|job|position) posted',
  'posted(?= ?(?:<[^>]{1,80}>)* ?:)',
  '(?:originally|was|were|been) posted on',
  'original open date',
  'date of position opening',
].join('|');
/** An "Internal Posting Start Date" is the day the staff could see it. */
const SAID = new RegExp(String.raw`(?<!\b(?:internal(?:ly)?|updated?|last|re-?)[ -])\b(?:${LABEL})${GAP}${DAY_NAME}${DATE}`, 'gi');
const LIKELY = /\bpost(?:ed|ing) (?:(?:open |start )?date|on)\b|\bposted\b|\boriginal open date|\bdate of position opening/i;

/**
 * A date older than this is left from a text the employer copied, or has the old year typed by habit: "January 6, 2026" on a
 * job put up on January 6, 2027.
 */
const TOO_OLD = 330;

export function postedInText(description: string, today: string): string | null {
  if (!says(LIKELY, description)) return null;
  const days = [...description.matchAll(SAID)].map((m) => dayOf(m[1]!)).filter((d) => d !== null && d <= today && (Date.parse(today) - Date.parse(d)) / 86_400_000 <= TOO_OLD);
  return days.reduce((first, d) => (first && first <= d! ? first : d), null);
}
