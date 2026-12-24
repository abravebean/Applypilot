import { describe, expect, it } from 'vitest';
import { readNearMe, readPlain } from '../src/plain-search.ts';
import { DEFAULT_FILTERS, matches, sortJobs, type Job } from '../src/shared.ts';

const TODAY = '2026-12-23';
const job = (title: string, o: Partial<Job> = {}): Job => ({
  id: title, title, company: 'Acme', location: 'Dallas, TX', moreLocations: 0, states: ['TX'], country: 'us', workplace: 'onsite', field: 'other', level: 'mid',
  pay: null, posted: TODAY, skills: [], yearsMin: null, place: 'Dallas, TX', otherPlaces: [], firstSeen: TODAY, ...o,
});
const found = (q: string, titles: string[]) => {
  const f = { ...DEFAULT_FILTERS, q };
  return sortJobs(titles.map((t) => job(t)).filter((j) => matches(j, f, TODAY)), f, TODAY).map((j) => j.title);
};

describe('search words', () => {
  it('a short form is that word only', () => {
    expect(found('ux', ['Luxury Concierge', 'Linux Engineer', 'UX/UI Designer'])).toEqual(['UX/UI Designer']);
    expect(found('it', ['Item Planner', 'IT Support'])).toEqual(['IT Support']);
    expect(found('hr', ['Plant Operator $23/hr', 'Picker, $19 per hr', 'HR Generalist', 'Human Resources Lead'])).toEqual(['HR Generalist', 'Human Resources Lead']);
    expect(found('dev', ['DevOps Engineer', 'Web Developer', 'Nurse'])).toHaveLength(2);
  });

  it('other words match from their start, as they are typed; long ones inside a word too', () => {
    expect(found('dog', ['Datadog Engineer', 'Dog Walker'])).toEqual(['Dog Walker']);
    expect(found('mecha', ['Auto Mechanic', 'Nurse'])).toEqual(['Auto Mechanic']);
    expect(found('sitter', ['Babysitter', 'Nurse'])).toEqual(['Babysitter']);
  });

  it('the word itself comes before a part of a word, and before what it is short for', () => {
    expect(found('mechanic', ['Mechanical Engineer', 'Diesel Mechanic'])).toEqual(['Diesel Mechanic', 'Mechanical Engineer']);
    expect(found('writer', ['Insurance Underwriter', 'Grant Writers'])).toEqual(['Grant Writers', 'Insurance Underwriter']);
    expect(found('qa', ['Quality Manager', 'QA Engineer'])).toEqual(['QA Engineer', 'Quality Manager']);
  });

  it('small words don’t get in the way, and .net is not a network', () => {
    expect(found('nurse jobs in dallas', ['Nurse', 'Cook'])).toEqual(['Nurse']);
    expect(found('.net', ['Network Engineer', 'High Net Worth Advisor', '.NET Developer'])).toEqual(['.NET Developer']);
    expect(found('c++', ['C++ Engineer', 'Cook'])).toEqual(['C++ Engineer']);
    expect(found('node.js', ['Node.js Engineer', 'Cook'])).toEqual(['Node.js Engineer']);
  });

  it('an everyday job name finds what employers call it, the name as typed first', () => {
    const titles = ['Warehouse Associate', 'Order Selector', 'Warehouse Worker', 'Warehouse Manager', 'Teller - Full Time', 'Paraprofessional', 'School Counselor', 'Corporate Counsel', 'Security Officer', 'Security Engineer'];
    expect(found('warehouse worker', titles)[0]).toBe('Warehouse Worker');
    expect(found('warehouse workers', titles).sort()).toEqual(['Order Selector', 'Warehouse Associate', 'Warehouse Worker']);
    expect(found('warehouse worker jobs in Dallas', titles)).toHaveLength(3);
    expect(found('bank teller', titles)).toEqual(['Teller - Full Time']);
    expect(found("teacher's aide", titles)).toEqual(['Paraprofessional']);
    expect(found('lawyer', titles)).toEqual(['Corporate Counsel']);
    expect(found('security guard', titles)).toEqual(['Security Officer']);
    const f = { ...DEFAULT_FILTERS, q: 'waitress' };
    expect(matches(job('Server', { field: 'hospitality' }), f, TODAY)).toBe(true);
    expect(matches(job('Server Engineer', { field: 'software' }), f, TODAY)).toBe(false);
    // The words in another order still count, as before.
    expect(found('delivery driver', ['Driver, Home Delivery', 'Nurse'])).toEqual(['Driver, Home Delivery']);
    expect(found('warehouse', titles)).toHaveLength(3);
  });

  it('“no CDL” leaves out the jobs that ask for one, and keeps the ones that say so', () => {
    const f = { ...DEFAULT_FILTERS, q: 'driver no cdl' };
    const list = [job('Box Truck Driver'), job('CDL-A Truck Driver'), job('Route Driver', { skills: ['cdl class a'] }), job('Non-CDL Delivery Driver', { skills: ['cdl'] }), job('Cook')];
    const say = (q: string) => list.filter((j) => matches(j, { ...f, q }, TODAY)).map((j) => j.title);
    expect(say('driver no cdl')).toEqual(['Box Truck Driver', 'Non-CDL Delivery Driver']);
    expect(say('non-CDL driver')).toEqual(['Box Truck Driver', 'Non-CDL Delivery Driver']);
    expect(say('no cdl')).toEqual(['Box Truck Driver', 'Non-CDL Delivery Driver', 'Cook']);
    expect(say('cdl driver')).toContain('CDL-A Truck Driver');
    // Only the skill named right after "no": "no touch freight" is a kind of driving, not a driver with no freight.
    expect(found('driver no touch freight', ['No Touch Freight Driver', 'Driver'])).toEqual(['No Touch Freight Driver']);
  });

  it('“near me” is not looked for in the listings', () => {
    expect(found('warehouse jobs near me', ['Warehouse Associate', 'Medical Warehouse Lead', 'Merchandiser']).sort()).toEqual(['Medical Warehouse Lead', 'Warehouse Associate']);
    expect(readNearMe('part time warehouse jobs near me', [])).toEqual({ q: 'warehouse', kinds: ['part'] });
    expect(readNearMe('jobs near me', [])).toEqual({ q: '' });
    expect(readNearMe('nurse near Media, PA', [])).toBeNull();
  });

  it('package handlers and hotel front desks have their own titles', () => {
    expect(found('package handler', ['Parcel Sorter', 'Material Handler', 'Package Designer'])).toHaveLength(2);
    const f = { ...DEFAULT_FILTERS, q: 'hotel front desk' };
    expect(matches(job('Front Desk Agent', { field: 'hospitality' }), f, TODAY)).toBe(true);
    expect(matches(job('Dental Front Desk', { field: 'healthcare' }), f, TODAY)).toBe(false);
  });

  it('Spanish words find the English postings, and the words between them are not looked for', () => {
    const titles = ['Cashier', 'Janitor', 'House Cleaner', 'Registered Nurse', 'CDL Truck Driver', 'Software Engineer'];
    expect(found('cajera', titles)).toEqual(['Cashier']);
    expect(found('trabajo de limpieza', titles).sort()).toEqual(['House Cleaner', 'Janitor']);
    expect(found('Enfermería', titles)).toEqual(['Registered Nurse']);
    expect(found('chofer de camión en Dallas', titles)).toEqual(['CDL Truck Driver']);
    // A posting written in Spanish is found by its own words.
    expect(found('cajero', ['Cajero bilingüe', 'Cook'])).toEqual(['Cajero bilingüe']);
  });

  it('Spanish sentences become filters', () => {
    const at = ['Dallas, TX', 'Houston, TX'];
    expect(readPlain('trabajo de limpieza medio tiempo en Dallas', at)).toEqual({ q: 'limpieza', kinds: ['part'], places: ['Dallas, TX'] });
    expect(readPlain('cajero sin experiencia', at)).toEqual({ q: 'cajero', noExperience: true });
    expect(readPlain('chofer cerca de Houston', at)).toEqual({ q: 'chofer', places: ['Houston, TX'], within: 25 });
    expect(readPlain('empleos desde casa', at)).toEqual({ q: '', workplaces: ['remote'] });
    // English that happens to share a word is left alone.
    expect(readPlain('la nurse', at)).toBeNull();
    expect(readPlain('conductor', at)).toBeNull();
  });

  it('"high paying" offers a pay filter the person can change', () => {
    expect(readPlain('high paying sales jobs', [])).toMatchObject({ payMin: 100_000 });
  });
});
