/**
 * "Report a wrong job", on the job's own page: tap what is wrong, press Send. It goes by the same email service as the
 * feedback form, only when Send is pressed, and holds only the job, the reason and what the person typed.
 */
import { esc } from '../shared.ts';
import { postForm } from './post-form.ts';

const REASONS: Array<[id: string, label: string]> = [
  ['closed', 'It’s closed'],
  ['scam', 'Looks like a scam'],
  ['pay', 'Wrong pay'],
  ['place', 'Wrong place'],
  ['other', 'Something else'],
];

export const reportHtml = () => `<details class="report" id="report"><summary class="linkish">Report a wrong job</summary><form class="report-in" novalidate>
<fieldset><legend>What’s wrong?</legend><div class="g-taps">${REASONS.map(([id, label]) => `<label class="r-tap"><input type="radio" name="reason" value="${id}"><span>${label}</span></label>`).join('')}</div></fieldset>
<label class="sr" for="report-more">Details (optional)</label><input id="report-more" type="text" maxlength="500" autocomplete="off" placeholder="Details (optional)">
<button class="btn solid" type="submit">Send</button><p class="muted small">Sends only this job and what you put here.</p>
</form><p class="report-said small" role="status" tabindex="-1"></p></details>`;

export function setupReport(root: HTMLElement, job: { id: string; title: string; company: string; url: string }, base: string, action: string): void {
  const box = root.querySelector<HTMLDetailsElement>('#report')!;
  const form = box.querySelector('form')!;
  const said = box.querySelector<HTMLElement>('.report-said')!;
  const send = form.querySelector('button')!;
  // The line at the foot of the page opens the same box.
  root.querySelector('[data-report]')?.addEventListener('click', () => {
    box.open = true;
    box.scrollIntoView({ block: 'center' });
    box.querySelector('summary')!.focus({ preventScroll: true });
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (send.disabled) return;
    // Checked here, not by the browser: its own bubble looks and behaves differently in each one.
    const reason = new FormData(form).get('reason') as string | null;
    if (!reason) {
      said.textContent = 'Tap what’s wrong first.';
      form.querySelector<HTMLInputElement>('input[name=reason]')!.focus();
      return;
    }
    const problem = REASONS.find(([id]) => id === reason)?.[1] ?? reason;
    send.disabled = true;
    said.textContent = 'Sending…';
    try {
      await postForm(action, {
        about: 'Wrong job',
        problem,
        details: form.querySelector<HTMLInputElement>('#report-more')!.value.trim(),
        job: `${job.title} at ${job.company}`,
        page: `${location.origin}${base}job/?id=${encodeURIComponent(job.id)}`,
        posting: job.url,
        _honey: '',
        _subject: `ApplyPilot wrong job: ${problem}`,
        _captcha: 'false',
        _template: 'table',
      });
      form.hidden = true;
      said.textContent = '✓ Sent. Thanks, we’ll check it.';
      said.focus();
    } catch {
      send.disabled = false;
      said.innerHTML = `That didn’t send. Try again, or <a href="${esc(base)}feedback/?job=${encodeURIComponent(job.id)}&amp;reason=${encodeURIComponent(reason)}">use the feedback form</a>.`;
    }
  });
}
