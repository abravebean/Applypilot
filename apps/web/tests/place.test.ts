import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cityKey, milesBetween, readCities, type CityFile } from '../src/near.ts';
import { asPosted, borrowsState, citiesIn, cityAbroad, cityAlone, cityInTitle, cityInWords, known, onlyTownIn, respelled, townsInTitle, townToldIn, withoutPlace, withState, writtenOut } from '../src/place.ts';

/** Real ways job boards write where a job is (companies left out). */
const READ: Array<[string, string[]]> = [
  ['Austin, TX', ['Austin, TX']],
  // Townships, bases, neighborhoods, counties and stores named after a side of town.
  ['Bay Area, CA', ['Bay Area, CA']],
  ['Orange County, California, United States', ['Orange County, CA']],
  ['Town and Country, MO', ['Town and Country, MO']],
  ['Offutt AFB, NE', ['Offutt AFB, NE']],
  ['Moon Twp, PA', ['Moon Township, PA']],
  ['Palisades Pk, NJ', ['Palisades Park, NJ']],
  ['Truth or Consequences, NM', ['Truth or Consequences, NM']], ['King and Queen Court House, VA', ['King and Queen Court House, VA']], ['Dallas or Austin, TX', ['Dallas, TX', 'Austin, TX']],
  ['United States & Canada, California, United States', []], ['Whiting, NJ', ['Whiting, NJ']],
  ['S. Plainfield, NJ', ['South Plainfield, NJ']],
  ['Mt Olive, NJ', ['Mount Olive, NJ']],
  ['South Austin, TX', ['Austin, TX']],
  ['Columbia South, TN', ['Columbia, TN']],
  ['San Mateo On-site, CA', ['San Mateo, CA']],
  ['Lubbock #5 (2602 50th St. Suite 300), TX', ['Lubbock, TX']],
  ['US California (Redwood City) - Office, CA', ['Redwood City, CA']],
  ['SanJose, CA', ['San Jose, CA']],
  ['LA, CA', ['Los Angeles, CA']],
  ['SeaTac, WA', ['SeaTac, WA']],
  ['SOUTH ABINGTON TWP, PA', ['South Abington Township, PA']],
  ['Upper East Side, New York, United States', ['New York, NY']],
  ['newyork, New York', ['New York, NY']],
  ['Raleigh-Durham, NC', ['Raleigh, NC']],
  ['DFW, TX', ['DFW, TX']],
  // Real towns of their own, whose names start or end the same way.
  ['South Bend, IN', ['South Bend, IN']],
  ['North Little Rock, AR', ['North Little Rock, AR']],
  ['West New York, NJ', ['West New York, NJ']],
  ['East Hartford, CT', ['East Hartford, CT']],
  ['San Francisco, California, United States', ['San Francisco, CA']],
  ['Sunnyvale, California USA', ['Sunnyvale, CA']],
  ['Houston, Texas, United States of America', ['Houston, TX']],
  ['San Francisco', ['San Francisco, CA']],
  ['New York, United States', ['New York, NY']],
  ['New York City, New York, United States', ['New York, NY']],
  ['New York, New York (hybrid)', ['New York, NY']],
  ['Brooklyn, New York', ['Brooklyn, NY']],
  ['Washington, D.C.', ['Washington, DC']],
  ['Washington, District of Columbia, United States', ['Washington, DC']],
  ['Charlottesville, VA (Hybrid), VA, United States', ['Charlottesville, VA']],
  ['US-TX-Austin', ['Austin, TX']],
  ['US, TX, Austin', ['Austin, TX']],
  ['TX - Houston', ['Houston, TX']],
  ['Hybrid - Chicago, IL', ['Chicago, IL']],
  ['240 Dividend: 240 Dividend Drive, Coppell TX, 75019', ['Coppell, TX']],
  ['1200 Main Street, Columbus, Ohio 43215, USA', ['Columbus, OH']],
  ['1616 Camden Rd Charlotte, NC 28203', ['Charlotte, NC']],
  ['302 Silver Ave. San Francisco, CA 94112', ['San Francisco, CA']],
  ['US > Arizona > Phoenix', ['Phoenix, AZ']],
  ['San Francisco HQ, California, United States', ['San Francisco, CA']],
  ['San Francisco, CA • New York, NY • United States', ['San Francisco, CA', 'New York, NY']],
  ['Washington, Dist. of Columbia, United States', ['Washington, DC']],
  ['District of Columbia', ['Washington, DC']],
  ['AUSTIN, TX', ['Austin, TX']],
  ['Saint Louis, Missouri', ['St. Louis, MO']],
  ['Dallas-Fort Worth, TX', ['Dallas, TX']],
  ['Winston-Salem, North Carolina', ['Winston-Salem, NC']],
  ['Research Triangle Park, NC', ['Research Triangle Park, NC']],
  ['California, Maryland', ['California, MD']],
  ['Mountain View, California; San Francisco, California', ['Mountain View, CA', 'San Francisco, CA']],
  ['Boston, MA, Cambridge, MA', ['Boston, MA', 'Cambridge, MA']],
  ['Austin, TX or Dallas, TX', ['Austin, TX', 'Dallas, TX']],
  ['Key West, FL', ['Key West, FL']],
  ['San Francisco Bay Area, California, United States', ['San Francisco, CA']],
  ['SF Bay Area, California, United States', ['San Francisco, CA']],
  ['Greater Boston Area', ['Boston, MA']],
  ['Greater Houston, Texas, United States', ['Houston, TX']],
  ['Hybrid (Burbank, CA)', ['Burbank, CA']],
  ['The Mather (Tysons, VA)', ['Tysons, VA']],
  ['13755 N Dale Mabry Hwy Tampa FL 33618', ['Tampa, FL']],
  ['4 Nickerson Street, Suite 300 Seattle, WA 98109', ['Seattle, WA']],
  ['London, United Kingdom; New York, NY, United States; Singapore', ['New York, NY']],
];
const NONE = ['Lakes Area, MN', 'Várzea Grande, MT, Brazil', 'Tijuana, Baja California', 'Waltham Forest', 'Texas', 'Washington', 'Remote, TX', 'Remote, California, United States', 'Remote - US', 'United States, CA', 'Multiple Locations, CT', 'United States', 'All of New York State', 'West Texas, TX', 'Northern California', 'Bay Area', 'Portland', 'Kansas City', 'Athens', 'Toronto, ON', 'Paris, France', 'Tbilisi, Georgia', 'Perth, WA, Australia', 'Vancouver, British Columbia', ''];

describe('the city a posting names', () => {
  it.each(READ)('%s', (location, cities) => expect(citiesIn(location)).toEqual(cities));
  // A state, a region or a name many states have is not guessed at.
  it.each([
    ['Samet Charlotte, NC', 'Charlotte, NC'],
    ['In-Office in San Francisco, CA', 'San Francisco, CA'],
    ['Dearborn Center, MI', 'Dearborn, MI'],
    ['Phoenix Premium Outlet, AZ', 'Phoenix, AZ'],
    ['SeattleHQ, WA', 'Seattle, WA'],
    ['Austin-, TX', 'Austin, TX'],
    ['Minneapolis., MN', 'Minneapolis, MN'],
    ['Westfield Center, OH', 'Westfield Center, OH'],
    ['Raleigh Durham, NC', 'Raleigh, NC'],
  ])('the town in a longer name: %s', (location, city) => expect(citiesIn(location)).toEqual([city]));

  it.each(['Dinosaur National Monument, CO', 'Yakima Valley, WA', 'Little Havana, FL', 'San Marco, FL', 'Seco Canyon, CA'])('no other town in the name of a place: %s', (location) => expect(citiesIn(location)).toEqual([location]));

  it.each(['State Wide, OH', 'Surrounding Areas, TX', 'Customer Site, CA', 'East Coast, NY', 'Varies, MN', 'Upstate New York, NY', 'Zurich, CA', 'Darmstadt, DE', 'Canada, CA'])('no town: %s', (location) => expect(citiesIn(location)).toEqual([]));

  it.each(NONE)('no city: %s', (location) => expect(citiesIn(location)).toEqual([]));
});

/** Places written without a state, and what the posting's text says. */
const SETTLED: Array<[place: string, text: string, read: string]> = [
  ['Manhasset, Nassau, United States', '', 'Manhasset, NY'],
  ['Huntington, Suffolk, United States', '', 'Huntington, NY'],
  ['Danbury, Fairfield, United States', '', 'Danbury, CT'],
  ['Lewisburg, Union, United States', '', 'Lewisburg, PA'],
  ['Spokane, United States', '', 'Spokane, WA'],
  ['Boulder, United States (hybrid)', '', 'Boulder, CO (hybrid)'],
  ['Ardmore, United States', 'Our office in Ardmore, PA is open.', 'Ardmore, PA'],
  ['El paso tx', '', 'El Paso, TX'],
  ['Suwanee, Ga', '', 'Suwanee, GA'],
  ['AZ_Mesa_HQ', '', 'Mesa, AZ'],
  ['Columbus', 'You will run our Columbus, Ohio store.', 'Columbus, OH'],
  ['Portland', 'A store in Portland, Maine.', 'Portland, ME'],
  ['Kansas City', 'We build homes across Missouri.', 'Kansas City, MO'],
  ['Asheville; Headquarters', '', 'Asheville, NC; Headquarters'],
  ['GA', 'You must be able to work in the United States.', 'GA, United States'],
  ['NY office', 'Our New York team is growing.', 'NY, United States'],
  ['USA NC', '', 'NC, United States'],
  ['DC Metro Area, United States', '', 'Washington, DC'],
  ['Dist. of Columbia, United States', '', 'Washington, DC'],
  ['Gwinnett, United States', '', 'Gwinnett County, GA'],
  ['Broward County', '', 'Broward County, FL'],
];
/** Nothing certain to add. */
const AS_WRITTEN: Array<[place: string, text: string]> = [
  ['Columbus', ''],
  ['Springfield, United States', ''],
  ['Portland', 'Pay in California, Colorado, Oregon and New York: $20 to $25 an hour.'],
  ['GA', ''],
  ['Mobile', ''],
  ['Remote', 'We are in Columbus, Ohio.'],
  ['Corporate', 'We are in Texas.'],
  ['Harford, United States', ''],
  ['Orange County', ''],
  ['United States - West Coast', ''],
  ['Southampton, Hampshire', ''],
  ['Geneva', 'We have offices in Geneva, Washington and Boston.'],
  ['Manchester', 'We are a New York company.'],
  ['Panama', 'Pay: $20 an hour.'],
  ['Austin, TX', ''],
  ['Cambridge', ''],
  ['Springfield, Building 4', ''],
  ['Lyon, France', ''],
];

describe('a US city written without its state', () => {
  it.each(SETTLED)('%s (%s)', (place, text, read) => expect(withState(place, text)).toBe(read));
  it.each([
    ['Eatontown', 'We offer health insurance and a 401(k).', 'Eatontown, NJ'],
    ['Eatontown', 'We offer health insurance.', 'Eatontown'],
    // A name in one state only: Lincoln is in Nebraska, and the employer's one in Rhode Island.
    ['Lincoln', 'We offer a 401k.', 'Lincoln'],
    // In two states, or the name of a larger city abroad: a 401(k) doesn't say which.
    ['Ramsey', 'We offer a 401k.', 'Ramsey'],
    ['Liverpool', 'We offer a 401k.', 'Liverpool'],
  ])('a bare town with a benefit only US jobs have: %s (%s)', (place, text, read) => expect(withState(place, text)).toBe(read));
  it('a military base is in one state, and "NY office" is a state when the posting is an American one', () => {
    expect(['Hanscom AFB', 'Eglin AFB', 'Fort Carson'].map((p) => withState(p))).toEqual(['Hanscom AFB, MA', 'Eglin AFB, FL', 'Fort Carson, CO']);
    expect(withState('NY office', 'We offer a 401(k).')).toBe('NY, United States');
    expect(withState('NY office')).toBe('NY office');
  });
  it.each(AS_WRITTEN)('as written: %s (%s)', (place, text) => expect(withState(place, text)).toBe(place));

  it('a name a much larger city abroad has', () => {
    expect(['Oxford', 'Bristol', 'Liverpool', 'Bujumbura, BDI', 'Cotia, SP (hybrid)'].filter((p) => !cityAbroad(p))).toEqual([]);
    // Puerto Rico is in the US.
    expect(['Ponce', 'Guaynabo', 'Mayaguez'].filter(cityAbroad)).toEqual([]);
    expect(['Columbus', 'Cambridge', 'Remote', 'Geneva, IL', 'Bristol, United States', 'Airport West', 'HQ', ''].filter(cityAbroad)).toEqual([]);
  });
});

describe('a place in a title', () => {
  it.each([
    ['Emergency Veterinarian - Albuquerque, NM', 'Albuquerque, NM', 'Emergency Veterinarian'],
    ['Store Manager Gainesville VA', 'Gainesville, VA', 'Store Manager'],
    ['Specialty Account Manager, AUVELITY (Belleville, IL)', 'Belleville, IL', 'Specialty Account Manager, AUVELITY'],
    ['Topeka, KS- Part-time Behavioral Interventionist', 'Topeka, KS', 'Part-time Behavioral Interventionist'],
    ['Store Manager - Saint Louis, Missouri', 'St. Louis, MO', 'Store Manager'],
    ['Team Member - Avon', 'Avon, IN', 'Team Member'],
    ['Nurse in Waco, TX', 'Waco, TX', 'Nurse'],
    ['Nurse | Waco, TX (On-site)', 'Waco, TX', 'Nurse'],
    ['CT, Winsted - Store Manager [C-Store & Gas]', 'Winsted, CT', 'Store Manager [C-Store & Gas]'],
  ])('leaves the title when it is the job’s own: %s', (title, place, left) => expect(withoutPlace(title, place)).toBe(left));
  it.each([
    ['Staff Nurse - Austin, TX', 'Waco, TX'],
    ['Account Executive, Enterprise', 'Enterprise, AL'],
    ['Nurse - Dallas/Fort Worth', 'Dallas, TX'],
    ['Director, Dallas Office', 'Dallas, TX'],
    ['Boston Market Cook', 'Boston, MA'],
    ['Nurse (Hybrid)', 'Boston, MA'],
    ['Jobs in Dallas', 'Dallas, TX'],
    ['Staff Nurse - Austin, TX', ''],
  ])('stays otherwise: %s (%s)', (title, place) => expect(withoutPlace(title, place)).toBe(title));
  it('gives the city to a posting that names none', () => {
    expect(cityInTitle('Field Service Technician - Tulsa, OK')).toBe('Tulsa, OK');
    expect(cityInTitle('(Hutchinson, KS) Part-Time Interventionist')).toBe('Hutchinson, KS');
    expect(townsInTitle('Store Manager - Deridder, LA Store')).toEqual(['Deridder, LA']);
    expect(townsInTitle('Rep (Asheville, NC/Greenville, SC/Spartanburg, SC)')).toEqual(['Asheville, NC', 'Greenville, SC', 'Spartanburg, SC']);
    expect(townsInTitle('RBT in Great Neck, East Meadow and Baldwin, NY: Paid Training')).toEqual(['Great Neck, NY', 'East Meadow, NY', 'Baldwin, NY']);
    expect(townsInTitle('Principal Engineer, Field Service - Denton, Texas')).toEqual(['Denton, TX']);
    expect(townsInTitle('Associate – New York, New York - Asset Servicing')).toEqual(['New York, NY']);
    expect(townsInTitle('Assistant Store Manager, Full Time, Washington DC')).toEqual(['Washington, DC']);
    for (const t of ['Sales Manager - Arizona, Nevada, Missouri', 'Director, Michigan', 'Account Executive, Minnesota East', 'Program Manager, Washington & Western States']) expect(townsInTitle(t)).toEqual([]);
    expect(townsInTitle('Sales Executive (Dublin, CA or USA Remote)')).toEqual([]);
    expect(townsInTitle('Service - Cincinnati/Dayton, OH')).toEqual(['Cincinnati, OH', 'Dayton, OH']);
    for (const t of ['Physician, MD', 'Quality, PA Expert', 'Full Time, IT', 'Specialist (Nashville, TN preferred)', 'Manager, MN Oncology']) expect(townsInTitle(t)).toEqual([]);
    for (const t of ['Attorney - Labor, DC', 'Manager, Quality, PA', 'Registered Nurse', 'Driver - Home, KS']) expect(cityInTitle(t)).toBe('');
  });
});

describe('the town in a title that is a sentence', () => {
  it('reads it', () => {
    expect(cityInWords('Join Our Team in Albany, NY: Part Time Behavior Technician, We Train You')).toBe('Albany, NY');
    expect(cityInWords('Now Hiring in Austin, TX (Nights)')).toBe('Austin, TX');
    expect(cityInWords('Start Your Career in Albany, NY With Us')).toBe('Albany, NY');
  });
  it('takes nothing that is not a known town and state', () => {
    for (const t of ['Expert in Excel, VB: Analyst', 'Specialist in Billing, HR: Lead', 'Nurse in Training, RN - Nights', 'Cook in Austin']) expect(cityInWords(t)).toBe('');
  });
});

describe('a town for a posting whose place names none', () => {
  it('the city at the end of the title, when only one state has it', () => {
    expect(cityAlone('Pastry Cook-Full Time - The Langham, Chicago')).toBe('Chicago, IL');
    expect(cityAlone('Product Manager (Austin)')).toBe('Austin, TX');
    for (const t of ['Account Executive, Enterprise', 'Clerk - Springfield', 'Nurse, Texas', 'Analyst, Growth', 'Partner Services - Lead', 'Cook']) expect(cityAlone(t)).toBe('');
  });
  it('the only town the text names, unless it is the head office’s', () => {
    expect(onlyTownIn('We are a public school in Cleveland, Ohio. Families in Cleveland, OH love us.')).toBe('Cleveland, OH');
    expect(onlyTownIn('Our school is in Cleveland, Ohio, near Columbus, Ohio.')).toBe('');
    expect(onlyTownIn('Acme is headquartered in Chicago, IL.')).toBe('');
    expect(onlyTownIn('Knowledge of Excel, IT and HR. Business Analysts, QA.')).toBe('');
  });
});

describe('a posting that names another town than its board', () => {
  it.each([
    ['Security Officer - Jackson, MS', '', ['Birmingham, AL'], ['Jackson, MS', 'Birmingham, AL']],
    ['Family Physician - Dallas, GA | $250K', '', ['Dallas, TX'], ['Dallas, GA']],
    ['EHS Manager', 'Join us.\nLocation: Bowling Green, KY\nPay is weekly.', ['Bowling Green, TX'], ['Bowling Green, KY']],
    ['Network Manager', 'Location: Cedar Rapids, IA', ['Madison, WI'], ['Madison, WI', 'Cedar Rapids, IA']],
    ['Internship - Raleigh, NC', '', ['Samet Raleigh, North Carolina, United States'], ['Raleigh, NC']],
    ['Pest Control Technician - Wilkes Barre, PA', '', ['Wilkes-Barre, PA'], ['Wilkes-Barre, PA']],
    ['Veterinarian - Brick, NJ', '', ['Brick Township, NJ'], ['Brick Township, NJ']],
    ['Nurse - Polk County, FL', '', ['Lakeland, FL'], ['Lakeland, FL']],
    ['Nurse - Polk County, FL', '', ['Miami, FL'], ['Polk County, FL', 'Miami, FL']],
    // The board is right, or the title names several places or somewhere to move to.
    ['Director of IT - Schaumburg (IL)', 'Location: Oakland, CA', ['Schaumburg, IL'], ['Schaumburg, IL']],
    ['Sales Director - Relocate to Charlottesville, VA!', '', ['Washington, DC'], ['Washington, DC']],
    ['Purchasing Manager (Amarillo, TX or Yukon, OK)', '', ['Yukon, OK'], ['Yukon, OK']],
    ['Rep - Northern Colorado & Cheyenne, WY', '', ['Fort Collins, CO'], ['Fort Collins, CO']],
    ['Merchandiser - Washington, DC Metro', '', ['Laurel, MD'], ['Laurel, MD']],
    ['Nurse', 'Location: Naperville, IL', ['Chicago, IL'], ['Chicago, IL']],
  ])('%s', (title, text, listed, want) => expect(asPosted(listed, title, text)).toEqual(want));
});

it('a city abroad does not take the state of the one beside it', () => {
  expect(['Zurich, CA', 'Dublin, OH', 'Vancouver, WA', 'Palo Alto, CA'].map(borrowsState)).toEqual([true, false, false, false]);
  expect(citiesIn('N Little Rock, AR')).toEqual(['North Little Rock, AR']);
});

describe('a town written short', () => {
  it.each([
    ['N Charleston, SC, United States', 'North Charleston, SC, United States'], ['Pt Charlotte, FL', 'Port Charlotte, FL'], ['Mt. View, CA', 'Mountain View, CA'],
    ['Silver bay, NY', 'Silver Bay, NY'], ['St louis, MO', 'St. Louis, MO'], ['Ft. Meade, MD', 'Fort Meade, MD'], ['Mclean, VA', 'McLean, VA'],
    ['MCBH Kaneohe, HI', 'MCBH Kaneohe, HI'], ['N. Richland Hills, TX: Rufe Snow Dr', 'North Richland Hills, TX: Rufe Snow Dr'], ['Remote (United States)', 'Remote (United States)'],
  ])('%s shows as %s', (said, shown) => { expect(writtenOut(said, citiesIn(said)[0] ?? '')).toBe(shown); });
});

describe('a town spelled wrong', () => {
  it.each([['Charlottee, NC', 'Charlotte, NC'], ['Pheonix, AZ', 'Phoenix, AZ'], ['Pittsburg, PA', 'Pittsburgh, PA'], ['San Deigo, CA', 'San Diego, CA'], ['Turner Falls, MA', 'Turners Falls, MA'], ['Croton on Husdon, NY', 'Croton on Hudson, NY'], ['Cincinatti, OH', 'Cincinnati, OH'], ['Pheonxix, AZ', 'Phoenix, AZ']])('"%s" is %s', (said, town) => {
    expect(respelled(said)).toBe(town);
  });
  it('keeps a real town, and a name that is a town somewhere else', () => {
    for (const place of ['Pittsburg, CA', 'Pittsburg, KS', 'Boston, CT', 'Clifton, ME', 'Clinton, ID', 'Quintana, TX', 'Woodmark, MD', 'Austin, TX', 'Bay Area, CA', 'Remote, TX', 'Various, CA']) expect(respelled(place), place).toBeUndefined();
  });
  it('leaves two likely towns alone', () => {
    expect(respelled('Springfeld, XX')).toBeUndefined();
  });
});

describe('places that are no town of their own (data/more-places.json)', () => {
  const file = (name: string) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8')) as CityFile;
  const [more, cities] = [file('more-places'), readCities(file('us-cities'))];
  it('are all in us-cities.json, at the town beside them', () => {
    const wrong = Object.entries(more).flatMap(([state, places]) => places.split(';').map((p) => p.split('=') as [string, string]).filter(([name, beside]) => {
      const [here, there] = [cities.get(`${name}, ${state}`), cities.get(`${beside}, ${state}`)];
      return !here || !there || cityKey(name) !== name || milesBetween(here, there) > 0.1;
    }).map(([name]) => `${name}, ${state}`));
    expect(wrong).toEqual([]);
  });
});

describe('the town in the text of a job whose board names only a state', () => {
  it.each([
    ['Nurse Practitioner', 'We are hiring a PRN Nurse Practitioner to join our Emergency Department team in Florence, SC! Weekends.', ['SC'], 'Florence, SC'],
    ['Crusher Fabrication', 'Business Unit: Southwest\nLocation: Farmington, NM\nReports to: Superintendent. Our head office is in Denver, CO.', ['NM'], 'Farmington, NM'],
    ['Diesel Mechanic', 'Ten hour shift.\nAbility to Commute:\n- Tulsa, OK 74135 (Required)', [], 'Tulsa, OK'],
    ['Line Cook', 'Come and see us at 12 Mill Road, Weston, CT 06883. The club in Weston, CT is a short drive away.', ['CT'], 'Weston, CT'],
    ['Data Center Security', 'This role will lead security at our Fargo, North Dakota data center.', ['ND'], 'Fargo, ND'],
    // Several places, a sales area, a pay range, the employer's own seat, another state.
    ['Tax Senior', 'Long Island Range: $110,000 - $125,000\nWashington, DC Range: $105,000 - $117,000', [], ''],
    ['Engineer', 'Hybrid from Rancho Cucamonga, Berkeley, or Folsom, CA.', ['CA'], ''],
    ['Security Officer', 'Sites in El Segundo & Long Beach, CA.', ['CA'], ''],
    ['Account Manager', 'We grew from being a regional distributor in Miami, Florida, to a leading designer of tile.', ['FL'], ''],
    ['Pump Technician', 'Our Tualatin, OR shop repairs pumps.', ['WA'], ''],
    ['Regional Sales Manager', 'Come join the team in Dallas, TX.', ['TX'], ''],
    ['Consultant', 'Open to people in Vermont, Wyoming, Washington DC, Puerto Rico.', [], ''],
    ['Cook', 'Join us in Dallas, TX. We also have a kitchen in Austin, TX.', ['TX'], ''],
    ['Cook', 'You will cook.', ['TX'], ''],
    ['Sales Director', 'Being based in Boston, New York City or Los Angeles is a plus.', [], ''],
    ['Growth Executive', 'With people in London, New York, San Francisco, and Washington, DC, we work everywhere.', [], ''],
    ['Product Specialist', 'As required by New York City, Vermont, Washington State, and Washington DC laws, the pay is below.', [], ''],
    ['Auto Technician', 'Headquartered in our hometown of Rochester, New York, where our founder began. Rochester, NY.', [], ''],
    ['Radar Technician', 'Work is on the Marshall Islands (not Chesapeake, VA).', ['VA'], ''],
    ['Licensed Clinician LCSW · LMFT (Ontario Area)', 'Hybrid.', ['CA'], 'Ontario, CA'],
    ['Custodian - Southwest Area', 'Clean schools.', ['CO'], ''],
    ['Driver (Bay Area)', 'Drive.', ['CA'], ''],
    ['Licensed Clinician (Ontario Area)', 'Hybrid.', [], ''],
  ])('%s: %s', (title, text, states, town) => expect(townToldIn(title, text, states)).toBe(town));
});

describe('a town in the text that is far from the board’s own', () => {
  const at = (board: string, title: string, line: string) => asPosted([board], title, `About us\n\nLocation: ${line}\nWhat you will do`);
  it.each([
    ['Fort Collins, CO', 'Direct Support Professional - Grand Junction', 'Grand Junction, CO', ['Grand Junction, CO', 'Fort Collins, CO']],
    ['Vancouver, WA', 'Behavior Technician / ABA Para, Bellingham, WA (Direct Care)', 'Bellingham, WA (in home)', ['Bellingham, WA', 'Vancouver, WA']],
    ['Atlanta, GA', 'Generator Technician', 'Savannah, GA', ['Atlanta, GA', 'Savannah, GA']],
    ['Manchester, CT', 'Crew Member', '20771 N Rand Road, Kildeer, Illinois 60047', ['Manchester, CT', 'Kildeer, IL']],
    ['Orange, CA', 'Security Officer', 'Irvine, CA', ['Orange, CA']],
    ['Cleveland, OH', 'Behavior Technician - Cleveland, OH', 'Columbus, Ohio', ['Cleveland, OH']],
  ])('%s, "%s", text: %s', (board, title, line, want) => expect(at(board, title, line)).toEqual(want));
});

it.each([
  ['Chattanooga, TN', 'Armed Security Officer: Stuart\'s Draft, Virginia', ["Stuart's Draft, VA", 'Chattanooga, TN']],
  ['Rochester, MN', 'Laboratory Referral Specialist I or II - Columbia, Missouri', ['Columbia, MO', 'Rochester, MN']],
  ['Philadelphia, PA', 'Pro Trainer, Pennsylvania', ['Philadelphia, PA']],
  ['Los Angeles, CA', 'Butcher - Part Time - Fairfax, California', ['Los Angeles, CA']],
  ['Bristol, RI', 'NP or PA - HouseCalls - Bristol, Newport, Washington - RI', ['Bristol, RI']],
])('the title names the town with its state in full: %s, "%s"', (board, title, want) => expect(asPosted([board], title, '')).toEqual(want));

it.each(['Peterson AFB, CO', 'Kelly AFB, TX', 'Hickam AFB, HI', 'Findlay Township, PA', 'Quicy, MA', 'Rio Grande Valley, TX', 'Camp H.M. Smith Marine Corp Base, HI'])('knows where %s is', (place) => {
  expect(known(place.slice(0, -4), place.slice(-2))).toBe(true);
});

it('puts a town the board has in a wrong state in the one the title says', () => {
  expect(asPosted(['Charlotte, IA', 'Houston, TX'], 'Sales Representative | Charlotte, NC / Houston, TX Inventory', 'About us')).toEqual(['Charlotte, NC', 'Houston, TX']);
  expect(asPosted(['Springfield, IL'], 'Driver - Springfield, IL or Springfield, MO', 'About us')).toEqual(['Springfield, IL']);
});

it('reads "D.C." and a line that goes on after the town', () => {
  expect(asPosted(['New York, NY'], 'Compliance Attorney', 'Location: On-site, Washington, D.C.\nAbout us')).toEqual(['New York, NY', 'Washington, DC']);
  expect(asPosted(['DC, United States'], 'Barista', 'Location: 555 Pennsylvania Avenue Northwest, Washington, D.C.\nAbout us')).toEqual(['Washington, DC']);
  expect(asPosted(['20002, Dist. of Columbia, United States'], 'House Manager', 'Location: Capitol Hill, Washington, DC 20002\nAbout us')).toEqual(['Washington, DC']);
  expect(asPosted(['Reston, VA'], 'Developer', 'Location: Annapolis Junction, MD | Reston, VA | Washington, DC\nAbout us')).toEqual(['Reston, VA']);
  expect(asPosted(['Seattle, WA'], 'Analyst', 'Location: Portland, OR | Practice Area: Technology & Engineering | Type: Permanent, Full-Time\nAbout us')).toEqual(['Seattle, WA', 'Portland, OR']);
});
