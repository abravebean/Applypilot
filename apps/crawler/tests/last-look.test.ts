import { expect, it } from 'vitest';
import { fieldOf } from '../src/classify.ts';

it.each([
  // Someone who helps run a café, a bank's branch or a clinic works there, not in an office.
  ['Assistant Cafe Manager', 'hospitality'], ['Assistant Slot Shift Manager - Palace', 'hospitality'], ['Assistant Director of Banquets', 'hospitality'],
  ['Assistant Clinic Manager', 'healthcare'], ['Assistant Unit Director - Pediatric PACU', 'healthcare'], ['Assistant Plant Manager', 'trades'],
  ['Assistant Director of Annual Giving', 'marketing'], ['Assistant Director of Admissions', 'education'], ['Child Development Center Assistant Director', 'education'],
  ['Specialty Associate Team Leader (Beer, Wine, Cheese Assistant Department Manager)', 'hospitality'],
  // These do work in the office, or their title doesn't say where they work.
  ['Assistant to the Director of Banquets', 'admin'], ['Executive Assistant and Office Manager', 'admin'], ['Assistant Office Manager', 'admin'],
  ['Family Assistant and Household Manager', 'admin'], ['Assistant Director', 'admin'], ['Assistant Director, Career Management: Supply Chain', 'admin'],
  // Jobs that stood under no kind of work.
  ['Café Ambassador', 'hospitality'], ['Buffet Attendant', 'hospitality'], ['Overnight Stocking', 'hospitality'], ['Carwash/Gas Attendant', 'hospitality'],
  ['Full Time Branch Ambassador - Anacostia', 'finance'], ['PT Package Center Supervisor', 'trades'], ['Lumper', 'trades'], ['Quarry Supervisor', 'trades'],
  ['Domestic Violence Advocate', 'healthcare'], ['Shelter Staff', 'healthcare'], ['Noon Hour Monitor', 'education'], ['Partner - Appellate (Hybrid)', 'legal'],
  // Words that mean something else beside others.
  ['Sportsbook Ticket Writer', 'hospitality'], ['Service Advisor/Writer', 'trades'], ['Customs Entry Writer', 'operations'], ['Technical Writer', 'marketing'],
  ['Unified Communications Administrator', 'it'], ['RF Communications Engineer', 'engineering'], ['Communications Manager', 'marketing'],
  ['DeltaV PLC and Controller Product Engineer', 'engineering'], ['Rooms Controller', 'hospitality'], ['Corporate Controller', 'finance'], ['Finance Manager Inventory Control', 'finance'],
  ['UI Engineer', 'software'], ['UX Designer', 'design'], ['Motion Graphics Designer', 'design'], ['Tech Lead Manager, Motion Planning', 'software'], ['PCB Design Layout Engineer', 'engineering'],
  ['Registered Nurse Preadmissions Testing', 'healthcare'], ['Test Automation Engineer', 'qa'], ['Equity Research Senior Associate - Payments', 'finance'],
  ['Research Engineer, Post-Training', 'data'], ['Research Engineer, Fire Hazards', 'science'], ['Transition of Care Coach', 'healthcare'], ['Kids Care Facilitator', 'education'],
  ['Production Associate Day 1 Benefits', 'trades'], ['Benefits Specialist', 'people'],
] as const)('%s is %s', (title, field) => expect(fieldOf(title)).toBe(field));
