import { describe, expect, it } from 'vitest';
import { findDates } from '../src/onboard/dates.ts';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';

const span = (s: string) => {
  const d = findDates(s);
  return d && [d.start, d.end, d.rest];
};

describe('dates as people outside the US write them', () => {
  it.each([
    ['Sept. 2019 – Till Date', ['2019-09', 'present', '']],
    ['Jan 2019 – Till Now', ['2019-01', 'present', '']],
    ['1st March 2019 to Till date', ['2019-03', 'present', '']],
    ['2019 to Present Day', ['2019', 'present', '']],
    ['Feb 2021 – Pres.', ['2021-02', 'present', '']],
    ['15 March 2019 – 2 April 2021', ['2019-03', '2021-04', '']],
    ['March 1st, 2019 – April 2nd 2021', ['2019-03', '2021-04', '']],
    ['2019-06-15 - 2021-08-02', ['2019-06', '2021-08', '']],
    ['Mar-2019 to Apr-2021', ['2019-03', '2021-04', '']],
    ['Jan-19 – Mar-21', ['2019-01', '2021-03', '']],
    ['Jan 2019-Mar2021', ['2019-01', '2021-03', '']],
    ['QA Tester, 12 March 2019', ['2019-03', '2019-03', 'QA Tester']],
  ])('%s', (text, want) => expect(span(text)).toEqual(want));

  it('days of a month and names that start like a month are not dates', () => {
    expect(span('Trade show, Jan 12 - Feb 20')).toBeNull();
    expect(span('2019 - Preschool Teacher')).toBeNull();
    expect(span('Decatur 2019 - 2021')).toEqual(['2019', '2021', 'Decatur']);
    expect(span('Marchetti 2019 - 2021')).toEqual(['2019', '2021', 'Marchetti']);
  });

  it('a job held "till date" is the current one', () => {
    const { master } = parseResume(textLines('Asha Example\nEdison, NJ | asha@example.com | 732-555-0142\n\nEXPERIENCE\nQA Tester, Acme Co, Edison, NJ\n15 March 2021 – Till Date\n• Wrote 40 test cases\nServer, Corner Grill, Edison, NJ\n01 June 2018 – 28 February 2021\n• Served 12 tables\n\nSKILLS\nSQL, Jira'));
    expect(master.experience.map((e) => [e.title, e.company, e.start, e.end])).toEqual([
      ['QA Tester', 'Acme Co', '2021-03', 'present'],
      ['Server', 'Corner Grill', '2018-06', '2021-02'],
    ]);
  });
});
