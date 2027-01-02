import { stateCode } from '../config/states.ts';

/**
 * What forms ask about each past job and school that a resume doesn't say: the employer's phone and street, why they
 * left, whether they graduated. The person types it once; it is kept with that one job or school and never used for
 * another. Pay, supervisors and references are never kept.
 */
export type PastKind = 'job' | 'school';
export interface Past {
  kind: PastKind;
  /** The job ("QA Analyst, Acme") or school it is about, as the form showed it. */
  name: string;
  detail: string;
}

const PLACE: Array<[string, string, RegExp]> = [
  ['street2', 'Address line 2', /^(street )?address( line)? ?(2|two)$/i],
  ['street', 'Street address', /^((street|mailing) )?address( line)?( ?(1|one))?$|^street$/i],
  ['city', 'City', /^(city|town)$/i],
  ['county', 'County', /^county$/i],
  ['state', 'State', /^state( ?\/ ?province)?$/i],
  ['zip', 'ZIP code', /^(zip|postal)( ?code)?( ?\/ ?(zip|postal)( ?code)?)?$/i],
  ['country', 'Country', /^country$/i],
];
const DETAILS: Record<PastKind, Array<[string, string, RegExp]>> = {
  job: [
    ['phone', 'Employer’s phone', /^(tele)?phone( number)?$/i],
    ['website', 'Employer’s website', /^(web ?site|url)( (url|address))?$/i],
    ['leaving', 'Reason for leaving', /^(your )?reasons? (for|of) (leaving|separation)$|^why did you leave\b.{0,20}$/i],
    ['contact', 'May we contact', /^(may|can) we contact\b(?!.*\b(you|text|sms)\b).{0,40}$/i],
    ...PLACE,
  ],
  school: [
    ['school', 'School', /^((name of )?(school|university|college|institution)|(school|university|college|institution) name)$/i],
    ['discipline', 'Area of study', /^(discipline|major|(field|area|course) of study|concentration)$/i],
    ['degree', 'Degree', /^degree( (type|earned|obtained|received))?$|^type of degree$/i],
    ['kind', 'School type', /^(school|institution) type$|^type of (school|institution)$/i],
    ['graduated', 'Graduated', /^(did|have) you graduated?$|^graduated$/i],
    ...PLACE,
  ],
};
/** "Company Phone Number", "School City": whose it is goes without saying inside its own boxes. */
const WHOSE = /^(the )?(company|employer|work|job|school)(['’]s)? (?=(street|address|city|town|county|state|zip|postal|country|phone|telephone|web|url))/i;
const plain = (label: string) => label.replace(/\((optional|required)\)/gi, ' ').replace(/[?:*\s]+$/, '').replace(/\s+/g, ' ').trim();

/** Which detail of a past job or school a box asks for. */
export function pastDetail(kind: PastKind, label: string): string | null {
  const l = plain(label).replace(WHOSE, '');
  return DETAILS[kind].find(([, , re]) => re.test(l))?.[0] ?? null;
}
/** How a kept detail is listed: "Reason for leaving (QA Analyst, Acme)". */
export const pastLabel = (p: Past): string => `${DETAILS[p.kind].find(([d]) => d === p.detail)?.[1] ?? p.detail} (${p.name})`;
export const isPast = (p: unknown): p is Past => {
  const x = p as Past | null;
  return !!x && typeof x === 'object' && (x.kind === 'job' || x.kind === 'school') && typeof x.name === 'string' && x.name.trim() !== '' && x.name.length <= 300 && DETAILS[x.kind].some(([d]) => d === x.detail);
};

/** Facts of one school. Kept without the school, one school's degree would be put beside another's name. */
export const isSchoolFact = (label: string): boolean => ['school', 'discipline', 'degree', 'kind', 'graduated'].includes(pastDetail('school', label) ?? '');

/** A browser's own autofill puts the state in a "County" box: "MT" is no county. ("Washington" and others are both.) */
export const stateAsCounty = (label: string, value: string): boolean => /^county\b/i.test(plain(label)) && /^[a-z]{2}$/i.test(value.trim()) && stateCode(value.trim()) !== '';
