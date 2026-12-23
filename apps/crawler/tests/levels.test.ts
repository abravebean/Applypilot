import { describe, expect, it } from 'vitest';
import { fieldOf, levelOf } from '../src/classify.ts';

/** Titles as real employers write them, from a sample read by eye (DECISIONS 119). */
describe('level from the title', () => {
  it.each([
    ['Kitchen Staff', 'mid'], ['Summer Camp Staff, Waco (2027)', 'mid'], ['Tax Staff', 'mid'], ['Quality Control Staff Member', 'mid'], ['Staff Attorney, Affordable Housing Program', 'mid'],
    ['Staff Software Engineer', 'senior'], ['Senior / Staff Product Engineer', 'senior'], ['Member of Technical Staff', 'senior'], ['Staff Penetration Tester', 'senior'], ['Software Engineer, Staff', 'senior'],
    ['Registered Nurse, Senior Living Visits', 'mid'], ['Part Time Senior Caregiver', 'mid'], ['Primary Care Provider - Senior Health', 'mid'], ['Senior Health Economist', 'senior'], ['Senior Community Manager', 'senior'],
    ['Teachers: K-5', 'mid'], ['Material Handler, 1st shift, Site 3', 'mid'], ['LPN - 1:1', 'mid'], ['Systems Engineer 3', 'senior'], ['Software Engineer 3, Billing Platform', 'senior'], ['[Mid Level] Quality Technician 3 - Phones', 'mid'],
    ['Network Engineer 1 (D26)', 'entry'], ['CDL Driver 1, Class A', 'entry'],
    ['Elementary Assistant Principal', 'lead'], ['High School Principal', 'lead'], ['Principal Engineer', 'senior'],
    ['Postdoctoral Fellow', 'mid'], ['Retail Sales Expert', 'mid'], ['Subject Matter Expert', 'senior'],
    ['Associate Veterinarian', 'mid'], ['New Grad Associate Veterinarian', 'entry'], ['Warehouse Associate', 'entry'],
    ['Medical Assistant Apprenticeship', 'intern'], ['Internship Coordinator', 'mid'],
  ])('%s → %s', (title, level) => expect(levelOf(title)).toBe(level));
});

describe('"contract" as a kind of employment is not law', () => {
  it.each([
    ['(Contract) GTM Recruiter', 'people'], ['Real Estate Photographer, Naples FL (Contract)', 'marketing'], ['CONTRACT - Content Writer', 'marketing'], ['Founding Smart Contract Engineer', 'software'],
    ['Contract Specialist I', 'legal'], ['Senior Contract Manager', 'legal'], ['Contract & Pricing Manager', 'legal'], ['Environmental Services Technician', 'trades'],
  ])('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));
});
