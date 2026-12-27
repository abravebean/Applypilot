import { describe, expect, it } from 'vitest';
import { fieldAtSchool, isSchool, withoutSchoolYear } from '../src/school-jobs.ts';
import { FLAG, postingFlags } from '../src/shared.ts';
import type { Field } from '../../crawler/src/types.ts';

const at = (title: string, field: Field, company = 'Marlow Independent School District'): Field => fieldAtSchool({ company, title }, field);

describe('isSchool', () => {
  it.each(['Marlow ISD', 'Marlow Public Schools', 'Oakfield Unified', 'Northside Charter School', 'Marlow School Corporation', 'Marlow Board of Education', 'Schools of Marlow'])('knows %s', (name) => {
    expect(isSchool(name)).toBe(true);
  });
  it.each(['Academy Outfitters', 'Unified Fire Authority', 'School Portraits by Marlow', 'Marlow Business School', 'Northwind Staffing for Public Schools', 'Marlow University School of Medicine'])('leaves %s', (name) => {
    expect(isSchool(name)).toBe(false);
  });
});

describe('fieldAtSchool', () => {
  it.each<[string, Field, Field]>([
    ['Principal', 'other', 'education'],
    ['2027-28 Certificated Principal - Elementary', 'admin', 'education'],
    ['Superintendent of Schools', 'trades', 'education'],
    ['Assistant Superintendent for Business', 'trades', 'education'],
    ['Lunch/Recess Supervisor', 'support', 'education'],
    ['Cafeteria Monitor', 'hospitality', 'education'],
    ['Building Aide', 'healthcare', 'education'],
    ['Elementary Counselor', 'healthcare', 'education'],
    ['Multilingual Learner (ML) Teacher', 'data', 'education'],
    ['Bilingual Program Assistant (Part-Time)', 'admin', 'education'],
    ['Bus Aide', 'healthcare', 'trades'],
    ['Nutrition Services Assistant', 'admin', 'hospitality'],
    ['Child Nutrition Worker', 'healthcare', 'hospitality'],
    ['Cafeteria Assistant (3 Hours)', 'admin', 'hospitality'],
    ['Food Service Worker 3 hr.', 'people', 'hospitality'],
    ['Director of Technology', 'software', 'it'],
  ])('%s: %s is %s', (title, was, is) => {
    expect(at(title, was)).toBe(is);
  });

  it.each<[string, Field]>([
    ['Superintendent of Buildings and Grounds', 'trades'],
    ['Assistant Superintendent for Human Resources', 'people'],
    ['Principal Secretary', 'admin'],
    ['Child Nutrition Secretary', 'admin'],
    ['Payroll Specialist, School Nutrition Services', 'finance'],
    ['Maintenance Technician HVAC/Kitchen', 'trades'],
    ['Communications/Social Media Specialist', 'marketing'],
    ['School Health Aide', 'healthcare'],
    ['Clinic Aide', 'healthcare'],
    ['Long Term Substitute Speech Language Pathologist', 'healthcare'],
    ['Teacher Recruiter', 'people'],
    ['Assistant Cook', 'hospitality'],
    ['Custodian', 'trades'],
  ])('leaves %s under %s', (title, field) => {
    expect(at(title, field)).toBe(field);
  });

  it('leaves the same words alone anywhere else', () => {
    expect(at('Superintendent', 'trades', 'Northwind Builders')).toBe('trades');
    expect(at('Counselor', 'healthcare', 'Marlow Recovery Center')).toBe('healthcare');
    expect(at('Principal', 'finance', 'Northwind Capital')).toBe('finance');
  });
});

it('how much of the year a teacher works is no contract job', () => {
  const contract = (company: string, description: string) => (postingFlags(withoutSchoolYear({ company, description })) & FLAG.contract) !== 0;
  expect(contract('Pine Hollow School District', 'Contract Length: 186 days\nTeach fourth grade.')).toBe(false);
  expect(contract('Pine Hollow Public Schools', '10-month contract, salary schedule B.')).toBe(false);
  expect(contract('Pine Hollow School District', 'This is a temporary position for a leave.')).toBe(true);
  expect(contract('Acme Learning', '12-month contract, may be extended.')).toBe(true);
});
