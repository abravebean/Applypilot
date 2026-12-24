import { describe, expect, it } from 'vitest';
import { headerLocation, parseResume, textLines, toYearMonth } from '../src/onboard/parse-resume.ts';

// Made-up people and companies, in layouts real resumes use.
const read = (text: string) => parseResume(textLines(text));
const jobs = (text: string) => read(text).master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end, e.bullets.map((b) => b.text)]);

describe('employer over a title that names a kind of business', () => {
  it('"Assistant Store Manager" is the job, not the employer, and the next role keeps the right employer', () => {
    expect(jobs('Casey Fictional\nMiami, FL\nEMPLOYMENT\nSample Mart, Miami, FL\nAssistant Store Manager\n2019 - 2023\n* Ran a team of 12\nCashier\n2017 - 2019\n* Helped customers')).toEqual([
      ['Assistant Store Manager', 'Sample Mart', 'Miami, FL', '2019', '2023', ['Ran a team of 12']],
      ['Cashier', 'Sample Mart', 'Miami, FL', '2017', '2019', ['Helped customers']],
    ]);
  });

  it('an employer whose name holds a job word stays the employer', () => {
    expect(jobs('Casey Fictional\nEXPERIENCE\nLine Cook | Sample Chef Services | 2019 - 2023\n- Cooked')[0]!.slice(0, 2)).toEqual(['Line Cook', 'Sample Chef Services']);
    expect(jobs('Casey Fictional\nEXPERIENCE\nLine Cook\nSample Nurse Staffing Group\n2019 - 2023\n- Cooked')[0]!.slice(0, 2)).toEqual(['Line Cook', 'Sample Nurse Staffing Group']);
  });

  it('splits "Title, Employer LLC" at the comma, and leaves "Title, Unit" whole for the person', () => {
    expect(jobs('Lee Placeholder\nEXPERIENCE\nTruck Driver, Example Freight LLC, Reno, NV\n01/2020 - Present\n- Drove')[0]!.slice(0, 3)).toEqual(['Truck Driver', 'Example Freight LLC', 'Reno, NV']);
    expect(jobs('Lee Placeholder\nEXPERIENCE\nRegistered Nurse, ER, Reno, NV\n01/2020 - Present\n- Cared')[0]!.slice(0, 2)).toEqual(['Registered Nurse, ER', '']);
  });
});

describe('the location in the header', () => {
  // The letters after a name are a license, not a surname: forms and letters get the name alone, the resume keeps them under it.
  it('is never the person’s name and credentials', () => {
    const d = read('JORDAN A. SAMPLE, RN, BSN\nPhoenix, Arizona 85001 • (602) 555-0142\nSUMMARY\nNurse.');
    expect([d.name, d.master.contact.headline, d.location]).toEqual(['JORDAN A. SAMPLE', 'RN, BSN', 'Phoenix, Arizona']);
    // MD and PA are states as well as credentials: a name alone still gives no location.
    expect(read('Jordan Sample, MD\njordan@example.com\nSUMMARY\nDoctor.').location).toBe('');
  });

  it('is read from beside the name, and without its comma', () => {
    const d = read('Sam Lee • Dallas, TX • sam.site.dev\nSUMMARY\nCook.');
    expect([d.name, d.location]).toEqual(['Sam Lee', 'Dallas, TX']);
    expect(read('Lee Placeholder\nReno NV 89501\n775.555.0161\nSUMMARY\nDriver.').location).toBe('Reno, NV');
    expect(headerLocation('Sales Manager OR')).toBe('');
    expect(headerLocation('Speaks Spanish XY')).toBe('');
  });
});

describe('jobs pasted without bullet marks', () => {
  const pasted = `Lee Placeholder
Reno, NV
Work History
Truck Driver, Example Freight LLC, Reno, NV
January 2020 to Current
Drove 2,500 miles a week with no accidents on routes
across four states
Checked load before each trip
Warehouse Worker | Sample Storage | Sparks, NV
6/2016 to 12/2019
Loaded trucks with a forklift
Skills
Forklift`;

  it('keeps every job and line, read from where the dates sit, and asks the person to check', () => {
    expect(jobs(pasted)).toEqual([
      ['Truck Driver', 'Example Freight LLC', 'Reno, NV', '2020-01', 'present', ['Drove 2,500 miles a week with no accidents on routes across four states', 'Checked load before each trip']],
      ['Warehouse Worker', 'Sample Storage', 'Sparks, NV', '2016-06', '2019-12', ['Loaded trucks with a forklift']],
    ]);
    expect(read(pasted).warnings.join(' ')).toContain('no bullet marks');
  });

  it('reads titles with their dates on the same line, or dates first', () => {
    expect(jobs('Lee P\nEXPERIENCE\nLine Cook | Sample Diner | 2019 - 2021\nCooked breakfast\nHost | Demo Grill | 2017 - 2019\nSeated guests')).toEqual([
      ['Line Cook', 'Sample Diner', null, '2019', '2021', ['Cooked breakfast']],
      ['Host', 'Demo Grill', null, '2017', '2019', ['Seated guests']],
    ]);
    expect(jobs('Lee P\nEXPERIENCE\n2019 - 2021\nLine Cook\nSample Diner, Reno, NV\nCooked breakfast\n2017 - 2019\nHost\nDemo Grill, Reno, NV\nSeated guests')).toEqual([
      ['Line Cook', 'Sample Diner', 'Reno, NV', '2019', '2021', ['Cooked breakfast']],
      ['Host', 'Demo Grill', 'Reno, NV', '2017', '2019', ['Seated guests']],
    ]);
  });

  it('gives up, with a warning, when the lines don’t fit one pattern', () => {
    const d = read('Lee P\nEXPERIENCE\nLine Cook\nSample Diner\n2019 - 2021\nDemo Grill\n2017 - 2019\nSeated guests');
    expect(d.master.experience).toEqual([]);
    expect(d.warnings.join(' ')).toContain('No work experience with bullet points found');
  });

  it('a resume with bullet marks is read by its marks', () => {
    expect(jobs('Lee P\nEXPERIENCE\nLine Cook | Sample Diner | 2019 - 2021\n- Cooked breakfast')[0]![5]).toEqual(['Cooked breakfast']);
    expect(read('Lee P\nEXPERIENCE\nLine Cook | Sample Diner | 2019 - 2021\n- Cooked breakfast').warnings.join(' ')).not.toContain('no bullet marks');
  });
});

describe('short years in a job’s dates', () => {
  it('are dates, never the employer', () => {
    expect(jobs("Dana Sample\nEXPERIENCE\nOffice Manager | Sample Dental Group | Tampa, FL\n06/19 - 08/21\n- Scheduled\nReceptionist | Demo Clinic | Sept 2016 – May '19\n- Answered\nClerk | Test Hotel | March 2014 - Until now\n- Checked in")).toEqual([
      ['Office Manager', 'Sample Dental Group', 'Tampa, FL', '2019-06', '2021-08', ['Scheduled']],
      ['Receptionist', 'Demo Clinic', null, '2016-09', '2019-05', ['Answered']],
      ['Clerk', 'Test Hotel', null, '2014-03', 'present', ['Checked in']],
    ]);
  });

  it('a short year far in the future was last century, and other numbers are no date', () => {
    expect(['03/98', '3/26', "Jun '27", "Dec. '05"].map(toYearMonth)).toEqual(['1998-03', '2026-03', '2027-06', '2005-12']);
    expect(jobs('Dana Sample\nEXPERIENCE\nClerk | Shift 13/45 - 14/50\n- Filed')[0]!.slice(3, 5)).toEqual(['', '']);
  });
});

describe('name and contact details on one line', () => {
  it('gives the name and the location', () => {
    const d = read('Dana Sample | Dallas, TX | dana@example.com | 214-555-0100\nSUMMARY\nClerk.');
    expect([d.name, d.location, d.email]).toEqual(['Dana Sample', 'Dallas, TX', 'dana@example.com']);
  });

  it('a contact line with no name on it is not taken for one', () => {
    expect(read('Dallas, TX | dana@example.com\nSUMMARY\nClerk.').name).toBe('');
  });
});

describe('a job on one line with only commas', () => {
  const one = (line: string) => read(`Lee P\nEXPERIENCE\n${line}\nJan 2023 - Present\n- Ran a register`);
  const split = (line: string) => one(line).master.experience.map((e) => [e.title, e.company, e.location])[0];

  it('"Cashier, Fresh Mart, Phoenix, AZ": what stands between the title and the city is the employer', () => {
    expect(split('Cashier, Fresh Mart, Phoenix, AZ')).toEqual(['Cashier', 'Fresh Mart', 'Phoenix, AZ']);
    expect(split('Fresh Mart, Cashier, Phoenix, AZ')).toEqual(['Cashier', 'Fresh Mart', 'Phoenix, AZ']);
    expect(split('Director, Marketing, Acme, Dallas, TX')).toEqual(['Director, Marketing', 'Acme', 'Dallas, TX']);
    // "Fresh Mart" is plainly a business; "Acme" could be something else, so the person is asked.
    expect(one('Director, Marketing, Acme, Dallas, TX').warnings).toContain('Check that this is where you worked: Acme.');
  });

  it('an employer whose name holds an everyday word is still the employer', () => {
    for (const [title, company] of [['Night Auditor', 'Music Inn'], ['HR Generalist', 'North Mills'], ['CDL-A Truck Driver', 'Buckeye Freight'], ['Registered Nurse', 'Banner Health'], ['Analyst', 'Ally Financial'], ['Clerk', 'Family Pizza'], ['Prep Cook', 'Soup Bar'], ['Account Executive', 'CloudSoft'], ['Civil Engineer', 'Wasatch Engineering'], ['Social Worker', 'Harbor Family Services'], ['Logistics Specialist (E-5)', 'U.S. Navy']]) expect(split(`${title}, ${company}, Dallas, TX`)).toEqual([title, company, 'Dallas, TX']);
  });

  it('a public department or office is an employer, a hospital’s is not', () => {
    for (const [title, company] of [['Clerk', 'Parks Department'], ['Field Engineer Intern', 'State Highway Department'], ['Officer', 'Denver Police Department'], ['Analyst', 'Department of Revenue'], ['Analyst', 'City of Mesa'], ['Registered Nurse, Medical-Surgical', 'Mesa Regional']]) expect(split(`${title}, ${company}, Dallas, TX`)).toEqual([title, company, 'Dallas, TX']);
    for (const t of ['Registered Nurse, Emergency Department', 'Nurse, Department of Surgery', 'Sales Manager, Western Regional']) expect(split(`${t}, Dallas, TX`)).toEqual([t, '', 'Dallas, TX']);
  });

  it('knows more kinds of work', () => {
    for (const t of ['Package Sorter', 'Shift Leader', 'Corporate Counsel', 'Geologist', 'Bell Captain', 'Biostatistician', 'Talent Sourcer', 'Exam Proctor', 'Securities Trader', 'Health Physicist', 'Marketing Internship']) expect(split(`${t}, Blue Door, Boise, ID`)).toEqual([t, 'Blue Door', 'Boise, ID']);
    expect(split('Northwind Traders, Inspector, Dallas, TX')).toEqual(['Inspector', 'Northwind Traders', 'Dallas, TX']);
  });

  it('a department, a shift or a short set of capitals is left for the person', () => {
    for (const t of ['Registered Nurse, Telemetry', 'Registered Nurse, ER', 'Manager, Customer Service', 'Cashier, Part-time', 'Teacher, Art', 'Analyst, FP&A', 'Registered Nurse, Mental Health', 'Registered Nurse, Home Health', 'Cook, Salad Bar', 'Associate, Overnight Freight', 'Engineer, Renewable Energy', 'Manager, Software Engineering', 'Coordinator, Family Services']) expect(split(`${t}, Dallas, TX`)).toEqual([t, '', 'Dallas, TX']);
  });

  it('a business named after its trade is an employer, a team’s kind of work is not', () => {
    for (const c of ['Lakeside Data', 'Corner Web Studio', 'Rocket Marketing', 'Summit Mortgage', 'Valley Supply', 'Apex Manufacturing', 'Bright Learning']) expect(split(`Analyst, ${c}, Dallas, TX`)).toEqual(['Analyst', c, 'Dallas, TX']);
    for (const t of ['Analyst, Big Data', 'Analyst, Customer Data', 'Manager, Email Marketing', 'Scientist, Machine Learning', 'Designer, Creative Studio', 'Coordinator, Special Events', 'Technician, Sterile Supply', 'Researcher, User Research']) expect(split(`${t}, Dallas, TX`)).toEqual([t, '', 'Dallas, TX']);
  });

  it('a certificate in capitals on its own line is not a heading', () => {
    for (const c of ['LMSW', 'CISSP', 'SHRM-CP', 'ACLS']) expect(parseResume(textLines(`Sam Lee\nsam@example.com\n\nEXPERIENCE\nSocial Worker, Harbor Clinic, Dallas, TX\nJan 2020 - Present\n- Helped 30 families\n\nEDUCATION\nMSW, State University, 2019\n\nCERTIFICATIONS\n${c}\n\nSKILLS\nCase management`)).master.certifications).toEqual([c]);
  });

  it('with no city, the last word could be one', () => {
    expect(split('Barista, Boston')).toEqual(['Barista, Boston', '', null]);
  });

  it('an employer named above its roles stays the employer', () => {
    const d = read('Lee P\nEXPERIENCE\nHope Hospital, Dallas, TX\nRegistered Nurse, Float Pool, Dallas, TX\nJan 2023 - Present\n- Cared for patients');
    expect(d.master.experience[0]!.company).toBe('Hope Hospital');
  });
});

describe('jobs that stand in unusual places', () => {
  it('jobs with no heading over them, in a resume that has other headings', () => {
    const d = read('Linda Park\nOrlando, FL\nlinda@example.com\nHOME HEALTH AIDE\nCaring Hands Home Care, Orlando, FL\n2019 to present\nBathe, dress and feed 4 clients\nGive medicine reminders\nCNA\nSunrise Nursing Home, Orlando, FL\n2015 to 2019\nTook vital signs\nEDUCATION\nCNA Certificate, Valencia College, 2015');
    expect(d.name).toBe('Linda Park');
    expect(d.location).toBe('Orlando, FL');
    expect(d.master.experience.map((e) => [e.title, e.company, e.start, e.end, e.bullets.length])).toEqual([
      ['HOME HEALTH AIDE', 'Caring Hands Home Care', '2019', 'present', 2],
      ['CNA', 'Sunrise Nursing Home', '2015', '2019', 1],
    ]);
    expect(d.master.education.length + d.master.certifications.length).toBe(1);
  });

  it('a paragraph above them is still the summary', () => {
    const d = read('Linda Park\nOrlando, FL | linda@example.com\nCaring aide with nine years of home care and a clean driving record.\nHome Health Aide | Caring Hands | Orlando, FL | 2019 to present\n- Bathe 4 clients\nEDUCATION\nCNA Certificate, Valencia College, 2015');
    expect(d.master.summaries[0]!.text).toContain('nine years');
    expect(d.master.experience.map((e) => e.title)).toEqual(['Home Health Aide']);
  });

  it('a profile copied from LinkedIn: "Skills:" under a job belongs to it, and the next job is read', () => {
    const d = read('Emily Chen\nemily@example.com · Seattle, WA\nExperience\nProduct Designer\nBright Apps · Full-time\nJan 2022 - Present · 3 yrs\nSeattle, Washington, United States\nDesigned onboarding used by 2M people\nSkills: Figma · User Research\nUX Design Intern\nZeta Labs · Internship\nJun 2021 - Aug 2021 · 3 mos\nRemote\nRan 12 usability tests\nEducation\nUniversity of Washington');
    expect(d.master.experience.map((e) => [e.title, e.company, e.bullets.map((b) => b.text)])).toEqual([
      ['Product Designer', 'Bright Apps', ['Designed onboarding used by 2M people', 'Skills: Figma · User Research']],
      ['UX Design Intern', 'Zeta Labs', ['Ran 12 usability tests']],
    ]);
  });

  it('a heading that only says "Work"', () => {
    const d = read('Aisha Khan\nChicago, IL · aisha@example.com\nWork\nTeacher Aide\nLincoln Elementary School\nSeptember 2021 - June 2024\nHelped 22 second graders with reading.\nSupervised lunch and recess.\nBabysitter\nSelf-employed\n2018 - 2021\nCared for 3 children after school.');
    expect(d.master.experience.map((e) => [e.title, e.company, e.bullets.length])).toEqual([['Teacher Aide', 'Lincoln Elementary School', 2], ['Babysitter', 'Self-employed', 1]]);
  });

  it('the same season in several years is one job’s dates', () => {
    const [e] = read('Lee P\nEXPERIENCE\nLifeguard, City Pool, Austin, TX   Summers 2021, 2022 & 2023\n- Watched a pool').master.experience;
    expect([e!.title, e!.company, e!.start, e!.end, e!.dates]).toEqual(['Lifeguard', 'City Pool', '2021', '2023', 'Summers 2021, 2022 & 2023']);
  });

  it('"Skills: ..." after the last job is still the skills section', () => {
    expect(read('Lee P\nEXPERIENCE\nCashier | Fresh Mart | 2019 - 2021\n- Ran a register\nSkills: Excel, Spanish').master.skills[0]!.items).toEqual(['Excel', 'Spanish']);
  });

  it('a business named for its trade is an employer; a department with "Services" is not', () => {
    const title = (line: string) => read(`Lee P\nEXPERIENCE\n${line}, Atlanta, GA\n2015 - Present\n- Repaired units`).master.experience.map((e) => [e.title, e.company])[0];
    expect(title('Lead HVAC Technician, Cool Air Services')).toEqual(['Lead HVAC Technician', 'Cool Air Services']);
    expect(title('HVAC Helper, Peach Mechanical')).toEqual(['HVAC Helper', 'Peach Mechanical']);
    expect(title('Manager, Food Services')).toEqual(['Manager, Food Services', '']);
  });
});
