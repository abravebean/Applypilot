/**
 * `RegExp` for browsers that can't read "(?<=…)" and "(?<!…)" (Safari before iOS 16.4; client/old.ts puts it in place).
 * The browser still does the searching, with the pattern minus its lookbehinds: that finds every place the real one can
 * match, and some it can't. Each place found is then settled here, by the same rules a current browser follows.
 * A pattern without a lookbehind never comes through here: it stays the browser's own.
 */

type Node =
  | { t: 'empty' }
  | { t: 'char'; src: string }
  | { t: 'seq'; items: Node[] }
  | { t: 'alt'; options: Node[] }
  | { t: 'group'; n: number; body: Node }
  | { t: 'look'; behind: boolean; not: boolean; body: Node }
  | { t: 'repeat'; min: number; max: number; lazy: boolean; body: Node; from: number; to: number }
  | { t: 'back'; ref: number | string }
  | { t: 'start' | 'end' | 'edge' | 'inner' };

interface Parsed {
  root: Node;
  groups: number;
  names: Map<string, number>;
}

function parse(src: string, unicode: boolean): Parsed {
  let at = 0;
  let groups = 0;
  const names = new Map<string, number>();
  const hasNames = /\(\?<(?![=!])/.test(src);
  const fail = (): never => {
    throw new SyntaxError(`Invalid regular expression: /${src}/`);
  };

  const options = (): Node => {
    const all = [sequence()];
    while (src[at] === '|') {
      at++;
      all.push(sequence());
    }
    return all.length === 1 ? all[0]! : { t: 'alt', options: all };
  };

  const sequence = (): Node => {
    const items: Node[] = [];
    while (at < src.length && src[at] !== '|' && src[at] !== ')') {
      const from = groups;
      const body = atom();
      const count = /^(?:[*+?]|\{(\d+)(,(\d*))?\})(\??)/.exec(src.slice(at, at + 24));
      if (!count) {
        items.push(body);
        continue;
      }
      at += count[0].length;
      const sign = count[0][0];
      const min = sign === '{' ? Number(count[1]) : sign === '+' ? 1 : 0;
      const max = sign === '?' ? 1 : sign !== '{' ? Infinity : !count[2] ? min : count[3] ? Number(count[3]) : Infinity;
      items.push({ t: 'repeat', min, max, lazy: count[4] === '?', body, from: from + 1, to: groups });
    }
    return items.length === 1 ? items[0]! : items.length ? { t: 'seq', items } : { t: 'empty' };
  };

  const close = <T>(node: T): T => {
    if (src[at++] !== ')') fail();
    return node;
  };

  const atom = (): Node => {
    const c = src[at]!;
    if (c === '^' || c === '$') {
      at++;
      return { t: c === '^' ? 'start' : 'end' };
    }
    if (c === '(') return group();
    if (c === '[') {
      const from = at++;
      while (src[at] !== ']') {
        if (at >= src.length) fail();
        at += src[at] === '\\' ? 2 : 1;
      }
      at++;
      return { t: 'char', src: src.slice(from, at) };
    }
    if (c === '\\') return escape();
    const ch = unicode ? String.fromCodePoint(src.codePointAt(at)!) : c;
    at += ch.length;
    return { t: 'char', src: ch };
  };

  const group = (): Node => {
    const kind = /^\((?:\?(?::|<?[=!]|<([^>]+)>))?/.exec(src.slice(at))!;
    at += kind[0].length;
    if (kind[0] === '(' && src[at] === '?') fail();
    if (kind[0] === '(?:') return close(options());
    if (kind[0] === '(' || kind[1]) {
      const n = ++groups;
      if (kind[1]) names.set(kind[1], n);
      return close({ t: 'group', n, body: options() });
    }
    return close({ t: 'look', behind: kind[0][2] === '<', not: kind[0].endsWith('!'), body: options() });
  };

  const escape = (): Node => {
    const rest = src.slice(at, at + 80);
    if (/^\\[bB]/.test(rest)) {
      at += 2;
      return { t: rest[1] === 'b' ? 'edge' : 'inner' };
    }
    const name = hasNames || unicode ? /^\\k<([^>]+)>/.exec(rest) : null;
    const number = /^\\([1-9]\d*)/.exec(rest);
    const back = name ?? number;
    if (back) {
      at += back[0].length;
      return { t: 'back', ref: name ? back[1]! : Number(back[1]) };
    }
    const one = (unicode ? /^\\(?:[pP]\{[^}]*\}|u\{[^}]*\}|u[dD][89abAB]..\\u[dD][c-fC-F]..|u.{4}|x..|c.|[^])/ : /^\\(?:u[\da-fA-F]{4}|x[\da-fA-F]{2}|c[a-zA-Z]|[^])/).exec(rest);
    if (!one) return fail();
    at += one[0].length;
    return { t: 'char', src: one[0] };
  };

  const root = options();
  if (at < src.length) fail();
  return { root, groups, names };
}

const hasBehind = (n: Node): boolean =>
  n.t === 'look' ? n.behind || hasBehind(n.body) : n.t === 'seq' ? n.items.some(hasBehind) : n.t === 'alt' ? n.options.some(hasBehind) : n.t === 'group' || n.t === 'repeat' ? hasBehind(n.body) : false;
const hasGroup = (n: Node): boolean =>
  n.t === 'group' || (n.t === 'seq' ? n.items.some(hasGroup) : n.t === 'alt' ? n.options.some(hasGroup) : n.t === 'look' || n.t === 'repeat' ? hasGroup(n.body) : false);

/** The pattern with every lookbehind taken out: matches wherever the real one does, and more. Groups keep their numbers. */
function loosen(n: Node, names: Map<number, string>): string {
  switch (n.t) {
    case 'empty':
      return '(?:)';
    case 'char':
      return n.src;
    case 'start':
      return '^';
    case 'end':
      return '$';
    case 'edge':
      return '\\b';
    case 'inner':
      return '\\B';
    case 'back':
      return typeof n.ref === 'number' ? `(?:\\${n.ref})` : `\\k<${n.ref}>`;
    case 'seq':
      return n.items.map((i) => loosen(i, names)).join('');
    case 'alt':
      return `(?:${n.options.map((o) => loosen(o, names)).join('|')})`;
    case 'group':
      return `(${names.has(n.n) ? `?<${names.get(n.n)}>` : ''}${loosen(n.body, names)})`;
    case 'look':
      // "Not followed by X" can't lose a part of X: that would turn away places the real pattern takes.
      if (n.behind || (n.not && hasBehind(n.body))) return emptyGroups(n.body, names);
      return `(?${n.not ? '!' : '='}${loosen(n.body, names)})`;
    case 'repeat': {
      const body = loosen(n.body, names);
      const times = n.max === Infinity && n.min < 2 ? '*+'[n.min] : n.min === 0 && n.max === 1 ? '?' : `{${n.min},${n.max === Infinity ? '' : n.max}}`;
      return `${n.body.t === 'char' || n.body.t === 'group' ? body : `(?:${body})`}${times}${n.lazy ? '?' : ''}`;
    }
  }
}
/** Nothing, but with as many groups as `n` had, never filled. */
const emptyGroups = (n: Node, names: Map<number, string>): string => {
  const inside: string[] = [];
  const walk = (x: Node): void => {
    if (x.t === 'group') {
      inside.push(names.has(x.n) ? `(?<${names.get(x.n)}>)` : '()');
      walk(x.body);
    } else if (x.t === 'seq') x.items.forEach(walk);
    else if (x.t === 'alt') x.options.forEach(walk);
    else if (x.t === 'look' || x.t === 'repeat') walk(x.body);
  };
  walk(n);
  return `(?:${inside.map((g) => `${g}{0}`).join('')})`;
};

type Step = (i: number) => boolean;

/** Is this one character in the class? The browser says, once per character. */
function charTest(Real: RegExpConstructor, src: string, flags: string): (c: number) => boolean {
  const re = new Real(`^(?:${src})$`, flags);
  const low = new Int8Array(128);
  const high = new Map<number, boolean>();
  return (c) => {
    if (c < 128) return (low[c] ||= re.test(String.fromCharCode(c)) ? 1 : -1) === 1;
    let is = high.get(c);
    if (is === undefined) high.set(c, (is = re.test(String.fromCodePoint(c))));
    return is;
  };
}

/** Matches from exactly one place, trying things in the order the standard sets. */
class Matcher {
  private text = '';
  private end = 0;
  private caps: number[];
  private readonly run: Step;
  private readonly tests = new Map<string, (c: number) => boolean>();
  private readonly test: (src: string) => (c: number) => boolean;
  private readonly unicode: boolean;
  private readonly lines: boolean;
  private readonly parsed: Parsed;

  constructor(Real: RegExpConstructor, parsed: Parsed, root: Node, flags: string) {
    this.parsed = parsed;
    this.unicode = flags.includes('u');
    this.lines = flags.includes('m');
    this.caps = new Array<number>(parsed.groups * 2 + 2).fill(-1);
    const own = flags.replace(/[^ius]/g, '');
    this.test = (src) => this.tests.get(src) ?? this.tests.set(src, charTest(Real, src, own)).get(src)!;
    this.run = this.compile(root, (i) => ((this.end = i), true), false);
  }

  /** Start and end of every group (−1 where unused), or null. */
  at(text: string, i: number): number[] | null {
    this.text = text;
    this.caps.fill(-1);
    if (!this.run(i)) return null;
    this.caps[0] = i;
    this.caps[1] = this.end;
    return this.caps;
  }

  private newline(i: number) {
    const c = this.text.charCodeAt(i);
    return c === 10 || c === 13 || c === 0x2028 || c === 0x2029;
  }

  /** The character before or after `i`, or −1 at the edge of the text. */
  private read(i: number, back: boolean): number {
    if (back) {
      if (i <= 0) return -1;
      const c = this.text.charCodeAt(i - 1);
      if (this.unicode && c >= 0xdc00 && c <= 0xdfff && i > 1) {
        const pair = this.text.codePointAt(i - 2)!;
        if (pair > 0xffff) return pair;
      }
      return c;
    }
    if (i >= this.text.length) return -1;
    return this.unicode ? this.text.codePointAt(i)! : this.text.charCodeAt(i);
  }

  private compile(n: Node, next: Step, back: boolean): Step {
    switch (n.t) {
      case 'empty':
        return next;
      case 'char': {
        const is = this.test(n.src);
        return (i) => {
          const c = this.read(i, back);
          return c >= 0 && is(c) && next(i + (back ? -1 : 1) * (c > 0xffff ? 2 : 1));
        };
      }
      case 'seq':
        return back ? n.items.reduce((after, item) => this.compile(item, after, true), next) : n.items.reduceRight((after, item) => this.compile(item, after, false), next);
      case 'alt': {
        const options = n.options.map((o) => this.compile(o, next, back));
        return (i) => {
          for (const o of options) if (o(i)) return true;
          return false;
        };
      }
      case 'start':
        return (i) => (i === 0 || (this.lines && this.newline(i - 1))) && next(i);
      case 'end':
        return (i) => (i === this.text.length || (this.lines && this.newline(i))) && next(i);
      case 'edge':
      case 'inner': {
        const word = this.test('\\w');
        const at = (i: number) => i >= 0 && i < this.text.length && word(this.text.charCodeAt(i));
        const want = n.t === 'edge';
        return (i) => (at(i - 1) !== at(i)) === want && next(i);
      }
      case 'group': {
        // Entered at one edge and left at the other; the edge it was entered at is kept aside, for a group inside a repeat.
        const entered: number[] = [];
        const [first, last] = back ? [n.n * 2 + 1, n.n * 2] : [n.n * 2, n.n * 2 + 1];
        const body = this.compile(
          n.body,
          (i) => {
            const from = entered.pop()!;
            const was = [this.caps[first]!, this.caps[last]!] as const;
            this.caps[first] = from;
            this.caps[last] = i;
            if (next(i)) return true;
            [this.caps[first], this.caps[last]] = was;
            entered.push(from);
            return false;
          },
          back,
        );
        return (i) => {
          entered.push(i);
          if (body(i)) return true;
          entered.pop();
          return false;
        };
      }
      case 'look': {
        const body = this.compile(n.body, () => true, n.behind);
        return (i) => {
          const was = this.caps.slice();
          if (body(i) === n.not) {
            this.caps = was;
            return false;
          }
          if (n.not) this.caps = was;
          if (next(i)) return true;
          this.caps = was;
          return false;
        };
      }
      case 'back':
        return (i) => {
          const g = typeof n.ref === 'number' ? n.ref : this.parsed.names.get(n.ref)!;
          const from = this.caps[g * 2] ?? -1;
          const to = this.caps[g * 2 + 1] ?? -1;
          if (from < 0 || to < 0) return next(i);
          const size = to - from;
          const start = back ? i - size : i;
          if (start < 0 || start + size > this.text.length) return false;
          for (let k = 0; k < size; k++) {
            const a = this.text[from + k]!;
            if (a !== this.text[start + k] && !this.test(a.replace(/[\\^$.*+?()[\]{}|/]/, '\\$&'))(this.text.charCodeAt(start + k))) return false;
          }
          return next(back ? start : start + size);
        };
      case 'repeat':
        return n.body.t === 'char' ? this.repeatChar(n.body.src, n, next, back) : this.repeat(n, next, back);
    }
  }

  private repeatChar(src: string, n: Node & { t: 'repeat' }, next: Step, back: boolean): Step {
    const is = this.test(src);
    const dir = back ? -1 : 1;
    const step = (i: number) => {
      const c = this.read(i, back);
      return c >= 0 && is(c) ? i + dir * (c > 0xffff ? 2 : 1) : -1;
    };
    return (from) => {
      let i = from;
      let count = 0;
      while (count < n.min) {
        if ((i = step(i)) < 0) return false;
        count++;
      }
      if (n.lazy) {
        for (;;) {
          if (next(i)) return true;
          if (count++ >= n.max || (i = step(i)) < 0) return false;
        }
      }
      const least = i;
      for (let to: number; count < n.max && (to = step(i)) >= 0; count++) i = to;
      for (;;) {
        if (next(i)) return true;
        if (i === least) return false;
        // One character back; the size of the one just given up is read from the side it was taken from.
        i -= dir * (this.read(i, !back) > 0xffff ? 2 : 1);
      }
    };
  }

  private repeat(n: Node & { t: 'repeat' }, next: Step, back: boolean): Step {
    let count = 0;
    let from = -1;
    const again: Step = (i) => {
      const [c, f] = [count, from];
      const more = () => {
        if (c >= n.max) return false;
        const was = n.to >= n.from ? this.caps.slice() : null;
        if (was) this.caps.fill(-1, n.from * 2, n.to * 2 + 2);
        count = c + 1;
        from = i;
        if (body(i)) return true;
        count = c;
        from = f;
        if (was) this.caps = was;
        return false;
      };
      if (c < n.min) return more();
      const on = () => {
        if (next(i)) return true;
        count = c;
        from = f;
        return false;
      };
      return n.lazy ? on() || more() : more() || on();
    };
    // A turn that took nothing, past the ones asked for, would go on for ever.
    const body = this.compile(n.body, (i) => !(i === from && count > n.min) && again(i), back);
    return (i) => {
      const [c, f] = [count, from];
      count = 0;
      from = -1;
      if (again(i)) return true;
      count = c;
      from = f;
      return false;
    };
  }
}

interface Ready {
  loose: RegExp;
  /** Settles a place the loose pattern found; null when it isn't a match after all. */
  settle: (found: RegExpExecArray) => RegExpExecArray | null;
}

function prepare(Real: RegExpConstructor, src: string, flags: string): Ready {
  const unicode = flags.includes('u');
  const parsed = parse(src, unicode);
  const names = new Map([...parsed.names].map(([name, n]) => [n, name]));
  const loose = new Real(loosen(parsed.root, names), `${flags.replace(/[gy]/g, '')}g`);
  // Lookbehinds only in front of the rest: once they hold, what the browser found is the match itself.
  const items = parsed.root.t === 'seq' ? parsed.root.items : [parsed.root];
  const behind = (n: Node) => n.t === 'look' && n.behind && !hasGroup(n);
  const rest = items.findIndex((n) => !behind(n));
  const front = rest < 0 ? items : items.slice(0, rest);
  if (front.length && !items.slice(front.length).some(hasBehind)) {
    const holds = new Matcher(Real, parsed, { t: 'seq', items: front }, flags);
    return { loose, settle: (found) => (holds.at(found.input, found.index) ? found : null) };
  }
  const whole = new Matcher(Real, parsed, parsed.root, flags);
  return {
    loose,
    settle: (found) => {
      const caps = whole.at(found.input, found.index);
      if (!caps) return null;
      for (let g = 0; g <= parsed.groups; g++) found[g] = caps[g * 2]! < 0 ? (undefined as unknown as string) : found.input.slice(caps[g * 2], caps[g * 2 + 1]);
      if (found.groups) for (const [name, n] of parsed.names) found.groups[name] = found[n]!;
      return found;
    },
  };
}

/** The page's `RegExp`, made from the browser's own. */
export function withLookbehind(Real: RegExpConstructor): RegExpConstructor {
  const known = new Map<string, Ready>();
  const readyFor = (src: string, flags: string) => {
    const key = `${flags}/${src}`;
    let ready = known.get(key);
    if (!ready) {
      if (known.size > 3000) known.clear();
      known.set(key, (ready = prepare(Real, src, flags)));
    }
    return ready;
  };
  const find = (ready: Ready, unicode: boolean, text: string, from: number, only: boolean): RegExpExecArray | null => {
    for (let at = from; at <= text.length; ) {
      ready.loose.lastIndex = at;
      const found = ready.loose.exec(text);
      if (!found || (only && found.index !== from)) return null;
      const next = found.index + (unicode && text.codePointAt(found.index)! > 0xffff ? 2 : 1);
      const match = ready.settle(found);
      if (match) return match;
      if (only) return null;
      at = next;
    }
    return null;
  };

  const make = (src: string, flags: string): RegExp => {
    // An ordinary RegExp to look at (flags, lastIndex, instanceof), with its own way of matching. Read only once it is used.
    const re = new Real('(?:)', flags);
    const unicode = flags.includes('u');
    const search = (text: string, from: number, only: boolean) => find(readyFor(src, flags), unicode, text, from, only);
    const own = (key: PropertyKey, value: unknown) => Object.defineProperty(re, key, { value, configurable: true, writable: true });
    own('source', src);
    own('constructor', Old);
    own('toString', () => `/${src}/${flags}`);
    own('exec', (input: unknown) => {
      const text = String(input);
      const moves = re.global || re.sticky;
      const match = search(text, moves ? re.lastIndex : 0, re.sticky);
      if (moves) re.lastIndex = match ? match.index + match[0].length : 0;
      return match;
    });
    // The standard way asks at every character in turn; this looks for the next place instead. Same pieces.
    own(Symbol.split, (input: unknown, limit?: number) => {
      const text = String(input);
      const most = limit === undefined ? 2 ** 32 - 1 : limit >>> 0;
      const pieces: string[] = [];
      if (!most) return pieces;
      if (!text) return search(text, 0, false) ? pieces : [text];
      let done = 0;
      for (let at = 0; at < text.length; ) {
        const match = search(text, at, false);
        if (!match || match.index >= text.length) break;
        const end = match.index + match[0].length;
        if (end === done) {
          at = match.index + (unicode && text.codePointAt(match.index)! > 0xffff ? 2 : 1);
          continue;
        }
        pieces.push(text.slice(done, match.index));
        if (pieces.length === most) return pieces;
        for (let g = 1; g < match.length; g++) {
          pieces.push(match[g]!);
          if (pieces.length === most) return pieces;
        }
        at = done = end;
      }
      pieces.push(text.slice(done));
      return pieces;
    });
    return re;
  };

  const Old = function (this: unknown, pattern?: RegExp | string, flags?: string): RegExp {
    const from = pattern instanceof Real ? pattern : null;
    if (from && flags === undefined && !new.target) return from;
    const src = from ? from.source : pattern === undefined ? '' : String(pattern);
    const how = flags ?? from?.flags ?? '';
    return src.includes('(?<=') || src.includes('(?<!') ? make(src, how) : new Real(pattern as string, flags);
  } as unknown as RegExpConstructor;
  Object.setPrototypeOf(Old, Real);
  Object.defineProperty(Old, 'prototype', { value: Real.prototype });
  // What matchAll copies a pattern with.
  Object.defineProperty(Old, Symbol.species, { value: Old });
  return Old;
}
