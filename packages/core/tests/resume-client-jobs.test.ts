import { describe, expect, it } from 'vitest';
import { educationFrom } from '../src/onboard/education.ts';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';

const jobs = (text: string) =>
  parseResume(textLines(`Asha Example\nEdison, NJ | asha@example.com | 732-555-0142\n\nPROFESSIONAL EXPERIENCE\n${text}\n\nTECHNICAL SKILLS\nSQL, Jira`)).master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end]);

describe('jobs told by client, as contractors write them', () => {
  it('the client is the employer when the section opens with one', () => {
    expect(
      jobs('Client: Northwind Bank, Jersey City, NJ                Mar 2021 – Till Date\nRole: Sr. QA Engineer\nResponsibilities:\n• Wrote 400 test cases.\n\nClient: Contoso Health, Newark, NJ                Jan 2018 – Feb 2021\nDesignation: QA Engineer\nResponsibilities:\n• Tested claims screens.'),
    ).toEqual([
      ['Sr. QA Engineer', 'Northwind Bank', 'Jersey City, NJ', '2021-03', 'present'],
      ['QA Engineer', 'Contoso Health', 'Newark, NJ', '2018-01', '2021-02'],
    ]);
  });

  it('clients under an employer stay part of that job', () => {
    expect(jobs('QA Engineer, Acme Consulting, Edison, NJ\nJan 2018 – Present\nClient: Northwind Bank\nRole: Tester\n• Wrote 400 test cases.')).toEqual([['QA Engineer', 'Acme Consulting', 'Edison, NJ', '2018-01', 'present']]);
  });
});

it('degrees by their names abroad', () => {
  const read = (line: string) => educationFrom([{ line }]);
  expect(read('B.Tech in Computer Science, Example University, 2017')).toEqual({ school: 'Example University', degree: "Bachelor's", discipline: 'Computer Science' });
  expect(read('Bachelor of Technology in Computer Science, Example University, 2017')).toEqual({ school: 'Example University', degree: "Bachelor's", discipline: 'Computer Science' });
  expect(read('MCA, Example University, 2015')).toEqual({ school: 'Example University', degree: "Master's" });
  expect(read('B.E., Example College of Engineering, 2010')).toEqual({ school: 'Example College of Engineering', degree: "Bachelor's" });
});
