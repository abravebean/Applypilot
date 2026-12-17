/**
 * Keeps the matching profile in step with the resume when the person changes it. Its own file so the jobs list,
 * which only reads the profile, doesn't load it.
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { yearsOfExperience } from '@applypilot/core/onboard/years.ts';
import { profileFromMaster, type MatchProfile } from './match.ts';

/**
 * The matching profile after the person changes their resume (the edit form, or a keyword line added on a job
 * page). Skills and years follow the new text. What they chose by hand on the review screen is kept: titles they
 * want, skills they added or took off, years they corrected, states and remote.
 */
export function profileAfterEdit(prev: MatchProfile, before: MasterResume, after: MasterResume, now = new Date()): MatchProfile {
  const was = profileFromMaster(before, yearsOfExperience(before.experience, now));
  const is = profileFromMaster(after, yearsOfExperience(after.experience, now));
  const roleTitles = (m: MasterResume) => new Set(m.experience.map((e) => e.title.trim()).filter(Boolean));
  const [oldTitles, newTitles] = [roleTitles(before), roleTitles(after)];
  // A title that was only there because of a job since renamed or removed goes; a new job's title is added in front.
  const kept = prev.titles.filter((t) => !oldTitles.has(t) || newTitles.has(t));
  const titles = [...new Set([...[...newTitles].filter((t) => !oldTitles.has(t)), ...kept])].slice(0, 10);
  const offByHand = new Set(was.skills.filter((s) => !prev.skills.includes(s)));
  const onByHand = prev.skills.filter((s) => !was.skills.includes(s));
  const itemsOff = new Set(was.skillItems.filter((i) => !prev.skillItems.includes(i)));
  const itemsOn = prev.skillItems.filter((i) => !was.skillItems.includes(i));
  return {
    v: 1,
    titles,
    skillItems: [...new Set([...is.skillItems.filter((i) => !itemsOff.has(i)), ...itemsOn])],
    skills: [...new Set([...is.skills.filter((s) => !offByHand.has(s)), ...onByHand])].sort(),
    years: prev.years === was.years ? is.years : prev.years,
    states: prev.states,
    remoteOk: prev.remoteOk,
  };
}
