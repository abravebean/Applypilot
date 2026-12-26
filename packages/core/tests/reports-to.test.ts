import { describe, expect, it } from 'vitest';
import { reportsTo } from '../src/discovery/reports-to.ts';

// Made-up lines, worded like real postings.
describe('whom the posting says the job reports to', () => {
  it.each([
    ['This role reports to the QA Manager.', 'QA Manager'],
    ['About you\n- Reports to: Head of QA & Project Team Lead', 'Head of QA'],
    ['Reports To: QA Lead / Engineering Manager', 'QA Lead'],
    ['**Reports to:** QA/QC Manager', 'QA Manager'],
    ["You'll report directly to our Senior Engineering Manager, and you'll work onsite.", 'Engineering Manager'],
    ['Reporting to the Vice President of Engineering, you will own our test suite.', 'VP of Engineering'],
    ['This position reports to the Manager, Quality Assurance and works closely with product.', 'Manager Quality Assurance'],
    ['Reports to: QA Manager, Logistics', 'QA Manager'],
    ['We want a Test Engineer who will report to the CTO and cover web and mobile.', 'CTO'],
    ['The role will report into our Quality Manager', 'Quality Manager'],
    ['The job reports to the Director of Quality Assurance & Regulatory Affairs Programs.', 'Director of Quality Assurance'],
    ['Under general supervision, the nurse reports to the Director of Nursing and cares for residents.', 'Director of Nursing'],
  ])('%s', (text, title) => expect(reportsTo(text)).toBe(title));

  it.each([
    'Prepare test reports to the Project Manager every week.',
    'Provide status reports to management and the Study Director.',
    'You will lead three QA engineers reporting to you.',
    'Your squad is run by the QA Chapter Lead, who reports to the Head of Engineering.',
    'You will report to your manager.',
    'Reports to',
    'Turn reports into bugs. Head of the class.',
    '',
  ])('says nothing for: %s', (text) => expect(reportsTo(text)).toBeNull());
});
