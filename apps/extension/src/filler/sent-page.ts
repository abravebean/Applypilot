import { PLACEHOLDER_OPTION, type ScannedField } from '@applypilot/core/apply/form-scan.ts';
import type { SentPage } from '../sent.ts';
import { applicationFields, fieldsOf, formOf, inputsOf, nameOf, shownAnswer, type FillInput } from './fill-form.ts';
import { saysLast, saysNext } from './steps.ts';

/**
 * Notes what is on the form when the person presses its own Next or Submit, for their copy of what they sent
 * (src/sent.ts). It only reads, and only on a form they used Fill on.
 */
export type SentMsg = { type: 'ap-sent' } & SentPage;
type Send = (msg: SentMsg) => Promise<unknown>;
type About = Pick<SentPage, 'title' | 'company' | 'resume'>;

/** What the form sends for a question; "Please select" is no answer. */
function answerOn(f: ScannedField): string {
  const els = inputsOf(f);
  const value = shownAnswer(f, els);
  const el: Element | undefined = els[0];
  return PLACEHOLDER_OPTION.test(value) || (el instanceof HTMLSelectElement && !el.value) ? '' : value;
}

let on: { input: FillInput | null; about: About; send: Send } | null = null;
let listening = false;
let last = '';
/** Submit was noted on this page. */
let done = false;

function note(final: boolean): void {
  if (!on) return;
  let answers: SentPage['answers'] = [];
  try {
    const all = on.input ? fieldsOf(on.input) : applicationFields(true);
    answers = all.map((f) => ({ key: nameOf(f, all), label: f.label, value: answerOn(f) }));
  } catch {
    // The page is halfway through changing: what was noted before stays.
  }
  // Sent already, and the page emptied its boxes: nothing to add.
  if (!answers.some((a) => a.value) && (!final || done)) return;
  if (final) done = true;
  const msg: SentMsg = { type: 'ap-sent', url: location.href, final, ...on.about, answers };
  const now = JSON.stringify(msg);
  if (now === last) return; // a click on Submit is followed by the form's own "submit"
  last = now;
  setTimeout(() => (last = ''), 1000);
  void on.send(msg).catch(() => undefined);
}

/** The button or form belongs to the application, not to a search or newsletter box beside it. */
function ofApplication(el: Element): boolean {
  const all = on?.input ? fieldsOf(on.input) : applicationFields(true);
  const box = all[0] && inputsOf(all[0])[0];
  const form = formOf(el);
  return !form || !box || form === formOf(box);
}
/** The browser itself will refuse to send it. */
const refused = (form: Element | null) => form instanceof HTMLFormElement && !form.noValidate && form.matches(':invalid');

function listen(): void {
  if (listening) return;
  listening = true;
  document.addEventListener(
    'click',
    (e) => {
      const target = e.composedPath()[0];
      const b = on && e.isTrusted && target instanceof Element ? target.closest('button, input[type="submit"], input[type="button"], [role="button"], a') : null;
      if (!b || b.closest('applypilot-filler')) return;
      const final = saysLast(b);
      if ((final || saysNext(b)) && ofApplication(b) && !refused(formOf(b))) note(final);
    },
    true,
  );
  document.addEventListener(
    'submit',
    (e) => {
      if (!on || !e.isTrusted || !(e.target instanceof Element) || !ofApplication(e.target)) return;
      const by = (e as SubmitEvent).submitter;
      note(!(by && saysNext(by)));
    },
    true,
  );
}

/** From now on, the form on this page is noted when it is sent. `input` is null on a last page with no boxes. */
export function watchSent(input: FillInput | null, about: About, send: Send): void {
  on = { input, about, send };
  done = false;
  listen();
}
/** "I submitted it": what was noted counts as sent. */
export function sentNow(): void {
  if (!done) note(true);
  on = null;
}
/** Saving is turned off, or the page belongs to no application of theirs. */
export function stopSent(): void {
  on = null;
}
