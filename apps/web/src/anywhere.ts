/**
 * Remote jobs whose posting says one may live anywhere in the US, on a board that asks for a town all the same and gets the
 * head office's: "Remote · Eden Prairie, MN" on "telecommute from anywhere within the U.S.". Such a job shows "Remote".
 */
import { STATE_NAMES } from '@applypilot/core/config/states.ts';

const US = String.raw`(?:the )?(?:(?:contiguous|continental|lower 48|entire|whole) )?(?:U\.S\.A?\.?|USA?\b|United States(?: of America)?|country\b|48 states\b)`;
/** Words between "remote" and the country: not when they speak of trips, customers or an office. */
const GAP = String.raw`(?:(?!\b(?:travel|trips?|customers?|clients?|sites?|hybrid|not|teams?|offices?)\b)[^.\n])`;
const SAID = [
  // "located anywhere in the US", "work remotely from anywhere within the U.S.", "Remote (anywhere in the US)"
  new RegExp(String.raw`\b(?:(?:remote(?:ly)?|work\w*|liv(?:e|es|ing)|resid\w*|locat\w*|based|sit(?:uated)?|filled|performed|done|telecommute|candidates|applicants|open)\b[^.\n]{0,45}|from )(?<!almost |\(almost\) |customers |clients |patients |members |travel |sites? )\banywhere (?:in|within|across|throughout|inside) ${US}`, 'gi'),
  // "Fully remote within the United States", "This role is remote in the US"
  new RegExp(String.raw`\b(?:(?:fully|100 ?%|completely|entirely) remote|(?:position|role|job) (?:is|can be|may be) (?:a )?(?:(?:fully|100 ?%) )?remote)(?: (?:position|role|job|opportunity))? ?(?:within|in|across|from|throughout|\() ?${US}`, 'gi'),
  // "Location: Remote (U.S.)", as a line that says no more
  new RegExp(String.raw`^\W*(?:job |work )?location\s*:\s*(?:(?:fully|100 ?%) )?remote[\s,(:|–—-]*(?:within |in |anywhere in )?${US}(?:[- ]based)?\)?\.?(?=\s*$|\s*[(|•;.])`, 'gim'),
  // "a remote position open to candidates who reside in the US", "Remote, must be based in the U.S.", also over two sentences
  new RegExp(String.raw`\bremote(?:ly)?\b(?![- ](?:friendly|flexib|(?:roles|positions|jobs|staff|employees)\b))${GAP}{0,80}(?:\. ?)?${GAP}{0,60}\b(?:candidates?|applicants?|must|open to|eligible)\b[^.\n]{0,60}\b(?:resid(?:e|es|ing)|liv(?:e|es|ing)|based|located) (?:in|within|inside) ${US}`, 'gi'),
  // "remote within the continental United States", "candidates must reside within the contiguous US"
  new RegExp(String.raw`\b(?:remote(?:ly)?\b(?![- ](?:friendly|flexib|(?:roles|positions|jobs|staff|employees)\b))${GAP}{0,50}|must (?:\w+ ){0,2}(?:resid(?:e|ing)|live|be (?:based|located)) )(?:in|within|across) the (?:contiguous|continental|lower 48) (?:U\.S\.A?\.?|USA?\b|United States|48 states|states\b)`, 'gi'),
];
/** Not "for up to 4 weeks a year", "with preference for Chicago", "but must live near an airport in Ohio", "in the Eastern time zone". */
const BUT = /^[^.\n]{0,90}\b(?:up to \w+ (?:weeks|days|months)|weeks|per year|each year|prefer\w*|but|except\w*|exclud\w*|provided|as long as|only if|other than|cover(?:ing|s)?|territor\w*|markets?|near|within \d+|if|(?:select|certain|specific|following|these|listed) (?:states|areas))\b|^\W*(?:east|west|north|south|central|pacific|mountain|mid-?(?:west|atlantic))|^\W*[([]\p{Lu}[\p{L} ]*, \p{Lu}/iu;
const NOT_SAID = /\b(?:not|isn['’]t|no|if|unless|some|other|certain|most|travel|ship\w*|customers|clients|patients)\b[^.\n]{0,50}$/i;
/** Work bound to a state's license, or a title that names the part of the country it is for. */
const BOUND = /\b(?:nurs\w*|rn|lpn|lvn|\w{0,4}np|aprn|crna|pa-?c?|physicians?|doctor|md|do|dentist|\w*therap\w*|counsel(?:or|ing)\w*|psych\w*|lcsw|lmft|lpcc?|lmhc|apc|clinician|clinical|diet\w*|nutrition\w*|(?!techn)\w+ologists?|patholog\w*|licen[sc]es?|pharmac\w*|social worker|licen[sc]ed|veterinar\w*|attorney|lawyer|insurance|annuity|counsel|notary|adjuster|teacher|appraiser|producer|territory|region(?:al)?|area|district|field|local|markets?|state|north\w*|south\w*|east\w*|west\w*|mid-?(?:west|atlantic)\w*|central|coast|emea|latam)\b/i;
const STATE_IN_TITLE = new RegExp(`\\b(?:${Object.values(STATE_NAMES).join('|')})\\b`, 'i');
const HERE = String.raw`(?:must|resid\w*|liv(?:e|es|ing)|licen[sc]\w*|territor\w*|cover\w*|markets?|region|local|near|commut\w*|on-?site|in[- ]person|in[- ]office|hybrid|candidates|applicants|customers|clients|accounts|travel|prefer\w*|ideal\w*|relocat\w*|serv(?:e|es|ing)|(?:position|role|job) is (?:located|based))`;

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The posting names the board's own town or state as a place to live, to serve or to be: the tie is real. */
function tiedTo(text: string, places: readonly string[]): boolean {
  const names = new Set<string>();
  for (const place of places) {
    const [town, ...rest] = place.split(',').map((x) => x.trim());
    if (town && town.length > 2 && !/^(?:remote|united states|usa?)\b/i.test(town)) names.add(town);
    for (const [code, name] of Object.entries(STATE_NAMES)) if (rest.includes(code) || rest.some((x) => x.toLowerCase() === name.toLowerCase())) names.add(name);
  }
  if (!names.size) return false;
  const name = `(?<![\\p{L}])(?:${[...names].map(escaped).join('|')})(?![\\p{L}])`;
  return new RegExp(`\\b${HERE}\\b[^.\\n]{0,80}${name}|${name}[^.\\n]{0,60}\\b${HERE}\\b`, 'iu').test(text);
}

/** Does the posting say outright that anyone in the US may do this remote job? `places` are the ones its board gives. */
export function openAcrossUS(title: string, text: string, places: readonly string[]): boolean {
  if (BOUND.test(title) || STATE_IN_TITLE.test(title) || !/\bremote|\banywhere\b/i.test(`${title}\n${text}`)) return false;
  const named = SAID.some((re) =>
    [...text.matchAll(re)].some((m) => !BUT.test(text.slice(m.index + m[0].length, m.index + m[0].length + 140)) && !NOT_SAID.test(/[^.\n]*$/.exec(text.slice(Math.max(0, m.index - 90), m.index))![0])));
  return named && !tiedTo(text, places) && !places.some((p) => title.toLowerCase().includes(p.split(',')[0]!.trim().toLowerCase()));
}
