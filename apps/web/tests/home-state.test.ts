import { describe, expect, it } from 'vitest';
import { STATE_NAMES } from '@applypilot/core/config/states.ts';
import { homeStates, mended, schoolTown, withoutEmployer } from '../src/home-state.ts';

const job = (location: string | null, over: Record<string, unknown> = {}) =>
  ({ ats: 'greenhouse' as const, company: 'Elm Cabinets', title: 'Material Handler', description: 'Lift and load.', workplace: 'onsite' as const, locations: location === null ? [] : [location], ...over });
const many = (location: string, n = 5) => Array.from({ length: n }, () => job(location));
/** What the last job's place becomes. */
const last = (...jobs: ReturnType<typeof job>[]) => homeStates(jobs).at(-1)!.locations;

it('mends a town spelled wrong, and nothing else', () => {
  expect(mended('Charlottee, NC')).toBe('Charlotte, NC');
  expect(mended('200 W Main St, 2nd Floor, Phoenix, Arizona 85003, AZ')).toBe('200 W Main St, 2nd Floor, Phoenix, AZ');
  expect(mended('Tyler 75701, TX')).toBe('Tyler, TX');
  // Minneota is a town in Minnesota, one letter away: no state's name is a slip.
  for (const [code, name] of Object.entries(STATE_NAMES)) for (const said of [`${name}, United States`, `${name}, ${code}`, `${name}, ${name}`]) expect(mended(said)).toBe(said);
  expect(mended('Way, WA')).toBe('Federal Way, WA');
  expect(mended("O\\'Fallon, IL")).toBe("O'Fallon, IL");
  expect(mended('Pheonix, Arizona, United States')).toBe('Phoenix, Arizona, United States');
  expect(mended('Ideal Dental Waxahachie, TX')).toBe('Waxahachie, TX');
  for (const [said, is] of [
    ['SF, CA', 'San Francisco, CA'], ['SF Bay Area, CA', 'San Francisco Bay Area, CA'], ['LA, CA', 'Los Angeles, CA'], ['OKC, OK', 'Oklahoma City, OK'], ['FLL, FL', 'Fort Lauderdale, FL'], ['UWS, NY', 'New York, NY'],
    ['TX - Austin, TX', 'Austin, TX'], ['NJ - Bridgeport (Uptown)', 'Bridgeport, NJ'], ['TN - Nashville (ICEE)', 'Nashville, TN'], ['KUSA KTVD-TV Denver', 'Denver'], ['USA (Phoenix)', 'Phoenix'],
    ['LA, United States', 'LA, United States'], ['SF or Cambridge, MA', 'SF or Cambridge, MA'], ['US - Remote', 'US - Remote'], ['VA - Washington DC', 'VA - Washington DC'], ['CO - Denver Corp', 'CO - Denver Corp'],
  ]) expect(mended(said!), said).toBe(is);
  for (const kept of ['Pittsburg, CA', 'Boston, CT', 'Austin, TX', 'London, United Kingdom', 'Toronto, ON', 'Various, CA', 'Monterey, Mexico']) expect(mended(kept)).toBe(kept);
});

describe('a job whose posting leaves its state out', () => {
  it('is in the only state of its employer that has the town', () => {
    expect(last(...many('Lancaster, PA', 3), job('Mifflintown'))).toEqual(['Mifflintown, PA']);
    expect(last(...many('Lancaster, PA', 3), ...many('Dayton, OH', 2), job('Mifflintown'))).toEqual(['Mifflintown, PA']);
  });
  it('is where the employer\u2019s other jobs in that town are', () => {
    expect(last(...many('Princeton, NJ', 3), ...many('Peoria, IL', 2), job('Princeton'))).toEqual(['Princeton, NJ']);
  });
  it('takes the one state all the others are in, and keeps the name of a building', () => {
    expect(last(...many('Raleigh, NC'), job(null))).toEqual(['North Carolina, United States']);
    expect(last(...many('Raleigh, NC'), job('Oak Street Center'))).toEqual(['Oak Street Center, NC']);
    // "PA" alone may be Panama.
    expect(last(...many('Lancaster, PA'), job('PA'))).toEqual(['Pennsylvania, United States']);
  });
  it('believes a title that names the town and its state', () => {
    expect(last(...many('Chattanooga, TN'), job('Charleston', { title: 'School Security Officer - Charleston, SC' }))).toEqual(['Charleston, SC']);
  });
  it('knows a town next to "United States" by the employer’s other jobs there', () => {
    expect(last(...many('Aurora, IL', 3), ...many('Berlin, Germany', 2), job('Aurora, United States'))).toEqual(['Aurora, IL']);
  });
  it('reads a ZIP code, a comma in the wrong place and a misspelled state', () => {
    for (const [said, is] of [
      ['78741, United States', 'Austin, TX'],
      ['USA, 78741', 'Austin, TX'],
      ['Forth Worth, Texas', 'Fort Worth, Texas'],
      ['1400 Rail Head Blvd Naples FL, 34110', 'Naples, FL'],
      ['Overlook @ Gabriels 1434 - 175 Washington Street, Brighton, MA, 02135', 'Brighton, MA'],
      ['49 Forest Road Monroe, NY, 10950', 'Monroe, NY'],
      ['Tysons Corner, VA, 22102', 'Tysons Corner, VA'],
      ['Middletown, Pennslyvania', 'Middletown, Pennsylvania'],
      ['Jackson, Mississipp', 'Jackson, Mississippi'],
      ['Columbia, South Caroline', 'Columbia, South Carolina'],
      ['Los Alamitos, Ca.', 'Los Alamitos, CA'],
      ['Middletown, Pennsylvania', 'Middletown, Pennsylvania'],
      ['Knoxville, Tennessee', 'Knoxville, Tennessee'],
      ['Meridian, Mississippi', 'Meridian, Mississippi'],
      ['Lynn, Massachusetts', 'Lynn, Massachusetts'],
      ['Building 40210', 'Building 40210'],
      ['Moncton, Nb', 'Moncton, Nb'],
    ]) expect(mended(said!), said).toBe(is);
  });
  it('is the town whose name the employer has', () => {
    expect(last(job('Water/WW', { company: 'The City of Fort Worth' }))).toEqual(['Fort Worth, TX']);
    expect(last(job('Duarte Campus', { company: 'City of Hope' }))).toEqual(['Duarte Campus']);
    expect(last(job('Multiple Locations', { company: 'City of Boston Credit Union' }))).toEqual(['Multiple Locations']);
    const shop = (at: string) => job(at, { company: 'Hawthorne Machinery Co.' });
    expect(last(...['Honolulu, HI', 'Honolulu, HI', 'San Diego, CA', 'San Diego, CA', 'Irvine, CA'].map(shop), shop('Hawthorne - Maui'))).toEqual(['Hawthorne - Maui']);
  });
  it('is the town an employer in many states can only mean', () => {
    const wide = [...many('Phoenix, AZ', 6), ...many('Boston, MA', 6), ...many('Akron, OH', 6), ...many('Trenton, NJ', 6)];
    expect(last(...wide, job('Quincy'))).toEqual(['Quincy, MA']);
    expect(last(...wide, job('Frackville'))).toEqual(['Frackville, PA']);
    expect(last(...wide, job('Portsmouth'))).toEqual(['Portsmouth, OH']);
    expect(last(...wide, job('Reading Room'))).toEqual(['Reading Room']);
    expect(last(...wide, ...many('Tampa, FL'), job('Springfield'))).toEqual(['Springfield']);
  });
  it('takes the state from a title that gives the same town with it, even at an employer with no other job placed', () => {
    expect(last(job('Durham', { title: 'Family Physician | Durham, NC' }))).toEqual(['Durham, NC']);
    expect(last(job('Durham', { title: 'Family Physician | Bonus' }))).toEqual(['Durham']);
    expect(last(job('Durham', { title: 'Family Physician | Cary, NC' }))).toEqual(['Durham']);
  });
  it('learns an employer\u2019s states from its towns that need no state', () => {
    const benefits = { description: 'We offer a 401(k).' };
    const towns = ['Eatontown', 'Berkeley Heights', 'Cranford', 'Gahanna'].map((t) => job(t, benefits));
    expect(last(...towns, job('Ramsey', benefits))).toEqual(['Ramsey, NJ']);
    expect(last(...towns, job('Bedford', benefits))).toEqual(['Bedford, OH']);
    expect(last(...towns, job('Quincy', benefits))).toEqual(['Quincy']);
  });
  it('puts a city\u2019s own departments in the city, and a gym\u2019s code and street corner in its town', () => {
    const city = { company: 'The City of Fort Worth' };
    expect(last({ ...job(null, city), locations: ['Water/WW', 'City Hall'] })).toEqual(['Fort Worth, TX']);
    expect(last(job('TXBG1 - Baytown: Garth Rd I-10 San Jacinto'))).toEqual(['Baytown, TX']);
    expect(last(job('FLB1C - Bradenton 14th St. W Cortez Rd W'))).toEqual(['Bradenton, FL']);
    expect(last(job('National Capital Region (NCR)'))).toEqual(['Washington, DC']);
  });
  it('learns the state of a clinic called only by its name from the postings that name their town', () => {
    const text = (town: string) => ({ description: `Join our team in ${town}, MO.` });
    expect(last(...['Oak House', 'Elm House', 'Ash House', 'Fir House'].map((h) => job(h, text('St. Louis'))), job('Bethesda Southgate'))).toEqual(['Bethesda Southgate, MO']);
  });
  it('reads each of several places', () => {
    expect(last(...many('Lancaster, PA', 3), ...many('Trenton, NJ', 3), { ...job(null), locations: ['PA', 'Trenton'] })).toEqual(['Pennsylvania, United States', 'Trenton, NJ']);
    // Mexico is a town in New York too.
    expect(last(...many('Buffalo, NY'), { ...job(null), locations: ['Mexico, Colombia, El Salvador, Argentina', 'US'] })).toEqual(['Mexico, Colombia, El Salvador, Argentina', 'US']);
  });
  it('takes two capitals for a state on a system only US employers use', () => {
    expect(last(job('GA', { ats: 'paylocity' }))).toEqual(['Georgia, United States']);
    expect(last(job('LA', { ats: 'paylocity' }))).toEqual(['LA']);
    expect(last(job('GA'))).toEqual(['GA']);
  });
  it.each([
    ['a small town of a name better known elsewhere', [...many('Dallas, TX'), job('Tampa, FL'), job('Dayton, OH'), job('McLean')], ['McLean']],
    ['Puerto Rico, which has a San Juan too', [...many('Austin, TX'), job('San Juan, PR')], ['San Juan, PR']],
    ['a San Juan that may be either', [...many('Austin, TX'), job('San Juan')], ['San Juan']],
    ['the whole country', [...many('Austin, TX'), job('United States')], ['United States']],
    ['two states and no town', [...many('Raleigh, NC'), job('Austin, TX'), job(null)], []],
    ['too few jobs to say', [...many('Raleigh, NC', 2), job(null)], []],
    ['an employer that also hires abroad', [...many('Raleigh, NC'), job('Berlin, Germany'), job(null)], []],
    ['work that travels', [...many('Raleigh, NC'), job(null, { title: 'Traveling Millwright' })], []],
    ['a place that is everywhere', [...many('Raleigh, NC'), job('(Multiple states)')], ['(Multiple states)']],
    ['a remote job', [...many('Raleigh, NC'), job(null, { workplace: 'remote' })], []],
    ['another country\u2019s region', [...many('Raleigh, NC'), job('Chihuahua')], ['Chihuahua']],
  ])('stays as it is: %s', (_, jobs, want) => expect(last(...(jobs as ReturnType<typeof job>[]))).toEqual(want));
});

it('takes the employer’s own name off the front of a town', () => {
  const read: Array<[string, string, string]> = [
    ['Acme Dental McDonough, Georgia, United States', 'Acme Dental', 'McDonough, Georgia, United States'],
    ['Campus Austin, TX', 'Campus', 'Austin, TX'],
    ['Alloy New York', 'Alloy', 'New York'],
    ['Archer Lewis - Bremerton, WA', 'Archer Lewis', 'Bremerton, WA'],
    ['Westfield Center, OH', 'Westfield', 'Westfield Center, OH'],
    ['Wood River, IL', 'Wood', 'Wood River, IL'],
    ['Hennig Power, IL', 'Hennig', 'Hennig Power, IL'],
    ['GameChanger Remote - US', 'GameChanger', 'Remote - US'],
    ['Samet Charlotte', 'Samet Corporation', 'Charlotte'],
    ['Samet Charlotte, NC, United States', 'Samet Corporation', 'Charlotte, NC, United States'],
    ['Strava SF', 'Strava', 'San Francisco, CA'],
    ['Campus NYC, NY', 'Campus', 'New York, NY'],
    ['Palm Bay', 'Palm Group', 'Palm Bay'],
    ['Campus SF, California, United States', 'Campus', 'San Francisco, CA'],
    ['Redwillow Health, NY', 'Redwillow Health', 'New York, United States'],
    ['Zylotic, CA', 'Zylotic Robotics', 'California, United States'],
    ['Bloomington, IL', 'Bloomington Clinic', 'Bloomington, IL'],
    ['Newberry Health, SC', 'Newberry Health', 'Newberry Health, SC'],
    ['Thacker Pass, NV', 'Harder Mechanical', 'Thacker Pass, NV'],
  ];
  for (const [said, company, is] of read) expect(withoutEmployer(said, company), said).toBe(is);
  expect(mended('West Hartford (WHF)')).toBe('West Hartford');
  expect(mended('London (GBR)')).toBe('London (GBR)');
});

it('reads an employer’s own code for a place, and letters read in the wrong alphabet', () => {
  const read: Array<[string, string]> = [
    ['PA_Philadelphia_Depot', 'Philadelphia, PA'],
    ['Washington DC_Office', 'Washington, DC'],
    ['Texas_Remote_Central', 'Remote, Texas'],
    ['La CaÃ±ada Flintridge, CA', 'La Cañada Flintridge, CA'],
    ['In Field_US Remote', 'In Field_US Remote'],
  ];
  for (const [said, is] of read) expect(mended(said), said).toBe(is);
});

it('does not learn a town from the name of a division', () => {
  const guard = (title: string, description = 'Guard the courthouse.') => job('Federal Services Division', { company: 'Acme Guards', title, description });
  const told = guard('Court Security Officer', 'You will work in Washington, DC.');
  expect(last(told, told, told, ...['Nashville, TN', 'Dallas, TX', 'Reno, NV'].map((l) => job(l, { company: 'Acme Guards' })), guard('Court Security Officer, Syracuse, NY'))).toEqual(['Federal Services Division']);
});

it('finds the town of a school job in its district’s name when the board gives only the state', () => {
  const read: Array<[string, string, string | undefined]> = [
    ['Novi Community School District', 'MI', 'Novi, MI'],
    ['Kettering City Schools', 'OH', 'Kettering, OH'],
    ['Garden City Public Schools', 'MI', 'Garden City, MI'],
    ['School District of the City of Pontiac', 'MI', 'Pontiac, MI'],
    ['Graham ISD', 'TX', 'Graham, TX'],
    ['Pequot Lakes Ind Sch Dist 186', 'MN', 'Pequot Lakes, MN'],
    // A township, a founder or a county says nothing sure.
    ['Highland Local School District', 'OH', undefined],
    ['Franklin Township Community School Corporation', 'IN', undefined],
    ['Clermont County Educational Service Center', 'OH', undefined],
    ['Dearborn Tool Company', 'MI', undefined],
  ];
  for (const [company, state, town] of read) expect(schoolTown(company, state), company).toBe(town);
  expect(last(job('Michigan, United States', { company: 'Novi Community School District' }))).toEqual(['Novi, MI']);
  expect(last(job('Ann Arbor, MI', { company: 'Novi Community School District' }))).toEqual(['Ann Arbor, MI']);
  expect(last(job('United States', { company: 'Prairie Lake School Division' }))).toEqual(['Canada']);
});

it('does not take the name of a company for a place', () => {
  const clinic = (title: string, locations: string[]) => last(job('', { company: 'Maple Staffing', title, locations }));
  expect(clinic('Behavior Technician in Yonkers, NY', ['Yonkers, NY', 'NY-Licensed Behavior Services, PLLC'])).toEqual(['Yonkers, NY']);
  expect(clinic('Behavior Technician in Hamden, CT, Mornings', ['All of New York State', 'CT-Bright Maple ABA'])).toEqual(['Connecticut, United States']);
  expect(clinic('Remote BCBA, Newark, NJ', ['Newark, NJ; Remote, New Jersey; Spring, TX', 'NJ-Bright Maple Corp'])).toEqual(['Newark, NJ', 'Remote, New Jersey']);
  expect(clinic('Behavior Technician in Rye Brook, NY', ['Rye Brook', 'NY-Licensed Behavior Services, PLLC'])).toEqual(['Rye Brook, NY']);
  expect(clinic('Producer', ['New York City - Maple Media, LLC', 'Los Angeles, CA'])).toEqual(['New York City - Maple Media, LLC', 'Los Angeles, CA']);
  expect(clinic('Producer', ['Maple Media, LLC'])).toEqual(['Maple Media, LLC']);
});

it('mends a place that says two things at once', () => {
  expect(mended('PA - Somerset (CSW)')).toBe('Somerset, PA');
  expect(mended('US_Remote')).toBe('US_Remote');
});
