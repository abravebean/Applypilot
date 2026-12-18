/**
 * Keeps a saved matching profile in step with the skill dictionary. A profile holds the skills that were found
 * on the person's resume when they saved it; when the dictionary later learns new ones (nursing licenses, CDL
 * classes, office and trade skills), the saved resume is read again for those, in this browser.
 *
 * Only ever adds a skill the saved resume itself names, and only a skill the dictionary did not know when the
 * profile was saved: one the person removed from their list on purpose stays removed.
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { currentSkillNames, findSkills, resumeSkillDefs, SKILL_KIND, SKILLS, SKILLS_VERSION } from '@applypilot/core/ranking/skills.ts';
import type { MatchProfile } from './match.ts';

/** A profile as stored: `dict` is the dictionary version its skills were read with (none before version 2). */
export type StoredProfile = MatchProfile & { dict?: number };

export const stampProfile = (p: MatchProfile): StoredProfile => ({ ...p, dict: SKILLS_VERSION });

/**
 * The skills the dictionary already knew at version 1: the hand-written patterns, less the two added with
 * version 2. A later version that adds skills lists them the same way, so a profile saved in between picks up
 * only what is new to it.
 */
const KNOWN_AT_V1 = new Set(SKILLS.map((s) => s.name).filter((name) => name !== 'r' && name !== 'dbt'));

const resumeText = (m: MasterResume) =>
  [
    ...m.summaries.map((s) => s.text),
    ...m.skills.flatMap((g) => g.items),
    ...m.experience.flatMap((e) => [e.title, ...e.bullets.map((b) => b.text)]),
    ...m.projects.flatMap((p) => p.bullets.map((b) => b.text)),
    ...m.certifications,
  ].join('\n');

/**
 * The same profile when it is current, otherwise a new one read with today's dictionary. `resume` is asked for
 * only when a refresh is needed; without a saved resume the profile's own job titles and skill lines are read.
 */
export function refreshProfile(p: StoredProfile, resume: () => { master: MasterResume } | null): StoredProfile {
  if (p.dict === SKILLS_VERSION) return p;
  // Their own "registered nurse" or "epic ehr" is now a skill the dictionary knows: use its name for it.
  const skills = currentSkillNames(p.skills);
  // The saved resume when there is one; otherwise the profile's own lines (the resume's job titles and skills).
  const master = resume()?.master;
  const text = master ? resumeText(master) : [...p.titles, ...p.skillItems].join('\n');
  for (const name of findSkills(text, resumeSkillDefs(p.skillItems))) {
    if (SKILL_KIND.has(name) && !KNOWN_AT_V1.has(name)) skills.add(name);
  }
  return { ...p, skills: [...skills].sort(), dict: SKILLS_VERSION };
}
