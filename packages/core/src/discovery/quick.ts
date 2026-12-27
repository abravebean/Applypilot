/**
 * A long rule, asked only of texts it could match. A rule like "talent pool|may not reflect current openings|…" takes
 * 50 microseconds on a posting, and a build asks hundreds of them of 480,000 postings, nearly always for nothing.
 * So the words a rule can't do without are read from the rule itself, and a posting that has none of them is passed over.
 * The words of a text are noted once, as the threes of letters in it. A three that is there by chance costs one more
 * look with the rule, never a wrong answer.
 */

/** What a text must have for a rule to match: these letters, all of these, or one of these. `true`: nothing we can name. */
type Need = true | { letters: readonly number[] } | { all: readonly Need[] } | { any: readonly Need[] };

/** One piece of a rule: every string it can match, when they are few (`null` when not), and what a text must have for it. */
interface Piece { exact: string[] | null; need: Need }

const SLOTS = 1 << 16;
const slot = (a: number, b: number, c: number): number => (Math.imul(Math.imul(a, 31) + b, 131) + c) & (SLOTS - 1);
/** More strings than this in one place are no longer kept apart. */
const FEW = 40;

function lettersOf(s: string): Need {
  if (s.length < 3) return true;
  const letters = [];
  for (let i = 2; i < s.length; i++) letters.push(slot(s.charCodeAt(i - 2), s.charCodeAt(i - 1), s.charCodeAt(i)));
  return { letters };
}
function all(needs: readonly Need[]): Need {
  const real = needs.filter((n) => n !== true);
  return real.length === 0 ? true : real.length === 1 ? real[0]! : { all: real };
}
const any = (needs: readonly Need[]): Need => (needs.some((n) => n === true) ? true : needs.length === 1 ? needs[0]! : { any: needs });
/** What a text must have for a piece, its strings counted in. */
const whole = (p: Piece): Need => (p.exact ? any(p.exact.map(lettersOf)) : p.need);

const NOTHING: Piece = { exact: [''], need: true };
const ANYTHING: Piece = { exact: null, need: true };

/** Reads a rule's source. Throws on what it doesn't know, and then the rule is always asked. */
class Reader {
  at = 0;
  source: string;
  constructor(source: string) {
    this.source = source;
  }

  /** "a|b|c", up to a closing bracket or the end. */
  choices(): Piece {
    const pieces = [this.row()];
    while (this.source[this.at] === '|') {
      this.at++;
      pieces.push(this.row());
    }
    if (pieces.length === 1) return pieces[0]!;
    const strings = pieces.flatMap((p) => p.exact ?? []);
    return pieces.every((p) => p.exact) && strings.length <= FEW ? { exact: [...new Set(strings)], need: true } : { exact: null, need: any(pieces.map(whole)) };
  }

  /** One piece after the other. Strings that stand side by side are read as one: "talent (pool|network)". */
  row(): Piece {
    const needs: Need[] = [];
    let strings = [''];
    let exact = true;
    const close = () => {
      needs.push(any(strings.map(lettersOf)));
      strings = [''];
      exact = false;
    };
    while (this.at < this.source.length && this.source[this.at] !== '|' && this.source[this.at] !== ')') {
      const p = this.repeated();
      if (!p.exact) {
        close();
        needs.push(p.need);
      } else if (strings.length * p.exact.length <= FEW) strings = strings.flatMap((a) => p.exact!.map((b) => a + b));
      else {
        close();
        strings = p.exact.length <= FEW ? p.exact : [''];
      }
    }
    if (exact) return { exact: strings, need: true };
    close();
    return { exact: null, need: all(needs) };
  }

  repeated(): Piece {
    const p = this.one();
    const how = /^(?:([*+?])|\{(\d+)(,?)(\d*)\})\??/.exec(this.source.slice(this.at, this.at + 12));
    if (!how) return p;
    this.at += how[0].length;
    const least = how[1] ? (how[1] === '+' ? 1 : 0) : Number(how[2]);
    const most = how[1] ? (how[1] === '?' ? 1 : Infinity) : how[3] ? Number(how[4] || Infinity) : Number(how[2]);
    if (least === 0) return most === 1 && p.exact ? { exact: [...new Set(['', ...p.exact])], need: true } : ANYTHING;
    return least === 1 && most === 1 ? p : { exact: null, need: whole(p) };
  }

  one(): Piece {
    const c = this.source[this.at++]!;
    if (c === '^' || c === '$') return NOTHING;
    if (c === '.') return ANYTHING;
    if (c === '[') return this.oneOf();
    if (c === '\\') return this.escaped();
    if (c === '(') return this.group();
    if (c === '*' || c === '+' || c === '?') throw new Error('unknown');
    return { exact: [c.toLowerCase()], need: true };
  }

  group(): Piece {
    const kind = /^\?(?::|<?[=!]|<\w+>)/.exec(this.source.slice(this.at, this.at + 40))?.[0];
    if (!kind && this.source[this.at] === '?') throw new Error('unknown');
    this.at += kind?.length ?? 0;
    const inside = this.choices();
    if (this.source[this.at++] !== ')') throw new Error('unknown');
    // What must or must not stand beside a place takes no letters itself.
    return kind && /[=!]$/.test(kind) ? NOTHING : inside;
  }

  escaped(): Piece {
    const c = this.source[this.at++]!;
    if (c === 'b' || c === 'B') return NOTHING;
    if (c === 'n') return { exact: ['\n'], need: true };
    if (/[dDwWsS]/.test(c)) return ANYTHING;
    if (/[a-zA-Z0-9]/.test(c)) throw new Error('unknown');
    return { exact: [c.toLowerCase()], need: true };
  }

  /** "['’]" is one of two letters; "[^.\n]" and "[a-z]" are too many to name. */
  oneOf(): Piece {
    const letters: string[] = [];
    let many = this.source[this.at] === '^';
    for (; this.at < this.source.length; this.at++) {
      const c = this.source[this.at]!;
      if (c === ']') {
        this.at++;
        return many || letters.length === 0 || letters.length > 6 ? ANYTHING : { exact: [...new Set(letters)], need: true };
      }
      if (c === '\\') {
        const next = this.source[++this.at]!;
        if (/[a-zA-Z0-9]/.test(next)) many = true;
        else letters.push(next);
      } else if (c === '-' && letters.length && this.source[this.at + 1] !== ']') many = true;
      else letters.push(c.toLowerCase());
    }
    throw new Error('unknown');
  }
}

/** What a text must have for this rule to match anywhere in it. */
export function needOf(rule: RegExp): Need {
  try {
    // \p{L}, \u2019 and the sets of the v flag are not read: such a rule is always asked.
    if (rule.flags.includes('v') || /\\[pPukxc0-9]/.test(rule.source)) return true;
    const reader = new Reader(rule.source);
    const read = reader.choices();
    return reader.at === rule.source.length ? whole(read) : true;
  } catch {
    return true;
  }
}

const needs = new WeakMap<RegExp, Need>();
function known(rule: RegExp): Need {
  let need = needs.get(rule);
  if (need === undefined) needs.set(rule, (need = needOf(rule)));
  return need;
}

/** The threes of letters of the last few texts asked about: a posting is asked hundreds of rules in a row. */
const KEPT = 3;
const noted: Array<{ text: string; has: Uint8Array }> = [];
function threesOf(text: string): Uint8Array {
  for (const n of noted) if (n.text.length === text.length && n.text === text) return n.has;
  const has = noted.length < KEPT ? new Uint8Array(SLOTS) : noted.pop()!.has.fill(0);
  const s = text.toLowerCase();
  let a = 0;
  let b = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    has[slot(a, b, c)] = 1;
    a = b;
    b = c;
  }
  noted.unshift({ text, has });
  return has;
}

function meets(has: Uint8Array, need: Need): boolean {
  if (need === true) return true;
  if ('letters' in need) return need.letters.every((l) => has[l] === 1);
  return 'all' in need ? need.all.every((n) => meets(has, n)) : need.any.some((n) => meets(has, n));
}

/** Shorter than this, a text is asked the rule itself. */
const SHORT = 400;

/** Whether any of these rules could match in this text, or in a part of it. False is certain. */
export function mayMatch(text: string, ...rules: readonly RegExp[]): boolean {
  if (!text || text.length < SHORT) return true;
  const has = threesOf(text);
  return rules.some((r) => meets(has, known(r)));
}

/** `rule.test(text)`, sooner. For a rule without the g or y flag. */
export const says = (rule: RegExp, text: string): boolean => mayMatch(text, rule) && rule.test(text);
