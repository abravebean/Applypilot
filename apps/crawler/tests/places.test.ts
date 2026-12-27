import { describe, expect, it } from 'vitest';
import { countryOf, fieldOf, levelOf, settleWorkplace, statesIn, workplaceFrom } from '../src/classify.ts';

// Location strings the way boards write them. Add a row whenever a job lands in the wrong state or country.
const PLACES: Array<[string, string, ReturnType<typeof countryOf>]> = [
  // One state's name inside another place's name.
  ['Charleston, West Virginia', 'WV', 'us'],
  // A country's code that is also a state's, after a region of that country.
  ['Vadodara, GJ, IN', '', 'intl'],
  ['Neumunster, Schleswig-Holstein, DE', '', 'intl'],
  ['Wertheim, Baden-Württemberg, DE', '', 'intl'],
  ['Chennai, TN', '', 'intl'],
  ['Bilu, North District, IL', '', 'intl'],
  ['Charlottetown, PE, CA', '', 'intl'],
  ['Chicago, Loop District, IL', 'IL', 'us'],
  ['Warsaw, IN', 'IN', 'us'],
  ['Wilmington, New Castle, DE', 'DE', 'us'],
  // Another country's own letters and names.
  ['Várzea Grande, MT, Brazil', '', 'intl'],
  ['Tijuana, Baja California', '', 'intl'],
  ['Whitehorse, YT', '', 'intl'],
  ['Lachine, Qc', '', 'intl'],
  ['Montague, Prince Edward Island', '', 'intl'],
  ['BE, Izegem - Skyline', '', 'intl'],
  ['Boqueron, Guantanamo, CUB', '', 'intl'],
  ['New Kingston, 15 Trinidad Terrace, JAM', '', 'intl'],
  ['Whanganui', '', 'intl'],
  // Islands of the US.
  ['Dededo, GU', '', 'us'],
  ['Frederiksted, VI', '', 'us'],
  ['Saipan', '', 'us'],
  ['Saint Louis', 'MO', 'us'],
  ['Bronx', 'NY', 'us'],
  ['Remote - MX', '', 'intl'],
  ['Remote - CA', 'CA', 'us'],
  ['Waltham Forest', '', 'unknown'],
  ['Waltham', 'MA', 'us'],
  ['West Virginia; Virginia', 'VA WV', 'us'],
  ['Kansas City, MO', 'MO', 'us'],
  ['Kansas City, Missouri', 'MO', 'us'],
  ['Kansas City, Kansas', 'KS', 'us'],
  ['Kansas City, KS', 'KS', 'us'],
  ['Washington, PA', 'PA', 'us'],
  ['Delaware, OH', 'OH', 'us'],
  ['Nevada, MO', 'MO', 'us'],
  ['California, MD', 'MD', 'us'],
  ['Wyoming, MI', 'MI', 'us'],
  ['Indiana, PA', 'PA', 'us'],
  ['Virginia Beach, VA', 'VA', 'us'],
  ['New York, NY', 'NY', 'us'],
  ['New York, New York, United States', 'NY', 'us'],
  ['Texas, California, New York', 'CA NY TX', 'us'],
  ['New York, NJ, CT', 'CT NJ NY', 'us'],
  // Washington the city.
  ['Washington, D.C.', 'DC', 'us'],
  ['Washington DC', 'DC', 'us'],
  ['Washington, District of Columbia', 'DC', 'us'],
  ['Seattle, Washington', 'WA', 'us'],
  // Codes without the comma.
  ['Austin TX', 'TX', 'us'],
  ['Austin TX 78701', 'TX', 'us'],
  ['US-CA-Menlo Park', 'CA', 'us'],
  ['US, TX, Austin', 'TX', 'us'],
  ['CA-San Diego', 'CA', 'us'],
  ['TX', 'TX', 'us'],
  ['New York, NY/NJ', 'NJ NY', 'us'],
  // Big cities that boards write with no state.
  ['San Francisco', 'CA', 'us'],
  ['San Francisco Bay Area', 'CA', 'us'],
  ['NYC', 'NY', 'us'],
  ['Hybrid - Chicago', 'IL', 'us'],
  ['Seattle or Remote', 'WA', 'us'],
  // US places that share a foreign city's name.
  ['Dublin, OH', 'OH', 'us'],
  ['Vancouver, WA', 'WA', 'us'],
  ['Peru, IN', 'IN', 'us'],
  ['Warsaw, IN', 'IN', 'us'],
  ['Berlin, CT', 'CT', 'us'],
  ['Ontario, CA', 'CA', 'us'],
  ['Panama City, FL', 'FL', 'us'],
  ['Atlanta, Georgia', 'GA', 'us'],
  ['Wilmington, DE', 'DE', 'us'],
  ['Denver, CO', 'CO', 'us'],
  ['Little Rock, AR', 'AR', 'us'],
  // A country code that is also a state code.
  ['Bangalore, IN', '', 'intl'],
  ['Bengaluru, Karnataka, IN', '', 'intl'],
  ['Hyderabad, TS, IN', '', 'intl'],
  ['Berlin, DE', '', 'intl'],
  ['München, DE', '', 'intl'],
  ['Tel Aviv, IL', '', 'intl'],
  ['Toronto, CA', '', 'intl'],
  ['Toronto, ON, CA', '', 'intl'],
  ['Bogotá, CO', '', 'intl'],
  ['Buenos Aires, AR', '', 'intl'],
  ['Casablanca, MA', '', 'intl'],
  ['Jakarta, ID', '', 'intl'],
  ['Tbilisi, Georgia', '', 'intl'],
  ['Mississauga, ON', '', 'intl'],
  ['Calgary, AB', '', 'intl'],
  ['San José, Costa Rica', '', 'intl'],
  ['São Paulo', '', 'intl'],
  ['Athens, Greece', '', 'intl'],
  // Seen in the saved crawl.
  ['Remote (IN)', '', 'intl'],
  ['Remote (CA)', '', 'intl'],
  ['Remote (GB)', '', 'intl'],
  ['Remote (US)', '', 'us'],
  ['Remote (United States)', '', 'us'],
  ['Remote (TX)', 'TX', 'us'],
  ['Remote (Deutschland)', '', 'intl'],
  ['Remote (European Union)', '', 'intl'],
  ['Rotterdam, Zuid-Holland, Nederland', '', 'intl'],
  ['Wien, Österreich', '', 'intl'],
  ['Dublin, IE', '', 'intl'],
  ['Remote (MX)', '', 'intl'],
  ['Saskatoon, Saskatchewan', '', 'intl'],
  ['Cape Town, Western Cape', '', 'intl'],
  ['San Jose', 'CA', 'us'],
  ['Tampa', 'FL', 'us'],
  ['Bellevue, NE', 'NE', 'us'],
  ['Jacksonville, NC', 'NC', 'us'],
  ['San Juan, Puerto Rico, United States', '', 'us'],
  ['Juncos, Puerto Rico', '', 'us'],
  ['Boise', 'ID', 'us'],
  ['Omaha, NE', 'NE', 'us'],
  ['Doha', '', 'intl'],
  ['Portland', '', 'unknown'],
  ['Malta, NY', 'NY', 'us'],
  // Cities written alone, from the Dec 23 crawl.
  ['Cork', '', 'intl'],
  ['Kfar Saba', '', 'intl'],
  ['Milano (hybrid)', '', 'intl'],
  ['Belgrade', '', 'intl'],
  ['Belgrade, MT', 'MT', 'us'],
  ['Nassau County', '', 'unknown'],
  ['Tempe', 'AZ', 'us'],
  ['Bethesda (hybrid)', 'MD', 'us'],
  ['Bethesda Dilworth', '', 'unknown'],
  // Two places in one string.
  ['Bangalore, IN; Austin, TX', 'TX', 'us'],
  // Words, not codes.
  ['Work in office or remote', '', 'unknown'],
  ['Remote OK', '', 'unknown'],
  ['Manhattan Beach, CA', 'CA', 'us'],
  ['Manhattan, KS', 'KS', 'us'],
  ['Based in LA', '', 'unknown'],
  ['Remote', '', 'unknown'],
  ['CA - Remote', '', 'unknown'],
];

describe('where the work is done, settled by the title or a plain sentence', () => {
  const T: Array<[title: string, text: string, was: 'remote' | 'hybrid' | 'onsite', is: string]> = [
    ['Senior Manager, Strategic Accounts (Hybrid)', '', 'onsite', 'hybrid'],
    ['Account Manager - Remote', '', 'onsite', 'remote'],
    ['Remote Sensing Engineer', '', 'onsite', 'onsite'],
    ['Engineer, Hybrid Cloud', '', 'onsite', 'onsite'],
    ['Hybrid Vehicle Technician', '', 'onsite', 'onsite'],
    ['AI Agent Engineer', 'Location: New York, NY - Hybrid: 3 days per week in office (M, T, Th)', 'onsite', 'hybrid'],
    ['Staff Engineer', 'This role requires 3 - 4 days per week in the office, with regular meetings.', 'onsite', 'hybrid'],
    ['Buyer', 'We work in our Dallas office two days a week.', 'onsite', 'hybrid'],
    ['Buyer', 'This role requires 5 days per week in the office.', 'onsite', 'onsite'],
    ['Hygienist', 'You will be in our dental office 4 days a week.', 'onsite', 'onsite'],
    ['Sr Phlebotomist', '****This is an onsite position in Hamilton, OH****', 'remote', 'onsite'],
    ['Inventory Specialist', 'This is a 100% onsite role at one of our data centers.', 'remote', 'onsite'],
    ['Recruiter', 'This is an on-site or fully remote role.', 'remote', 'remote'],
    ['Sales Manager', 'This is an on-site (Austin) or remote (anywhere in the US) role.', 'remote', 'remote'],
    ['Project Manager (Remote/Hybrid)', '', 'remote', 'remote'],
    ['Lead Recruiter', 'Hybrid work environment.', 'remote', 'remote'],
  ];
  it.each(T)('%s: %s (%s) → %s', (title, text, was, is) => expect(settleWorkplace(title, text, was)).toBe(is));
});

describe('drivers and cashiers a board calls hybrid', () => {
  it('are on-site unless the posting speaks of work from home', () => {
    expect(settleWorkplace('CDL Truck Driver - Residential', '', 'hybrid')).toBe('onsite');
    expect(settleWorkplace('Commercial Electrician', 'You wire new buildings.', 'hybrid')).toBe('onsite');
    expect(settleWorkplace('Cashier I', 'You run a register in the cafeteria.', 'hybrid')).toBe('onsite');
    expect(settleWorkplace('Medical Assistant', 'Two days a week are virtual visits.', 'hybrid')).toBe('hybrid');
    expect(settleWorkplace('Driver Performance Specialist', 'Hybrid: Indianapolis and weekend events.', 'hybrid')).toBe('hybrid');
    expect(settleWorkplace('Truck Driver Recruiter', '', 'hybrid')).toBe('hybrid');
    expect(settleWorkplace('Registered Nurse', '', 'hybrid')).toBe('hybrid');
    expect(settleWorkplace('Lead IC, Driver Development', '', 'hybrid')).toBe('hybrid');
  });
  it('"this hybrid position" on a driver means two kinds of work', () => {
    expect(settleWorkplace('CDL Driver Class A', 'This hybrid position involves 40% driving and 60% warehouse work.', 'hybrid')).toBe('onsite');
    expect(settleWorkplace('Warehouse Associate', 'THIS IS NOT A REMOTE POSITION', 'hybrid')).toBe('onsite');
    expect(settleWorkplace('Dental Assistant', 'A hybrid schedule: Mondays are from home.', 'hybrid')).toBe('hybrid');
  });
  it.each([
    ['This role is fully on-site, 5 days a week, in Bolingbrook, IL. We offer remote work stipends to other teams.', 'onsite'],
    ['This is an onsite role based in our Boston office. Some teams have remote jobs.', 'onsite'],
    ['100% On-Site; remote work is not an option for this specific position. Other remote roles are listed on our site.', 'onsite'],
    ['This is an on-site and remote work role.', 'remote'], ['Remote work is not available outside the United States. This is a remote role.', 'remote'],
  ] as const)('a board says remote, the posting: %s', (text, want) => expect(settleWorkplace('Manager', text, 'remote')).toBe(want));
  it('"based at physical location and is not a remote position" is on-site', () =>
    expect(settleWorkplace('Diesel Mechanic', 'This position will be based at physical location and is not a remote position.', 'remote')).toBe('onsite'));
  it.each([
    'Location-based hybrid policy: Currently, we expect all staff to be in one of our offices at least 25% of the time.',
    'We operate as a hybrid workplace to ensure our people can create a work-life harmony that best fits them.',
    '(Hybrid)\nDescription\nAs a Business Analyst on our team, you will write.',
    'LOCATION\nHybrid in Palo Alto, California, United States.',
    'Job Title - Bridge Engineer\nJob Type – Hybrid',
    'Candidates must reside within 50 miles. Overtime may be required. Hybrid. Pay is by experience.',
    'This is a Full-Time Hybrid opportunity based in San Francisco',
  ])('a board that names no way of working, the posting: %s', (text) => {
    expect(settleWorkplace('Business Analyst', text, 'onsite')).toBe('hybrid');
    expect(settleWorkplace('Diesel Mechanic', text, 'onsite')).toBe('onsite');
  });
  it.each(['You will install hybrid systems.', 'We embrace a largely hybrid model for most roles.', 'Remote and hybrid career opportunities exist.', 'A rare hybrid practitioner.', 'A hybrid of assignments across teams.'])('no hybrid job: %s', (text) =>
    expect(settleWorkplace('Business Analyst', text, 'onsite')).toBe('onsite'));
});

describe('locations as boards write them', () => {
  it.each(PLACES)('%s → %s (%s)', (place, states, country) => {
    expect(statesIn(place).join(' ')).toBe(states);
    expect(countryOf([place])).toBe(country);
  });
});

describe('titles filed in the wrong place', () => {
  it.each([
    ['Software Engineering Interns', 'intern'],
    ['2027 Summer Internships', 'intern'],
    ['Engineering Co-ops', 'intern'],
    ['Lead Generation Specialist', 'mid'],
    ['Software Engineer, Lead Capture', 'mid'],
    ['Lead Software Engineer', 'lead'],
    ['Team Lead', 'lead'],
    ['Associate General Counsel', 'senior'],
    ['Associate Attorney', 'entry'],
    ['Internal Auditor', 'mid'],
  ] as const)('level: %s → %s', (title, want) => expect(levelOf(title)).toBe(want));

  it.each([
    ['Site Reliability Engineer', 'software'],
    ['Reliability Engineer', 'engineering'],
    ['Solutions Architect', 'software'],
    ['Cloud Architect', 'software'],
    ['Landscape Architect', 'engineering'],
    ['React Native Engineer', 'software'],
    ['Tax Software Engineer', 'software'],
    ['Medical Device Software Engineer', 'software'],
    ['Machine Learning Software Engineer', 'data'],
    ['Software Engineer in Test', 'qa'],
    ['Penetration Tester', 'security'],
    ['Data Entry Clerk', 'admin'],
    ['Data Entry Specialist', 'admin'],
    ['School Bus Driver', 'trades'],
    ['Test Prep Tutor', 'education'],
    ['Medical Device Sales Representative', 'sales'],
    ['Salesforce Administrator', 'it'],
    ['Social Worker', 'healthcare'],
    ['Speech Language Pathologist', 'healthcare'],
    ['Direct Support Professional', 'healthcare'],
    ['General Dentist', 'healthcare'],
    ['Licensed Mental Health Therapist', 'healthcare'],
    ['Automotive Technician', 'trades'],
    ['Material Handler', 'trades'],
    ['Roofing Sales Representative', 'sales'],
    ['Construction Superintendent', 'trades'],
    ['Team Member', 'hospitality'],
    ['Client Success Manager', 'support'],
    ['Implementation Specialist', 'support'],
    ['Demand Generation Manager', 'marketing'],
    ['Staffing Specialist', 'people'],
    ['Global Supply Manager', 'operations'],
    ['Real Estate Agent', 'sales'],
  ] as const)('field: %s → %s', (title, want) => expect(fieldOf(title)).toBe(want));
});

describe('postings that say a job is not remote', () => {
  it.each([
    ['This is not a remote position.', 'onsite'],
    ["This role isn't a remote role.", 'onsite'],
    ['Please note: this is not a hybrid or remote role.', 'onsite'],
    ['Remote work is not available for this job.', 'onsite'],
    ['This is a non-remote role.', 'onsite'],
    ['Virtual: This is not a virtual/remote position.', 'onsite'],
    ['This is a remote role. Travel is not required.', 'remote'],
    ['This is not a remote role; it is a hybrid position.', 'hybrid'],
    ['No experience needed. This is a remote role.', 'remote'],
  ] as const)('%s → %s', (text, want) => expect(workplaceFrom(['Austin, TX'], text, undefined)).toBe(want));
});

describe('titles that used to be filed under Other', () => {
  it.each([
    ['Case Manager', 'healthcare'], ['Personal Injury Case Manager', 'legal'], ['BCBA', 'healthcare'], ['Board Certified Behavior Analyst (BCBA) - Field Based', 'healthcare'], ['Behavior Analyst', 'healthcare'], ['Instructional Aide', 'education'],
    ['Shift Lead', 'hospitality'], ['Service Advisor', 'trades'], ['Head of Product', 'product'], ['Head of People', 'people'],
    ['Independent Property Field Adjuster', 'finance'], ['Paid Media Manager', 'marketing'], ['Entry Level Canvasser', 'sales'], ['Office Administrator', 'admin'],
  ])('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));
  it('never move a title another rule knows', () => {
    expect(fieldOf('Shift Lead, Warehouse')).toBe('trades');
    expect(fieldOf('Shift Supervisor - Security')).toBe('security');
    expect(fieldOf('General Application')).toBe('other');
    expect(fieldOf('Limited X-ray Machine Operator - Urgent Care')).toBe('healthcare');
    expect(fieldOf('Mid-Level PDR Technician (2nd Shift)')).toBe('trades');
    expect(fieldOf('Instructional Assistant')).toBe('education');
    expect(fieldOf('Production Support Engineer')).toBe('it');
    expect(fieldOf('Assembly Production Support Specialist')).toBe('support');
    expect(fieldOf('Trim & Upholstery Technician')).toBe('trades');
    expect(fieldOf('Tire & Battery Technician - Automotive')).toBe('trades');
    expect(fieldOf('Battery Test Engineer')).toBe('engineering');
    expect(fieldOf('Auto Care Center Coach')).toBe('trades');
    expect(fieldOf('Inside Sales Account Rep Analyst')).toBe('sales');
    expect(fieldOf('Meat Associate Team Leader (Assistant Department Manager)')).toBe('hospitality');
    expect(fieldOf('Senior Director - Client Development')).toBe('sales');
  });
});

describe('countries and regions boards write in fewer words', () => {
  it.each([
    'Paget, Bermuda', 'Georgetown, Guyana', 'Turks and Caicos Islands, Other, TCA', 'San Salvador, SLV', 'Yokohama-shi, JPN', '東京都中央区', 'Remote (Польща)', 'Etobicoke', 'Taguig City', 'Brighton, Brighton and Hove', 'Schiphol Airport',
  ])('%s is abroad', (place) => expect(countryOf([place])).toBe('intl'));
  it.each([
    'Midwest', 'Remote - SoCal', 'US_Remote', 'Remote-United-States', 'U.S Remote', 'Remote, Estados Unidos', 'New England', 'Nolensville, TN-AST', 'Bermuda Run, NC', 'Fiji Way, Marina del Rey, CA', 'Monaco, PA',
  ])('%s is in the US', (place) => expect(countryOf([place])).toBe('us'));
  it.each(['Bermuda Dunes', 'Lebanon', 'Remote', 'North America'])('%s is left open', (place) => expect(countryOf([place])).toBe('unknown'));
  it.each(['Bogota, NJ', 'Bogota, New Jersey, United States', 'Bogota, TN'])('%s is a town in the US', (place) => expect(countryOf([place])).toBe('us'));
  it.each(['Bogota', 'Bogota, Colombia', 'Bogota, DC, Colombia'])('%s is abroad', (place) => expect(countryOf([place])).toBe('intl'));
  it('Chennai is not in Tennessee', () => expect(statesIn('Chennai, TN-IND')).toEqual([]));

  it('the country written last wins over a state in a town\'s name', () => {
    for (const l of ['Puerto Rico de Gran Canaria, Spain', 'Canada - East Coast, Toronto, Canada', 'Virginia Water, Richmond upon Thames, United Kingdom', 'Milano (MI), Italia', 'Milano, MI', 'Sao Paulo ou Joinville, SP/SC', "T'bilisi, Georgia", 'Slough (GB)', 'Wrocław', 'Conakry, Guinea', 'Belém - PA', 'São Luís, MA']) expect([l, countryOf([l])]).toEqual([l, 'intl']);
    for (const l of ['Canada - United States', 'Puerto Rico', 'Lebanon, PA', 'Belmont, MA', 'New York, London, United Kingdom', 'Texas, United Kingdom', 'Wales, WI', 'Remote (US)', 'Boston, New England', 'Milan, MI', 'Greenville, SC', 'MI', 'SC']) expect([l, countryOf([l])]).toEqual([l, 'us']);
  });
});

describe("a region's letters, then a country's", () => {
  it.each(['Barcelona, CT, ES', 'Salzbergen, NDS, DE', 'Mannheim, BW, DE', 'Rozenburg, NH, NL', 'Welshpool, WA, AU', 'WA, AU', 'KA, IN', 'Cabo de Santo Agostinho, SC, BR', 'Bassendean, WA'])('%s is abroad', (place) => {
    expect(countryOf([place])).toBe('intl');
    expect(statesIn(place)).toEqual([]);
  });
  it.each(['Hartford, CT', 'Wilmington, New Castle, DE', 'Newark, DE', 'Gary, IN', 'NY, US, CA, IL, US', 'Seattle, WA, US', 'Dover, DE, US'])('%s is in the US', (place) => expect(countryOf([place])).toBe('us'));
});

describe('a place with a state in its name', () => {
  it.each([
    ['Missouri City, TX', 'TX'],
    ['Missouri City, Texas, United States', 'TX'],
    ['Michigan City, IN', 'IN'],
    ['Washington Court House, OH, United States', 'OH'],
    ['Port Washington, New York, United States', 'NY'],
    ['Delaware County, PA', 'PA'],
    ['123 Washington St, Boston, MA', 'MA'],
    ['Mississippi River, Missouri, United States', 'MO'],
    // Towns named after a state, beside their own state.
    ['Delaware, Ohio, United States', 'OH'],
    ['Wyoming, Michigan', 'MI'],
    ['Indiana, Pennsylvania', 'PA'],
    // Two states, and a state's own towns.
    ['Washington, Oregon', 'OR,WA'],
    ['Oregon City, OR', 'OR'],
    ['Virginia City, NV', 'NV'],
    ['Colorado Springs', 'CO'],
    ['Washington, DC', 'DC'],
    ['Seattle, Washington', 'WA'],
    // A data center is not the capital, and "OR" may be the word.
    ['Kenilworth, NJ - DC', 'NJ'],
    ['San Francisco, CA, OR Anywhere in the Continental U.S.', 'CA'],
    ['Portland, OR', 'OR'],
  ])('%s is in %s', (place, states) => expect(statesIn(place).join()).toBe(states));

  it('leaves a data center abroad abroad', () => expect(countryOf(['Falun, Sweden - DC'])).toBe('intl'));
});
