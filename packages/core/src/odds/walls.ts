import { classifyLines } from '../ranking/sections.ts';
import { findBlockers, type BlockerKind } from '../ranking/blockers.ts';
import { quote } from './text.ts';
import type { OddsJob, OddsProfile, ScoreContext, Wall } from './types.ts';

/** The employer's own words that the posting is not an open job. */
const NOT_HIRING =
  /\b(not an? active (role|position|opening|vacancy)|pipeline[- ]posting|talent pool listing|(not|isn['’]?t) (actively|currently) (hiring|recruiting)(?! (candidates|applicants|people|individuals|anyone|from|based|outside|in\b))|no (current|active) (opening|vacanc(y|ies)))\b/i;

const hourlyToYearly = 2080;

/**
 * Things that are not a matter of degree: the person cannot take the job, or the job is not open. A wall
 * removes the job from the list and says why in words; it never becomes a low score.
 */
export function wallsFor(job: OddsJob, profile: OddsProfile, ctx: ScoreContext): Wall[] {
  const walls: Wall[] = [];
  const add = (id: Wall['id'], text: string) => walls.push({ id, text });

  if (!ctx.titleFits(job.title, job.description)) add('title', `"${quote(job.title, 80)}" is not one of the roles you are looking for`);

  const titleWords = new Set(job.title.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean));
  const avoided = profile.avoidTitleWords?.find((w) => titleWords.has(w.toLowerCase()));
  if (avoided) add('title', `The title has "${quote(avoided, 30)}", a word you asked to avoid`);

  const hiring = job.description.match(NOT_HIRING);
  if (hiring) {
    const at = hiring.index ?? 0;
    add('not-hiring', `The posting says it is not an open job: "${quote(job.description.slice(Math.max(0, at - 40), at + 100))}"`);
  }

  const forgiven: Record<BlockerKind, boolean> = {
    degree: profile.hasDegree,
    clearance: profile.canObtainClearance,
    citizenship: profile.usCitizen,
    sponsorship: false,
    suspicious: true,
  };
  for (const b of findBlockers(classifyLines(job.description), { requiresSponsorship: profile.needsSponsorship })) {
    if (b.kind === 'suspicious' || forgiven[b.kind]) continue; // suspicious wording is scored, not a wall
    add(b.kind, `${LABEL[b.kind]}${b.residentsToo ? ' or a green card' : ''}: "${quote(b.evidence)}"`);
  }

  if (job.country === 'intl') add('location', 'Outside the US');
  // Found in the first dry run: "Wroclaw", "Sofia, Bulgaria" and "Sherwood Park, Alberta" come through as country "unknown".
  else if (job.country === 'unknown' && job.states.length === 0 && job.workplace !== 'remote') add('location', `Can't confirm "${quote(job.locations[0] ?? 'no location', 60)}" is in the US`);
  else if (job.workplace === 'remote') {
    if (!profile.remoteOk) add('location', 'Remote, and you are not looking for remote work');
  } else if (!profile.willRelocate && !job.states.some((s) => profile.states.includes(s))) {
    add('location', `Onsite or hybrid in ${job.locations[0] ? quote(job.locations[0], 60) : 'an unknown place'}, outside where you can work`);
  }

  if (profile.minPayUsd !== undefined && job.pay) {
    const yearlyMax = job.pay.period === 'hour' ? job.pay.max * hourlyToYearly : job.pay.max;
    if (yearlyMax < profile.minPayUsd) add('pay', `States pay up to $${Math.round(yearlyMax).toLocaleString('en-US')} a year, below your minimum of $${profile.minPayUsd.toLocaleString('en-US')}`);
  }
  return walls;
}

const LABEL: Record<BlockerKind, string> = {
  degree: 'Requires a degree you do not have',
  clearance: 'Requires a security clearance you cannot get',
  citizenship: 'Requires US citizenship',
  sponsorship: 'Will not sponsor a visa',
  suspicious: 'Suspicious',
};
