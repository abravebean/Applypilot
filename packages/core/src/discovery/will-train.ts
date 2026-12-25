/**
 * "Will train": the employer says it teaches the job. Only for jobs a beginner can take: a posting that offers a nurse
 * or an engineer "paid training" still wants a nurse or an engineer.
 */
const LEARNER = String.raw`(?:you|(?:the |a |an |any )?(?:right|qualified|motivated|ideal|good|great|willing|dedicated|eligible|successful|selected|inexperienced|entry[- ]level|new|perfect|driven|enthusiastic|reliable|hard[- ]?working|individuals?|candidates?|applicants?|persons?|people|someone|anyone|hires?|all|on[- ]the[- ]job|on[- ]site|if|as needed|in[- ]house|for (?:this|the|all|any)|with no))\b`;
/** The employer trains: "we will train you", "willing to train the right person", "no experience? We'll train!". */
const TRAINS = new RegExp(
  [
    String.raw`\b(?:we|company|employer|clinic|office|practice|team|store|restaurant|manager)(?:['’]ll| will| can| are willing to| is willing to| are happy to| gladly)? (?:gladly |happily |fully |also |even |provide and )?(?:train|teach) (?:${LEARNER})`,
    String.raw`\bwill (?:gladly |happily |fully )?train(?: ${LEARNER}|\s*(?:$|[.!,;)/*–—-]))`,
    String.raw`\bwilling to (?:fully )?train(?: ${LEARNER}|\s*(?:$|[.!,;:)/*–—-]))`,
    String.raw`\bwe(?:['’]ll| will) (?:teach|train|show) you\b`,
  ].join('|'),
  'gim',
);
/** The person does the training: "you will train new hires", "must be willing to train others". */
const YOU_TRAIN = /\b(?:you|you['’]ll|they|who|candidates?|incumbent|must|should|be|ability|able|this (?:role|position)|manager|supervisor|lead|responsib\w+|and|coach|mentor)\b[^.!?;•\n]{0,25}$/i;
const TRAINS_OTHERS = /^\W*(?:others?|staff|team|employees?|new (?:employees?|staff|team|hires|members|associates)|members|associates|customers?|clients?|users?|people (?:leaders|managers)|on(?!-| the job))\b/i;

/** What is offered: "paid training", "on-the-job training provided", "we provide all the training you need". */
const OFFERS = new RegExp(
  [
    String.raw`\b(?:paid|free) (?:(?:on[- ]the[- ]job|hands[- ]on|initial|full|job|orientation (?:and|&)|comprehensive|classroom|new[- ]hire|in[- ]house|on[- ]?site|certification|RBT|CNA|HHA|skills) )*training\b`,
    String.raw`\b(?:(?:on[- ]the[- ]job|hands[- ]on|full|complete|comprehensive|thorough|extensive|all|necessary|job|product|initial|in[- ]house|ongoing|on[- ]?site) )*training (?:is |will be |are )?(?:fully )?(?:provided|included|offered|available)\b`,
    String.raw`\bprovid(?:e|es|ing) (?:you with )?(?:(?:all|the|full|complete|comprehensive|paid|thorough|extensive|hands[- ]on|on[- ]the[- ]job|necessary|any|excellent|initial|job) )+training\b`,
    String.raw`\bon[- ]the[- ]job training\b(?=\s*(?:$|[.!,;)•]))`,
  ].join('|'),
  'gim',
);
/** The training is a requirement or the person's past: "completed on-the-job training", "6 months of on-the-job training". */
const PAST_TRAINING = /\b(?:complet\w+|requir\w+|must|months?|years?|weeks?|or equivalent|equivalent|combination|deliver\w*|conduct\w*|facilitat\w*|assist\w*|coordinat\w*|participat\w*|attend\w*|ensur\w*|staff|employees|successful\w*)\b[^.!?;•\n]{0,40}$/i;

/** Work that takes a license, a degree or a trade learned before, whatever training comes with the job. */
const TRAINED_ALREADY = /\b(?:senior|sr|lead|principal|staff|chief|head|director|vp|vice president|manager|supervisor|superintendent|foreman|experienced|master|journey\w*|certified|licensed|registered|RNs?|LPNs?|LVNs?|nurses?|N\.?P\.?|CRNA|physicians?|doctors?|M\.?D\.?|surgeons?|dentists?|hygienists?|pharmacists?|veterinarians?|therapists?|OTR?|COTA|PTA?|SLP|pathologists?|psych\w+|counselors?|clinicians?|LCSW|LMFT|LPC|BCBA|social workers?|attorneys?|lawyers?|paralegals?|engineers?|architects?|scientists?|developers?|accountants?|CPAs?|sonographers?|technologists?|paramedics?|EMTs?|teachers?|professors?|CDL(?:[- ]?A)?|pilots?|electricians?|plumbers?|welders?|machinists?|CNAs?|nursing assistants?|phlebotomists?|cosmetologists?|barbers?|stylists?|estheticians?)\b/i;
/** ...unless the title says it is for learners. */
const LEARNING = /\b(?:trainees?|apprentices?|entry[- ]level|no experience|will train|training provided|paid training|helpers?|aides?|in training|teacher(?:['’]?s)? (?:assistants?|aides?)|assistant teachers?)\b/i;
/** Trades and desks where "paid training" is a perk for people who already know the work, unless the posting waives experience. */
const SKILLED = /\b(?:technicians?|tech|mechanics?|installers?|operators?|specialists?|coordinators?|analysts?|representatives?|advisors?|closers?|consultants?|executives?|interns?|internship|inspectors?|estimators?|drivers?|foremen|programmers?|designers?|strategists?|bakers?|chefs?|butchers?|hvac|maintenance|\w*makers?)\b/i;
/** Work of those names that people start with no experience. */
const FIRST_STEPS = /\b(?:behaviou?r(?:al)?(?: health)? tech\w*|lube tech\w*|tire tech\w*|lawn tech\w*|residential tech\w*|customer (?:service|care)|guest service|retail|bus drivers?|swim)\b/i;
/** Experience asked for in words, with no number of years. */
const WANTS_EXPERIENCE = /\b(?:proven|demonstrated|extensive|significant|substantial|solid|strong|previous|prior|relevant|hands[- ]on|proficient) (?:[\w/&,-]+ ){0,4}experience\b(?![^.\n;•]{0,40}\b(?:preferred|a plus|not|helpful|desired|is a bonus|an asset|but|unnecessary|or willing\w*)\b)|\bexperience (?:is )?(?:a must|(?<!no experience )required|mandatory)\b/i;
const NO_EXPERIENCE = /\b(?:no|zero|without|0) (?:[\w/-]+ ){0,3}experience\b|\bexperience (?:is )?(?:not|isn['’]t|un)[ -]?(?:required|necessary|needed)|\bexperience\b[^.\n;•]{0,50}\b(?:not (?:required|necessary|needed)|helpful|a plus|preferred)\b/i;

const said = (text: string, re: RegExp, notBefore: RegExp, notAfter?: RegExp): boolean =>
  [...text.matchAll(re)].some((m) => {
    const before = /[^.!?;•\n]*$/.exec(text.slice(Math.max(0, m.index - 60), m.index))![0];
    return !notBefore.test(before) && !notAfter?.test(text.slice(m.index + m[0].length, m.index + m[0].length + 30));
  });
const EMPLOYER = /^(?:we|company|employer|clinic|office|practice|store|restaurant)\b/i;

export interface TrainFacts {
  yearsMin: number | null;
  /** The posting firmly asks for a college degree. */
  degree: boolean;
}
export function willTrain(title: string, text: string, { yearsMin, degree }: TrainFacts): boolean {
  if (!/\btrain|\bteach|\bshow you\b/i.test(`${title}\n${text}`) || degree || (yearsMin ?? 0) > 1) return false;
  if (TRAINED_ALREADY.test(title) && !LEARNING.test(title)) return false;
  if (/\bwill(?:ing to)? train\b|\btraining provided\b|\bpaid training\b/i.test(title)) return true;
  const trains = [...text.matchAll(TRAINS)].some((m) => {
    const before = /[^.!?;•\n]*$/.exec(text.slice(Math.max(0, m.index - 60), m.index))![0];
    return (EMPLOYER.test(m[0]) || !YOU_TRAIN.test(before)) && !TRAINS_OTHERS.test(/\btrain\b(.*)$/is.exec(m[0] + text.slice(m.index + m[0].length, m.index + m[0].length + 30))?.[1] ?? '');
  });
  if (trains) return true;
  if (yearsMin || !said(text, OFFERS, PAST_TRAINING)) return false;
  if (NO_EXPERIENCE.test(text)) return true;
  return !WANTS_EXPERIENCE.test(text) && (!SKILLED.test(title) || FIRST_STEPS.test(title) || LEARNING.test(title));
}
