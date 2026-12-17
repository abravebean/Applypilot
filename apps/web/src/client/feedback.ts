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
