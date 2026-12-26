/**
 * Short notes a job seeker sends: to a recruiter or someone they know at the company (job page), following
 * up a week after applying, and thanking the interviewer (My jobs). Each is built only from the job's title,
 * company and link, the person's name and, for a recruiter, one line of their resume. A line in [brackets] is theirs to fill in; nothing about them is made up.
 */
export const FOLLOW_UP_DAYS = 7;

/**
 * Today where the person is. The page's own day is when the site was last built, up to half a day old (more if a build
 * fails), so "follow up today" can't wait for it. A clock set before the site was built is wrong: then the page's day it is.
 */
export function personsDay(built: string, now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const here = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  // Evening in America is already the next day where the site is built.
  return Date.parse(here) >= Date.parse(built) - 86_400_000 ? here : built;
}

export function daysSince(day: string, today: string): number {
  return Math.floor((Date.parse(today) - Date.parse(day)) / 86_400_000);
}

export function needsFollowUp(t: { state: string; day: string }, today: string): boolean {
  return t.state === 'applied' && daysSince(t.day, today) >= FOLLOW_UP_DAYS;
}

/** After a month without a reply the reminder stops, so old applications don't pile up in "To do now". */
export const FOLLOW_UP_UNTIL = 30;

interface Step {
  state: string;
  day: string;
  followed?: string;
  next?: string;
  /** At Interview: the day of the last step they finished, which is mostly the interview itself. */
  talked?: string;
}

const plusDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

/** An interview with no word after it: one question, this long after it. */
export const NEWS_DAYS = 10;

/** The day to count from: when the job moved to Interview, or the interview's own day once that step is done. */
const interviewDay = (t: Step): string => (t.talked && t.talked > t.day ? t.talked : t.day);

/**
 * The next thing to do for a job, and when: the date the person set, or else one follow-up a week after applying.
 * After an interview it is one question about news. Null when there is nothing to wait for (only saved, not selected, already followed up).
 */
export function nextStep(t: Step): { on: string; kind: 'next' | 'follow' | 'news' } | null {
  if (t.state === 'closed') return null;
  if (t.next) return { on: t.next, kind: 'next' };
  if (t.state === 'interview') {
    const from = interviewDay(t);
    return Number.isNaN(Date.parse(from)) || (t.followed && t.followed > from) ? null : { on: plusDays(from, NEWS_DAYS), kind: 'news' };
  }
  if (t.state !== 'applied' || t.followed || Number.isNaN(Date.parse(t.day))) return null;
  return { on: plusDays(t.day, FOLLOW_UP_DAYS), kind: 'follow' };
}

/** The next step when its day has come. */
export function dueStep(t: Step, today: string): ReturnType<typeof nextStep> {
  const step = nextStep(t);
  if (!step || step.on > today) return null;
  const from = step.kind === 'news' ? interviewDay(t) : t.day;
  return step.kind !== 'next' && daysSince(from, today) > FOLLOW_UP_UNTIL ? null : step;
}

/** The job once its due step is done. A date they set that comes a week or more after applying was the follow-up. */
export function stepDone<T extends Step>(t: T, today: string): T {
  if (t.state === 'interview') return t.next ? { ...t, next: undefined, talked: t.next } : { ...t, followed: today };
  return { ...t, next: undefined, ...(needsFollowUp(t, today) ? { followed: today } : {}) };
}

/** "Dec 5", with the year when it isn't this one. */
export function shortDay(day: string, today: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }), timeZone: 'UTC' });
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

/** Answering "we would like to interview you": yes, times that work, and what helps them prepare. */
export function inviteReply(job: { title: string; company: string }, name: string): string {
  return [
    `Subject: Re: ${job.title} interview`,
    '',
    'Hello,',
    '',
    `Thank you for the invitation. I would be glad to talk about the ${job.title} position at ${job.company}.`,
    '',
    'I am free at these times: [two or three days and times, with your time zone].',
    '',
    'Could you tell me who I will be meeting with, and how long to plan for?',
    '',
    'Thank you,',
    signed(name),
  ].join('\n');
}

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

/** Days after an interview with no word: thanks once more, and one question. */
export function newsNote(job: { title: string; company: string }, name: string): string {
  return [
    `Subject: ${job.title} interview: next steps`,
    '',
    'Hello,',
    '',
    `Thank you again for talking with me about the ${job.title} position at ${job.company}. Is there any news about the next steps?`,
    '',
    'I would be glad to answer any more questions.',
    '',
    'Thank you,',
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

/** To a recruiter they don't know: the job, one true line from their resume (`proofFor`), one easy question. */
export function recruiterNote(job: { title: string; company: string; url?: string }, name: string, proof: string | null, applied = false): string {
  return [
    'Hi [their name],',
    '',
    `${applied ? 'I applied' : "I'm applying"} for the ${job.title} job at ${job.company}${job.url && /^https:\/\//i.test(job.url) ? `:\n${job.url}` : '.'}`,
    '',
    proof ?? '[Add one thing you have done that fits this job.]',
    '',
    'Are you the right person to ask about it? If not, could you tell me who is?',
    '',
    'Thank you,',
    signed(name),
  ].join('\n');
}

/** Asking someone they worked with to be a reference, with the job so they know what to talk about. */
export function referenceNote(job: { title: string; company: string }, name: string): string {
  return [
    'Hi [their name],',
    '',
    `I'm interviewing for a ${job.title} job at ${job.company}. Would you be willing to be a reference for me?`,
    '',
    'It would help if you could speak to [something you did together].',
    '',
    'If yes, which phone number and email should I give them? If not, no problem at all.',
    '',
    'Thank you,',
    signed(name),
  ].join('\n');
}

/** Stepping out before an answer: polite, short, no reason owed. */
export function withdrawNote(job: { title: string; company: string }, name: string): string {
  return [
    `Subject: Withdrawing my application for ${job.title}`,
    '',
    'Hello,',
    '',
    `Please take me out of consideration for the ${job.title} position at ${job.company}. Thank you for your time, and I hope we can stay in touch.`,
    '',
    'Best wishes,',
    signed(name),
  ].join('\n');
}

/** What someone may want to say to an offer. Amounts and dates are theirs to fill in. */
export const OFFER_REPLIES = { time: 'Ask for time', pay: 'Ask for more pay', yes: 'Accept', no: 'Say no' } as const;
export type OfferReply = keyof typeof OFFER_REPLIES;

export function offerNote(kind: OfferReply, job: { title: string; company: string }, name: string): string {
  const body: Record<OfferReply, string[]> = {
    time: ['I would like to look it over with care. Could I give you my answer by [day]?', '', 'Could you also send me the offer in writing, with the pay, benefits and start date?'],
    pay: ['I would like to join you. Before I accept, is there room to bring the pay to [amount]?', '', '[Add one reason, such as your experience or another offer.]'],
    yes: ['I am happy to accept. As I understand it, the pay is [amount] and I start on [date].', '', 'Please let me know what you need from me before then.'],
    no: ['After thinking it over, I have decided not to take it. I enjoyed learning about your team and hope we can stay in touch.'],
  };
  return [`Subject: ${job.title} offer`, '', 'Hello,', '', `Thank you for offering me the ${job.title} position at ${job.company}.`, '', ...body[kind], '', 'Thank you,', signed(name)].join('\n');
}
