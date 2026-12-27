/** The feedback page, also where "Report a wrong job" sends people when it can't send: names the job and the reason, so the person only adds details. */
import { postForm } from './post-form.ts';

const p = new URLSearchParams(location.search);
const id = (p.get('job') ?? '').replace(/[^0-9a-z]/g, '').slice(0, 20);
const REASONS: Record<string, string> = { scam: 'Looks like a scam', closed: 'The job is closed', pay: 'Wrong pay', place: 'Wrong place', other: 'Something else' };
if (id) {
  const about = document.querySelector<HTMLSelectElement>('#fb-about')!;
  about.value = 'A job listing';
  const msg = document.querySelector<HTMLTextAreaElement>('#fb-msg')!;
  msg.value = `Job: ${location.origin}/job/?id=${id}\nProblem: ${REASONS[p.get('reason') ?? ''] ?? REASONS['other']}\nDetails: `;
  msg.focus();
  msg.setSelectionRange(msg.value.length, msg.value.length);
}

// From a search that found nothing. After the #, so no server sees it until the person presses Send.
const search = new URLSearchParams(location.hash.slice(1)).get('search')?.trim().slice(0, 100);
if (search && !id) {
  const msg = document.querySelector<HTMLTextAreaElement>('#fb-msg')!;
  msg.value = `I searched for “${search}” and found no jobs.\nI was looking for: `;
  msg.focus();
  msg.setSelectionRange(msg.value.length, msg.value.length);
}

/**
 * Sending by email takes the service several seconds, so the person is thanked right away and the message goes in the
 * background; "Sent" shows only once the service says so. If that fails, the form is posted the plain way, as it is
 * without scripts, so no message is lost.
 */
const form = document.querySelector<HTMLFormElement>('form.feedback')!;
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const done = document.querySelector<HTMLElement>('#fb-done')!;
  const status = document.querySelector<HTMLElement>('#fb-status')!;
  const fields = Object.fromEntries([...new FormData(form)].filter(([k]) => k !== '_next'));
  form.hidden = true;
  done.hidden = false;
  done.focus();
  scrollTo(0, 0);
  postForm(form.action, fields)
    .then(() => {
      status.textContent = '✓ Sent.';
    })
    .catch(() => {
      status.textContent = 'Still sending…';
      form.submit();
    });
});
