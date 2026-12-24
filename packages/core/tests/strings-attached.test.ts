import { describe, expect, it } from 'vitest';
import { employerUnnamed, isOwnContractor, startsIfWon } from '../src/discovery/strings-attached.ts';

describe('a job that starts only if a contract is won', () => {
  it.each([
    'This position is contingent upon contract award.',
    '**Contingent Upon Award**',
    'Status: Active. *Pending Contract Award*',
    'THIS POSITION IS CONTINGENT ON CONTRACT AWARD',
    'Employment is contingent upon contract award and satisfaction of security requirements',
    'This role is contingent upon the award of the contract.',
    'Openings: 3 | Full-time, 100% dedicated | Contingent upon contract award',
    'The position is contingent on a successful contract award.',
    'Contingent Upon Both Contract Award and Customer Approval',
    'This position is contingent on Element 84 receiving the contract award.',
    'Employment is contingent upon task-order award and final requirements.',
    'Actual hiring is contingent upon signed award.',
  ])('yes: %s', (line) => expect(startsIfWon('Analyst', `Join us.\n${line}`)).toBe(true));

  it.each([
    'Position Contingent Upon Contract Award: No',
    'This position is not contingent on contract award; it is funded.',
    'Employment is contingent upon a background check.',
    'You will support contract award and closeout.',
    'This is a grant-funded position and is contingent upon funding availability.',
    'The bonus is contingent upon award of the annual plan.',
    'Offers are contingent on passing a drug test. We are an award-winning company.',
  ])('no: %s', (line) => expect(startsIfWon('Analyst', `Join us.\n${line}`)).toBe(false));
});

describe('an independent contractor', () => {
  it.each([
    'This is a 1099 independent contractor engagement.',
    'Job Type: 1099 Independent Contractor',
    '- Independent contractor position (1099)',
    'This is a full-time 1099 role',
    'Engagement: Independent Contractor (1099)',
    'Independent contractor (1099), approximately 25-35/week',
    'Worker type: 1099 independent contractor assignment',
    'This is an independent contractor position with competitive compensation',
  ])('yes: %s', (line) => expect(isOwnContractor('Therapist', `Join us.\n${line}`)).toBe(true));
  it('reads the title too', () => expect(isOwnContractor('Field Inspector 1099 Contractor', '')).toBe(true));

  it.each([
    'We do not accept 1099 independent consultants.',
    'This position is available as a full time W2 or 1099 contract role.',
    'We will use this to evaluate your application for employment or an independent contractor role, as applicable.',
    'Prepare 1099 forms for contractors and process payroll.',
    'Manage 1099 contractors in the field.',
    'Onboard 1099 contractors.',
  ])('no: %s', (line) => expect(isOwnContractor('Therapist', `Join us.\n${line}`)).toBe(false));
});

describe('an employer the posting does not name', () => {
  it.each([
    ['Project Manager', 'This position is listed on behalf of a partner company, who manages all applications and next steps.'],
    ['CDL-A Driver', 'This position is with a trucking carrier we recruit for. The carrier is named to qualified applicants.'],
    ['Controller', 'Our client, a leading maker of medical devices, is seeking a Controller.'],
    ['Plant Manager', 'We are recruiting on behalf of our client in Ohio.'],
    ['Affiliate Manager', 'Our client is an international online gaming company offering sports betting.'],
    ['Network Engineer', 'We seek an engineer for a confidential public-sector client in Galveston.'],
  ])('%s: %s', (title, text) => expect(employerUnnamed(title, text)).toBe(true));
  it.each([
    ['Caregiver', 'Our client is looking for a caregiver three mornings a week.'],
    ['Account Manager', 'You will negotiate on behalf of our clients and keep them happy.'],
    ['Paralegal', 'Draft letters on behalf of clients.'],
    ['Consultant', 'We work with clients in every industry.'],
  ])('named, or something else is meant: %s: %s', (title, text) => expect(employerUnnamed(title, text)).toBe(false));
});
