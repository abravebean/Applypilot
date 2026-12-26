import { describe, expect, it } from 'vitest';
import { stateCode } from '../src/config/states.ts';
import { namePartsOf } from '../src/onboard/name-parts.ts';
import { parseResume, textLines } from '../src/onboard/parse-resume.ts';

const BODY = '\n\nSUMMARY\nTester of web shops for five years.\n\nEXPERIENCE\nQA Tester | Acme Co | Reno, NV | Jan 2021 - Present\n- Wrote 40 cases\n\nSKILLS\nSQL, Jira';
const contact = (top: string) => parseResume(textLines(top + BODY)).master.contact;

describe('the lines at the top of a resume', () => {
  it('pronouns are no part of the name, and stay on the resume', () => {
    const c = contact('Maya Torres (she/her)\nBrooklyn, NY · 510-555-0142 · maya@example.com');
    expect(c).toMatchObject({ name: 'Maya Torres', headline: 'she/her' });
    expect(contact('Sam Lee, they/them/theirs\nReno, NV | sam@example.com').name).toBe('Sam Lee');
  });

  it('"Torres, Maya" is said first name first; letters after a name are not a first name', () => {
    expect(contact('Torres, Maya\nOakland, CA | maya@example.com').name).toBe('Maya Torres');
    expect(contact('Maya Torres, RN\nOakland, CA | maya@example.com').name).toBe('Maya Torres');
  });

  it('a title, letters or a label beside the name are not the name', () => {
    expect(contact('Maya Torres - Registered Nurse\nOakland, CA | maya@example.com')).toMatchObject({ name: 'Maya Torres', headline: 'Registered Nurse' });
    expect(contact('Maya Torres | QA Engineer\nOakland, CA | maya@example.com')).toMatchObject({ name: 'Maya Torres', headline: 'QA Engineer' });
    expect(contact('Maya Torres, CSCS, M.S.\nOakland, CA | maya@example.com')).toMatchObject({ name: 'Maya Torres', headline: 'CSCS, M.S.' });
    expect(contact('Name: Maya Torres\nAddress: Oakland, CA\nmaya@example.com').name).toBe('Maya Torres');
    expect(contact('Maya Torres, Jr.\nOakland, CA | maya@example.com').name).toBe('Maya Torres, Jr.');
  });

  it.each([
    ['(510) 555 - 0142', '(510) 555-0142'],
    ['510/555-0142', '510-555-0142'],
    ['(510) 555–0142', '(510) 555-0142'],
    ['510.555.0142', '510.555.0142'],
    ['+1 (510) 555-0142', '+1 (510) 555-0142'],
    ['1-510-555-0142', '1-510-555-0142'],
  ])('phone %s is read, with a plain hyphen as a form takes it', (written, phone) => {
    expect(contact(`Maya Torres\nOakland, CA | ${written} | maya@example.com`).phone).toBe(phone);
  });

  it('a profile given by its own name alone', () => {
    expect(contact('Maya Torres\nOakland, CA | maya@example.com | LinkedIn: maya-torres-12ab | GitHub: @mayat')).toMatchObject({ linkedin: 'linkedin.com/in/maya-torres-12ab', github: 'github.com/mayat' });
    expect(contact('Maya Torres\nOakland, CA | maya@example.com\nin/maya-torres').linkedin).toBe('linkedin.com/in/maya-torres');
    // A person's name, or a word about it, is no address.
    for (const said of ['LinkedIn: Maya Torres', 'LinkedIn: available upon request', 'LinkedIn: Profile']) expect(contact(`Maya Torres\nOakland, CA | maya@example.com | ${said}`).linkedin).toBeUndefined();
  });

  it('cities written their own way', () => {
    expect(contact('Maya Torres\nWashington, D.C. | maya@example.com').location).toBe('Washington, DC');
    expect(contact('Maya Torres\nCoeur d’Alene, ID | maya@example.com').location).toBe('Coeur d’Alene, ID');
  });

  it('"Résumé of Maya Torres": the name is there, and the line under it is the city', () => {
    expect(contact('Résumé of Maya Torres\nOakland, CA\nmaya@example.com')).toMatchObject({ name: 'Maya Torres', location: 'Oakland, CA' });
  });
});

it.each([
  ['Maya Torres', 'Maya', '', 'Torres'],
  ['Maya L. Torres', 'Maya', '', 'Torres'],
  ['Maya “May” Torres', 'Maya', '', 'Torres'],
  ['Maya (May) Torres', 'Maya', '', 'Torres'],
  ['Maya de la Torre', 'Maya', '', 'de la Torre'],
  ['Maya Torres Jr.', 'Maya', '', 'Torres Jr.'],
  ['Maria Elena Lopez', 'Maria', 'Elena', 'Lopez'],
  ['Dr. Ana Ruiz', 'Ana', '', 'Ruiz'],
  ['Lei Li 李雷', 'Lei', '', 'Li'],
  ['李雷 (Lei Li)', 'Lei', '', 'Li'],
  ['Maya Torres, Jr.', 'Maya', '', 'Torres Jr.'],
  ['Maya', 'Maya', '', ''],
])('a form gets %s as "%s" "%s" "%s"', (name, first, middle, last) => {
  expect(namePartsOf(name)).toEqual({ first, middle, last });
});

it('a state by its name or its letters', () => {
  expect([stateCode('California'), stateCode('tx 75001'), stateCode('NY'), stateCode('Ontario'), stateCode('')]).toEqual(['CA', 'TX', 'NY', '', '']);
});

it('jobs written like a form, a label on each line or several on one, are read as jobs', () => {
  const jobs = (text: string) => parseResume(textLines(`Maya Torres\nReno, NV | maya@example.com\n\nEXPERIENCE\n${text}\n\nSKILLS\nSQL`)).master.experience.map((e) => [e.title, e.company, e.location, e.start, e.end, e.bullets.map((b) => b.text)]);
  const want = [
    ['Cook', 'Acme Diner', 'Reno, NV', '2021-01', 'present', ['Cooked 200 meals a night']],
    ['Server', 'Corner Grill', 'Mesa, AZ', '2018-05', '2020-12', ['Served 12 tables']],
  ];
  expect(jobs('Company: Acme Diner\nLocation: Reno, NV\nPosition: Cook\nDates: Jan 2021 - Present\nDuties:\n- Cooked 200 meals a night\nCompany: Corner Grill\nLocation: Mesa, AZ\nPosition: Server\nDates: May 2018 - Dec 2020\nDuties: Served 12 tables')).toEqual(want);
  expect(jobs('Employer: Acme Diner | Location: Reno, NV\nJob Title: Cook | Start Date: Jan 2021 | End Date: Present\n- Cooked 200 meals a night\nEmployer: Corner Grill | Location: Mesa, AZ\nJob Title: Server | Start Date: May 2018 | End Date: Dec 2020\n- Served 12 tables')).toEqual(want);
});
