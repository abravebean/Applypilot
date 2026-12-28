import type { SectionKind } from '../config/schema.ts';
import type { ResumeLine } from './parse-resume.ts';
import { findDates, hasRange } from './dates.ts';

/**
 * Which lines of a resume are section headings, and which are subheadings inside a job ("Key Achievements"). The words
 * decide first; how the line looks (font, size, capitals) decides the rest, compared with this resume's own headings.
 */

// Word's "o" and numbered points ("1.", "2)") are bullets too; "o" only before a space, a number only before a word.
/** The marks lists use. The last few are Word's own bullets, which a PDF made by Word gives as private characters. */
export const BULLET = /^(?:[\uF0B7\uF0A7\uF0D8\uF0FC\uF076\uF0A8\uF071\uF06E\uF06C•●▪◦‣∙·*\-–—■□◆◇❖➢➤►▸▹→⁃✓✔★○◉➔»]|o(?= )|\d{1,2}[.)](?= +[A-Za-z]))\s*/;

const HEADINGS: Array<[RegExp, SectionKind]> = [
  [/^(professional |career |executive |personal |profile )?(summary|profile|objective|statement|overview)( of qualifications| statement)?$|^(about( me)?|who i am|introduction|career objective|summary of qualifications|qualifications (summary|profile)|research interests?|professional background summary)$/, 'summary'],
  [/^(technical |core |key |relevant |professional |additional |computer )?(skills?|competenc(y|ies)|technologies|tools|proficiencies|expertise|strengths)( summary)?( (and|&) (tools|technologies|expertise|abilities|certifications|languages|interests|strengths))?$|^(areas of (expertise|strength)|(what i('m| am) )?good at|what i know|skills (and|&) (tools|technologies|expertise|abilities)|technical (skills|proficiency|expertise)|tools (and|&) technologies)$/, 'skills'],
  [/^(work |professional |relevant |related |clinical |industry |research |teaching |employment |career |internship )?experience( (and|&) (projects|training))?$|^((on[- ])?campus (jobs?|employment)|student employment|(part[- ]time|other|previous|past|earlier) (jobs?|employment|work)|work|my work|jobs|employment( history)?|work history|career history|job history|professional background|professional history|positions held|what i('ve| have) done|where i('ve| have) (worked|been)|(academic |professional |teaching |faculty )?appointments|work experience (and|&) projects|professional experience (and|&) projects|internships?|military experience|(early|earlier|previous|prior|other|additional) (career|employment|positions|roles|work|work history))$/, 'experience'],
  [/^(personal |selected |academic |key |relevant |technical |side |research |notable |course |capstone )?projects?( (and|&) (publications|research|portfolio|experience))?$|^(portfolio|open[- ]source( contributions| projects)?|projects? experience|(things|what) i('ve| have) (built|made))$/, 'projects'],
  [/^(certs|(licenses?|licensure|certificates?|certifications?)( (and|&|,) (licenses?|licensure|certificates?|certifications?|training|awards))?|professional (certifications?|development|licenses?)|licen[cs]es? (and|&) certifications?|certifications? (and|&) education|training (and|&) certifications?)$/, 'certifications'],
  [/^((formal |higher |academic |educational )?education(al background)?|where i studied|schooling|academic (background|qualifications|history|credentials)|education(al)? (and|&) (training|academic background|qualifications|credentials|honors|awards|coursework)|(training|studies) (and|&) education|education (and|&) (certifications?|licenses?))$/, 'education'],
  [/^(publications?|presentations?|patents?|awards?( (and|&) (honou?rs|achievements|recognition))?|honou?rs( (and|&) awards)?|achievements|languages?|references?|interests|hobbies( (and|&) interests)?|volunteer(ing)?( (experience|work))?|community( involvement| service)?|activities|leadership( (and|&) activities)?|extracurricular activities|affiliations|memberships?|professional (affiliations|memberships)|grants|fellowships?|conferences|teaching|additional (information|details)|other|highlights( of qualifications)?|(core |key )?qualifications|key achievements|training)$/, 'other'],
  // Clubs, activities and the like: each is a section of its own, never part of the one above it.
  [/^((student |campus |professional )?(clubs?|organizations?|involvement)( (and|&) (organizations|activities|clubs|leadership|involvement|societies))?|extra[- ]?curriculars?( activities)?|(relevant )?coursework|leadership( experience| roles)?( (and|&) (activities|involvement|service|volunteering))?|activities( (and|&) (honou?rs|interests|leadership|clubs|organizations|involvement|awards))?|honou?rs( (and|&) (activities|achievements))?|awards( (and|&) (activities|achievements))?|volunteer (experience (and|&) )?(leadership|activities|service)|(community|military|public) (engagement|outreach|service)|sports|athletics|interests( (and|&) activities)?|continuing education)$/, 'other'],
  // Other words for the same, used more outside the US and on forms.
  [/^((job|employment|professional) objective|(career |professional |job )?(objectives|goals?)|biography|professional snapshot)$/, 'summary'],
  [/^((work(ing)?|professional|job|employment) experiences|experiences|(employment|work|job|career) (record|details|background)|places i('ve| have) worked|(recent|current) employment|professional career|career progression)$/, 'experience'],
  [/^(academics|academic (details|qualification|record)|education(al)? (qualifications?|history|details|record)|schools attended|(school|college) education)$/, 'education'],
  [/^((technical |key |core |it )?skill ?sets?|tech(nology)? stack|skills ?\/ ?abilities|abilities)$/, 'skills'],
  [/^((professional )?trainings|professional training)$/, 'certifications'],
  [/^declaration$/, 'other'],
  // In Spanish.
  [/^(resumen( profesional| laboral)?|perfil( profesional| laboral)?|objetivo( profesional| laboral)?|(sobre|acerca de) m[ií])$/, 'summary'],
  [/^((habilidades|destrezas|aptitudes|competencias|conocimientos)( (y|e) (habilidades|destrezas|aptitudes|competencias|conocimientos))?( t[eé]cnicas| laborales| personales)?)$/, 'skills'],
  [/^(experiencias?( laboral(es)?| profesional(es)?| de trabajo)?|historial (laboral|de (trabajo|empleo))|(empleos|trabajos)( anteriores)?)$/, 'experience'],
  [/^((certificaciones|certificados|licencias)( (y|e) (certificaciones|certificados|licencias))?)$/, 'certifications'],
  [/^(educaci[oó]n( (y|e) (formaci[oó]n|capacitaci[oó]n))?|formaci[oó]n( acad[eé]mica)?|estudios( realizados)?|escolaridad)$/, 'education'],
  [/^(idiomas|referencias|voluntariado|intereses|pasatiempos|premios|cursos)$/, 'other'],
];

// The same headings with other words around them ("Selected Speaking Engagements", "Earlier Work Experience"). Words that
// make it a skill or a team instead ("Customer Experience", "Programming Languages") never count.
const LEAD = "(?:[a-z][a-z'’/-]*,? (?:and |& )?){0,3}";
const TAIL = '(?: (?:and|&) [a-z]+(?: [a-z]+)?| (?:highlights|history|summary))?';
const LOOSE: Array<[RegExp, SectionKind]> = [
  [new RegExp(`^${LEAD}experience${TAIL}$`), 'experience'],
  [new RegExp(`^${LEAD}(?:skills|competencies|proficiencies)${TAIL}$`), 'skills'],
  [new RegExp(`^${LEAD}projects${TAIL}$`), 'projects'],
  [new RegExp(`^${LEAD}(?:certifications|licenses|licensure|credentials)${TAIL}$`), 'certifications'],
  [new RegExp(`^${LEAD}(?:publications|presentations|patents|awards|honou?rs|engagements|rotations|clearances?|grants|funding|fellowships|scholarships|volunteering|memberships|affiliations|activities|interests|hobbies|conferences|coursework|accomplishments|achievements)${TAIL}$`), 'other'],
];
// "Secret clearance" is one the person holds; "Security Clearance" can stand over it.
const NOT_A_SECTION = /\b(?:customer|user|client|guest|patient|programming|coding|digital|employee)\b|\b(?:secret|sci|active|public trust) clearance$/;

/** Kinds whose plain name is always a section, wherever it stands. "Projects", "Tools" and "Achievements" can also sit inside a job. */
const STRONG = /\b(experience|education|summary|objective|profile|skills|employment|work history|certifications?|certificates|licenses?|experiencia|historial|educaci[oó]n|formaci[oó]n|habilidades|certificaciones|licencias|resumen|perfil|objetivo)(?![\p{L}])/u;

/** A heading as the resume words it, without numbering, a trailing colon or "(continued)" ("2. Work Experience:" → "Work Experience"). */
export function headingText(text: string): string {
  return text
    .replace(/^[\s\d.)#*•\-–—_=]+(?=[A-Za-z])/, '')
    .replace(/\s*[([]?\s*(?:continued|cont['’]?d?\.?)\s*[)\]]?\s*$/i, '')
    .replace(/[\s:.\-–—_=*]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}
export const isContinued = (text: string) => /\b(?:continued|cont['’]?d)\b/i.test(text);

/** Case, trailing colons, numbering ("1."), surrounding punctuation and "&" vs "and" never decide whether a line is a heading. */
function wordsOf(text: string): string {
  return headingText(text)
    .replace(/’/g, "'")
    .replace(/\s*\(\d+\+? years?\)$/i, '') // "Professional Experience (8 years)"
    // Letters spread out by spaces ("E X P E R I E N C E") are one word.
    .replace(/^(?:[A-Za-z] )+[A-Za-z]$/, (w) => w.replace(/ /g, ''))
    .toLowerCase();
}

/** The section a line's words name, or null. */
export function headingOf(line: Pick<ResumeLine, 'text'>): SectionKind | null {
  const t = wordsOf(line.text);
  if (t.length > 48 || t.length < 4) return null;
  for (const [re, section] of HEADINGS) {
    // "Languages:" on its own line is usually a skills category, not a new section.
    if (re.test(t)) return section === 'other' && /:\s*$/.test(line.text) ? null : section;
  }
  if (NOT_A_SECTION.test(t) || /:\s*$/.test(line.text)) return null;
  // "knife skills" in a list is one of the skills, not a section.
  if (/^[a-z]/.test(line.text)) return null;
  return LOOSE.find(([re]) => re.test(t))?.[1] ?? null;
}

const MARKS_BEFORE = /^[^\p{L}\p{N}\s]+\s*(?=\p{L})/u;
const MARKS_AFTER = /(?<=[\p{L})])\s*[^\p{L}\p{N}\s).:]+$/u;
/**
 * "~ Experience ~", "[ Skills ]", "❖ Education": the words alone, so they start a section. With a mark on one side only,
 * it could be a point of a list ("• Education"), so the resume must mark at least two of its headings that way, its work or
 * school among them, and have no plain heading for its jobs.
 */
export function withoutMarks(lines: ResumeLine[]): ResumeLine[] {
  const read = lines.map((l) => {
    const before = l.text.match(MARKS_BEFORE)?.[0].trim();
    if (!before || l.text.length > 60) return null;
    const words = l.text.replace(MARKS_BEFORE, '').replace(MARKS_AFTER, '').trim();
    const kind = headingOf({ text: words });
    return kind && { words, kind, before, both: MARKS_AFTER.test(l.text) };
  });
  if (!read.some(Boolean)) return lines;
  const named = lines.some((l, i) => !read[i] && headingOf(l) === 'experience' && !/^\p{Ll}/u.test(l.text));
  const marked = (before: string) => {
    const kinds = new Set(read.flatMap((r) => (r && !r.both && r.before === before ? [r.kind] : [])));
    return !named && kinds.size > 1 && (kinds.has('experience') || kinds.has('education'));
  };
  return lines.map((l, i) => {
    const r = read[i];
    if (!r || !(r.both || marked(r.before))) return l;
    const { cells: _, ...rest } = l;
    return { ...rest, text: r.words };
  });
}

export const isContactHeading = (text: string) => /^(?:contact(?: (?:me|info|information|details))?|personal (?:info|information|details)|get in touch)$/.test(wordsOf(text));

const SUB_WORDS =
  /^(?:(?:key|major|selected|notable|primary|main|core|additional|significant|career|job|daily|some) )*(?:responsibilit(?:y|ies)|duties|achievements?|accomplishments?|contributions?|highlights?|results|impact|wins|initiatives|tasks|deliverables)(?: (?:and|&) (?:[a-z]+ )?[a-z]+)?(?: include[sd]?)?$/;
/** Names of whole sections that some resumes also use inside a job, straight over its points. */
const NESTED = /^(?:leadership|training|teaching|awards|honou?rs|recognition|projects)$/;
/** Groups inside a skills section, each over its own list. */
export const SKILL_GROUP = /^(?:(?:programming |foreign |spoken )?languages?|(?:software |other )?tools|software|technologies|frameworks|databases|platforms|(?:hard|soft|technical|computer|other) skills)$/i;
const SUB_LABEL = /^(?:client|customer|project|product|program|team|engagement|account|assignment|rotation|unit|department|division)s?(?: name)?\s*(?::|–|—|\s-\s)\s*\S/i;

/** A subheading inside a job or project: "Key Achievements:", "Client: Northwind Bank". */
export const isSubheading = (text: string) => text.length <= 80 && !BULLET.test(text) && (SUB_WORDS.test(wordsOf(text)) || /^(?:leadership|training|teaching|recognition)$/.test(wordsOf(text)) || SUB_LABEL.test(text) || (/^[A-Z][^.:]{2,58}:$/.test(text) && text.split(' ').length <= 7));

/** "Summary: Tester who ...", "Skills: SQL, Excel": a section whose heading and text share one line. */
export function inlineHeading(text: string): { heading: string; kind: SectionKind; rest: string } | null {
  const m = text.match(/^([A-Za-z][A-Za-zóé &]{3,30}):\s+(\S.*)$/);
  if (!m) return null;
  const t = m[1]!.toLowerCase();
  const kind = /^((professional |career )?(summary|profile|objective)|about me|resumen|perfil|objetivo)$/.test(t) ? 'summary' : /^((technical |key |core |computer )?skills( (and|&) (tools|software|technologies|abilities))?|core competencies|habilidades|destrezas|aptitudes)$/.test(t) ? 'skills' : /^(?:education|educaci[oó]n)$/.test(t) ? 'education' : /^(certifications?|licenses?( (and|&) certifications?)?|certificaciones|licencias)$/.test(t) ? 'certifications' : null;
  return kind && { heading: m[1]!.trim(), kind, rest: m[2]! };
}

const isCaps = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase();
/** How a line looks: its font, size and capitals. Null for pasted text, which has no looks. */
const lookOf = (l: ResumeLine) => (l.size || l.style ? `${l.size}|${l.style ?? ''}|${isCaps(headingText(l.text)) ? 'caps' : ''}` : null);

export interface HeadingRules {
  /** The kind of section this line starts, or null. `job` = the section it stands in lists jobs or projects. */
  kindAt(i: number, current: SectionKind | null): SectionKind | null;
  /** Another dated job comes before the next heading. */
  jobBelow(i: number): boolean;
}

/** Reads how this resume writes its headings, then answers for each line. */
export function headingRules(lines: ResumeLine[], opts: { namesJobOrEmployer: (s: string) => boolean }): HeadingRules {
  const kinds = lines.map((l) => (l.continues || (BULLET.test(l.text) && !/^\d/.test(l.text)) || l.cells ? null : headingOf(l)));
  const known = lines.filter((_, i) => kinds[i]);
  const strong = lines.filter((l, i) => kinds[i] && STRONG.test(wordsOf(l.text)));
  const looks = new Set((strong.length ? strong : known).map(lookOf).filter((x): x is string => x !== null));
  const caps = strong.length >= 2 && strong.every((l) => isCaps(headingText(l.text)));
  const times = new Map<string, number>();
  for (const l of lines) times.set(wordsOf(l.text), (times.get(wordsOf(l.text)) ?? 0) + 1);

  // The look most known headings share. A line nobody listed is a heading when it has that look, provided nothing that is
  // plainly not a heading (a dated line, a bullet, a job, a long line) has it too.
  const votes = new Map<string, number>();
  for (const l of known) if (lookOf(l)) votes.set(lookOf(l)!, (votes.get(lookOf(l)!) ?? 0) + 1);
  const [look, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  const plain = (l: ResumeLine) => !BULLET.test(l.text) && !l.cells && !l.continues && !hasRange(l.text) && !/[@|]|\d{4}/.test(l.text) && headingText(l.text).length >= 4 && headingText(l.text).length <= 48;
  // Section names all start at one place: a line in their type that stands further in is a group under one ("Tools", its list below).
  const starts = known.filter((l) => l.x && lookOf(l) === look).map((l) => l.x);
  const edge = [...starts].sort((a, b) => starts.filter((x) => x === b).length - starts.filter((x) => x === a).length)[0] ?? 0;
  const together = starts.filter((x) => Math.abs(x - edge) <= 3).length;
  const inside = (l: ResumeLine) => together > 1 && together >= starts.length / 2 && l.x > edge + 15 && l.x < edge + 100;
  const strangers = lines.filter((l, i) => !kinds[i] && look !== null && lookOf(l) === look && !inside(l));
  const looksDecide = count >= 2 && strangers.every((l) => plain(l) && !opts.namesJobOrEmployer(l.text));

  return {
    jobBelow,
    kindAt(i, current) {
      const line = lines[i]!;
      const kind = kinds[i];
      const inEntries = current === 'experience' || current === 'projects';
      if (kind) {
        const isStrong = STRONG.test(wordsOf(line.text));
        const lk = lookOf(line);
        // "Languages" set further in, under "Skills": a group of them.
        if (lk && current === 'skills' && SKILL_GROUP.test(wordsOf(line.text)) && inside(line)) return null;
        // "Highlights" more than once: over the points of each job.
        if (inEntries && SUB_WORDS.test(wordsOf(line.text)) && (times.get(wordsOf(line.text)) ?? 0) > 1) return null;
        if (!lk && inEntries && NESTED.test(wordsOf(line.text)) && BULLET.test(lines[i + 1]?.text ?? '') && jobBelow(i)) return null;
        // "Skills", then "Languages" and "Tools", each over a list: groups of the one section.
        if (!lk && current === 'skills' && SKILL_GROUP.test(wordsOf(line.text))) {
          let top = i - 1;
          while (top >= 0 && !(kinds[top] === 'skills' && !SKILL_GROUP.test(wordsOf(lines[top]!.text)))) top--;
          if (top >= 0 && SKILL_GROUP.test(wordsOf(lines[top + 1]!.text))) return null;
        }
        // "Knife skills", "Leadership" in a list with one skill on each line.
        if (current === 'skills' && (NESTED.test(wordsOf(line.text)) || (kind === 'skills' && !SKILL_GROUP.test(wordsOf(line.text)))) && !(lk && lk === look) && oneOfList(i)) return null;
        if (isStrong && !(lk && looks.size && !looks.has(lk) && current === kind)) return kind;
        const nested = inEntries || current === 'skills' || current === 'education';
        if (lk && looks.size && (looksDecide || !SUB_WORDS.test(wordsOf(line.text)))) return looks.has(lk) || !nested ? kind : null;
        if (caps && nested && !isCaps(headingText(line.text))) return null;
        if (inEntries && SUB_WORDS.test(wordsOf(line.text)) && ((times.get(wordsOf(line.text)) ?? 0) > 1 || (!caps && insideJob(i)))) return null;
        return kind;
      }
      if (line.heading === 1 && plain(line) && current !== null && !opts.namesJobOrEmployer(line.text)) return 'other';
      // Pasted text whose headings are all in capitals: another short line in capitals is one too. Inside jobs only when no
      // dates follow it, so an employer in capitals ("NASA", then its title and dates) keeps its job.
      const t = headingText(line.text);
      // One word in capitals under Certifications or Skills is an entry ("LMSW", "CISSP", "SHRM-CP", "JIRA").
      const entry = (current === 'certifications' || current === 'skills') && /^[A-Z]{2,6}(?:-[A-Z]{1,6})*$/.test(t);
      if (!entry && looksDecide && lookOf(line) === look && !inside(line) && plain(line)) return 'other';
      const shouted = caps && !entry && !lookOf(line) && !(inEntries && lines.slice(i + 1, i + 4).some((l) => findDates(l.cells?.join(' | ') ?? l.text))) && current !== null && !/:\s*$/.test(line.text) && /^[A-Z][A-Z &/'-]{3,32}$/.test(t) && t.split(/\s+/).length <= 4;
      return shouted && plain(line) && !opts.namesJobOrEmployer(t) ? 'other' : null;
    },
  };

  /** Between short lines with no marks or commas, in the same letters, or with nothing under it. */
  function oneOfList(i: number): boolean {
    const [before, line, next] = [lines[i - 1], lines[i]!, lines[i + 1]];
    if (!before || kinds[i - 1] || /:\s*$/.test(line.text) || (isCaps(headingText(line.text)) && !isCaps(before.text))) return false;
    if (!next || (kinds[i + 1] && STRONG.test(wordsOf(next.text)))) return true;
    const entry = (l: ResumeLine) => !l.cells && !BULLET.test(l.text) && !/[,;:|]|\d{4}/.test(l.text) && l.text.split(' ').length <= 4;
    return entry(before) && entry(next) && !kinds[i + 1];
  }

  /** "Achievements" right under a job's header or after its "Responsibilities", or with another job still to come below it. */
  function insideJob(i: number): boolean {
    for (let j = i - 1; j >= 0 && !(kinds[j] && STRONG.test(wordsOf(lines[j]!.text))); j--) {
      if (SUB_WORDS.test(wordsOf(lines[j]!.text))) return true;
      if (hasRange(lines[j]!.text)) {
        if (lines.slice(j + 1, i).every((l) => !BULLET.test(l.text))) return true;
        break;
      }
    }
    return jobBelow(i);
  }

  /** Another dated job comes before the next heading. */
  function jobBelow(i: number): boolean {
    for (let j = i + 1; j < lines.length && (!kinds[j] || NESTED.test(wordsOf(lines[j]!.text))); j++) if (hasRange(lines[j]!.text) && opts.namesJobOrEmployer([j - 2 > i ? lines[j - 2]!.text : '', lines[j - 1]!.text, lines[j]!.text].join(' '))) return true;
    return false;
  }
}

/** "Page 2 of 3", "Sam Lee - Page 2", "2 / 3": printed at the edge of a page, never part of the resume. */
export const isPageMark = (text: string, name: string) =>
  /^(?:page\s+)?\d{1,2}\s*(?:of|\/)\s*\d{1,2}$/i.test(text) || /^(?:.{0,60}[\s|•·–—-]\s*)?page\s+\d{1,2}(?:\s*(?:of|\/)\s*\d{1,2})?$/i.test(text) || (name.length > 3 && text.toLowerCase() === `${name.toLowerCase()} resume`);
