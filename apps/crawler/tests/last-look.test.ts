import { expect, it } from 'vitest';
import { fieldOf, levelOf } from '../src/classify.ts';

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

it.each([
  ['Case Manager/Service Coordinator', 'healthcare'], ['Business Immigration Case Coordinator (Paralegal)', 'legal'], ['Case Management and Workplace Experience Coordinator', 'admin'],
  ['Clinic Assistant', 'healthcare'], ['Manager, Residential Assistant Property', 'admin'], ['Specialty Associate Team Leader (Vitamins, Nutrition Assistant Department Manager)', 'hospitality'],
  ['Kennel Assistant', 'hospitality'], ['Room Service Order Taker', 'hospitality'], ['Order Taker', 'admin'], ['Recreation Coordinator', 'hospitality'],
  ['Press Assistant (day shift)', 'trades'], ['Assistant Greenhouse Grower', 'trades'], ['Federal Personnel Assistant', 'people'], ['Assistant Treasurer', 'finance'],
  ['Student Success Coordinator', 'education'], ['SharePoint Admin.', 'it'], ['Quality Control Clerk', 'qa'], ['Rental Coordinator', 'admin'],
  // Laboratories that test patients, and those that do research.
  ['Med Lab Asst I CPT', 'healthcare'], ['Lab Assistant I - Histology', 'healthcare'], ['Scientist – Histology', 'science'], ['Laboratory Technician', 'science'],
  // Who leads engineers of things you can touch, and who builds what runs on a computer.
  ['Transmission Engineering Manager', 'engineering'], ['Engineering Manager, FPGA', 'engineering'], ['Engineering Manager, Payments', 'software'], ['Engineering Manager, Program Enablement', 'software'],
  ['Engineering Manager, AI for Member Systems — Page Construction', 'software'], ['Senior DataOps Engineer', 'software'], ['Salesforce Integration Engineer 4', 'software'], ['Technology Architect', 'software'],
  ['Hardware Reliability Engineer', 'engineering'], ['Systems Integrations Engineer', 'engineering'], ['Senior Licensed Architect - Public Works', 'engineering'],
  ['Community Support Specialist', 'healthcare'], ['Customer Support Specialist', 'support'], ['Room Service Telephone Operator', 'hospitality'], ['Literacy Support Specialist', 'education'],
  ['IT Field Tech', 'it'], ['2027 Video Board Camera Operator', 'marketing'], ['Conference Services Attendant', 'hospitality'], ['Preschool Aide (mornings)', 'education'],
  ['VP, Senior Underwriter, Cyber', 'finance'], ['Senior Finite Element Analyst', 'engineering'], ['Strategic Communications Instructor', 'education'],
  // Jobs that didn't fit their employer: a kitchen job at a builder, a doctor's job at a bank.
  ['Pile Driving Crew Member', 'trades'], ['Kitchen Install Helper', 'trades'], ['Tool Crib Attendant', 'trades'], ['NOC Shift Supervisor', 'it'], ['VP of Retail Banking', 'finance'],
  ['Local CDL-A Milk Hauler', 'trades'], ['Healthcare Business Banking Relationship Manager', 'finance'], ['Subrogation Recovery Specialist', 'finance'], ['Associate Principal, Architect - Healthcare', 'engineering'],
  ['Staff Industrial Hygienist', 'science'], ['Dental Hygienist', 'healthcare'], ['Process Coach-Tool & Die', 'trades'], ['Daycare Center Lead Teacher - S. Alma School Rd.', 'education'],
  ['Senior Applied Scientist', 'data'], ['Applied Scientist, Life Sciences - Genomics', 'science'], ['Radiation Physicist', 'healthcare'], ['Director, Competitive Intelligence', 'marketing'],
  ['Master Control Operator', 'marketing'], ['Production Support Associate - 3rd Shift', 'trades'], ['Manager, Highway Design', 'engineering'], ['Pharmacy Compounding QA Coordinator', 'healthcare'],
] as const)('%s is %s, read by its other words', (title, field) => expect(fieldOf(title)).toBe(field));

// Titles whose words are mostly seen in another kind of work, and beside each the ones that must stay where they were.
it.each([
  ['Health Technician (Audiology)', 'healthcare'], ['Machine Health Technician', 'trades'], ['Emergency Center Technician', 'healthcare'], ['PET/ NUC technologist', 'healthcare'],
  ['Post Production Manager - Moody, AL', 'trades'], ['Bakery Order Writer (Buyer / Inventory Replenishment)', 'hospitality'], ['Flex Team Technician – Produce & Floral', 'hospitality'],
  ['IT Analyst', 'it'], ['SOX IT Analyst', 'data'], ['Senior Analyst, Enterprise Service Desk', 'it'], ['Decision Support Analyst', 'data'], ['Sr Analyst, Accounting', 'finance'],
  ['Information Technology Support Specialist', 'it'], ['Customer Service Representative', 'support'], ['Service Desk Associate', 'support'], ['Fleet Support Engineer - Thermal Systems', 'engineering'],
  ['Senior Technical Consultant', 'software'], ['Regional Technical Consultant - Geotechnical', 'operations'], ['Network Operations Center (NOC) Engineer', 'it'], ['Credentialing and Network Operations Lead', 'operations'],
  ['Senior R&D Engineer', 'engineering'], ['Scientist, Software Engineering', 'software'], ['Computer Scientist', 'software'], ['Decision Scientist', 'data'], ['Hydrotester', 'trades'],
  ['Production Scheduler', 'operations'], ['Project Scheduler', 'product'], ['Okta Administrator', 'it'], ['Programmatic Coordinator', 'marketing'], ['Assistant Educator', 'education'], ['MDS Care Plan Coordinator', 'healthcare'],
  ['Executive Assistant - Information Technology & Legal', 'admin'], ['Executive Assistant - Human Capital', 'admin'], ['Membership Recruitment Coordinator', 'admin'], ['Recruitment Coordinator', 'people'],
  ['Compliance Engineer', 'engineering'], ['Quality & Compliance Manager', 'qa'], ['Senior Mortgage Compliance & Quality Control Lead', 'legal'], ['PCI Compliance Consultant', 'security'],
  ['Growth Engineer', 'software'], ['AI Development Editor', 'marketing'], ['Social Media Marketing / Leasing Consultant', 'sales'], ['Meta Ads Account Manager', 'marketing'],
  ['Artificial Intelligence Associate Director', 'data'], ['Artificial Intelligence Security Analyst', 'security'], ['Caregivers for Immediate Staffing', 'healthcare'], ['Caregiver Recruiter', 'people'],
  ['Cemetery Caretaker', 'trades'], ['Assistant United States Attorney-Health Care Fraud', 'legal'], ['Front-End Loader Operator', 'trades'], ['Front-End Developer', 'software'],
  ['Floral Designer', 'hospitality'], ['Designer II', 'design'], ['Product Designer II', 'design'], ['Model Maker II', 'trades'], ['Model Maker, Industrial Design', 'design'],
  ['Revenue Enablement Manager', 'sales'], ['Director of Revenue Cycle', 'finance'], ['General Liability Claims Adjuster', 'finance'], ['General Liability Associate', 'legal'], ['Specimen Collector', 'healthcare'],
  ['Director, Clinical Pharmacology', 'science'], ['Translational Radiation Oncologist', 'healthcare'], ['Building Automation (BAS) Programmer', 'engineering'], ['Laser Programmer', 'trades'],
  ['EHS Teacher', 'education'], ['Diesel Fleet Mechanics', 'trades'], ['Fracture Mechanics Consultant', 'engineering'], ['Laboratory Assistant (Per Diem, Day Shift)', 'healthcare'], ['Program Controls Specialist', 'operations'], ['Quality Systems Manager', 'qa'],
  ['Databricks Architect', 'data'], ['HealthShare Engineer (Remote)', 'software'], ['GTM Systems Engineer', 'software'], ['Manager, Engineering - Front End', 'software'], ['Front End / Brake Technician', 'trades'],
  ['Azure Engineer', 'it'], ['VoIP Engineer', 'it'], ['Senior SOC Engineer', 'security'], ['Hyperbaric Technician I', 'healthcare'], ['Survey Data Technician', 'engineering'], ['SOX Analyst', 'finance'], ['AR Analyst', 'finance'],
  ['Senior People Operations Analyst', 'people'], ['Senior Paid Search Analyst', 'marketing'], ['Computer System Analyst', 'it'], ['Statistics Instructor - Adjunct', 'education'], ['CDL Instructor - Class A', 'trades'],
  ['School Bus Trip Driver', 'trades'], ['School Age Teacher/ Bus Driver', 'education'], ['Residential Rehab Educator', 'healthcare'], ['Lactation Specialist', 'healthcare'], ['FT Dishwasher / Kitchen Porter', 'hospitality'],
  ['Apparel Quality Specialist - Part Time', 'hospitality'], ['Automotive Paint Quality Supervisor (2nd Shift)', 'trades'], ['Paint Quality Engineer', 'qa'], ['Test Scheduling & Precertification Specialist', 'healthcare'],
  ['OR Support Services Assistant Days Full Time', 'healthcare'], ['Youth Advocate - Per Diem - Coastal ERP', 'healthcare'], ['Regional Product Support Sales Manager-Heavy Equipment', 'sales'], ['Tool Room Attendant', 'trades'],
] as const)('%s is %s, not what one of its words says', (title, field) => expect(fieldOf(title)).toBe(field));

it.each([
  ['Principal (27/28 School Year)', 'lead'], ['Principal 2027 - 2028', 'lead'], ['Principal, Valverde Elementary', 'lead'], ['Principal (2026-2027 SY), Smith-Barnes Elementary', 'lead'],
  ['NEO Lower - K-8th Grade Principal', 'lead'], ['2027-2028 Founding Principal', 'lead'], ['2027-28 Vice-Principal of STEM', 'lead'],
  ['Principal Engineer', 'senior'], ['Principal, Private Equity', 'senior'], ['Principal, Architect - Education', 'senior'], ['Principal, Customer Education GTM', 'senior'],
] as const)('%s: who heads a school leads it (%s)', (title, level) => expect(levelOf(title)).toBe(level));

it.each([
  // Towns and counties
  ['Firefighter, Recruit', 'security'], ['Firefighter/Paramedic', 'healthcare'], ['Fire Inspector/Investigator - Part Time', 'security'], ['Police Trainee', 'security'], ['Chief of Police', 'security'],
  ['Probationary Deputy 3rd Class', 'security'], ['Deputy Jailer', 'security'], ['Police Records Clerk', 'admin'], ['Emergency Telecommunicator', 'operations'], ['911 Emergency Communications Dispatcher', 'operations'],
  ['Deputy Public Defender', 'legal'], ['Deputy Assessor', 'operations'], ['Permit Technician', 'admin'], ['Traffic Signal Technician', 'trades'],
  ['Hearing & Vision Technician 1', 'healthcare'], ['Splash Pad Attendant - Summer Seasonal', 'hospitality'], ['Landfill Manager', 'trades'],
  // Hospitals and animal shelters
  ['Central Sterilizing Technician', 'healthcare'], ['Release of Information Technician', 'admin'], ['Building Services Technician', 'trades'], ['Laundry Technician', 'hospitality'], ['Dietary Assistant', 'hospitality'],
  ['Vet Assistant II', 'healthcare'],
  // Hotels, casinos, gyms and thrift stores
  ['Room Inspector', 'hospitality'], ['Building Inspector', 'engineering'], ['Main Banker', 'hospitality'], ['Universal Banker', 'finance'], ['Basketball Court Monitor', 'hospitality'], ['Court Reporter', 'legal'],
  ['Donation Pricing Associate', 'hospitality'],
  // Shops, food makers and car dealers
  ['Customer Service & E-Commerce Supervisor - Full Time', 'hospitality'], ['Customer Service Supervisor', 'support'], ['Team Leader / Team Trainer', 'hospitality'], ['Technical Trainer', 'people'],
  ['Consumer Safety Inspector', 'qa'], ['2nd Shift QC Technician', 'qa'], ['Safety Technician', 'operations'], ['Building Technician', 'trades'], ['Building Automation Technician', 'engineering'],
  ['Suspension/Lift Technician', 'trades'], ['Automotive Sales Lot Attendant/Porter', 'trades'], ['Interior Cleaning Specialist', 'trades'], ['Interior Designer', 'design'], ['Quicklane Advisor', 'trades'],
  ['Wire Harness Assembler with Career Path for Growth', 'trades'], ['Substitute Cafeteria Worker', 'hospitality'], ['Fitness Counselor', 'hospitality'], ['Front Desk/Technician', 'healthcare'],
  // Banks and colleges
  ['Member Care Advocate', 'support'], ['Credit Counselor', 'finance'], ['Student Teller', 'finance'], ['Lecturer of Finance', 'education'], ['Civil Engineer Instructor - Adjunct', 'education'],
  ['Instructional Specialist-CDL Program', 'education'], ['Senior Customer Success Manager, Axon 911', 'support'],
  // Schools, food halls and factories
  ['Noon Aide/Recess Monitor', 'education'], ['Playground Monitor', 'education'], ['Lead Line Cook - Warehouse Food Hall', 'hospitality'], ['Electrical Assembly & Wiring Associate', 'trades'], ['Electrical Foreperson', 'trades'],
  // The trade is civil or electrical, the work is by hand
  ['Civil Craft Laborer - Swift Plains', 'trades'], ['Civil Craft Operator - Swift Plains', 'trades'], ['Licensed Electrical Journeyman - Nationwide', 'trades'], ['Residential Electrical Installer', 'trades'],
  ['Aircraft Structural Mechanic', 'trades'], ['Mechanical Helper', 'trades'], ['Lead, Inspector/Packer', 'trades'], ['Fracture Mechanics Consultant', 'engineering'], ['Engineering Helper', 'engineering'], ['Survey Crew Chief', 'engineering'],
  ['Electrical Engineer', 'engineering'],
] as const)('%s is %s, as its employer means it', (title, field) => expect(fieldOf(title)).toBe(field));

it.each([
  // Short forms of FedEx, UPS and Dollar General
  ['PH - Switcher PT', 'trades'], ['Veh Tech/Trainee-1', 'trades'], ['Part Time Preload Supervisor', 'operations'], ['PT Hub Supervisor', 'operations'], ['Ops Supervisor - Station', 'operations'],
  ['Field Linehaul Support Rep-5', 'operations'], ['Recpricing Lead Assoc-DG MKT', 'hospitality'], ['Assistant FRNT End Lead Assoc-DG MK', 'hospitality'], ['Framing Manager', 'hospitality'],
  ['Early Talent - 2027 - D63 San Francisco Bay - Store Leadership Trainee', 'hospitality'], ['Early Talent Recruiter', 'people'],
  // Homes for older people
  ['Resident Engagement Assistant', 'healthcare'], ['Resident Assistants/ Med Techs', 'healthcare'], ['Director of Activities', 'healthcare'], ['Resident Services Coordinator', 'admin'],
  ['Electromagnetic Effects Test Engineer', 'engineering'], ['Test Engineer', 'qa'], ['Analyst (Jr Software Engineer)', 'software'],
] as const)('%s is %s, spelled out', (title, field) => expect(fieldOf(title)).toBe(field));
