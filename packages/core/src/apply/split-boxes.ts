import type { Answer, FormField } from './questions.ts';

/**
 * One start date or phone number that a form asks for in three boxes side by side. Each box alone ("Month", "Area
 * code") says too little, so they count only together, under a heading that says what they are.
 */
export type SplitPart = 'start-month' | 'start-day' | 'start-year' | 'phone-1' | 'phone-2' | 'phone-3';

const bare = (f: FormField) => f.label.replace(/[\s*✱:]+$/, '').trim().toLowerCase();
const DATE_PARTS: Array<[SplitPart, RegExp]> = [
  ['start-month', /^(?:month|mm)$/],
  ['start-day', /^(?:day|dd)$/],
  ['start-year', /^(?:year|yyyy)$/],
];
/** "Start date" alone may be an old job's or a school's. */
const THEIR_START = /^(?!.*\b(?:current|previous|prior|former|last|school|college|degree)\b)(?=.*\b(?:avail\w*|earliest|soonest|desired|preferred|ideal|expected|target|can|could|would|will|are)\b).*\b(?:start|begin|join|avail)/i;
const PHONE = /^(?:your |home |mobile |cell |primary |contact )*(?:(?:tele)?phone|mobile|cell)(?: number)?$/i;
const PHONE_PART = /^(?:area code|prefix|exchange|line(?: number)?|suffix|(?:first|next|middle|last) (?:three|four|3|4)(?: digits)?|)$/i;

/** Marks the boxes that are parts of one answer, and puts the heading in front of their labels. All three, or none. */
export function markSplit<T extends FormField>(fields: T[]): T[] {
  const out = [...fields];
  fields.forEach((_, i) => {
    const boxes = fields.slice(i, i + 3);
    const section = (boxes[0]!.section ?? '').trim();
    if (boxes.length < 3 || boxes.some((f) => (f.section ?? '').trim() !== section || f.combobox)) return;
    const labels = boxes.map(bare);
    const dates = labels.map((l) => DATE_PARTS.find(([, re]) => re.test(l))?.[0]);
    let parts: SplitPart[] | null = null;
    if (THEIR_START.test(section) && dates.every(Boolean) && new Set(dates).size === 3) parts = dates as SplitPart[];
    else if (boxes.every((f) => f.type === 'text' || f.type === 'tel') && boxes.map((f) => f.maxLength).join() === '3,3,4') {
      const named = PHONE.test(labels[0]!) || (PHONE.test(section) && PHONE_PART.test(labels[0]!));
      if (named && labels.slice(1).every((l) => PHONE_PART.test(l) || PHONE.test(l))) parts = ['phone-1', 'phone-2', 'phone-3'];
    }
    parts?.forEach((splitPart, k) => {
      const f = boxes[k]!;
      const own = f.label.trim() || `part ${k + 1}`;
      out[i + k] = { ...f, splitPart, label: `${section || 'Phone'}: ${own}` };
    });
  });
  return out;
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** What goes in one part. `start` is the first day they could start, when they said their notice. */
export function partAnswer(f: FormField & { splitPart: SplitPart }, phone: string | undefined, start: Date | null): Answer {
  const left = (reason: string, key: string): Answer => (f.required ? { kind: 'unknown', reason, key } : { kind: 'skip', reason, key });
  if (f.splitPart.startsWith('phone')) {
    const digits = (phone ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    if (digits.length !== 10) return left('your phone number isn’t 10 digits', 'phone_part');
    return { kind: 'text', value: f.splitPart === 'phone-1' ? digits.slice(0, 3) : f.splitPart === 'phone-2' ? digits.slice(3, 6) : digits.slice(6), key: 'phone_part' };
  }
  if (!start) return left('start date needs a calendar date', 'start_date');
  const value = f.splitPart === 'start-month' ? start.getMonth() + 1 : f.splitPart === 'start-day' ? start.getDate() : start.getFullYear();
  if (f.type !== 'select') return f.type === 'text' || f.type === 'number' ? { kind: 'text', value: String(value).padStart(2, '0'), key: 'start_date_part' } : left('start date needs a calendar date', 'start_date');
  const fits = (f.options ?? []).filter((o) => {
    const t = o.trim().toLowerCase();
    if (/^\d+$/.test(t)) return Number(t) === value;
    const word = /[a-z]{3,}/.exec(t)?.[0];
    return f.splitPart === 'start-month' && word !== undefined && MONTHS[value - 1]!.startsWith(word);
  });
  return fits.length === 1 ? { kind: 'option', value: fits[0]!, key: 'start_date_part' } : left('none of the options is that date', 'start_date');
}
