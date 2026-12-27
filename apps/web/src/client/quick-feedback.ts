/**
 * One quick question, "Is ApplyPilot helping you?": after someone marks a job as applied, and once at the end of a job's
 * page for someone who has opened a few jobs, since most people never mark one. It goes by the same email
 * service as the feedback form, only when Send is pressed. Asked at most three times, and never again once answered or put away.
 */
import { esc } from '../shared.ts';
import { askedFeedback, getSeen, setAskedFeedback } from './local.ts';
import { postForm } from './post-form.ts';

const MOST = 3;
/** Opened this many jobs: enough to say something about the site. */
const ENOUGH_JOBS = 3;

/** At the end of a job's page, for someone never asked before. It counts as asked only once it comes into view. */
export function askAfterAFew(box: HTMLElement, base: string, action: string): void {
  if (!action || askedFeedback() || getSeen().length < ENOUGH_JOBS) return;
  const look = new IntersectionObserver((seen) => {
    if (!seen.some((x) => x.isIntersecting)) return;
    look.disconnect();
    if (!askedFeedback()) askQuickFeedback(box, base, action);
  }, { rootMargin: '0px 0px 200px' });
  look.observe(box);
}

export function askQuickFeedback(box: HTMLElement, base: string, action: string): void {
  const asked = askedFeedback();
  if (!action || asked >= MOST || box.childElementCount) return;
  setAskedFeedback(asked + 1);
  box.innerHTML = `<form class="report-in quick-fb" novalidate>
<fieldset><legend>Is ApplyPilot helping you?</legend><div class="g-taps">${['Yes', 'Not yet'].map((x) => `<label class="r-tap"><input type="radio" name="helping" value="${x}"><span>${x}</span></label>`).join('')}</div></fieldset>
<div class="q-more" hidden><label for="q-words"></label><input id="q-words" type="text" maxlength="500" autocomplete="off">
<label class="opt q-quote"><input type="checkbox" name="quote"><span>You can show my words on the site, without my name</span></label>
<button class="btn solid" type="submit">Send</button></div>
<p class="muted small">Sends only what you put here. <button type="button" class="linkish" data-no>No thanks</button></p>
<p class="q-said small" role="status"></p></form>`;
  const form = box.querySelector('form')!;
  const more = form.querySelector<HTMLElement>('.q-more')!;
  const said = form.querySelector<HTMLElement>('.q-said')!;
  const words = form.querySelector<HTMLInputElement>('#q-words')!;
  const quote = form.querySelector<HTMLInputElement>('[name=quote]')!;
  const send = form.querySelector<HTMLButtonElement>('[type=submit]')!;
  const helping = () => new FormData(form).get('helping') as string | null;
  form.addEventListener('change', () => {
    if (!helping()) return;
    more.hidden = false;
    more.querySelector('label')!.textContent = helping() === 'Yes' ? 'What helped most? (optional)' : 'What’s missing? (optional)';
    // Only kind words are worth showing, and only with a yes.
    form.querySelector<HTMLElement>('.q-quote')!.hidden = helping() !== 'Yes';
  });
  form.querySelector('[data-no]')!.addEventListener('click', () => {
    setAskedFeedback(MOST);
    box.innerHTML = '';
    document.querySelector<HTMLElement>('#track button, #track a')?.focus();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const answer = helping();
    if (!answer || send.disabled) return;
    send.disabled = true;
    said.textContent = 'Sending…';
    try {
      await postForm(action, {
        about: 'Quick question',
        helping: answer,
        message: words.value.trim(),
        'may be shown on the site': answer === 'Yes' && quote.checked ? 'Yes, without a name' : 'No',
        _honey: '',
        _subject: `ApplyPilot quick feedback: ${answer}`,
        _captcha: 'false',
        _template: 'table',
      });
      setAskedFeedback(MOST);
      box.innerHTML = '<p class="small" role="status" tabindex="-1">✓ Sent. Thank you!</p>';
      box.querySelector('p')!.focus();
    } catch {
      send.disabled = false;
      said.innerHTML = `That didn’t send. Try again, or <a href="${esc(base)}feedback/">use the feedback form</a>.`;
    }
  });
}
