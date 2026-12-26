/**
 * The few things the phone's Fill bookmark needs that a resume doesn't say for sure: the person's name in two parts,
 * their city and state, and whether they may work in the US. Typed on /phone/, kept in this browser. Everything
 * else is left unset, so those questions on a form go to the person instead of a default.
 */
import { stateCode } from '@applypilot/core/config/states.ts';
import { namePartsOf } from '@applypilot/core/onboard/name-parts.ts';
import { remember } from '@applypilot/core/apply/remembered.ts';
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { configFromSetup } from '@applypilot/core/onboard/setup.ts';
import type { SavedAnswer } from '../answers.ts';
import type { PhoneData } from './link.ts';

export interface PhoneSetup {
  first: string;
  last: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  /** May work in the US, and will need a visa sponsored. Null: not answered yet. */
  authorized: boolean | null;
  sponsorship: boolean | null;
}

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const yesNo = (v: unknown) => (typeof v === 'boolean' ? v : null);

/** What was stored, checked; anything missing is empty. */
export function readPhoneSetup(raw: unknown): PhoneSetup {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { first: text(r['first']), last: text(r['last']), email: text(r['email']), phone: text(r['phone']), city: text(r['city']), state: text(r['state'], 2).toUpperCase(), authorized: yesNo(r['authorized']), sponsorship: yesNo(r['sponsorship']) };
}

/** A first guess from the resume's contact lines, for the person to correct. Never saved until they press the button. */
export function fromResume(contact: MasterResume['contact'] | undefined, saved: PhoneSetup): PhoneSetup {
  if (!contact) return saved;
  const named = namePartsOf(contact.name);
  const [city = '', region = ''] = contact.location.split(/,\s*/);
  const state = stateCode(region);
  return {
    ...saved,
    first: saved.first || [named.first, named.middle].filter(Boolean).join(' '),
    last: saved.last || named.last,
    email: saved.email || contact.email,
    phone: saved.phone || contact.phone,
    city: saved.city || (state ? city.trim() : ''),
    state: saved.state || state,
  };
}

/** What is still missing, in the page's words. Empty: the bookmark can be made. */
export function missing(s: PhoneSetup): string[] {
  const out: string[] = [];
  if (!s.first) out.push('first name');
  if (!s.last) out.push('last name');
  if (!/^\S+@\S+\.\S+$/.test(s.email)) out.push('email');
  if (!s.phone) out.push('phone');
  if (!s.city) out.push('city');
  if (!/^[A-Z]{2}$/.test(s.state)) out.push('state (two letters)');
  if (s.authorized === null) out.push('whether you can work in the US');
  if (s.sponsorship === null) out.push('whether you need sponsorship');
  return out;
}

/** No resume saved: only the contact lines, and a summary slot marked not theirs, which nothing reads. */
const EMPTY = (s: PhoneSetup): MasterResume => ({ contact: { name: `${s.first} ${s.last}`, location: `${s.city}, ${s.state}`, phone: s.phone, email: s.email }, summaries: [{ id: 'none', approved: false, text: '' }], experience: [], projects: [], skills: [], education: [], certifications: [] }) as unknown as MasterResume;

/** What goes into the bookmark. Throws when the details don't make a valid setup. */
export function phoneData(s: PhoneSetup, master: MasterResume | undefined, answers: readonly SavedAnswer[], years = 0, now = new Date()): PhoneData {
  const resume = master ?? EMPTY(s);
  const titles = [...new Set(resume.experience.map((e) => e.title).filter(Boolean))].slice(0, 10);
  const config = configFromSetup({
    id: 'me',
    managedBy: null,
    authorization: null,
    contact: { firstName: s.first, lastName: s.last, email: s.email, phone: s.phone, ...(resume.contact.linkedin ? { linkedin: resume.contact.linkedin } : {}), ...(resume.contact.github ? { github: resume.contact.github } : {}) },
    location: { city: s.city, state: s.state },
    experienceYears: Math.max(0, Math.min(60, Math.round(years))),
    master: resume,
    targets: { titles: titles.length ? titles : ['Any job'], nearbyCities: [], remoteUs: false, industries: [], qaPreset: false, employers: [] },
    // Only what they said here. Privacy boxes, pay, notice and the rest stay theirs to answer on the form.
    answers: { authorizedToWorkInUs: s.authorized === true, requiresSponsorship: s.sponsorship === true, salaryUsd: null, arrangements: [], consentDataProcessing: false },
  });
  return {
    v: 1,
    config: { profile: config.profile, master: config.master, answers: config.answers, targets: { role_family: config.targets.role_family } },
    remembered: remember({}, answers.map((a) => ({ label: a.q, value: a.a })), now),
  };
}
