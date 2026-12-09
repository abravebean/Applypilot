import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

/**
 * App settings the user changes in the app (never by editing files). Stored next to their profile,
 * on their own computer, readable only by them.
 */
export const SettingsSchema = z.object({
  /** The user's own SerpApi key for Google Jobs searches. Optional: company boards work without it. */
  serpApiKey: z.string().trim().min(10).max(200).optional(),
  /** When the user confirmed they looked over their first dry run. Real submissions need this. */
  dryRunReviewedAt: z.string().optional(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export interface SettingsStore {
  read(): Settings;
  update(patch: { serpApiKey?: string | null; dryRunReviewedAt?: string | null }): Settings;
}

export function settingsStore(root: string): SettingsStore {
  const file = join(root, 'settings.json');
  const read = (): Settings => {
    if (!existsSync(file)) return {};
    try {
      const parsed = SettingsSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
      return parsed.success ? parsed.data : {};
    } catch {
      return {}; // a damaged file means default settings, not a crash
    }
  };
  return {
    read,
    update(patch) {
      const next: Record<string, unknown> = { ...read(), ...patch };
      for (const [k, v] of Object.entries(next)) if (v === null || v === '') delete next[k];
      const valid = SettingsSchema.parse(next);
      mkdirSync(root, { recursive: true });
      writeFileSync(file, `${JSON.stringify(valid, null, 2)}\n`, { mode: 0o600 });
      return valid;
    },
  };
}
