import { sentences } from '@applypilot/core/ranking/sections.ts';

/**
 * The posting's text as a job's file carries it. GitHub Pages takes a site of about 1 GB, and the texts are three quarters of it, so
 * what no page shows stays out: the equal-opportunity and accommodation notices nearly every posting ends with
 * (`postingExcerpt` never shows them), and of a job abroad all but the first part. Everything a job says about itself was read
 * from the full text before this.
 */
const ABROAD = 2000;

/** The law's words, said alike in hundreds of thousands of postings. */
const LEGAL = new RegExp(
  [
    String.raw`\bequal (?:employment )?opportunit(?:y|ies)\b.*\b(?:employers?|employment|applicants?|discriminat\w+)\b`,
    String.raw`\b(?:regardless of|without (?:regard|attention) to|on the basis of|based (?:up)?on|because of|irrespective of)(?: \w+['’]s?)?(?: (?:their|a person|actual or perceived|any|an individual['’]s))? ?(?:race|age|gender|color|colour|sex|religion|ethnicity|national origin)\b`,
    String.raw`\b(?:request|need|require|requests|provides?|receive) (?:an? |any |for )?(?:reasonable |special |disability )?accommodations?\b.*\b(?:disabilit\w+|application|appl(?:y|ying)|interview|recruit\w+|hiring)\b`,
    String.raw`\bprotected (?:veterans?|class(?:es)?|status|characteristics?)\b`,
  ].join('|'),
  'i',
);
/** Said in the same breath, but about this job or this applicant. */
const OF_THE_JOB = /\$\d|\b(?:visa|sponsor\w*|citizen\w*|clearance|authoriz\w+|background|drug|criminal|vaccin\w*|licen[sc]e\w*|degree|years?|must|commission|with or without|scams?|fraud\w*|deadline|appl(?:y|ications?) by)\b/i;

const isLegal = (s: string) => LEGAL.test(s) && !OF_THE_JOB.test(s);

/** Without the legal notices; the other sentences of their paragraph stay. */
export const withoutNotices = (text: string): string =>
  LEGAL.test(text)
    ? text
        .split('\n')
        .map((line) => (LEGAL.test(line) ? sentences(line).filter((s) => !isLegal(s)).join(' ') : line))
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : text;

export function packText(text: string, abroad: boolean): string {
  const kept = withoutNotices(text);
  if (!abroad || kept.length <= ABROAD) return kept;
  const end = kept.lastIndexOf('\n', ABROAD);
  return kept.slice(0, end > ABROAD / 2 ? end : ABROAD).trimEnd();
}
