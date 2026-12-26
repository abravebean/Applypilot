import { countryOf } from '@applypilot/core/config/places.ts';
import { describe, expect, it } from 'vitest';
import { placesIn, townsOnLine } from '../src/place-words.ts';
import { shortPlace } from '../src/shared.ts';

describe('the towns on a "Location:" line', () => {
  it.each([
    ['Houston / Dallas / Austin, Texas', ['Houston, TX', 'Dallas, TX', 'Austin, TX']], ['Onsite – Glendale, KY', ['Glendale, KY']], ['Anaheim, California | On-site', ['Anaheim, CA']],
    ['New York City, in office, 5 days a week.', ['New York, NY']], ['Princeton, NJ (Hybrid – 2–3 days onsite per week)', ['Princeton, NJ']], ['Reno Nevada 89511', ['Reno, NV']],
    ['New York', []], ['Texas (On-Site)', []], ['San Francisco Bay Area, CA (On-site)', []], ['Watertown, MA, San Diego, CA or Remote', []], ['Within 50 miles of Austin, TX', []],
  ])('%s', (line, towns) => { expect(townsOnLine(`Us\nLocation: ${line}\nMore`)).toEqual(towns); });
  it('two such lines settle nothing', () => { expect(townsOnLine('Location: Reno, NV\nLocation: Austin, TX')).toEqual([]); });
});

describe('cities by their letters', () => {
  it.each([
    ['SF, NY, Seattle', ['San Francisco, CA', 'New York, NY', 'Seattle, WA']], ['NY, SF', ['New York, NY', 'San Francisco, CA']],
    ['NY, DC, Oakland', ['New York, NY', 'Washington, DC', 'Oakland, CA']], ['SF, LA', ['San Francisco, CA', 'Los Angeles, CA']],
    ['New Orleans, LA', ['New Orleans, LA']], ['Buffalo, NY', ['Buffalo, NY']],
  ])('%s', (said, places) => { expect(placesIn(said)).toEqual(places); });
});

describe('a place as a person writes it', () => {
  it.each([
    ['Seattle, WA, US, Washington, United States', 'Seattle, WA'],
    ['MILL VALLEY, CA', 'Mill Valley, CA'],
    ['MCALLEN, TX, United States', 'McAllen, TX'],
    ['NEW YORK, NY', 'New York, NY'],
    ['77385, Texas', 'Texas'],
    ['Remote (HOME)', 'Remote'],
    ['Seattle, WA, Washinton, United States', 'Seattle, WA'],
    ['Sunnyvale, United States, Califonia, US', 'Sunnyvale, CA'],
    ['New York, NY (HQ), NY, USA', 'New York, NY'],
    ['New York, New York, United States', 'New York, NY'],
    ['San Francisco HQ, California, United States', 'San Francisco, CA'],
    ['San Francisco, CA - US, California, USA', 'San Francisco, CA'],
    ['US-CA-Menlo Park, California, United States', 'Menlo Park, CA'],
    ['US-CA-Menlo Park', 'Menlo Park, CA'],
    ['US - San Francisco, California, United States', 'San Francisco, CA'],
    ['US, CA, Santa Clara', 'Santa Clara, CA'],
    ['Denver, CO Office, Colorado, United States', 'Denver, CO'],
    ['Denver, Colorado, United States, AMER', 'Denver, CO'],
    ['Austin, TX., Texas, United States', 'Austin, TX'],
    ['Washington, D.C., District of Columbia, United States', 'Washington, DC'],
    ['Stanford, CA, United States (hybrid)', 'Stanford, CA'],
    ['Dover, DE 19901 | |', 'Dover, DE'],
    ['Las Vegas, NV 89117, Nevada, United States', 'Las Vegas, NV'],
    ['Vail Village, Vail, CO (10167)', 'Vail Village, Vail, CO'],
    ['cedar rapids, Iowa, United States', 'Cedar Rapids, IA'],
    ['Los Angeles, United States', 'Los Angeles, CA'],
    ['United States, 00000', 'United States'],
    ['United States of America (USA), Texas', 'Texas'],
    ['US-CT-Remote, Connecticut, United States', 'Connecticut'],
    ['Utah | Hybrid', 'Utah'],
    ['Remote - US, United States', 'Remote (United States)'],
    ['United States (Remote)', 'Remote (United States)'],
    ['Remote (unspecified)', 'Remote'],
    ['San Juan, PR, United States', 'San Juan, PR'],
    ['San Francisco Bay Area, United States', 'San Francisco Bay Area'],
    ['Bay Area Office, United States', 'San Francisco Bay Area'],
    ['San Mateo On-site, CA', 'San Mateo, CA'], ['Hybrid (Boston, MA)', 'Boston, MA'], ['New York City (US-Onsite), NY', 'New York, NY'], ['Houston TX (On-site, full-time)', 'Houston, TX'],
    ['Remote (US Timezones), United States', 'Remote (US Timezones)'],
    ['Mountain View CA, United States', 'Mountain View, CA'],
    ['Brooklyn, Kings, United States', 'Brooklyn, NY'],
    ['Jacksonville, Duval, United States', 'Jacksonville, FL'],
    ['Harford, United States', 'Harford, United States'],
    ['225 N 18th Dr Phoenix AZ 85027', 'Phoenix, AZ'], ['12 Oak Ave Suite 5 Salt Lake City UT 84101', 'Salt Lake City, UT'], ['100 Main Street, Dallas TX 75201', 'Dallas, TX'],
  ])('%s → %s', (from, to) => expect(placesIn(from).map(shortPlace)).toEqual([to]));

  it.each([
    ['Broomfield, Colorado, United States; Fort Collins, CO', ['Broomfield, CO', 'Fort Collins, CO']],
    ['San Francisco, CA | New York City, NY', ['San Francisco, CA', 'New York, NY']],
    ['New York, NY / San Francisco, CA', ['New York, NY', 'San Francisco, CA']],
    ['Boston, MA, United States, New York, NY', ['Boston, MA', 'New York, NY']],
    ['San Francisco, CA, US; Remote, US', ['San Francisco, CA', 'Remote (United States)']],
  ])('%s is several', (from, to) => expect(placesIn(from).map(shortPlace)).toEqual(to));

  it.each([
    '302 Silver Ave. San Francisco, CA 94112',
    'California, New Mexico, Florida, Massachusetts',
    'Remote (United States | Canada)',
    'Remote (GB)',
    'London, England, United Kingdom',
    'San Antonio, TX: Redland Rd / Loop 1604',
    'Boston (Somerville), MA',
    'Home Office, TX',
    'Toronto, ON, Canada',
    'McLean, VA',
    'New York',
  ])('%s stays', (place) => expect(placesIn(place).map(shortPlace)).toEqual([place === 'New York' ? 'New York, NY' : place]));
});

describe('more ways job systems write a place', () => {
  it.each([
    ['US > Arizona > Phoenix', 'Phoenix, AZ'],
    ['San Mateo, CA United States', 'San Mateo, CA'],
    ['Olathe KS', 'Olathe, KS'],
    ['Irving Texas', 'Irving, TX'],
    ['Washington D.C.', 'Washington, DC'],
    ['New York, N.Y.', 'New York, NY'],
    ['New York Office', 'New York, NY'],
    ['Brownsville, WI Corporate Office', 'Brownsville, WI'],
    ['Denver, CO - Hybrid', 'Denver, CO'],
    ['Hybrid - San Francisco', 'San Francisco, CA'],
    ['Santa Clara, CA or Remote', 'Santa Clara, CA'],
    ['Boston - Massachusetts', 'Boston, MA'],
    ['Georgia: Atlanta', 'Atlanta, GA'],
    ['Las Vegas, Nevada, États-Unis', 'Las Vegas, NV'],
    ['541-RS-IL-Aurora', 'Aurora, IL'],
    ['Remote - CA', 'California'],
    ['Texas, USA, Remote', 'Texas'],
    ['Work From Home', 'Remote'],
    ['100% Remote', 'Remote'],
    ['Anywhere in the United States', 'Remote (United States)'],
    // The address behind a remote job is the head office's.
    ['Remote - United States, California, United States', 'Remote (United States)'],
    ['U.S. Remote, California, United States', 'Remote (United States)'],
    ['Remote (USA), District of Columbia, United States', 'Remote (United States)'],
    ['Remote US, MA, United States', 'Remote (United States)'],
    ['Anywhere, United States', 'Remote (United States)'],
    ['Work from Anywhere in the U.S.', 'Remote (United States)'],
    ['Remote - US: All locations', 'Remote (United States)'],
    ['Remote-United-States', 'Remote (United States)'],
    ['Remote, California, United States', 'California'],
    ['Remote - Illinois, Illinois, United States', 'Illinois'],
    ['Fully Remote, Nevada, United States', 'Nevada'],
    ['Colorado Remote (USA)', 'Colorado'],
    ['Remote South Carolina', 'South Carolina'],
    ['Los Angeles - HQ, California, United States', 'Los Angeles, CA'],
    ['HQ, California, United States', 'California'],
    ['Washington D.C., United States', 'Washington, DC'],
    ['District of Columbia, United States', 'Washington, DC'],
    ['Hybrid DC', 'Washington, DC'],
    ['San Francisco (preferred), California, United States', 'San Francisco, CA'],
    ['San Francisco, CA or Remote (USA), California, United States', 'San Francisco, CA'],
    ['New York City Hybrid, New York, USA', 'New York, NY'],
    ['Scottsdale, Onsite', 'Scottsdale, AZ'],
    ['detroit, mi', 'Detroit, MI'],
    ['Onsite in Wilmington, Massachusetts', 'Wilmington, MA'],
    ['London Hybrid, London, United Kingdom', 'London, United Kingdom'],
    ['Remote, New York, United States', 'New York'],
    ['Houston-Tx', 'Houston, TX'],
  ])('%s → %s', (from, to) => expect(placesIn(from).map(shortPlace)).toEqual([to]));

  it.each(['Remote (IN)', 'Remote - Global', 'Remote - US & Canada, United States', 'Remote - US: Select locations', 'National (US)', 'Home Office', 'West Virginia', 'Remote in San Francisco Bay Area, Los Angeles, Seattle'])('%s stays', (place) => expect(placesIn(place)).toEqual([place]));
});

describe('offices and codes written as places', () => {
  it.each([
    ['New York Office, New York, United States', 'New York, NY'],
    ['San Jose Office (First St), California, United States', 'San Jose, CA'],
    ['Hub - San Francisco, California, United States', 'San Francisco, CA'],
    ['USA - Portland, OR', 'Portland, OR'],
    ['MN-Mankato', 'Mankato, MN'],
    ['Nevada, Las Vegas', 'Las Vegas, NV'],
    ['Florham Park - New Jersey - United States', 'Florham Park, NJ'],
    ['Irvine, Ca', 'Irvine, CA'],
    ['MD', 'Maryland'],
    // Not a town the list knows, a street, or a code that could be a country's.
    ['Clover Business Office, CA, United States', 'Clover Business Office, CA, United States'],
    ['665 Clyde Avenue, Mountain View, CA', '665 Clyde Avenue, Mountain View, CA'],
    ['IN', 'IN'],
  ])('%s is %s', (raw, want) => expect(placesIn(raw)).toEqual([want]));
});

describe('a town and what the employer calls the spot', () => {
  it('is the town', () => {
    for (const [said, town] of [
      ['Splendido (Tucson, AZ)', 'Tucson, AZ'],
      ['Robot Ranch (Austin, TX), Texas, United States', 'Austin, TX'],
      ['Las Vegas, NV (Fully Onsite), Nevada, United States', 'Las Vegas, NV'],
      ['Childress, TX - (Onsite Yard)', 'Childress, TX'],
    ])
      expect(placesIn(said!)).toEqual([town]);
    // Two towns in two states, or a town nobody has heard of, stay as written.
    expect(placesIn('Boston, MA - New York, NY')).not.toEqual(['Boston, MA']);
    expect(placesIn('Qqqville, TX (North)')).toEqual(['Qqqville, TX (North)']);
  });
  it('Puerto Rico is the US, a street in Brighton is not', () => {
    expect(countryOf(['San Juan, Hato Rey'])).toBe('us');
    expect(countryOf(['New England Quarter, Brighton and Hove, United Kingdom'])).toBe('intl');
  });
});

describe('two states, and a state written twice', () => {
  it('"Georgia, North Carolina" is two states, "Nevada, Missouri" a town', () => {
    expect(placesIn('Georgia, North Carolina')).toEqual(['Georgia', 'North Carolina']);
    expect(placesIn('New York, New Jersey, United States')).toEqual(['New York', 'New Jersey']);
    expect(placesIn('Nevada, Missouri')).toEqual(['Nevada, Missouri']);
    expect(placesIn('Indiana, PA')).toEqual(['Indiana, PA']);
    expect(placesIn('Washington, District of Columbia')).toEqual(['Washington, DC']);
  });
  it('"Katy TX, TX" is Katy, TX', () => {
    expect(placesIn('Katy TX, TX')).toEqual(['Katy, TX']);
    expect(placesIn('Los Angeles CA, California, United States')).toEqual(['Los Angeles, California, United States']);
    expect(placesIn('San jose, CA')).toEqual(['San Jose, CA']);
    expect(placesIn('Connecticut CT, CT')).toEqual(['Connecticut']);
    expect(placesIn('Eastern PA, PA')).toEqual(['Eastern PA, PA']);
    expect(placesIn('D.C., Washington, United States')).toEqual(['Washington, DC']);
  });

  it('a whole state, however it is said', () => {
    for (const [from, to] of [['Statewide, WI', 'Wisconsin'], ['Various, VA', 'Virginia'], ['Multiple Locations, TX', 'Texas'], ['Remote (New York), NY', 'New York, United States'], ['KCMO, MO', 'Kansas City, MO'], ['Remote (National)', 'Remote'], ['Remote or Anywhere in the Continental US', 'Remote (United States)']] as const) expect(placesIn(from), from).toEqual([to]);
  });

  it('a list of cities is that many places', () => {
    expect(placesIn('US-Chicago, US-Seattle, US-San Francisco')).toEqual(['Chicago, IL', 'Seattle, WA', 'San Francisco, CA']);
    expect(placesIn('US-SF, US-NYC')).toEqual(['San Francisco, CA', 'New York, NY']);
    expect(placesIn('New York, Chicago, San Francisco')).toEqual(['New York, NY', 'Chicago, IL', 'San Francisco, CA']);
    expect(placesIn('Brooklyn, New York')).toEqual(['Brooklyn, NY']);
    expect(placesIn('Albany, New York')).toEqual(['Albany, NY']);
    expect(placesIn('Washington DC, Maryland, United States')).toEqual(['Washington, DC']);
  });

  it('several places joined in words are that many places, and a part of town is not', () => {
    const lists: Array<[string, string[]]> = [
      ['San Francisco or New York', ['San Francisco, CA', 'New York, NY']],
      ['Seattle, WA & New York City', ['Seattle, WA', 'New York, NY']],
      ['Chicago, IL or NYC', ['Chicago, IL', 'New York, NY']],
      ['Any Office (Fremont, CA, Salem, OR, or Pittsburgh, PA)', ['Fremont, CA', 'Salem, OR', 'Pittsburgh, PA']],
      ['San Francisco, CA, New York, NY, Portland, OR, or Remote within Canada or United States', ['San Francisco, CA', 'New York, NY', 'Portland, OR']],
      ['Emeryville, or Santa Clara, California', ['Emeryville, CA', 'Santa Clara, CA']],
      ['Norton/Barberton, OH', ['Norton, OH', 'Barberton, OH']],
      ['La Jolla, San Diego, CA', ['La Jolla, San Diego, CA']],
      ['Union Square, New York City, NY, United States', ['Union Square, New York, NY']],
      ['Woodbury, Nassau County, New York, United States', ['Woodbury, NY']],
    ];
    for (const [from, to] of lists) expect(placesIn(from), from).toEqual(to);
  });

  it('a building beside its town, and the town inside a name for the spot', () => {
    const names: Array<[string, string]> = [
      ['Lark Baton Rouge, Baton Rouge, Louisiana, United States', 'Lark Baton Rouge, Baton Rouge, LA'],
      ['Lakeside Academy, Cleveland, OH', 'Lakeside Academy, Cleveland, OH'],
      ['TX-Plano Legacy', 'Plano, TX'],
      ['Greater Houston, TX', 'Houston, TX'],
      ['Denver Metropolitan Area, CO', 'Denver, CO'],
      ['Greater Detroit Metropolitan Area, MI', 'Detroit, MI'],
      ['Los Angeles (Torrance), CA', 'Los Angeles (Torrance), CA'],
      ['Remote-Friendly (Travel-Required)', 'Remote'],
      ['Remote (Select Territories, USA), USA', 'Remote (United States)'],
      ['US Virgin Islands, Virgin Islands', 'US Virgin Islands'],
      ['IL Chicago', 'Chicago, IL'],
      ['Taylor (TX)', 'Taylor, TX'],
      ['Dallas, TX Area', 'Dallas, TX'],
      ['Washington DC, United States, Washington, DC', 'Washington, DC'],
    ];
    for (const [from, to] of names) expect(placesIn(from), from).toEqual([to]);
  });
});

it('shows no sentence about the job as its place', () => {
  expect(placesIn('The base location of this position is at the individual’s home office. This position does, however, require travel')).toEqual([]);
  expect(placesIn('OPEN AVAILABILITY REQUIRED')).toEqual([]);
  expect(placesIn('South Shore, MA')).toEqual(['South Shore, MA']);
});

it('reads a row of state codes, and a part of a state set off by a comma', () => {
  expect(placesIn('NY, US, CA, IL, US')).toEqual(['New York, United States', 'California, United States', 'Illinois, United States']);
  expect(placesIn('Southern, California, United States')).toEqual(['Southern California']);
  expect(placesIn('Central, LA').map(shortPlace)).toEqual(['Central, LA']);
});
