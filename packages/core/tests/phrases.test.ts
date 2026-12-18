import { describe, expect, it } from 'vitest';
import { PhraseIndex } from '../src/ranking/phrases.ts';

const index = new PhraseIndex([
  { name: 'bls', spellings: ['bls', 'basic life support'] },
  { name: 'rn', spellings: ['rn', 'registered nurse'] },
  { name: 'epic', spellings: ['Epic', 'epic emr'] },
  { name: 'forklift', spellings: ['forklift'] },
  { name: 'med-surg', spellings: ['med-surg'] },
  { name: 'cdl', spellings: ["commercial driver's license"] },
  { name: "driver's license", spellings: ["driver's license", 'driver license'] },
  { name: 'warehouse', spellings: ['warehouse'] },
  { name: 'data warehouse', spellings: ['data warehouse'] },
  { name: 'accounts payable', spellings: ['ap/ar'] },
  { name: 'accounts receivable', spellings: ['ap/ar'] },
  { name: 'safe', spellings: ['SAFe'] },
  { name: 'next.js', spellings: ['next.js'] },
  { name: 'workplace safety', spellings: ['health and safety'] },
  { name: 'c++', spellings: ['c++'] },
  { name: 'pivot tables', spellings: ['pivot table'] },
  { name: 'therapy', spellings: ['therapy'] },
]);
const names = (text: string) => index.find(text).map((h) => h.name);

describe('PhraseIndex', () => {
  it('finds whole words in a row, in any capitalisation', () => {
    expect(names('Current Basic Life Support card')).toEqual(['bls']);
    expect(names('BLS, ACLS')).toEqual(['bls']);
    expect(names('troubleshooting')).toEqual([]); // "bls" inside a word is not BLS
  });

  it('reads hyphens and slashes as spaces', () => {
    expect(names('Med/Surg floor')).toEqual(['med-surg']);
    expect(names('med surg unit')).toEqual(['med-surg']);
  });

  it('never runs a phrase across a comma, a bracket, a sentence or a line', () => {
    expect(names('Registered, Nurse')).toEqual([]);
    expect(names('We need a registered. Nurse wanted')).toEqual([]);
    expect(names('basic life\nsupport')).toEqual([]);
    expect(names('Registered Nurse (RN)')).toEqual(['rn', 'rn']);
  });

  it('accepts a plural on the last word only', () => {
    expect(names('Forklifts and pallet jacks')).toEqual(['forklift']);
    expect(names('pivot tables')).toEqual(['pivot tables']);
    expect(names('RNs wanted')).toEqual(['rn']);
    expect(names('physical therapies')).toEqual(['therapy']);
  });

  it('a spelling with capitals needs them; all-capitals text still counts', () => {
    expect(names('Charting in Epic')).toEqual(['epic']);
    expect(names('EPIC experience')).toEqual(['epic']);
    expect(names('an epic launch')).toEqual([]);
    expect(names('Epics and user stories')).toEqual([]); // a capitalised word takes no plural
    expect(names('SAFe certified')).toEqual(['safe']);
    expect(names('a SAFE place to work')).toEqual([]); // a mixed-case name is matched only as written
    expect(names('epic EMR')).toEqual(['epic']); // a plain spelling is matched in any capitalisation
  });

  it('needs no apostrophe', () => {
    expect(names('valid drivers license')).toEqual(["driver's license"]);
    expect(names('valid driver’s license')).toEqual(["driver's license"]);
  });

  it('a longer spelling wins over a shorter one inside it', () => {
    expect(names('data warehouse design')).toEqual(['data warehouse']);
    expect(names("Commercial Driver's License required")).toEqual(['cdl']);
    expect(names('warehouse work')).toEqual(['warehouse']);
  });

  it('one spelling can name two skills', () => {
    expect(names('AP/AR experience').sort()).toEqual(['accounts payable', 'accounts receivable']);
  });

  it('keeps dots, plus signs and "&" that belong to a word', () => {
    expect(names('Next.js and C++.')).toEqual(['next.js', 'c++']);
    expect(names('Health & Safety lead')).toEqual(['workplace safety']);
  });

  it('splits two sentences that lost their space, but not a dotted name', () => {
    expect(names('5 years of experience.Forklift license')).toEqual(['forklift']);
    expect(names('Next.JS apps')).toEqual(['next.js']);
  });

  it('says where each spelling sits', () => {
    const text = 'Active Registered Nurse license';
    const [hit] = index.find(text);
    expect(text.slice(hit!.start, hit!.end)).toBe('Registered Nurse');
  });
});
