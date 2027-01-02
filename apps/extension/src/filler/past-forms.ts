import { certificationsOf } from '@applypilot/core/apply/questions.ts';
import { deepAll, type ScannedField } from '@applypilot/core/apply/form-scan.ts';
import { pastAnswers, pastSchools, type RememberedAnswers } from '@applypilot/core/apply/remembered.ts';
import { pastDetail, type PastKind } from '@applypilot/core/apply/past.ts';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { STATE_NAMES as STATES, stateCode } from '@applypilot/core/config/states.ts';
import { schoolsFrom } from '@applypilot/core/onboard/education.ts';
import { answeredByPerson, fill, hasAnswer, setValue, shownAnswer } from './fill-form.ts';
import { mark } from './marks.ts';
import { text, type PastOnForms } from './sections.ts';

/** What only the extension does with past jobs and schools: the phone's bookmark has no room for it. */
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export const pastOnForms = (saved: RememberedAnswers | undefined, master: MasterResume): PastOnForms => ({
  // A high school they finished: so a list that says "High School Diploma" gets its choice too.
  schools: pastSchools(saved).map((school) => {
    const said = pastAnswers(saved, 'school', school);
    return { school, ...(/^high school/i.test(said.get('degree') ?? '') && !/^no/i.test(said.get('graduated') ?? '') ? { degree: 'High School' } : {}) };
  }),
  about: (kind, name) => {
    const said = pastAnswers(saved, kind, name);
    return {
      earlier: (f) => giveEarlier(kind, said, f),
      has: (p, label) => {
        if (!hasAnswer(p.field, {})) return false;
        if (!answeredByPerson(p.field, p.els) && asOnResume(master, kind, name, p.field.label, shownAnswer(p.field, p.els))) mark({ label: `${p.field.label} (${label})`, field: p.field, els: p.els }, 'filled', 'the same as on your resume');
        return true;
      },
    };
  },
});

/** One detail of them. A state is "OH" on one form and "Ohio" on the next. What they typed on this form stays. */
async function giveEarlier(kind: PastKind, said: Map<string, string>, f: ScannedField): Promise<boolean> {
  const detail = said.size ? pastDetail(kind, f.label) : null;
  const value = detail ? said.get(detail) : undefined;
  if (!detail || !value || answeredByPerson(f)) return false;
  if (detail === 'street' || detail === 'phone') {
    await fill(f, { kind: 'text', value, key: detail === 'street' ? 'address' : 'phone' }, {});
    return true;
  }
  const code = detail === 'state' ? stateCode(value) : '';
  return text(f, value, code ? [code, STATES[code]!] : []);
}

/** "05/2023", "May 2023" and "2023-05" are one month. A year alone says too little. */
function sameMonth(shown: string, date: string | undefined): boolean {
  const [year, month] = (date ?? '').split('-');
  if (!year || !month) return false;
  const named = MONTHS.findIndex((m) => new RegExp(`\\b${m}`, 'i').test(shown)) + 1;
  const numbers: string[] = shown.match(/\d+/g) ?? [];
  return numbers.includes(year) && (named ? named === Number(month) : numbers.length === 2 && numbers.some((n) => n.length < 3 && Number(n) === Number(month)));
}

/** Whether what the page wrote about this job or school is what the resume says, so there is nothing to check. */
export function asOnResume(master: MasterResume, kind: PastKind, name: string, label: string, shown: string): boolean {
  const l = plain(label.replace(/\((required|optional)\)/gi, ''));
  const v = plain(shown);
  if (!v) return false;
  if (kind === 'school') {
    const s = schoolsFrom(master.education)?.find((x) => x.school === name);
    if (!s) return false;
    return /^(start|from)\b/.test(l) ? sameMonth(shown, s.start) : /^(end|to|graduation)\b/.test(l) ? sameMonth(shown, s.end) : /^(school|university|college|institution)( name)?$/.test(l) ? v === plain(s.school) : /study$|^major$|^discipline$/.test(l) && v === plain(s.discipline ?? '');
  }
  const e = master.experience.find((x) => `${x.title}, ${x.company}` === name);
  if (!e) return false;
  const [city = '', state = '', more] = (e.location ?? '').split(',').map((x) => x.trim());
  const placed = more === undefined && stateCode(state) !== '';
  if (/^(start|from)\b/.test(l)) return sameMonth(shown, e.start);
  if (/^(end|to)\b/.test(l)) return e.end !== 'present' && sameMonth(shown, e.end);
  if (/^(current|i (currently|still) work)/.test(l)) return e.end === 'present' && v === 'ticked';
  if (/^(job )?(title|position)$|^(job|position) title$/.test(l)) return v === plain(e.title);
  if (/^(company|employer)( name)?$/.test(l)) return v === plain(e.company);
  if (l === 'city') return placed && v === plain(city);
  if (l === 'state') return placed && stateCode(shown) === stateCode(state);
  if (l === 'country') return placed && /^(us|usa|united states( of america)?)$/.test(v);
  // Every line of it is one of theirs, whole.
  const points = e.bullets.map((b) => plain(b.text));
  return /^(responsibilities|description|duties|summary)$/.test(l) && shown.split(/\n|[•●▪]/).map(plain).filter(Boolean).every((x) => points.includes(x));
}

const ENTER = { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true };
/**
 * "Certifications & Awards Earned" as a box that makes a tag of each thing typed (react-widgets, Paylocity): one tag for
 * each certification on the resume. Tags that are there stay. Returns what it added.
 */
export async function tagCertifications(master: MasterResume): Promise<string[]> {
  const names = certificationsOf(master);
  const added: string[] = [];
  for (const box of deepAll<HTMLElement>('.rw-multiselect')) {
    const label = [...(box.closest('.form-group')?.querySelectorAll('label') ?? [])].map((l) => l.textContent ?? '').join(' ');
    const input = box.querySelector<HTMLInputElement>('input');
    if (!input || !box.getClientRects().length || !/^\W*(licen[sc]es?\W+(and )?)?certificat(ion|e)s?\b/i.test(label)) continue;
    const tags = () => [...box.querySelectorAll('[class*="multiselect-tag"]')].map((t) => plain(t.textContent ?? ''));
    for (const name of names) {
      const there = () => tags().some((t) => t.startsWith(plain(name)));
      if (there()) continue;
      input.focus();
      setValue(input, name);
      await new Promise((r) => setTimeout(r, 300));
      for (const type of ['keydown', 'keyup']) input.dispatchEvent(new KeyboardEvent(type, ENTER));
      for (let i = 0; i < 10 && !there(); i++) await new Promise((r) => setTimeout(r, 50));
      if (there()) added.push(name);
    }
    // Words that became no tag would only look like an answer.
    if (input.value) setValue(input, '');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    input.blur();
  }
  return added;
}
