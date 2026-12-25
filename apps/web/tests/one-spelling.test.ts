import { expect, it } from 'vitest';
import { oneSpelling } from '../src/one-spelling.ts';

const of = (...locations: string[]) => ({ locations });
const spelled = (...jobs: Array<{ locations: string[] }>) => oneSpelling(jobs).map((j) => j.locations.join(' | '));

it('gives a town one spelling, however its boards write it', () => {
  expect(spelled(of('St. Louis, MO'), of('Saint Louis, Missouri, United States'), of('St Louis, MO 63101'), of('1 Main St, ST LOUIS, MO')))
    .toEqual(['St. Louis, MO', 'St. Louis, Missouri, United States', 'St. Louis, MO 63101', '1 Main St, St. Louis, MO']);
  expect(spelled(of("Coeur d'Alene, ID"), of("Coeur d'Alene, ID"), of('Coeur d Alene, ID'), of('Coeur d’Alene, ID')))
    .toEqual(Array(4).fill("Coeur d'Alene, ID"));
  expect(spelled(of('Ft Worth, TX'), of('Mt. Pleasant, SC'), of('Moon Twp, PA'))).toEqual(['Fort Worth, TX', 'Mount Pleasant, SC', 'Moon Township, PA']);
});

it('follows the most common spelling, but never a badly written one', () => {
  expect(spelled(of('Mccomb, MS'), of('Mccomb, MS'), of('Mccomb, MS'), of('McComb, MS')).at(0)).toBe('McComb, MS');
  expect(spelled(of('Winston Salem, NC'), of('Winston Salem, NC'), of('Winston-Salem, NC')).at(0)).toBe('Winston-Salem, NC');
  expect(spelled(of('Fond Du Lac, WI'), of('Fond Du Lac, WI'), of('Fond du Lac, WI')).at(0)).toBe('Fond du Lac, WI');
  expect(spelled(of('San Mateo, CA'), of('San Mateo, CA'), of('San Mateo, CA'), of('San Mateo, CA'), of('San-Mateo, CA')).at(-1)).toBe('San Mateo, CA');
  expect(spelled(of('Salt Lake CIty, UT'), of('Salt Lake City, UT')).at(0)).toBe('Salt Lake City, UT');
});

it('counts one town in two spellings as one place of a job', () => {
  expect(spelled(of('St. Paul, MN', 'Saint Paul, MN', 'Duluth, MN'))).toEqual(['St. Paul, MN | Duluth, MN']);
});

it('keeps towns of other states, places without a town and lists apart', () => {
  const kept = ['Lagrange, GA', 'La Grange, IL', 'Remote', '', 'United States, Ohio', 'Remote - St Louis, MO', 'Statewide, CA', 'State Wide, CA', 'Falmouth, & Taunton, MA', 'Washington, D.C., DC', 'Washington D.C., DC', 'San Francisco HQ, CA', 'San Francisco-HQ, CA', 'London, United Kingdom', 'Austin or St Paul'];
  expect(spelled(...kept.map((l) => of(l)))).toEqual(kept);
  const job = of('Austin, TX');
  expect(oneSpelling([job])[0]).toBe(job);
});
