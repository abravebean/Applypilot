/**
 * What people call a job, and what employers call it. "Warehouse worker" is in few titles; "Warehouse Associate" and
 * "Order Selector" are the same work. A search for the everyday name finds both, the name as typed first. Only names for
 * the same job are listed: a nurse is not a caregiver. "@" marks a title that counts only among restaurant and hotel jobs:
 * a server there waits tables.
 */
const NAMES: Array<[said: string[], titles: string[]]> = [
  [['warehouse worker', 'warehouse work'], ['warehouse associate', 'warehouse operator', 'warehouse clerk', 'warehouse team', 'warehouse specialist', 'warehouse person', 'warehouseman', 'material handler', 'order picker', 'picker', 'order selector', 'package handler', 'fulfillment associate']],
  [['package handler', 'package handling', 'package sorter', 'parcel sorter'], ['package handler', 'package sorter', 'parcel', 'package handling', 'loader unloader', 'warehouse package', 'mail sorter', 'material handler']],
  [['factory worker', 'factory work'], ['production associate', 'production worker', 'production operator', 'production team', 'manufacturing associate', 'manufacturing operator', 'manufacturing technician', 'machine operator', 'assembler', 'assembly']],
  [['construction worker', 'construction work'], ['construction laborer', 'general laborer', 'construction labor', 'skilled laborer']],
  [['teacher aide', 'teachers aide', 'teacher s aide', 'teaching aide', 'teacher assistant', 'teaching assistant', 'classroom aide'], ['teacher aide', 'teacher s aide', 'teaching assistant', 'teacher assistant', 'assistant teacher', 'paraprofessional', 'paraeducator', 'instructional aide', 'instructional assistant', 'classroom assistant', 'educational aide']],
  [['art teacher'], ['art teacher', 'visual arts teacher', 'visual art teacher', 'art instructor', 'art music teacher', 'arts and crafts teacher']],
  [['personal assistant'], ['personal assistant', 'personal executive assistant', 'executive personal assistant']],
  [['vet tech', 'vet assistant', 'veterinary tech'], ['vet tech', 'vet assistant', 'veterinary tech', 'veterinary assistant', 'veterinary nurse', 'vet nurse']],
  [['ios developer', 'ios engineer'], ['ios developer', 'ios engineer', 'ios software engineer', 'mobile developer', 'mobile engineer', 'mobile software engineer']],
  [['android developer', 'android engineer'], ['android developer', 'android engineer', 'android software engineer', 'mobile developer', 'mobile engineer', 'mobile software engineer']],
  [['data entry clerk'], ['data entry']],
  [['realtor'], ['realtor', 'real estate agent', 'real estate sales', 'real estate salesperson']],
  // Spanish for a general laborer: word by word it found assistant general managers.
  [['ayudante general', 'ayudantes generales'], ['general laborer', 'general labor', 'general helper', 'construction laborer', 'laborer']],
  [['bank teller'], ['teller', 'universal banker']],
  [['security guard', 'guard'], ['security officer', 'security guard', 'protection officer']],
  [['truck driver', 'trucker', 'truck driving'], ['cdl', 'class a driver', 'tractor trailer', 'otr driver']],
  [['bus driver'], ['bus operator', 'school bus', 'motorcoach', 'transit operator']],
  [['delivery driver', 'dasher'], ['courier', 'route driver', 'delivery associate']],
  [['front desk', 'receptionist'], ['receptionist', 'front desk', 'front office']],
  [['hotel front desk', 'hotel receptionist', 'hotel clerk', 'front desk hotel'], ['@front desk', '@front office', '@receptionist', 'guest service agent', 'guest services agent', '@guest service', 'night auditor', 'hotel front']],
  [['office assistant', 'office clerk', 'secretary', 'office work'], ['administrative assistant', 'office assistant', 'office clerk', 'office administrator', 'office coordinator', 'secretary', 'admin assistant']],
  [['home health aide', 'caregiver', 'home care aide'], ['caregiver', 'home health aide', 'home care aide', 'personal care aide', 'personal care attendant', 'personal care assistant', 'direct support professional', 'hha']],
  [['nursing assistant', 'nurse aide', 'nurses aide', 'nurse assistant'], ['cna', 'nursing assistant', 'nurse aide', 'nurse assistant', 'patient care technician', 'patient care assistant']],
  [['house cleaner', 'house cleaning', 'maid', 'housekeeper'], ['housekeep', 'house cleaner', 'home cleaner', 'residential cleaner', 'room attendant']],
  [['janitor', 'custodian', 'cleaner', 'cleaning'], ['janitor', 'custodian', 'custodial', 'cleaner', 'porter ']],
  [['fast food'], ['@crew member', '@team member', 'restaurant team member', 'quick service', 'restaurant crew']],
  [['waiter', 'waitress'], ['@server', 'waitstaff', 'wait staff', 'food runner']],
  [['daycare', 'day care', 'child care', 'childcare'], ['daycare', 'day care', 'child care', 'childcare', 'preschool', 'early childhood', 'toddler', 'infant']],
  [['babysitter', 'babysitting', 'nanny'], ['babysit', 'nanny', 'nannies', 'child sitter', 'childcare provider', 'child care provider', 'mother s helper']],
  [['store clerk', 'sales clerk', 'store associate', 'retail associate', 'retail worker', 'shop assistant'], ['retail associate', 'retail sales', 'sales associate', 'store associate', 'store clerk', 'sales clerk', 'store team']],
  [['store manager', 'shop manager'], ['store manager', 'store director', 'store leader', 'retail manager']],
  [['stocker', 'stock clerk', 'stocking'], ['stocker', 'stock associate', 'stock clerk', 'stocking', 'stock team', 'overnight stock', 'night stock', 'grocery clerk']],
  [['call center'], ['contact center']],
  [['help desk', 'helpdesk', 'it support', 'tech support'], ['help desk', 'helpdesk', 'service desk', 'desktop support', 'it support', 'technical support']],
  [['web designer'], ['web designer', 'website designer']],
  [['web developer'], ['web developer', 'web engineer', 'front end developer', 'frontend developer', 'full stack developer']],
  [['software developer', 'programmer', 'coder'], ['software engineer', 'software developer', 'application developer']],
  [['software engineer'], ['software developer']],
  [['lab tech', 'lab technician', 'lab assistant'], ['laboratory technician', 'lab technician', 'laboratory assistant', 'lab assistant', 'laboratory assistant']],
  [['handyman'], ['handyman', 'handyperson', 'maintenance technician', 'maintenance worker']],
  [['landscaper', 'landscaping', 'lawn care', 'gardener'], ['landscap', 'groundskeep', 'grounds keeper', 'lawn care', 'gardener', 'grounds maintenance']],
  [['lawyer'], ['attorney', 'counsel ']],
  [['doctor'], ['physician']],
  [['mover'], ['mover', 'moving helper']],
  [['hairdresser', 'hair stylist', 'barber'], ['hair stylist', 'hairstylist', 'cosmetologist', 'barber', 'salon stylist']],
  [['esthetician', 'aesthetician'], ['esthetician', 'aesthetician', 'wax specialist']],
  [['butcher', 'meat cutter'], ['butcher ', 'meat cutter', 'meat clerk', 'meat associate', 'meat department']],
  [['event planner', 'event coordinator', 'events coordinator', 'wedding planner'], ['event planner', 'event coordinator', 'events coordinator', 'event manager', 'events manager', 'event specialist', 'events specialist', 'meeting planner', 'wedding planner']],
  [['game developer', 'game programmer', 'game designer'], ['game developer', 'game designer', 'game engineer', 'game programmer', 'gameplay', 'unity developer', 'unity engineer', 'unreal engineer']],
  [['software quality analyst', 'software quality assurance analyst', 'software qa analyst', 'software quality assurance', 'software qa', 'software quality', 'sqa analyst', 'sqa'],
    ['software quality', 'software qa', 'qa analyst', 'quality assurance analyst', 'qa tester', 'software tester', 'software test', 'qa engineer', 'quality assurance engineer', 'qa automation', 'test analyst', 'manual qa', 'sdet']],
  [['quality analyst', 'qa analyst', 'quality assurance analyst'], ['quality analyst', 'qa analyst', 'quality assurance analyst', 'software quality analyst', 'software qa analyst', 'qa test analyst', 'software test analyst']],
  [['qa tester', 'software tester', 'game tester'], ['qa tester', 'software tester', 'qa analyst', 'qa engineer', 'quality assurance analyst', 'quality assurance tester', 'test analyst', 'game tester', 'playtester']],
  [['prison guard', 'correctional officer', 'corrections officer'], ['correctional officer', 'corrections officer', 'detention officer', 'jailer']],
  [['police', 'cop'], ['police officer', 'deputy sheriff', 'patrol officer', 'state trooper']],
  [['car salesman', 'car sales', 'car salesperson'], ['automotive sales', 'auto sales', 'vehicle sales', 'car sales']],
];
const TITLES = new Map(NAMES.flatMap(([said, titles]) => said.map((s) => [s, titles] as const)));
const LONGEST = Math.max(...[...TITLES.keys()].map((k) => k.split(' ').length));

/** What titles call the job a search names in one or more words; undefined for any other words. */
export const titlesFor = (said: string): string[] | undefined => TITLES.get(said) ?? TITLES.get(said.replace(/s$/, ''));

/** Every other name for the job a title states, each matched from the start of a word: "Custodian" is a janitor, a cleaner, a day porter. */
export function otherNames(title: string): string[] {
  const t = ` ${title.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  const names = NAMES.map(([said, titles]) => [...said, ...titles.filter((x) => !x.startsWith('@'))]).filter((all) => all.some((n) => t.includes(` ${n}`)));
  return [...new Set(names.flat())];
}

/** A search's words with each everyday job name of several words as one: ["warehouse worker", "dallas"]. */
export function withNames(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    let n = Math.min(LONGEST, words.length - i);
    while (n > 1 && !titlesFor(words.slice(i, i + n).join(' '))) n--;
    const name = words.slice(i, i + n).join(' ');
    // "Warehouse workers" is "warehouse worker": titles are matched from the start of a word.
    out.push(n > 1 && !TITLES.has(name) ? name.replace(/s$/, '') : name);
    i += n;
  }
  return out;
}
