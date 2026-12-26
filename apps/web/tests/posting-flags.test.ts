import { describe, expect, it } from 'vitest';
import { degreeOf, FLAG, postingFlags } from '../src/shared.ts';

const visa = (t: string) => { const f = postingFlags(t); return f & FLAG.noSponsor ? 'no' : f & FLAG.sponsors ? 'yes' : ''; };

describe('one kind of degree not required says nothing of the others', () => {
  it('an engineering degree', () => {
    expect(postingFlags('Technical enough to help (engineering degree not required).') & FLAG.noDegree).toBe(0);
    expect(postingFlags('A degree is not required.') & FLAG.noDegree).toBeTruthy();
  });
});

describe('what a posting says about visas and degrees', () => {
  it.each([
    ['Benefits include but are not limited to employer-sponsored health insurance.', ''],
    ['We do not charge for company-sponsored lunches.', ''],
    ['We will sponsor your certification.', ''],
    ['We sponsor local events.', ''],
    ['Visa sponsorship is available.', 'yes'],
    ['We will sponsor visas for the right person.', 'yes'],
    ['We sponsor H-1B visas.', 'yes'],
    ['We are not able to sponsor visas at this time.', 'no'],
    ['Visa sponsorship is not available.', 'no'],
    ['This role is not eligible for visa sponsorship.', 'no'],
    ['Sponsorship is not offered.', 'no'],
    ['Candidates must be able to work without sponsorship.', 'no'],
    // A form's answer, not an offer.
    ['Visa Sponsorship Available: No', 'no'],
    ['This position is not eligible for U.S. work authorization sponsorship. Apply today.', 'no'],
    ['We do sponsor visas!', 'yes'],
    ['Visa sponsorship may be considered on a case-by-case basis.', ''],
    ['Benefits\n- Dental\n- Visa sponsorship\n- 401(k)', 'yes'],
    ['We are unable to offer visa sponsorships at this time.', 'no'],
    ['Visa sponsorship for this role is currently not available.', 'no'],
    ['We are unable to provide company sponsored visas.', 'no'],
    ['Visa Sponsorship\nCertain positions may be eligible.', ''],
    ['You will manage our sponsor bank partnerships.', ''],
  ])('visa: %s → "%s"', (text, want) => expect(visa(text)).toBe(want));

  it.each([
    ['Requirements:\nHigh school diploma or GED', 0],
    ["Requirements:\nHigh school diploma required; bachelor's degree preferred", 0],
    ["Requirements:\nHigh school diploma\nBachelor's degree in accounting", 2],
    ['Requirements:\nHigh school teaching experience', null],
    ["Requirements:\nBachelor's degree in Accounting; CPA preferred", 2],
    ['Requirements:\nCurrently pursuing a BS, MS or PhD in Computer Science', null],
    ["Bachelor's degree preferred, but not required", 0],
    ['A degree is not required.', 0],
    ['Advanced degree preferred but not required', null],
    ['No engineering degree required', null],
    ['High School degree or equivalent required.', 0],
    ['- High School/ GED', 0],
    ['Minimum education: High School (or equivalent) Diploma', 0],
    ['Education: High School; able to read and write English', 0],
    ['HS Diploma or GED', 0],
    ['High-school diploma', 0],
    ['High school graduation or equivalent.', 0],
    ['Experience in high school education', null],
    ['Education: High School English teacher', null],
    ['Our county’s high school graduates earn college credits', null],
    ["High school diploma or equivalent.\nA bachelor's degree may substitute for two years of experience.", 0],
    ['EDUCATION: High school diploma.\nFive points for a bachelor’s degree (or higher).', 0],
    ["High School Diploma required.\nBachelor's in Occupational Therapy required.", 2],
    // A classroom aide: a passed test will do, or years of college.
    ['High school diploma and one of these:\n- Associate degree or higher\n- 48 college credits\n- A passing score on the ParaPro assessment', 0],
    ['High school diploma or GED\nHave met formal academic assessment, associate’s degree, or two years of study', 0],
    ['High school diploma.\n- Associate degree or higher; or\n- 60 college credits', null],
    ['Associate degree in nursing required.\nWorks 48 hours in two weeks, with a passion for instructional work', 1],
  ])('degree: %s → %s', (text, want) => expect(degreeOf({ flags: postingFlags(text) })).toBe(want));
});
