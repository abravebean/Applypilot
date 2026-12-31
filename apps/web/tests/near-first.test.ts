import { expect, it } from 'vitest';
import { DEFAULT_FILTERS, sortJobs, useCities, type Job } from '../src/shared.ts';

const today = '2026-12-31';
const job = (id: string, title: string, place = '', over: Partial<Job> = {}): Job =>
  ({ id, title, company: id, posted: today, flags: 0, skills: [], otherPlaces: [], states: [], place, location: place, workplace: 'onsite', field: 'trades', level: 'entry', yearsMin: null, pay: null, country: 'us', ...over }) as unknown as Job;
const order = (rows: Job[], f: Partial<typeof DEFAULT_FILTERS>) => sortJobs(rows, { ...DEFAULT_FILTERS, ...f }, today).map((j) => j.id);

it('jobs in the city come before ones 20 miles out that are a little newer', () => {
  useCities(new Map([['memphis, TN', [35.15, -90.05]], ['arlington, TN', [35.3, -89.66]]]) as never);
  const near = { places: ['Memphis, TN'], within: 25, q: 'warehouse' };
  expect(order([job('far', 'Warehouse Worker', 'Arlington, TN'), job('here', 'Warehouse Worker', 'Memphis, TN', { posted: '2026-12-22' })], near)).toEqual(['here', 'far']);
  // Much older is another matter.
  expect(order([job('old', 'Warehouse Worker', 'Memphis, TN', { posted: '2026-11-20' }), job('far', 'Warehouse Worker', 'Arlington, TN')], near)).toEqual(['far', 'old']);
});

it('a search for the work puts those who run the place after those who do it', () => {
  const rows = [job('boss', 'Warehouse Manager'), job('worker', 'Warehouse Worker', '', { posted: '2026-12-20' })];
  expect(order(rows, { q: 'warehouse' })).toEqual(['worker', 'boss']);
  expect(order(rows, { q: 'warehouse manager' })[0]).toBe('boss');
  // In an office a manager may run only a campaign.
  const office = [job('boss', 'Social Media Manager', '', { field: 'marketing' }), job('b', 'Social Media Writer', '', { field: 'marketing', posted: '2026-12-20' })];
  expect(order(office, { q: 'social media' })).toEqual(['boss', 'b']);
});
