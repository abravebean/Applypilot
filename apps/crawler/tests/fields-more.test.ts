import { describe, expect, it } from 'vitest';
import { fieldOf, isPlaceholder } from '../src/classify.ts';

describe('categories for titles that used to be misfiled', () => {
  it.each([
    // Technicians by what they work on, not all "engineering".
    ['Registered Behavior Technician (RBT)', 'healthcare'],
    ['Now Hiring Behavior Technicians: Paid Training', 'healthcare'],
    ['MRI Technologist', 'healthcare'],
    ['Sterile Processing Technician', 'healthcare'],
    ['Pharmacy Technician', 'healthcare'],
    ['Heavy Equipment Field Technician (Mechanic)', 'trades'],
    ['Garage Door Technician - Residential', 'trades'],
    ['Nail Technician', 'hospitality'],
    ['IT Technician', 'it'],
    ['Data Center Technician', 'it'],
    ['Quality Control Technician', 'qa'],
    ['Electronics Technician', 'engineering'],
    ['Optical Technician', 'engineering'],
    ['Optical Technician / Optician', 'healthcare'],
    ['Field Tech Support Specialist', 'support'],
    // Analysts by what they analyze.
    ['Senior Financial Analyst, FP&A', 'finance'],
    ['Compensation Analyst', 'people'],
    ['Compliance Analyst', 'legal'],
    ['Business Analyst', 'data'],
    ['Data Center Project Manager', 'product'],
    // More than one opening.
    ['Truck Drivers', 'trades'],
    ['Real Estate Agents - Get Paid to Show Rentals', 'sales'],
    ['Childcare Teachers', 'education'],
    // Used to be "Other".
    ['General Manager', 'operations'],
    ['Branch Manager', 'operations'],
    ['Program Director', 'product'],
    ['Pipe Layer', 'trades'],
    ['Part-Time Nanny', 'education'],
    ['Hospice Aide', 'healthcare'],
    ['Private Investigator', 'security'],
    ['Employee Relations Specialist', 'people'],
    ['Investor Relations Associate', 'finance'],
    ['Proposal Manager', 'sales'],
    ['Wedding Photographer', 'marketing'],
    ['Professional Land Surveyor', 'engineering'],
    ['Agronomist', 'science'],
    ['Patent Agent', 'legal'],
    ['Head of IT', 'it'],
    // A title that names no kind of work stays there.
    ['Director', 'other'],
    ['Senior Manager', 'other'],
    ['Summer Intern', 'other'],
  ])('%s → %s', (title, want) => expect(fieldOf(title)).toBe(want));
});

describe('postings that are not a job', () => {
  it.each(['General Application', 'Open Application - Berlin', 'General Interest - Engineering', 'Expression of Interest', 'Speculative Application', 'Join Our Team!', 'Future Opportunities', 'Talent Community'])('%s', (t) => expect(isPlaceholder(t)).toBe(true));
  it.each(['General Manager', 'Join our team as a Registered Nurse', 'Application Developer', 'Future Opportunities Program Manager', 'Applications Engineer', 'Talent Partner'])('a job: %s', (t) => expect(isPlaceholder(t)).toBe(false));
});
