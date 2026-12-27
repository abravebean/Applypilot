import { describe, expect, it } from 'vitest';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { decodeIndex, encodeIndex, FLAG, offersIn, levelSaid, locationLabel, plainPay, whose, yearlyPay, wpOf } from '../src/shared.ts';
import { payOf, placesShown, toJob, toJobs, sanePay, yearsOf } from '../src/to-job.ts';

const raw = (i: number): IndexedJob =>
  ({
    id: `job${i}`, title: i % 2 ? `Registered Nurse ${i}` : `Software Engineer ${i}`, company: `Acme ${i % 7}`, board: 'greenhouse:acme', ats: 'greenhouse', url: 'https://boards.greenhouse.io/acme/jobs/1',
    locations: [i % 3 ? 'Dallas, TX' : 'Remote'], description: `Acme ${i % 7} is a leader.\nRequirements\n- ${i % 2 ? 'RN license and BLS' : 'Python and SQL'}\n- No visa sponsorship is available`, workplace: 'onsite', field: 'other', level: 'mid', pay: null, postedAt: '2026-12-01', firstSeen: '2026-12-01', lastSeen: '2026-12-20', yearsMin: null,
  }) as unknown as IndexedJob;

describe('reading postings for the build', () => {
  it('shared between workers, the jobs come back the same and in the same order', async () => {
    const raws = Array.from({ length: 2_500 }, (_, i) => raw(i)); // three batches, one short
    const alone = await toJobs(raws, '2026-12-20', 0);
    expect(alone.map((j) => j.id)).toEqual(raws.map((r) => r.id));
    expect(alone[1]).toEqual(toJob(raws[1]!, '2026-12-20'));
    expect(alone[0]!.skills).toEqual(expect.arrayContaining(['python', 'sql']));
    expect(await toJobs(raws, '2026-12-20', 2)).toEqual(alone);
  });
  it('a job that is not remote leads with its town; one whose own place is "Distributed" is remote', () => {
    const row = (locations: string[], workplace: string) => { const j = toJob({ ...raw(1), locations, workplace } as IndexedJob, '2026-12-20'); return [j.workplace, locationLabel(j)]; };
    // "Remote (United States) +1" stood on hybrid jobs in Dearborn and Columbia.
    expect(row(['Remote (United States)', 'Dearborn, MI, United States'], 'hybrid')).toEqual(['hybrid', 'Dearborn, MI +1']);
    expect(row(['Remote/Hybrid if local to Maryland', 'Columbia, MD'], 'hybrid')).toEqual(['hybrid', 'Columbia, MD +1']);
    // A remote job keeps "Remote" first: the town behind it is the office it is filed under.
    expect(row(['Remote - USA', 'San Francisco, CA'], 'remote')).toEqual(['remote', 'Remote (United States) +1']);
    // Greenhouse sends the job's own place first, so "Distributed" there says the job is remote, whatever office follows.
    expect(row(['Distributed', 'Atlanta, GA'], 'onsite')).toEqual(['remote', 'Remote +1']);
    expect(row(['Atlanta, GA', 'Distributed'], 'onsite')[0]).toBe('onsite');
  });
  it('a board that says on-site in a field of its own is believed; one that says nothing leaves it unstated', () => {
    const shown = (told?: 'onsite') => wpOf(toJob({ ...raw(1), locations: ['Denver, CO'], workplace: 'onsite', description: 'Keep our books.', ...(told ? { told } : {}) } as IndexedJob, '2026-12-20'));
    expect([shown('onsite'), shown()]).toEqual(['onsite', 'unstated']);
  });
  it('a title that says part-time or temporary is believed over the board’s default', () => {
    const flags = (title: string, description: string, workType: string | null = null) => toJob({ ...raw(1), title, description, workType } as IndexedJob, '2026-12-20').flags ?? 0;
    const has = (f: number, bit: number) => (f & bit) !== 0;
    const pt = flags('Part-Time Ophthalmic Technician', 'Job type: full-time\nThis position is eligible for a hiring incentive.');
    expect([has(pt, FLAG.partTime), has(pt, FLAG.fullTime)]).toEqual([true, false]);
    const field = flags('Medical Assistant - Part Time', 'Assist our doctors.', 'Full-Time');
    expect([has(field, FLAG.partTime), has(field, FLAG.fullTime)]).toEqual([true, false]);
    // No word in the title: the board's field stands, and a contract it names is kept beside a title's hours.
    expect(has(flags('Medical Assistant', 'Assist our doctors.', 'Full-Time'), FLAG.fullTime)).toBe(true);
    expect(has(flags('Part-Time Tutor', 'Help students.', 'Contract'), FLAG.contract)).toBe(true);
    expect(has(flags('Seasonal Truck Driver', 'Deliver propane to homes.'), FLAG.contract)).toBe(true);
    expect(has(flags('Avionics Technician - 1st Shift (Contract)', 'Repair avionics.'), FLAG.contract)).toBe(true);
    expect(has(flags('Contract Specialist', 'Write and review contracts.'), FLAG.contract)).toBe(false);
  });
  it('a title’s own city is said once, and is read when the posting names no other', () => {
    const job = (title: string, locations: string[], workplace = 'onsite') => {
      const j = toJob({ ...raw(1), title, locations, workplace } as IndexedJob, '2026-12-20');
      return [j.title, j.location, j.place, j.states.join()];
    };
    expect(job('Veterinarian - Dallas, TX', ['Dallas, TX'])).toEqual(['Veterinarian', 'Dallas, TX', 'Dallas, TX', 'TX']);
    expect(job('Veterinarian - Tulsa, OK', ['United States'])).toEqual(['Veterinarian', 'Tulsa, OK', 'Tulsa, OK', 'OK']);
    expect(job('Veterinarian - Tulsa, OK', ['Texas'])[1]).toBe('Texas'); // the two disagree: the board's own field stands
    // A remote job whose title names one town is done from a home there: "Remote (United States)" sent people everywhere to it.
    expect(job('Account Executive - Tulsa, OK', ['United States'], 'remote')).toEqual(['Account Executive', 'Tulsa, OK', 'Tulsa, OK', 'OK']);
    expect(job('Rep (Asheville, NC/Greenville, SC)', ['Remote (United States)'], 'remote').slice(2)).toEqual(['Asheville, NC', 'NC,SC']);
    expect(job('Sales Specialist - Chicago, IL', ['Illinois'], 'remote')[1]).toBe('Chicago, IL');
    expect(job('Account Executive - Tulsa, OK', ['Texas'], 'remote')[1]).toBe('Texas');
    expect(job('Event Specialist (Nashville, TN preferred)', ['United States'], 'remote')[2]).toBe('');
    const doctor = toJob({ ...raw(1), title: 'Primary Care Physician: Ownership Opportunity in Reno, NV', locations: ['United States - Remote'], workplace: 'remote', description: `${'You see your patients in your own practice. '.repeat(20)}We care for 425,000 patients nationwide.` } as IndexedJob, '2026-12-20');
    expect([doctor.workplace, doctor.location]).toEqual(['onsite', 'Reno, NV']);
    expect(job('Store Manager - Toledo, OH Store', ['Ohio'])[1]).toBe('Toledo, OH');
    expect(job('Store Manager - Toledo, OH Store', ['Texas'])[1]).toBe('Texas');
    expect(job('Veterinarian - Dallas, TX', ['Dallas, TX', 'Austin, TX'])[0]).toBe('Veterinarian - Dallas, TX');
    expect(job('Now Hiring in Tulsa, OK: Technician, We Train You', ['All of New York State'])[1]).toBe('Tulsa, OK');
  });
  it('an "Automation Engineer" works on machines, software or tests, and the text says which', () => {
    const field = (title: string, description: string) => toJob({ ...raw(1), title, description } as IndexedJob, '2026-12-20').field;
    expect(field('Senior Automation Engineer', 'You program PLCs and HMIs on the packaging line.')).toBe('engineering');
    expect(field('Automation Engineer', '')).toBe('engineering');
    expect(field('Automation Engineer', 'You bring AI into our enterprise systems.')).toBe('software');
    expect(field('Automation Engineer', 'You write automated tests with Playwright.')).toBe('qa');
    expect(field('QA Automation Engineer', 'You know PLCs.')).toBe('qa');
  });
  it('a day\u2019s pay is no hourly wage, and a bonus is no salary', () => {
    const pay = (title: string, description: string) => toJob({ ...raw(1), title, description, pay: null } as IndexedJob, '2026-12-20').pay;
    expect(pay('24 Hour Traveling CNA', 'Pay: $300 per hour')).toBeNull();
    expect(pay('CNA', 'Pay: $22 per hour')?.max).toBe(22);
    expect(pay('Psychiatrist', 'Salary: $20,000 - $25,000 per year')).toBeNull();
    expect(pay('Psychiatrist', 'Salary: $240,000 - $280,000 per year')?.max).toBe(280_000);
  });
  it('a school\u2019s name gets the town its text names', () => {
    const at = (locations: string[], description: string) => toJob({ ...raw(0), title: 'Teacher', locations, description } as IndexedJob, '2026-12-20');
    expect(at(['West Park Bilingual Academy'], 'Teach at our school in Cleveland, Ohio.')).toMatchObject({ location: 'West Park Bilingual Academy, Cleveland, OH', place: 'Cleveland, OH', states: ['OH'] });
    expect(at(['Various'], 'Teach at our school in Cleveland, Ohio.').location).toBe('Various');
    // Once left at "United States", when only a name was looked up in the text.
    expect(at(['United States'], 'Teach at our school in Cleveland, Ohio.')).toMatchObject({ location: 'Cleveland, OH', place: 'Cleveland, OH', states: ['OH'] });
    expect(at(['Ohio'], 'Teach at our school in Cleveland, Ohio.').location).toBe('Cleveland, OH');
    expect(at(['Carolina, PR, United States'], 'Teach at our school in Cleveland, Ohio.').place).not.toBe('Cleveland, OH');
    expect(at(['Texas'], 'Teach at our school in Cleveland, Ohio.').location).toBe('Texas');
  });
  it('keeps the pay of a posting cut short, where the pay line lost its heading', () => {
    const pay = { min: 17, max: 20, period: 'hour' as const };
    const cut = (end: string, start = 'We care for families') => payOf({ ats: 'greenhouse', title: 'Behavior Technician', description: `${start}…\n${end}`, pay });
    expect(cut('$17—$20 USD')).toEqual(pay);
    expect(cut('Sign-on bonuses and gift cards for our team members come to $17 or $20 for every friend you refer')).toBeNull();
    expect(cut('$17—$20 USD', 'Lunch worth $17')).toBeNull();
    expect(cut('We are committed to fair pay', 'Pay is $17 per hour -')).toEqual({ ...pay, max: 17 });
    expect(cut('We are committed to fair pay', 'The hourly pay range is $17 -')).toEqual(pay);
  });
  it('says when a lone amount is the most or the least a posting offers', () => {
    const flags = (description: string) => (toJob({ ...raw(1), title: 'Sales Associate', description } as IndexedJob, '2026-12-20').flags ?? 0) & (FLAG.payMost | FLAG.payLeast);
    expect(flags('Earn up to $100 per hour!')).toBe(FLAG.payMost);
    expect(flags('Pay starts at $22 per hour.')).toBe(FLAG.payLeast);
    expect(flags('Pay: $22 per hour.')).toBe(0);
  });
  it('reads pay with no dollar sign on a US job, and pay by the week, day or visit', () => {
    const pay = (description: string, locations = ['Austin, TX']) => toJob({ ...raw(1), title: 'Driver', pay: null, description, locations } as IndexedJob, '2026-12-20').pay;
    expect(pay('Compensation: 80k-100k')).toEqual({ min: 80_000, max: 100_000, period: 'year' });
    expect(pay('Compensation: 80k-100k', ['Toronto, Canada'])).toBeNull();
    expect(pay('Pay: $1,400 - $1,800 per week')).toEqual({ min: 1400, max: 1800, period: 'week' });
    expect(pay('Pay: $25 an hour, about $1,000 per week')).toEqual({ min: 25, max: 25, period: 'hour' });
    // The board's own pay field, and a training wage further down.
    expect(pay('Compensation: $1,200 - $1,500 per week\nTraining is paid at $20/hour.')).toEqual({ min: 1200, max: 1500, period: 'week' });
    expect(pay('Compensation: $75-$125 per visit\nVisits of an hour pay $75-$125/hour.')).toEqual({ min: 75, max: 125, period: 'visit' });
    expect(pay('Compensation: $900 - $1,000 per week\nThat is $25/hour.')).toEqual({ min: 25, max: 25, period: 'hour' });
    // A board that only knows hours, and a title that says otherwise.
    const titled = (title: string) => toJob({ ...raw(1), title, pay: null, description: 'Compensation: $65 per hour', locations: ['Austin, TX'] } as IndexedJob, '2026-12-20').pay?.period;
    expect([titled('Therapist Assistant $65.00 per visit'), titled('Therapist Assistant')]).toEqual(['visit', 'hour']);
  });
  it('keeps every way to be paid in the list file, and only years and hours for older readers', () => {
    for (const period of ['year', 'hour', 'week', 'month', 'day', 'visit', 'session', 'class'] as const) {
      const j = { ...toJob(raw(1) as IndexedJob, '2026-12-20'), pay: { min: 900, max: 950, period } };
      expect(decodeIndex(encodeIndex([j], '2026-12-20'))[0]!.pay).toEqual(j.pay);
      expect(plainPay(j).pay).toEqual(period === 'year' || period === 'hour' ? j.pay : null);
      expect(yearlyPay(j.pay)).toBe({ year: 950, hour: 950 * 2080, week: 950 * 52, month: 950 * 12 }[period as 'year'] ?? 0);
    }
  });
  it('marks a job that waits for a contract, pays only commission, or is for an independent contractor', () => {
    const flags = (description: string) => (toJob({ ...raw(1), title: 'Sales Associate', description } as IndexedJob, '2026-12-20').flags ?? 0) & (FLAG.ifWon | FLAG.commission | FLAG.notAllBase | FLAG.contract);
    expect(flags('This position is contingent upon contract award.')).toBe(FLAG.ifWon);
    expect(flags('Pay: 100% commission.')).toBe(FLAG.commission);
    expect(flags('Pay: $50,000 - $150,000 OTE')).toBe(FLAG.notAllBase);
    // Something to check before sharing details or money: marked for the list, said in full on the job page.
    const check = (description: string) => (toJob({ ...raw(1), title: 'Aide', description } as IndexedJob, '2026-12-20').flags ?? 0) & FLAG.checkFirst;
    expect(check('Applicants are responsible for the cost of their own background check.')).toBe(FLAG.checkFirst);
    expect(check('We pay for your background check and training.')).toBe(0);
    expect(flags('This is a 1099 independent contractor role.')).toBe(FLAG.contract);
    expect(flags('You support contract award. Base salary plus commission.')).toBe(0);
  });
  it('a painter a board calls remote works in the town, on the list and on the job’s page', () => {
    const painter = { ...raw(1), title: 'Professional Painter', locations: ['Tampa, Florida, United States', 'Remote (United States)'], workplace: 'remote' } as IndexedJob;
    const j = toJob(painter, '2026-12-20');
    expect([j.workplace, j.place, j.moreLocations]).toEqual(['onsite', 'Tampa, FL', 0]);
    expect(placesShown(painter)).toEqual([j.location]);
    const analyst = { ...painter, title: 'Data Analyst' };
    expect(toJob(analyst, '2026-12-20').workplace).toBe('remote');
    expect(placesShown(analyst)).toHaveLength(2);
  });
  it('a caregiver job a board calls remote is in the town its title ends with', () => {
    const at = (title: string, description = 'Help a client at home.') => ((j) => [j.workplace, j.place])(toJob({ ...raw(1), title, description, locations: ['Remote (United States)'], workplace: 'remote' } as IndexedJob, '2026-12-20'));
    expect(at('Certified Caregiver (CNA/HHA) | Oviedo')).toEqual(['onsite', 'Oviedo, FL']);
    expect(at('Certified Caregiver (CNA/HHA) | Greater Orlando')).toEqual(['onsite', 'Orlando, FL']);
    expect(at('Lead HVAC Technician (Salt Lake City, UT)')).toEqual(['onsite', 'Salt Lake City, UT']);
    expect(at('Caregiver')[0]).toBe('remote');
    expect(at('Caregiver Recruiter | Oviedo')[0]).toBe('remote');
  });
  it('"California City, California" on a remote job is the state, and the real town on a job in it', () => {
    const at = (workplace: string, ...locations: string[]) => toJob({ ...raw(1), title: 'Marketing Consultant', workplace, locations } as IndexedJob, '2026-12-20').location;
    expect(at('remote', 'California City, California, United States')).toBe('California, United States');
    expect(at('onsite', 'California City, California, United States')).toContain('California City');
    expect(at('remote', 'Kansas City, Kansas, United States')).toContain('Kansas City');
  });
  it('a community manager of apartments runs homes, one of an online community does marketing', () => {
    const field = (company: string, description: string) => toJob({ ...raw(1), title: 'Community Manager', company, description } as IndexedJob, '2026-12-20').field;
    expect(field('Avanti Residential', '')).toBe('operations');
    expect(field('NHE, Inc.', 'Lead leasing and care for residents.')).toBe('operations');
    expect(field('Pika', 'Grow our creators on Discord.')).toBe('marketing');
  });
  it('a posting that trains anyone asks for no years, whatever its standard form adds', () => {
    const years = (title: string, description: string) => toJob({ ...raw(1), title, description, yearsMin: null } as IndexedJob, '2026-12-20').yearsMin;
    expect(years('Home Health Aide', 'No experience? No problem! We will train you.\nRequirements:\n- Minimum one year work experience')).toBeNull();
    expect(years('No Experience Needed - Car Sales', 'Requirements:\n- 1 year of sales experience')).toBeNull();
    expect(years('Senior Analyst', 'No experience? No problem, we train.\nRequirements:\n- 6 years of experience')).toBe(6);
  });
  it('Remote is no second place where the posting rules it out', () => {
    const at = (description: string) => placesShown({ ...raw(1), title: 'Systems Administrator', company: 'Acme', workplace: 'onsite', description, locations: ['Reston, VA', 'Remote (United States)'] } as IndexedJob);
    expect(at('Location: Reston, VA (fully on-site, no remote option available)')).toEqual(['Reston, VA']);
    expect(at('ON-SITE, FIELD-BASED. THIS IS NOT A REMOTE POSITION.')).toEqual(['Reston, VA']);
    expect(at('You run our servers. Some teams work remotely.')).toEqual(['Reston, VA', 'Remote (United States)']);
    const by = (title: string, workplace: string, ...locations: string[]) => placesShown({ ...raw(1), title, company: 'Acme', workplace, description: 'Join our crew.', locations } as IndexedJob);
    expect(by('Professional Painter - Naples', 'onsite', 'Naples, FL', 'Remote (United States)')).toEqual(['Naples, FL']);
    expect(by('Journeyman Electrician', 'onsite', 'Rochester, NY', 'Remote US')).toEqual(['Rochester, NY']);
    expect(by('Data Analyst', 'hybrid', 'Austin, TX', 'Remote (United States)')).toHaveLength(2);
    expect(by('Professional Painter', 'onsite', 'Remote (United States)')).toEqual(['Remote (United States)']);
  });
  it("a department, a region or the office's own name is no second place", () => {
    const at = (company: string, workplace: string, ...locations: string[]) => placesShown({ ...raw(1), title: 'Data Analyst', company, workplace, locations } as IndexedJob);
    expect(at('The City of Fort Worth', 'onsite', 'Water/WW', 'City Hall')).toEqual(['Fort Worth, TX']);
    expect(at('The City of Fort Worth', 'onsite', 'Weatherford, TX')).toEqual(['Weatherford, TX']);
    expect(at('Acme ABA', 'onsite', 'All of New York State', 'Acme ABA')).toEqual(['All of New York State']);
    expect(at('Acme', 'onsite', 'New Jersey', 'Metro Corporate')).toEqual(['New Jersey']);
    expect(at('Acme', 'onsite', 'United States', 'Acme USA')).toEqual(['United States']);
    expect(at('Acme', 'onsite', 'United States', 'National Team')).toEqual(['United States']);
    expect(at('Acme', 'onsite', 'New Orleans, LA', 'Central')).toEqual(['New Orleans, LA']);
    expect(at('Acme', 'remote', 'Ohio City, Ohio, United States')).toEqual(['Ohio, United States']);
    // A town, or another country, stays.
    expect(at('Acme', 'onsite', 'New Jersey', 'Hoboken')).toHaveLength(2);
    expect(at('Acme', 'onsite', 'United States', 'Canada')).toHaveLength(2);
  });
  it('an address and the name of the office there are one place, and the row says the town', () => {
    const at = (...locations: string[]) => ({ ...raw(1), title: 'Data Analyst', workplace: 'onsite', locations }) as IndexedJob;
    const label = (...l: string[]) => locationLabel(toJob(at(...l), '2026-12-20'));
    expect(label('665 Clyde Avenue, Mountain View, CA, USA', 'Mountain View, CA')).toBe('Mountain View, CA');
    expect(label('Mountain View, CA', '665 Clyde Avenue, Mountain View, CA, USA')).toBe('Mountain View, CA');
    expect(label('7111 Pav Way, Prescott Valley, AZ 86314', 'Prescott Valley Branch')).toBe('Prescott Valley, AZ');
    expect(label('Austin, TX (Hybrid - 2 days in-office)', 'IDEOlogy Health')).toBe('Austin, TX');
    expect(label('8 N Plank Rd Newburgh, NY', '0202|Newburgh - NY - Dispensary')).toBe('Newburgh, NY');
    // The job's page keeps the address.
    expect(placesShown(at('665 Clyde Avenue, Mountain View, CA, USA', 'Mountain View, CA'))).toEqual(['665 Clyde Avenue, Mountain View, CA']);
    // The office, the state or the country a town is in, said again.
    for (const [first, second] of [['Denver, CO', 'HQ - US'], ['Dallas, TX', 'Dallas Division'], ['Folsom, CA', 'Folsom'], ['Tucson, AZ', 'Arizona'], ['Parsippany, NJ', 'US - NJ'], ['Orlando, FL', 'United States']]) expect(label(first!, second!)).toBe(first);
    expect(label('Hybrid', 'Austin, TX')).toBe('Austin, TX');
    const remote = (...locations: string[]) => locationLabel(toJob({ ...at(...locations), workplace: 'remote' } as IndexedJob, '2026-12-20'));
    expect(remote('United States', 'Remote (United States)')).toBe('Remote (United States)');
    expect(remote('Remote', 'Prolific Expert Network')).toBe('Remote');
    expect(remote('United States', 'Remote')).toBe('Remote (United States)');
    // Our own readers add "Remote (US)" behind the place a remote job names: that is no second place.
    const from = (ats: string, ...locations: string[]) => locationLabel(toJob({ ...at(...locations), ats, workplace: 'remote' } as IndexedJob, '2026-12-20'));
    expect(from('lever', 'New Jersey', 'Remote (US)')).toBe('New Jersey');
    expect(from('ashby', 'Remote, California, United States', 'Remote (United States)')).toBe('Remote (United States)');
    expect(from('greenhouse', 'Texas', 'Remote (US)')).toBe('Texas +1');
    expect(remote('Remote (United States)', 'Dearborn, MI')).toBe('Remote (United States) +1');
    expect(remote('New York, NY', 'United States')).toBe('New York, NY +1');
    expect(placesShown(at('0010-2471 Sterling Heights, MI', 'Sterling Heights, MI'))).toEqual(['Sterling Heights, MI']);
    // The town alone again, in capitals or read as another one ("Brooklyn"). A bare "Vancouver" may be the one in Canada, "Washington" the state.
    for (const [first, second] of [['Pecos, Texas, United States', 'PECOS'], ['Brooklyn Park, MN', 'Brooklyn Park'], ['Toronto, Ontario, Canada', 'Toronto']]) expect(placesShown(at(first!, second!)), second).toHaveLength(1);
    expect(placesShown(at('Vancouver, WA', 'Vancouver'))).toHaveLength(2);
    expect(placesShown(at('Washington, DC', 'Washington'))).toHaveLength(2);
    // Two places are two places.
    expect(label('Chicago, IL', 'Austin, TX')).toBe('Chicago, IL +1');
    expect(label('New York, NY', 'London')).toBe('New York, NY +1');
    expect(label('1 Main St, Dallas, TX 75201', '9 Elm St, Dallas, TX 75202')).toBe('Dallas, TX +1');
    expect(label('Arlington, VA', 'Woburn, MA', 'Arlington')).toBe('Arlington, VA +1');
  });
  it('pay follows today’s rules, not those of the night the posting was read', () => {
    const pay = (description: string, saved: IndexedJob['pay'], ats: IndexedJob['ats'] = 'greenhouse') => payOf({ ats, title: 'Clerk', description, pay: saved });
    const year = (min: number, max = min) => ({ min, max, period: 'year' as const });
    expect(pay('Pay Range $20—$25 USD', null)).toEqual({ min: 20, max: 25, period: 'hour' });
    expect(pay('The salary range is $196,000 to $245,000 CAD.', year(196_000))).toBeNull();
    expect(pay('You close deals of $100k to $500k.', year(100_000, 500_000))).toBeNull();
    expect(pay('Base is between $70,000 and $90,000/year.', year(70_000))).toEqual(year(70_000, 90_000));
    // Found past the part of a long posting that is saved, or given by the board as its own field: it stands.
    expect(pay('We are a friendly team.', year(80_000))).toEqual(year(80_000));
    expect(pay('Earn $25 an hour.', year(80_000), 'lever')).toEqual(year(80_000));
    expect(pay('', year(80_000))).toEqual(year(80_000));
    // Its own field was empty, or once unread: the text's own line counts.
    expect(pay('Compensation: $9 - $13 per base + tips', null, 'isolved')).toEqual({ min: 9, max: 13, period: 'hour' });
    // A slip of the finger in one line, and the range again below it.
    expect(pay('Compensation: $26-429 per hour\nThe pay range for this position is $26–$29 per hour.', null)).toEqual({ min: 26, max: 29, period: 'hour' });
    expect(pay('Compensation: $24,000 - $130,000 per year', null)).toEqual(year(24_000, 130_000));
  });
  it('a posting that can’t be read fails the build instead of losing jobs', async () => {
    const raws = [...Array.from({ length: 1_500 }, (_, i) => raw(i)), { ...raw(1), locations: null } as unknown as IndexedJob];
    await expect(toJobs(raws, '2026-12-20', 2)).rejects.toThrow();
  });
});

describe('pay worth showing', () => {
  const year = (min: number, max: number) => ({ min, max, period: 'year' as const });
  const hour = (min: number, max: number) => ({ min, max, period: 'hour' as const });
  it('leaves out slips and ranges that say nothing', () => {
    expect(sanePay(year(60_000, 960_000), 'healthcare')).toBeNull();
    expect(sanePay(year(50_000, 1_000_000), 'sales')).toBeNull();
    expect(sanePay(hour(19, 221), 'admin')).toBeNull();
    expect(sanePay(hour(475, 475), 'sales')).toBeNull();
    // One employer's range for every job it has, from support to engineers.
    expect(sanePay({ min: 49_996.8, max: 290_004, period: 'year' }, 'support')).toBeNull();
    expect(sanePay(hour(250, 250), 'trades')).toBeNull();
    expect(sanePay(year(750_000, 750_000), 'engineering')).toBeNull();
  });
  it('keeps high pay where it is real', () => {
    for (const [p, f] of [[hour(150, 250), 'healthcare'], [year(500_000, 850_000), 'science'], [year(400_000, 1_000_000), 'sales'], [hour(16, 40), 'hospitality'], [year(35_000, 150_000), 'sales'], [year(238_000, 561_000), 'education'], [hour(200, 350), 'support']] as const) expect(sanePay(p, f)).toEqual(p);
    expect(sanePay(null, 'sales')).toBeNull();
  });
});

describe('years of experience', () => {
  const years = (title: string, description: string, yearsMin: number | null) => yearsOf({ title, description, yearsMin } as IndexedJob);
  // The firm's own 15 years, not an intern's.
  expect(years('Legal Intern - Winter 2027', 'Requirements\n- 15 years of experience in the team you learn from', null)).toBeNull();
  expect(years('Internship Coordinator', 'Requirements\n- 5 years of experience', null)).toBe(5);
  it('are read again at each build, unless the text was cut or never read', () => {
    expect(years('Analyst', 'With over 15 years of proven success, we grow. You have 2 years of experience.', 15)).toBe(2);
    expect(years('Analyst', 'We help people…\nSponsorship is not offered', 6)).toBe(6);
    expect(years('Analyst', '', 3)).toBe(3);
  });
  it('an entry-level job listed with its higher rungs asks for none of theirs', () => {
    const both = '- Entry-level Technician: learn repairs\n- Experienced Technician (min 5 years of professional experience): heavy engine work';
    expect(years('Entry-level Auto Technician', both, 5)).toBeNull();
    expect(years('Auto Technician', both, 5)).toBe(5);
  });
});

describe('first jobs', () => {
  const at = (title: string, description: string) => toJob({ ...raw(1), title, description, yearsMin: null } as IndexedJob, '2026-12-20').level;
  it('are entry level unless the posting wants someone who did it before', () => {
    expect(at('Dishwasher - Columbus Chili\'s', 'Wash and clean tableware, pots and pans.')).toBe('entry');
    expect(at('Housekeeper', 'Clean guest rooms. Must have prior housekeeping experience.')).toBe('mid');
    expect(at('Cleaner', 'Previous janitorial/cleaning experience required')).toBe('mid');
    expect(at('Pharmacist', 'Fill prescriptions.')).toBe('mid');
    expect(at('Line Cook', '- Previous kitchen experience is a plus but not required.')).toBe('entry');
    expect(at('Registered Nurse', '- Previous experience is a plus but not required.')).toBe('mid');
    expect(at('Account Coordinator', 'This entry-level position supports the benefits team.')).toBe('entry');
  });
  it('are entry level when the posting says new graduates may apply, unless the title says more', () => {
    const at = (title: string) => toJob({ ...raw(1), title, description: '- New grads are welcome to apply!', yearsMin: null } as IndexedJob, '2026-12-20').level;
    expect(at('Certified Occupational Therapy Assistant')).toBe('entry');
    expect(at('Senior Physical Therapist')).toBe('senior');
  });
  it('are entry level when a year or two may come from internships, but not a second-step title', () => {
    const at = (title: string) => toJob({ ...raw(1), title, description: 'Requirements:\n- 1+ years of design experience (internships and student projects count)', yearsMin: 1 } as IndexedJob, '2026-12-20').level;
    expect(at('Mechanical Design Engineer')).toBe('entry');
    expect(at('Mechanical Design Engineer II')).toBe('mid');
  });
  it('are entry level when the employer picked that on its board, unless the title or the text asks for more', () => {
    const said = (title: string, yearsMin: number | null) => toJob({ ...raw(1), title, description: yearsMin ? `Requirements:\n- ${yearsMin} years of experience` : 'Join our team.', yearsMin, starter: true } as IndexedJob, '2026-12-20').level;
    expect(said('Lawn Care Technician', null)).toBe('entry');
    expect(said('Budget Coordinator', 1)).toBe('entry');
    expect(said('Payroll Administrator', 3)).toBe('mid');
    expect(said('Senior Accountant', null)).toBe('senior');
  });
  it('a level nobody stated is not claimed', () => {
    expect(levelSaid({ title: 'Pharmacist', level: 'mid', yearsMin: null })).toBe('');
    expect(levelSaid({ title: 'Pharmacist', level: 'mid', yearsMin: 2 })).toBe('Mid level');
    expect(levelSaid({ title: 'Software Engineer II', level: 'mid', yearsMin: null })).toBe('Mid level');
    expect(levelSaid({ title: 'Cashier', level: 'entry', yearsMin: null })).toBe('Entry level');
    for (const title of ['Technician 2', 'Machinist 2 - Nights', 'Nurse - Level 2']) expect(levelSaid({ title, level: 'mid', yearsMin: null }), title).toBe('Mid level');
    for (const title of ['Pre-K Teacher (1/2 day PM)', 'Grade 2 Teacher', 'Operator, Shift 2', 'Teacher (2 positions)']) expect(levelSaid({ title, level: 'mid', yearsMin: null }), title).toBe('');
  });
  it('whose site it is reads right', () => {
    expect(['Acme', 'Road & Rail Services', "Chili's & Maggiano's", 'Macy’s', 'The Kroger Co.'].map(whose)).toEqual(['Acme’s', 'Road & Rail Services’', "Chili's & Maggiano's", 'Macy’s', 'The Kroger Co.’s']);
  });
});

it('a part-time job does not show the insurance its full-time colleagues get', () => {
  const offers = (workType: string) => offersIn(toJob({ ...raw(1), title: 'Store Associate', workType, description: 'Stock shelves.\nBenefits:\n- 401(k)\nFull-time employees are also offered:\n- Medical, dental and vision insurance' } as IndexedJob, '2026-12-20'));
  expect(offers('Part-time')).toEqual(['retirement']);
  expect(offers('Full-time')).toEqual(['health', 'retirement']);
});
