/**
 * Short notes a job seeker sends at three moments: asking someone they know for a referral (job page), following
 * up a week after applying, and thanking the interviewer (My jobs). Each is built only from the job's title,
 * company and link and the person's name. A line in [brackets] is theirs to fill in; nothing about them is made up.
 */
export const FOLLOW_UP_DAYS = 7;

export function daysSince(day: string, today: string): number {
  return Math.floor((Date.parse(today) - Date.parse(day)) / 86_400_000);
}

export function needsFollowUp(t: { state: string; day: string }, today: string): boolean {
  return t.state === 'applied' && daysSince(t.day, today) >= FOLLOW_UP_DAYS;
}

/** The note: their job title and company, the day they marked it applied, and their name when the site has it. */
export function followUpNote(job: { title: string; company: string }, appliedDay: string, name: string): string {
  const when = new Date(`${appliedDay}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  return [
    `Subject: Following up on my application for ${job.title}`,
    '',
    'Hello,',
    '',
    `I applied for the ${job.title} position at ${job.company} on ${when}, and I wanted to follow up. I am still interested in the role and would be glad to share anything else that would help.`,
    '',
    'Thank you for your time,',
    name.trim() || '[Your name]',
  ].join('\n');
}

const signed = (name: string) => name.trim() || '[Your name]';

/** After an interview: thanks, the job, and a prompt for the one detail only they know. */
export function thankYouNote(job: { title: string; company: string }, name: string): string {
  return [
    `Subject: Thank you for the ${job.title} interview`,
    '',
    'Hello,',
    '',
    `Thank you for taking the time to talk with me about the ${job.title} position at ${job.company}. I am still very interested in the role.`,
    '',
    '[Add one thing from the interview that you liked or learned.]',
    '',
    'Thank you again,',
    signed(name),
  ].join('\n');
}

/** Asking someone they know at the company to refer them, with the company's own posting when its link is safe to show. */
export function referralNote(job: { title: string; company: string; url?: string }, name: string): string {
  return [
    "Hi [their name], hope you're doing well!",
    '',
    `I saw ${job.company} is hiring a ${job.title} and I'm applying${job.url && /^https:\/\//i.test(job.url) ? `:\n${job.url}` : '.'}`,
    '',
    'I think my background is a good fit. Would you be comfortable referring me, or pointing me to the hiring manager? Happy to send my resume.',
    '',
    'Thanks either way!',
    signed(name),
  ].join('\n');
}
