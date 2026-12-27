import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { expect, it } from 'vitest';
import { toJob } from '../src/to-job.ts';

const read = (title: string, locations: string[], description = 'Our team keeps the machines running.') => {
  const j = toJob({ id: 'a', company: 'Acme', workplace: 'remote', posted: '2026-12-20', firstSeen: '2026-12-20', ats: 'greenhouse', yearsMin: null, title, locations, description } as unknown as IndexedJob, '2026-12-26');
  return [j.workplace, j.location, j.country];
};
const US = 'Remote (United States)';

it('work at the customer’s machine or behind a wheel is not remote, whatever its board and text call it', () => {
  expect(read('Field Service Technician', [US], 'This is a fully remote position. Repair machines on-site.')).toEqual(['onsite', 'United States', 'us']);
  expect(read('CNC Field Service Technician', ['AR', US])).toEqual(['onsite', 'Arkansas, United States', 'us']);
  expect(read('CNA / With Hoyer Lift Experience', [US])).toEqual(['onsite', 'United States', 'us']);
  expect(read('Route Relief Driver - CDL Required', ['Alexandria, MN'], 'This fully remote position offers the open road.')).toEqual(['onsite', 'Alexandria, MN', 'us']);
  expect(read('Wind Hub Technician', ['TX, United States'], 'This is a remote position.')).toEqual(['onsite', 'Texas, United States', 'us']);
});

it.each(['Driver Recruiter', 'Virtual CNA', 'Remote Support Field Technician', 'IT Deployment Technician', 'Tower Technician Certification Auditor', 'Caregiver Coach', 'Field Technician Trainer', 'Pharmacy Technician'])('%s stays remote', (title) =>
  expect(read(title, [US])[0]).toBe('remote'));

const LONG = 'You work with our crew and follow the plan of the day. '.repeat(14);
it('deckhands, millwrights and surveillance investigators are not remote when no word of the posting says so', () => {
  expect(read('AB Deckhand', [US], LONG)).toEqual(['onsite', 'United States', 'us']);
  expect(read('Construction Millwright Foreman - Iowa', [US], LONG)).toEqual(['onsite', 'Iowa, United States', 'us']);
  expect(read('Primary Care Physician: Mercer County, NJ', ['United States - Remote'], LONG)).toEqual(['onsite', 'New Jersey, United States', 'us']);
  expect(read('Primary Care Physician: Erie County, NY', ['Orchard Park, United States', 'Buffalo, United States', 'United States - Remote'], LONG).slice(0, 2)).toEqual(['onsite', 'Orchard Park, NY']);
  expect(read('AB Deckhand', ['HQ', US], LONG)).toEqual(['onsite', 'United States', 'us']);
  expect(read('Surveillance Investigator I', ['Toledo, OH', US], 'We also offer remote investigations.')).toEqual(['onsite', 'Toledo, OH', 'us']);
  expect(read('AB Deckhand', [US], `${LONG} You plan the trips from home.`)[0]).toBe('remote');
  expect(read('Veterinarian', [US], `${LONG} You see pets by telehealth.`)[0]).toBe('remote');
});

it('jobs only for people abroad are abroad', () => {
  expect(read('Data Specialist', ['Remote (unspecified)'], 'Must be a Filipino citizen currently residing in the Philippines.')[2]).toBe('intl');
  expect(read('Scheduler', ['NIC', 'Remote (NIC)'])[2]).toBe('intl');
  expect(read('Data Specialist', ['Remote (unspecified)'], 'Must be a United States citizen currently residing in the United States.')[2]).not.toBe('intl');
});

it('"This is not a virtual/remote position" settles it', () => {
  expect(read('Supply Specialist', ['Amarillo, TX, United States'], 'Virtual: This is not a virtual/remote position. Apply by Friday.')[0]).toBe('onsite');
});
