/**
 * Words in postings that stop people ("exempt", "PRN", "OTE"), each with what it means in a sentence or two. Only words
 * with one meaning in a posting are here: a wrong explanation is worse than none, so "PT", "PM" and "OPT" stay out.
 */
export interface JobWord {
  /** Matched as a whole word, capitals included unless the pattern says otherwise. */
  re: RegExp;
  means: string;
}

const w = (pattern: string, means: string, flags = 'u'): JobWord => ({ re: new RegExp(`(?<![\\p{L}\\p{N}$-])(?:${pattern})(?![\\p{L}\\p{N}]|-\\p{L})`, flags), means });
const any = (pattern: string, means: string) => w(pattern, means, 'iu');

export const JOB_WORDS: readonly JobWord[] = [
  // Pay and kind of job
  any('non[- ]?exempt', 'You get overtime pay, usually 1.5 times your rate after 40 hours in a week.'),
  w('(?:FLSA |[Ss]tatus: ?|[Cc]lassification: ?|[Ss]alaried[,/ -]+)(?:[Ee]xempt|EXEMPT)|Exempt(?= (?:position|role|status|employee))', 'Paid a salary with no overtime pay, even in weeks over 40 hours.'),
  any('W-?2(?= (?:employee|employment|position|role|contract|only|basis|job|hourly|status)s?)', 'Being an employee: taxes are taken out of each paycheck.'),
  any('1099(?! (?:reporting|forms?|preparation|filings?|processing))', 'Working for yourself, not as an employee. No taxes are taken out of the pay, so you set money aside for them.'),
  any('corp[- ]to[- ]corp', 'You are paid through a company of your own or another company, not as an employee.'),
  any('contract[- ]to[- ]hire|temp[- ]to[- ](?:hire|perm(?:anent)?)', 'You start as a temporary worker. The company may hire you for good later, but it is not promised.'),
  w('PRN', 'Work as needed: you are called in when they need you, with no set hours promised.'),
  any('per[- ]diem(?= (?:position|role|nurse|rn|basis|shift|staff|status|employee|job|schedule|opportunit))', 'Work by the day, when needed, with no set hours promised.'),
  w('FTEs?', 'Full-time equivalent. 1.0 is full time; 0.5 is half of full-time hours.'),
  any('on[- ]target earnings', 'Base pay plus the commission you get if you meet your sales goal. The goal is not promised pay.'),
  w('OTE', 'On-target earnings: base pay plus the commission you get if you meet your sales goal. It is not promised pay.'),
  w('(?<=(?:[Pp]ay|PAY|[Ss]alary|[Rr]ate|[Cc]ompensation|\\$\\d|/ ?h(?:ou)?r)[^.;]{0,30})DOE', 'Depends on experience: more experience can mean higher pay.'),
  any('commensurate with (?:your )?(?:skills and )?experience', 'More experience can mean higher pay. You can ask for the range.'),
  any('shift differentials?', 'Extra pay for working evenings, nights or weekends.'),
  w('RSUs?', 'Shares of the company given to you over time, as part of your pay.'),
  any('at[- ]will(?= employ)', 'You can leave at any time, and the company can let you go at any time.'),
  any('sign[- ]on bonus', 'Extra money for joining. You often have to pay it back if you leave early.'),
  w('PTO', 'Paid time off: vacation and sick days you are paid for.'),
  // Hours
  any('(?:2nd|second) shift', 'Usually afternoon to late evening, such as 3 PM to 11 PM.'),
  any('(?:3rd|third) shift', 'Usually overnight, such as 11 PM to 7 AM.'),
  any('swing shift', 'Usually afternoon to late evening. At some places the hours change from week to week.'),
  any('rotating (?:shifts?|schedule)', 'Your work hours change, for example days one week and nights the next.'),
  any('split shifts?', 'Your work day is in two parts with a long break between.'),
  any('on[- ]call', 'Being reachable outside your normal hours, ready to come in or help if they call.'),
  // Rules and checks
  w('E-Verify', 'A government website employers use to check that a new hire may work in the US.'),
  w('I-9', 'The form every new hire in the US fills in to show they may work here.'),
  w('EOE|EEO', 'Equal opportunity employer: they say they don’t choose people by race, sex, age, religion or disability.'),
  w('MVR', 'Motor vehicle record: your driving history, which they check.'),
  w('TS/SCI', 'A top-level government security clearance.'),
  any('(?<!(?:UK|national|corrections|rehabilitation) )security clearance', 'Government approval to see secret information. In the US it usually takes citizenship and an employer who sponsors you.'),
  any('public trust(?= (?:clearance|position|background|investigation|level))', 'A government background check for sensitive jobs. It is not a secret-level clearance.'),
  any('visa sponsorship', 'When a company does the paperwork so someone from another country may work in the US.'),
  // How offices talk
  any('individual contributor', 'You do the work yourself and don’t manage other people.'),
  any('cross[- ]functional(?:ly)?', 'Working with people from other teams.'),
  any('stakeholders?', 'The people who care about the result, such as customers, managers or other teams.'),
  any('direct reports', 'People you manage.'),
  any('matrix(?:ed)? (?:organi[sz]ation|environment)', 'You may answer to more than one manager.'),
  w('KPIs?', 'Key performance indicators: the numbers used to tell how well the work is going.'),
  w('OKRs?', 'Goals a team sets, usually every few months, with numbers to check them.'),
  w('SLAs?', 'Service level agreement: a promise of how fast or how well the work gets done.'),
  w('SOPs?', 'Standard operating procedure: written steps for how a task is done.'),
  w('P&L', 'Profit and loss: what a business earns and spends. “Owning” it means you answer for both.'),
  w('RFPs?', 'Request for proposal: a company asks others to bid on a job.'),
  w('B2B', 'Selling to other businesses, not to shoppers.'),
  w('B2C', 'Selling straight to shoppers.'),
  any('cold[- ]call(?:s|ing)?', 'Phoning people who didn’t ask to be called, to sell something.'),
  any('book of business', 'The customers you already have and could bring or look after.'),
  any('quotas?(?=[ ,.;)]|$)', 'A sales number you are expected to reach.'),
  // Tools and tech
  w('CRM', 'The program a company keeps its customers and sales in, such as Salesforce.'),
  w('(?<!(?:CBT|OCD|DBT|ACT|[Ee]xposure)[^.]{0,40})ERP(?![^.]{0,40}(?:therap|OCD|CBT))', 'The program a company runs its orders, stock and money in, such as SAP.'),
  w('POS', 'Point of sale: the register or tablet where customers pay.'),
  w('SaaS', 'Software people pay to use online, usually by the month.'),
  w('CI/CD', 'Tools that test and release new code automatically.'),
  w('SDLC', 'The steps software goes through, from idea to release and upkeep.'),
  w('UAT', 'User acceptance testing: the people who will use a program try it before release.'),
  w('Scrum', 'A way for a team to work in short rounds of a few weeks, with a quick daily meeting.'),
  // Health care
  w('BLS(?= (?:cert|card|for|and|or|required|CPR|/)|[,;/)]|$)', 'Basic Life Support: a short CPR course with a card that lasts two years.'),
  w('ACLS', 'Advanced Cardiovascular Life Support: a course for heart emergencies. The card lasts two years.'),
  w('PALS', 'Pediatric Advanced Life Support: a course for emergencies with children. The card lasts two years.'),
  w('(?<!(?:AWS|Amazon|EMT|Responder)[ ,/(]{0,3})E[HM]R(?![ ,/)]{0,3}(?:or )?(?:EMT|cert|licen))', 'The computer system patient records are kept in, such as Epic.'),
  w('HIPAA', 'The US law that keeps patients’ health information private.'),
  w('PHI(?! (?:is|has|offers|Health)\\b)', 'Protected health information: patient details that must be kept private.'),
  w('ADLs?', 'Activities of daily living: help with bathing, dressing, eating and moving around.'),
  any('med[-/ ]surg', 'The hospital unit for adults who are ill or getting over surgery.'),
  // Trades, warehouses, plants
  w('PPE', 'Protective gear such as gloves, safety glasses and hard hats.'),
  w('OSHA', 'The US agency that sets safety rules at work.'),
  w('CDL', 'Commercial driver’s license, needed to drive large trucks and buses.'),
  w('DOT(?= (?:physical|medical|card|regulation|compliance|drug|exam|certif))', 'The US Department of Transportation, which sets rules for truck and bus drivers.'),
  w('LTL', 'Less than truckload: one truck carries smaller loads for several customers.'),
  w('GMP|cGMP', 'Good manufacturing practice: rules for making food and medicine safely.'),
  w('RF (?:scanners?|guns?|units?)', 'A handheld scanner used to find and count items in a warehouse.'),
  any('cycle counts?', 'Counting part of the stock often, so the numbers in the computer stay right.'),
  any('pallet jacks?', 'A hand or powered cart for lifting and moving loaded pallets.'),
  any('journeyman|journey[- ]level', 'A trade worker who finished an apprenticeship and can work without close supervision.'),
  // Money and offices
  w('GAAP', 'The standard US accounting rules.'),
  w('A/?P(?=[ /]+(?:and |& ?)?A/?R\\b)', 'Accounts payable: the bills a company has to pay.'),
  w('SOX', 'Sarbanes-Oxley: a US law on how public companies check their finances.'),
  w('KYC', 'Know your customer: checks a bank makes on who its customers are.'),
  w('AML(?!/AVL)', 'Anti-money laundering: checks that stop banks from moving criminals’ money.'),
  // Government
  w('GS(?=[ -]\\d)', 'General Schedule: the federal government’s pay grades, from 1 at the start to 15 at the top.'),
  w('WG(?=[ -]\\d)', 'The federal government’s pay grades for trade and labor jobs, paid by the hour.'),
  any('non-?appropriated funds?(?: \\(NAF\\))?', 'Paid from what the shops, gyms and clubs on a military base earn, not from taxes. Pay and benefits follow their own rules.'),
  any('specialized experience(?=[^.]{0,90}\\b(?:GS|grade|federal))', 'Past work close to this job’s duties, usually at the level just below it. Your resume has to show it in detail.'),
  any('time[- ]in[- ]grade', 'A rule for people who already work for the government. It doesn’t apply if you are new to it.'),
  w('EDRP|Education Debt Reduction Program', 'Help with paying back student loans, for some jobs at the VA. You apply for it, and it is not promised.'),
  any('direct[- ]hire authority', 'The agency may hire without ranking the applicants first, so it can go faster.'),
  w('[Ee]xcepted [Ss]ervice', 'Federal jobs an agency fills by its own hiring rules.'),
  w('Selective Service', 'The list for a possible military draft. Men born after 1959 have to be on it to get a federal job.'),
  w('(?<=Schedule: )Intermittent', 'You work when they need you, with no set hours promised.'),
  w('Title 32|T32', 'A National Guard job. Most ask you to be a member of the Guard.'),
];

/** A piece of posting text: plain, or a word to explain. */
export type Piece = string | { word: string; means: string };

/** Splits `text` at the words worth explaining. `used` carries over from piece to piece, so each is marked once a page. */
export function explainWords(text: string, used: Set<string>): Piece[] {
  const out: Piece[] = [];
  let rest = text;
  while (rest) {
    let first: { at: number; word: string; means: string } | null = null;
    for (const { re, means } of JOB_WORDS) {
      if (used.has(means)) continue;
      const m = re.exec(rest);
      if (m && (!first || m.index < first.at)) first = { at: m.index, word: m[0], means };
    }
    if (!first) break;
    used.add(first.means);
    if (first.at) out.push(rest.slice(0, first.at));
    out.push({ word: first.word, means: first.means });
    rest = rest.slice(first.at + first.word.length);
  }
  if (rest) out.push(rest);
  return out;
}
