import { DATES, ENTRY, HEADS, SCHOOL, SKILLS, type Format } from './formats.ts';
import { PEOPLE, type Person } from './people.ts';

/**
 * The 60 resumes the Playwright tests put into the site: each made-up person as a PDF, as a Word file and as pasted text, and
 * no two laid out alike. A new one is a line here. `sweep.ts` tries 840 more at a time.
 */
const FORMATS: Array<[name: string, format: Format]> = [
  ['Hannah Birchwood', { as: 'pdf', entry: 'titleThenEmployerDash', page: 'left', contact: '|', dates: 'shortYear', heads: 'plain', bullet: 'o', skills: 'grid', school: 'schoolFirst', schoolFirst: false, gap: '  ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 11 }],
  ['Marcus Delgado', { as: 'pdf', entry: 'dashed', page: 'labels', contact: 'lines', dates: 'dots', heads: 'capsWork', bullet: '▪', skills: 'commas', school: 'schoolFirst', schoolFirst: true, gap: ' | ', centered: false, size: 10 }],
  ['Denise Okoro-Hall', { as: 'pdf', entry: 'datesUnderTitle', page: 'right', contact: 'apart', dates: 'iso', heads: 'about', bullet: '•', skills: 'points', school: 'pipes', schoolFirst: true, gap: '\t', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10 }],
  ['Tom Becker', { as: 'pdf', entry: 'employerThenTitle', page: 'labels', contact: '|', dates: 'dots', heads: 'work', bullet: '*', skills: 'groupPoints', school: 'stacked', schoolFirst: true, gap: '     ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10 }],
  ['Aaliyah Brooks', { as: 'pdf', entry: 'at', page: 'one', contact: '•', dates: 'hyphen', heads: 'plain', bullet: '–', skills: 'lines', school: 'pipes', schoolFirst: false, gap: '  ', centered: true, size: 11 }],
  ['José Ramírez Jr.', { as: 'pdf', entry: 'datesLeft', page: 'one', contact: '·', dates: 'to', heads: 'caps', bullet: '-', skills: 'dots', school: 'oneLine', schoolFirst: true, gap: ' | ', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10 }],
  ['Priya Raman', { as: 'pdf', entry: 'dashed', page: 'labels', contact: 'labels', dates: 'to', heads: 'colon', bullet: '◦', skills: 'pairs', school: 'stacked', schoolFirst: false, gap: '  ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10.5 }],
  ['Walter Nguyen', { as: 'pdf', entry: 'dot', page: 'left', contact: '•', dates: 'shortYear', heads: 'work', bullet: '*', skills: 'groups', school: 'degreeFirst', schoolFirst: true, gap: '     ', centered: false, size: 10 }],
  ['Grace O’Malley', { as: 'pdf', entry: 'oneLineRight', page: 'left', contact: 'apart', dates: 'caps', heads: 'capsWork', bullet: 'o', skills: 'groups', school: 'degreeFirst', schoolFirst: false, gap: '  ', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10.5 }],
  ['Kevin Osei', { as: 'pdf', entry: 'datesFirst', page: 'right', contact: ',', dates: 'caps', heads: 'capsWork', bullet: '*', skills: 'points', school: 'stacked', schoolFirst: false, gap: '     ', font: 'Georgia, "Liberation Serif", serif', centered: true, size: 10.5 }],
  ['Sofia Lindqvist', { as: 'pdf', entry: 'employerDates', page: 'labels', contact: '•', dates: 'long', heads: 'caps', bullet: '*', skills: 'groups', school: 'stacked', schoolFirst: true, gap: '\t', centered: true, size: 10 }],
  ['Darnell Price', { as: 'pdf', entry: 'datesLeft', page: 'right', contact: ',', dates: 'numbers', heads: 'plain', bullet: '➤', skills: 'commas', school: 'schoolFirst', schoolFirst: true, gap: '     ', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10 }],
  ['Mei-Ling Chow', { as: 'pdf', entry: 'datesFirst', page: 'labels', contact: 'lines', dates: 'dots', heads: 'caps', bullet: '–', skills: 'groupPoints', school: 'schoolFirst', schoolFirst: false, gap: '  ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10.5 }],
  ['Robert J. Fields', { as: 'pdf', entry: 'dot', page: 'labels', contact: '·', dates: 'iso', heads: 'caps', bullet: 'o', skills: 'pipes', school: 'stacked', schoolFirst: true, gap: ' | ', centered: false, size: 10 }],
  ['Leila Haddad', { as: 'pdf', entry: 'stacked', page: 'one', contact: 'apart', dates: 'short', heads: 'colon', bullet: '◦', skills: 'groupPoints', school: 'degreeFirst', schoolFirst: true, gap: '\t', font: 'Calibri, Carlito, sans-serif', centered: true, size: 10 }],
  ['Ethan Wright', { as: 'pdf', entry: 'stackedEmployer', page: 'labels', contact: 'labels', dates: 'iso', heads: 'about', bullet: '-', skills: 'points', school: 'oneLine', schoolFirst: true, gap: '     ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10 }],
  ['Carol Ann Simmons', { as: 'pdf', entry: 'oneLine', page: 'left', contact: '•', dates: 'iso', heads: 'plain', bullet: '◦', skills: 'grid', school: 'stacked', schoolFirst: false, gap: '\t', centered: false, size: 10.5 }],
  ['Yusuf Demir', { as: 'pdf', entry: 'titleThenEmployer', page: 'one', contact: 'lines', dates: 'iso', heads: 'work', bullet: 'o', skills: 'pipes', school: 'schoolFirst', schoolFirst: false, gap: ' | ', font: 'Calibri, Carlito, sans-serif', centered: false, size: 11 }],
  ['Natalie Cruz', { as: 'pdf', entry: 'titleThenEmployer', page: 'left', contact: 'lines', dates: 'iso', heads: 'colon', bullet: '●', skills: 'groups', school: 'schoolFirst', schoolFirst: false, gap: '  ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10.5 }],
  ['Samuel Adeyemi', { as: 'pdf', entry: 'oneLineRight', page: 'labels', contact: '•', dates: 'to', heads: 'work', bullet: '➤', skills: 'pairs', school: 'schoolFirst', schoolFirst: false, gap: ' | ', centered: true, size: 11 }],
  ['Hannah Birchwood', { as: 'word', entry: 'stacked', page: 'right', contact: ',', dates: 'hyphen', heads: 'work', bullet: '•', skills: 'points', school: 'stacked', schoolFirst: true, gap: '  ', font: 'Calibri, Carlito, sans-serif', centered: true, size: 10 }],
  ['Marcus Delgado', { as: 'word', entry: 'employerDates', page: 'one', contact: 'apart', dates: 'hyphen', heads: 'about', bullet: '➤', skills: 'grid', school: 'schoolFirst', schoolFirst: false, gap: '     ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10.5 }],
  ['Denise Okoro-Hall', { as: 'word', entry: 'datesFirst', page: 'labels', contact: '·', dates: 'caps', heads: 'colon', bullet: '◦', skills: 'lines', school: 'oneLine', schoolFirst: true, gap: '\t', centered: false, size: 10 }],
  ['Tom Becker', { as: 'word', entry: 'oneLineRight', page: 'left', contact: 'labels', dates: 'caps', heads: 'capsWork', bullet: 'o', skills: 'commas', school: 'stacked', schoolFirst: false, gap: ' | ', font: 'Calibri, Carlito, sans-serif', centered: true, size: 10.5 }],
  ['Aaliyah Brooks', { as: 'word', entry: 'datesLeft', page: 'labels', contact: '·', dates: 'numbers', heads: 'about', skills: 'pipes', school: 'stacked', schoolFirst: false, gap: '\t', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 11 }],
  ['José Ramírez Jr.', { as: 'word', entry: 'dashed', page: 'left', contact: 'labels', dates: 'numbers', heads: 'plain', skills: 'groups', school: 'schoolFirst', schoolFirst: true, gap: ' | ', centered: false, size: 10 }],
  ['Priya Raman', { as: 'word', entry: 'at', page: 'labels', contact: '•', dates: 'long', heads: 'plain', bullet: '•', skills: 'pairs', school: 'schoolFirst', schoolFirst: false, gap: '\t', font: 'Calibri, Carlito, sans-serif', centered: true, size: 10.5 }],
  ['Walter Nguyen', { as: 'word', entry: 'datesUnderTitle', page: 'right', contact: '|', dates: 'dots', heads: 'plain', bullet: '◦', skills: 'dots', school: 'pipes', schoolFirst: false, gap: ' | ', font: 'Georgia, "Liberation Serif", serif', centered: true, size: 11 }],
  ['Grace O’Malley', { as: 'word', entry: 'datesUnderTitle', page: 'one', contact: '|', dates: 'dots', heads: 'caps', bullet: '◦', skills: 'groupPoints', school: 'stacked', schoolFirst: false, gap: '  ', centered: false, size: 10.5 }],
  ['Kevin Osei', { as: 'word', entry: 'titleThenEmployerDash', page: 'one', contact: '·', dates: 'dots', heads: 'capsWork', bullet: '➤', skills: 'points', school: 'stacked', schoolFirst: true, gap: '     ', font: 'Calibri, Carlito, sans-serif', centered: true, size: 10 }],
  ['Sofia Lindqvist', { as: 'word', entry: 'datesLeft', page: 'one', contact: ',', dates: 'hyphen', heads: 'colon', skills: 'lines', school: 'oneLine', schoolFirst: false, gap: '  ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 11 }],
  ['Darnell Price', { as: 'word', entry: 'titleThenEmployer', page: 'right', contact: ',', dates: 'iso', heads: 'caps', skills: 'pairs', school: 'stacked', schoolFirst: true, gap: '     ', centered: false, size: 10 }],
  ['Mei-Ling Chow', { as: 'word', entry: 'employerThenTitle', page: 'left', contact: '·', dates: 'hyphen', heads: 'caps', skills: 'dots', school: 'schoolFirst', schoolFirst: false, gap: '\t', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10.5 }],
  ['Robert J. Fields', { as: 'word', entry: 'stackedEmployer', page: 'one', contact: 'labels', dates: 'caps', heads: 'plain', skills: 'pipes', school: 'oneLine', schoolFirst: true, gap: ' | ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10 }],
  ['Leila Haddad', { as: 'word', entry: 'oneLine', page: 'right', contact: '•', dates: 'caps', heads: 'work', skills: 'groups', school: 'stacked', schoolFirst: false, gap: '  ', centered: false, size: 10.5 }],
  ['Ethan Wright', { as: 'word', entry: 'dot', page: 'right', contact: '·', dates: 'caps', heads: 'caps', skills: 'lines', school: 'oneLine', schoolFirst: false, gap: '     ', font: 'Calibri, Carlito, sans-serif', centered: false, size: 11 }],
  ['Carol Ann Simmons', { as: 'word', entry: 'datesLeft', page: 'right', contact: 'lines', dates: 'long', heads: 'work', skills: 'groupPoints', school: 'schoolFirst', schoolFirst: false, gap: '\t', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 11 }],
  ['Yusuf Demir', { as: 'word', entry: 'employerDates', page: 'right', contact: '·', dates: 'shortYear', heads: 'capsWork', bullet: '-', skills: 'pairs', school: 'degreeFirst', schoolFirst: true, gap: '     ', centered: false, size: 10 }],
  ['Natalie Cruz', { as: 'word', entry: 'stacked', page: 'labels', contact: '|', dates: 'shortYear', heads: 'capsWork', bullet: '●', skills: 'grid', school: 'degreeFirst', schoolFirst: true, gap: '\t', font: 'Calibri, Carlito, sans-serif', centered: true, size: 10 }],
  ['Samuel Adeyemi', { as: 'word', entry: 'datesFirst', page: 'right', contact: 'labels', dates: 'numbers', heads: 'capsWork', bullet: '▪', skills: 'points', school: 'oneLine', schoolFirst: false, gap: ' | ', font: 'Georgia, "Liberation Serif", serif', centered: true, size: 10.5 }],
  ['Hannah Birchwood', { as: 'text', entry: 'employerThenTitle', page: 'one', contact: 'apart', dates: 'to', heads: 'work', bullet: '●', skills: 'grid', school: 'schoolFirst', schoolFirst: false, gap: '\t', centered: false, size: 11 }],
  ['Marcus Delgado', { as: 'text', entry: 'dashed', page: 'one', contact: 'lines', dates: 'numbers', heads: 'caps', bullet: '–', skills: 'dots', school: 'degreeFirst', schoolFirst: false, gap: ' | ', font: 'Calibri, Carlito, sans-serif', centered: false, size: 11 }],
  ['Denise Okoro-Hall', { as: 'text', entry: 'oneLine', page: 'one', contact: 'labels', dates: 'shortYear', heads: 'colon', bullet: '➤', skills: 'commas', school: 'stacked', schoolFirst: false, gap: '  ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 11 }],
  ['Tom Becker', { as: 'text', entry: 'employerDates', page: 'one', contact: 'apart', dates: 'long', heads: 'about', bullet: '–', skills: 'groupPoints', school: 'stacked', schoolFirst: true, gap: ' | ', centered: false, size: 10 }],
  ['Aaliyah Brooks', { as: 'text', entry: 'datesLeft', page: 'one', contact: '·', dates: 'hyphen', heads: 'work', bullet: '◦', skills: 'dots', school: 'schoolFirst', schoolFirst: true, gap: '\t', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10 }],
  ['José Ramírez Jr.', { as: 'text', entry: 'datesFirst', page: 'one', contact: ',', dates: 'dots', heads: 'about', bullet: '●', skills: 'lines', school: 'schoolFirst', schoolFirst: false, gap: '     ', font: 'Georgia, "Liberation Serif", serif', centered: true, size: 10.5 }],
  ['Priya Raman', { as: 'text', entry: 'stacked', page: 'one', contact: 'lines', dates: 'short', heads: 'capsWork', bullet: '*', skills: 'pairs', school: 'stacked', schoolFirst: false, gap: '\t', centered: true, size: 10.5 }],
  ['Walter Nguyen', { as: 'text', entry: 'oneLineRight', page: 'one', contact: 'apart', dates: 'to', heads: 'plain', bullet: '▪', skills: 'dots', school: 'pipes', schoolFirst: false, gap: ' | ', font: 'Calibri, Carlito, sans-serif', centered: true, size: 10.5 }],
  ['Grace O’Malley', { as: 'text', entry: 'at', page: 'one', contact: '·', dates: 'shortYear', heads: 'capsWork', bullet: '➤', skills: 'pipes', school: 'stacked', schoolFirst: true, gap: '  ', font: 'Georgia, "Liberation Serif", serif', centered: true, size: 10 }],
  ['Kevin Osei', { as: 'text', entry: 'employerDates', page: 'one', contact: '•', dates: 'short', heads: 'colon', bullet: '•', skills: 'groups', school: 'pipes', schoolFirst: true, gap: '     ', centered: false, size: 10 }],
  ['Sofia Lindqvist', { as: 'text', entry: 'datesLeft', page: 'one', contact: ',', dates: 'long', heads: 'caps', bullet: 'o', skills: 'grid', school: 'stacked', schoolFirst: true, gap: '  ', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10 }],
  ['Darnell Price', { as: 'text', entry: 'stackedEmployer', page: 'one', contact: 'lines', dates: 'caps', heads: 'colon', bullet: '◦', skills: 'points', school: 'pipes', schoolFirst: true, gap: '     ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10 }],
  ['Mei-Ling Chow', { as: 'text', entry: 'titleThenEmployerDash', page: 'one', contact: ',', dates: 'to', heads: 'plain', bullet: 'o', skills: 'points', school: 'pipes', schoolFirst: false, gap: '  ', centered: false, size: 10.5 }],
  ['Robert J. Fields', { as: 'text', entry: 'titleThenEmployerDash', page: 'one', contact: ',', dates: 'numbers', heads: 'plain', bullet: 'o', skills: 'grid', school: 'pipes', schoolFirst: true, gap: '     ', font: 'Calibri, Carlito, sans-serif', centered: true, size: 10 }],
  ['Leila Haddad', { as: 'text', entry: 'datesUnderTitle', page: 'one', contact: '·', dates: 'numbers', heads: 'about', bullet: '•', skills: 'pairs', school: 'degreeFirst', schoolFirst: false, gap: '\t', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 11 }],
  ['Ethan Wright', { as: 'text', entry: 'titleThenEmployerDash', page: 'one', contact: ',', dates: 'numbers', heads: 'work', bullet: '●', skills: 'pairs', school: 'stacked', schoolFirst: false, gap: ' | ', centered: true, size: 10.5 }],
  ['Carol Ann Simmons', { as: 'text', entry: 'datesLeft', page: 'one', contact: 'lines', dates: 'short', heads: 'plain', bullet: '•', skills: 'points', school: 'pipes', schoolFirst: true, gap: '\t', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10 }],
  ['Yusuf Demir', { as: 'text', entry: 'titleThenEmployer', page: 'one', contact: 'lines', dates: 'dots', heads: 'about', bullet: '▪', skills: 'groups', school: 'degreeFirst', schoolFirst: false, gap: ' | ', font: 'Georgia, "Liberation Serif", serif', centered: false, size: 10.5 }],
  ['Natalie Cruz', { as: 'text', entry: 'dot', page: 'one', contact: ',', dates: 'to', heads: 'caps', bullet: '◦', skills: 'lines', school: 'schoolFirst', schoolFirst: true, gap: '  ', centered: false, size: 10 }],
  ['Samuel Adeyemi', { as: 'text', entry: 'stackedEmployer', page: 'one', contact: 'apart', dates: 'to', heads: 'colon', bullet: 'o', skills: 'commas', school: 'pipes', schoolFirst: false, gap: '     ', font: 'Calibri, Carlito, sans-serif', centered: false, size: 10.5 }],
];

export const BANK: Array<{ person: Person; format: Format }> = FORMATS.map(([name, format]) => ({ person: PEOPLE.find((p) => p.name === name)!, format }));

const keys = <T extends object>(o: T) => Object.keys(o) as Array<keyof T>;
const BULLETS = ['•', '-', '▪', '➤', '◦', '*', '–', 'o', '●'];
const CONTACTS = ['|', '•', '·', ',', 'lines', 'labels', 'apart'] as const;
const PAGES = ['one', 'one', 'left', 'right', 'labels'] as const;
const GAPS = ['     ', '\t', ' | ', '  '];
const FONTS = [undefined, 'Georgia, "Liberation Serif", serif', 'Calibri, Carlito, sans-serif'];

/** Every person with every way of writing a job, as each kind of file; the rest of the format goes round by number. */
export function combinations(from: number): Array<{ person: Person; format: Format }> {
  let n = from;
  return (['pdf', 'word', 'text'] as const).flatMap((as) =>
    PEOPLE.flatMap((person, p) =>
      keys(ENTRY).map((entry, e) => {
        n++;
        const pick = <T>(all: readonly T[], step: number) => all[Math.floor(n * step + p * 3 + e * 5) % all.length]!;
        const font = pick(FONTS, 1);
        const format: Format = {
          as,
          entry,
          page: as === 'text' ? 'one' : pick(PAGES, 1),
          contact: pick(CONTACTS, 1.3),
          dates: pick(keys(DATES), 1.7),
          heads: pick(keys(HEADS), 0.7),
          ...(as === 'word' && n % 2 ? {} : { bullet: pick(BULLETS, 1.1) }),
          skills: pick(keys(SKILLS), 1.9),
          school: pick(keys(SCHOOL), 0.9),
          schoolFirst: n % 3 === 0,
          gap: pick(GAPS, 1),
          ...(font ? { font } : {}),
          centered: n % 4 === 0,
          size: 10 + (n % 3) / 2,
        };
        return { person, format };
      }),
    ),
  );
}
