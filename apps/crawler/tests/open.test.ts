import { describe, expect, it } from 'vitest';
import { handsOnPlaces, isPlaceholder, remoteByText, settleWorkplace } from '../src/classify.ts';
import { deadlineOf, deadlinePassed } from '@applypilot/core/discovery/deadline.ts';
import { eventOver, ownStudentsOnly, staffOnly, saysNotOpen, seasonOver, startedLongAgo } from '../src/open.ts';
import { isLive } from '../src/store.ts';

const TODAY = '2026-12-24';

describe('postings that are not a job to get now', () => {
  it.each([
    ['New York – Job Pool', ''],
    ['Reverse Engineer / Malware Analyst - FUTURE NEED', ''],
    ['Open to Opportunities', ''],
    ['Basic Application', ''],
    ['Police/Sheriff Department Application', ''],
    ['Subcontractor Application', ''],
    ['Venture Training Program Application', ''],
    ['Three (3) Baseball Volunteers', ''],
    ['School Board Member Vacancy', ''],
    ['Volunteers for 2026-27 School Year', ''],
    ['Keep me in mind for future growth', ''],
    ['Elementary Math Coach (Accepting Interest Only)', ''],
    ['School Psychologist (Posted to Create A Candidate Pipeline)', ''],
    ['Barista', 'Come and join us.\nTHIS IS A TALENT POOL, NOT A JOB OPENING. We keep your details.'],
    ['CAD Engineer', 'This is a Prospective/Pipeline Posting — Not an Active Role'],
    ['Occupational Therapist', 'Please note: this is an interest posting, not an active opening.'],
    ['Senior SQL DBA', '~~~ This position is not currently open. This is a pipeline position.'],
    ['High School Math Teacher', 'Please note: This posting is designed to build our talent pipeline for upcoming needs rather than an immediate opening.'],
    ['Cost Estimator', 'This posting is for future roles and not for a specific opportunity that is available right now.'],
    ['Team Member', 'This requisition is for resume submission ONLY, it is not a live job opening.'],
    ['Site Manager', 'This is a general job posting for future openings across Florida'],
    ['Secondary Literacy Coach', 'There are no current vacancies for this role.'],
    ['Engineering Apprentice', 'We’re excited to announce that this position has been filled by a candidate.'],
    ['Cook', '<p>We are no longer accepting applications.</p>'],
    ['Coordinator, Climate and Culture (Qualified Candidate Under Consideration)', ''],
    ['Office Manager [closed to new applicants]', ''],
    ['Welder - ON HOLD', ''],
    ['2027 Technical Scholarship', ''],
    ['Recreational Trails Advisory Committee', ''],
    ['Assistant Principal Pool - Secondary', ''],
    ['Art Teacher - Posted to Create Pool', ''],
    ['Position Pool: 2027-2028 Media Specialist', ''],
    ['Child Care Aide at the Early Center (Pool for 2027-2028 School Year)', ''],
    ['General Application', ''],
    ['Night Custodian (POOL) - Maple Preparatory', 'Kind of job: Campus Operations, Custodial\nSchool or building: Maple Preparatory'],
    ['Quant Trading Options 201 Course', ''],
    ['Start Your Own ABA Practice', ''],
    ['Start your ABA practice in Delaware! (BCBAs)', ''],
    ['[Speculative Applications] Secondary Teacher', ''],
    ['Future Culture and Climate Opportunities', ''],
    ['Senior Manager, Operations', 'This posting is intended to gather interest in potential future opportunities. There is no confirmed hiring timeline.'],
    ['Controller', 'THIS IS NOT AN APPLICATION FOR A SPECIFIC JOB. Join our network.'],
    ['Project Manager', 'When a candidate is selected, their profile is activated in our talent pool for this specialty.'],
    ['Driver Application', 'Although you may not see a current opening for a driver position, we still encourage you to apply.'],
    ['Courtesy Clerk', 'We have a passion for food. This job remains posted year-round and may not reflect current hiring needs as we seek to have a talent pool to reach out to as needs arise.'],
    ['Kitchen Crew', 'We accept applications year-round. While we may not have an immediate opening for this specific role today, we review all applications.'],
    ['Self Storage Managers', 'While we may not have an open position now, we are always on the lookout for talented individuals.'],
    ['Program Support Specialist', 'GOH is recruiting in anticipation of potential future openings that are subject to final approval and funding. No guarantee of position availability can be made at this time.'],
    ['Journeyman Electrician', "We're always hiring for upcoming utility-scale projects. Apply now and we'll reach out when a project in your region mobilizes."],
    ['Customer Operations Support', 'We are building a pool of pre-qualified candidates so we can move quickly when a position becomes available.'],
    ['Active Duty Tour', 'NOTE: This is not a position posting. The purpose of this questionnaire is to register interest.'],
    ['Corinth Veterinary Clinic', "Don't see the right opening? We'd still love to hear from you. We're always looking for people who care about animals."],
    ['Get in touch', "Interested in being a part of Twenty One Capital, but don't see a job that looks quite right? We want to hear from you!"],
    ['Board Certified Behavior Analyst (BCBA)', 'Join Our BCBA Talent Network\nHybrid Board Certified Behavior Analyst (BCBA)'],
    ['Principal Mechanical Engineer-PIPELINE', 'Why LeoLabs? We are building the living map of activity in space.'],
    ['Vice President, (Financial Services) PIPELINE', ''],
    ['Pipeline Future - Senior Manager - Digital Product Management Opportunity', ''],
    ['Education - Adjunct Pool', ''],
    ['Postdoctoral Opportunities (Open Pool)', ''],
    ['Account Executive', 'This is an evergreen opportunity. We’re building a pipeline of Account Executive talent for roles that may become available as our team grows.'],
    ['Boat Electrical Associate', '*This job posting is intended to create a pool of qualified candidates for current and future openings.*'],
    ['Pitching Coach', 'There is no scheduled date for our next class. However, we are accepting applications to build a pool of qualified candidates for future opportunities as we grow.'],
    ['Deck Officers, Relief', 'While we do not have active job openings at this time, we anticipate needs for mates and engineers.'],
    ['Fund Accountant', 'Please be advised that this is a pipeline requisition, meaning that no hires will be made directly onto this position.'],
    ['Business Process Analyst', 'This is a bench requisition intended to identify and engage qualified candidates in advance of upcoming task order needs.'],
    ['Enterprise Account Executive', 'Please note: this is an evergreen role. We are not currently hiring for this position, and there is no open requirement today.'],
    ['HVAC Trainer', 'This is not currently an open position. This is a call for interested professionals.'],
    ['Program Analyst', 'Although this is not yet an approved position, we are accepting applications for this future and anticipated need.'],
    ['Advocacy Intern', 'This is not an opening for an existing position at Acme.'],
    ['Prep Cook', 'We are building our candidate pool for future assignments. This is not an immediate opening, and work will depend on client needs.'],
    ['Installer', 'This is an evergreen job posting created to build candidate interest in preparation for when this position receives budget approval.'],
    ['Assembler', 'This is an evergreen posting designed to attract candidates for current or future opportunities. A position may not be immediately available.'],
    ['Staff Designer', 'We accept applications on an ongoing basis. However, it does not necessarily indicate an immediate opening.'],
    ['General Manager', 'We are seeking potential General Managers to join our talent network for future opportunities.'],
    ['Claim Adjuster', 'Acme is building a talent pipeline for upcoming Property Claims Adjuster positions.'],
    ['Business Analyst', 'We’re anticipating future openings and are connecting now with great talent who’d like to be considered.'],
    ['Lead Nurse Practitioner', 'Explore Future Opportunities with Acme Care\nWe are growing.'],
    ['Account Manager (Future Opportunities)', ''],
    ['Data Center Manager - Future Opportunities', ''],
    ['Senior Account Executive', "This is a future opportunity that may not be immediately available, but we're proactively building our pipeline."],
    ['Maintenance Technician', 'This role is for a future opportunity with Acme as our organization continues to grow.'],
    ['Software Engineer', 'This role is part of our future hiring plans, so our timeline may be a bit longer.'],
    ['Linguist', 'THIS IS FOR FUTURE CONSIDERATION ONLY'],
    ['Remote Driver', 'Please note: This is an ongoing talent pool role.'],
    ['Career Fair', 'This job posting serves as a general talent pool for students we meet at the fair.'],
    ['Customer Service Representative', "We're keeping this posting open to build a talent pool, so your application will be on file."],
    ['Sales Executive', 'This is an evergreen requisition designed to identify and engage qualified candidates for anticipated future openings.'],
    ['Customer Success Manager', 'We keep it open to build a pipeline of qualified candidates rather than for one specific open role.'],
    ['Home Health Nurse', 'We are currently building an interest list of potential candidate for future openings.'],
    ['Research Consultant', 'Please note that we currently do not have any positions open; please submit your materials.'],
    ['Account Manager', 'Acme Translations is not currently hiring for this position, but you are welcome to apply.'],
    ['Psychiatrist', 'While this is not an immediate opening, we welcome applications from strong candidates.'],
    ['Operations Lead', 'This is not an application for any existing vacancy and is only a register of interest.'],
    ['Resident Engineer', 'While there is no active position at this time, we are proactively building our pipeline for future projects.'],
    ['Plant Technician', 'While this posting does not represent an immediate opening, it helps us know who is out there.'],
    ['AI Engineer', "As we grow, we're looking for talented AI Engineers to join our talent community."],
    ['Flight Software Engineer', 'If you would like to be considered for this future opportunity, please apply.'],
    ['Deckhand', 'We are not currently hiring, but we welcome applications for future opportunities.'],
    ['New Grad - Business Functions', 'This is a general application for new graduates who want to start their career here.'],
    ['Medical Front Desk', 'Description\nAccepting Applications for future openings\nPosition Purpose: greet patients'],
    ['Mobile Dentist - Upcoming Opportunity', 'Seeking candidates for future opportunities nationwide! You will travel.'],
    ['Household Manager', 'This posting is for our Talent Pool — applying here means we’ll have your information ready when the right family calls.'],
    ['Expert Pool: Medical Expert', 'This is an application to join our Network Expert Pool, not an open position.'],
    ['Popeyes Employment Pool', 'Positions: Team Member.'],
    ['Equity Coordinators', 'Description\nJoin Our Talent Pool - We Would Like to Meet You!'],
    ['Leasing Consultant', 'While we may not have certain positions available, we are still accepting resumes for possible future opportunities.'],
    ['Universal Banker', 'To be added to our pipeline, please apply now for consideration when our next opening becomes available.'],
  ])('leaves out "%s": %s', (title, text) => expect(saysNotOpen(title, text)).toBe(true));

  it.each([
    ['Director, Talent Network - Private Equity', 'You will run our talent network.'],
    ['Supported Employment Community Integration Professional I', ''],
    ['Fitness Manager', 'All three clubs may have immediate openings, and we are accepting applications for current and future opportunities.'],
    ['Nurse', 'We need a nurse to start in May. We are also accepting applications for future openings in the area.'],
    ['Talent Community Manager', ''],
    ['Staff Pharmacist, Entry Level - Closed Door', ''],
    ['Pharmacist for Closed Door Pharmacy', ''],
    ['Research Intern, Closed-Loop RL', ''],
    ['Pool Attendant', ''],
    ['ICU Nurse, Float Pool', ''],
    ['Corporate Recruiter', 'You will build a pipeline of qualified candidates for current and future roles.'],
    ['Billing Specialist', 'If this role isn’t for you, consider our general application.'],
    ['Cook - Golf Course', ''],
    ['Course Developer', ''],
    ['Director of Future Opportunities Fund', ''],
    ['Scholarship Coordinator', ''],
    ['Advisory Board Consultant', ''],
    ['Nurse Manager, Resource Pool', ''],
    ['Account Executive', 'Success in this role is defined by your ability to build a pipeline. This is a pipeline generation role.'],
    ['Data Engineer', 'This position is responsible for our data pipeline and future opportunities to grow.'],
    ['Partnerships Intern', 'This is a research and pipeline role sitting at the center of our team.'],
    ['Clerk', 'Applications are reviewed until this position is filled. The posting stays up until the position has been filled.'],
    ['Nurse', 'Once this role has been filled, we will let everyone know.'],
    ['Technical Account Manager', 'This position is filled by a passionate engineer with customer focus.'],
    ['Clerk', 'We are not currently accepting applications from staffing agencies.'],
    ['Teacher', 'This is not a remote position. No current license is needed.'],
    ['Assistant Manager', 'This position is designed as a training role to prepare you for future opportunities as a Community Manager.'],
    ['Career Coach', "This position is essential to the school's reputation as a premier talent pipeline for businesses."],
    // Said at the end of a real job, of the employer's other jobs.
    ['Group Facilitator', "You will lead groups for adults in recovery, five days a week, at our Canton office.\nAre you interested in CommQuest, but don't see a job you are interested in right now? Send us your story."],
    ['Manager - Food Service', 'Demonstrate forward-thinking and trend analysis to anticipate future needs and opportunities.'],
    ['General Laborer', 'Employees may be scheduled to work overtime and be available for emergency overtime when the need arises.'],
    ['Pipeline Technician', 'Responsible for the operation and maintenance of pipeline, measurement and compressors.'],
    ['PIPELINE CONTROLLER', ''],
    ['Registered Nurse (Pool)', 'Work shifts across the hospital as needed.'],
    ['Pool Aquatics Aide', 'Kind of job: Classified\nSchool or building: Maple High School'],
    ['Music Editor', "Write about music.\nDon't see the right fit? Join our Talent Network and we'll reach out when a role matches your background."],
    ['Associate, M&A', 'Acme is not currently hiring individuals for this position who now or in the future require sponsorship.'],
    ['Recruiter', 'You will be building a talent pipeline for future hiring.'],
    ['Security Expert', 'The exact compensation at which this job is filled will be determined by the skills of the candidate.'],
    ['Talent Partner', 'This position supports our talent pipeline and builds a bench for future openings with hiring managers.'],
    ['Store Trainer', 'This position can open the door to future opportunities as a manager.'],
    ['Research Engineer', 'You may not hear back if we do not currently have an open role on any of our teams that matches your skills.'],
    ['Backend Engineer', 'We are hiring across the group rather than for a single narrow team, and we use this opening to match engineers to problems.'],
    ['Shift Lead', 'We are building a talent pool and network of friends.'],
    ['After-School Instructor', 'Join the Acme Talent Community! For over 25 years we have run classes after school. You will teach groups of 20 students.'],
    ['Linguist', 'We are currently looking for experienced linguists to join our Finance Talent Community.'],
    ['Site Lead', 'Think of it as running a business rather than a single role in one.'],
    ['Senior Director, Portfolio & Pipeline', 'Terrana Biosciences is a cutting-edge agricultural company.'],
    ['Summer 2027 Intern Application', ''],
    ['Body Shop Technician Application', ''],
    ['Director of Volunteers', ''],
    ['Manager, Volunteers', ''],
    ['Product Modeling Specialist - CPQ Application', ''],
  ])('keeps "%s": %s', (title, text) => expect(saysNotOpen(title, text)).toBe(false));
});

describe('deadlines', () => {
  it.each([
    ['Application Deadline: Monday, November 9, 2026', '2026-11-09'],
    ['Deadline to Apply - December 23, 2026', '2026-12-23'],
    ['The application window closes on November 22, 2026.', '2026-11-22'],
    ['Applications will be accepted until November 30, 2026.', '2026-11-30'],
    ['The closing date is December 6, 2026, but we may close sooner.', '2026-12-06'],
    ['Posting Close Date: 12/01/2026', '2026-12-01'],
    ['Apply by: December 6, 2026', '2026-12-06'],
    ['Application Closing: 12/18/2026', '2026-12-18'],
    ['Closes: 12/4/26 - Spokane, WA', '2026-12-04'],
    ['APPLICANTION DEADLINE: November 24, 2026', '2026-11-24'],
    ['<p>Apply by <b>November 22nd, 2026</b></p>', '2026-11-22'],
    ['applications received by 5:00 PM EST on November 2, 2026', '2026-11-02'],
  ])('reads "%s"', (text, day) => expect(deadlineOf(text)).toBe(day));

  it.each([
    'The application window will be open until at least November 23rd, 2026.',
    'Application Deadline: Open Until Filled, first application review 12/02/2026',
    'The anticipated closing date is December 1, 2026.',
    'Priority application deadline: December 1, 2026',
    'You will work to a deadline. The term runs January 20, 2027 to April 23, 2027.',
    'Start date: December 1, 2026',
  ])('takes no last day from "%s"', (text) => expect(deadlineOf(text)).toBeNull());

  it.each([
    ['Job Posting End Date:\n\n01/12/2027\nShift: Day', '2027-01-12'],
    ['Job Posting End Date:\n01/12/2027\n*A job posting is effective until 11:59:59PM on the day BEFORE the listed job posting end date.', '2027-01-11'],
    ['Application Deadline:\nThis position will remain open until 2027-02-03\nWe encourage early applications.', '2027-02-03'],
    ['This job will remain posted until 01/04/2027', '2027-01-04'],
    ['Last day to apply is 12/30/2026 11:59pm', '2026-12-30'],
    ['Application will close at 5 pm on January 29, 2027.', '2027-01-29'],
    ['Applications close Monday, January 4th, 2027 at 11:59pm PT', '2027-01-04'],
    ['The Closing Date for this vacancy is January 10, 2027', '2027-01-10'],
    ['Applications for the summer archive intern must be submitted no later than January 15th, 2027.', '2027-01-15'],
    ['Submit your resume, cover letter, and portfolio (if applicable) by January 15, 2027.', '2027-01-15'],
    ['The application deadline is 5:00 pm EST, Monday, January 4, 2027.', '2027-01-04'],
    ['We anticipate this job posting will be posted until 2/1/2027.', null],
    ['This posting will remain open until December 10, 2026 or until all positions are filled.', null],
    ['Priority goes to applicants who submit applications before Sunday, January 17, 2027.', null],
    ['Submit your resume today. Training starts by January 15, 2027.', null],
    ['Sign-on bonus offer is effective until 11/30/2026.', null],
    ['You will help every customer submit an application. The office will close at 5pm on December 24, 2026.', null],
  ])('how else a last day is written: "%s"', (text, day) => expect(deadlineOf(text)).toBe(day));

  it('reads a day with no year as the one nearest to the day it was posted', () => {
    expect(deadlinePassed('Posting Expires: 12/22', '2026-12-01', TODAY)).toBe(true);
    expect(deadlinePassed('Application Deadline: December 10', '2026-11-20', TODAY)).toBe(true);
    expect(deadlinePassed('Application Deadline: Monday, January 4 at 4:00 PM', '2026-12-10', TODAY)).toBe(false);
    expect(deadlinePassed('Priority deadline: December 10', '2026-11-20', TODAY)).toBe(false);
    expect(deadlinePassed('Application Deadline: December 10', null, TODAY)).toBe(false);
  });

  it('reads a date with no space after its comma, a time before the day, and a deadline that was moved', () => {
    expect(deadlineOf('Apply By: November 30,2026')).toBe('2026-11-30');
    expect(deadlineOf('This posting expires at 11:59PM on Friday, October 9, 2026')).toBe('2026-10-09');
    expect(deadlineOf('The Application Deadline has been extended to 12/16/2026.')).toBe('2026-12-16');
    expect(deadlineOf('Application Due Date: December 22, 2026')).toBe('2026-12-22');
    expect(deadlineOf('The application deadline for this posting is December 24, 2026, at 5:00 PM (ET).')).toBe('2026-12-24');
    expect(deadlineOf('APPLICATION DEADLINE: 4:00 p.m., Monday, December 7th, 2026')).toBe('2026-12-07');
    expect(deadlineOf('Applications will be accepted through November 2, 2026, but this window may be extended.')).toBeNull();
  });

  it('is over the day after, and only when it makes sense next to the posting day', () => {
    const due = (day: string) => `Application deadline: ${day}`;
    expect(deadlinePassed(due('December 23, 2026'), '2026-12-01', TODAY)).toBe(true);
    expect(deadlinePassed(due('December 24, 2026'), '2026-12-01', TODAY)).toBe(false);
    expect(deadlinePassed(due('January 5, 2026'), '2026-12-15', TODAY)).toBe(false); // a slip for 2027
    expect(deadlinePassed(due('January 5, 2026'), null, TODAY)).toBe(false);
    expect(deadlinePassed(due('October 9, 2026'), null, TODAY)).toBe(true);
  });
});

describe('seasons', () => {
  it.each(['Outside Sales Intern Fall 2026', '2026 Fall Engineering Intern', 'Digital Fellow (Spring/Summer 2026)', 'Lead Preschool Teacher (2025-2026 School Year)', '2024-25 Special Education Teacher', 'Writing Instructor for Summer Camp 2026', 'Online Mock Trial Instructor Summer (2 weeks) 2026'])('"%s" is over', (t) =>
    expect(seasonOver(t, TODAY)).toBe(true));
  it.each([
    'Summer 2027 Intern',
    'Production Intern, Winter 2026',
    'Co-op, Fall 2026 - Spring 2027',
    'Special Education Teacher 2026-2027',
    'Driver (2025-0075)',
    'Accountant 2026',
    'Summer Camp Teacher',
    'Summer Camp 2027 Counselor',
  ])('"%s" is not', (t) => expect(seasonOver(t, TODAY)).toBe(false));
  it.each([
    'Holiday Seasonal Associate, Miramar - Williams Sonoma',
    'Holiday Gift Guide Retail Sales Ambassador, Woodfield - Full Time',
    'Seasonal Christmas Lighting Installer',
    'Temporary Maintenance Turns Help (Christmas Break)',
    'Holiday Cashier 2026',
  ])('"%s" is over once the holidays are', (t) => {
    expect(seasonOver(t, '2026-12-24')).toBe(false);
    expect(seasonOver(t, '2026-12-26')).toBe(true);
    expect(seasonOver(t, '2027-02-01')).toBe(true);
    expect(seasonOver(t, '2027-09-15')).toBe(t.includes('2026'));
  });
  it.each([
    'Night Auditor | State College Holiday Inn Express',
    'Weekend and Holiday Help',
    'Pediatric Speech Language Therapist | No Nights, Weekends Or Holidays',
    'CDL-A Regional Delivery Driver - Holiday Bonus Offer',
    'Make a Difference This Holiday Season – We’re Hiring Caregivers',
    'Line Cook - Santa Fe',
    'Holiday Cashier 2027',
  ])('"%s" stays after the holidays', (t) => expect(seasonOver(t, '2027-01-05')).toBe(false));
  it('a summer camp of last summer is over', () => expect(seasonOver('Engineering Instructor - One week Summer Camp - 2026', TODAY)).toBe(true));
  it('a fall job is still on in the fall', () => expect(seasonOver('Coach Fall 2026', '2026-10-01')).toBe(false));
});

it('the site leaves these out', () => {
  const job = { title: 'Cook', description: 'Cook food.', lastSeen: TODAY, firstSeen: TODAY, firstSeenIsNew: true, postedAt: '2026-12-01' } as Parameters<typeof isLive>[0];
  expect(isLive(job, TODAY)).toBe(true);
  expect(isLive({ ...job, description: 'Apply by December 20, 2026.' }, TODAY)).toBe(false);
  expect(isLive({ ...job, title: 'Cook, Summer 2026' }, TODAY)).toBe(false);
  expect(isLive({ ...job, description: 'This position has been filled.' }, TODAY)).toBe(false);
});

describe('jobs whose board says one thing and whose text plainly says another', () => {
  it.each([
    ['onsite', 'Location: 100% On-Site.\nRelocation Assistance Provided: No\n- This is a remote position', 'onsite'],
    ['onsite', 'Location: Work from Home\nWork hours: full time', 'remote'],
    ['hybrid', 'Location: Remote\nLocation is established on a project-by-project basis', 'hybrid'],
    ['hybrid', 'This position is remote when not performing field data collection.', 'hybrid'],
    ['hybrid', 'This role is fully remote, with approximately 10% travel.', 'remote'],
    ['hybrid', 'Please Note: This is a remote position available in the state listed on this job.', 'remote'],
    ['hybrid', 'You support our members. This is a work from home position.', 'remote'],
    ['hybrid', 'Location: Remote', 'remote'],
    ['hybrid', 'This is a remote position. You come to the office two days per week.', 'hybrid'],
    ['hybrid', 'This is a remote or hybrid role out of our New York office.', 'hybrid'],
    ['hybrid', 'The role is remote to start and will move to in-person in 2027.', 'hybrid'],
    ['onsite', 'This is a remote area with few shops.', 'onsite'],
    ['hybrid', 'This position is based in Sandy, Utah, and is fully in-office.', 'onsite'],
    ['hybrid', 'This role is 100% in-person at our office in Emeryville, CA.', 'onsite'],
    ['hybrid', 'This is a fully onsite position.', 'onsite'],
    ['hybrid', 'This role is fully onsite for the first month, then hybrid.', 'hybrid'],
  ] as const)('%s: %s → %s', (board, text, want) => expect(settleWorkplace('Analyst', text, board)).toBe(want));
  it('a field technician stays on the road', () => expect(settleWorkplace('Field Service Technician', 'This is a fully remote position.', 'onsite')).toBe('onsite'));
});

describe('jobs a board calls remote', () => {
  it.each([
    ['This is a hybrid role requiring a minimum of 3 days per week in our San Francisco office.', 'hybrid'],
    ['We currently require three days per week in the office - Monday, Wednesday, and Thursday.', 'hybrid'],
    ['Work Model: On-site 3 days per week at the base.', 'hybrid'],
    ['We are based in Boston with a hybrid schedule of three days per week in the office.', 'hybrid'],
    ['Location: Herndon (fully on-site, no remote option available)', 'onsite'],
    ['This role is not a hybrid or remote role but expected to be at our properties.', 'onsite'],
    ['Able to work on-site at our AI Lab in Atlanta. This isn’t a remote role.', 'onsite'],
    ['This is an on-site position, candidates should be able to commute.', 'onsite'],
    ['All staff are required to be on site 5 days a week in the office.', 'onsite'],
    ['We are remote-first. This is a hybrid role for some.', 'remote'],
    ['If you live near our office you are required to come in 3 days per week in the office.', 'remote'],
    ['Free lunch three days a week in our HQ.', 'remote'],
    ['You will cover customers seven days a week.', 'remote'],
    ['This is a hybrid or remote role.', 'remote'],
    ['This role is hybrid, requiring working from the Providence office 2-3 days per week.', 'hybrid'],
    ['This is a full-time hybrid position based in Fort Myers.', 'hybrid'],
    ['This is a hybrid role at the intersection of pedagogy and AI product work.', 'remote'],
    ['This is a hybrid sales and customer success role.', 'remote'],
    ['This is a hybrid role: part campaign leader, part hands-on practitioner.', 'remote'],
    ['For employees based in Austin, this is a hybrid role with 3 days per week at our office.', 'remote'],
    ['If you live within 30 miles of 100 E. Main Street, you’ll be required to work onsite 4 days per week.', 'remote'],
    ['New hires must work 5 days per week in the office for the first 60 days.', 'remote'],
    ['**This position is not remote, it is located in Washington, DC**', 'onsite'],
    ['This role is in person Monday to Friday in our Troy, MI office.', 'onsite'],
    ['This is an onsite role located in Southfield, Michigan. 2 Work-from-Home days per month.', 'onsite'],
    ['This is a fully on-site assignment in Arlington, about three days a week.', 'onsite'],
    ['Not a fit if you want a fully remote internship. This role is on-site 4 days per week.', 'hybrid'],
    ['This role is onsite 2-3 days per week in Springfield, VA.', 'hybrid'],
    ['This is not a fully remote position. You will spend time in our Chicago office.', 'hybrid'],
    ['We are a remote-first, but not remote-only company.', 'remote'],
    ['This role is not remote-only.', 'remote'],
    ['Do you want to work remotely? You need a remote setup.', 'remote'],
    ['Salary: $100,000 (DOE). This is an in-office position, Monday - Friday.', 'onsite'],
    ['Benefits include health, dental and vision coverage.\nLOCATION\nOn-site in New York, New York', 'onsite'],
    ['This role requires an active Secret security clearance and on-site work in Huntsville, Alabama.', 'onsite'],
    ['Please Note: This is a Utah-based hybrid position which will require some regular in-office days each week.', 'hybrid'],
    ['This role is hybrid, with 2-3 days a week onsite, so you will want to be within a reasonable commute of Des Moines.', 'hybrid'],
    ['Location: Onsite or remote', 'remote'],
    ['Conduct on-site or video site reviews of hospitals.', 'remote'],
    ['This role will be based in our San Francisco office. We currently require a minimum of three coordinated days in the office per week. As a perk, we also have up to four weeks per year of fully remote work!', 'hybrid'],
    ['This role is based out of our Boston office with in-office collaboration Tuesday through Friday, with the flexibility to work remotely on Mondays.', 'hybrid'],
    ['This role is based in our Tampa office.', 'onsite'],
    ['This role requires 5 days onsite in our Lehi, UT office. You can work remotely in August.', 'onsite'],
    ['We are a remote first company, but the nature of this role requires you to be in-person five days a week in our Boston office.', 'onsite'],
    ['Ability to work on-site at our San Diego (UTC) office Monday through Friday is required. Working from home is possible on some Fridays.', 'onsite'],
    ['This role can be based in our New York office on a hybrid schedule or can be fully remote.', 'remote'],
    ['This is a remote position, based out of our headquarters in Brisbane, California.', 'remote'],
    ['This position is based out of our headquarters in Rosslyn, VA, but is open to remote candidates within the U.S.', 'remote'],
    ['For folks with fewer than 4 years of experience, this role is based in our New York office.', 'remote'],
    ['This role is based in our New York office. This is a fully remote role until May.', 'remote'],
    ['The base salary range is for this position based at our San Francisco headquarters.', 'remote'],
    ['Must be able to work at location (this is not a work remote position)', 'onsite'],
    ['This position is based in Houston and requires being on-site - remote work not considered', 'onsite'],
    ['This role is hybrid and is not eligible for fully remote work.', 'hybrid'],
    ['Hybrid 3-days onsite/2-days remote, Monday-Friday, 8:00am-5:00pm', 'hybrid'],
    ['Campbell, CA — Hybrid, 3 days/week on-site', 'hybrid'],
    ['Hybrid, in our NYC office two days a week.', 'hybrid'],
    ['In-Office (3 Days Per Week)', 'hybrid'],
    ['This role is located out of our office in Arlington, VA / Pittsburgh, PA / Anywhere in the US.', 'remote'],
    ['This position is based out of the Minneapolis, MN headquarters and requires travel. Remote based candidates will be considered.', 'remote'],
    ['Ability to commute to and work onsite at our White Plains, NY office 3-4 days per week.', 'hybrid'],
  ])('%s → %s', (text, want) => expect(settleWorkplace('Analyst', text, 'remote')).toBe(want));
  it.each([
    ['This full-time, onsite position is for a professional who can work remotely with a team in another state.', 'onsite'],
    ['Onsite role: must be able to work in person in the New York office. You support people who work remotely.', 'onsite'],
    ['All qualified external applicants will be considered for an in-office role, based in Atlanta. Our staff may be working remotely.', 'onsite'],
    ['Location: Wixom, MI (in-person required). We are a team with remote work days for others.', 'onsite'],
    ['This is a travel-intensive, on-site role, not an office job. You work remotely between shows.', 'remote'],
    ['This is ideally an on-site position. Remote work can be arranged.', 'remote'],
    ['This is not a solely on-site role. You will be working remotely.', 'remote'],
    ['This is a remote position. This onsite role title is only used by the payroll system.', 'remote'],
  ])('said of this very job: %s → %s', (text, want) => expect(settleWorkplace('Analyst', text, 'remote')).toBe(want));
  it.each([
    ['All work is on-site. This is not a hybrid or remote position.', 'onsite'],
    ['This role is not eligible for remote or hybrid work.', 'onsite'],
    ['This is not a remote position. You are in the office three days a week.', 'hybrid'],
    ['We work a hybrid schedule.', 'hybrid'],
  ] as const)('a board says hybrid, the posting: %s → %s', (text, want) => expect(settleWorkplace('Analyst', text, 'hybrid')).toBe(want));
  it.each([
    ['This role is based at our HQ in New York City with an on-site requirement of at least three days per week. We are unable to consider remote candidates.', 'hybrid'],
    ['Location: On-site 4x a week (Tuesday-Friday) at a hub', 'hybrid'],
    ["You'll be in our Seattle office 3 days a week.", 'hybrid'],
    ['The coordinator will be on-site in the Santa Monica office five days per week.', 'onsite'],
    ['- You’re based in NYC and in the office at least 3 days a week, with some flexibility for evening events', 'hybrid'],
    ['We use a hybrid work model of 3 days in the office per week', 'remote'],
    ['New York employees work from our office three days a week', 'remote'],
    ['Must be available to work from the client’s office at least two days per week', 'remote'],
    ['Location: Remote or hybrid, 3 days a week in the office', 'remote'],
    ['For Bay Area–based employees, this role requires being in our San Mateo office at least three days a week.', 'remote'],
    ['This role spends 3 days per week in the field with reps, running in-person ride-alongs.', 'remote'],
  ] as const)('office days in other words: %s → %s', (text, want) => expect(settleWorkplace('Analyst', text, 'remote')).toBe(want));
  it.each([
    ['Location: Chicago, IL (Hybrid)\nYou will plan campaigns.', 'hybrid'],
    ['Location: Hybrid, Little Rock, Arkansas', 'hybrid'],
    ['Location: On-site, five days per week, in San Antonio, Texas.', 'onsite'],
    ['Location: Denver, CO (in-person)', 'onsite'],
    ['Location: Draper, UT (hybrid) or Remote', 'remote'],
    ['Location: Remote\nWork model: Hybrid', 'remote'],
    ['Location: Michigan, with an onsite interview expected in Kalamazoo', 'remote'],
    ['Location: New York, NY (Hybrid)\nThis is a fully remote position.', 'remote'],
  ] as const)('the line that says where, on a board that says remote: %s → %s', (text, want) => expect(settleWorkplace('Analyst', text, 'remote')).toBe(want));
  it.each([['Location: Boulder, CO (Hybrid / Remote)', 'hybrid'], ['Location: Remote or hybrid, depending on your area', 'hybrid'], ['Location: Montgomery, Alabama (In-Office preferred; Remote or Hybrid possible)', 'onsite']] as const)(
    'on a board that says nothing: %s → %s', (text, want) => expect(settleWorkplace('Analyst', text, 'onsite')).toBe(want));
  it('a title that starts with Onsite settles it', () => expect(settleWorkplace('Onsite - Medical Assistant', '3 days per week in our office', 'hybrid')).toBe('onsite'));
  it.each([
    ['Coppell, TX\nWork Schedule: Hybrid - Onsite: Tuesdays, Wednesdays, and Thursdays - Work from Home: Mondays and Fridays', 'hybrid'],
    ['This position requires presence in our San Jose office location 4 days per week; our designated work from home day is currently Tuesday.', 'hybrid'],
    ['You will work onsite at our San Francisco office Monday through Thursday with Friday being optional work from home.', 'hybrid'],
    ['Work From Home: No. Region: West', 'onsite'],
    ['There is no ability to work from home.', 'onsite'],
    ['Annual work from home stipend for remote employees', 'onsite'],
  ])('on a board that says on-site: %s → %s', (text, want) => expect(settleWorkplace('Analyst', text, 'onsite')).toBe(want));
  it('a title that says remote stands', () => expect(settleWorkplace('Analyst (Remote)', 'This is a hybrid role.', 'remote')).toBe('remote'));
  it.each([
    'Project Manager (Remote, Contract)', 'Care Review Clinician (RN) (Remote - Nevada)', 'Coder I-Remote', 'Program Manager (Payments) REMOTE',
    'Director, Creative - Freelance - US Remote', 'Solutions Architect (Remote Position)', 'Advisor | Remote Position', 'Director, Healthcare Services (Remote in MO)',
    'Pharmacy Customer Service Rep, Remote (Must Reside in Florida)', 'Fintech Co-Founder (100 % remote) (m/f/d)', 'Documentation Team Lead (REMOTE, FT)',
  ])('%s is remote on a board that says nothing', (title) => expect(settleWorkplace(title, '', 'onsite')).toBe('remote'));
  it.each([
    'Primary Care Physician - 4 days in clinic, 1 day remote', 'Behavior Analyst (BCBA)- 50% Remote', 'Dispatcher IN-OFFICE, NON-REMOTE', 'Engineer (AI)- NOT REMOTE',
    'Radiologist Grand Rapids or Remote', 'Remote Pilot Operator', 'Remote Sensing Data Scientist', 'Director, Enablement (Remote Eligible)', 'Billing Rep (Onsite, Hybrid, Remote)',
  ])('%s is not', (title) => expect(settleWorkplace(title, '', 'onsite')).not.toBe('remote'));
  it('and so does one that says on-site', () => {
    for (const t of ['Assistant Project Manager - (Onsite - HVAC, Plumbing, Mechanical)', 'Construction Project Manager (On-Site)', 'Clerk (100% onsite)']) expect(settleWorkplace(t, '', 'remote')).toBe('onsite');
    expect(settleWorkplace('Manager, Onsite Events Technology', '', 'remote')).toBe('remote');
  });
  it('a title that says hybrid settles it', () => expect(settleWorkplace('Paralegal / Hybrid Schedule', '', 'remote')).toBe('hybrid'));
});

describe('titles that name no job', () => {
  it.each(['Create your own job', 'Propose your own role', 'STANDARD - Template (Copy)', '2weeks (Copy) (Copy)', '2027 Internships Inquiry - All Locations', 'Call for CVs - Project Finance'])('%s', (title) => expect(isPlaceholder(title)).toBe(true));
  it.each(['Email Template Designer', 'Internship Coordinator', 'Summer Internship Opportunity', 'Account Executive (Copy)'])('%s names one', (title) => expect(isPlaceholder(title)).toBe(false));
  it('someone who works for a board has a job', () => expect(saysNotOpen('Board Operator', '') || saysNotOpen('Executive Assistant, Board of Directors', '')).toBe(false));
});

describe('a posting that says it is done in person', () => {
  it.each(['This onsite, second-shift opportunity is ideal for a steady hand.', 'This role is for in-person sessions at our office in Castle Rock, CO.'])('%s', (text) => expect(settleWorkplace('Mental Health Therapist', text, 'remote')).toBe('onsite'));
  it('not one that names a team or a choice', () => expect(settleWorkplace('Engineer', 'This onsite or remote role is yours to shape.', 'remote')).toBe('remote'));
});

describe('hands-on work a board calls remote', () => {
  const at = ['Tampa, Florida, United States', 'Remote (United States)'];
  it.each(['Professional Painter', 'Field Inspector 1099 Contractor', 'Bucket Operator - Chapin, SC', 'Driver / Operator', 'Home Infusion RN - Independent Contractor', 'Real Estate Photographer', 'Field Property Claims Adjuster II', 'Handyman Technician', 'Field Services Technician', 'CDL Fleet Milk Driver', 'Heavy Haul Driver - Class A CDL', 'Certified Nursing Assistant', 'Field Service Technician I', 'Caregiver- Butler County', 'Truck Driver-Warehouse Associate', 'Solar Journeyman Electrician', 'Direct Support Professional (DSP) Marion County', 'HVAC Service Technician – Mobile', 'Part-Time In-Home Behavior Technician (BT/RBT)', 'Swing, Driver- Benefits Day One', 'Tugboat Captain', 'Commercial Construction Foreman', 'Traveling Senior Superintendent', 'Arborist Trainee / Climber - Transmission', 'Heavy Equipment Operator - 100% Travel', 'Appliance Repair Technician', 'Underground Private Utility Locators'])('%s is in its town', (t) =>
    expect(handsOnPlaces(t, '', at)).toEqual(['Tampa, Florida, United States']));
  it.each(['Caregiver Coach', 'CDL Driver Recruiter', 'Caregiver Recruiter - Home Care', 'Help Desk Technician', 'Pharmacy Technician', 'NIC Kernel Driver Managing Engineer', 'Director of Driver Growth', 'Data Warehouse Engineer', 'Electrician Support (Remote)', 'Superintendent Recruiter', 'Machine Learning Engineer'])('%s stays as the board says', (t) =>
    expect(handsOnPlaces(t, '', at)).toBeNull());
  it('stays remote when the posting says so, or names no town', () => {
    expect(handsOnPlaces('Service Technician', 'This is a fully remote role.', at)).toBeNull();
    expect(handsOnPlaces('Millwork Installer', '', ['Remote (United States)'])).toBeNull();
    expect(handsOnPlaces('Warehouse Associate', 'If this is a remote position, the pay may be adjusted.', at)).toEqual([at[0]]);
  });
  it('puts a job that asks for ladders, attics or 50 pounds at its town, when its text never says remote', () => {
    const moves = (title: string, text: string) => handsOnPlaces(title, text, at);
    expect(moves('Commercial Roof Inspector', 'You climb tall ladders and take photos.')).toEqual([at[0]]);
    expect(moves('Grounds Crew Trainee', 'Must be able to carry 75 lbs.')).toEqual([at[0]]);
    expect(moves('Site Manager - Tampa', 'Visit our job sites. Climb stairs and ladders.')).toEqual([at[0]]);
    expect(moves('Site Manager - Tampa', 'Visit our job sites. Climb stairs and ladders. This role is remote.')).toBeNull();
    expect(moves('Account Executive', 'Ambitious people are climbing the ladder here.')).toBeNull();
    expect(moves('Regional Sales Manager', 'Lift up to 50 lbs. A company vehicle is given.')).toBeNull();
    expect(moves('Event Lead', 'Lift up to 50 lbs.')).toBeNull();
  });
  it('reads "not remote" and the health plan for what they are', () => {
    expect(handsOnPlaces('Field Service Technician II', 'WORK ARRANGEMENT: ON-SITE, FIELD-BASED. THIS IS NOT A REMOTE OR WORK-FROM-HOME JOB.', at)).toEqual([at[0]]);
    expect(handsOnPlaces('Diesel Mechanic', 'Benefits: free virtual doctor visits and a telehealth helpline.', at)).toEqual([at[0]]);
    expect(handsOnPlaces('Field Inspector 1099 Contractor', 'Work is primarily outdoors. Fully remote position with 100% travel expected.', at)).toEqual([at[0]]);
    expect(handsOnPlaces('Field Service Technician', 'While this role is remote, travel to our field sites is a core part.', at)).toEqual([at[0]]);
    expect(handsOnPlaces('Field Technician', 'WFH Stipend: $150 per month to cover the costs of working from home.', at)).toEqual([at[0]]);
    expect(handsOnPlaces('Service Technician', 'You answer calls. This is a remote position. Benefits include dental.', at)).toBeNull();
    expect(handsOnPlaces('Behavior Technician', 'You will run sessions by telehealth.', at)).toBeNull();
  });
  const LONG = 'You will plan the day, keep good notes and work with a kind team. '.repeat(12);
  it.each(['Middle School Teacher for the 2027-2028 SY', 'Physical Therapist - Home Health', 'Licensed Practical Nurse', 'Safety Coordinator', 'Commercial Roof Inspector', 'In-Home Sales Representative', 'RN - Obstetrical Unit/Med/Surg', 'Clinical Nursing Instructor (RN) Part-Time'])('%s: done in its town when a long text never speaks of remote work', (t) => {
    expect(handsOnPlaces(t, LONG, at)).toEqual([at[0]]);
    expect(handsOnPlaces(t, `${LONG} You will see patients by telehealth from home.`, at)).toBeNull();
    expect(handsOnPlaces(t, 'A short text.', at)).toBeNull();
  });
  it('a welder or a showroom lead is where the work is, also at a company that calls itself remote', () => {
    for (const t of ['Welder', 'LA Showroom Shift Lead']) expect(handsOnPlaces(t, `${LONG} We are a remote-first company. This is a remote role.`, at), t).toEqual([at[0]]);
    expect(handsOnPlaces('Showroom Sales Director', `${LONG} This is a remote role.`, at)).toBeNull();
  });
  it('believes "Remote Position: No" over the board', () => {
    expect(settleWorkplace('Payroll Clerk', 'Shift: Day\nRemote Position: No\nWe hire a clerk.', 'remote')).toBe('onsite');
    expect(settleWorkplace('Payroll Clerk', 'This role is fully remote: no on-site work required.', 'remote')).toBe('remote');
    expect(settleWorkplace('Payroll Clerk', 'Shift: Day\nRemote Position: Yes\nWe hire a clerk.', 'remote')).toBe('remote');
  });
  it.each(['Registered Nurse Case Manager', 'Virtual Middle School Teacher', 'Safety Consultant', 'Civil Engineer', 'Account Manager'])('%s stays as the board says', (t) => expect(handsOnPlaces(t, LONG, at)).toBeNull());
});

describe('a hiring event that is over', () => {
  it.each([
    ['Security Officer Virtual Hiring Event 12/2', true],
    ['Security Officer Hiring Event 11/10', true],
    ['Hiring Event 12/24 - Caregivers', false],
    ['Case Manager I/II: Hiring Event 01/07/2027 OKC', false],
    ['Open Interviews 12/20 and 1/5', false],
    ['Hiring Event 1/8', false],
    ['Data Center Security Officer Hiring Event', false],
    ['Nurse 12/2 Schedule', false],
    ['Open Interviews for Assistant Teachers / Teachers, December 10th', true],
    ['Open Interviews January 10th', false],
    ['May Hiring Event', false],
    ['Security Officer Virtual Hiring Event 12-22-26', true], ['Oakland Hiring Event - 12.15', true], ['Daycare Lead Teacher - Walk-In Interviews 12/10 (4pm-6pm)', true], ['Virtual Data Center Security Officer Hiring Events 12/1 & 12/8', true],
    ['Citywide Hiring Event - Cage Cashier 12.3.2026 - 10:00 AM - 3:00 PM', true], ['$23.50-$25.00 In Home Caregiver - Job Fair', false], ['Security Officer Virtual Hiring Event 12-30', false], ['Hiring Event for Drivers, $12.15/hour', false],
  ])('%s → %s', (t, want) => expect(eventOver(t, '2026-12-24')).toBe(want));
  it.each([
    ['Phlebotomist Hiring Event', 'We are hosting an event for Phlebotomists in Anaheim, CA.\nHiring event on Thursday, December 17, 2026, from 9:00 AM', true],
    ['HIRING EVENT: Riverside Motors', 'When: Tuesday, October 27th - Wednesday, October 28th\nTime: 1:00', true],
    ['Virtual Hiring Events', 'Dates: 12/15, 12/22, and 12/29\nTime: 10am', false],
    ['Hiring Event for Grand Opening of New Grocery Store', 'Date: December 3, 2026\nTime: 3:00pm\nJoin us for our new store opening on January 20, 2027!', true],
    ['Resort Sales Hiring Event', 'Thursday, December 10 | 4:30 PM – 6:30 PM\nMeet us in person', true],
    ['Job Fair', 'We are hosting a Job Fair on January 7th at our plant. Founded December 1, 1950.', false],
    ['Hiring Event', 'Open every day. Pay: $12.15 per hour', false],
    ['Outside Sales Representative', 'Stop by our OPEN INTERVIEWS 12/22', false],
  ])('%s, by its text → %s', (t, text, want) => expect(eventOver(t, '2026-12-24', text)).toBe(want));
});

describe('only for people who work there', () => {
  it.each([
    ['Travel Training Coordinator (INTERNAL APPLICANTS ONLY)', '', true],
    ['INTERNAL ONLY - Guest Support Lead', '', true],
    ['NOC Admin - internal hire only', '', true],
    ['Internal Job Posting: Director of Engineering', '', true],
    ['Internal Hire - Junior Project Manager', '', true],
    ['Research Manager for Nigeria (Internal Applicants)', '', true],
    ['Transfer Facility Operator - Internal', '', true],
    ['Case Manager III', 'THIS POSITION IS OPEN TO CURRENT OKDHS EMPLOYEES ONLY. Apply today.', true],
    ['Paralegal', '(This role is open to internal applicants only)', true],
    ['Account Executive', 'Only internal applicants (current employees) will be considered for this vacancy.', true],
    ['Court Associate', 'This position is posted for bidding and internal application by current Judicial Branch employees only.', true],
    ['Solutions Engineer', '***Open to Current EWN Employees Only***', true],
    ['Camp Staff', 'This posting is for Returning YMCA Camp Staff ONLY', true],
    ['Returning Staff Application', '', true],
    ['Campus Security - Open to Riverside High School District Regular and Substitute Employees Only', '', true],
    ['RN - Cardiac ICU - Department Only', '', true],
    ['Pre-Access Associate (PRN) - Open to Xavier Students Only', '', true],
    ['Substitute Teacher - Michigan Public School Retirees Only', '', true],
    ['Summer Academies - CLASSIFIED (To be filled within district)', '', true],
    ['Micro Internship - STUDENTS ONLY', '', false],
    ['Research Aide - College Students Only', '', false],
    ['Cook - PRN only', '', false],
    ['Co-op', 'This position is open to current College Students only.', false],
    ['Loader', 'This application is considered current for ninety (90) days only.', false],
    ['Nurse', 'The 401k is open to current employees only after 90 days', false],
    ['Physician - Internal Medicine', 'Open to all.', false],
    ['Internal Auditor', '', false],
    ['Internal Travel RN - Emergency Dept', '', false],
    ['Sales Manager - Internal', '', false],
    ['Staff Engineer, Internal Tools', '', false],
    ['Nurse', 'This position is open to internal and external applicants.', false],
    ['Nurse', 'The referral bonus is only for current employees. This position is open to current employees and the public.', false],
  ])('%s %s → %s', (title, text, want) => expect(staffOnly(title, text)).toBe(want));
});

describe('leftovers', () => {
  it('a note to a company’s own people is not a job', () => {
    expect(saysNotOpen('Our Power', 'Please only use this for Our Power interns. Thank you.')).toBe(true);
    expect(saysNotOpen('Acme PSEG', 'Job type: Full-Time\nPlease use this opening for Acme PSEG candidates only. Thank you.')).toBe(true);
    expect(saysNotOpen('Acme Mechanical Maintenance', "Please use only for Acme Mechanical intern's.")).toBe(true);
    expect(saysNotOpen('Senior Accountant', 'INTERNAL USE ONLY: - Senior Accountant considerations from applicants applying in other job openings.')).toBe(true);
    expect(saysNotOpen('Store Associate', 'Compensation: DOE\nTest for training purposes\nMust be able to lift and bend')).toBe(true);
    expect(saysNotOpen('Lab Tech', 'Please use the side door for interviews only. We test water for training purposes and label it for internal use only.')).toBe(false);
    expect(saysNotOpen('Acme America Positions', 'For open positions in the United States, please visit the Acme USA careers page.')).toBe(true);
    expect(staffOnly('OH ISR Pivots', 'HRE / FM Pivots to ISR')).toBe(true);
    for (const t of ['Electrical Engineer - Former Intern', 'Electrical Engineer Intern - Returning to Lakeside Works', 'Analyst (Returning Interns Only)', 'Farm Specialist - VISA TN (candidates from Mexico and Canada Only)']) expect(staffOnly(t, ''), t).toBe(true);
    for (const t of ['Electrical Engineer Intern', 'Coordinator, Former Foster Youth', 'Career Coach - Returning Veterans']) expect(staffOnly(t, ''), t).toBe(false);
  });
  it('a job that began half a year ago or more', () => {
    const day = '2026-12-24';
    expect(startedLongAgo('Position Type: Full time. Start Date: June 2022. Location: Edgewood', day)).toBe(true);
    expect(startedLongAgo('The start date for the positions is August 2022.', day)).toBe(true);
    expect(startedLongAgo('Start date: January 5, 2027', day)).toBe(false);
    expect(startedLongAgo('Start Date: November 2026', day)).toBe(false);
    expect(startedLongAgo('We began in March 2019.', day)).toBe(false);
  });
  it('a job only the staff may have, said in the text', () => {
    expect(staffOnly('Track Maintainer', 'An eligibility list for the next 6 months.\nInternal Applicants ONLY\nA record check follows.')).toBe(true);
    expect(staffOnly('Court Supervisor', '*THIS RECRUITMENT IS OPEN ONLY TO CURRENT COUNTY CLERK OF SUPERIOR COURT STAFF*')).toBe(true);
    expect(staffOnly('Referral Specialist', '**Eligible for Internal Applicants only** We are looking for people.')).toBe(true);
    expect(staffOnly('Recruiter', 'You help internal candidates only when asked.')).toBe(false);
  });
});

describe('a remote job its board calls on-site', () => {
  it.each([
    ['Fatigue Management Consultant', 'Location: Remote\nReports To: Manager', ['San Jose, CA']],
    ['Data Engineer', 'Position Title: Data Engineer\nLocation: Remote from the U.S.', ['United States']],
    ['Corporate Event Planner', 'Location: Remote but must live in Charlotte, NC or within 90 min of an airport', ['Charlotte, NC']],
    ['Solution Consultant', 'You Will Enjoy\n- Freedom: we are remote-first', ['United States']],
  ])('%s: %s', (title, text, places) => expect(remoteByText(title, text, places)).toBe(true));
  it.each([
    ['Producer', 'Location: Remote or hybrid, depending on your area', ['Irvine, CA']],
    ['Writer', 'Location: Remote/hybrid from within commuting distance', ['Panama City, FL']],
    ['Camp Cook', 'Location: Remote sites across Alaska', ['Anchorage, AK']],
    ['POS Installation Technician', 'Location: Remote', ['Illinois']],
    ['Fulfillment Associate (On-site)', '- Remote-First: we value autonomy', ['Pennsylvania']],
    ['Campaign Manager', 'Location: Remote (within BC, Canada)', ['San Diego, CA']],
    // A company's own words about itself don't move a job that names its town.
    ['Product Manager', 'We are a remote-first company', ['New York, NY']],
    ['Analyst', 'We are a remote-first company. This role is on-site in Austin.', ['United States']],
  ])('not %s: %s', (title, text, places) => expect(remoteByText(title, text, places)).toBe(false));
  it('a text that says it is no remote job beats the board', () =>
    expect(settleWorkplace('Service Lead', 'WORK ARRANGEMENT: ON-SITE, FIELD-BASED. THIS IS NOT A REMOTE OR WORK-FROM-HOME JOB.', 'remote')).toBe('onsite'));
});

it('a summer camp job of this year is over in December', () => {
  expect(seasonOver('Summer Camp Assistant Director - 2026', TODAY)).toBe(true);
  expect(seasonOver('Summer Camp Assistant Director - 2027', TODAY)).toBe(false);
});

describe("a school's jobs for its own students", () => {
  it.each([
    ['WS - Admissions Office Assistant - FWS', '', 'University of Lakeside'],
    ['Student Worker - Library', '', 'Lakeside College'],
    ['Spring Chem Student Teaching Assistant (WS-ST2)', 'Name and Address of Employer: Lake Anna College, 100 Main St.', 'Lake Anna'],
    ['Student - Catering Worker', '', 'Lakeside University'],
    ['WS - Spring Term - INTERNSHIP - Community Care Center', '', 'University of Lakeside'],
    ['Summer Student Researcher - WS-NST2', 'Name and Address of Employer: Lake Anna College, 100 Main St.', 'Lake Anna'],
    ['Student Administrative Aide 1 - Public Service', 'Requires active enrollment as a student at Lakeside University.', 'Lakeside'],
    ['Lab Monitor', 'Must be a currently enrolled student at Lakeside College.', 'Lakeside College'],
  ])('%s at %s%s is left out', (title, text, company) => expect(ownStudentsOnly(title, text, company)).toBe(true));
  it.each([
    ['Student Employment Coordinator', 'Lead the Federal Work-Study program.', 'Lakeside College'],
    ['Student Services Assistant', '', 'Lakeside College'],
    ['Assistant Athletic Trainer', 'Type of Student Employment: Not applicable. Cares for student employees and athletes.', 'Lakeside College'],
    ['Student Accounts Clerk', '', 'Lakeside University'],
    ['Student Affairs Assistant', 'Supervise student workers.', 'Lakeside University'],
    ['Maintenance Work-Study Program', 'Classes are held at Great Plains College.', 'Lakeside Mining'],
    ['Bus Driver', 'This position supports the Corporate Work Study Program.', 'Lakeside Jesuit High School'],
    ['Individual Student Aide', 'Support one student through the day.', 'Lakeside Academy'],
    ['Contract Student Worker - Firmware Engineer', 'Must be enrolled at a university.', 'Rover Works'],
    ['Engagement Ambassador', 'Must be enrolled as a student at Lakeside University.', 'Campus Papers'],
    ['Software Engineer Intern', 'Must be enrolled at Lakeside University.', 'Lakeside University'],
  ])('%s (%s, %s) stays', (title, text, company) => expect(ownStudentsOnly(title, text, company)).toBe(false));
});

describe('closing days, more ways', () => {
  it.each([
    ['Please submit your online application by January 22nd, 2026, at 11:59 PM PST.', '2026-01-22'],
    ['Please submit your application by Sunday, April 20, 2025.', '2025-04-20'],
    ['We should receive your application before November 15, 2026.', '2026-11-15'],
    ['Deadline: November 1, 2026 Start date: January 5, 2027', '2026-11-01'],
    ['$500 sign-on bonus for candidates who apply before November 30th, 2026.', null],
    ['Preferences will be given to candidates who apply by November 15th, 2026.', null],
    ['Applicants for the fall are encouraged to apply by August 1, 2026.', null],
    ['To be considered for a January 2027 start, please apply by November 30, 2026.', null],
  ])('%s', (text, day) => expect(deadlineOf(text)).toBe(day));
  it.each([
    ["Please note: this is not a job that's being actively recruited for. We would love to hear from you."],
    ["This is not a job application; it's an invitation to stay on our radar."],
    ['THIS IS NOT AN EMPLOYMENT OPPORTUNITY. The mentorship is for students.'],
  ])('no job: %s', (text) => expect(saysNotOpen('Operations Lead', text)).toBe(true));
  it('a job that is more than a job stays', () => {
    for (const t of ['This is not a job. This is a career.', 'This is not a job for someone who wants to sit still.', 'This is not a position for which sponsorship will be provided.']) expect(saysNotOpen('Sales Consultant', t), t).toBe(false);
  });
});

describe('the line that says where the work is done', () => {
  it.each([
    ['Chicago, IL (Hybrid)', 'hybrid'], ['NYC, hybrid', 'hybrid'], ['CHICAGO (HYBRID, 2 DAYS ONSITE)', 'hybrid'], ['Onsite in Dover, DE (hybrid)', 'hybrid'],
    ['In-person in New York City Mon-Weds, remote Thurs-Fri.', 'hybrid'], ['3 days at Dover Office with 2 days remote', 'hybrid'],
    ['San Francisco, CA (Onsite/Hybrid)', 'onsite'], ['Onsite (or Hybrid)', 'onsite'], ['New York, NY (Hybrid optional)', 'onsite'], ['Dover, DE (hybrid available after probation)', 'onsite'],
    ['On-site, 5 days a week. Will eventually move to 3 days onsite, 2 days remote.', 'onsite'], ['This is not a remote or hybrid position', 'onsite'],
  ] as const)('Location: %s is %s', (line, want) => expect(settleWorkplace('Analyst', `About us\n\nLocation: ${line}\nWhat you will do`, 'onsite')).toBe(want));
  it('a service technician stays on-site', () => expect(settleWorkplace('Field Service Technician', 'Location: Dover, DE (Hybrid)', 'onsite')).toBe('onsite'));
});

describe('an employer’s blank template, put online by mistake', () => {
  it.each(['Security Officer - TEMPLATE', 'TEMPLATE Full-Time Parts Driver', 'Service Coordinator Template', 'Sales Supervisor, Full Time - Template'])('%s is no job', (title) => expect(saysNotOpen(title, 'We are hiring.')).toBe(true));
  it.each(['Process & Template Specialist - Onsite', 'Template Designer', 'Temple Security Officer'])('%s is one', (title) => expect(saysNotOpen(title, 'We are hiring.')).toBe(false));
});

describe('five days a week in the office is not hybrid', () => {
  it.each(['This role is 5 days a week in office in San Francisco.', 'On-site, five days a week, in the room with the team', '5 DAYS A WEEK IN THE OFFICE, NO REMOTE', 'Location: Corporate Office (Full-Time) 5 days in office'])(
    '%s', (line) => expect(settleWorkplace('Accountant', `About us\n\n${line}\nWhat you will do`, 'hybrid')).toBe('onsite'));
  it.each([
    'In-office expectation: 4-5 days per week', 'In office 5 days a week for the first 90 day training period', 'Some roles are required to be 5 days in the office', 'You will come on-site up to 5 days per month',
    'In-office catered lunches 5 days per week', 'Hybrid workweek, typically 4 days onsite (initially 5 days onsite)', 'You can work in our office. Five days of paid leave to volunteer',
  ])('not: %s', (line) => expect(settleWorkplace('Accountant', `About us\n\n${line}\nWhat you will do`, 'hybrid')).toBe('hybrid'));
});

it('reads "100% onsite" and "US Hybrid" in a title', () => {
  expect(settleWorkplace('Site Quality Specialist (Hydroelectric power - 100% onsite/Part-time)', 'About us', 'remote')).toBe('onsite');
  expect(settleWorkplace('Account Director - US Hybrid (MUST BE IN NYC)', 'About us', 'remote')).toBe('hybrid');
});
