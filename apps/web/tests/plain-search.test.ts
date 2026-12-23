import { describe, expect, it } from 'vitest';
import { readPlain } from '../src/plain-search.ts';

const PLACES = ['New York, NY', 'Austin, TX', 'Portland, OR', 'Portland, ME', 'San Francisco, CA', 'Kansas City, MO'];
const read = (t: string) => readPlain(t, PLACES);

describe('a sentence typed in the search box', () => {
  it.each([
    ['remote nurse jobs in Texas over $80k', { q: 'nurse', workplaces: ['remote'], states: ['TX'], payMin: 80_000 }],
    ['I want a part-time cashier job in Austin', { q: 'cashier', kinds: ['part'], places: ['Austin, TX'] }],
    ['software engineer in Portland, ME', { q: 'software engineer', places: ['Portland, ME'] }],
    ['software engineer in Portland', { q: 'software engineer', places: ['Portland, OR'] }],
    ['entry level data analyst paying at least $70,000', { q: 'data analyst', levels: ['entry'], payMin: 60_000 }],
    ['warehouse jobs over $25 an hour', { q: 'warehouse', payMin: 40_000 }],
    ['welder jobs in West Virginia', { q: 'welder', states: ['WV'] }],
    ['teacher jobs in TX posted this week', { q: 'teacher', states: ['TX'], posted: '7' }],
    ['accountant in NYC', { q: 'accountant', places: ['New York, NY'] }],
    ['work from home customer service', { q: 'customer service', workplaces: ['remote'] }],
    ['analyst in Washington DC', { q: 'analyst', states: ['DC'] }],
    ['jobs with no degree in Ohio', { q: '', noDegree: true, states: ['OH'] }],
    ['warehouse jobs with no experience in Ohio', { q: 'warehouse', noExperience: true, states: ['OH'] }],
    ['no experience needed remote jobs', { q: '', noExperience: true, workplaces: ['remote'] }],
    ['entry level sales jobs without experience', { q: 'sales', levels: ['entry'], noExperience: true }],
    ['engineer jobs with visa sponsorship', { q: 'engineer', visa: 'yes' }],
    ['marketing internships in New York', { q: 'marketing', levels: ['intern'], states: ['NY'] }],
  ])('%s', (text, want) => expect(read(text)).toEqual(want));

  it.each(['registered nurse', 'nurse', 'senior living nurse', 'account manager', 'jobs under $50k', 'Work in or out', '401k specialist', 'python developer', '', '🚀'])('leaves "%s" as typed', (text) => expect(read(text)).toBeNull());
});
