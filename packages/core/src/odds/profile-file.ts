import { candidateFromConfig } from '../ranking/score.ts';
import { resumeSkillDefs, withImplied, type SkillDef } from '../ranking/skills.ts';
import { titleMatcher } from '../discovery/normalize.ts';
import type { BotConfig } from '../config/types.ts';
import type { OddsProfile, ScoreContext, WarmPath } from './types.ts';

/**
 * A person, as a plain JSON file: what the score needs and nothing else (no name, email or resume lines).
 * `fromConfig` writes one from an existing profile config using the person's own existing settings, so no new
 * answers are guessed: the owner's "degree / clearance / visa blockers" switches already say what they will accept.
 */
export interface OddsProfileFile {
  yearsExperience: number;
  skills: string[];
  states: string[];
  remoteOk: boolean;
  willRelocate: boolean;
  minPayUsd?: number;
  hasDegree: boolean;
  canObtainClearance: boolean;
  usCitizen: boolean;
  needsSponsorship: boolean;
  avoidTitleWords?: string[];
  roleFamily: 'qa' | 'custom';
  targetTerms: string[];
  /** Resume skills the built-in dictionary does not know (non-QA fields), as the person wrote them. */
  extraSkillNames: string[];
  /** Companies (lowercase) where the person has a referral or used to work. Only the person can say. */
  warmPaths?: Record<string, WarmPath>;
}

export function fromConfig(config: BotConfig): OddsProfileFile {
  const candidate = candidateFromConfig(config);
  const metro = config.targets.locations.metro;
  const states = [...new Set([metro.state, config.profile.current_location.state].map((s) => s.toUpperCase()))];
  const b = config.rules.blockers;
  return {
    yearsExperience: config.profile.experience_years,
    skills: [...candidate.skills].sort(),
    states,
    remoteOk: config.targets.locations.remote_us,
    willRelocate: Boolean(config.profile.goals?.relocate_to),
    hasDegree: !b.degree_required_without_equivalent,
    canObtainClearance: !b.security_clearance,
    usCitizen: !b.visa_restriction,
    needsSponsorship: config.answers.work_authorization.requires_sponsorship_now_or_future,
    roleFamily: config.targets.role_family,
    targetTerms: config.targets.search_terms,
    extraSkillNames: config.targets.role_family === 'custom' ? config.master.skills.flatMap((s) => s.items) : [],
  };
}

/** The pieces `scoreJob` takes, from a profile file. */
export function toScoring(file: OddsProfileFile): { profile: OddsProfile; titleFits: ScoreContext['titleFits']; extraSkills: SkillDef[] } {
  const matcher = titleMatcher({ role_family: file.roleFamily, search_terms: file.targetTerms });
  return {
    titleFits: matcher.matches,
    extraSkills: file.roleFamily === 'custom' ? resumeSkillDefs(file.extraSkillNames) : [],
    profile: {
      yearsExperience: file.yearsExperience,
      skills: withImplied(new Set(file.skills)),
      states: file.states,
      remoteOk: file.remoteOk,
      willRelocate: file.willRelocate,
      minPayUsd: file.minPayUsd,
      hasDegree: file.hasDegree,
      canObtainClearance: file.canObtainClearance,
      usCitizen: file.usCitizen,
      needsSponsorship: file.needsSponsorship,
      avoidTitleWords: file.avoidTitleWords,
    },
  };
}
