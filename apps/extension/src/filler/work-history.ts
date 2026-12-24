import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { mark } from './marks.ts';
import { leave, setChecked, setValue } from './fill-form.ts';

/**
 * Workday's "My Experience" step asks for every job again, box by box. This presses the section's own "Add" button
 * once per job and copies each job from the person's resume, word for word. It writes nothing the resume doesn't say:
 * a job with only a year gets only the year. A job the person already entered is never changed or repeated.
 */
export interface WorkHistoryReport {
  filled: Array<{ label: string; value: string }>;
  forYou: Array<{ label: string; reason: string }>;
}

/** Boxes of a job, on the element holding them: the general filler leaves these alone. */
export const WORK_BLOCK = 'data-applypilot-work';
const TITLE = 'input[id$="--jobTitle"], input[name="jobTitle"], input[data-automation-id="jobTitle"]';
/** More than this and the page is not doing what we think. */
const MOST = 10;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const one = <T extends HTMLElement>(box: Element, name: string, tag = 'input') => box.querySelector<T>(`${tag}[id$="--${name}"], ${tag}[name="${name}"], ${tag}[data-automation-id="${name}"]`);

/** The boxes of one job: everything around its title that holds no other job's title. */
function blockOf(title: Element): Element {
  let box = title.parentElement!;
  while (box.parentElement && box.parentElement.querySelectorAll(TITLE).length === 1 && !box.matches('[data-automation-id^="workExperience-"], [role="group"][aria-labelledby*="Work-Experience-" i]')) box = box.parentElement;
  return box;
}

const titles = () => [...document.querySelectorAll<HTMLInputElement>(TITLE)].filter((t) => t.getClientRects().length > 0);

function addButton(): HTMLButtonElement | null {
  const heading = [...document.querySelectorAll('h2, h3, h4, h5')].find((h) => /^\s*work experience\s*$/i.test(h.textContent ?? ''));
  if (!heading) return null;
  for (let box = heading.parentElement; box && !box.matches('form, body'); box = box.parentElement) {
    // Still only this section: another heading of the same rank means education, skills and the rest are in here too.
    if ([...box.querySelectorAll(heading.tagName)].some((h) => h !== heading && !/^\s*work experience\b/i.test(h.textContent ?? ''))) return null;
    const add = [...box.querySelectorAll('button')].filter((b) => /^\s*add( another)?\s*$/i.test(b.textContent ?? ''));
    if (add.length) return add.at(-1)!;
  }
  return null;
}

/** Writes a date's month and year boxes. Returns the boxes the page has that are still empty or wrong. */
function setDate(block: Element, which: 'startDate' | 'endDate', date: string): HTMLInputElement[] {
  const part = (name: 'Month' | 'Year') =>
    block.querySelector<HTMLInputElement>(`input[id*="--${which}"][id*="dateSection${name}"], [data-automation-id="formField-${which}"] input[data-automation-id="dateSection${name}-input"]`);
  const [year = '', month = ''] = date.split('-');
  const left: HTMLInputElement[] = [];
  for (const [el, value] of [[part('Month'), month], [part('Year'), year]] as const) {
    if (!el) continue;
    if (!value) {
      left.push(el);
      continue;
    }
    el.focus();
    setValue(el, value);
    leave(el);
    if (Number(el.value) !== Number(value)) left.push(el);
  }
  return left;
}

export async function fillWorkHistory(master: Pick<MasterResume, 'experience'>): Promise<WorkHistoryReport> {
  const report: WorkHistoryReport = { filled: [], forYou: [] };
  if (!titles().length && !addButton()) return report;
  for (const t of titles()) blockOf(t).setAttribute(WORK_BLOCK, '1');
  const jobs = master.experience.filter((e) => e.title && e.company).slice(0, MOST);
  const there = titles().map((t) => ({ title: words(t.value), company: words(one<HTMLInputElement>(blockOf(t), 'companyName')?.value ?? one<HTMLInputElement>(blockOf(t), 'company')?.value ?? '') }));
  const same = (e: { title: string; company: string }, j: (typeof jobs)[number]) => e.title === words(j.title) && e.company === words(j.company);
  // They (or the site, from an uploaded resume) entered something of their own: this list is theirs.
  if (there.some((e) => (e.title || e.company) && !jobs.some((j) => same(e, j)))) return report;

  for (const job of jobs) {
    if (there.some((e) => same(e, job))) continue;
    let title = titles().find((t) => !t.value.trim());
    if (!title) {
      const before = titles().length;
      const add = addButton();
      if (!add || (add.form && add.type === 'submit')) break;
      add.click();
      for (let i = 0; i < 30 && titles().length === before; i++) await sleep(100);
      title = titles().find((t) => !t.value.trim());
      if (!title || titles().length === before) {
        report.forYou.push({ label: `Work experience: ${job.title}, ${job.company}`, reason: 'the page did not open boxes for it; add it yourself' });
        break;
      }
    }
    const block = blockOf(title) as HTMLElement;
    block.setAttribute(WORK_BLOCK, '1');
    const put = (el: HTMLInputElement | HTMLTextAreaElement | null, value: string | null) => {
      if (!el || !value) return;
      el.focus();
      setValue(el, value);
      leave(el);
    };
    put(title, job.title);
    put(one<HTMLInputElement>(block, 'companyName') ?? one<HTMLInputElement>(block, 'company'), job.company);
    put(one<HTMLInputElement>(block, 'location'), job.location);
    const left: string[] = [];
    const boxes: HTMLInputElement[] = [];
    const now = one<HTMLInputElement>(block, 'currentlyWorkHere');
    if (job.end === 'present' && now) {
      try {
        setChecked(now, true); // its "To" date goes away
      } catch {
        left.push('“I currently work here”');
        boxes.push(now);
      }
      await sleep(100);
    }
    for (const [which, date, name] of [['startDate', job.start, 'start date'], ['endDate', job.end, 'end date']] as const) {
      const empty = date === 'present' ? [] : setDate(block, which, date);
      if (empty.length) left.push(name);
      boxes.push(...empty);
    }
    put(one<HTMLTextAreaElement>(block, 'roleDescription', 'textarea') ?? one<HTMLTextAreaElement>(block, 'description', 'textarea'), job.bullets.map((b) => b.text).join('\n'));
    await sleep(150);
    const label = `Work experience: ${job.title}, ${job.company}`;
    if (title.isConnected && words(title.value) !== words(job.title)) {
      report.forYou.push({ label, reason: 'the page did not keep it; check this one' });
      mark({ label, field: null, els: [title], around: block }, 'you', 'the page did not keep it; check this one');
      continue;
    }
    report.filled.push({ label, value: 'copied from your resume' });
    const check = `check the ${left.join(' and ')}`;
    if (left.length) report.forYou.push({ label, reason: check });
    mark({ label, field: null, els: left.length ? boxes : [title], around: block }, left.length ? 'you' : 'filled', left.length ? check : 'copied from your resume');
  }
  return report;
}

/** The date beside the name on Workday's disability form: the day it is filled in. */
export const SIGNED_ON = '[data-automation-id="formField-dateSignedOn"]';
export function signToday(report: WorkHistoryReport): void {
  const block = document.querySelector(SIGNED_ON);
  if (!block || !block.getClientRects().length) return;
  const parts = [...block.querySelectorAll<HTMLInputElement>('input[data-automation-id^="dateSection"]')];
  if (!parts.length || parts.some((p) => p.value.trim())) return; // they wrote it already
  const now = new Date();
  const want: Record<string, number> = { Month: now.getMonth() + 1, Day: now.getDate(), Year: now.getFullYear() };
  for (const p of parts) {
    const value = want[p.dataset['automationId']!.replace(/^dateSection|-input$/g, '')];
    if (value === undefined) continue;
    p.focus();
    setValue(p, String(value).padStart(2, '0'));
    leave(p);
  }
  const whole = parts.every((p) => Number(p.value) === want[p.dataset['automationId']!.replace(/^dateSection|-input$/g, '')]);
  mark({ label: 'Date', field: null, els: parts, around: block as HTMLElement }, whole ? 'filled' : 'you', 'today’s date');
  if (whole) report.filled.push({ label: 'Date', value: now.toLocaleDateString('en-US') });
  else report.forYou.push({ label: 'Date', reason: 'today’s date' });
}
