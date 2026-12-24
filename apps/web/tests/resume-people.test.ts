import { parseResume, pdfLines } from '@applypilot/core/onboard/parse-resume.ts';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { docxLines } from '../src/docx.ts';

/** Six made-up people with different careers, each as a Word file and as the PDF saved from it: both must read the same. */
const at = (f: string) => new Uint8Array(readFileSync(new URL(`./fixtures/resume-people/${f}`, import.meta.url)));

interface Person { name: string; jobs: Array<[title: string, company: string, start: string, end: string, points: number]>; education: string[]; certifications?: string[]; skills?: string[] }
const PEOPLE: Record<string, Person> = {
  gdocs: {
    name: 'Dana Reyes',
    jobs: [['Medical Assistant', 'Hillcrest Clinic', '2020-03', 'present', 2], ['Pharmacy Technician', 'Sunny Pharmacy', '2017-06', '2020-02', 1]],
    education: ['Tulsa Tech, Tulsa, OK — Medical Assisting Certificate | AUGUST 2016 - MAY 2017'],
    skills: ['Skills: Phlebotomy, EKG, Epic, Vital signs, Spanish'],
  },
  promotions: {
    name: 'Marcus Webb',
    jobs: [['Assistant Store Manager', 'Kroger', '2022-01', 'present', 2], ['Department Supervisor', 'Kroger', '2019-05', '2021-12', 1], ['Clerk', 'Kroger', '2016-08', '2019-05', 1], ['Crew Member', 'Wendy’s', '2014', '2016', 1]],
    education: ['Columbus State Community College | 2018', 'Associate Degree, Business Management'],
    skills: ['Skills: Scheduling, Inventory control, P&L, Coaching'],
  },
  student: {
    name: 'Priya Shah',
    jobs: [['Treasurer, Women in Computing', '', '2025-08', 'present', 1]],
    education: ['Arizona State University | Expected May 2027', 'B.S. in Computer Science, GPA 3.7', 'Relevant Coursework: Data Structures, Databases, Statistics'],
    skills: ['Languages: Python, Java, SQL', 'Tools: Git, Flask, Linux'],
  },
  trades: {
    name: 'LUIS ORTEGA',
    jobs: [['Journeyman Electrician', 'Border Electric', '2018-04', 'present', 1], ['Electrician Apprentice', 'Desert Builders', '2014-06', '2018-03', 1]],
    education: ['Western Technical College, Electrical Technology, 2014'],
    certifications: ['Texas Journeyman Electrician License #12345, exp. 2027', 'OSHA 10, 2019'],
  },
  nurse: {
    name: 'Karen Blake', // "RN, BSN" stays on the resume, on the line under the name
    jobs: [['Charge Nurse, Medical-Surgical Unit', 'St. Thomas Midtown Hospital', '2020-07', 'present', 2], ['Staff Nurse, Telemetry', 'Vanderbilt University Medical Center', '2014-05', '2020-07', 2]],
    education: ['Bachelor of Science in Nursing, Belmont University, 2014'],
    certifications: ['Registered Nurse, Tennessee, License RN0000000, expires 06/2027', 'BLS, ACLS, American Heart Association, 2025'],
  },
  it: {
    name: 'Omar Haddad',
    jobs: [['NETWORK ADMINISTRATOR', 'Wayne County Schools', '2019-08', 'present', 2], ['IT SUPPORT SPECIALIST', 'Lakeside Clinic', '2016-02', '2019-07', 1]],
    education: ['B.S. Information Technology — Wayne State University — 2015'],
    certifications: ['Cisco CCNA (2021)', 'CompTIA Network+ (2017)'],
    skills: ['Networking: Cisco IOS, VLANs, VPN', 'Systems: Windows Server, Active Directory, Linux', 'Tools: ServiceNow, Wireshark'],
  },
};

describe.each(Object.entries(PEOPLE))('%s', (file, person) => {
  it.each(['docx', 'pdf'])('as %s', async (type) => {
    const bytes = at(`${file}.${type}`);
    const { name, master: m } = parseResume(type === 'pdf' ? await pdfLines(bytes) : await docxLines(bytes));
    expect(name).toBe(person.name);
    expect(m.experience.map((e) => [e.title, e.company, e.start, e.end, e.bullets.length])).toEqual(person.jobs);
    expect(m.education.map((e) => [e.line, e.detail].filter(Boolean).join(' | '))).toEqual(person.education);
    expect(m.certifications).toEqual(person.certifications ?? []);
    expect(m.skills.map((s) => `${s.category}: ${s.items.join(', ')}`)).toEqual(person.skills ?? []);
  });
});
