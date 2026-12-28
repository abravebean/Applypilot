/** Twenty made-up people, each as the facts their resume holds. `formats.ts` writes them out; a reader must give these facts back. */
export interface Job { title: string; company: string; place: string; start: string; end: string; points: string[] }
export interface Person {
  name: string;
  email: string;
  phone: string;
  city: string;
  summary?: string;
  jobs: Job[];
  /** Groups of skills; the group's name is used only by formats that show groups. */
  skills: Record<string, string[]>;
  school: Array<{ degree: string; school: string; year: string }>;
  certs?: string[];
  /** A section of its own: awards, clubs, volunteering. */
  more?: { heading: string; points: string[] };
  projects?: Array<{ name: string; tools: string; points: string[] }>;
}

const job = (title: string, company: string, place: string, start: string, end: string, ...points: string[]): Job => ({ title, company, place, start, end, points });

export const PEOPLE: Person[] = [
  {
    name: 'Hannah Birchwood', email: 'hannah.birchwood@example.com', phone: '(405) 555-0101', city: 'Tulsa, OK',
    summary: 'Hotel manager who has run shifts of 25 people and likes the busiest nights best.',
    jobs: [
      job('Assistant General Manager', 'Example Lakeside Inn', 'Tulsa, OK', '2024-09', 'present', 'Ran the day shift of a lakeside inn, from the kitchen and laundry to the pool and the parking lot', 'Cut overtime by a third with a weekly plan of full and empty rooms'),
      job('Front Office Manager', 'Example Lakeside Inn', 'Tulsa, OK', '2022-08', '2024-09', 'Trained 14 new clerks in the first year', 'Raised guest scores from 81 to 92'),
      job('Research Intern', 'Example Center for Small Towns', 'Norman, OK', '2021-08', '2021-12', 'Asked 80 shop owners what they need and wrote it up in 20 pages'),
    ],
    skills: { Office: ['PowerPoint', 'Excel'], Languages: ['English', 'Vietnamese'] },
    school: [{ degree: 'Bachelor of Hospitality Management', school: 'Example State University', year: 'December 2022' }],
    more: { heading: 'Awards', points: ['Best newcomer at the state innkeepers’ dinner', 'Volunteer of the year at the county fair'] },
  },
  {
    name: 'Marcus Delgado', email: 'marcus.d@example.com', phone: '512-555-0102', city: 'Austin, TX',
    jobs: [
      job('Senior Software Engineer', 'Brightpath Labs', 'Austin, TX', '2021-03', 'present', 'Built a scheduling service in Go and PostgreSQL — it now handles 4 million bookings a month', 'Led the move of 30 services to Kubernetes', 'Mentored three junior engineers'),
      job('Software Engineer', 'Cedar Apps Inc.', 'Round Rock, TX', '2017-06', '2021-02', 'Wrote the payments page in React and TypeScript', 'Cut page load time from 6 seconds to 2'),
    ],
    skills: { Languages: ['Go', 'TypeScript', 'Python'], Tools: ['PostgreSQL', 'Kubernetes', 'Docker'] },
    school: [{ degree: 'B.S. Computer Science', school: 'Example Tech University', year: '2017' }],
    projects: [{ name: 'Trail Finder', tools: 'React, Mapbox', points: ['Shows 900 hiking trails near a phone’s location'] }],
  },
  {
    name: 'Denise Okoro-Hall', email: 'denise.okorohall@example.com', phone: '404.555.0103', city: 'Atlanta, GA',
    summary: 'Registered nurse with eight years in emergency and intensive care.',
    jobs: [
      job('Registered Nurse, Emergency Department', 'Peachtree Regional Hospital', 'Atlanta, GA', '2020-05', 'present', 'Cared for up to six patients at a time in a 40-bed emergency department', 'Taught the triage steps to 12 new nurses'),
      job('Staff Nurse', 'Southside Medical Center', 'Macon, GA', '2016-07', '2020-04', 'Gave medicine, drew blood and charted in Epic', 'Won the unit’s patient care award in 2019'),
    ],
    skills: { Clinical: ['Triage', 'IV therapy', 'Wound care'], Systems: ['Epic', 'Cerner'] },
    school: [{ degree: 'Bachelor of Science in Nursing', school: 'Example College of Nursing', year: 'May 2016' }],
    certs: ['Registered Nurse License, Georgia', 'BLS and ACLS, American Heart Association'],
  },
  {
    name: 'Tom Becker', email: 'tbecker@example.com', phone: '(614) 555-0104', city: 'Columbus, OH',
    jobs: [
      job('Warehouse Lead', 'Buckeye Freight', 'Columbus, OH', '2019-11', 'present', 'Load and check 35 trucks a week', 'Run the forklift training for every new worker'),
      job('Order Picker', 'Example Grocers', 'Dublin, OH', '2017-02', '2019-10', 'Picked 140 orders an hour with a scanner', 'Kept two aisles stocked and clean'),
      job('Dishwasher', 'Corner Diner', 'Columbus, OH', '2015-06', '2017-01', 'Washed dishes for 90 seats on weekend nights'),
    ],
    skills: { Skills: ['Forklift', 'RF scanner', 'Inventory', 'Shipping and receiving'] },
    school: [{ degree: 'High School Diploma', school: 'Example High School', year: '2015' }],
    certs: ['Forklift Operator Certification'],
  },
  {
    name: 'Aaliyah Brooks', email: 'aaliyah.brooks@example.com', phone: '(312) 555-0105', city: 'Chicago, IL',
    summary: 'Data analyst who turns sales numbers into plain advice.',
    jobs: [
      job('Senior Data Analyst', 'Lakefront Insurance Group', 'Chicago, IL', '2022-01', 'present', 'Built 25 charts and reports for the finance and sales teams', 'Moved nine years of claims to a new database in one weekend — with no lost rows', 'Automated the month-end report with SQL and Excel, which saved two days each month'),
      job('Data Analyst', 'Example Retail Co.', 'Evanston, IL', '2019-06', '2021-12', 'Wrote SQL queries over two billion rows', 'Tested prices in 40 stores'),
      job('Research Assistant', 'Example University', 'Urbana, IL', '2018-05', '2019-05', 'Cleaned survey data for a study of 3,000 families'),
    ],
    skills: { Data: ['SQL', 'Power BI', 'Excel', 'Tableau'], Programming: ['Python', 'R'] },
    school: [{ degree: 'B.A. Economics', school: 'Example University', year: 'May 2019' }],
  },
  {
    name: 'José Ramírez Jr.', email: 'jose.ramirez@example.com', phone: '(915) 555-0106', city: 'El Paso, TX',
    jobs: [
      job('Journeyman Electrician', 'Franklin Mountain Electric LLC', 'El Paso, TX', '2018-04', 'present', 'Wire new homes and small shops, about 30 a year', 'Read blueprints and order parts for a crew of four'),
      job('Electrician Apprentice', 'Desert Sun Builders', 'Las Cruces, NM', '2014-06', '2018-03', 'Pulled wire and set boxes on 60 job sites'),
    ],
    skills: { Trade: ['Conduit bending', 'Blueprint reading', 'Troubleshooting'], Languages: ['Spanish', 'English'] },
    school: [{ degree: 'Certificate in Electrical Technology', school: 'Example Technical College', year: '2014' }],
    certs: ['Texas Journeyman Electrician License', 'OSHA 30'],
  },
  {
    name: 'Priya Raman', email: 'priya.raman@example.com', phone: '(408) 555-0107', city: 'San Jose, CA',
    summary: 'Computer science student looking for a summer internship.',
    jobs: [job('Teaching Assistant', 'Example State University', 'San Jose, CA', '2025-08', 'present', 'Hold weekly office hours for 60 students in data structures', 'Grade homework in Python')],
    skills: { Languages: ['Python', 'Java', 'C++'], Tools: ['Git', 'Linux', 'Flask'] },
    school: [{ degree: 'B.S. Computer Science', school: 'Example State University', year: 'May 2027' }],
    projects: [
      { name: 'Bus Buddy', tools: 'Python, Flask', points: ['Tells riders by text when the next bus is late', 'Used by 200 students in its first month'] },
      { name: 'Recipe Sorter', tools: 'Java', points: ['Sorts 5,000 recipes by what is in the fridge'] },
    ],
    more: { heading: 'Leadership', points: ['President of the Women in Computing club, with 85 members', 'Ran a one-day coding camp for middle schoolers'] },
  },
  {
    name: 'Walter Nguyen', email: 'walter.nguyen@example.com', phone: '(206) 555-0108', city: 'Seattle, WA',
    jobs: [
      job('Staff Accountant', 'Rainier Outdoor Supply', 'Seattle, WA', '2020-02', 'present', 'Close the books for three companies in five days each month', 'Prepare 40 tax schedules a year'),
      job('Accounts Payable Clerk', 'Example Shipping Company', 'Tacoma, WA', '2017-09', '2020-01', 'Paid 600 bills a month in QuickBooks', 'Found $18,000 in double payments'),
    ],
    skills: { Accounting: ['GAAP', 'QuickBooks', 'NetSuite'], Office: ['Excel', 'Word'] },
    school: [{ degree: 'Bachelor of Science in Accounting', school: 'Example University', year: 'June 2017' }],
    certs: ['Certified Public Accountant (CPA), Washington'],
  },
  {
    name: 'Grace O’Malley', email: 'grace.omalley@example.com', phone: '(617) 555-0109', city: 'Boston, MA',
    summary: 'Third grade teacher with nine years in public schools.',
    jobs: [
      job('Third Grade Teacher', 'Example Elementary School', 'Boston, MA', '2017-08', 'present', 'Teach reading, writing and math to 24 children', 'Raised reading scores by 12 points in two years', 'Lead the school’s science fair'),
      job('Substitute Teacher', 'Quincy Public Schools', 'Quincy, MA', '2015-09', '2017-06', 'Covered classes in nine schools, often with an hour’s notice'),
    ],
    skills: { Teaching: ['Lesson planning', 'Classroom management', 'Google Classroom'] },
    school: [{ degree: 'Master of Education', school: 'Example College', year: '2017' }, { degree: 'Bachelor of Arts in English', school: 'Example University', year: '2015' }],
    certs: ['Massachusetts Teaching License, Grades 1-6'],
  },
  {
    name: 'Kevin Osei', email: 'kosei@example.com', phone: '(303) 555-0110', city: 'Denver, CO',
    jobs: [
      job('Store Manager', 'Alpine Sporting Goods', 'Denver, CO', '2021-10', 'present', 'Manage 22 people and $4.2M in yearly sales', 'Hire, train and schedule the whole team'),
      job('Assistant Store Manager', 'Alpine Sporting Goods', 'Denver, CO', '2019-04', '2021-09', 'Opened and closed the store five days a week'),
      job('Sales Associate', 'Alpine Sporting Goods', 'Boulder, CO', '2016-05', '2019-03', 'Sold skis, boots and bikes', 'Named top seller of the 2018 season'),
    ],
    skills: { Retail: ['Merchandising', 'Scheduling', 'Loss prevention'], Systems: ['Shopify', 'Lightspeed'] },
    school: [{ degree: 'Associate of Applied Science, Business', school: 'Example Community College', year: '2018' }],
  },
  {
    name: 'Sofia Lindqvist', email: 'sofia.lindqvist@example.com', phone: '(612) 555-0111', city: 'Minneapolis, MN',
    summary: 'Product designer focused on tools that people use all day.',
    jobs: [
      job('Product Designer', 'Northern Lights Software', 'Minneapolis, MN', '2022-04', 'present', 'Designed the phone app from first sketch to launch', 'Tested 14 drafts with real nurses — and dropped 9 of them'),
      job('UX Designer', 'Example Health Systems', 'St. Paul, MN', '2019-01', '2022-03', 'Drew screens in Figma for a team of ten developers', 'Wrote the first style guide'),
      job('Graphic Designer', 'Freelance', 'Remote', '2016-06', '2018-12', 'Made logos and menus for 25 small restaurants'),
    ],
    skills: { Design: ['Figma', 'Sketch', 'Illustrator'], Research: ['User interviews', 'Usability testing'] },
    school: [{ degree: 'BFA Graphic Design', school: 'Example College of Art', year: '2016' }],
  },
  {
    name: 'Darnell Price', email: 'darnell.price@example.com', phone: '(901) 555-0112', city: 'Memphis, TN',
    jobs: [
      job('CDL-A Truck Driver', 'Bluff City Transport', 'Memphis, TN', '2018-08', 'present', 'Drive 2,500 miles a week across nine states', 'No accidents in 700,000 miles'),
      job('Delivery Driver', 'Example Parcel', 'Memphis, TN', '2015-03', '2018-07', 'Delivered 150 parcels a day'),
    ],
    skills: { Skills: ['Hazmat', 'Route planning', 'Electronic logs'] },
    school: [{ degree: 'GED', school: 'Example Adult School', year: '2012' }],
    certs: ['Commercial Driver’s License, Class A', 'TWIC card'],
    more: { heading: 'Volunteering', points: ['Drive the food bank truck two Saturdays a month'] },
  },
  {
    name: 'Mei-Ling Chow', email: 'meiling.chow@example.com', phone: '(415) 555-0113', city: 'San Francisco, CA',
    summary: 'Marketing manager with a record of growing small brands.',
    jobs: [
      job('Marketing Manager', 'Golden Gate Tea Company', 'San Francisco, CA', '2021-06', 'present', 'Grew the mailing list from 4,000 to 61,000 people', 'Plan a yearly budget of $900,000', 'Run ads on Google and Instagram'),
      job('Marketing Coordinator', 'Example Books', 'Oakland, CA', '2018-02', '2021-05', 'Set up 70 author events', 'Wrote a weekly newsletter read by 20,000 people'),
    ],
    skills: { Marketing: ['Google Analytics', 'SEO', 'Mailchimp', 'HubSpot'], Design: ['Canva', 'Photoshop'] },
    school: [{ degree: 'B.A. Communications', school: 'Example State University', year: '2017' }],
  },
  {
    name: 'Robert J. Fields', email: 'rjfields@example.com', phone: '(757) 555-0114', city: 'Norfolk, VA',
    jobs: [
      job('Logistics Specialist', 'U.S. Navy', 'Norfolk, VA', '2014-01', '2022-01', 'Tracked $12M of parts for a ship with 300 sailors', 'Led a shop of eight sailors'),
      job('Supply Clerk', 'Example Marine Repair', 'Hampton, VA', '2022-03', 'present', 'Order and store parts for four repair crews', 'Count the stockroom each quarter'),
    ].reverse(),
    skills: { Skills: ['Supply chain', 'SAP', 'Inventory control', 'Leadership'] },
    school: [{ degree: 'Associate of Arts, Logistics', school: 'Example Military Academy', year: '2021' }],
    certs: ['Secret Clearance'],
  },
  {
    name: 'Leila Haddad', email: 'leila.haddad@example.com', phone: '(313) 555-0115', city: 'Dearborn, MI',
    summary: 'Medical assistant who speaks Arabic, English and French with patients.',
    jobs: [
      job('Medical Assistant', 'Example Family Clinic', 'Dearborn, MI', '2021-02', 'present', 'Room 35 patients a day and take vital signs', 'Give flu shots and draw blood'),
      job('Receptionist', 'Riverside Dental', 'Detroit, MI', '2018-10', '2021-01', 'Booked visits and checked insurance for three dentists', 'Answered 80 calls a day'),
      job('Cashier', 'Fresh Harvest Market', 'Detroit, MI', '2016-05', '2018-09', 'Served 200 customers a day'),
    ],
    skills: { Clinical: ['Phlebotomy', 'EKG', 'Vital signs'], Languages: ['Arabic', 'French'] },
    school: [{ degree: 'Medical Assisting Diploma', school: 'Example Career Institute', year: '2020' }],
    certs: ['Certified Medical Assistant (CMA)'],
  },
  {
    name: 'Ethan Wright', email: 'ethan.wright@example.com', phone: '(208) 555-0116', city: 'Boise, ID',
    jobs: [
      job('Mechanical Engineer', 'Snake River Robotics', 'Boise, ID', '2023-07', 'present', 'Designed a pump housing in SolidWorks that weighs 30% less', 'Ran wear tests on 40 parts and wrote up each result'),
      job('Engineering Intern', 'Example Aerospace Corp.', 'Mountain Home, ID', '2022-05', '2022-08', 'Drew brackets in Fusion 360', '3D printed test parts for the wind tunnel'),
    ],
    skills: { CAD: ['SolidWorks', 'Fusion 360', 'AutoCAD'], Shop: ['3D printing', 'CNC machining'], Programming: ['Python', 'MATLAB'] },
    school: [{ degree: 'B.S. Mechanical Engineering', school: 'Example State University', year: 'May 2023' }],
    projects: [{ name: 'Beetle House', tools: 'Fusion 360', points: ['Built a hide for a zoo’s beetles from washable plastic'] }],
  },
  {
    name: 'Carol Ann Simmons', email: 'carolann.simmons@example.com', phone: '(502) 555-0117', city: 'Louisville, KY',
    summary: 'Executive assistant with 15 years beside busy leaders.',
    jobs: [
      job('Executive Assistant', 'Bluegrass Health Partners', 'Louisville, KY', '2015-04', 'present', 'Keep the calendars of two vice presidents', 'Plan travel, meetings and a yearly event for 400 guests'),
      job('Office Manager', 'Example Law Offices', 'Louisville, KY', '2010-01', '2015-03', 'Ran the office for nine lawyers', 'Ordered supplies and paid the bills'),
    ],
    skills: { Office: ['Outlook', 'Excel', 'Concur'], Strengths: ['Event planning', 'Travel booking'] },
    school: [{ degree: 'Associate Degree in Business', school: 'Example Community College', year: '2009' }],
  },
  {
    name: 'Yusuf Demir', email: 'yusuf.demir@example.com', phone: '(646) 555-0118', city: 'New York, NY',
    jobs: [
      job('Line Cook', 'Harbor Street Kitchen', 'New York, NY', '2022-11', 'present', 'Cook 180 covers a night on the grill station', 'Train new cooks on food safety'),
      job('Prep Cook', 'Example Hotel', 'Brooklyn, NY', '2020-09', '2022-10', 'Cut vegetables and made sauces for 300 guests'),
      job('Barista', 'Bean & Leaf Cafe', 'Queens, NY', '2019-03', '2020-08', 'Made 250 drinks a shift', 'Counted the cash drawer each night'),
    ],
    skills: { Kitchen: ['Grill', 'Knife skills', 'Food safety'], Languages: ['Turkish', 'English'] },
    school: [{ degree: 'Culinary Arts Certificate', school: 'Example Cooking School', year: '2020' }],
    certs: ['ServSafe Food Handler'],
  },
  {
    name: 'Natalie Cruz', email: 'natalie.cruz@example.com', phone: '(480) 555-0119', city: 'Mesa, AZ',
    summary: 'Tester who finds the bug before the customer does.',
    jobs: [
      job('QA Analyst', 'Saguaro Bank', 'Phoenix, AZ', '2021-05', 'present', 'Test the bank’s phone app before each monthly release', 'Wrote 120 Playwright tests for the sign-in and transfer pages', 'Log and retest bugs in Jira'),
      job('Customer Support Specialist', 'Example Telecom', 'Tempe, AZ', '2018-08', '2021-04', 'Answered 60 calls a day', 'Wrote help pages that cut repeat calls by a fifth'),
    ],
    skills: { Testing: ['Playwright', 'Postman', 'Selenium'], Tools: ['Jira', 'SQL', 'Git'] },
    school: [{ degree: 'B.S. Information Systems', school: 'Example University', year: '2018' }],
    certs: ['ISTQB Certified Tester, Foundation Level'],
  },
  {
    name: 'Samuel Adeyemi', email: 'samuel.adeyemi@example.com', phone: '(713) 555-0120', city: 'Houston, TX',
    summary: 'Project manager for building work, from first drawing to last inspection.',
    jobs: [
      job('Project Manager', 'Gulf Coast Construction', 'Houston, TX', '2019-09', 'present', 'Run four building sites worth $30M in total', 'Meet with owners, city inspectors and 15 subcontractors each week', 'Finished a clinic six weeks early'),
      job('Project Coordinator', 'Example Builders Inc.', 'Katy, TX', '2016-01', '2019-08', 'Kept plans, permits and change orders for 12 projects', 'Tracked costs in Procore'),
    ],
    skills: { Tools: ['Procore', 'MS Project', 'Bluebeam'], Methods: ['Scheduling', 'Cost control', 'Permits'] },
    school: [{ degree: 'B.S. Construction Management', school: 'Example A&M University', year: 'December 2015' }],
    certs: ['Project Management Professional (PMP)', 'OSHA 30'],
  },
];
