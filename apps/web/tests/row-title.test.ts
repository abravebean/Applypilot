import { describe, expect, it } from 'vitest';
import { rowTitle } from '../src/row-title.ts';
import { foldRepeats, type Job } from '../src/shared.ts';

describe('the title without its own town or store number', () => {
  it.each([
    ["Line Cook - Millbrook Joe's", 'Millbrook, TX, United States', "Line Cook - Joe's"],
    ['Field Rep (Quincy) - IL', 'Quincy, Illinois, United States', 'Field Rep'],
    ['Lead Teacher, Little Stars of Lilburn', 'Lilburn, GA', 'Lead Teacher, Little Stars'],
    ['Store Manager - San Antonio, TX Store', 'San Antonio, TX', 'Store Manager - Store'],
    ['Security Officer - Riegelwood, NC', 'Riegelwood, NC', 'Security Officer'],
    ['Territory Manager (CA, South Bay)', 'South Bay, CA', 'Territory Manager'],
    ['Team Member - Albany #6', 'Albany, TX', 'Team Member'],
    ['barista - Store# 01234, OAK & MAIN', 'Roseville, CA', 'barista'],
    ['6016-06 Direct Support Professional', 'Dudley, MA', 'Direct Support Professional'],
    ['Support Professional 1 - Department 301', 'Lynn, MA', 'Support Professional 1'],
  ])('%s', (title, location, want) => expect(rowTitle(title, location)).toBe(want));

  it.each([
    ['Mobile Phlebotomist', 'Mobile, AL'],
    ['Reading Teacher', 'Reading, PA'],
    ['Austin', 'Austin, TX'],
    ['Program Manager 3', 'Austin, TX'],
    ['1st Grade Teacher', 'Austin, TX'],
    ['Cook - 2nd Shift', 'Austin, TX'],
    ['C# Developer', 'Austin, TX'],
    ['Customer Service 2p-7pm', undefined],
  ])('%s stays', (title, location) => expect(rowTitle(title, location)).toBe(title));
});

it('jobs that differ only in the town or the store number share a row; another shift or employer does not', () => {
  const job = (id: string, company: string, title: string, location: string) => ({ id, company, title, location }) as Job;
  const { rows, more } = foldRepeats([
    job('a', 'Acme', 'Cook - Boise Diner', 'Boise, ID'),
    job('b', 'Acme', 'Cook - Austin Diner', 'Austin, TX'),
    job('c', 'Bolt', 'Cook - Austin Diner', 'Austin, TX'),
    job('d', 'Acme', 'Cook - Austin Diner, 2nd Shift', 'Austin, TX'),
    job('e', 'Acme', 'Cook - Diner', 'Salem, OR'),
  ]);
  expect(rows.map((j) => j.id)).toEqual(['a', 'c', 'd']);
  expect(more.get('a')!.map((j) => j.id)).toEqual(['b', 'e']);
});
