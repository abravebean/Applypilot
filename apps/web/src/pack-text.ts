import { isBoilerplateLine, sentences } from '@applypilot/core/ranking/sections.ts';
import { STOCK } from './posting-text.ts';

/**
 * The posting's text as a job's file carries it. GitHub Pages takes a site of about 1 GB, and the texts are three quarters of it, so
 * what no page shows stays out: the equal-opportunity and accommodation notices nearly every posting ends with
 * (`postingExcerpt` never shows them), and of a job abroad all but the first part. Everything a job says about itself was read
 * from the full text before this.
 */
const ABROAD = 1200;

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
export const OF_THE_JOB = /\$\d|\b(?:visa|sponsor\w*|citizen\w*|clearance|authoriz\w+|background|drug|criminal|vaccin\w*|licen[sc]e\w*|degree|years?|must|commission|with or without|scams?|fraud\w*|deadline|appl(?:y|ications?) by)\b/i;

const isStock = (s: string) => STOCK.test(s.trim()) && !OF_THE_JOB.test(s);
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

/** Said word for word under this many of an employer's titles: about the employer, not about one job. */
const UNDER_TITLES = 5;
const SHORT = 60;
/**
 * The benefits and notices an employer puts under all its jobs ("Acme offers a comprehensive benefits package including…"),
 * a list for each board. No page shows them, and they are a tenth of all texts. A line that says a sum, a visa, a deadline or another thing
 * someone needs before applying stays.
 */
export function saidUnderAll(jobs: ReadonlyArray<{ board: string; title: string; description: string }>, underTitles = UNDER_TITLES): Map<string, ReadonlySet<string>> {
  const boards = new Map<string, Array<{ title: string; description: string }>>();
  for (const j of jobs) {
    const of = boards.get(j.board);
    if (of) of.push(j);
    else boards.set(j.board, [j]);
  }
  const said = new Map<string, ReadonlySet<string>>();
  for (const [board, list] of boards) {
    if (new Set(list.map((j) => j.title)).size < underTitles) continue;
    const titles = new Map<string, Set<string>>();
    for (const j of list)
      for (const line of j.description.split('\n')) {
        if (line.length <= SHORT) continue;
        const under = titles.get(line);
        if (!under) titles.set(line, new Set([j.title]));
        else if (under.size < underTitles) under.add(j.title);
      }
    const lines = [...titles].filter(([line, under]) => under.size >= underTitles && isBoilerplateLine(line) && !OF_THE_JOB.test(line)).map(([line]) => line);
    if (lines.length) said.set(board, new Set(lines));
  }
  return said;
}

const without = (text: string, lines: ReadonlySet<string>): string => {
  const kept = text.split('\n').filter((line) => !lines.has(line)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return kept || text;
};

/** Without the sentences no page shows and no reader learns from ("The above statements are intended to describe…"). */
export const withoutStock = (text: string): string =>
  text
    .split('\n')
    .map((line) => (sentences(line).some(isStock) ? sentences(line).filter((s) => !isStock(s)).join(' ') : line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim() || text;

export function packText(text: string, abroad: boolean, underAll?: ReadonlySet<string>): string {
  const kept = withoutNotices(underAll ? without(text, underAll) : text);
  if (!abroad || kept.length <= ABROAD) return kept;
  const end = kept.lastIndexOf('\n', ABROAD);
  return kept.slice(0, end > ABROAD / 2 ? end : ABROAD).trimEnd();
}
