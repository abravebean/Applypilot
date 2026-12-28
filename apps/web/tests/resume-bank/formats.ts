import { docx } from '../make-docx.ts';
import type { Job, Person } from './people.ts';

/**
 * Writes a person's facts out the way real resumes do: as a web page to print to PDF, as a Word file, or as pasted text.
 * A `Format` picks one way for each part, so a new one is a line in `FORMATS` (`bank.ts`).
 */
export interface Format {
  as: 'pdf' | 'word' | 'text';
  /** Where the page puts skills and contact details. */
  page?: 'one' | 'left' | 'right' | 'labels';
  contact?: '|' | '•' | '·' | ',' | 'lines' | 'labels' | 'apart';
  entry: keyof typeof ENTRY;
  dates?: keyof typeof DATES;
  heads?: keyof typeof HEADS;
  bullet?: string;
  skills?: keyof typeof SKILLS;
  school?: keyof typeof SCHOOL;
  schoolFirst?: boolean;
  /** Between columns in pasted text. */
  gap?: string;
  font?: string;
  size?: number;
  /** Headings are centered. */
  centered?: boolean;
}

/** `cells` stand apart on one line. "**x**" is bold, "__x__" italic. */
interface Line { is: 'name' | 'head' | 'line' | 'point'; cells: string[] }
const line = (...cells: string[]): Line => ({ is: 'line', cells });

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const parts = (d: string): [year: string, month: number] => [d.slice(0, 4), Number(d.slice(5))];
const range = (one: (d: string) => string, dash: string, now: string) => (j: Job) => `${one(j.start)}${dash}${j.end === 'present' ? now : one(j.end)}`;
const short = (d: string) => `${MONTHS[parts(d)[1] - 1]!.slice(0, 3)} ${parts(d)[0]}`;
export const DATES = {
  short: range(short, ' – ', 'Present'),
  long: range((d) => `${MONTHS[parts(d)[1] - 1]} ${parts(d)[0]}`, ' – ', 'Present'),
  hyphen: range(short, '-', 'Present'),
  numbers: range((d) => `${d.slice(5)}/${d.slice(0, 4)}`, ' - ', 'Present'),
  to: range((d) => `${MONTHS[parts(d)[1] - 1]} ${parts(d)[0]}`, ' to ', 'Current'),
  dots: range((d) => short(d).replace(/^(?!May)(\w+)/, '$1.').replace('Sep.', 'Sept.'), ' — ', 'Now'),
  caps: range((d) => short(d).toUpperCase(), ' – ', 'PRESENT'),
  iso: range((d) => d, ' – ', 'present'),
  shortYear: range((d) => `${short(d).slice(0, 3)} ’${d.slice(2, 4)}`, ' – ', 'Present'),
};

export const ENTRY = {
  titleThenEmployer: (j: Job, d: string) => [line(`**${j.title}**`, d), line(`__${j.company}__ | ${j.place}`)],
  titleThenEmployerDash: (j: Job, d: string) => [line(`**${j.title}**`), line(`__${j.company} – ${j.place}__`, d)],
  employerThenTitle: (j: Job, d: string) => [line(`**${j.company}**`, j.place), line(`__${j.title}__`, d)],
  employerDates: (j: Job, d: string) => [line(`**${j.company}**, ${j.place}`, d), line(`__${j.title}__`)],
  oneLine: (j: Job, d: string) => [line(`**${j.title}** | ${j.company} | ${j.place} | ${d}`)],
  oneLineRight: (j: Job, d: string) => [line(`**${j.title}** | __${j.company}__`, d), line(j.place)],
  dashed: (j: Job, d: string) => [line(`**${j.title}** — ${j.company}`, d), line(`__${j.place}__`)],
  stacked: (j: Job, d: string) => [line(`**${j.title}**`), line(`${j.company}, ${j.place}`), line(d)],
  stackedEmployer: (j: Job, d: string) => [line(`**${j.company}**`), line(j.title), line(`${j.place} | ${d}`)],
  datesFirst: (j: Job, d: string) => [line(d), line(`**${j.title}**`), line(`${j.company}, ${j.place}`)],
  datesLeft: (j: Job, d: string) => [line(d, `**${j.title}**, ${j.company}, ${j.place}`)],
  at: (j: Job, d: string) => [line(`**${j.title}** at ${j.company} (${d})`), line(j.place)],
  dot: (j: Job, d: string) => [line(`**${j.title}** · ${j.company} · ${j.place}`), line(d)],
  datesUnderTitle: (j: Job, d: string) => [line(`**${j.title}**`), line(d), line(`${j.company} • ${j.place}`)],
};

type Head = 'summary' | 'jobs' | 'skills' | 'school' | 'certs' | 'projects';
const heads = (summary: string, jobs: string, skills: string, school: string, certs: string, projects: string): Record<Head, string> => ({ summary, jobs, skills, school, certs, projects });
export const HEADS = {
  plain: heads('Summary', 'Experience', 'Skills', 'Education', 'Certifications', 'Projects'),
  caps: heads('PROFESSIONAL SUMMARY', 'PROFESSIONAL EXPERIENCE', 'TECHNICAL SKILLS', 'EDUCATION', 'CERTIFICATIONS', 'PERSONAL PROJECTS'),
  work: heads('Profile', 'Work History', 'Core Competencies', 'Education', 'Licenses & Certifications', 'Projects'),
  colon: heads('Objective:', 'Work Experience:', 'Skills:', 'Education:', 'Certifications:', 'Projects:'),
  about: heads('About Me', 'Employment History', 'Key Skills', 'Academic Background', 'Certificates', 'Selected Projects'),
  capsWork: heads('CAREER SUMMARY', 'EMPLOYMENT', 'AREAS OF EXPERTISE', 'EDUCATION', 'LICENSES', 'PROJECTS'),
};

const all = (p: Person) => Object.values(p.skills).flat();
const chunk = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
export const SKILLS = {
  commas: (p: Person) => [line(all(p).join(', '))],
  pipes: (p: Person) => [line(all(p).join(' | '))],
  dots: (p: Person) => [line(all(p).join(' • '))],
  groups: (p: Person) => Object.entries(p.skills).map(([g, s]) => line(`**${g}:** ${s.join(', ')}`)),
  /** Two groups on one line. */
  pairs: (p: Person) => chunk(Object.entries(p.skills), 2).map((two) => line(...two.map(([g, s]) => `**${g}:** ${s.join(', ')}`))),
  groupPoints: (p: Person) => Object.entries(p.skills).map(([g, s]): Line => ({ is: 'point', cells: [`**${g}:** ${s.join(', ')}`] })),
  points: (p: Person) => all(p).map((s): Line => ({ is: 'point', cells: [s] })),
  lines: (p: Person) => all(p).map((s) => line(s)),
  grid: (p: Person) => chunk(all(p), 3).map((r) => line(...r)),
};

export const SCHOOL = {
  degreeFirst: (p: Person) => p.school.flatMap((s) => [line(`**${s.degree}**`, s.year), line(s.school)]),
  schoolFirst: (p: Person) => p.school.flatMap((s) => [line(`**${s.school}**`, s.year), line(s.degree)]),
  oneLine: (p: Person) => p.school.map((s) => line(`${s.degree}, ${s.school}, ${s.year}`)),
  pipes: (p: Person) => p.school.map((s) => line(`**${s.degree}** | ${s.school} | ${s.year}`)),
  stacked: (p: Person) => p.school.flatMap((s) => [line(`**${s.school}**`), line(s.degree), line(s.year)]),
};

function contactOf(p: Person, how: Format['contact'] = '|'): Line[] {
  const c = [p.city, p.phone, p.email];
  if (how === 'lines') return c.map((x) => line(x));
  if (how === 'labels') return [line(`Address: ${p.city}`), line(`Phone: ${p.phone}`), line(`Email: ${p.email}`)];
  if (how === 'apart') return [line(...c)];
  return [line([p.phone, p.email, p.city].join(how === ',' ? ', ' : ` ${how} `))];
}

interface Written { top: Line[]; main: Line[][]; side: Line[][] }
function write(p: Person, f: Format): Written {
  const names = HEADS[f.heads ?? 'plain'];
  const caps = names.jobs === names.jobs.toUpperCase();
  const head = (text: string): Line => ({ is: 'head', cells: [caps ? text.toUpperCase() : text] });
  const points = (ps: string[]) => ps.map((x): Line => ({ is: 'point', cells: [x] }));
  const date = DATES[f.dates ?? 'short'];
  const summary = p.summary ? [[head(names.summary), line(p.summary)]] : [];
  const jobs = [head(names.jobs), ...p.jobs.flatMap((j) => [...ENTRY[f.entry](j, date(j)), ...points(j.points)])];
  // A sidebar has no room for skills side by side.
  const narrow = f.page === 'left' || f.page === 'right';
  const inSidebar = { grid: 'lines', pairs: 'groups' } as const;
  const how = f.skills ?? 'commas';
  const skills = [head(names.skills), ...SKILLS[narrow && (how === 'grid' || how === 'pairs') ? inSidebar[how] : how](p)];
  const school = [head(names.school), ...SCHOOL[f.school ?? 'degreeFirst'](p)];
  const certs = p.certs ? [[head(names.certs), ...p.certs.map((c) => line(c))]] : [];
  const projects = p.projects ? [[head(names.projects), ...p.projects.flatMap((x) => [line(`**${x.name}** | ${x.tools}`), ...points(x.points)])]] : [];
  const more = p.more ? [[head(p.more.heading), ...points(p.more.points)]] : [];
  const contact = contactOf(p, f.contact);
  const name: Line = { is: 'name', cells: [p.name] };
  if (narrow) return { top: [name], main: [...summary, jobs, ...projects, ...more], side: [[head('Contact'), ...contactOf(p, 'lines')], skills, school, ...certs] };
  return { top: [name, ...contact], main: [...summary, ...(f.schoolFirst ? [school] : []), jobs, ...projects, ...(f.schoolFirst ? [] : [school]), skills, ...certs, ...more], side: [] };
}

const bare = (s: string) => s.replace(/\*\*|__/g, '');

/** As someone copies it out of a document. */
export function asText(p: Person, f: Format): string {
  const w = write(p, f);
  const say = (l: Line) => (l.is === 'point' ? `${f.bullet ?? '•'} ` : '') + l.cells.map(bare).join(f.gap ?? '     ');
  return [w.top, ...w.side, ...w.main].map((s) => s.map(say).join('\n')).join('\n\n');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function asHtml(p: Person, f: Format): string {
  const w = write(p, f);
  const rich = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<i>$1</i>');
  const say = (l: Line) => (l.is === 'name' ? `<h1>${rich(l.cells[0]!)}</h1>` : l.is === 'head' ? `<h2>${rich(l.cells[0]!)}</h2>` : l.is === 'point' ? `<div class="p"><span>${f.bullet ?? '•'}</span>${rich(l.cells[0]!)}</div>` : `<div class="${l.cells.length > 2 ? 'g' : l.cells.length > 1 ? (/^[\w.’]+ .{0,3}\d{2,4}.*(?:\d{4}|[Pp]resent|PRESENT|Now|Current)$|^\d/.test(l.cells[0]!) ? 'd' : 'f') : ''}">${l.cells.map((c) => `<div>${rich(c)}</div>`).join('')}</div>`);
  const block = (s: Line[]) => (f.page === 'labels' ? `<section class="l">${say(s[0]!)}<div>${s.slice(1).map(say).join('')}</div></section>` : `<section>${s.map(say).join('')}</section>`);
  const side = w.side.length ? `<aside>${w.side.map(block).join('')}</aside>` : '';
  const main = `<main>${w.main.map(block).join('')}</main>`;
  return `<!doctype html><meta charset="utf-8"><style>
@page{size:Letter;margin:14mm} *{box-sizing:border-box} body{margin:0;font:${f.size ?? 10.5}pt/1.35 ${f.font ?? 'Arial, "Liberation Sans", sans-serif'}}
h1{font-size:20pt;margin:0 0 3pt${f.centered ? ';text-align:center' : ''}} h2{font-size:12pt;margin:10pt 0 4pt;border-bottom:1px solid #555${f.centered ? ';text-align:center' : ''}}
header>div{${f.centered ? 'text-align:center' : ''}} .f{display:flex;justify-content:space-between;gap:20px} .g{display:grid;grid-template-columns:1fr 1fr 1fr} .d{display:grid;grid-template-columns:38mm 1fr}
.p{position:relative;padding-left:26px} .p span{position:absolute;left:10px} .l{display:grid;grid-template-columns:36mm 1fr;gap:6mm;margin-top:8pt} .l h2{margin:0;border:0;font-size:11pt}
.two{display:grid;grid-template-columns:${f.page === 'left' ? '58mm 1fr' : '1fr 58mm'};gap:9mm}</style><header>${w.top.map(say).join('')}</header>${side ? `<div class="two">${f.page === 'left' ? side + main : main + side}</div>` : main}`;
}

/** Word's own list points and heading styles when no mark is given; typed marks and bold capitals otherwise. */
export function asWord(p: Person, f: Format): Uint8Array {
  const w = write(p, f);
  const runs = (s: string, size: number, bold = false) =>
    s.split(/(\*\*.+?\*\*|__.+?__)/).filter(Boolean).map((r) => `<w:r><w:rPr>${bold || r.startsWith('**') ? '<w:b/>' : ''}${r.startsWith('__') ? '<w:i/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${esc(bare(r))}</w:t></w:r>`).join('');
  const say = (l: Line) => {
    const list = l.is === 'point' && !f.bullet;
    const props = l.is === 'head' && !f.bullet ? '<w:pStyle w:val="Heading1"/>' : list ? '<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '';
    const size = l.is === 'name' ? 40 : l.is === 'head' ? 26 : 21;
    return `<w:p><w:pPr>${props}</w:pPr>${l.is === 'point' && f.bullet ? runs(`${f.bullet} `, size) : ''}${l.cells.map((c) => runs(c, size, l.is !== 'line' && l.is !== 'point')).join('<w:r><w:tab/></w:r>')}</w:p>`;
  };
  const cell = (s: Line[]) => `<w:tc><w:tcPr/>${s.map(say).join('')}</w:tc>`;
  const table = (rows: string[]) => `<w:tbl><w:tblPr/>${rows.map((r) => `<w:tr>${r}</w:tr>`).join('')}</w:tbl>`;
  const [main, side] = [w.main.flat(), w.side.flat()];
  const body = f.page === 'labels' ? table(w.main.map((s) => cell(s.slice(0, 1)) + cell(s.slice(1)))) : side.length ? table([f.page === 'left' ? cell(side) + cell(main) : cell(main) + cell(side)]) : main.map(say).join('');
  const styles = '<w:styles><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/></w:style></w:styles>';
  return docx(`<?xml version="1.0" encoding="UTF-8"?><w:document><w:body>${w.top.map(say).join('')}${body}</w:body></w:document>`, { 'word/styles.xml': styles });
}
