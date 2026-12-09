import type { Answers, MasterResume, Profile, Rules, Targets } from './schema.ts';

/** Everything the rules need about one person. The app layer loads it from wherever it keeps profiles. */
export interface BotConfig {
  profileDir: string;
  profile: Profile;
  targets: Targets;
  rules: Rules;
  answers: Answers;
  master: MasterResume;
}
