import { describe, expect, it } from 'vitest';
import { fieldOf, isPlaceholder, levelFor } from '../src/classify.ts';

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
    ['Fully Remote - Policy Enrollment Representative', 'sales'],
    ['Family Services Representative - Work From Home', 'sales'],
    ['Personal Lines Producer - Tampa, FL', 'sales'],
    ['Executive Producer', 'marketing'],
    ['Part Time Community Navigator (Lihue, HI)', 'healthcare'],
    ['Part Time Babysitter – Glendale, CA', 'education'],
    ['Enrollment Specialist', 'education'],
    ['Payer Enrollment Specialist', 'other'],
    ['Center Director - Early Learning & Child Care', 'education'],
    ['Distribution Center Manager', 'operations'],
    ['Mobile Dog Groomer', 'hospitality'],
    ['Crew Leader, Erosion Control', 'trades'],
    ['Part-Time Firefighter', 'security'],
    ['Senior Surveyor/ Party Chief', 'engineering'],
    ['Career Advisor', 'people'],
    // A title that names no kind of work stays there.
    ['Director', 'other'],
    ['Senior Manager', 'other'],
    ['Summer Intern', 'other'],
  ])('%s → %s', (title, want) => expect(fieldOf(title)).toBe(want));
});

describe('postings that are not a job', () => {
  it.each(['General Application', 'Open Application - Berlin', 'General Interest - Engineering', 'Expression of Interest', 'Speculative Application', 'Join Our Team!', 'Future Opportunities', 'Talent Community', 'Join Our Talent Community - Clinical Roles', 'PPC Manager (Remote US) - Future Opening', 'High School Teacher - General Application', 'Don’t see a role that fits?', 'Submit Your Resume!', 'Work With Us!', 'General Position', 'Summer Internship 2027- Interest Form', 'WISE Waitlist'])('%s', (t) => expect(isPlaceholder(t)).toBe(true));
  it.each(['General Manager', 'Join our team as a Registered Nurse', 'Application Developer', 'Future Opportunities Program Manager', 'Applications Engineer', 'Talent Partner', 'Talent Community Experience Manager', 'Director of Talent Pipeline', 'Join Our Team in Spring, TX: Part Time Behavior Technician', 'Senior Software Engineer (Data Pipeline Team)', 'Cloud Engineer (2 Open Positions)', 'Security Officer - Evergreen', 'Open Porter Position', 'Pipeline Integrity Engineer'])('a job: %s', (t) => expect(isPlaceholder(t)).toBe(false));
});

describe('the level a job is shown at', () => {
  it.each([
    ['Behavior Technician', null, true, 'entry'],
    ['Enterprise Account Executive', 10, false, 'senior'],
    ['Account Executive', 5, false, 'mid'],
    ['Associate Product Manager', 5, false, 'mid'],
    ['Warehouse Associate', 1, false, 'entry'],
    // A title that says its level keeps it.
    ['Entry-level Auto Technician', 5, false, 'entry'],
    ['Scientist I, Research', 8, false, 'entry'],
    ['Senior Accountant', 2, false, 'senior'],
    ['Store Manager', 1, false, 'lead'],
    ['Marketing Intern', 0, true, 'intern'],
    ['Nurse', null, false, 'mid'],
  ] as const)('%s, %s years, none needed: %s → %s', (title, years, none, want) => expect(levelFor(title, years, none)).toBe(want));
});
