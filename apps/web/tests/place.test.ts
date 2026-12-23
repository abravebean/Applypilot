import { describe, expect, it } from 'vitest';
import { citiesIn } from '../src/place.ts';

/** Real ways job boards write where a job is (companies left out). */
const READ: Array<[string, string[]]> = [
  ['Austin, TX', ['Austin, TX']],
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
  ['London, United Kingdom; New York, NY, United States; Singapore', ['New York, NY']],
];
const NONE = ['Texas', 'Washington', 'Remote, TX', 'Remote, California, United States', 'Remote - US', 'United States, CA', 'Multiple Locations, CT', 'United States', 'All of New York State', 'West Texas, TX', 'Northern California', 'Bay Area', 'Portland', 'Kansas City', 'Athens', 'Toronto, ON', 'Paris, France', 'Tbilisi, Georgia', 'Perth, WA, Australia', 'Vancouver, British Columbia', ''];

describe('the city a posting names', () => {
  it.each(READ)('%s', (location, cities) => expect(citiesIn(location)).toEqual(cities));
  // A state, a region or a name many states have is not guessed at.
  it.each(NONE)('no city: %s', (location) => expect(citiesIn(location)).toEqual([]));
});
