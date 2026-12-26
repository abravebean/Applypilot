import { describe, expect, it } from 'vitest';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';
import { selectResume } from '../src/tailoring/select.ts';

const read = (work: string) => parseResume(textLines(`Maya Example\nReno, NV | 775-555-0142 | maya@example.com\n\nWORK EXPERIENCE\n${work}\n\nEDUCATION\nReno High School, Diploma, 2015\n\nSKILLS\nExcel, Word`));
const jobs = (work: string) => read(work).master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end, e.bullets.map((b) => b.text)]);

describe('federal resumes', () => {
  it('one made on USAJOBS: the title is the job, not the street, and no line is lost', () => {
    const text =
      'Bureau of Examples\n100 Main St\nReno, NV 89501 US\n\n01/2020 - Present\nSalary: $65,000.00 USD Per Year\nHours per week: 40\nSeries: 0343 Pay Plan: GS Grade: 11\nManagement Analyst (This is a federal job)\nDuties, Accomplishments and Related Skills:\nReviewed 40 contracts a month.\nWrote reports.\nSupervisor: Ana Example (775-555-0188)\nOkay to contact this Supervisor: Yes\n\n' +
      'Example Army Base\nReno, NV 89501 US\n06/2014 - 12/2019\nHours per week: 40\nSupply Clerk\nDuties, Accomplishments and Related Skills:\nCounted stock.';
    expect(jobs(text)).toEqual([
      ['Management Analyst', 'Bureau of Examples', 'Reno, NV', '2020-01', 'present', ['100 Main St', 'Salary: $65,000.00 USD Per Year', 'Hours per week: 40', 'Series: 0343 Pay Plan: GS Grade: 11', 'Reviewed 40 contracts a month.', 'Wrote reports.', 'Supervisor: Ana Example (775-555-0188)', 'Okay to contact this Supervisor: Yes']],
      ['Supply Clerk', 'Example Army Base', 'Reno, NV', '2014-06', '2019-12', ['Hours per week: 40', 'Counted stock.']],
    ]);
  });

  it('with bullet marks and the first duty beside its label', () => {
    expect(jobs('Bureau of Examples\nReno, NV 89501 US\n01/2020 - Present\nHours per week: 40\nManagement Analyst (This is a federal job)\nDuties, Accomplishments and Related Skills:\n• Reviewed 40 contracts a month.\n• Wrote reports.')).toEqual([
      ['Management Analyst', 'Bureau of Examples', 'Reno, NV', '2020-01', 'present', ['Hours per week: 40', 'Reviewed 40 contracts a month.', 'Wrote reports.']],
    ]);
  });

  it('hours beside the dates are no employer', () => {
    expect(jobs('Cook, Corner Grill, Reno, NV, 01/2020 – Present, 40 hrs/week\n• Cooked 200 meals a night')).toEqual([['Cook', 'Corner Grill', 'Reno, NV', '2020-01', 'present', ['Cooked 200 meals a night']]]);
  });

  it('a city on its own line is where the job was, not something they did', () => {
    expect(jobs('2020 – Present\nCook\nCorner Grill\nReno, NV\nCooked 200 meals a night\n\n2017 – 2020\nDishwasher\nBlue Diner\nReno, NV\nWashed dishes for 80 tables')).toEqual([
      ['Cook', 'Corner Grill', 'Reno, NV', '2020', 'present', ['Cooked 200 meals a night']],
      ['Dishwasher', 'Blue Diner', 'Reno, NV', '2017', '2020', ['Washed dishes for 80 tables']],
    ]);
  });
});

it('a resume tailored to a job never carries a supervisor’s phone or old pay', () => {
  const { master } = read('Bureau of Examples\nReno, NV 89501 US\n01/2020 - Present\nSalary: $65,000.00 USD Per Year\nHours per week: 40\nManagement Analyst (This is a federal job)\nDuties, Accomplishments and Related Skills:\nReviewed 40 contracts a month.\nWrote reports.\nSupervisor: Ana Example (775-555-0188)\nOkay to contact this Supervisor: Yes');
  const { resume } = selectResume(master, { title: 'Analyst', company: 'Example Health', descriptionText: 'Review contracts and write reports. Salary: $70,000. Supervisor: director.' }, { maxBulletsPerRole: 8, coreRole: () => true });
  expect(resume.experience[0]!.bullets.map((b) => b.text).sort()).toEqual(['Reviewed 40 contracts a month.', 'Wrote reports.']);
});
