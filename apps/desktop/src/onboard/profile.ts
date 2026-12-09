import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stringify } from 'yaml';
import { loadConfig, type BotConfig } from '../config/load.ts';

export type { PersonSetup } from '@applypilot/core/onboard/setup.ts';
export { setupToFiles } from '@applypilot/core/onboard/setup.ts';
import { setupToFiles, type PersonSetup } from '@applypilot/core/onboard/setup.ts';

export function profileIdFor(name: string, taken: string[]): string {
  const base =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '') // accents: "José" → "jose"
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'person';
  let id = base;
  for (let i = 2; taken.includes(id) || id === 'example' || id === 'me'; i++) id = `${base}-${i}`;
  return id;
}

export function listProfileIds(root = process.cwd()): string[] {
  const dir = join(root, 'profiles');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, 'profile.yaml')))
    .map((d) => d.name)
    .sort();
}

/** Writes profiles/<id>/ and loads it back through the normal validated loader. Refuses to overwrite. */
export function writeProfile(s: PersonSetup, root = process.cwd(), opts: { own?: boolean } = {}): BotConfig {
  // Your own profile is always "me" and has no manager; everyone else gets a name-based id and a manager.
  if (opts.own ? s.id !== 'me' || s.managedBy !== null : !/^[a-z0-9-]+$/.test(s.id) || s.id === 'me' || s.id === 'example' || !s.managedBy) {
    throw new Error(`Invalid profile id "${s.id}"`);
  }
  const dir = join(root, 'profiles', s.id);
  if (existsSync(dir)) throw new Error(`profiles/${s.id} already exists`);
  mkdirSync(dir, { recursive: true });
  try {
    for (const [file, data] of Object.entries(setupToFiles(s))) {
      writeFileSync(join(dir, file), `# Created by ${opts.own ? 'ApplyPilot setup' : `the dashboard's "Add a person" setup`}. Edit freely.\n${stringify(data)}`, { mode: 0o600 });
    }
    return loadConfig(s.id, root);
  } catch (err) {
    rmSync(dir, { recursive: true, force: true }); // never leave a half-written profile behind
    throw err;
  }
}

export interface Readiness {
  /** Real submissions are allowed. */
  canSubmit: boolean;
  /** Everything a person must still do, in plain words. */
  missing: string[];
}

/** What stands between this profile and real applications. Your own profile only needs a valid resume. */
export function readiness(config: BotConfig): Readiness {
  const missing: string[] = [];
  const p = config.profile;
  if (p.managed_by && !p.authorization) missing.push(`${p.display_name}'s permission to apply on their behalf`);
  if (!config.master.summaries.some((x) => x.approved && x.text.trim())) missing.push('a summary for the top of the resume');
  if (!config.master.experience.length) missing.push('at least one role with bullet points');
  return { canSubmit: missing.length === 0, missing };
}

export class NotAuthorizedError extends Error {}

/** Real submissions (bot or assisted) for someone else need their recorded permission. Dry runs never do. */
export function assertMaySubmit(config: BotConfig): void {
  const p = config.profile;
  if (p.managed_by && !p.authorization) {
    throw new NotAuthorizedError(
      `${p.display_name} has not given permission to apply on their behalf yet. Record it in the dashboard (People → ${p.display_name}) first; dry runs work without it.`,
    );
  }
}
