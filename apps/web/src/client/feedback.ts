/** The feedback page, opened from "Report this job": names the job and the reason, so the person only adds details. */
const p = new URLSearchParams(location.search);
const id = (p.get('job') ?? '').replace(/[^0-9a-z]/g, '').slice(0, 20);
const REASONS: Record<string, string> = { scam: 'Looks like a scam', closed: 'The job is closed', pay: 'Wrong pay or details', other: 'Something else' };
if (id) {
  const about = document.querySelector<HTMLSelectElement>('#fb-about')!;
  about.value = 'A job listing';
  const msg = document.querySelector<HTMLTextAreaElement>('#fb-msg')!;
  msg.value = `Job: ${location.origin}/job/?id=${id}\nProblem: ${REASONS[p.get('reason') ?? ''] ?? REASONS['other']}\nDetails: `;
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
  const body = JSON.stringify(Object.fromEntries([...new FormData(form)].filter(([k]) => k !== '_next')));
  form.hidden = true;
  done.hidden = false;
  done.focus();
  scrollTo(0, 0);
  // keepalive: the message still goes if the person moves on to another page.
  fetch(form.action.replace('formsubmit.co/', 'formsubmit.co/ajax/'), { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body, keepalive: true })
    .then((r) => r.json())
    .then((r: { success?: unknown }) => {
      if (String(r.success) !== 'true') throw new Error('not sent');
      status.textContent = '✓ Sent.';
    })
    .catch(() => {
      status.textContent = 'Still sending…';
      form.submit();
    });
});
