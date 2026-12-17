/** "Follow up" on My jobs: a short note for jobs applied to a week or more ago, built only from what the person saved. */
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
