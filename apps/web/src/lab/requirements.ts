import type { classifyLines } from '@applypilot/core/ranking/sections.ts';
import type { Requirement } from './matrix.ts';

const REQ_WEIGHT = { required: 1, other: 0.6, preferred: 0.4 } as const;

/** Lines about what the employer offers (pay, benefits, equal-opportunity notes), which no resume line answers. */
const NOT_ASKED = /^\W*(salary|pay|compensation|base pay|wage|benefits?|perks|we offer|equal opportunity|eeo)\b|\$\s?\d[\d,]*(\.\d+)?\s*(k\b)?\s*(-|–|to)\s*\$/i;
/** Asked of the person on the form or checked as a wall, not shown by a resume line: work authorization, visas, checks. */
const FORM_ONLY = /\b(authori[sz]ed to work|work authori[sz]ation|right to work|sponsorship|visa|background check|drug (test|screen)|citizenship|u\.?s\.? citizen|security clearance|clearance required|willing(ness)? to relocate|reliable transportation|hybrid\b.{0,20}\b(schedule|role|days?)|\d days a week)\b/i;

/** The posting's lines that ask for something, strongest first (at most 30). */
export function requirementsOf(lines: ReturnType<typeof classifyLines>): Requirement[] {
  // Short loose lines outside a requirements section (the title, "We build pipelines.") and lines about the company
  // ("We are hiring…", "Our team…") are not asks; duties stay (bulleted or a full sentence). Without requirement
  // sections, every line is kept.
  const sectioned = lines.filter((l) => l.context === 'required' || l.context === 'preferred').length >= 2;
  return lines
    .filter((l): l is typeof l & { context: Requirement['context'] } => l.context !== 'ignore' && (!sectioned || l.context !== 'other' || ((/^[-•*·]/.test(l.text) || l.text.split(/\s+/).length >= 6) && !/^\W*(we|we're|our|join|about|at [A-Z]\w*,)\b/i.test(l.text))) && l.text.split(/\s+/).length >= 2 && !NOT_ASKED.test(l.text) && !FORM_ONLY.test(l.text))
    .filter((l) => !(sectioned && l.context === 'other') && !/\?\s*$/.test(l.text) && !/\b(please apply|apply (even|anyway)|don.t meet|not a problem)\b/i.test(l.text))
    .map((l) => ({ text: l.text.replace(/^[-•*·]\s*/, ''), weight: REQ_WEIGHT[l.context], context: l.context }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 30);
}

/**
 * A posting pasted as prose ("Requirements: 5+ years of Python. Must have built pipelines.") put into lines the way a
 * recruiter reads it: section headings on their own line, long paragraphs split into sentences. Words are unchanged.
 */
const HEADINGS = /[ \t]*\b(minimum qualifications|preferred qualifications|basic qualifications|qualifications|requirements|nice to have|bonus points|responsibilities|what you(?:'|’)ll do|what you(?:'|’)ll need|what we(?:'|’)re looking for|about you|you have)[ \t]*:[ \t]*/gi;
export function linesOf(text: string): string {
  return text
    .replace(HEADINGS, '\n$1:\n')
    .split('\n')
    .flatMap((l) => l.split(/(?<=[.!?;])\s+(?=[A-Z0-9(])/))
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}
