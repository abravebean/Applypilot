import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';
import type { z } from 'zod';
import { AnswersSchema, MasterResumeSchema, ProfileSchema, RulesSchema, TargetsSchema } from '@applypilot/core/config/schema.ts';
import type { BotConfig } from '@applypilot/core/config/types.ts';

/**
 * A person's profile: a folder with profile.yaml, targets.yaml, rules.yaml, answers.yaml and their master resume
 * (the same five documents core's setup produces). Real people's folders live outside the repo or under the
 * gitignored profiles/; only profiles/example (fictional) is committed.
 */
export class ProfileError extends Error {
  override name = 'ProfileError';
}

function readYaml<S extends z.ZodType>(file: string, schema: S): z.infer<S> {
  if (!existsSync(file)) throw new ProfileError(`Missing profile file: ${file}`);
  const result = schema.safeParse(parse(readFileSync(file, 'utf8')));
  if (!result.success) {
    throw new ProfileError(`Invalid ${file}:\n${result.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n')}`);
  }
  return result.data;
}

/** `dirOrName`: a folder path, or a name under ./profiles (e.g. "example"). */
export function loadProfile(dirOrName: string, root = process.cwd()): BotConfig {
  const dir = /^[a-z0-9-]+$/.test(dirOrName) && !existsSync(dirOrName) ? join(root, 'profiles', dirOrName) : dirOrName;
  const profileDir = resolve(dir);
  const profile = readYaml(join(profileDir, 'profile.yaml'), ProfileSchema);
  return {
    profileDir,
    profile,
    targets: readYaml(join(profileDir, 'targets.yaml'), TargetsSchema),
    rules: readYaml(join(profileDir, 'rules.yaml'), RulesSchema),
    answers: readYaml(join(profileDir, 'answers.yaml'), AnswersSchema),
    master: readYaml(join(profileDir, profile.master_resume), MasterResumeSchema),
  };
}

/** Who is applying, as employers tell applicants apart: their email (the profile id if there is none). */
export const applicantOf = (config: BotConfig) => config.profile.contact.email || config.profile.id;
