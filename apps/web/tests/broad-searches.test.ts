/** Broad searches that found few of their jobs (Dec 28, 2026): titles hardly ever say "cybersecurity" or "hospitality". Titles are from the live list. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, facetCounts, jobsMatching, sortJobs, type Job } from '../src/shared.ts';

const today = '2026-12-28';
const job = (id: string, title: string, field: Job['field']): Job => ({
  id, title, company: 'Acme', location: 'Columbus, OH', moreLocations: 0, states: ['OH'], country: 'us', workplace: 'onsite',
  field, level: 'mid', pay: null, posted: today, skills: [], yearsMin: null, place: 'Columbus, OH', otherPlaces: [],
});
type Titles = Array<[Job['field'], string]>;
const all = (field: Job['field'], ...titles: string[]): Titles => titles.map((t) => [field, t]);
const found = (jobs: Job[], q: string) => jobsMatching(jobs, { ...DEFAULT_FILTERS, q }, today).map((j) => j.title);

const SEARCHES: Record<string, { finds: Titles; leaves: Titles }> = {
  accounting: {
    finds: all('finance', 'Staff Accountant', 'Full Charge Bookkeeper', 'Payroll Specialist', 'Accounts Payable Clerk', 'AR Specialist', 'Senior Tax Manager', 'Internal Auditor', 'Assistant Controller'),
    leaves: all('finance', 'Teller', 'Relationship Banker', 'Mortgage Loan Officer', 'Financial Advisor', 'Claims Representative', 'Home Energy Auditor', 'Physical Premium Auditor', 'Coding Auditor and Educator'),
  },
  engineering: {
    finds: all('engineering', 'Mechanical Engineer', 'Senior Electrical Engineer', 'Civil Engineer II', 'Structural Engineer (EIT)'),
    leaves: [...all('engineering', 'Construction Inspector', 'Survey Technician', 'CAD Technician'), ...all('software', 'Senior Software Engineer')],
  },
  retail: {
    finds: [...all('hospitality', 'Cashier', 'Assistant Store Manager', 'Overnight Stocker', 'Deli Clerk', 'Greeting Card Merchandiser', 'Key Holder'), ...all('sales', 'Sales Associate')],
    leaves: [...all('hospitality', 'Line Cook', 'Hair Stylist', 'Room Attendant', 'Personal Trainer', 'Hotel Front Desk Clerk'), ...all('sales', 'Outside Sales Representative')],
  },
  hospitality: {
    finds: all('hospitality', 'Line Cook', 'Bartender', 'Housekeeper', 'Front Desk Agent', 'Dishwasher', 'Banquet Server', 'Food Runner', 'Night Auditor'),
    leaves: all('hospitality', 'Store Manager', 'Grocery Stocker', 'Hair Stylist', 'Personal Trainer', 'Deli Clerk', 'Trash Valet'),
  },
  warehouse: {
    finds: [...all('trades', 'Forklift Operator', 'Material Handler', 'Order Selector', 'Package Handler', 'Reach Truck Operator', 'Shipping & Receiving Clerk'), ...all('operations', 'Inventory Specialist', 'Fulfillment Associate')],
    leaves: [...all('trades', 'Diesel Mechanic', 'CDL-A Truck Driver', 'Forklift Technician', 'Maintenance Technician', 'Front End Loader Operator'), ...all('operations', 'Property Manager')],
  },
  recruiting: {
    finds: all('people', 'Technical Recruiter', 'Talent Acquisition Specialist', 'GTM Sourcer', 'Staffing Coordinator'),
    leaves: all('people', 'Human Resources Generalist', 'Benefits Specialist', 'HR Business Partner', 'Donor Recruitment Representative'),
  },
  'customer service': {
    finds: all('support', 'Call Center Representative', 'Member Specialist', 'Customer Support Specialist', 'Customer Experience Associate'),
    leaves: all('support', 'Customer Success Manager', 'Technical Support Engineer', 'Implementation Manager'),
  },
  operations: {
    finds: all('operations', 'General Manager', 'Branch Manager', 'Dispatcher', 'Logistics Coordinator', 'Chief of Staff', 'Supply Chain Manager'),
    leaves: all('operations', 'Property Manager', 'Senior Buyer', 'Safety Coordinator', 'Sleep Specialty Consultant'),
  },
  cybersecurity: {
    finds: all('security', 'Cyber Security Analyst', 'Senior Security Engineer', 'SOC Analyst II', 'Penetration Tester', 'Information System Security Officer (ISSO)', 'GRC Analyst', 'Chief Information Security Officer'),
    leaves: all('security', 'Security Officer', 'Unarmed Security Guard', 'Police Officer', 'Corporate Security Officer', 'Transportation Security Officer', 'Loss Prevention Officer', 'Surveillance Investigator'),
  },
  design: {
    finds: all('design', 'Senior Art Director', 'UX Researcher', 'Graphic Artist'),
    leaves: [...all('design', 'Make Up Artist'), ...all('marketing', 'Copywriter')],
  },
  science: {
    finds: all('science', 'Lab Technician', 'Research Associate', 'Staff Geologist', 'Microbiologist'),
    leaves: [...all('science', 'Computer Lab Manager'), ...all('healthcare', 'Registered Nurse')],
  },
};

describe.each(Object.entries(SEARCHES))('a search for %s', (q, { finds, leaves }) => {
  const jobs = [...finds, ...leaves].map(([field, title], i) => job(String(i), title, field));
  const want = finds.map(([, title]) => title);
  it('finds that work and leaves the rest of the category', () => {
    for (const said of [q, `${q[0]!.toUpperCase()}${q.slice(1)} jobs`]) expect(found(jobs, said)).toEqual(want);
    const counted = [...facetCounts(jobs, { ...DEFAULT_FILTERS, q }, today).fields.values()].reduce((a, b) => a + b, 0);
    expect(counted).toBe(want.length);
  });
  it('finds the same on a long list, which is sifted first', () => {
    const many = [...jobs, ...Array.from({ length: 6000 }, (_, i) => job(`x${i}`, 'Bus Driver', 'trades'))];
    expect(found(many, q)).toEqual(want);
  });
});

it('titles that say the word still come first', () => {
  const jobs = [job('a', 'Penetration Tester', 'security'), job('b', 'Cybersecurity Analyst', 'security')];
  const f = { ...DEFAULT_FILTERS, q: 'cybersecurity' };
  expect(sortJobs(jobsMatching(jobs, f, today), f, today).map((j) => j.id)).toEqual(['b', 'a']);
});
it('"cyber security" and "recruitment" are the same searches', () => {
  expect(found([job('a', 'Penetration Tester', 'security')], 'cyber security')).toHaveLength(1);
  expect(found([job('a', 'Technical Recruiter', 'people')], 'recruitment jobs')).toHaveLength(1);
});
it('a job named with such a word stays that job', () => {
  const jobs = [job('a', 'Accounting Clerk', 'finance'), job('b', 'Staff Accountant', 'finance'), job('c', 'Design Engineer', 'engineering'), job('d', 'Civil Engineer', 'engineering')];
  expect(found(jobs, 'accounting clerk')).toEqual(['Accounting Clerk']);
  expect(found(jobs, 'design engineer')).toEqual(['Design Engineer']);
});
