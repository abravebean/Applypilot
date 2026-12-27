import { describe, expect, it } from 'vitest';
import { fieldOf, isPlaceholder, levelFor, levelOf, settleWorkplace } from '../src/classify.ts';

describe('categories for titles that used to be misfiled', () => {
  it.each([
    ['Pipeline Controller I', 'trades'],
    ['Container Delivery', 'trades'],
    ['Entry Level Day Program Specialist', 'healthcare'],
    ['Client Value Partner, Electrical & Industrial Manufacturing', 'sales'],
    ['Student - Teaching Assistant Econ 200W/Finance 200W', 'education'],
    ["Children's Ministry Filmmaker", 'marketing'],
    ['Video Editor and Motion Designer', 'design'],
    ['Extended Day Program Assistant', 'admin'],
    ['Multi-Axis CNC Programmer', 'trades'],
    ["To Go - Traders Pointe Chili's", 'hospitality'],
    ['Assistant Resident Care Director', 'healthcare'],
    ['First Assistant PRN', 'healthcare'],
    ['First Assistant Store Manager', 'hospitality'],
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
    ['PeopleSoft Administrator', 'it'],
    ['Tableau Administrator', 'it'],
    ['Data Center Technician', 'it'],
    ['Quality Control Technician', 'qa'],
    ['Electronics Technician', 'engineering'],
    ['Optical Technician', 'engineering'],
    ['Optical Technician / Optician', 'healthcare'],
    ['Field Tech Support Specialist', 'support'],
    // One word of the title is not the job.
    ['Partnership Senior Tax Associate', 'finance'],
    ['Front Desk Coordinator (Endodontics)', 'healthcare'],
    ['Front Desk Agent', 'hospitality'],
    ['Clinical Testing Psychologist', 'healthcare'],
    ['Histology Assistant 1', 'healthcare'],
    ['Physician Partnerships Manager, Dallas', 'sales'],
    ['Director of Revenue - BDR', 'sales'],
    ['Manager, Account Development', 'sales'],
    ['Senior Manager, Industry Marketing (Physical Site Security)', 'marketing'],
    ['HR Program and Compliance Specialist', 'people'],
    ['(Senior) Biostatistician', 'data'],
    ['Senior Creative Manager - US', 'design'],
    ['Apparel Merchandiser Rock and Roll $30/hr', 'hospitality'],
    ['Area Supervisor for Pool Cleaning Routes', 'trades'],
    ['Emissions Tester Technician', 'trades'],
    // "$23/hr" and "with Benefits" are pay, not HR.
    ['Tradesperson- Painter $23/hr InterContinental Hotel', 'trades'],
    ['RV Parts Advisor – $16–$18/hr, Full-Time with Benefits', 'trades'],
    ['Benefits Specialist', 'people'],
    ['HR Coordinator', 'people'],
    ['Director, G2 HR', 'people'],
    ['Senior Director - Health and Benefits Consulting', 'people'],
    ['Weekday Afternoon ABA Job in Orange, VA | 4-8 PM', 'healthcare'],
    // Clerks and designers by what they work on.
    ['Grocery Night Clerk', 'hospitality'],
    ['Shipping and Receiving Clerk', 'trades'],
    ['Health Unit Coordinator - Cardiology', 'healthcare'],
    ['Payroll Clerk', 'finance'],
    ['Office Clerk', 'admin'],
    ['UX: Regional CDL-A Driver – $20 Stop Pay', 'trades'],
    ['UX Designer', 'design'],
    ['Junior Mechanical Designer', 'engineering'],
    ['AI Automation Engineer, Marketing', 'software'],
    ['Automation Engineer', 'qa'],
    ['SOC Analyst', 'security'],
    ['ASIC Design Verification Engineer', 'engineering'],
    ['Service Desk Analyst', 'it'],
    ['Senior Analyst, Accounts Payable', 'finance'],
    ['Automotive Journeyman Technician', 'trades'],
    ['Echocardiograph Technologist', 'healthcare'],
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
    // Read by eye on the first night of Hireology, Paylocity, Oracle and iSolved (decision 150).
    ['Night Auditor', 'hospitality'],
    ['Staff Auditor', 'finance'],
    ['Admissions Counselor', 'education'],
    ['Summer Camp Counselor', 'education'],
    ['Mental Health Counselor', 'healthcare'],
    ['Patient Financial Counselor', 'finance'],
    ['Sales Counselor', 'sales'],
    ['Assistant Community Manager - Affordable Housing', 'operations'],
    ['Social Media Community Manager', 'marketing'],
    ['Web Server Administrator', 'it'],
    ['Front End Engineer - React', 'software'],
    ['Front End Entry Level', 'hospitality'],
    ['AWS Platform and Infrastructure Automation Engineer', 'software'],
    ['Cloud Test Automation Engineer', 'qa'],
    ['Care Coordinator, RN', 'healthcare'],
    ['Life Enrichment Assistant', 'healthcare'],
    ['Medication Technician', 'healthcare'],
    ['Used Car Technician', 'trades'],
    ['Diesel Mechanic/Technician I - Experienced', 'trades'],
    ['Diesel Mechanic 1st Shift PTO & Benefits!', 'trades'],
    ['Floor Technician', 'trades'],
    ['Overnight Stocker', 'hospitality'],
    ['Beauty Advisor - MAC, Part Time', 'hospitality'],
    ['DELI/ASST DEPT LEADER', 'hospitality'],
    ['To Go', 'hospitality'],
    ['Slot Attendant', 'hospitality'],
    ['Lead Care Professional', 'healthcare'],
    ['Licensed Optical Supervisor', 'healthcare'],
    ['KidZone Attendant', 'education'],
    ['Parts Counterperson', 'trades'],
    ['Yard Staff', 'trades'],
    ['Surveillance Officer (FT)', 'security'],
    ['Investigator', 'security'],
    ['Clinical Investigator', 'healthcare'],
    ['Senior Manager, Risk & Post Market Surveillance', 'other'],
    ['Assurance Senior', 'finance'],
    ['Mission Assurance Manager', 'other'],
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
    // Signing a clinic up with insurers, beside "credentialing"; it was only kept out of education before.
    ['Payer Enrollment Specialist', 'healthcare'],
    ['Center Director - Early Learning & Child Care', 'education'],
    ['Distribution Center Manager', 'operations'],
    ['Mobile Dog Groomer', 'hospitality'],
    ['Crew Leader, Erosion Control', 'trades'],
    ['Part-Time Firefighter', 'security'],
    ['Senior Surveyor/ Party Chief', 'engineering'],
    ['Career Advisor', 'people'],
    ['Insurance Defense Attorney', 'legal'],
    ['Non-Credit Accounting Lecturer', 'education'],
    ['Lab Analyst', 'science'],
    ['Water Department Manager', 'engineering'],
    ['Director, Analyst Relations', 'marketing'],
    ['Equity Research Associate', 'finance'],
    ['General Production Team Member', 'trades'],
    ['School Custodian', 'trades'],
    ['Assistant Manager', 'hospitality'],
    ['Assistant Manager - Taco Shop', 'hospitality'],
    ['Assistant Manager, Accounting', 'finance'],
    ['Convenience Store Assistant Manager- Groton', 'hospitality'],
    ['MD-Software/Cloud Developer', 'software'],
    ['ICU Trauma Full-time Nights', 'healthcare'],
    ['Food Reporter Intern', 'marketing'],
    ['Court Reporter', 'legal'],
    ['ASST STORE MGR in WALDEN CO S32113', 'hospitality'],
    ['General Manager6013', 'operations'],
    ['Sales Associate Bethesda MD', 'sales'],
    ['SALES ASSOCIATE in OAKLAND MD S20558', 'sales'],
    ['Shift Lead - Frederick, MD', 'hospitality'],
    ['Family Medicine MD', 'healthcare'],
    ['MD, Nights', 'healthcare'],
    ['Lead Sterile Proc Tech', 'healthcare'],
    ['Funeral Attendant', 'hospitality'],
    ['Fire Sprinkler Apprentice', 'trades'],
    ['Apprentice Technician', 'trades'],
    ['Lehigh Valley Electrical Apprentice', 'trades'],
    ['Pharmacy Technician Apprentice', 'healthcare'],
    ['Mechanical Engineering Apprentice', 'engineering'],
    ['Field Geophysicist', 'science'],
    ['Title Specialist', 'finance'],
    // The Dec 24 2026 crawl's most common titles without a category.
    ['Patrol Officer', 'security'],
    ['Deputy Fire Chief', 'security'],
    ['Service Manager', 'trades'],
    ['Warranty Administrator', 'trades'],
    ['Heavy Highway & Sitework Supervisor', 'trades'],
    ['Environmental Services Supervisor (EVS)', 'trades'],
    ['Aviation Parts Runner', 'trades'],
    ['Bar Manager', 'hospitality'],
    ['Game Facilitator', 'hospitality'],
    ['Independent Dealer - Henryetta, OK', 'sales'],
    ['Agent in Training', 'sales'],
    ['Technical Trainer', 'people'],
    ['Major Gifts Officer', 'marketing'],
    ['Sign Language Interpreter', 'marketing'],
    ['Senior Strategist', 'marketing'],
    ['Deployment Strategist - New York', 'software'],
    ['Vice President, Product', 'product'],
    ['Senior Lighting Artist', 'design'],
    ['Director, Government Relations', 'legal'],
    ['Director, Trust & Safety', 'legal'],
    ['Health, Safety & Environment Manager', 'operations'],
    ['Executive Director', 'operations'],
    ['STNA', 'healthcare'],
    ['Utilization Review Specialist', 'healthcare'],
    ['AR Specialist', 'finance'],
    ['Enterprise Applications Administrator', 'it'],
    ['Client Associate', 'support'],
    ['Administrator', 'admin'],
    ['Senior Jira Administrator', 'it'],
    ['Table Games Supervisor - Full Time', 'hospitality'],
    ['Resident Services Manager', 'operations'],
    ['OB Hospitalist', 'healthcare'],
    ['CNC Laser Op (All shifts)', 'trades'],
    ['Fire Alarm Systems Specialist', 'trades'],
    ['Language-Enabled OSINT Collector', 'security'],
    ['Professional Development Director', 'other'],
    // A title that names no kind of work stays there.
    ['Director', 'other'],
    ['Senior Manager', 'other'],
    ['Summer Intern', 'other'],
    ['Team Lead', 'other'],
    ['Associate', 'other'],
    ['Board Member', 'other'],
    ['Executive Pastor - Lineage Church', 'other'],
  ])('%s → %s', (title, want) => expect(fieldOf(title)).toBe(want));
});

describe('postings that are not a job', () => {
  it.each(['General Application', 'Open Application - Berlin', 'General Interest - Engineering', 'Expression of Interest', 'Speculative Application', 'Join Our Team!', 'Future Opportunities', 'Talent Community', 'Join Our Talent Community - Clinical Roles', 'PPC Manager (Remote US) - Future Opening', 'High School Teacher - General Application', 'Don’t see a role that fits?', 'Submit Your Resume!', 'Work With Us!', 'General Position', 'General', 'No job posted? No problem.', 'Internal Employee Referral Application', 'Summer Internship 2027- Interest Form', 'WISE Waitlist', 'Reinicke Athens Inc Employment Application', 'Internship Interest Application', 'Interview Today and Start Tomorrow!', 'Caring Hearts Wanted', 'Hiring Event', 'Open'])('%s', (t) => expect(isPlaceholder(t)).toBe(true));
  it.each(['General Manager', 'Join our team as a Registered Nurse', 'Application Developer', 'Future Opportunities Program Manager', 'Applications Engineer', 'Talent Partner', 'Talent Community Experience Manager', 'Director of Talent Pipeline', 'Join Our Team in Spring, TX: Part Time Behavior Technician', 'Senior Software Engineer (Data Pipeline Team)', 'Cloud Engineer (2 Open Positions)', 'Security Officer - Evergreen', 'Open Porter Position', 'Driver Application', 'General Laborer', 'Pipeline Integrity Engineer', 'Hiring Event Coordinator', 'Open Heart Surgery RN'])('a job: %s', (t) => expect(isPlaceholder(t)).toBe(false));
});

describe('the level a job is shown at', () => {
  it.each([
    ['Behavior Technician', null, true, 'entry'],
    ['Enterprise Account Executive', 10, false, 'senior'],
    ['Account Executive', 5, false, 'mid'],
    ['Associate Product Manager', 5, false, 'mid'],
    ['Warehouse Associate', 1, false, 'entry'],
    // A company's own "I" on a job that asks for years is not a first job.
    ['Scientist I, Research', 8, false, 'mid'],
    ['Scientist I, Research', 2, false, 'entry'],
    ['Engineer 1', 5, false, 'mid'],
    ['Associate Wealth Advisor', 3, false, 'mid'],
    ['Associate Buyer', 2, false, 'entry'],
    // A title that says its level in words keeps it.
    ['Entry-level Auto Technician', 5, false, 'entry'],
    ['Senior Accountant', 2, false, 'senior'],
    ['Store Manager', 1, false, 'lead'],
    ['Marketing Intern', 0, true, 'intern'],
    ['Nurse', null, false, 'mid'],
  ] as const)('%s, %s years, none needed: %s → %s', (title, years, none, want) => expect(levelFor(title, years, none)).toBe(want));

  it('an “Associate” that starts at six figures is no entry job, unless the title says so', () => {
    expect(levelFor('Public Finance Associate', null, false, 225_000)).toBe('mid');
    expect(levelFor('Warehouse Associate', null, false, 37_000)).toBe('entry');
    expect(levelFor('Software Engineer, New Grad', null, false, 150_000)).toBe('entry');
    expect(levelFor('Sales Associate', null, true, 110_000)).toBe('entry');
  });
});

describe('jobs seen under the wrong category in common searches', () => {
  it.each([
    ['IR Technologist', 'healthcare'],
    ['Technician, SPD-Certified - Sterile Processing, Full-Time Evening', 'healthcare'],
    ['REMOTE DRG Reviewer', 'healthcare'],
    ['Mobile Stroke Unit Program Director', 'healthcare'],
    ['Air Traffic Controller - Fulton County Tower', 'operations'],
    ['QC Specialist - Vogtle', 'qa'],
    ['Power Systems Specialist – Modeling & Studies', 'engineering'],
    ['Tier 1 Support (US-Hybrid)', 'support'],
    ['Anodize Level I - Sandblaster', 'trades'],
    ['Substation Physical Designer III', 'engineering'],
    ['Designer II Civil/Structural', 'engineering'],
    ['Instrument and Control System Senior Designer', 'engineering'],
    ['Interior Designer', 'design'],
    ['Bakery/Baker-Clerk', 'hospitality'],
    ['Assistant Track (Distance) Coach', 'education'],
    ['Technicians Wanted - Hyundai Service Line Technician', 'trades'],
    ['Chief Engineer - Lease Up', 'trades'],
    ['Automotive Technology Specialist', 'trades'],
    ['Educator Recruitment Associate', 'people'],
    ['Dealership Manager', 'sales'],
    ['Social Security Disability Attorney', 'legal'],
    ['SAP Extended Warehouse Management (EWM) Architect', 'software'],
    ['SAP Warehouse Management Consultant', 'it'],
    ['Aerospace Welder', 'trades'],
    ['Construction Senior Administrative Assistant', 'admin'],
    ['Healthcare Recruiter/ Human Resources Coordinator', 'people'],
    ['Rep, Mobile Examiner - ExamOne', 'healthcare'],
    ['Linecook', 'hospitality'],
    ['Incident Response Analyst', 'security'],
    ['Child Care Assistant Director', 'education'],
    ['Market Intelligence Analyst', 'data'],
    ['Instructional Systems Designer', 'design'],
    ['Air Traffic Control Instructor', 'education'],
  ])('%s → %s', (title, want) => expect(fieldOf(title)).toBe(want));
});

it.each([['Caregiver - Help a Senior Feel at Home', 'mid'], ['Weekend Caregiver, Morning Shifts Caring for a Senior Couple', 'mid'], ['Senior Caregiver Program Analyst', 'mid'], ['FP&A Senior Analyst', 'senior']])('%s is %s', (title, level) => expect(levelFor(title, null, false)).toBe(level));

describe('read among random rows of the live list (DECISIONS 233)', () => {
  it.each([
    ['Team Member, Experienced Fabricator / Welder (MIG / TIG)', 'trades'],
    ['Team Member - Rio Rancho', 'hospitality'],
    ['Assistant Professor of Marketing', 'education'],
    ['Clinical Assistant Professor of Nursing', 'education'],
    ['Grades 9-12 Counselor', 'education'],
    ['Litigation Support Specialist', 'legal'],
    ['311 Call Center Analyst', 'support'],
    ['Poultry Caretaker', 'trades'],
    ['Senior Extractive Metallurgist', 'engineering'],
    ['Drug Gen Mdse Dept Leader', 'hospitality'],
    ['Documentation Specialist', 'admin'],
    ['Clinical Documentation Specialist', 'healthcare'],
    ['Data Miner', 'data'],
    ['Assembly & Test Technician', 'trades'],
    ['Test Technician', 'qa'],
    ['Animal Control Officer', 'security'],
    ['Survey Internship', 'engineering'],
    ['Eligibility Specialist', 'admin'],
    ['Victim Services Advocate', 'healthcare'],
    ['Department Leader - Land Development', 'engineering'],
    ['Cheese Department Leader', 'hospitality'],
    ['Assistant Professor of Anesthesiology', 'healthcare'],
    ['Assistant Professor of Psychology', 'education'],
    ['Triage Technician', 'healthcare'],
    ['Technologist-MRI', 'healthcare'],
    ['Specimen Technician - Hospital', 'healthcare'],
    ['Driller/Exploration Team Member II', 'trades'],
    ['Groundsman – Tree Care & Plant Health Care', 'trades'],
    ['Criminal Investigator', 'security'],
    ['2027 Spring Assurance Internship', 'finance'],
    ['Quality Assurance Manager', 'qa'],
    ['Outside Sales & Design Consultant', 'sales'],
    ['IT Support Specialist', 'it'],
    ['Senior IT Systems Engineer', 'it'],
    ['Cybersecurity Engineer III', 'security'],
    ['Senior Red Team Operator', 'security'],
    ['Public Safety Officer', 'security'],
    ['Cybersecurity Software Engineer II', 'software'],
    ['Cybersecurity Solutions Engineer', 'sales'],
    ['Package Handler', 'trades'],
    ['Wait Help', 'hospitality'],
    ['Release of Information Specialist', 'healthcare'],
    ['DevSecOps Engineer', 'software'],
    ['ED Technician', 'healthcare'],
    ['Ed Tech - Special Education', 'education'],
    ['Lactation Consultant', 'healthcare'],
    ['Peer Support Specialist', 'healthcare'],
    ['Resident Assistant', 'healthcare'],
    ['Millwright - Growth Opportunities', 'trades'],
    ['Collision Technician', 'trades'],
    ['Technician / Environmental Services', 'trades'],
    ['Low Voltage Fiber Data Technician', 'trades'],
    ['Archaeology Field Technician', 'science'],
    ['Doggy Day Care Associate', 'hospitality'],
    ['Custodian Operations - Analyst', 'finance'],
    ['CMT Tech - Construction Materials Testing', 'engineering'],
    ['Associate Project Developer, Northeast', 'product'],
    ['Software Project Developer', 'software'],
  ] as const)('%s → %s', (title, want) => expect(fieldOf(title)).toBe(want));

  it('an Associate Director is no entry job', () => {
    expect(levelFor('AI Product Manager, Associate Director', null, false)).toBe('lead');
    expect(levelFor('Associate Product Manager', null, false)).toBe('entry');
  });

  it.each([
    ['Physician Associate', 'mid'],
    ['Associate General Manager', 'mid'],
    ['Associate Manager, Email & CRM Marketing', 'mid'],
    ['Autobody Journey Level Body Techs / R and I Assembly Techs', 'mid'],
    ['Associate Account Manager', 'entry'],
    ['Plumber | Journeyworker or Skilled Apprentice', 'entry'],
  ])('%s is %s', (title, want) => expect(levelFor(title, null, false)).toBe(want));

  it('a board that lists "All Positions" lists no job', () => {
    for (const t of ["Open (if you don't see what you are seeking)", "Looking for a new opportunity? We're ALWAYS hiring", 'All Positions', 'General Job Posting', 'SLC Job Posting', 'Sales Opportunities', 'Internship Opportunities', 'IUS General OK Application', 'Daley Job Post', 'Application for Employment', 'Assistant Principal - Middle School (Pool Posting)', 'Introduce Yourself', 'Employee Referrals', 'Apply to Eyes On Eyecare', 'Opportunistic Application', 'Potential Applicants', 'Apply Here', 'Interested in Working With Us?', 'Are you the talent we’re looking for?']) expect(isPlaceholder(t)).toBe(true);
    for (const t of ['Job Posting Specialist', 'General Manager', 'Sales Manager', 'Referrals Coordinator']) expect(isPlaceholder(t)).toBe(false);
  });
});

describe('one line of work named in the title, another one filed', () => {
  it.each([
    ['Senior C++ Engineer', 'software'],
    ['Python Engineer', 'software'],
    ['Java Architect', 'software'],
    ['Lead Back End Engineer', 'software'],
    ['Product Engineer (Full Stack)', 'software'],
    ['Embedded C++ Test Engineer', 'qa'],
    ['Law Clerk II', 'legal'],
    ['Medical Malpractice Attorney', 'legal'],
    ['Partner - Corporate Law & Mergers and Acquisitions', 'legal'],
    ['Account Executive, Law Firms', 'sales'],
    ['Healthcare Recruiter', 'people'],
    ['Legal Talent Acquisition Partner', 'people'],
    ['Intervention Specialist', 'education'],
    ['Crisis Intervention Specialist', 'healthcare'],
    ['Child Interventionist', 'healthcare'],
    ['Underwriting Leader - Lawyers Professional Liability', 'finance'],
    ['MDS Coordinator (RN)', 'healthcare'],
    ['Electrocardiography Technician (EKG)', 'healthcare'],
    ['Fire Alarm & Security Technician', 'trades'],
    ['Entry Level/Oil Change Technician', 'trades'],
    ['Hotel Maintenance Engineer', 'trades'],
    ['Banking Center Manager', 'finance'],
    ['Sales and Use Tax Manager', 'finance'],
    ['In-Home Sales Design Consultant', 'sales'],
    ['Foodservice Worker', 'hospitality'],
    ['Store Night Clerk', 'hospitality'],
    ['Controls Automation Engineer', 'engineering'],
    ['Online Grocery Pickup Clerk', 'hospitality'],
    ['Store/Night Clerk', 'hospitality'],
    ['Drug/GM Clerk', 'hospitality'],
    ['Fuel Center Clerk', 'hospitality'],
    ['Grocery Accounting Clerk', 'finance'],
    ['Data Entry Clerk', 'admin'],
    ['Stockroom Clerk', 'trades'],
    ['CRNA | GI Endoscopy | No Weekends', 'healthcare'],
    ['MD Pulmonary Assoc', 'healthcare'],
    ['Automotive Detail Technician', 'trades'],
    ['Incident Commander, Detection & Response', 'security'],
    ['Cabin Leader', 'education'],
    ['Investor Relations, Retail', 'finance'],
    ['Emergency Room Director', 'healthcare'],
    ['VP, Engineering - Data Center Design', 'engineering'],
    ['101-09 Assistant Residential House Manager', 'healthcare'],
    ['HSPD-12: Government Badging & Credentialing Specialist', 'admin'],
    ['Amazon & Marketplace Manager', 'marketing'],
    ['Senior Manager, Amazon', 'marketing'],
    ['Communications Operator (Part-Time)', 'support'],
    ['Provider Enrollment & Credentialing Specialist', 'healthcare'],
    ['Assistant Front of House Manager', 'hospitality'],
    ['House Manager & Family Assistant', 'admin'],
    ['Controls Revit Designer - Data Center', 'engineering'],
    ['Senior Professional, Certified Coding Integrity', 'healthcare'],
    ['JV Outdoor Traveler Sls Rep', 'sales'],
    ['"A" technician automotive', 'trades'],
  ] as const)('%s → %s', (title, want) => expect(fieldOf(title)).toBe(want));
});

describe('one job, one category, whatever word follows', () => {
  it.each([
    ['IT Help Desk Specialist', 'it'], ['Help Desk Technician', 'it'], ['Desktop Support Analyst', 'it'], ['Senior Service Desk Analyst', 'it'],
    ['Customer Service / Help Desk', 'support'], ['Service Desk Associate', 'support'], ['Cyber Security Help Desk Specialist', 'security'],
    ['Cybersecurity Analyst', 'security'], ['Senior Cybersecurity Analyst - Hybrid', 'security'],
    ['Structural Steel Fitter', 'trades'], ['Mechanical Fitter (Maintenance)', 'trades'], ['Fitter Tailor', 'hospitality'],
    ['Electrical Maintenance Technician', 'trades'], ['Aviation Maintenance Technician Instructor', 'education'], ['Critical Facilities Engineering Manager', 'engineering'],
    ['Front Desk Receptionist', 'admin'], ['Front Desk Receptionist - Hotel', 'hospitality'], ['Dental Front Desk Receptionist', 'healthcare'], ['Switchboard Operator/Receptionist', 'admin'],
    ['Assistant Parts Manager', 'trades'], ['Parts & Accessories Associate', 'trades'], ['Parts Sales Representative', 'sales'],
    ['MRI Travel Technologist', 'healthcare'], ['Management Trainee', 'operations'], ['Management Trainee - Sales', 'sales'], ['Assistant Conductor Trainee', 'trades'],
  ])('%s is %s', (title, field) => expect(fieldOf(title)).toBe(field));
});

describe('titles read in everyday searches and among the ones with no category', () => {
  it.each([
    ['Patent Prosecution Associate', 'legal'], ['Retail Media Manager', 'marketing'], ['HVAC Salesperson', 'sales'], ['Outside Sale Representative', 'sales'], ['Appointment Setter', 'sales'],
    ['PIP Adjuster', 'finance'], ['Senior Financial Reporting Analyst', 'finance'], ['Commercial Lender', 'finance'],
    ['Grease Technician', 'trades'], ['Process Tech II', 'trades'], ['Mixer', 'trades'], ['Traffic Engineering Manager', 'engineering'],
    ['Outreach Worker', 'healthcare'], ['Assistive Technology Professional', 'healthcare'], ['Special Ed Asst', 'education'], ['Bus Monitor', 'education'],
    ['Door Attendant', 'hospitality'], ['Protective Service Officer', 'security'],
    ['Oficial de Seguridad', 'security'], ['Cocinero de preparación', 'hospitality'], ['Jardinero', 'trades'], ['Empleado de Producción General', 'trades'], ['Supervisor de Construcción', 'trades'], ['Asesor de Ventas Automotrices', 'sales'],
  ])('%s is %s', (title, field) => expect(fieldOf(title)).toBe(field));

  it.each([
    ['Maintenance Technician - Senior Apartments', 'mid'], ['Senior Maintenance Technician', 'senior'],
  ])('%s is %s level', (title, level) => expect(levelFor(title, null, false)).toBe(level));
});

it('titles found misfiled in a random sample of 150 jobs', () => {
  const cases: Array<[string, string]> = [
    ['Senior Serverless Architect (AWS)', 'software'], ['Azure Data Architect', 'data'], ['Sales Engineer - Cloud Architect Partnerships', 'sales'],
    ['Director, Exotic Animal Medicine', 'healthcare'], ['Daily Living Specialist', 'healthcare'], ['Life Skills Coach', 'healthcare'], ['Life Skills Teacher', 'education'], ['Early Intervention Service Coordinator', 'healthcare'], ['Service Coordinator', 'admin'], ['Youth Independent Living Overnight Support Specialist', 'healthcare'], ['Cook - Independent Living', 'hospitality'],
    ['Director & AGC, U.S. Public Sector', 'legal'], ['Representative, Support Center Inbound', 'support'], ['Patient Access Call Center Agent', 'healthcare'],
    ["Workers' Compensation Claim Representative", 'finance'], ['Field Truck Technician', 'trades'], ['Delivery Assistant', 'trades'],
    ['IT & OT Technician', 'it'], ['Tier 1 Production Support Analyst', 'it'],
  ];
  for (const [title, field] of cases) expect(fieldOf(title), title).toBe(field);
});

it('titles found by comparing categories with the words of the postings', () => {
  const cases: Array<[string, string]> = [
    ['Director, Clinical Development', 'science'], ['Senior Medical Science Liaison', 'science'], ['Postdoctoral Scholar - Neurology', 'science'], ['Clinical Trial Nurse', 'healthcare'],
    ['Nursing Instructor', 'education'], ['Psych Technician', 'healthcare'], ['Behavorial Technician', 'healthcare'], ['Special Procedures Technologist', 'healthcare'],
    ['Pedestrian Door Technicians', 'trades'], ['Kitchen Technician - Night Shift', 'trades'], ['Plumbing Helper / Inspector', 'trades'], ['Mobile Van Tech - Tire Service', 'trades'], ['Tire Sales Associate', 'sales'],
    ['Analyst, Information Security', 'security'], ['Mid-Level Forensics Analyst', 'security'], ['Law Enforcement Account Executive', 'sales'],
    ['Senior Analyst, FP&A', 'finance'], ['Fund Services Associate (PCA)', 'finance'], ['Fund Accounting Software Engineer', 'software'], ['Pastry Supervisor', 'hospitality'],
    ['Senior Manager, FSQA', 'qa'], ['Landscape Architecture Intern', 'engineering'], ['Land Development Intern', 'engineering'], ['Senior iOS Engineer - Identity & Access Management', 'software'], ['Manager, Identity and Access', 'security'],
    ['Security Account Manager', 'security'], ['Senior SecOps Engineer', 'security'], ['Program Manager, FP&A', 'product'], ['Commercial Security Business Development Manager', 'sales'],
  ];
  for (const [title, field] of cases) expect(fieldOf(title), title).toBe(field);
});

it('titles found by reading everyday searches', () => {
  const cases: Array<[string, string]> = [
    ['Orthodontic Assistant', 'healthcare'], ['Library Media Specialist', 'education'], ['Bartista', 'hospitality'], ['Scheduler for Security Guard Company', 'admin'], ['Surgery Scheduler for Clinic', 'healthcare'],
    ['Airport Crewmember', 'operations'], ['Ramp Agent', 'operations'], ['Crew Member - Airport', 'hospitality'], ['Animal Caretaker', 'healthcare'], ['Trainee Photographers & Assistants', 'marketing'], ['DVM - Associate', 'healthcare'], ['Senior Manager, DVM Campus Recruiting', 'people'],
  ];
  for (const [title, field] of cases) expect(fieldOf(title), title).toBe(field);
});

describe('what a technician works on says the category', () => {
  it.each([
    ['healthcare', ['Hospital Services Technician', 'Central Sterile Technician I', 'Emergency Care Technician - Nights', 'Registered Alcohol and Drug Technician', 'Cardiac Device Technician', 'Pharmacy Inventory Technician', 'MedTech for Split Shift', 'Neurosurgeon', 'Crisis Worker']],
    ['trades', ['Flat Rate Automotive Technician', 'ASE Certified Technician', 'Powder Coating Technician', 'Floor Care and Trash Utility Technician', 'Hydroblasting Technician (Must Have Valid DL)', 'Sow Farm Technician', 'Slot Technician', 'Trash Collector', 'Ranch Hand', 'Steel Erector', 'Electric Motor Coil Winder', 'EVS Supervisor']],
    ['it', ['Deskside Technician', 'Data Center Support Services Technician', 'Telecommunications Technician']],
    ['admin', ['Administrative Technician', 'Order Taker']],
    ['people', ['Human Resource Technician']],
    ['science', ['Wildlife Technician']],
    ['education', ['Library Technician', 'Resident Advisor']],
    ['operations', ['Park Manager', 'Occupancy Specialist']],
    ['hospitality', ['Sandwich Maker', 'Bellstand Attendant', 'Boutique Manager']],
    // Still engineering: the word before is the discipline, or nothing is said.
    ['engineering', ['Engineering Technician II', 'Protection and Control Technician', 'Avionics Technician', 'Automation Technician', 'Electronics Technician', 'Manufacturing Engineering Technician', 'Survey Technician']],
    ['data', ['Machine Learning Technician']],
  ])('%s: %j', (field, titles) => expect(titles.map((t) => [t, fieldOf(t)])).toEqual(titles.map((t) => [t, field])));
});

describe('titles read from the 8,700 that had no category', () => {
  it.each([
    ['software', ['Tech Lead, Waymo Driver Metrics & Query Infrastructure', '2027 Summer Intern, PhD, Driver Understanding and Evaluation', 'Release Manager']],
    ['trades', ['Delivery Driver', 'Street Sweeper', 'Wire Harness Builder', 'Refinery Supervisor', 'USCG 100 Ton Captain', 'Warranty Manager']],
    ['education', ['Assistant Professor of Nursing', 'Medical Assistant Instructor - Part-Time', 'Adjunct Faculty, Radiologic Technology', 'Classroom Assistant (K-2)', 'High School College Counselor', 'Montessori Lead Guide', 'Basketball Referee', 'Pickleball Pro']],
    // Doctors who also teach, and a hospital's or a day program's own teachers.
    ['healthcare', ['Assistant Professor of Anesthesiology, Physician', 'Clinical Nurse Educator', 'Independent Living Instructor', 'Behavioral Health Paraprofessional', 'Paraprofessional/Certified Peer Specialist (CPS)', 'Ophthalmic Photographer', 'Assistant Case Manager', 'Shelter Resident Support', 'Imaging Manager', 'CT Scanner Tech', 'Coding Supervisor']],
    ['operations', ['Real Estate Developer', 'Assistant Real Estate Manager', 'Subcontracts Manager', 'Captain, Aviation', 'Facility Director']],
    ['marketing', ['Medical Translator', 'Media Intelligence Internship', 'Legacy Giving Officer', 'Regional Advertising Director']],
    ['science', ['Laboratory Test Chemist', 'Consultant, Biologist']],
    ['legal', ['Real Estate and Land Use Lateral Partner', 'AGC, Strategic Transactions', 'Legislative Specialist']],
    ['hospitality', ['Style Advisor, Greenwich Ave', 'Pickleball Attendant', 'Lodge Attendant', 'Dairy Queen Assistant Manager']],
    ['engineering', ['NDT Responsible Level III', 'Land Development, New Grad', 'Director, Aviation']],
    ['support', ['Product Success Manager, Virtual Reality', 'Manager, CX']],
    ['finance', ['Private Banking Officer', 'Relationship Specialist', 'Accounting Clerk - Early Learning Center']],
    ['security', ['RMF Lead Specialist', 'Police Corporal']],
    // Nothing in the title says what the work is.
    ['other', ['Team Lead', 'Supervisor', 'Associate Manager', 'Summer Intern', 'Regional Director', 'Principal']],
  ])('%s: %j', (field, titles) => expect(titles.map((t) => [t, fieldOf(t)])).toEqual(titles.map((t) => [t, field])));
});

describe('a second look at the category', () => {
  it.each([
    ['sales', ['Healthcare Account Executive, Northwest', 'Healthcare Partner (HME Sales Representative)', 'Manager, Solutions Engineering | West Coast | Remote', 'HVAC Comfort Advisor - Outside Sales']],
    ['trades', ['Heavy Equipment Mechanic 1st Shift PTO & Benefits', 'Engineer - Embassy Suites by Hilton Atlanta Buckhead', 'Electrical Maintenance Mechanic (1st shift, Mon-Fri 7am-3pm)', 'Certified Technician - Chrysler, Dodge, RAM and Jeep', 'CNC Set-Up Technician - 2nd Shift', 'Press Brake Programmer + Operator', 'Engineering Manager - Waldorf Astoria Atlanta Buckhead', 'CNC Shift Lead']],
    ['healthcare', ['Emergency Room (ER) Technician', 'Scrub Technologist - PRN', 'MR Technologist- (3) 12-hour shifts', 'Foster Care Case Manager Cook County', 'Discharge Planner', 'Camp Nurse', 'Behavioral Health Counselor - Summer Camp Program']],
    ['software', ['Senior Ruby on Rails Engineer', 'Inference Engineer', 'Staff Agentic Systems Engineer', 'Security Software Engineer', 'Marketing Software Engineering Manager']],
    ['engineering', ['Forward Deployed Manufacturing Engineer', 'Director, Mechanical Engineering, Numenor (Reactor)', 'Product Engineer', 'Engineer II', 'Senior Job Captain for Healthcare Market']],
    ['security', ['Incident Response Engineer', 'Staff Engineer, Offensive Security']],
    ['qa', ['Quality Inspector 2nd Shift', 'Quality Control Inspector (Aerospace)']],
    ['education', ['Assistant Teachers, Childtime on E Paris', 'Camp K Counselor', 'Counselor - School Age Child Care', 'Dean of Nursing', 'Site Counselor - After School Care']],
    ['people', ['HR Systems Analyst', 'Human Resources Technician', 'Recruiting Assistant - Driver Hiring Center', 'Payroll & Human Resources Assistant']],
    ['legal', ['Senior Associate - Civil Litigation | Remote', 'Criminal Defense Case Manager']],
    ['marketing', ['Home Health Marketing Manager', 'Vice President, Engagement, Healthcare Advertising']],
    ['it', ['IT Infrastructure Manager - Network, Server & Azure']],
  ])('%s: %j', (field, titles) => expect(titles.map((t) => [t, fieldOf(t)])).toEqual(titles.map((t) => [t, field])));
});

it('a title that says "Entry Level" is entry level, whatever grade it names, and an address is no grade', () => {
  const cases = { entry: ['Diesel Technician/Mechanic III - Entry Level', 'Accounts Manager (Entry Level)'], senior: ['Diesel Technician III', 'Entry level - Senior level Diesel Mechanic Openings'], mid: ['Certified Nursing Assistant PRN Premium-Med Surg 5', 'Unit Secretary Tower 3', 'Instructional Assistant PreK 3 - Our Lady of Grace', 'Heavy Equipment Mechanic Benefits Day 1'] };
  for (const [level, titles] of Object.entries(cases)) for (const t of titles) expect([t, levelOf(t)]).toEqual([t, level]);
});

describe('the second reading of the same titles', () => {
  it.each([
    ['software', ['Forward-Deployed Product Engineer', 'Manager, AI Platform Engineering', 'Principal Engineer, Software Engineering', 'Senior Engineer, Backend, Procurement']],
    ['it', ['Senior UNIX/Linux Systems Engineer', 'Splunk Engineer - SME', 'Junior Network Architect/Engineer', 'IT Systems Admin', 'IT Service Delivery Analyst']],
    ['healthcare', ['Molecular Technologist I', 'Emergency Technician - Full Time Night', 'Certified Nurses Assistant (CNA) - Pre-Op/PACU', 'Limited X-ray Machine Operator (LXMO) - Urgent Care']],
    ['sales', ['Therapy Consultant - Inland Empire', 'Surgical Territory Manager - South Texas', 'G&W Roofing - Sales Representative']],
    ['trades', ['Install Plumber Technician', 'Maintenance Engineer - Hotel Solaya', 'Patient Shuttle Driver', 'Clerk, Inventory Control - 2nd Shift']],
    ['qa', ['Quality Control CMM Inspector - Day Shift', 'Metrology Technician', 'Quality Auditor - 3rd Shift', 'Construction Quality Control Manager', 'Manager, 3PL Food Safety & Quality']],
    ['people', ['HR & Payroll Specialist', 'Coordinator, People & Culture (North America)', 'Leave of Absence (LOA) Analyst', 'Human Resources Site Manager']],
    ['security', ['Analyst/Associate, Information Security', 'Parking Enforcement Officer - Weekend Overnight Shift']],
    ['hospitality', ['Room Service Attendant', 'PM Front Desk Agent/Overnight Audit - Harbor Hotel', 'Assistant Front End Manager']],
    ['science', ['Manager, Manufacturing Science & Technology']],
    ['engineering', ['Backend Wafer Fabrication Process Engineer', 'External Manufacturing Engineer (Assembly/Backend)', 'Engineer - Transmission and Distribution Planning']],
  ])('%s: %j', (field, titles) => expect(titles.map((t) => [t, fieldOf(t)])).toEqual(titles.map((t) => [t, field])));
});

it('a title written for someone new to the work is entry level, and one for a trained person is not', () => {
  const cases = {
    entry: [
      'Construction Material Field Technician (No Experience Necessary)', 'CNC Machinist - Night Shift - We Will Train You', 'Chef in Training', 'Nurse Aide In Training', 'Pipefitter Helper', 'Driver Helper',
      'Registered Nurse Resident', 'RN Resident, Pediatrics, Full Time, Night', 'Junior Network Architect/Engineer', 'Naval Architect Jr',
    ],
    mid: [
      'CIT (Counselor In Training) Coordinator', 'Behavior Analyst (BCBA) / BCBA in Training', 'Resident Assistant', 'Resident Engineer', 'Home Helper', '2027 | Americas | Returnship Program | Dallas | Seasonal Intern',
      'Geotechnical Staff Engineer', 'Project Architect', 'Architect, Data Center Design', 'Intermediate Architect - Government and Civic', 'Senior Care Assistant - Part Time', 'CNA - Senior Care; FT, Days', 'Case Manager - Senior Services',
    ],
    senior: ['Solutions Architect', 'Architect, Martech Platforms', 'Senior Project Architect', 'Senior Services Sales Executive', 'Process Technician III - We Will Train You'],
    intern: ['Nurse Extern - Emergency Department', 'Veterinary Technician Externship'],
    lead: ['Director of Dining Services - Senior Living', 'Lead Helper'],
  };
  for (const [level, titles] of Object.entries(cases)) for (const t of titles) expect([t, levelOf(t)]).toEqual([t, level]);
});

/** Seen while reading the results of everyday searches. */
describe('categories found by reading searches', () => {
  it.each([
    ['Nanny/Family Assistant', 'education'], ['Part Time Nanny/Household Assistant', 'education'], ['Family Assistant', 'admin'],
    ['Police Property & Evidence Technician', 'security'], ['Environmental Service Associate', 'trades'], ['Environmental Scientist', 'science'],
    ['Assistant Team Leader Trainee, Bridge Inspection', 'engineering'], ['Gift Registry Consultant - Full Time', 'hospitality'],
    ['Emotional Wellness Coach-(LCSW)', 'healthcare'], ['Franchise Business Coach', 'operations'], ['Driver Coach', 'trades'], ['Swim Coach', 'education'],
    ['CNC Operator/Programmer', 'trades'], ['Staff Software Engineer, CNC Programming', 'software'], ['Robotic Welding Programmer', 'engineering'], ['PLC Programmer', 'engineering'], ['Landscape Business Developer', 'sales'],
    ['Senior Mechanical Infrastructure Engineer', 'engineering'], ['Infrastructure Engineer', 'software'],
    ['Landscaping Construction Project Manager', 'product'], ['Build Supervisor', 'trades'], ['Prefabrication Manager', 'trades'], ['Elder Associate', 'healthcare'],
  ] as const)('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));
});

describe('business systems, money crime and state inspectors', () => {
  it.each([
    ['D365 Business Central Consultant - SCM', 'it'], ['Dynamics 365 Supply Chain Consultant', 'it'], ['Dynamics 365 Sales Executive', 'sales'], ['Class A CDL Truck Driver (SAP program accepted)', 'trades'],
    ['KYC Analyst', 'legal'], ['AML Investigator', 'legal'], ['Customer Due Diligence', 'legal'], ['Senior Construction Project Manager, Site Selection & Due Diligence', 'product'],
    ['Hair Stylist or Hair Designer, Licensed Cosmetologist', 'hospitality'], ['Hair Color Bar Assistant', 'hospitality'], ['Deskside Engineer', 'it'],
    ['SOC Supervisor', 'security'], ['Social Media Supervisor', 'marketing'],
    ['Lube Technician and State Inspector', 'trades'], ['Vehicle Inspector', 'trades'], ['Bridge Inspector', 'engineering'],
  ] as const)('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));
});

describe('stretching, receiving, auditors and "Technician, …"', () => {
  it.each([
    ['Stretch Specialist', 'healthcare'], ['Receiver', 'trades'], ['Receiver - Part Time', 'trades'], ['Clerk, Shipping & Receiving', 'trades'], ['Shipping & Receiving Coordinator', 'trades'], ['Receiving Inspector', 'qa'],
    ['Technician, Pharmacy', 'healthcare'], ['Technician II - Chiller Mechanic', 'trades'], ['Technician I, Pest', 'trades'], ['Technician - Electromechanical', 'engineering'],
    ['FSQ Auditor', 'qa'], ['Night Auditor', 'hospitality'], ['Internal Auditor', 'finance'], ['Shipping Auditor', 'trades'],
    ['Backwaiter', 'hospitality'], ['Bookseller', 'hospitality'], ['Debit Card Specialist', 'finance'], ['Passenger Service Agent', 'support'], ['Branding Specialist', 'marketing'],
  ] as const)('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));
});

describe('titles whose words belong to another category', () => {
  it.each([
    ['Cat Scan (CT) Technician PRN', 'healthcare'], ['CV Interventional Technologist - Cath Lab', 'healthcare'], ['Secretary/Technician, Per Diem', 'healthcare'], ['Medical Technologist Lead, Blood Bank', 'healthcare'],
    ['Pre-Owned Car Technician - Lakeside Buick GMC', 'trades'], ['Lead Technician - Handyman / Home Repair', 'trades'], ['Spray Technician - Lawn Care', 'trades'], ['CNC Set Up Technician', 'trades'], ['Service Attendant - Lakeside Toyota', 'trades'],
    ['Aircraft Recovery Technician - A&P Mechanic', 'trades'], ['Part-Time Motor Coach Driver (CDL Required)', 'trades'], ['Department Manager - Environmental Remediation', 'trades'],
    ['Desktop and Hardware Support Technician', 'it'], ['Data Systems Administrator - Network Services', 'it'], ['Enterprise IT Service Manager', 'it'],
    ['Principal Engineer, Network Security', 'security'], ['Senior Data Loss Prevention (DLP) Engineer', 'security'],
    ['Senior Kubernetes Engineer', 'software'], ['React Native Mobile Architect', 'software'], ['Team Lead, Software Development Engineering (Communications Platform)', 'software'],
    ['After School/School Age Counselor', 'education'], ['Academic Counselor, TRIO', 'education'], ['School Age Teacher & Bus Driver', 'education'], ['Physician Assistant Adjunct Faculty', 'education'], ['Licensed Mental Health Counselor', 'healthcare'],
    ['General Manager | Lakeside Marriott Resort', 'hospitality'], ['Senior Event Manager - Hilton Lakeside', 'hospitality'], ['Room Attendant - Hilton Lakeside Medical Center', 'hospitality'], ['Event Manager', 'marketing'],
    ['Veterinary Customer Service Representative', 'support'], ['Billing Oversight Customer Success Manager', 'support'],
    ['Household Manager (with Meal Prep Support)', 'admin'], ['PBX Operator', 'admin'], ['District Civil Court Coordinator', 'admin'],
    ['Transaction Advisory Services Manager', 'finance'], ['Financial Controller with Healthcare Experience', 'finance'],
    ['Testing & Engineering Business Development Manager', 'sales'], ['Director, Regional Sales - Healthcare West', 'sales'], ['Commercial Roofing Account Executive', 'sales'],
    ['Chemical Dependency Counselor, Driver Intervention Program', 'healthcare'],
    ['Limited X-Ray Machine Operator (LXMO)', 'healthcare'], ['Rad Technologist (X-Ray/CT Tech)', 'healthcare'], ['Care Manager, LTSS - Cook County', 'healthcare'], ['Intermediate Care Facilities - Direct Support Professional', 'healthcare'],
    ['Lawn Care Specialist', 'trades'], ['Blow Molding Shift Supervisor, 3rd Shift', 'trades'], ['Distribution Technician - 2nd Shift', 'trades'], ['Body Shop Manager - Top Pay for Top Talent', 'trades'],
    ['GSOC Operators & Patrol Officers', 'security'], ['Senior Appsec Sales Engineer', 'sales'], ['Early Childhood Center Director', 'education'], ['Human Resources Benefits and Compliance Analyst', 'people'],
    ['Water/Wastewater Project Technical Lead', 'engineering'], ['Creative Operations Manager', 'marketing'],
    ['Low-Voltage Fiber & Data Technician - Retail Remodels', 'trades'], ['University Talent Acquisition Analyst', 'people'], ['Geotechnical Department Manager', 'engineering'], ['Senior Acoustics/Noise Consultant', 'engineering'],
    ['Customer Service Engineer (CT/MRI/PET-CT/X-ray/ANGIO)', 'engineering'], ['Customer Service Engineer', 'support'], ['Anticipated Student Support Specialist', 'education'], ['2027 1L + 2028 2L Cleveland Summer Associate', 'legal'],
    // Those who draw buildings, wires and pipes are engineers here; those who draw rooms, screens and clothes are designers.
    ['Architectural Designer', 'engineering'], ['Make Ready Designer – Power Distribution', 'engineering'], ['Manager, Civil/Site Design', 'engineering'], ['Designer II Piping', 'engineering'], ['Design-Build Project Manager', 'engineering'], ['Fire/Life Safety Designer', 'engineering'], ['Control Panel Designer', 'engineering'], ['Design Release Engineer - Restraints', 'engineering'], ['Senior Rail Signal Designer', 'engineering'],
    ['Interior Designer', 'design'], ['Interior Architectural Designer', 'design'], ['Product Designer', 'design'], ['Senior UX Designer, Energy Products', 'design'], ['Lighting Designer', 'design'], ['Learning Architect & Designer', 'design'], ['Fashion Designer', 'design'], ['Sr. Architectural Graphics & Signage Designer', 'design'], ['Graphic Designer - Architecture Firm', 'design'],
    ['Design Studio Spc/Home Stylist', 'sales'], ['In-Home Design Consultant', 'sales'], ['Director, Product Management - Design Systems', 'product'],
    ['Residence Program Specialist - Bronx (Sat-Sun, 3pm-11pm)', 'healthcare'], ['Body Shop Assistant', 'trades'], ['Hazardous Waste & Facility Assistant', 'trades'], ['Materials Testing Technician II', 'engineering'],
    ['Test Center Administrator', 'admin'], ['HIV/STI Test Counselor', 'healthcare'], ['Senior Batch Automation Engineer', 'engineering'], ['QA Automation Engineer', 'qa'], ['Test Automation Engineer', 'qa'], ['Information Assurance Analyst', 'security'], ['Employee Benefits Producer', 'sales'],
    ['Resident Programs Director', 'healthcare'], ['Residential Program Manager', 'healthcare'], ['Senior Program Manager', 'product'], ['Technical Program Manager', 'product'],
    // Found by reading 1,000 titles at random, each beside a near neighbour that stays where it was.
    ['Peer Recovery Support Specialist', 'healthcare'], ['Residential Support Specialist, Recovery House', 'healthcare'], ['Technical Support Specialist', 'support'], ['Habilitation Assistant - Brooklyn (Mon-Fri, 8am-3:30pm)', 'healthcare'], ['Administrative Assistant', 'admin'],
    ['Electrical Testing Technician (NETA)', 'engineering'], ['Flight Test Engineer - Space Systems', 'engineering'], ['Hardware Test Automation Engineer', 'qa'], ['Test Engineer', 'qa'], ['Test Center Manager', 'education'],
    ['Senior Windows Engineer', 'it'], ['ServiceNow Engineer', 'it'], ['IS Technician II', 'it'], ['Network Security Engineer', 'security'], ['Cloud Engineer', 'software'],
    ['Member of Technical Staff, Medicinal Chemistry', 'science'], ['Member of Technical Staff, Mechanical Design Engineer', 'engineering'], ['Member of Technical Staff, Backend', 'software'], ['OB-GYN Hospitalist Site Director', 'healthcare'], ['Behavior Consultant', 'healthcare'],
    ['Clinic & Doctor Sourcer', 'people'], ['Home Delivery Lead', 'trades'], ['M&A Analyst', 'finance'], ['Finance Data Analyst', 'data'], ['Senior Structural Analyst', 'engineering'],
    ['Malware Analyst', 'security'], ['Nashville Apartment Locator', 'sales'], ['Telephone Operator', 'support'], ['Front Desk Assistant - DuPont Surgery Center', 'healthcare'], ['Front Desk Agent - Hilton Medical Center', 'hospitality'],
    ['ER Registrar (Full-time, 7AM-3:30PM)', 'healthcare'], ['High School Registrar', 'education'], ['Kennel Technician', 'trades'], ['Assistant Culinary Manager', 'hospitality'], ['Senior Agile Coach', 'product'],
    // What a title gives or asks for is not what the job is.
    ['Warehouse Associate $17 Hourly plus Benefits', 'trades'], ['Cook*Full Time*Weekly Pay*Benefits*Sign On Bonus', 'hospitality'], ['Benefits & Leave Specialist', 'people'], ['Benefits Manager', 'people'], ['Outside Commercial Sales Representative-Must Have Integrated Security Systems Experience', 'sales'], ['Senior Collector - Restoration Experience Required', 'finance'], ['Employee Experience Manager', 'people'], ['Strategic Bomber SME (Must Have Security Clearance)', 'security'], ['Life Guard II', 'hospitality'], ['Electrophysiology Tech', 'healthcare'], ['Conference Services Manager', 'hospitality'],
  ] as const)('%s → %s', (title, field) => expect(fieldOf(title)).toBe(field));
});

it.each([
  ['Technician', 'trades'], ['Entry Level Technician', 'trades'], ['Senior Technician - Pittsburgh', 'trades'], ['Technician II', 'trades'], ['Bulk Technician', 'trades'], ['Wastewater Technician', 'trades'],
  ['Engineering Technician', 'engineering'], ['Senior Technician, Avionics', 'engineering'], ['Technician - Controls', 'engineering'],
] as const)('a technician whose title says nothing of engineering is under trades: %s → %s', (title, field) => expect(fieldOf(title)).toBe(field));

describe('work that people start with', () => {
  it.each([
    'Dishwasher', 'Dishwasher - Columbus Chili\'s', 'Overnight Stocker', 'Cashier (Part-Time)', 'Hotel Dishwasher | DoubleTree', 'Courtesy Clerk/Grocery Bagger', 'Produce/Clerk',
    'Direct Support Professional (DSP) On-Call', 'Burger King Crew Team Member', 'Guest Room Attendant - Hilton Garden Inn', 'Wallowa County - Direct Support Professional (DSP)', 'Seasonal Starbucks Barista, Northridge',
    'Warehouse Janitorial Cleaner Days', 'Warehouse Janitorial Cleaner BNI1', 'WAREHOUSE JANITORIAL CLEANER MLB1 (H)', 'HVAC Parts Runner', 'Sanitation - FLEX Part Time Scheduling', 'Host / Hostess', '1st Shift Picker/Packer', 'Personal Care Aide (PCA)', 'In-Home Caregiver', 'Pool Lifeguard',
    'Clare Bridge Caregiver', 'Barista + Tips', 'Cashier @ Store 1965, Rainier Beach', 'Cashier $16.00 average starting hourly rate', 'Housekeeper-Full time', 'Dishwasher- days', 'Child Care Center Housekeeper', 'Party & Event Host', 'Pharmacy Cashier', 'Womens Locker Room Attendant', 'VCS Food Service Worker', 'Bus/Food Runner', 'Team Member Back of House', 'Pizza Crew Member', 'Kitchen Assistant / Dishwasher',
    'School Bus Monitor', 'Bus Aide #18 (Fairmont Bus Garage)', 'School Crossing Guard (Part-Time/Year-Round)', 'Yard Staff - Part-Time', 'Burger King Food Crew', 'Pizza Maker - Cane Rosso', 'Environmental Services Aide', 'Food and Nutrition Services Worker - 3.75 hrs/day', 'LifeCafe Staff',
    'Beverage Cart Attendant', 'Car Detailer - York, PA (Full-time)', 'Service Deli Clerk', 'Meat - Seafood Clerk', 'Food Service Utility (On Call)',
  ])('%s is entry level when the posting asks for no years', (title) => {
    expect(levelFor(title, null, false)).toBe('entry');
    expect(levelFor(title, 2, false)).toBe('mid');
  });
  it.each([
    'Registered Nurse', 'Line Cook', 'Server', 'Bartender', 'Dietary Aide / Cook', 'Caregiver / HHA / CNA', 'Team Member, CNC Operator (Mill / Lathe)', 'Construction Laborer / Off Road Truck Driver', 'Experienced Caregiver',
    'Driller/Exploration Team Member', 'Legal Team Member', 'Accounting Clerk', 'Truck Driver', 'Receptionist', 'Security Officer', 'Social Worker', 'Software Engineer', 'Starbucks Barista Trainer',
    'Certified Memory Care Caregiver', 'Executive Housekeeper', 'Medical Records Custodian', 'Seeking Experience Caregiver', 'Caregiver / Med Tech Specialist', 'Lab Services Worker', 'Flight Crew Member', 'Drill Crew Member',
    'Bus Driver/Bus Monitor', 'Bus Attendant - CDL', 'Environmental Services Technician', 'Produce Associate Team Leader (Assistant Department Manager)', 'Associate Store Team Leader',
  ])('%s is not', (title) => expect(levelFor(title, null, false)).toBe('mid'));
  it.each([['Senior Relocation Specialist (Packer, Sorter)', 'mid'], ['Senior Move Assistant', 'mid'], ['Senior Project Manager', 'senior'], ['Burger King Management/Leadership', 'lead'], ['Bus Monitor Supervisor', 'lead']])('%s: %s', (title, want) => expect(levelOf(title)).toBe(want));
});

it.each([
  ['Shift Supervisor - Manufacturing', 'trades'], ['Production Shift Lead - 2nd shift', 'trades'], ['Shift Supervisor', 'hospitality'], ['Food Production Shift Lead', 'hospitality'], ['Shift Supervisor - Store 12, PENINSULA & MILL RD', 'hospitality'], ['Shift Supervisor, MilkShake Factory', 'hospitality'], ['109-08 Residential Shift Supervisor', 'healthcare'], ['Recreation Assistant', 'hospitality'], ['Recreation Therapist', 'healthcare'],
  ['Associate (Construction Litigation)', 'legal'], ['Multi Modality Technologist', 'healthcare'], ['Senior Framer (Training provided, bonus potential)', 'trades'],
] as const)('found by comparing jobs of one title: %s → %s', (title, field) => expect(fieldOf(title)).toBe(field));

describe('found on live job pages', () => {
  it.each([
    ['OB-GYN Hospitalist Site Director', 'healthcare'], ['Document Controller', 'admin'], ['Inventory Controller', 'trades'], ['Production Controller II', 'operations'], ['Quality Controller', 'qa'],
    ['Pilates Instructor', 'hospitality'], ['Group Fitness/HIIT Instructor', 'hospitality'], ['Fitness Coach', 'hospitality'], ['Personal Trainer', 'hospitality'], ['Swim Instructor', 'education'], ['Physical Education Teacher', 'education'],
    ['Material Coordinator', 'operations'], ['Project Material Coordinator (MLR Coordinator/Marketing Operations)', 'admin'], ['Surgical Materials Coordinator', 'healthcare'],
    ['Inventory and Cost Accounting Controller', 'finance'], ['Financial Controller', 'finance'], ['Plant Controller', 'finance'],
  ] as const)('%s: %s', (title, want) => expect(fieldOf(title)).toBe(want));
  it.each([
    ['College of Law Dean', 'lead'], ['Associate Dean of Nursing', 'lead'], ['Upper School Dean of Students', 'lead'], ['Administrative Assistant to the Dean', 'mid'], ['Dean’s Office Operations Coordinator', 'mid'], ['Academic Advisor II - Dean Arts & Sciences', 'mid'],
  ] as const)('%s: %s', (title, want) => expect(levelOf(title)).toBe(want));
});

it('files welders, pilots, school principals and other leftovers with their own kind', () => {
  const read: Array<[string, string]> = [
    ['Night Shift Header Welding Supervisor', 'trades'],
    ['Can Make Lead - Day Shift', 'trades'],
    ['Welding Engineer', 'engineering'],
    ['ATR Captain (Home Base)', 'operations'],
    ['Captain - G450 (Las Vegas Based)', 'operations'],
    ['Event Captain', 'hospitality'],
    ['2027-28 Vice-Principal of STEM', 'education'],
    ['AP Human Geography Subject Matter Expert (SME) Advisor', 'education'],
    ['Air Warfare Subject Matter Expert', 'other'],
    ['AL - C.N.A: 7p-7a', 'healthcare'],
    ['Racquet Sports Professional', 'hospitality'],
    ['Associate Principal', 'other'],
  ];
  for (const [title, field] of read) expect(fieldOf(title), title).toBe(field);
});

it('believes a title that says where the work is done', () => {
  const read: Array<[string, 'remote' | 'hybrid' | 'onsite', string]> = [
    ['Inpatient Coding Auditor-REMOTE(Days)FT', 'onsite', 'remote'],
    ['Compliance Reporting Analyst - Remote (PST Hours)', 'onsite', 'remote'],
    ['Remote LCSW', 'onsite', 'remote'],
    ['Remote Weekend Dietitian', 'onsite', 'remote'],
    ['Business Development Manager Remote Must be located in the Midwest', 'onsite', 'remote'],
    ['Medical Coder IV Hospital Based Remote Must Reside in Oregon', 'onsite', 'remote'],
    ['Customer Service Associate - Work from Home', 'onsite', 'remote'],
    ['Electrical Designer - Remote', 'hybrid', 'remote'],
    ['Primary Care Physician - 4 days in clinic, 1 day remote', 'onsite', 'hybrid'],
    ['Pediatric Care Manager (RN) - Hybrid in Leon County, FL', 'onsite', 'hybrid'],
    ['Senior Executive Assistant (Hybrid Waltham, MA)', 'onsite', 'hybrid'],
    ['Legal Assistant Hybrid', 'onsite', 'hybrid'],
    ['Client Management Lead (Hybrid; Carolinas)', 'onsite', 'hybrid'],
    ['Backend Engineer - Hybrid 2 Days - Reston, VA', 'onsite', 'hybrid'],
    ['Network Tech - Onsite', 'hybrid', 'onsite'],
    ['Project Coordinator (In-Person)', 'hybrid', 'onsite'],
    // Other things are remote, hybrid or on-site too.
    ['Remote Service Specialist', 'onsite', 'onsite'],
    ['Rigline Team Lead – Remote Operations Support', 'onsite', 'onsite'],
    ['Nurse Practitioner (Clay St) - Remote flexibility', 'onsite', 'onsite'],
    ['Senior Electrical Engineer | Remote-Eligible or Relocation', 'onsite', 'onsite'],
    ['Delivery Driver/Delivery Helper Hybrid', 'onsite', 'onsite'],
    ['Hybrid Cloud Analyst', 'onsite', 'onsite'],
    ['Senior Network Engineer (Hybrid Cloud + OCONUS Connectivity)', 'onsite', 'onsite'],
    ['Primary Care Physician - 3 days in-office, 2 days WFH', 'hybrid', 'hybrid'],
    ['Epic Onsite Learning Consultant', 'remote', 'remote'],
  ];
  for (const [title, board, is] of read) expect(settleWorkplace(title, '', board), title).toBe(is);
  expect(settleWorkplace('Forward Deployed Engineer - Remote', 'You are in our office two days a week.', 'hybrid')).toBe('hybrid');
});
