import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';

/** Resumes typed plainly, the way many people keep one: no bullet marks, no layout. Every person here is made up. */
const read = (text: string) => parseResume(textLines(text));
const jobs = (text: string) => read(text).master.experience.map((e) => [e.title, e.company, e.location, e.bullets.map((b) => b.text)]);
const CONTACT = 'sam@example.com\n555-555-0101\nBoise, ID';

describe('what was done at one job is never the next employer', () => {
  it('titles with their dates under an employer named once', () => {
    expect(jobs(`Sam Lee\n${CONTACT}\nExperience\nExample Stores, Dallas TX\nStore Manager (2021 - Present)\nLed 25 staff\nAssistant Manager (2018 - 2021)\nRan nightly close`)).toEqual([
      ['Store Manager', 'Example Stores', 'Dallas, TX', ['Led 25 staff']],
      ['Assistant Manager', 'Example Stores', 'Dallas, TX', ['Ran nightly close']],
    ]);
  });

  it('a license written above the first job is about the person', () => {
    const text = `Sam Lee\n555-555-0101 | sam@example.com | Atlanta GA\nClass A CDL, clean record\n\nCDL Driver - Example Freight\nAtlanta, GA\nAug 2018 - Present\nDrove 2,500 miles a week\nDelivery Driver - Example Parcel\nAtlanta, GA\n2015 - 2018\nDelivered 180 packages a day`;
    expect(jobs(text)).toEqual([
      ['CDL Driver', 'Example Freight', 'Atlanta, GA', ['Drove 2,500 miles a week']],
      ['Delivery Driver', 'Example Parcel', 'Atlanta, GA', ['Delivered 180 packages a day']],
    ]);
    expect(read(text).master.summaries[0]!.text).toBe('Class A CDL, clean record');
  });

  it('employer, title and dates on one line, a headline above', () => {
    const text = `Sam Lee\nPhoenix AZ\n555-555-0104\nsam@example.com\nHVAC TECHNICIAN\nExample Cooling, HVAC Technician, May 2019 to Present\nRepaired 400 units\nEPA 608 Universal certified\nExample Air, HVAC Helper, 2017 to 2019\nHelped lead tech with duct work`;
    expect(jobs(text)).toEqual([
      ['HVAC Technician', 'Example Cooling', null, ['Repaired 400 units', 'EPA 608 Universal certified']],
      ['HVAC Helper', 'Example Air', null, ['Helped lead tech with duct work']],
    ]);
    expect(read(text).master.contact.headline).toBe('HVAC TECHNICIAN');
  });

  it('an employer or a job that starts like a verb, or is all in lowercase, stays one', () => {
    expect(jobs(`Sam Lee\n${CONTACT}\nExperience\nExample Bank\nTeller\n2019 - Present\nCount cash\nUnited Airlines\nRamp Agent\n2016 - 2019\nLoad bags`)[1]).toEqual(['Ramp Agent', 'United Airlines', null, ['Load bags']]);
    expect(jobs(`Sam Lee\n${CONTACT}\nExperience\nAssisted Living Aide\nSunny Acres\n2019 - Present\nBathed residents\nAssisted living aide\nMaple House\n2016 - 2019\nHelped residents dress`)[1]!.slice(0, 2)).toEqual(['Assisted living aide', 'Maple House']);
    expect(jobs(`Sam Lee\n${CONTACT}\nExperience\nblue bottle coffee\nbarista\n2019 - Present\nmake coffee\ncorner deli\ncashier\n2016 - 2019\nring up customers`)[1]).toEqual(['cashier', 'corner deli', null, ['ring up customers']]);
  });
});

describe('titles and employers with little between them', () => {
  const one = (line: string) => jobs(`Sam Lee\n${CONTACT}\nExperience\n${line} 2023-2025\n- Handled a cash drawer`)[0]!.slice(0, 2);
  it.each([
    ['Cashier Example Mart', 'Cashier', 'Example Mart'],
    ['Store Manager Example Retail Group', 'Store Manager', 'Example Retail Group'],
    ['CNA, Example Nursing Home,', 'CNA', 'Example Nursing Home'],
    ['Food Bank Volunteer, Example Pantry,', 'Food Bank Volunteer', 'Example Pantry'],
  ])('%s', (line, title, company) => expect(one(line)).toEqual([title, company]));
  it.each(['Medical Assistant Family Clinic', 'Teacher Elementary School', 'New York, Barista', 'Boston, Barista'])('%s is left for the person', (line) => expect(one(line)).toEqual([line, '']));
});

describe('schooling and languages with no heading of their own', () => {
  it('a diploma or degree under the last job is education', () => {
    const m = read(`Sam Lee\n${CONTACT}\nExperience\nCashier, Example Mart, 2020-2023\n- Handled a cash drawer\nAssociate's degree in business, Example College, 2015\nHigh school diploma 2013`).master;
    expect([m.experience.length, m.education.map((e) => e.line)]).toEqual([1, ["Associate's degree in business, Example College, 2015", 'High school diploma 2013']]);
    expect(m.sections!.map((s) => s.kind)).toEqual(['experience', 'education']);
  });
  it('a job at a diploma program is still a job', () => {
    expect(jobs(`Sam Lee\n${CONTACT}\nExperience\nCashier, Example Mart, 2020-2023\n- Handled a cash drawer\nDiploma Program Coordinator, Example College, 2018-2020`)).toHaveLength(2);
  });
  it('"Languages:" under Education is a skill', () => {
    const m = read(`Sam Lee\n${CONTACT}\nEducation\nGED 2020\nLanguages: English, Spanish`).master;
    expect([m.education.map((e) => e.line), m.skills]).toEqual([['GED 2020'], [{ category: 'Languages', items: ['English', 'Spanish'] }]]);
  });
});

describe('letters after a name', () => {
  it.each([
    ['MARIA LOPEZ RN', 'MARIA LOPEZ', 'RN'],
    ['Grace Kim, CNA', 'Grace Kim', 'CNA'],
    ['Van Do, MD, MPH', 'Van Do', 'MD, MPH'],
    ['ANNA MA', 'ANNA MA', undefined],
    ['KIM DO', 'KIM DO', undefined],
    ['SGT Marcus Bell', 'Marcus Bell', 'SGT'],
    ['Dr. Ana Ruiz, MD', 'Dr. Ana Ruiz', 'MD'],
    ['Mr. Sam Lee', 'Sam Lee', undefined],
    ['Sam Lee, Jr.', 'Sam Lee, Jr.', undefined],
  ])('%s', (line, name, letters) => {
    const c = read(`${line}\n${CONTACT}\nExperience\nCashier, Example Mart, 2020-2023\n- Handled a cash drawer`).master.contact;
    expect([c.name, c.headline]).toEqual([name, letters]);
  });
});

describe('a sentence under the contact details', () => {
  it('is the summary, and a city or phone after it is not', () => {
    const d = read('Pat Green\npat@example.com\nLooking to move from teaching into project coordination.\nDenver, CO\n555-555-0103\n\nExperience\nTeacher, Example School, 2016 - 2025\n- Planned lessons');
    expect([d.master.summaries[0]!.text, d.location, d.phone]).toEqual(['Looking to move from teaching into project coordination.', 'Denver, CO', '555-555-0103']);
  });
});

it('a clearance under Education is a certification', () => {
  const m = read(`Sam Lee\n${CONTACT}\nEducation\nAssociate of Arts, Example College 2025\nSecret clearance`).master;
  expect([m.education.map((e) => e.line), m.certifications]).toEqual([['Associate of Arts, Example College 2025'], ['Secret clearance']]);
});
