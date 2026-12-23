import { describe, expect, it } from 'vitest';
import { tidyTitle } from '../src/title.ts';

describe('tidy job titles', () => {
  it.each([
    ['REGISTERED NURSE - FULL TIME', 'Registered Nurse - Full Time'],
    ['RN CASE MANAGER - HOME HEALTH - 10506', 'RN Case Manager - Home Health'],
    ['CDL-A TRUCK DRIVER (OTR)', 'CDL-A Truck Driver (OTR)'],
    ['DIRECTOR OF SALES AND MARKETING', 'Director of Sales and Marketing'],
    ['MAINTENANCE TECHNICIAN II - 1ST SHIFT', 'Maintenance Technician II - 1st Shift'],
    ['WAREHOUSE ASSOCIATE - DAYTON, OH', 'Warehouse Associate - Dayton, OH'],
    ["CHILDREN'S LIBRARIAN", "Children's Librarian"],
    ['MSTC INSTRUCTOR', 'MSTC Instructor'],
    ['** Now Hiring: Line Cook **', 'Now Hiring: Line Cook'],
    ['🚀 Software Engineer 🚀', 'Software Engineer'],
    ['Line  Cook   ( Nights )', 'Line Cook (Nights )'.replace(' )', ')')],
    ['104482 - Staff Accountant', 'Staff Accountant'],
    ['Staff Accountant (JR104482)', 'Staff Accountant'],
    ['Staff Accountant - Req #104482', 'Staff Accountant'],
    ['[2026-11873] Staff Accountant', 'Staff Accountant'],
    ['LCSW - IN', 'LCSW - IN'],
    ['AUDIO-VISUAL (AV) TECHNICIAN (DAYS)', 'Audio-Visual (AV) Technician (Days)'],
    ['AUXILIAR DE MANTENIMIENTO', 'Auxiliar de Mantenimiento'],
    ['Benefits Specialist, Req #1508', 'Benefits Specialist'],
    ['RN - Med Surg (per diem) #4474', 'RN - Med Surg (per diem)'],
    ['Journeyman Plumber *4-Day Work Week*', 'Journeyman Plumber 4-Day Work Week'],
    ['Diesel Technician - Hiring Urgently!!!', 'Diesel Technician - Hiring Urgently!'],
    ['Medical Support Executive ,Telugu', 'Medical Support Executive, Telugu'],
    ['Copy of XRay Tech', 'XRay Tech'],
    ['Teachers, Your Classroom Awaits! 🎉 Special Education', 'Teachers, Your Classroom Awaits! Special Education'],
  ])('%s', (from, to) => expect(tidyTitle(from)).toBe(to));

  it.each([
    'Senior Software Engineer, C++',
    'Summer Intern 2027',
    'Teacher - Candidate Pool 2026-2027',
    'Elementary School Teacher (2027-2028)',
    'Certified Financial Planner®',
    'Principal UX Designer - MONOPOLY GO!',
    'Projektleiter*in Vertrieb',
    'Technician - C++ / C#',
    'Service Washer - 1201',
    'EMT',
    'HVAC/R',
    'iOS Engineer',
    'Registered Nurse (RN)',
    'Dishwasher - $18/hour',
    'F-16 Avionics Technician',
    'Développeur logiciel',
    '12345',
  ])('leaves alone: %s', (t) => expect(tidyTitle(t)).toBe(t));
});
