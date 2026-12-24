import { slips } from './slips.ts';

/**
 * Finds likely spelling mistakes in what a person wrote on a form. Few and sure rather than many: a word is a
 * mistake only when no word list has it and one real word is a slip away, so names, tools and other languages pass.
 * Nothing is changed here; the person decides. The word list is handed in (the extension carries its own).
 */
export interface Speller {
  correct(word: string): boolean;
  suggest(word: string): string[];
}
export interface Typo {
  /** As written. */
  word: string;
  fix: string;
}

/** Slips so common that the right word is certain, also where a word list guesses another or knows the slip as a word. */
const SURE: Readonly<Record<string, string>> = {
  teh: 'the', hte: 'the', adn: 'and', nad: 'and', taht: 'that', thier: 'their', wich: 'which', whith: 'with', wiht: 'with', becuase: 'because', becasue: 'because', becuse: 'because',
  recieve: 'receive', recieved: 'received', recieving: 'receiving', acheive: 'achieve', acheived: 'achieved', beleive: 'believe', definately: 'definitely', definatly: 'definitely', defiantely: 'definitely',
  seperate: 'separate', seperately: 'separately', experiance: 'experience', expirience: 'experience', experince: 'experience', responsable: 'responsible', responsiblity: 'responsibility', responsibilites: 'responsibilities',
  managment: 'management', enviroment: 'environment', enviornment: 'environment', oppurtunity: 'opportunity', oportunity: 'opportunity', oppertunity: 'opportunity', comunication: 'communication', succesful: 'successful', successfull: 'successful',
  sucessful: 'successful', proffesional: 'professional', profesional: 'professional', knowlege: 'knowledge', knowledgable: 'knowledgeable', maintainance: 'maintenance', maintenence: 'maintenance', occured: 'occurred', occuring: 'occurring',
  refered: 'referred', transfered: 'transferred', accomodate: 'accommodate', acommodate: 'accommodate', acomplish: 'accomplish', acomplished: 'accomplished', calender: 'calendar', collegue: 'colleague', collegues: 'colleagues', comittee: 'committee',
  commited: 'committed', committment: 'commitment', intrested: 'interested', intresting: 'interesting', untill: 'until', tommorow: 'tomorrow', tomorow: 'tomorrow', truely: 'truly', writting: 'writing', wierd: 'weird', payed: 'paid',
  alot: 'a lot', aswell: 'as well', infact: 'in fact', im: 'I’m', ive: 'I’ve', dont: 'don’t', doesnt: 'doesn’t', didnt: 'didn’t', cant: 'can’t', couldnt: 'couldn’t', wasnt: 'wasn’t', isnt: 'isn’t', havent: 'haven’t', wouldnt: 'wouldn’t',
};
/** British spellings are right too. */
const american = (w: string): string[] => [
  w.replace(/is(e|ed|es|er|ers|ing|ations?|ational)$/, 'iz$1'), w.replace(/ys(e|ed|es|ing)$/, 'yz$1'), w.replace(/our/, 'or'), w.replace(/ll(ed|ing|ers?)$/, 'l$1'), w.replace(/tre(s?)$/, 'ter$1'),
  w.replace(/ogue(s?)$/, 'og$1'), w.replace(/ence(s?)$/, 'ense$1'), w.replace(/amme(s?)$/, 'am$1'), w.replace(/dgement/, 'dgment'), w.replace(/ae/, 'e'), w.replace(/ilment/, 'illment'), w.replace(/ilful/, 'illful'),
];
const plain = (w: string) => w.replace(/’/g, "'");
const WORD = /(?<![\p{L}\p{N}@./\\_#+&'’-])\p{L}[\p{L}'’]*(?![\p{L}\p{N}@/\\_#+&-]|[.:]\p{L})/gu;
/** The same small word twice. "that that" and "had had" can be right. */
const TWICE = /(?<![\p{L}\p{N}'’-])(the|an?|and|to|of|in|is|for|with|my|I)( +)\1(?![\p{L}\p{N}'’-])/giu;

/**
 * The mistakes in `text`, each word once, at most `most`. `known` says which other words are fine: the person's
 * resume, the job's own words.
 */
export function findTypos(text: string, speller: Speller, known: (word: string) => boolean = () => false, most = 5): Typo[] {
  const out: Typo[] = [];
  const add = (word: string, fix: string) => {
    if (word !== fix && !out.some((t) => t.word === word)) out.push({ word, fix });
  };
  const words = [...text.matchAll(WORD)].map((m) => ({ w: m[0].replace(/['’]+$/, ''), at: m.index }));
  const right = (w: string): boolean => {
    const p = plain(w);
    const base = p.replace(/'s$/, '');
    return [p, base].some((x) => speller.correct(x) || known(x) || (x.endsWith('s') && known(x.slice(0, -1)))) || american(base).some((x) => x !== base && speller.correct(x));
  };
  const strange = words.filter(({ w }) => w.length > 2 && !Object.hasOwn(SURE, w.toLowerCase()) && !right(w) && !right(w.toLowerCase()));
  // Another language, or a list of names: no judge of that.
  if (words.length >= 4 && strange.length * 3 > words.length) return [];

  for (const { w, at } of words) {
    if (out.length >= most) break;
    const low = plain(w.toLowerCase());
    if (w === 'i') {
      if (/^i(['’](m|ve|d|ll)\b|[ ,])/.test(text.slice(at))) add('i', 'I');
      continue;
    }
    // "IT", "McKesson", "iOS": not plain words.
    if (/^i['’](m|ve|d|ll)$/.test(w)) {
      add(w, `I${w.slice(1)}`);
      continue;
    }
    if (/\p{Lu}/u.test(w.slice(1))) continue;
    const capital = /^\p{Lu}/u.test(w);
    const starts = /(^|[.!?\n]\s*)$/.test(text.slice(0, at));
    const shaped = (fix: string) => (capital ? fix[0]!.toUpperCase() + fix.slice(1) : fix);
    const sure = Object.hasOwn(SURE, low) ? SURE[low]! : null;
    if (sure) {
      if ((!capital || starts) && !known(low)) add(w, shaped(sure));
      continue;
    }
    // A capital inside a sentence is a name.
    if (low.length < 5 || (capital && (!starts || low.length < 7)) || !/^[a-z']+$/.test(low) || right(w) || right(low)) continue;
    // A real word with an everyday ending the list lacks ("precepted", "stocker") is a trade's word, not a slip.
    const stem = /^(.{4,}?)(ed|ers?|ing|ly|ness|able)$/.exec(low)?.[1];
    if (stem && (right(stem) || right(`${stem}e`))) continue;
    const max = low.length >= 9 ? 2 : 1;
    const fix = speller.suggest(low).find((s) => /^[a-z']+$/.test(s) && s[0] === low[0] && slips(low, s, max) <= max);
    // One letter off a plural or an ending is more often a word the list lacks ("trainings") than a slip.
    if (!fix || fix === `${low}s` || low === `${fix}s`) continue;
    add(w, shaped(fix));
  }
  for (const m of text.matchAll(TWICE)) if (out.length < most) add(m[0], m[1]!);
  return out;
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The text with these mistakes put right, whole words only; everything else stays as written. */
export function putRight(text: string, typos: readonly Typo[]): string {
  return typos.reduce((t, { word, fix }) => t.replace(new RegExp(`(?<![\\p{L}\\p{N}@./\\\\_#+&'’-])${escaped(word)}(?![\\p{L}\\p{N}@/\\\\_#+&-]${word === 'i' ? '|\\.' : ''}|[.:]\\p{L})`, 'gu'), () => fix), text);
}

/** Boxes that hold names, places and addresses, not sentences. */
const NOT_WORDS = /\b(names?|e-?mail|phone|address|street|city|state|country|zip|postal|links?|url|website|linkedin|github|portfolio|school|university|college|company|employer|user ?name|references?)\b/i;
/** Whether an answer is something to spell-check: a few words or more, in a box meant for words. */
export function isProse(field: { type: string; label: string; combobox?: boolean | undefined }, value: string): boolean {
  const words = value.trim().split(/\s+/).filter((w) => /\p{L}{2}/u.test(w)).length;
  if (field.combobox || (field.type !== 'text' && field.type !== 'textarea')) return false;
  return field.type === 'textarea' ? words >= 2 : words >= 2 && (!NOT_WORDS.test(field.label) || field.label.includes('?'));
}
