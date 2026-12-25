import { firstPerson } from '../src/tailoring/said.ts';
import { describe, expect, it } from 'vitest';

describe('firstPerson', () => {
  // Said with an "I", each would tell the employer the person promoted, hired or awarded someone else.
  it.each([
    'Promoted to shift lead after 6 months',
    'Promoted from cashier to supervisor within a year',
    'Promoted twice in 3 years',
    'Promoted 2 times in 3 years',
    'Quickly promoted to assistant manager',
    'Awarded Employee of the Month three times',
    'Recognized for perfect attendance',
    'Recognized as top closer in 2023',
    'Named Employee of the Year',
    'Hired as a seasonal worker and kept on full time',
    'Selected to train new cashiers',
    'Rated 4.9 of 5 by customers',
    'Nominated for a customer service award',
    'Entrusted with opening and closing the store',
    'Assigned to the emergency department',
  ])('leaves "%s" as the resume says it: it was done to them', (line) => {
    expect(firstPerson(line)).toBeNull();
    expect(firstPerson(line, true)).toBeNull();
  });

  it.each([
    ['Promoted new products on social media', 'I promoted new products on social media'],
    ['Promoted 3 associates to lead roles', 'I promoted 3 associates to lead roles'],
    ['Hired and trained 12 servers', 'I hired and trained 12 servers'],
    ['Recognized early signs of sepsis', 'I recognized early signs of sepsis'],
    ['Assigned daily tasks to a crew of 6', 'I assigned daily tasks to a crew of 6'],
    ['Selected vendors for 4 events', 'I selected vendors for 4 events'],
  ])('says "%s" as theirs', (line, said) => expect(firstPerson(line)).toBe(said));
});
