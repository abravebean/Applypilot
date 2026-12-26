import { describe, expect, it } from 'vitest';
import { considersRecord, offersHealth, offersRetirement } from '../src/discovery/benefits.ts';

const yes = (f: (t: string) => boolean, lines: string[]) => expect(lines.filter((x) => !f(x))).toEqual([]);
const no = (f: (t: string) => boolean, lines: string[]) => expect(lines.filter((x) => f(x))).toEqual([]);

describe('what a posting offers', () => {
  it('health insurance, however it is listed', () => {
    yes(offersHealth, [
      'Benefits: medical, dental, and vision insurance',
      '- Medical/Dental/Vision',
      'We offer health insurance after 60 days.',
      'Benefits include but are not limited to: medical, dental, vision, and paid time off',
      'Platinum-level healthcare, vision, dental, and life insurance',
      'Medical (BC/BS), Dental (Delta), and Vision (VSP)',
      '100% employer sponsored healthcare',
    ]);
  });
  it('not the work, somebody else’s, or none', () => {
    no(offersHealth, [
      'Experience billing medical insurance',
      'Verify patients’ health insurance before each visit',
      'Sell health insurance plans to seniors',
      'This position is not eligible for medical, dental, vision, or PTO benefits.',
      'We do not offer health insurance.',
      'Medical insurance claims processing',
      'Monitor system health and performance plans',
      'A leader in the healthcare industry',
      'Dental assistant for a busy office',
    ]);
  });
  it('a retirement plan', () => {
    yes(offersRetirement, ['401(k) with company match', '401k match', '- 401-K', '403(b) plan', 'Pension', 'including but not limited to 401k and PTO', 'Retirement plan with employer contributions']);
    no(offersRetirement, ['Interns are not eligible for 401(k).', 'Work with clients on their retirement plans', 'Audit 401(k) plans', 'Room 401 King Street', 'Retirement community dining aide']);
  });
  it('a record that is considered, not one that rules out', () => {
    yes(considersRecord, [
      'We will consider for employment qualified applicants with arrest and conviction records.',
      'Qualified applicants with criminal histories will be considered.',
      'Applicants with a felony conviction are encouraged to apply.',
      'We are a second chance employer',
      'We will consider applicants under the San Francisco Fair Chance Ordinance',
      'We are a background-friendly workplace',
    ]);
    no(considersRecord, [
      'Must pass a criminal background check.',
      'Must have no criminal convictions; all applications will be considered.',
      'We cannot consider applicants with a criminal record.',
      'A criminal record will be considered disqualifying.',
      'Applicants with a felony conviction will not be considered.',
      'Convictions will be considered when deciding on an offer.',
      'Criminal history will be considered on a case-by-case basis.',
      'Bachelor’s in Criminal Justice; we welcome new graduates',
      'Give your second chance to shine',
    ]);
  });
});
