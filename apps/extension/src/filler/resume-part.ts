import type { FillPayload, PayloadFile } from '../fill-context.ts';
import { cannotKeep, fileType, OWN_RESUME_ACCEPT } from '../own-resume.ts';
import { readPosting, type Posting } from './posting.ts';
import { sameForm } from './steps.ts';

/**
 * Which resume goes on the form: the one made for this job, or the person's own file. The panel says which, shows it,
 * and swaps it on one press.
 */
export type ResumeMsg = { type: 'ap-tailor'; posting: Posting } | { type: 'ap-own-resume'; file: PayloadFile };
type Send = <T>(msg: ResumeMsg) => Promise<T>;
export type Which = 'made' | 'own';

export interface Chosen {
  which: Which;
  file: PayloadFile;
  /** The job the made resume is for. */
  job: string;
  /** Whether the other one can be had. */
  made: boolean;
}

/** What they picked on this form, and what was built or chosen here. Another job starts over. */
let here: { url: string; wants?: Which; made?: { file: PayloadFile; job: string } | null } = { url: '' };
/** A file they chose on the form, when it couldn't be saved for next time. */
let chosenFile: PayloadFile | null = null;

const thisForm = () => (here.url && sameForm(here.url, location.href) ? here : (here = { url: location.href }));

type Payload = Extract<FillPayload, { ok: true }>;

async function madeFor(payload: Payload, send: Send): Promise<{ file: PayloadFile; job: string } | null> {
  if (payload.resume) return { file: payload.resume, job: payload.job?.title ?? '' };
  const now = thisForm();
  if (now.made !== undefined) return now.made;
  const posting = await readPosting();
  const file = posting && (await send<PayloadFile | null>({ type: 'ap-tailor', posting }).catch(() => null));
  return (now.made = file ? { file, job: posting!.title } : null);
}

/** The resume to attach, or null when there is none at all. */
export async function chooseResume(payload: Payload, send: Send): Promise<Chosen | null> {
  const own = chosenFile ?? payload.own ?? null;
  const wants = thisForm().wants ?? payload.attach ?? 'made';
  // Their own is what they asked for: the posting isn't read unless they ask for the other.
  if (wants === 'own' && own) return { which: 'own', file: own, job: '', made: thisForm().made !== null };
  const made = await madeFor(payload, send);
  if (made) return { which: 'made', file: made.file, job: made.job, made: true };
  return own && { which: 'own', file: own, job: '', made: false };
}

export const asFile = (f: PayloadFile) => new File([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))], f.name, { type: fileType(f.name) ?? 'application/pdf' });

function link(text: string, press: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'link';
  b.textContent = text;
  b.onclick = press;
  return b;
}

async function payloadFile(file: File): Promise<PayloadFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { name: file.name, base64: btoa(s) };
}

/** The panel's lines about it. `swap` puts the other one on the form. */
export function resumePart(chosen: Chosen, own: PayloadFile | null, send: Send, swap: () => void): HTMLElement {
  const part = document.createElement('div');
  part.dataset['resume'] = chosen.which;
  const say = document.createElement('p');
  const strong = document.createElement('b');
  strong.textContent = chosen.which === 'made' ? 'Resume made for this job' : 'Your own resume';
  const more = chosen.which === 'made' ? (chosen.job ? `: ${chosen.job}` : '') : `: ${chosen.file.name}`;
  say.append(strong, more);
  const row = document.createElement('div');
  row.className = 'row';
  const problem = document.createElement('p');
  problem.className = 'warn';
  problem.setAttribute('aria-live', 'polite');
  if (fileType(chosen.file.name) === 'application/pdf') {
    row.append(
      link('See it', () => {
        const url = URL.createObjectURL(asFile(chosen.file));
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }),
    );
  }
  const use = (which: Which) => {
    thisForm().wants = which;
    swap();
  };
  if (chosen.which === 'own') {
    if (chosen.made) row.append(link('Use one made for this job', () => use('made')));
    else problem.textContent = 'Couldn’t read this job’s description here, so your own went in.';
  } else if (chosenFile ?? own) {
    row.append(link('Use my own instead', () => use('own')));
  } else {
    // Never put on the page: its scripts can't reach this box to hand over a file of their own.
    const pick = document.createElement('input');
    pick.type = 'file';
    pick.accept = OWN_RESUME_ACCEPT;
    pick.onchange = async () => {
      const f = pick.files?.[0];
      if (!f) return;
      const no = cannotKeep(f.name, f.size);
      if (no) {
        problem.textContent = no;
        return;
      }
      chosenFile = await payloadFile(f);
      await send({ type: 'ap-own-resume', file: chosenFile }).catch(() => undefined);
      use('own');
    };
    row.append(link('Use my own instead', () => pick.click()));
  }
  part.append(say, row, problem);
  return part;
}

const REMOVE = /^(remove|delete|clear|replace|×|✕|✖|x)\b|\b(remove|delete) (the )?(file|resume|attachment|cv)\b/i;
/**
 * Before the other resume goes in: takes the first one off, where the page shows it by name with a remove button.
 * Pages that keep their file box simply get the new file.
 */
export async function takeOff(name: string, ready: () => boolean): Promise<void> {
  const shown = [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => !e.closest('applypilot-filler') && !e.children.length && (e.textContent ?? '').includes(name) && e.getClientRects().length > 0);
  for (const at of shown) {
    for (let box: Element | null = at.parentElement, up = 0; box && up < 4 && !box.matches('form, body'); box = box.parentElement, up++) {
      const button = [...box.querySelectorAll<HTMLButtonElement>('button, [role="button"]')].find((b) => REMOVE.test((b.getAttribute('aria-label') || b.textContent || '').trim()) && !(b instanceof HTMLButtonElement && b.form && b.type === 'submit'));
      if (!button) continue;
      button.click();
      for (let i = 0; i < 20 && !ready(); i++) await new Promise((r) => setTimeout(r, 100));
      return;
    }
  }
}
