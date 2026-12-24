/**
 * The same kind of resume in the layouts people really use, as pasted text (a tab is a wide gap). Every name, employer
 * and number is made up. `jobs` rows are title, employer, place, start, end and how many points the job has.
 */
export interface FormatCase {
  name: string;
  resume: string;
  jobs: Array<[string, string, string | null, string, string, number]>;
  headings: string[];
  under?: string[];
  skills?: string[];
  prints?: string[];
  neverPrints?: string[];
}

export const FORMATS: FormatCase[] = [
  {
    name: "Employer and city, then title and dates (the Harvard style)",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Education
Front Range University\tBoulder, CO
Bachelor of Science in Biology\tMay 2021
GPA: 3.8
Relevant Coursework: Statistics, Genetics
Experience
Bluebird Labs\tDenver, CO
Research Assistant\tJun 2021 – Present
• Ran 40 assays a week
• Wrote the lab safety guide
Granite Clinic\tBoulder, CO
Medical Scribe\tMay 2019 – May 2021
• Charted 25 visits a day
Leadership & Activities
Chess Club\tBoulder, CO
Treasurer\t2018 – 2020
• Ran a $4,000 budget
Skills & Interests
Technical: Python, R, Excel
Interests: Hiking, chess`,
    jobs: [
      ["Research Assistant", "Bluebird Labs", "Denver, CO", "2021-06", "present", 2],
      ["Medical Scribe", "Granite Clinic", "Boulder, CO", "2019-05", "2021-05", 1],
    ],
    headings: ["Education", "Experience", "Leadership & Activities", "Skills & Interests"],
  },
  {
    name: "an employer with its own dates over several roles",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Professional Experience
Acme Corp\tAustin, TX
Jan 2016 – Present
Senior Data Analyst\tMar 2020 – Present
• Built 12 dashboards in Tableau
Data Analyst\tJan 2016 – Mar 2020
• Wrote SQL reports for finance
Blue Bank\tDallas, TX
Teller\t2014 – 2015
• Balanced a drawer daily
Skills
SQL, Tableau, Excel`,
    jobs: [
      ["Senior Data Analyst", "Acme Corp", "Austin, TX", "2020-03", "present", 1],
      ["Data Analyst", "Acme Corp", "Austin, TX", "2016-01", "2020-03", 1],
      ["Teller", "Blue Bank", "Dallas, TX", "2014", "2015", 1],
    ],
    headings: ["Summary", "Professional Experience", "Skills"],
  },
  {
    name: "subheadings inside a job",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Professional Experience
Project Manager | Acme Corp | Austin, TX\tJan 2019 – Present
Key Responsibilities:
• Managed a $2M budget
• Ran weekly planning with 3 teams
Key Achievements:
• Delivered the billing move 2 months early
Coordinator | Blue Bank | Dallas, TX\t2016 – 2018
Responsibilities
• Scheduled 30 meetings a week
Achievements
• Won Employee of the Year 2017
Education
State University, B.A. History, 2015`,
    jobs: [
      ["Project Manager", "Acme Corp", "Austin, TX", "2019-01", "present", 3],
      ["Coordinator", "Blue Bank", "Dallas, TX", "2016", "2018", 2],
    ],
    headings: ["Summary", "Professional Experience", "Education"],
    under: ["Key Responsibilities:", "Key Achievements:", "Responsibilities", "Achievements"],
  },
  {
    name: "clients inside one job",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Experience
Software Consultant, Example Consulting LLC\tFeb 2018 – Present
Client: Northwind Bank
• Built a loan API in Java
• Added 90 unit tests
Client: Sample Air
• Moved 40 services to AWS
Education
State University, B.S. Computer Science, 2017`,
    jobs: [
      ["Software Consultant", "Example Consulting LLC", null, "2018-02", "present", 3],
    ],
    headings: ["Summary", "Experience", "Education"],
    under: ["Client: Northwind Bank", "Client: Sample Air"],
  },
  {
    name: "a skills-first resume, with jobs only named",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Career Objective
Office worker returning to work after raising a family.
Relevant Skills
Customer Service
• Answered 60 calls a day at a busy clinic
• Solved billing questions in English and Spanish
Office Administration
• Kept calendars for 5 managers
Work History
Receptionist, Granite Clinic, Denver, CO\t2012 – 2016
Office Clerk, Sample Dental Group, Aurora, CO\t2009 – 2012
Education
Front Range College, Certificate in Office Administration, 2008`,
    jobs: [
      ["Receptionist", "Granite Clinic", "Denver, CO", "2012", "2016", 0],
      ["Office Clerk", "Sample Dental Group", "Aurora, CO", "2009", "2012", 0],
    ],
    headings: ["Career Objective", "Relevant Skills", "Work History", "Education"],
    prints: ["Customer Service", "Answered 60 calls a day at a busy clinic", "Office Administration", "Kept calendars for 5 managers"],
  },
  {
    name: "a paragraph under each title",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Employment
Operations Manager\t2018 – 2023
Sample Freight LLC, Reno, NV
Led a 40-person warehouse for a regional freight company with $12M in yearly sales, reporting to the owner.
• Cut late orders by 30%
• Trained 25 new hires
Shift Lead\t2015 – 2018
Demo Storage, Reno, NV
Ran the night shift for a 200,000 square foot warehouse and kept the safety log.
• Loaded 50 trucks a night
Skills
Forklift, SAP, Excel`,
    jobs: [
      ["Operations Manager", "Sample Freight LLC", "Reno, NV", "2018", "2023", 3],
      ["Shift Lead", "Demo Storage", "Reno, NV", "2015", "2018", 2],
    ],
    headings: ["Summary", "Employment", "Skills"],
  },
  {
    name: "jobs written as paragraphs",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Experience
Registered Nurse, Granite Hospital, Denver, CO\tJun 2019 – Present
Care for 5 patients a shift on a 30-bed telemetry floor. Train new nurses on Epic charting and safe medication handling.
Nursing Assistant, Sample Care Center, Aurora, CO\tJan 2016 – May 2019
Helped 12 residents a day with meals, bathing and mobility. Recorded vital signs and told nurses about changes.
Licenses
RN, State of Colorado
BLS`,
    jobs: [
      ["Registered Nurse", "Granite Hospital", "Denver, CO", "2019-06", "present", 1],
      ["Nursing Assistant", "Sample Care Center", "Aurora, CO", "2016-01", "2019-05", 1],
    ],
    headings: ["Summary", "Experience", "Licenses"],
  },
  {
    name: "dates in the left column",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Experience
06/2019 – Present\tLine Cook
Sample Diner, Reno, NV
• Cooked 150 covers a night
03/2016 – 05/2019\tDishwasher
Demo Grill, Reno, NV
• Kept the kitchen clean
Education
2016\tReno High School, Diploma`,
    jobs: [
      ["Line Cook", "Sample Diner", "Reno, NV", "2019-06", "present", 1],
      ["Dishwasher", "Demo Grill", "Reno, NV", "2016-03", "2019-05", 1],
    ],
    headings: ["Summary", "Experience", "Education"],
  },
  {
    name: "every way of writing dates",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Experience
Camp Counselor | Pine Camp\tSummer 2022
• Led 15 campers
Clerk | Test Hotel\t05/14/2020 - 02/20/2021
• Checked in guests
Cook | Demo Grill\t2018-05 – 2019-06
• Cooked breakfast
Host | Sample Diner\tJan. 2017 – Ongoing
• Seated guests
Runner | Fair Foods\tJune 2016
• Ran food
Driver | Demo Cabs\t2014.03 – 2015.02
• Drove nights
Usher | Town Theater\tFall 2012 – Spring 2013
• Seated 300 people
Skills
Cooking, Driving`,
    jobs: [
      ["Camp Counselor", "Pine Camp", null, "2022", "2022", 1],
      ["Clerk", "Test Hotel", null, "2020-05", "2021-02", 1],
      ["Cook", "Demo Grill", null, "2018-05", "2019-06", 1],
      ["Host", "Sample Diner", null, "2017-01", "present", 1],
      ["Runner", "Fair Foods", null, "2016-06", "2016-06", 1],
      ["Driver", "Demo Cabs", null, "2014-03", "2015-02", 1],
      ["Usher", "Town Theater", null, "2012", "2013", 1],
    ],
    headings: ["Summary", "Experience", "Skills"],
  },
  {
    name: "headings in the person’s own words",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Who I Am
Careful tester who likes clear reports.
What I've Done
QA Analyst | Acme Corp | Austin, TX\t2019 – 2023
• Wrote 300 tests
What I'm Good At
Selenium, Postman, SQL
Things I've Built
Bug Tracker
• Built it in JavaScript
Where I Studied
State University, B.S. Computer Science, 2018`,
    jobs: [
      ["QA Analyst", "Acme Corp", "Austin, TX", "2019", "2023", 1],
    ],
    headings: ["Who I Am", "What I've Done", "What I'm Good At", "Things I've Built", "Where I Studied"],
  },
  {
    name: "sections nobody else has",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Professional Experience
Nurse | Granite Hospital | Denver, CO\t2019 – 2023
• Cared for 5 patients a shift
Clinical Rotations
Pediatrics, Sample Children's Hospital\tSpring 2018
• 120 hours on a 20-bed unit
Security Clearance
Secret, active until 2028
Selected Speaking Engagements
• Nursing Forward Conference, 2022
Education
State University, BSN, 2018`,
    jobs: [
      ["Nurse", "Granite Hospital", "Denver, CO", "2019", "2023", 1],
    ],
    headings: ["Summary", "Professional Experience", "Clinical Rotations", "Security Clearance", "Selected Speaking Engagements", "Education"],
  },
  {
    name: "projects with tools and dates beside the name",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Experience
Developer | Acme Corp\t2021 – Present
• Built an API
Technical Projects
Trail Finder | React, Node.js, PostgreSQL\tJan 2024 – Mar 2024
• Mapped 200 trails
Budget Buddy | Python\t2023
• Tracked spending for 50 users
Weather Clock (github.com/rileyq/clock)
• Showed the forecast on a wall clock
Technical Skills
Languages: Python, JavaScript
Frameworks: React, Express
Tools: Git, Docker`,
    jobs: [
      ["Developer", "Acme Corp", null, "2021", "present", 1],
    ],
    headings: ["Summary", "Experience", "Technical Projects", "Technical Skills"],
    prints: ["React, Node.js, PostgreSQL", "Jan 2024", "Budget Buddy", "Python", "github.com/rileyq/clock"],
  },
  {
    name: "degrees with points under them",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Education
State University\tAustin, TX
Master of Science in Data Science, GPA 3.9\tAug 2020 – May 2022
• Thesis: Predicting bus delays
• Teaching assistant for Statistics 101
Front Range University\tBoulder, CO
Bachelor of Arts, Economics\t2016 – 2020
• Dean's List, 6 semesters
Experience
Data Analyst | Acme Corp\t2022 – Present
• Built 9 dashboards`,
    jobs: [
      ["Data Analyst", "Acme Corp", null, "2022", "present", 1],
    ],
    headings: ["Summary", "Education", "Experience"],
    prints: ["State University", "Thesis: Predicting bus delays", "Dean's List, 6 semesters", "Austin, TX"],
  },
  {
    name: "no summary, one skill per line",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Experience
Barista | Bean Cafe | Austin, TX\t2021 – 2023
• Served 200 customers a day
Skills
Latte art
Cash handling
Spanish
References
Available on request`,
    jobs: [
      ["Barista", "Bean Cafe", "Austin, TX", "2021", "2023", 1],
    ],
    headings: ["Experience", "Skills", "References"],
    skills: ["Latte art", "Cash handling", "Spanish"],
  },
  {
    name: "a federal resume",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Work Experience
Program Analyst, GS-0343-11
Sample Agency, Office of Reports
Washington, DC
03/2019 – Present
Hours per week: 40
Supervisor: Pat Example (202-555-0111), may contact
• Reviewed 80 grant reports a quarter
• Wrote guidance used by 6 offices
Budget Clerk
Demo Bureau
Denver, CO
01/2015 – 02/2019
Hours per week: 40
• Tracked $3M in spending
Education
State University, B.A. Public Policy, 2014`,
    jobs: [
      ["Program Analyst, GS-0343-11", "Sample Agency, Office of Reports", "Washington, DC", "2019-03", "present", 4],
      ["Budget Clerk", "Demo Bureau", "Denver, CO", "2015-01", "2019-02", 2],
    ],
    headings: ["Summary", "Work Experience", "Education"],
  },
  {
    name: "page numbers and \"continued\"",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary
Tester who writes clear reports and ships careful work every week.
Experience
Analyst | Acme Corp\t2019 – Present
• Built reports
Riley Quinn - Page 1 of 2
Page 2
Experience (continued)
Clerk | Blue Bank\t2016 – 2018
• Filed records
2 of 2`,
    jobs: [
      ["Analyst", "Acme Corp", null, "2019", "present", 1],
      ["Clerk", "Blue Bank", null, "2016", "2018", 1],
    ],
    headings: ["Summary", "Experience"],
    neverPrints: ["Page 1", "Page 2", "2 of 2"],
  },
  {
    name: "headings and employers in capitals",
    resume: `RILEY QUINN
Denver, CO | riley@example.com | 303-555-0142
PROFESSIONAL SUMMARY
Tester who writes clear reports.
PROFESSIONAL EXPERIENCE
NASA\tHouston, TX
Quality Engineer\t2018 – Present
• Checked 90 parts a month
NORTHWIND TRADERS\tDallas, TX
Inspector\t2015 – 2018
• Logged defects
MILITARY SERVICE
U.S. Army, Specialist, 2011 – 2015
EDUCATION
STATE UNIVERSITY, B.S. ENGINEERING, 2011`,
    jobs: [
      ["Quality Engineer", "NASA", "Houston, TX", "2018", "present", 1],
      ["Inspector", "NORTHWIND TRADERS", "Dallas, TX", "2015", "2018", 1],
    ],
    headings: ["PROFESSIONAL SUMMARY", "PROFESSIONAL EXPERIENCE", "MILITARY SERVICE", "EDUCATION"],
  },
  {
    name: "headings and text on one line",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142
Summary: Tester who writes clear reports.
Skills: Selenium, Postman, SQL
Experience
Tester – Acme Corp – Austin, TX – Jan 2020 to Present
• Wrote 300 tests
Junior Tester – Blue Bank – Dallas, TX – 2018 to 2019
• Logged bugs
Education: State University, B.S. Biology, 2017`,
    jobs: [
      ["Tester", "Acme Corp", "Austin, TX", "2020-01", "present", 1],
      ["Junior Tester", "Blue Bank", "Dallas, TX", "2018", "2019", 1],
    ],
    headings: ["Summary", "Skills", "Experience", "Education"],
    skills: ["Selenium", "Postman", "SQL"],
  },
  {
    name: "a city and country outside the US",
    resume: `Zoë Müller
Berlin, Germany | zoe@example.com | +49 30 5550142
Profile
Tester who writes clear reports.
Employment History
Test Engineer, Beispiel GmbH, Berlin, Germany\t03/2019 – today
• Wrote 300 tests
Working Student, Muster AG, Munich, Germany\t2016 – 2019
• Logged bugs
Languages
German (native)
English (C1)
Education
TU Berlin, B.Sc. Computer Science, 2018`,
    jobs: [
      ["Test Engineer", "Beispiel GmbH", "Berlin, Germany", "2019-03", "present", 1],
      ["Working Student", "Muster AG", "Munich, Germany", "2016", "2019", 1],
    ],
    headings: ["Profile", "Employment History", "Languages", "Education"],
  },
  {
    name: "employer with a dash and city over the title",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142 | linkedin.com/in/rileyquinn
Summary
Bilingual operations lead with nine years of experience running busy retail floors, training new hires and keeping stock counts accurate across three stores in the Denver area, with a record of lower turnover every year.
Professional Experience
Bluebird Logistics — Phoenix, AZ\tAugust 2019 – Current
Fleet Coordinator
• Routed 60 trucks a day
• Renewed 200 permits a year
Canyon Produce — Tempe, AZ\tMay 2016 – July 2019
Dock Lead
• Loaded 40 orders a night
Education & Training
Mesa High School — Diploma, 2015
OSHA 10 Certification`,
    jobs: [
      ["Fleet Coordinator", "Bluebird Logistics", "Phoenix, AZ", "2019-08", "present", 2],
      ["Dock Lead", "Canyon Produce", "Tempe, AZ", "2016-05", "2019-07", 1],
    ],
    headings: ["Summary", "Professional Experience", "Education & Training"],
  },
  {
    name: "\"Technologies:\" lines inside a job",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142 | linkedin.com/in/rileyquinn
Summary
Bilingual operations lead with nine years of experience running busy retail floors, training new hires and keeping stock counts accurate across three stores in the Denver area, with a record of lower turnover every year.
Work Experience
Senior Software Engineer\t01/2020 – Present
Northwind Traders, Seattle, WA
Technologies: Java, Spring, PostgreSQL, Kafka
• Built the order service
• Cut page load by 35%
Environment: AWS, Docker
Software Engineer\t06/2016 – 12/2019
Blue Bank, Dallas, TX
Technologies: Python, Django
• Wrote the statement exporter
Technical Skills
Languages: Java, Python
Tools: Git, Docker`,
    jobs: [
      ["Senior Software Engineer", "Northwind Traders", "Seattle, WA", "2020-01", "present", 4],
      ["Software Engineer", "Blue Bank", "Dallas, TX", "2016-06", "2019-12", 2],
    ],
    headings: ["Summary", "Work Experience", "Technical Skills"],
  },
  {
    name: "a bulleted summary",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142 | linkedin.com/in/rileyquinn
Summary of Qualifications
• 9 years in retail management
• Fluent in Spanish and English
• Certified in food safety
Core Competencies
Scheduling • Inventory • Cash handling
Hiring • Training • Merchandising
Career History
Corner Mart, Denver, CO\t2018 – Present
Store Manager
• Led 14 people
Sample Foods, Aurora, CO\t2015 – 2018
Shift Lead
• Closed the store nightly
Community Involvement
Little League coach, 2019 – Present`,
    jobs: [
      ["Store Manager", "Corner Mart", "Denver, CO", "2018", "present", 1],
      ["Shift Lead", "Sample Foods", "Aurora, CO", "2015", "2018", 1],
    ],
    headings: ["Summary of Qualifications", "Core Competencies", "Career History", "Community Involvement"],
    skills: ["Scheduling", "Inventory", "Cash handling", "Hiring", "Training", "Merchandising"],
  },
  {
    name: "promotions under one employer",
    resume: `Riley Quinn
Denver, CO | riley@example.com | 303-555-0142 | linkedin.com/in/rileyquinn
Summary
Bilingual operations lead with nine years of experience running busy retail floors, training new hires and keeping stock counts accurate across three stores in the Denver area, with a record of lower turnover every year.
Experience
Corner Mart, Denver, CO
Store Manager, March 2020 – Present
• Led 14 people
Assistant Manager, June 2018 – March 2020
• Opened the store 5 days a week
Cashier, May 2016 – June 2018
• Served 200 customers a day
Sample Foods, Aurora, CO
Stocker, 2014 – 2016
• Stocked 12 aisles
Skills
Excel, Spanish`,
    jobs: [
      ["Store Manager", "Corner Mart", "Denver, CO", "2020-03", "present", 1],
      ["Assistant Manager", "Corner Mart", "Denver, CO", "2018-06", "2020-03", 1],
      ["Cashier", "Corner Mart", "Denver, CO", "2016-05", "2018-06", 1],
      ["Stocker", "Sample Foods", "Aurora, CO", "2014", "2016", 1],
    ],
    headings: ["Summary", "Experience", "Skills"],
  },
  {
    name: "a LinkedIn export",
    resume: `Riley Quinn
QA Analyst at Acme Corp
Denver, Colorado, United States
riley@example.com
Summary
Tester who writes clear reports.
Experience
Acme Corp
QA Analyst
January 2021 - Present (4 years 2 months)
Denver, Colorado, United States
• Wrote 300 test cases
Blue Bank
Junior Tester
May 2018 - December 2020 (2 years 8 months)
Dallas, Texas, United States
• Logged 500 bugs
Education
State University
Bachelor's degree, Computer Science · (2014 - 2018)`,
    jobs: [
      ["QA Analyst", "Acme Corp", "Denver, Colorado, United States", "2021-01", "present", 1],
      ["Junior Tester", "Blue Bank", "Dallas, Texas, United States", "2018-05", "2020-12", 1],
    ],
    headings: ["Summary", "Experience", "Education"],
  },
  {
    name: "small pictures before headings, dates and contacts",
    resume: `Riley Quinn
📍 Atlanta, GA  📞 (404) 555-0188  ✉ riley@example.com
💼 EXPERIENCE
Social Media Manager — Peachtree Media Group
📅 Feb 2022 – Present | Atlanta, GA (Hybrid)
➤ Grew Instagram from 12k to 85k followers
➤ Plan content calendars for 9 clients
Marketing Coordinator — Sunny Side Foods
📅 Jul 2019 – Jan 2022 | Atlanta, GA
➤ Wrote weekly newsletters in Mailchimp
🎓 EDUCATION
BA Communications — Georgia State University — 2019
🛠 SKILLS
Canva ★★★★★  Mailchimp ★★★★☆  Google Analytics ★★★☆☆`,
    jobs: [
      ["Social Media Manager", "Peachtree Media Group", "Atlanta, GA (Hybrid)", "2022-02", "present", 2],
      ["Marketing Coordinator", "Sunny Side Foods", "Atlanta, GA", "2019-07", "2022-01", 1],
    ],
    headings: ["EXPERIENCE", "EDUCATION", "SKILLS"],
    skills: ["Canva", "Mailchimp", "Google Analytics"],
  },
  {
    name: "\"Title @ Employer\" and \"Certs\"",
    resume: `Riley Quinn
riley@example.com
(505) 555-0199
Albuquerque, New Mexico

Work History

Line Cook @ The Copper Pan (Mar 2022 - Present)
- Run the grill station for 180 covers a night
- Prep sauces and proteins each morning

Dishwasher @ Taco Loco (2020 - Mar 2022)
- Washed dishes and kept the kitchen clean

Certs
ServSafe Food Handler, 2024

Education
Highland High School - Diploma, 2020

Languages
English, Spanish`,
    jobs: [
      ["Line Cook", "The Copper Pan", null, "2022-03", "present", 2],
      ["Dishwasher", "Taco Loco", null, "2020", "2022-03", 1],
    ],
    headings: ["Work History", "Certs", "Education", "Languages"],
  },
  {
    name: "schools as employers, and dates in one year",
    resume: `Riley Quinn
Columbus, OH / 614-555-0166 / riley@example.com
CERTIFICATION
Ohio Professional Educator License, Early Childhood PK-5
TEACHING EXPERIENCE
Third Grade Teacher, Linden Park Elementary, Columbus City Schools (August 2020 - present)
• Teach reading and math to 26 students
• Raised reading scores by 14 points on MAP
Student Teacher, Westgate Elementary, Columbus, OH (Jan. - May 2020)
• Planned daily lessons
OTHER EXPERIENCE
Camp Counselor, YMCA of Central Ohio, Summers 2017-2019
• Led groups of 15 children
EDUCATION
Ohio State University, Columbus, OH
B.S.Ed., Early Childhood Education, GPA 3.8, May 2020`,
    jobs: [
      ["Third Grade Teacher", "Linden Park Elementary, Columbus City Schools", null, "2020-08", "present", 2],
      ["Student Teacher", "Westgate Elementary", "Columbus, OH", "2020-01", "2020-05", 1],
      ["Camp Counselor", "YMCA of Central Ohio", null, "2017", "2019", 1],
    ],
    headings: ["CERTIFICATION", "TEACHING EXPERIENCE", "OTHER EXPERIENCE", "EDUCATION"],
  },
  {
    name: "month-year with a dash, and a ruled line",
    resume: `Riley Quinn, RN, BSN, CCRN
Tampa, FL | 813-555-0112 | riley@example.com
_______________________________
Professional Experience (8 years)
Tampa General Hospital – Tampa, FL
ICU Registered Nurse – 01-2021 to Present
– Manage ventilated patients at a 1:2 ratio
– Precept 4 new nurses a year
St. Joseph's Hospital – Tampa, FL
Staff Nurse – 03-2018 to 12-2020
– Cared for 6 patients a shift
Education
BSN, University of South Florida – 2017
Licensure
Florida RN License #0000000, exp. 04/2028`,
    jobs: [
      ["ICU Registered Nurse", "Tampa General Hospital", "Tampa, FL", "2021-01", "present", 2],
      ["Staff Nurse", "St. Joseph's Hospital", "Tampa, FL", "2018-03", "2020-12", 1],
    ],
    headings: ["Professional Experience (8 years)", "Education", "Licensure"],
  },
  {
    name: "campus jobs beside internships",
    resume: `Riley Quinn
riley@example.com | 512-555-0190 | Austin, TX
EDUCATION
The University of Texas at Austin, Expected May 2027
Bachelor of Science in Computer Science, GPA: 3.7/4.0
Relevant Coursework: Algorithms, Operating Systems, Databases
INTERNSHIPS
Software Engineering Intern, Lone Star Bank	Austin, TX
May 2026 - August 2026
- Built a React page used by 200 tellers
PROJECTS
Trail Finder | React, Node.js, PostgreSQL | 2025
- Mapped 300 trails with search by length
CAMPUS JOBS
Library Assistant, UT Libraries, Sept 2024 - Present
- Check out books and help students find sources
ACTIVITIES
Women in CS, Treasurer (2025)`,
    jobs: [
      ["Software Engineering Intern", "Lone Star Bank", "Austin, TX", "2026-05", "2026-08", 1],
      ["Library Assistant, UT Libraries", "", null, "2024-09", "present", 1],
    ],
    headings: ["EDUCATION", "INTERNSHIPS", "PROJECTS", "CAMPUS JOBS", "ACTIVITIES"],
  },
];
