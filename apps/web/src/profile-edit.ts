/**
 * Keeps the matching profile in step with the resume when the person changes it. Its own file so the jobs list,
 * which only reads the profile, doesn't load it.
 */
import type { MasterResume } from '@applypilot/core/config/schema.ts';
import { yearsOfExperience } from '@applypilot/core/onboard/years.ts';
import { profileFromMaster, searchTitle, type MatchProfile } from './match.ts';

/**
 * The matching profile after the person changes their resume (the edit form, or a keyword line added on a job
 * page). Skills follow the new text and years move by what the edit changed. What they chose by hand on the review
 * screen is kept: titles they want (and ones they took off), skills they added or took off, a corrected number of
 * years, states and remote.
 */
export function profileAfterEdit(prev: MatchProfile, before: MasterResume, after: MasterResume, now = new Date()): MatchProfile {
  const was = profileFromMaster(before, yearsOfExperience(before.experience, now));
  const is = profileFromMaster(after, yearsOfExperience(after.experience, now));
  const offByHand = new Set(was.skills.filter((s) => !prev.skills.includes(s)));
  const onByHand = prev.skills.filter((s) => !was.skills.includes(s));
  const itemsOff = new Set(was.skillItems.filter((i) => !prev.skillItems.includes(i)));
  const itemsOn = prev.skillItems.filter((i) => !was.skillItems.includes(i));
  const titles = titlesAfterEdit(prev.titles, before, after);
  const skip = prev.skip?.filter((t) => titles.includes(t));
  return {
    v: 1,
    titles,
    ...(skip?.length ? { skip } : {}),
    skillItems: [...new Set([...is.skillItems.filter((i) => !itemsOff.has(i)), ...itemsOn])],
    skills: [...new Set([...is.skills.filter((s) => !offByHand.has(s)), ...onByHand])].sort(),
    // By the difference, not "the saved number if it still equals the resume's": a profile saved months ago is
    // behind a job still held, and that must not be mistaken for a number corrected by hand.
    years: Math.max(0, Math.min(60, prev.years + is.years - was.years)),
    ...(is.study ? { study: is.study } : {}),
    // The city follows the resume until they type another one.
    ...(prev.near !== undefined && prev.near !== was.near ? { near: prev.near } : is.near ? { near: is.near } : {}),
    states: prev.states,
    remoteOk: prev.remoteOk,
  };
}

const MAX_TITLES = 10;

/**
 * A renamed job keeps its place in the list (and stays out if the person had taken it out), a title only a removed
 * job had goes, and a new job's title is added when there is room, never in place of one they chose: in front for their
 * newest job, after the job above it for an older one, so filling in a job from years ago doesn't lead their matches.
 */
function titlesAfterEdit(titles: string[], before: MasterResume, after: MasterResume): string[] {
  const titled = (m: MasterResume) => new Set(m.experience.map((e) => searchTitle(e.title)).filter(Boolean));
  const [oldTitles, newTitles] = [titled(before), titled(after)];
  // The same job before and after: same employer and start date (its title is what may have changed).
  const byJob = (m: MasterResume) => {
    const out = new Map<string, string[]>();
    for (const e of m.experience) out.set(`${e.company.trim().toLowerCase()}|${e.start}`, [...(out.get(`${e.company.trim().toLowerCase()}|${e.start}`) ?? []), searchTitle(e.title)]);
    return out;
  };
  const now = byJob(after);
  const renamed = new Map<string, string>();
  for (const [job, olds] of byJob(before)) olds.forEach((t, i) => {
    const n = now.get(job)?.[i];
    if (t && n && n !== t && !newTitles.has(t) && !oldTitles.has(n)) renamed.set(t, n);
  });
  const kept = titles.flatMap((t) => (!oldTitles.has(t) || newTitles.has(t) ? [t] : renamed.has(t) ? [renamed.get(t)!] : []));
  const fromRename = new Set(renamed.values());
  const fresh = [...newTitles].filter((t) => !oldTitles.has(t) && !fromRename.has(t) && !kept.includes(t));
  const out = [...new Set(kept)];
  const order = [...newTitles];
  for (const t of fresh.slice(0, Math.max(0, MAX_TITLES - out.length))) {
    const above = order.slice(0, order.indexOf(t)).reverse().find((x) => out.includes(x));
    out.splice(above ? out.indexOf(above) + 1 : 0, 0, t);
  }
  return out;
}
