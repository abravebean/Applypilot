import { classifyLines } from '../ranking/sections.ts';
import { findSkills, type SkillDef } from '../ranking/skills.ts';
import { normalizeOptionalHeadings } from './text.ts';

/** One thing the posting says you need. More than one skill means "any of these" ("Java, Python, or Go"). */
export interface MustHave {
  anyOf: string[];
}

/** "or" between skills, but not "and/or" ("black box and/or automated testing" asks for both ideas, loosely). */
const EITHER = /(?<!and\/)\bor\b/i;

/**
 * The must-haves a posting lists: skills in its requirements section or its title. A line that offers
 * alternatives is one must-have. A skill the posting lists on its own anywhere is always its own must-have.
 */
export function mustHavesOf(title: string, description: string, extra: readonly SkillDef[] = []): MustHave[] {
  const alone = new Set<string>(findSkills(title, extra));
  const groups: string[][] = [];
  for (const line of classifyLines(normalizeOptionalHeadings(description))) {
    if (line.context !== 'required') continue;
    const skills = [...findSkills(line.text, extra)];
    if (skills.length >= 2 && EITHER.test(line.text)) groups.push(skills.sort());
    else for (const s of skills) alone.add(s);
  }
  const seen = new Set<string>();
  const out: MustHave[] = [...alone].sort().map((s) => ({ anyOf: [s] }));
  for (const g of groups) {
    const key = g.join('|');
    if (seen.has(key) || g.some((s) => alone.has(s))) continue; // already required on its own
    seen.add(key);
    out.push({ anyOf: g });
  }
  return out;
}

export const label = (m: MustHave) => (m.anyOf.length === 1 ? m.anyOf[0]! : `any of ${m.anyOf.join('/')}`);
