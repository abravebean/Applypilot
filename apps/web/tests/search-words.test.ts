import { describe, expect, it } from 'vitest';
import { readNearMe, readPlain } from '../src/plain-search.ts';
import { bigEmployer } from '../src/elsewhere.ts';
import { EMPLOYER_SITES } from '@applypilot/crawler/src/employer-sites.ts';
import { DEFAULT_FILTERS, matches, nameKey, sortJobs, type Job } from '../src/shared.ts';

const TODAY = '2026-12-23';
const job = (title: string, o: Partial<Job> = {}): Job => ({
  id: title, title, company: 'Acme', location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite', field: 'other', level: 'mid',
  pay: null, posted: TODAY, skills: [], yearsMin: null, place: 'Dallas, TX', otherPlaces: [], firstSeen: TODAY, ...o,
});
const found = (q: string, titles: string[]) => {
  const f = { ...DEFAULT_FILTERS, q };
  return sortJobs(titles.map((t) => job(t)).filter((j) => matches(j, f, TODAY)), f, TODAY).map((j) => j.title);
};

describe('search words', () => {
  it('a short form is that word only', () => {
    expect(found('ux', ['Luxury Concierge', 'Linux Engineer', 'UX/UI Designer'])).toEqual(['UX/UI Designer']);
    expect(found('it', ['Item Planner', 'IT Support'])).toEqual(['IT Support']);
    expect(found('hr', ['Plant Operator $23/hr', 'Picker, $19 per hr', 'HR Generalist', 'Human Resources Lead'])).toEqual(['HR Generalist', 'Human Resources Lead']);
    expect(found('dev', ['DevOps Engineer', 'Web Developer', 'Nurse'])).toHaveLength(2);
  });

  it('other words match from their start, as they are typed; long ones inside a word too', () => {
    expect(found('dog', ['Datadog Engineer', 'Dog Walker'])).toEqual(['Dog Walker']);
    expect(found('mecha', ['Auto Mechanic', 'Nurse'])).toEqual(['Auto Mechanic']);
    expect(found('sitter', ['Babysitter', 'Nurse'])).toEqual(['Babysitter']);
  });

  it('the word itself comes before a part of a word, and before what it is short for', () => {
    expect(found('market', ['Marketing Lead', 'Market Manager'])).toEqual(['Market Manager', 'Marketing Lead']);
    expect(found('qa', ['Quality Manager', 'QA Engineer'])).toEqual(['QA Engineer', 'Quality Manager']);
  });

  it('the work in the plural finds titles in the singular, but words of their own stay as they are', () => {
    expect(found('nurses', ['Registered Nurse', 'Nurses', 'Nursery Hand'])).toHaveLength(2);
    expect(found('drivers', ['Delivery Driver', 'Driverless Car Engineer', 'CDL Drivers'])).toHaveLength(2);
    expect(found('registered nurses', ['Registered Nurse - ICU', 'Nurse Aide'])).toEqual(['Registered Nurse - ICU']);
    for (const [q, title] of [['electricians', 'Electrician'], ['internships', 'Internship, Marketing'], ['medical assistants', 'Medical Assistant'], ['managers', 'Store Manager'], ['cooks', 'Line Cook'], ['mechanics', 'Diesel Mechanic']] as const) expect(found(q, [title]), q).toEqual([title]);
    expect(found('sales', ['Sale Barn Hand', 'Sales Associate'])).toEqual(['Sales Associate']);
    expect(found('operations', ['Operation Clerk', 'Operations Lead'])).toEqual(['Operations Lead']);
  });

  it('a longer word that is other work is not the word', () => {
    expect(found('office', ['Security Officer', 'Office Manager'])).toEqual(['Office Manager']);
    expect(found('writer', ['Insurance Underwriter', 'Grant Writers'])).toEqual(['Grant Writers']);
    expect(found('mechanic', ['Mechanical Engineer', 'Diesel Mechanic', 'Mechanical Mechanic'])).toHaveLength(2);
    expect(found('intern', ['Internal Auditor', 'Marketing Internship', 'Intern'])).toEqual(['Intern', 'Marketing Internship']);
    expect(found('product manager', ['Production Manager', 'Product Manager'])).toEqual(['Product Manager']);
    expect(found('art', ['Artificial Intelligence Lead', 'Art Teacher', 'Makeup Artist'])).toEqual(['Art Teacher', 'Makeup Artist']);
    // Half a word typed so far still finds both.
    expect(found('offic', ['Security Officer', 'Office Manager'])).toHaveLength(2);
  });

  it('“spa”, “car wash” and “farm” don’t find Spanish, Washington or Farmington', () => {
    expect(found('spa', ['Spanish Teacher', 'Space Engineer', 'Spa Attendant'])).toEqual(['Spa Attendant']);
    expect(found('car wash', ['Care Aide, Washington', 'Car Wash Attendant', 'Carwash Washer'])).toEqual(['Car Wash Attendant', 'Carwash Washer']);
    expect(found('farm worker', ['Maintenance Worker, Farmington', 'Farm Worker'])).toEqual(['Farm Worker']);
  });

  it('titles that say the everyday name itself come before other names for the job', () => {
    expect(found('handyman', ['Maintenance Technician', 'Handyman'])).toEqual(['Handyman', 'Maintenance Technician']);
    expect(found('package handler', ['Material Handler', 'Package Handler'])).toEqual(['Package Handler', 'Material Handler']);
    expect(found('nanny', ['Dog & Pet Sitter', 'Nanny', 'Babysitter'])).toEqual(['Nanny', 'Babysitter']);
  });

  it('“government jobs”, “city jobs” and “county jobs” lead with those employers’ own jobs', () => {
    const jobs = ['City of Fort Wayne', 'The City of Fort Worth', 'Wayne County', 'St. Croix County', 'Davis County Government', 'State of Ohio', 'Ansible Government Solutions', 'Harrison County Hospital', 'YMCA of Central Stark County', 'City of Hope', 'ATC Oakland County', 'Hyundai of Union County', 'Travel Lane County', 'Navy Federal Credit Union'].map((company) => job(`Clerk ${company.length}`, { id: company, company }));
    const own = (q: string) => jobs.filter((j) => matches(j, { ...DEFAULT_FILTERS, q }, TODAY)).map((j) => j.company);
    expect(own('government jobs')).toEqual(['City of Fort Wayne', 'The City of Fort Worth', 'Wayne County', 'St. Croix County', 'Davis County Government', 'State of Ohio', 'Ansible Government Solutions']);
    const first = (q: string) => { const f = { ...DEFAULT_FILTERS, q }; return sortJobs([job('Government Affairs Director', { company: 'Banner' }), ...jobs].filter((j) => matches(j, f, TODAY)), f, TODAY).map((j) => j.company); };
    expect(first('government jobs').slice(-2).sort()).toEqual(['Ansible Government Solutions', 'Banner']);
    expect(first('county jobs').slice(0, 3).sort()).toEqual(['Davis County Government', 'St. Croix County', 'Wayne County']);
    expect(first('city jobs').slice(0, 2).sort()).toEqual(['City of Fort Wayne', 'The City of Fort Worth']);
    expect(bigEmployer('federal jobs', nameKey)?.url).toBe('https://www.usajobs.gov/');
    expect(bigEmployer('mail carrier', nameKey)?.name).toBe('USPS');
    expect(bigEmployer('federal sales director', nameKey)).toBeNull();
  });

  it('a word in the job’s own name comes before one in its team or place', () => {
    expect(found('office', ['Medical Assistant - Medina Office', 'Office Clerk'])).toEqual(['Office Clerk', 'Medical Assistant - Medina Office']);
  });

  it('a job name whose words are apart in the title comes last', () => {
    expect(found('nurse assistant', ['Nurse Practitioner or Physician Assistant', 'CNA', 'Certified Nurse Assistant'])).toEqual(['Certified Nurse Assistant', 'CNA', 'Nurse Practitioner or Physician Assistant']);
  });

  it('with a resume, the job searched for still leads, best match first', () => {
    const score = (j: Job) => ({ Bartender: 30, 'Lead Bartender': 40, Host: 95 })[j.title];
    const jobs = [job('Host', { skills: ['bartending'] }), job('Bartender'), job('Lead Bartender')];
    const f = { ...DEFAULT_FILTERS, q: 'bartender', sort: 'match' as const };
    expect(sortJobs(jobs.filter((j) => matches(j, f, TODAY)), f, TODAY, score).map((j) => j.title).slice(0, 2)).toEqual(['Lead Bartender', 'Bartender']);
  });

  it('small words don’t get in the way, and .net is not a network', () => {
    expect(found('nurse jobs in dallas', ['Nurse', 'Cook'])).toEqual(['Nurse']);
    expect(found('.net', ['Network Engineer', 'High Net Worth Advisor', '.NET Developer'])).toEqual(['.NET Developer']);
    expect(found('c++', ['C++ Engineer', 'Cook'])).toEqual(['C++ Engineer']);
    expect(found('node.js', ['Node.js Engineer', 'Cook'])).toEqual(['Node.js Engineer']);
  });

  it('an everyday job name finds what employers call it, the name as typed first', () => {
    const titles = ['Warehouse Associate', 'Order Selector', 'Warehouse Worker', 'Warehouse Manager', 'Teller - Full Time', 'Paraprofessional', 'School Counselor', 'Corporate Counsel', 'Security Officer', 'Security Engineer'];
    expect(found('warehouse worker', titles)[0]).toBe('Warehouse Worker');
    expect(found('warehouse workers', titles).sort()).toEqual(['Order Selector', 'Warehouse Associate', 'Warehouse Worker']);
    expect(found('warehouse worker jobs in Dallas', titles)).toHaveLength(3);
    expect(found('bank teller', titles)).toEqual(['Teller - Full Time']);
    expect(found("teacher's aide", titles)).toEqual(['Paraprofessional']);
    expect(found('lawyer', titles)).toEqual(['Corporate Counsel']);
    expect(found('security guard', titles)).toEqual(['Security Officer']);
    const f = { ...DEFAULT_FILTERS, q: 'waitress' };
    expect(matches(job('Server', { field: 'hospitality' }), f, TODAY)).toBe(true);
    expect(matches(job('Server Engineer', { field: 'software' }), f, TODAY)).toBe(false);
    // The words in another order still count, as before.
    expect(found('delivery driver', ['Driver, Home Delivery', 'Nurse'])).toEqual(['Driver, Home Delivery']);
    expect(found('warehouse', titles)).toHaveLength(3);
  });

  it('“no CDL” leaves out the jobs that ask for one, and keeps the ones that say so', () => {
    const f = { ...DEFAULT_FILTERS, q: 'driver no cdl' };
    const list = [job('Box Truck Driver'), job('CDL-A Truck Driver'), job('Route Driver', { skills: ['cdl class a'] }), job('Non-CDL Delivery Driver', { skills: ['cdl'] }), job('Cook')];
    const say = (q: string) => list.filter((j) => matches(j, { ...f, q }, TODAY)).map((j) => j.title);
    expect(say('driver no cdl')).toEqual(['Box Truck Driver', 'Non-CDL Delivery Driver']);
    expect(say('non-CDL driver')).toEqual(['Box Truck Driver', 'Non-CDL Delivery Driver']);
    expect(say('no cdl')).toEqual(['Box Truck Driver', 'Non-CDL Delivery Driver', 'Cook']);
    expect(say('cdl driver')).toContain('CDL-A Truck Driver');
    // Only the skill named right after "no": "no touch freight" is a kind of driving, not a driver with no freight.
    expect(found('driver no touch freight', ['No Touch Freight Driver', 'Driver'])).toEqual(['No Touch Freight Driver']);
  });

  it('“near me” is not looked for in the listings', () => {
    expect(found('warehouse jobs near me', ['Warehouse Associate', 'Medical Warehouse Lead', 'Merchandiser']).sort()).toEqual(['Medical Warehouse Lead', 'Warehouse Associate']);
    expect(readNearMe('part time warehouse jobs near me', [])).toEqual({ q: 'warehouse', kinds: ['part'] });
    expect(readNearMe('jobs near me', [])).toEqual({ q: '' });
    expect(readNearMe('nurse near Media, PA', [])).toBeNull();
  });

  it('package handlers and hotel front desks have their own titles', () => {
    expect(found('package handler', ['Parcel Sorter', 'Material Handler', 'Package Designer'])).toHaveLength(2);
    const f = { ...DEFAULT_FILTERS, q: 'hotel front desk' };
    expect(matches(job('Front Desk Agent', { field: 'hospitality' }), f, TODAY)).toBe(true);
    expect(matches(job('Dental Front Desk', { field: 'healthcare' }), f, TODAY)).toBe(false);
  });

  it('Spanish words find the English postings, and the words between them are not looked for', () => {
    const titles = ['Cashier', 'Janitor', 'House Cleaner', 'Registered Nurse', 'CDL Truck Driver', 'Software Engineer'];
    expect(found('cajera', titles)).toEqual(['Cashier']);
    expect(found('trabajo de limpieza', titles).sort()).toEqual(['House Cleaner', 'Janitor']);
    expect(found('Enfermería', titles)).toEqual(['Registered Nurse']);
    expect(found('chofer de camión en Dallas', titles)).toEqual(['CDL Truck Driver']);
    // A posting written in Spanish is found by its own words.
    expect(found('cajero', ['Cajero bilingüe', 'Cook'])).toEqual(['Cajero bilingüe']);
  });

  it.each([
    ['cuidado de niños', 'Child Care Worker', 'Dog Walker'], ['niñera', 'Nanny', 'Nurse'], ['ayudante de cocina', 'Prep Cook', 'Dental Assistant'], ['ayudante general', 'General Laborer', 'General Counsel'],
    ['camarera', 'Room Attendant', 'Parking Attendant'], ['cuidadora de ancianos', 'Caregiver', 'Career Coach'], ['techador', 'Roofer', 'Plumber'], ['lavandería', 'Laundry Attendant', 'Parking Attendant'],
    ['auxiliar de enfermería', 'Certified Nursing Assistant', 'Dental Assistant'], ['trabajos de noche', 'Night Shift Associate', 'Day Porter'], ['limpieza de casas', 'House Cleaner', 'Office Manager'], ['limpieza de oficinas', 'Office Cleaner', 'Office Manager'],
    ['operador de máquina', 'Machine Operator', 'Machine Learning Engineer'], ['mudanzas', 'Mover', 'Driver'], ['electricistas', 'Electrician', 'Electrical Engineer'], ['pintores', 'Painter', 'Printer'], ['limpiadora', 'Cleaner', 'Clerk'],
  ])('“%s” finds %s, not %s', (q, right, wrong) => expect(found(q, [right, wrong])).toEqual([right]));

  it('“ayudante general” is a general laborer before an assistant general manager', () => {
    expect(found('ayudante general', ['Assistant General Manager', 'General Laborer', 'Laborer'])[0]).toMatch(/Laborer/);
    expect(found('trabajo de ayudante general', ['Assistant General Manager', 'General Laborer'])[0]).toBe('General Laborer');
  });

  it('Spanish sentences become filters', () => {
    expect(readPlain('trabajo en casa', [])).toEqual({ q: '', workplaces: ['remote'] });
    const at = ['Dallas, TX', 'Houston, TX'];
    expect(readPlain('trabajo de limpieza medio tiempo en Dallas', at)).toEqual({ q: 'limpieza', kinds: ['part'], places: ['Dallas, TX'], within: 25 });
    expect(readPlain('cajero sin experiencia', at)).toEqual({ q: 'cajero', noExperience: true });
    expect(readPlain('chofer cerca de Houston', at)).toEqual({ q: 'chofer', places: ['Houston, TX'], within: 25 });
    expect(readPlain('empleos desde casa', at)).toEqual({ q: '', workplaces: ['remote'] });
    // English that happens to share a word is left alone.
    expect(readPlain('la nurse', at)).toBeNull();
    expect(readPlain('conductor', at)).toBeNull();
  });

  it('"high paying" offers a pay filter the person can change', () => {
    expect(readPlain('high paying sales jobs', [])).toMatchObject({ payMin: 100_000 });
  });
});

describe('searching for an employer', () => {
  const at = (company: string, title = 'Sales Associate', o: Partial<Job> = {}) => job(title, { id: `${company} ${title}`, company, ...o });
  const finds = (q: string, j: Job) => matches(j, { ...DEFAULT_FILTERS, q }, TODAY);

  it('is typed the way people type: no apostrophe, no dash, two words as one', () => {
    for (const [q, company] of [['macys', "Macy's"], ["macy's", 'Macy’s'], ['mcdonalds crew', "McDonald's Crew Stores"], ['sherwin williams', 'Sherwin-Williams'], ['wal mart', 'Walmart Inc.'], ['Joe and the Juice', 'Joe & the Juice'], ['morgan and morgan', 'Morgan & Morgan, P.A.'], ['h&m', 'H&M'], ['jobs at at&t', 'AT&T'], ['home depot careers', 'The Home Depot, Inc.'], ['working at click up', 'ClickUp']]) expect(finds(q!, at(company!)), q).toBe(true);
    // The letters of "H&M" are not two words that start half the listings.
    expect(finds('h&m', at('Harbor Medical', 'Host'))).toBe(false);
    expect(finds('womens', at('Oak Store', 'Women’s Shoes Associate'))).toBe(true);
  });

  it('puts its own jobs before the word in other titles, all of them, freshest first', () => {
    const own = Array.from({ length: 30 }, (_, i) => at('Target', `Stocker ${i}`, { posted: '2026-11-01' }));
    const other = at('Oak Agency', 'Target Marketing Manager', { posted: TODAY, pay: { min: 90_000, max: 99_000, period: 'year' } });
    const sorted = sortJobs([other, ...own], { ...DEFAULT_FILTERS, q: 'target jobs' }, TODAY);
    expect(sorted).toHaveLength(31);
    expect(sorted.at(-1)).toBe(other);
  });

  it('names an employer as the crawl does, or its jobs would sit beside "aren’t listed here"', () => {
    for (const { name } of Object.values(EMPLOYER_SITES)) expect([undefined, name.replace("'", '’')], name).toContain(bigEmployer(name, nameKey)?.name.replace("'", '’'));
  });

  it('knows the big employers whose jobs aren’t here, however they are typed', () => {
    const named = (q: string) => bigEmployer(q, nameKey)?.name;
    for (const [q, name] of [['walmart', 'Walmart'], ['jobs at Wal-Mart', 'Walmart'], ['walmart cashier', 'Walmart'], ['part time amazon warehouse', 'Amazon'], ['mcdonalds', 'McDonald’s'], ['home depot careers', 'The Home Depot'], ['lowe’s', 'Lowe’s'], ['chick fil a', 'Chick-fil-A'], ['t-mobile', 'T-Mobile'], ['target jobs', 'Target'], ['tj maxx', 'TJX: TJ Maxx, Marshalls, HomeGoods'], ['chase', 'JPMorganChase'], ['bank of america teller', 'Bank of America']]) expect(named(q!), q).toBe(name);
    // Words that are also a name mean the employer only on their own.
    for (const q of ['target marketing', 'apple picking', 'meta analysis', 'chase nurse', 'ups technician', 'nurse', '', '&']) expect(named(q), q).toBeUndefined();
  });

  it('a company named like a kind of work doesn’t push that work down', () => {
    const jobs = [at('Clerk', 'Account Executive', { posted: '2026-11-01' }), at('Oak Store', 'Night Clerk'), at('Elm Store', 'File Clerk')];
    expect(sortJobs(jobs, { ...DEFAULT_FILTERS, q: 'clerk' }, TODAY).at(-1)).toBe(jobs[0]);
  });

  it('a word for work is not the start of a town’s name', () => {
    const inTown = (title: string, place: string) => at('Oak Care', title, { location: place, place });
    expect(finds('chat support', inTown('Support Associate', 'Chattanooga, TN'))).toBe(false);
    expect(finds('chat support', inTown('Live Chat Support Agent', 'Dallas, TX'))).toBe(true);
    expect(finds('chat', at('Oak Care', 'Chatbot Developer'))).toBe(true);
    expect(finds('baker', inTown('Nurse', 'Bakersfield, CA'))).toBe(false);
    expect(finds('bakersfield', inTown('Nurse', 'Bakersfield, CA'))).toBe(true);
    expect(finds('truck driver', inTown('School Bus Driver', 'Truckee, CA'))).toBe(false);
  });

  it('a letter on its own is a whole word once more is typed', () => {
    expect(finds('t-mobile', at('Oak Care', 'Territory Manager, Mobile'))).toBe(false);
    expect(finds('t-mobile', at('T-Mobile'))).toBe(true);
    expect(finds('x ray', at('Oak Care', 'X-Ray Technician'))).toBe(true);
    expect(finds('nurse d', at('Oak Care', 'Nurse, Dialysis'))).toBe(true);
  });
});
