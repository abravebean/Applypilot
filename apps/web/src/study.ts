/**
 * What a student or new graduate studies, as the fields of work it leads to. A barista finishing an economics degree
 * wants to see analyst internships too, not only cafes. Works on the resume's own education lines, in the browser.
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import type { Field } from '@applypilot/crawler/src/types.ts';

const SUBJECTS: Array<[RegExp, Field[]]> = [
  [/\b(computer (science|engineering|programming)|software|web development|informatics)\b/i, ['software', 'data', 'it']],
  [/\b(information (systems|technology)|networking)\b/i, ['it', 'software', 'data']],
  [/\bcyber ?security\b/i, ['security', 'it']],
  [/\b(data (science|analytics)|statistics|mathematics|math|business analytics)\b/i, ['data']],
  [/\b(economics|finance|accounting|accountancy)\b/i, ['finance', 'data']],
  [/\b(business (administration|management)|management|entrepreneurship)\b/i, ['operations', 'sales', 'finance']],
  [/\bsupply chain\b/i, ['operations']],
  [/\b(marketing|advertising|public relations|communications?|journalism)\b/i, ['marketing']],
  [/\b(human resources?|organizational psychology)\b/i, ['people']],
  [/\b(nursing|public health|health (sciences?|administration)|kinesiology|pharmacy|physical therapy|social work|medical assisting|dental hygiene)\b/i, ['healthcare']],
  [/\b(biology|biochemistry|chemistry|physics|neuroscience|microbiology|biotechnology|environmental science|geology)\b/i, ['science']],
  [/\b(mechanical|electrical|civil|chemical|industrial|aerospace|biomedical|environmental|structural|materials) engineering\b/i, ['engineering']],
  [/\b((graphic|interaction|industrial|product|fashion|interior|ux) design|animation|fine arts?)\b/i, ['design']],
  [/\b((elementary|early childhood|secondary|special|middle grades) education|teaching)\b/i, ['education']],
  [/\b(political science|pre-?law|law|legal studies|paralegal studies)\b/i, ['legal']],
  [/\b(culinary arts?|hospitality)\b/i, ['hospitality']],
  [/\b(hvac|welding|automotive technology|electrical technology|construction management)\b/i, ['trades']],
];
/** A degree or program is named, so "Marketing Club" or "Law Street High School" is not a subject. */
const DEGREE = /\b(bachelor|master|associate|doctor|ph\.?d|mba|degree|diploma|certificate|major|minor|[BMA]\.?\s?(S|A|Sc|Eng|A\.?S|B\.?A|F\.?A|S\.?N)\b\.?)/i;
const SCHOOL = /\b(?:[A-Z][\w.'’&-]+\s+)*(?:High School|School|College|University|Institute|Academy)(?:\s+of\s+(?:[A-Z][\w-]+)(?:\s+(?:and|&)\s+[A-Z][\w-]+)*)?/g;
const ONGOING = /\b(expected|anticipated|pursuing|in progress|candidate|current(ly)?|present)\b/i;

/** Fields the person is studying for, or finished studying for within the last two years. Empty when the resume gives no such date. */
export function studyFields(education: MasterResume['education'], now = new Date()): Field[] {
  const out = new Set<Field>();
  // A school on one line and its degree on the next: the lines are read together.
  const text = education.map((e) => [e.line, e.detail ?? ''].join(' | '));
  const recent = (s: string) => ONGOING.test(s) || Math.max(0, ...[...s.matchAll(/\b((?:19|20)\d{2})\b/g)].map((m) => Number(m[1]))) >= now.getFullYear() - 2;
  const dated = (s: string) => ONGOING.test(s) || /\b(19|20)\d{2}\b/.test(s);
  text.forEach((line, i) => {
    if (!DEGREE.test(line)) return;
    const near = dated(line) ? line : [text[i - 1], text[i + 1]].find((l) => l && dated(l) && !DEGREE.test(l)) ?? '';
    if (!recent(near)) return;
    const words = line.replace(SCHOOL, ' ');
    // The major comes first: "Economics, minor in Biology".
    for (const [re, fields] of SUBJECTS) if (re.test(words.replace(/\bminor\b.*$/i, ''))) for (const f of fields) out.add(f);
  });
  return [...out];
}
