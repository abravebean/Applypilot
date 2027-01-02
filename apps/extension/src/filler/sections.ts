import { schoolsFrom, type SchoolEntry } from '@applypilot/core/onboard/education.ts';
import { answerField, CERT_GROUP, certificationsOf, type AnswerContext } from '@applypilot/core/apply/questions.ts';
import { deepAll, scanForm, type ScannedField } from '@applypilot/core/apply/form-scan.ts';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import type { LanguageLevel } from '@applypilot/core/onboard/setup.ts';
import { pastAnswers, pastSchools, type RememberedAnswers } from '@applypilot/core/apply/remembered.ts';
import { pastDetail, type PastKind } from '@applypilot/core/apply/past.ts';
import { comboOptions, fill, hasAnswer, inputsOf, menuOptions, pickFromPrompt, PROMPT, promptChosen, setChecked, shownAnswer, type ToKeep } from './fill-form.ts';
import { mark } from './marks.ts';
import { WORK_BLOCK } from './work-history.ts';
import { STATE_NAMES as STATES, stateCode } from '@applypilot/core/config/states.ts';

/**
 * "Work experience" and "Education" sections that ask for each job or school in boxes of its own, with a button for
 * one more ("Add another"). Each is copied from the person's resume, word for word, in its order. What the resume
 * doesn't say (a month, a GPA) stays empty. The section is theirs as soon as something in it is not from the resume.
 * Workday's own job boxes are done in work-history.ts.
 */
type Kind = 'job' | 'school' | 'cert' | 'site' | 'lang';
const KINDS: Kind[] = ['job', 'school', 'cert', 'site', 'lang'];
type Part = 'title' | 'company' | 'place' | 'city' | 'state' | 'about' | 'school' | 'degree' | 'discipline' | 'cert' | 'url' | 'graduated' | 'kind' | 'language' | 'level' | 'now' | 'start' | 'end' | 'month' | 'year';
/** On a block's element: the general filler leaves its boxes to this file. */
export const ENTRY = 'data-applypilot-entry';
const MOST = 10;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** "School 2", "Job title #1 (optional)": the number and the note are not the question. */
const asked = (label: string) => label.replace(/\((optional|required)\)/gi, ' ').replace(/[\s#(]*\d+\)?\s*$/, '').replace(/[?:*]+\s*$/, '').replace(/\s+/g, ' ').trim();

const DATE_PARTS: Array<[Part, RegExp]> = [
  ['now', /^(i )?(am )?(currently|current|still|present)\b(?!.*\b(salary|pay|company|title|employer|address)\b)|\b(currently|still) (work|employed|attend|enrolled|study)|^(is this )?(your )?current (role|job|position|employer)$/i],
  ['start', /^(start(ed|ing)?|from|began|hired?|employed from|first year attended|date (started|from))\b/i],
  ['end', /^(end(ed|ing)?|to|until|left|employed to|last year attended|date (ended|to|left|graduated)|graduat\w+|(expected )?graduation|year (graduated|of graduation|completed)|completion)\b/i],
  ['month', /^month$/i],
  ['year', /^year$/i],
];
const PARTS: Record<Kind, Array<[Part, RegExp]>> = {
  job: [
    ['title', /^(job |position |your |role )?(title|position|role)( held| title| name)?$|^job title ?\/ ?position$/i],
    ['company', /^(company|employer|organi[sz]ation)( name|['’]s name)?$|^name of (company|employer|organi[sz]ation)$|^company ?\/ ?employer$/i],
    ['place', /^(job |work |company |employer )?(location|city,? (and |& )?state)$/i],
    // Inside a job's boxes these are the employer's, not where the person lives.
    ['city', /^(job |work |company |employer )?(city|town)$/i],
    ['state', /^(job |work |company |employer )?state( ?\/ ?province)?$/i],
    ['about', /^(job |role |position |work )?(description|duties|responsibilities|summary)\b.{0,40}$|^(describe|description of) (your |the )?(role|duties|responsibilities|work)\b.{0,30}$/i],
    ...DATE_PARTS,
  ],
  school: [
    ['school', /^((name of )?(school|university|college|institution)|(school|university|college|institution) name|(school|college|university) ?(\/|or|,) ?(school|university|college|institution)( name)?|educational institution)$/i],
    ['degree', /^(degree|degree (type|level|earned|obtained|received)|type of degree|education level|level of education)$/i],
    ['discipline', /^(discipline|major|field of study|area of study|course of study|concentration|major ?\/ ?field of study|degree ?\/ ?major)$/i],
    ['graduated', /^(did|have) you graduated?\b.{0,20}$|^graduated$/i],
    ['kind', /^(school|institution) type$|^type of (school|institution)$/i],
    ...DATE_PARTS,
  ],
  // Only the name: a number or a date of issue is the person's to add.
  cert: [['cert', /^((professional )?certifications?|licen[sc]es?|licen[sc]es? ?(\/|or|and|&) ?certifications?|certifications? ?(\/|or|and|&) ?licen[sc]es?)( name)?$/i]],
  site: [['url', /^(url|web ?sites?|web ?site (url|address)|web address|link)$/i]],
  // "I am fluent in this language" is ticked only for a language they call fluent or native. How well they read,
  // write or listen is a question of its own: theirs.
  lang: [
    ['language', /^languages?( name)?$/i],
    ['now', /\b(fluent|native)\b.{0,30}\blanguage\b/i],
    ['level', /^(overall|speaking|(overall |language |speaking )?(proficiency|fluency|level|ability)( level)?)$/i],
  ],
};
const ANCHOR = { job: 'title', school: 'school', cert: 'cert', site: 'url', lang: 'language' } as const;
const WHAT: Record<Kind, string> = { job: 'Work experience', school: 'Education', cert: 'Certifications', site: 'Websites', lang: 'Languages' };
/** Sections known only by the heading over them, with an "Add" of their own. */
const byHeading = (kind: Kind) => kind === 'cert' || kind === 'site' || kind === 'lang';
const fromSetup = (kind: Kind) => kind === 'site' || kind === 'lang';
const HEADING: Record<Kind, RegExp> = {
  job: /^(work|employment|professional|job|relevant)?\s*(experience|history|employment|background)( \(.*\))?$|^(previous )?employment$/i,
  school: /^education(al)?( (history|background|information|details))?( \(.*\))?$/i,
  cert: /^(licen[sc]es? (and|&) )?certifications?( (and|&) licen[sc]es?)?$/i,
  site: /^(web ?sites?|links|web ?sites? (and|&) .{1,30})$/i,
  lang: /^languages?( spoken| skills| proficiency)?$/i,
};
const ADD: Record<Kind, RegExp> = {
  job: /^\W*add( another| a| an| more| new)?( (work|employment|job|professional|previous))?( (experience|job|position|employment|employer|history|role))$/i,
  school: /^\W*add( another| a| an| more| new)?( (education|school|degree|college|university))( history)?$/i,
  cert: /^\W*add( another| a| new)?( (certification|licen[sc]e))$/i,
  site: /^\W*add( another| a| new)?( (web ?site|link|url))$/i,
  lang: /^\W*add( another| a| new)?( language)$/i,
};
const ADD_ANY = /^\W*add( another| more| new)?( (one|entry|item))?$/i;
/** The person, not a job or school: the section ends before these. */
const PERSON = /\b(first|last|full|legal|preferred) name\b|^name$|\be-?mail\b|\bphone\b|\bresum[eé]\b|\bcover letter\b|\blinkedin\b/i;

/** Boxes of the job itself that sound like the person's: "Company Phone Number" (Paylocity). */
const EMPLOYERS = /^(the )?(company|employer|supervisor|manager|school)(['’]s)?\b/i;
const partOf = (kind: Kind, f: ScannedField): Part | null => PARTS[kind].find(([, re]) => re.test(asked(f.label)))?.[0] ?? null;
const saysOf = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
const shown = (e: Element) => e.getClientRects().length > 0;

/** "Add Education" with a "Cancel" next to it keeps what is in the open boxes, like a "Save": the person's to press. */
const cancelBeside = (b: Element): boolean => [b.parentElement, b.parentElement?.parentElement].some((p) => p && !p.matches('form, main, body') && [...p.querySelectorAll('button, a, [role="button"]')].some((x) => x !== b && shown(x) && /^\W*(cancel|discard)\W*$/i.test(saysOf(x))));
const SAVES = /^\s*(save|done|add)( (entry|experience|education|and close))?\s*$/i;
/** The button that keeps a block's boxes, when it has one of its own. */
const saveOf = (kind: Kind, box: Element): HTMLElement | null =>
  [...box.querySelectorAll<HTMLElement>('button, [role="button"]')].find((b) => shown(b) && (SAVES.test(saysOf(b)) || (ADD[kind].test(saysOf(b)) && cancelBeside(b)))) ?? null;

/** A button that adds one more. Never one that could send the form, nor a link to another page. */
function addButtons(kind: Kind, root: ParentNode = document): HTMLElement[] {
  const all = root === document ? deepAll<HTMLElement>('button, a, [role="button"]') : [...root.querySelectorAll<HTMLElement>('button, a, [role="button"]')];
  const fits = all.filter((b) => {
    if (!shown(b) || b.closest('applypilot-filler, nav, header, footer') || cancelBeside(b)) return false;
    if (b instanceof HTMLButtonElement && (b.disabled || (b.form && b.type === 'submit'))) return false;
    if (b instanceof HTMLAnchorElement && b.getAttribute('href') && !/^(#|javascript:)/i.test(b.getAttribute('href')!)) return false;
    const says = saysOf(b) || b.getAttribute('aria-label') || '';
    return ADD[kind].test(says) || ADD_ANY.test(says);
  });
  const named = fits.filter((b) => ADD[kind].test(saysOf(b)) || ADD[kind].test(b.getAttribute('aria-label') ?? ''));
  return named.length ? named : fits;
}
const others = (kind: Kind): Kind[] => KINDS.filter((k) => k !== kind);
const HEADS = 'h1, h2, h3, h4, h5, h6, legend, [role="heading"]';
const headSays = (h: Element) => saysOf(h).replace(/[*:]+$/, '').replace(/\s+\d+$/, '').trim();
/** The heading a box stands under. */
function headBefore(el: Element): string {
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    const head = [...box.querySelectorAll(HEADS)].filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1);
    if (head) return headSays(head);
  }
  return '';
}

interface Block {
  box: HTMLElement;
  parts: Array<{ part: Part | null; field: ScannedField; els: HTMLInputElement[] }>;
}

const SECTION_HEADS = 'h1, h2, h3, h4, h5, h6, [role="heading"]';
const heads = () => deepAll<HTMLElement>(SECTION_HEADS).filter(shown);
const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
/** A section heading stands between two boxes. */
const headBetween = (a: Element, b: Element) => heads().some((h) => follows(a, h) && follows(h, b));
/** The heading a box stands under is this kind of section's. */
const lastHead = (el: Element, kind: Kind) => {
  const h = heads().filter((x) => follows(x, el)).at(-1);
  return !!h && HEADING[kind].test(saysOf(h).replace(/[*:]+$/, '').trim());
};
/** A block's boxes are this file's: the general filler leaves them. */
const claim = (b: Block, kind: Kind) => {
  b.box.setAttribute(ENTRY, kind);
  for (const p of b.parts) for (const e of p.els) if (!b.box.contains(e)) e.setAttribute(ENTRY, kind);
};

/** The section's blocks as they are now, each with its boxes. */
function blocksOf(kind: Kind): Block[] {
  const fields = scanForm()
    .map((field) => ({ field, els: inputsOf(field), part: partOf(kind, field) }))
    .filter((f) => f.els.length && !f.els[0]!.closest(`[${WORK_BLOCK}]`));
  // "URL" and "Certification" are a section's only by the heading over them.
  const named = byHeading(kind);
  const anchors = fields.filter((f) => f.part === ANCHOR[kind] && (!named || HEADING[kind].test(headBefore(f.els[0]!))));
  const foreign = fields.filter((f) => (PERSON.test(f.field.label) && !EMPLOYERS.test(asked(f.field.label))) || (!named && others(kind).some((o) => partOf(o, f.field) === ANCHOR[o])));
  const out: Block[] = [];
  for (const a of anchors) {
    const inside = (box: Element, list: typeof fields) => list.filter((f) => box.contains(f.els[0]!));
    let box = a.els[0]!.parentElement;
    for (let up = box?.parentElement; up && !up.matches('form, main, body'); up = up.parentElement) {
      if (inside(up, anchors).length > 1 || inside(up, foreign).length || addButtons(kind, up).length) break;
      box = up;
      // Boxes with a Save and a Cancel of their own end there.
      if ([...up.querySelectorAll('button')].some((b) => shown(b) && cancelBeside(b))) break;
    }
    if (!box) continue;
    let parts = inside(box, fields);
    // Boxes that lie flat under the section's heading, with nothing around one job's (Hireology): from the heading to
    // the next one, or to the next job's.
    if (!named && parts.length === 1 && lastHead(a.els[0]!, kind)) {
      const at = fields.indexOf(a);
      const apart = (x: (typeof fields)[number], y: (typeof fields)[number]) => anchors.includes(y) || foreign.includes(y) || headBetween(x.els[0]!, y.els[0]!);
      let [from, to] = [at, at];
      while (from > 0 && !apart(fields[from]!, fields[from - 1]!) && !headBetween(fields[from - 1]!.els[0]!, fields[from]!.els[0]!)) from--;
      while (to < fields.length - 1 && !apart(fields[to]!, fields[to + 1]!)) to++;
      parts = fields.slice(from, to + 1);
    }
    const has = (p: Part) => parts.some((x) => x.part === p);
    const dated = has('start') || has('end') || has('year');
    // "Current company" and "Current title" beside each other are about today, and a reference has no dates.
    if (named || (kind === 'job' ? has('company') && (dated || has('about')) : has('degree') || has('discipline') || dated)) out.push({ box, parts });
  }
  return out;
}

/** The section's "Add another": by its own words, or the nearest one after its blocks or its heading. */
function addButton(kind: Kind, blocks: Block[]): HTMLElement | null {
  const from = blocks.at(-1)?.box ?? deepAll<HTMLElement>('h1, h2, h3, h4, h5, h6, legend, [role="heading"]').find((h) => shown(h) && HEADING[kind].test(saysOf(h).replace(/[*:]+$/, '').trim()));
  const named = addButtons(kind).filter((b) => ADD[kind].test(saysOf(b)) || ADD[kind].test(b.getAttribute('aria-label') ?? ''));
  if (!from) return named.length === 1 ? named[0]! : null;
  for (let box = from.parentElement; box && box !== document.body; box = box.parentElement) {
    // Past its own section: another heading of the same kind of size, or the other section's.
    const heads = [...box.querySelectorAll('h1, h2, h3, h4, h5, h6, legend, [role="heading"]')];
    if (heads.some((h) => others(kind).some((o) => HEADING[o].test(headSays(h)))) || (from.matches('h1, h2, h3, h4, h5, h6') && heads.some((h) => h !== from && h.tagName === from.tagName))) break;
    const after = addButtons(kind, box).filter((b) => from.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (after.length) return after[0]!;
  }
  return named.length === 1 ? named[0]! : null;
}

interface Entry {
  label: string;
  /** What tells it from the others. */
  names: string[];
  start?: string | undefined;
  end?: string | undefined;
  now: boolean;
  /** Writes what they said about it on an earlier form. False: nothing for this box. */
  earlier?: ((f: ScannedField) => Promise<boolean>) | undefined;
  give: (part: Part, f: ScannedField) => Promise<boolean>;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The options a drop-down offers, read once it is needed. */
async function withOptions(f: ScannedField): Promise<ScannedField> {
  const el = inputsOf(f)[0];
  if (!el) throw new Error('field is gone');
  if (el.closest(PROMPT)) return f; // its list shows only for a search
  if (f.menu) f.options = await menuOptions(el).catch(() => []);
  else if (f.combobox) f.options = await comboOptions(el);
  return f;
}
async function text(f: ScannedField, value: string | null | undefined, others: string[] = []): Promise<boolean> {
  if (!value) return false;
  const el = inputsOf(f)[0];
  if (el?.closest(PROMPT)) {
    await pickFromPrompt(el, [value, ...others]);
    return true;
  }
  if (!f.options && !f.menu && !f.combobox) {
    await fill(f, { kind: 'text', value, key: 'resume' }, {});
    return true;
  }
  await withOptions(f);
  const pick = f.options?.find((o) => [value, ...others].some((w) => words(o) === words(w)));
  if (!pick && !f.combobox) return false;
  await fill(f, pick ? { kind: 'option', value: pick, key: 'resume' } : { kind: 'text', value, key: 'resume' }, {});
  return true;
}

/** A date in the shape its box takes. False: the box wants more than the resume says (a day, a month). */
async function date(f: ScannedField, value: string | undefined, only: 'month' | 'year' | null): Promise<boolean> {
  if (!value) return false;
  const [year = '', month = ''] = value.split('-');
  if (only === 'year') return text(f, year);
  if (only === 'month') return month ? text(f, MONTHS[Number(month) - 1], [MONTHS[Number(month) - 1]!.slice(0, 3), month, String(Number(month))]) : false;
  const el = inputsOf(f)[0]!;
  const shape = `${el.getAttribute('placeholder') ?? ''} ${f.label}`;
  if (el.type === 'month') return month ? text(f, value) : false;
  if (el.type === 'date' || f.type === 'date' ? /\bdd?\b/i.test(shape) || el.type === 'date' : /\bdd?\b/i.test(shape)) return false;
  if (el.type === 'number' || /^\W*yyyy\W*$/i.test(el.getAttribute('placeholder') ?? '') || /\byear\b/i.test(f.label) || (el instanceof HTMLSelectElement && f.options?.some((o) => /^(19|20)\d\d$/.test(o.trim())))) return text(f, year);
  if (f.options) return false;
  return month ? text(f, `${month}/${year}`) : /mm/i.test(shape) ? false : text(f, year);
}

function jobEntries(master: MasterResume, past?: PastOnForms): Entry[] {
  return master.experience
    .filter((e) => e.title && e.company)
    .slice(0, MOST)
    .map((e) => ({
      label: `${e.title}, ${e.company}`,
      names: [e.title, e.company],
      earlier: past?.about('job', `${e.title}, ${e.company}`),
      start: e.start,
      end: e.end === 'present' ? undefined : e.end,
      now: e.end === 'present',
      give: (part, f) => {
        if (part === 'about') {
          // Whole points only, as many as the box takes.
          const most = Number(inputsOf(f)[0]?.getAttribute('maxlength')) || Infinity;
          let all = '';
          for (const b of e.bullets) if ((all + b.text).length + 1 <= most) all += `${all ? '\n' : ''}${b.text}`;
          return text(f, all);
        }
        // "Denver, CO": a city, then a state. Anything else is not split by guessing.
        const [city, state, more] = (e.location ?? '').split(',').map((x) => x.trim());
        const split = !!city && !!state && more === undefined;
        if (part === 'city') return text(f, split ? city : null);
        if (part === 'state') return text(f, split ? state : null, split && STATES[state!.toUpperCase()] ? [STATES[state!.toUpperCase()]!] : []);
        return text(f, part === 'title' ? e.title : part === 'company' ? e.company : part === 'place' ? e.location : null);
      },
    }));
}

function schoolEntries(schools: SchoolEntry[], ctx: AnswerContext, past?: PastOnForms): Entry[] {
  return schools.slice(0, MOST).map((s) => {
    const { school, degree, discipline } = s;
    const own = { ...ctx, config: { ...ctx.config, answers: { ...ctx.config.answers, education: { school, ...(degree ? { degree } : {}), ...(discipline ? { discipline } : {}) } } } } as AnswerContext;
    return {
      label: s.degree ? `${s.degree}, ${school}` : school,
      names: [school],
      earlier: past?.about('school', school),
      start: s.start,
      end: s.end,
      now: false,
      give: async (part, f) => {
        // The resume names a degree only once it is earned (schoolsFrom).
        if (part === 'graduated') return s.degree ? text(f, 'Yes') : false;
        if (part === 'kind') {
          const type = s.bootcamp ? /\b(boot ?camp|speciali[sz]ed|trade|vocational|technical)\b/i : /^(associate|bachelor)/i.test(s.degree ?? '') ? /\b(college|university)\b/i : null;
          const fits = type ? ((await withOptions(f)).options ?? []).filter((o) => type.test(o)) : [];
          return fits.length === 1 ? text(f, fits[0]) : false;
        }
        if (!s[part as 'school' | 'degree' | 'discipline']) return false;
        await withOptions(f);
        const answer = answerField({ ...f, label: part === 'school' ? 'School' : part === 'degree' ? 'Degree' : 'Discipline' }, own);
        if (answer.kind === 'option' || (answer.kind === 'text' && !f.options?.length)) {
          await fill(f, answer, {});
          return true;
        }
        // A list to pick from: the choice that is the answer, or the only one that starts with it. "Associates" for
        // "Associate's" too: the same once the apostrophe is gone.
        const plain = (t: string) => t.toLowerCase().replace(/['’]/g, '');
        const want = plain(s[part as 'degree']!);
        const starts = (f.options ?? []).filter((o) => plain(o).startsWith(want));
        const pick = f.options?.find((o) => plain(o) === want) ?? (starts.length === 1 ? starts[0] : undefined);
        if (!pick) return false;
        await fill(f, { kind: 'option', value: pick, key: part }, {});
        return true;
      },
    };
  });
}

/** The page has a section for jobs or schools to add to, maybe with no box open yet. */
export const hasSections = (): boolean => (['job', 'school'] as const).some((k) => blocksOf(k).length > 0 || addButton(k, []) !== null);

/** What a block says already, to know whose it is. */
const said = (b: Block, parts: Part[]) => b.parts.filter((p) => p.part && parts.includes(p.part)).map((p) => words(p.els[0] instanceof HTMLSelectElement ? (p.els[0].selectedIndex > 0 ? p.els[0].selectedOptions[0]!.text : '') : p.field.combobox && !p.field.menu && !p.els[0]!.closest(PROMPT) ? (p.els[0]!.closest('[class*="control"], [class*="select"]')?.textContent ?? p.els[0]!.value) : shownAnswer(p.field, p.els)));
const empty = (b: Block) => !b.parts.some((p) => p.part && p.part !== 'now' && hasAnswer(p.field, {}));

/**
 * What they typed in a job's or school's boxes that the resume doesn't say, to keep with that job or school. Read from
 * the page each time, so entries they add themselves count too. A street they picked from a list fills the city and
 * ZIP beside it: those are theirs as well.
 */
export function pastToKeep(ctx: AnswerContext): ToKeep[] {
  const onResume = (schoolsFrom(ctx.config.master.education) ?? []).map((s) => words(s.school));
  return (['job', 'school'] as const).flatMap((kind) =>
    blocksOf(kind).flatMap((b) => {
      const says = (part: Part) => {
        const p = b.parts.find((x) => x.part === part);
        return p ? shownAnswer(p.field, p.els) : '';
      };
      const names = kind === 'job' ? [says('title'), says('company')] : [says('school')];
      if (names.some((n) => !n)) return [];
      const name = names.join(', ');
      const details = b.parts.map((p) => ({ ...p, detail: pastDetail(kind, p.field.label) })).filter((p) => p.detail && !(p.detail === 'school' && onResume.includes(words(name))));
      // The same question twice: two entries read as one, so whose answer it is can't be told.
      if (new Set(details.map((p) => p.detail)).size < details.length) return [];
      const street = details.find((p) => p.detail === 'street');
      return details.map(({ field, els, detail }): ToKeep => ({ field, els, past: { kind, name, detail: detail! }, ...(street && ['city', 'county', 'state', 'zip'].includes(detail!) ? { withEls: street } : {}) }));
    }),
  );
}

export interface SectionsReport {
  filled: Array<{ label: string; value: string }>;
  forYou: Array<{ label: string; reason: string }>;
  notes: string[];
  /** Buttons that keep an entry Fill wrote: once the person presses one, Fill adds the next. */
  saves: HTMLElement[];
}

interface Plan {
  kind: Kind;
  entries: Entry[];
}
/** Which sections this page has that can be copied from the resume. Their boxes are set aside from the general filler. */
export function planSections(ctx: AnswerContext, past?: PastOnForms): Plan[] {
  const plans: Plan[] = [];
  const named = schoolsFrom(ctx.config.master.education) ?? [];
  // After the resume's: schools they added to an earlier form themselves (a high school, mostly).
  const schools = [...named, ...(past?.schools ?? []).filter((s) => !named.some((n) => words(n.school) === words(s.school)))];
  for (const { el } of skillBoxes()) el.closest(PROMPT)!.setAttribute(ENTRY, 'skills');
  for (const kind of KINDS) {
    const entries = kind === 'job' ? jobEntries(ctx.config.master, past) : kind === 'school' ? schoolEntries(schools, ctx, past) : kind === 'cert' ? certEntries(ctx.config.master) : kind === 'site' ? siteEntries(ctx) : languageEntries(ctx);
    if (!entries.length) continue;
    const blocks = blocksOf(kind);
    const add = addButton(kind, blocks);
    if (byHeading(kind)) {
      // Only a section of its own, under its own heading, with a way to add to it.
      if (!add || !headed(kind, add, blocks)) continue;
      for (const b of blocks) claim(b, kind);
      plans.push({ kind, entries });
      continue;
    }
    // One school and no way to add another: the general filler gives the highest degree there. Nothing to give, and
    // one school known from elsewhere: that one.
    const only = blocks.length === 1 && entries.length === 1 && !(ctx.config.answers as { education?: { school?: string } }).education?.school;
    if (!(kind === 'job' ? blocks.length || add : add || blocks.length > 1 || only)) continue;
    // Workday's jobs are done already.
    if (kind === 'job' && !blocks.length && document.querySelector(`[${WORK_BLOCK}]`)) continue;
    for (const b of blocks) claim(b, kind);
    plans.push({ kind, entries });
  }
  return plans;
}

/** After the rest of the page is filled: a page that reads the resume fills these itself, and that comes first. */
export async function fillSections(plans: Plan[], ctx: AnswerContext): Promise<SectionsReport> {
  const report: SectionsReport = { filled: [], forYou: [], notes: [], saves: [] };
  for (const plan of plans) await fillSection(plan, report);
  await fillSkills(ctx.config.master, report);
  // None in the setup: how well someone speaks a language is never guessed.
  const languages = deepAll<HTMLElement>(HEADS).find((h) => shown(h) && /^languages?( spoken)?$/i.test(headSays(h)));
  if (languages && !languagesOf(ctx).length && [...(languages.parentElement?.querySelectorAll<HTMLElement>('button, [role="button"]') ?? [])].some((b) => shown(b) && /^\W*add\b/i.test(saysOf(b)))) report.forYou.push({ label: 'Languages', reason: 'add yours here, or once on your Fill page and Fill adds them next time' });
  return report;
}

/** The "Add" stands under the section's own heading, not another's. */
function headed(kind: Kind, add: HTMLElement, blocks: Block[]): boolean {
  return blocks.length > 0 || HEADING[kind].test(headBefore(add));
}

function certEntries(master: MasterResume): Entry[] {
  return certificationsOf(master).slice(0, MOST).map((name) => ({ label: name, names: [name], now: false, give: (part, f) => (part === 'cert' ? text(f, name) : Promise.resolve(false)) }));
}
/** The person's own links. LinkedIn only when the page has no box of its own for it. */
function siteEntries(ctx: AnswerContext): Entry[] {
  const c = ctx.config.profile.contact;
  const asksLinkedin = scanForm().some((f) => /linkedin/i.test(f.label));
  const urls = [c.portfolio_url, c.github_url, asksLinkedin ? undefined : c.linkedin_url].filter((u): u is string => Boolean(u));
  return [...new Set(urls)].map((url) => ({ label: url, names: [url], now: false, give: (part, f) => (part === 'url' ? text(f, url) : Promise.resolve(false)) }));
}

const languagesOf = (ctx: AnswerContext) => (ctx.config.answers as unknown as { languages?: Array<{ language: string; level?: LanguageLevel }> }).languages ?? [];
/** How forms word the level the person picked. More than one choice that fits, or none: theirs. */
const LEVELS: Record<LanguageLevel, RegExp[]> = {
  basic: [/\b(basic|beginner|elementary)\b/i],
  conversational: [/\b(conversational|intermediate)\b/i],
  fluent: [/\bfluent\b/i],
  native: [/\bnative\b/i, /\bfluent\b/i],
};
function languageEntries(ctx: AnswerContext): Entry[] {
  return languagesOf(ctx).slice(0, MOST).map(({ language, level }) => ({
    label: language,
    names: [language],
    now: level === 'fluent' || level === 'native',
    give: async (part, f) => {
      if (part === 'language') return text(f, language);
      if (part !== 'level' || !level) return false;
      const options = (await withOptions(f)).options ?? [];
      const fits = LEVELS[level].map((re) => options.filter((o) => re.test(o) && !/\b(not?|non)\b/i.test(o))).find((o) => o.length) ?? [];
      if (fits.length !== 1) return false;
      await fill(f, { kind: 'option', value: fits[0]!, key: 'setup' }, {});
      return true;
    },
  }));
}

const SKILLS = /^(type to add )?skills?$/i;
/** Search-and-pick boxes that take many skills, with none picked yet. */
function skillBoxes(): Array<{ f: ScannedField; el: HTMLInputElement }> {
  return scanForm()
    .map((f) => ({ f, el: inputsOf(f)[0] }))
    .filter((x): x is { f: ScannedField; el: HTMLInputElement } => Boolean(x.el?.closest(PROMPT)) && (SKILLS.test(asked(x.f.label)) || SKILLS.test(headBefore(x.el!))))
    .filter(({ el }) => shown(el) && !promptChosen(el).length);
}
const MOST_SKILLS = 20;
/** Each skill the resume names is searched; only one the list has by that very name is picked. */
async function fillSkills(master: MasterResume, report: SectionsReport): Promise<void> {
  const skills = [...new Map(master.skills.filter((c) => !CERT_GROUP.test(c.category.trim())).flatMap((c) => c.items).map((n) => [words(n), n.trim()])).values()].slice(0, MOST_SKILLS);
  if (!skills.length) return;
  for (const { f, el } of skillBoxes()) {
    const picked: string[] = [];
    const until = Date.now() + 25_000;
    for (const skill of skills) {
      if (Date.now() > until || !el.isConnected) break;
      try {
        picked.push(await pickFromPrompt(el, [skill], 8));
      } catch (err) {
        // Not in the list by that name: theirs to add. A wrong one the form keeps is theirs to know about.
        if (/by itself/.test((err as Error).message)) report.forYou.push({ label: 'Skills', reason: (err as Error).message });
      }
    }
    if (picked.length) {
      report.filled.push({ label: 'Skills', value: picked.join(', ') });
      mark({ label: 'Skills', field: f, els: [el] }, 'filled', 'picked from this form’s list, as your resume names them');
    }
    report.notes.push(picked.length ? `Skills: picked ${picked.length} of your resume’s ${skills.length} that this form lists by the same name. Add any others yourself.` : 'Skills: this form’s list has none of your resume’s skills by the same name. Add them yourself.');
  }
}

async function fillSection({ kind, entries }: Plan, report: SectionsReport): Promise<void> {
  const what = WHAT[kind];
  const parts: Part[] = kind === 'job' ? ['title', 'company'] : [ANCHOR[kind]];
  const named = byHeading(kind);
  let blocks = blocksOf(kind);
  const add0 = addButton(kind, blocks);
  const isThere = (e: Entry, b: Block) => {
    const has = said(b, parts);
    return e.names.every((n) => has.some((h) => h !== '' && (h === words(n) || h.includes(words(n)))));
  };
  // Something here is not from the resume: they, or the page from their resume, wrote it. It's theirs.
  if (blocks.some((b) => !empty(b) && !entries.some((e) => isThere(e, b)))) {
    report.notes.push(`${what} has entries already, so ApplyPilot left it as it is.`);
    return;
  }
  // Entries saved earlier show as plain words in the section.
  const section = add0?.parentElement?.closest<HTMLElement>('section, fieldset, [role="group"], div') ?? null;
  // As shown, so the words of two lines are not glued together.
  const saved = (e: Entry) => section !== null && !PERSON.test(section.innerText) && e.names.every((n) => ` ${words(section.innerText)} `.includes(` ${words(n)} `));

  /** Boxes with a Save of their own: pressing it is the person's, and the next entry comes after it. */
  const askSave = (block: Block, entry: Entry): boolean => {
    const save = saveOf(kind, block.box);
    if (!save) return false;
    report.saves.push(save);
    report.notes.push(`${what}: check it, then press “${saysOf(save)}” there.${entry === entries.at(-1) ? '' : ' Fill adds the next one after that.'}`);
    return true;
  };
  for (const entry of entries) {
    blocks = blocksOf(kind);
    const open = blocks.find((b) => isThere(entry, b));
    // Filled on an earlier press, and not saved yet.
    if (open && askSave(open, entry)) break;
    if (open || saved(entry)) continue;
    let block = blocks.find(empty);
    let added = false;
    if (!block) {
      const add = addButton(kind, blocks);
      if (!add) {
        if (blocks.length) report.notes.push(`${what}: the form has room for ${blocks.length}.`);
        break;
      }
      const before = blocks.length;
      add.click();
      for (let i = 0; i < 30 && (blocks = blocksOf(kind)).length <= before; i++) await sleep(100);
      block = blocks.length > before ? blocks.find(empty) : undefined;
      added = true;
      if (!block) {
        report.forYou.push({ label: `${what}: ${entry.label}`, reason: 'the page did not open boxes for it; add it yourself' });
        break;
      }
    }
    const at = report.filled.length;
    await fillBlock(kind, block, entry, report);
    if (named && !blocksOf(kind).some((b) => isThere(entry, b))) {
      // Not put in (a certification the form's list doesn't have by that name): no empty required box is left behind.
      report.filled.splice(at);
      const del = added ? [...block.box.querySelectorAll<HTMLElement>('button, [role="button"]')].find((b) => shown(b) && /^\W*(delete|remove)\b/i.test(saysOf(b) || b.getAttribute('aria-label') || '')) : undefined;
      if (del && !(del instanceof HTMLButtonElement && del.form && del.type === 'submit')) {
        del.click();
        await sleep(200);
      }
      report.forYou.push({ label: `${what}: ${entry.label}`, reason: kind !== 'site' ? 'this form’s list doesn’t have it by that name; add it yourself' : 'couldn’t put it in; add it yourself' });
      continue;
    }
    if (askSave(block, entry)) break;
  }
}

/** What they said about their past jobs and schools on earlier forms. */
export interface PastOnForms {
  schools: SchoolEntry[];
  about: (kind: PastKind, name: string) => (f: ScannedField) => Promise<boolean>;
}
export const pastOnForms = (saved: RememberedAnswers | undefined): PastOnForms => ({
  // A high school they finished: so a list that says "High School Diploma" gets its choice too.
  schools: pastSchools(saved).map((school) => {
    const said = pastAnswers(saved, 'school', school);
    return { school, ...(/^high school/i.test(said.get('degree') ?? '') && !/^no/i.test(said.get('graduated') ?? '') ? { degree: 'High School' } : {}) };
  }),
  about: (kind, name) => {
    const said = pastAnswers(saved, kind, name);
    return (f) => giveEarlier(kind, said, f);
  },
});
/** One detail of them. A state is "OH" on one form and "Ohio" on the next. */
async function giveEarlier(kind: PastKind, said: Map<string, string>, f: ScannedField): Promise<boolean> {
  const detail = said.size ? pastDetail(kind, f.label) : null;
  const value = detail ? said.get(detail) : undefined;
  if (!detail || !value) return false;
  if (detail === 'street' || detail === 'phone') {
    await fill(f, { kind: 'text', value, key: detail === 'street' ? 'address' : 'phone' }, {});
    return true;
  }
  const code = detail === 'state' ? stateCode(value) : '';
  return text(f, value, code ? [code, STATES[code]!] : []);
}

async function fillBlock(kind: Kind, block: Block, entry: Entry, report: SectionsReport): Promise<void> {
  claim(block, kind);
  const label = `${WHAT[kind]}: ${entry.label}`;
  const from = `copied from your ${fromSetup(kind) ? 'setup' : 'resume'}`;
  const missed: string[] = [];
  // "Month" and "Year" alone: the first pair is the start, unless there is only one.
  const pairs = (p: Part) => block.parts.filter((x) => x.part === p);
  const lone = (p: { part: Part | null; field: ScannedField }): 'start' | 'end' => {
    const same = pairs(p.part!);
    return same.length > 1 && same.indexOf(p as (typeof same)[number]) === 0 ? 'start' : 'end';
  };
  // "I work here now" first: it often takes the end date away.
  const order = [...block.parts].sort((a, b) => Number(b.part === 'now') - Number(a.part === 'now'));
  const one = async (p: Block['parts'][number]): Promise<void> => {
    const el = p.els[0]!;
    if (!el.isConnected || !shown(el)) return;
    // Their own words on an earlier form, for this very job or school.
    const told = await entry.earlier?.(p.field).catch(() => false);
    if (told) return mark({ label: `${p.field.label} (${entry.label})`, field: p.field, els: p.els }, 'filled', 'your answer on an earlier form');
    if (!p.part) {
      // The employer's phone or street: not on a resume.
      if (p.field.required && !hasAnswer(p.field, {})) {
        mark({ label: `${p.field.label} (${entry.label})`, field: p.field, els: p.els }, 'you', 'your resume doesn’t say');
        missed.push(p.field.label);
      }
      return;
    }
    let ok = false;
    let why = kind === 'lang' ? 'pick how well you know it' : 'your resume doesn’t say';
    try {
      if (p.part === 'now') {
        if (!entry.now) return;
        if (el.type !== 'checkbox') {
          const yes = p.els.find((e) => /^yes$/i.test(e.labels?.[0]?.textContent?.trim() ?? ''));
          if (!yes) return;
          setChecked(yes, true);
        } else setChecked(el, true);
        await sleep(150);
        ok = true;
      } else if (['start', 'end', 'month', 'year'].includes(p.part)) {
        const which = p.part === 'start' || p.part === 'end' ? p.part : lone(p);
        const only = p.part === 'month' || /\bmonth\b/i.test(p.field.label) ? 'month' : p.part === 'year' || /\byear\b/i.test(p.field.label) ? 'year' : null;
        if (which === 'end' && entry.now) {
          if (block.parts.some((x) => x.part === 'now')) return;
          why = 'you still work here';
        } else {
          ok = await date(p.field, which === 'start' ? entry.start : entry.end, only);
          if (!ok && (which === 'start' ? entry.start : entry.end)) why = 'your resume doesn’t give the exact date';
        }
      } else ok = await entry.give(p.part, p.field);
    } catch (err) {
      why = `couldn’t fill it: ${(err as Error).message}`;
    }
    const mine = { label: `${p.field.label} (${entry.label})`, field: p.field, els: p.els };
    if (ok) mark(mine, 'filled', from);
    else if (p.field.required) {
      mark(mine, 'you', why);
      missed.push(p.field.label);
    }
  };
  for (const p of order) await one(p);
  // An answer can draw one more box ("Degree obtained" once they graduated).
  const seen = new Set(order.map((p) => p.els[0]!));
  for (let look = 0; look < 2; look++) {
    await sleep(150);
    const fresh = blocksOf(kind).find((b) => b.parts.some((p) => seen.has(p.els[0]!)))?.parts.filter((p) => !seen.has(p.els[0]!)) ?? [];
    if (!fresh.length) break;
    for (const p of fresh) {
      seen.add(p.els[0]!);
      await one(p);
    }
  }
  report.filled.push({ label, value: missed.length ? `${from}, but for: ${missed.join(', ')}` : from });
}

const OTHERS = /^\W*((professional|personal|work|character|employment) )?references?\b|^\W*emergency contacts?\b|^\W*(spouse|guardian|referr(er|al))\b/i;
/** A box under "References" or "Emergency contact" asks about someone else: their name is not the person's. */
export function aboutSomeoneElse(el: Element): boolean {
  const HEADS = 'h1, h2, h3, h4, h5, h6, legend, [role="heading"]';
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    const before = [...box.querySelectorAll(HEADS)].filter((h) => h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const head = before.at(-1);
    if (head) return OTHERS.test(saysOf(head));
  }
  return false;
}
