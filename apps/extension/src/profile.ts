import { z } from 'zod';
import { configFromSetup } from '@applypilot/core/onboard/setup.ts';
import { MasterResumeSchema, type Employer } from '@applypilot/core/config/schema.ts';
import type { BotConfig } from '@applypilot/core/config/types.ts';
import { asEmployer, verifyCatalogEntry, type CatalogEntry } from '@applypilot/core/discovery/catalog.ts';
import type { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { isWorkdaySite, parseWorkdayUrl, type WorkdaySite } from '@applypilot/core/discovery/sources/workday.ts';
import { KEYS, type KV, type Setup } from './store.ts';

/**
 * The person's setup as the app's forms collect it, validated before it is saved. What only the person can
 * say (work authorization, sponsorship, salary, relocation, consent) comes from these answers, never from the
 * resume; EEO questions are always declined (see core's setupToFiles).
 */
const text = z.string().trim().min(1).max(200);
const companyName = z.string().trim().min(1, 'Type the company name').max(120);
const EmployerInput = z.union([
  z.object({ name: companyName, ats: z.enum(['greenhouse', 'lever', 'ashby']), board: z.string().regex(/^[a-z0-9][a-z0-9-]{1,80}$/) }),
  // A Workday career site the person named; read from their own browser (core sources/workday.ts).
  z.object({ name: companyName, ats: z.literal('workday'), workday: z.custom<WorkdaySite>(isWorkdaySite, 'not a Workday career site') }),
]);

export const SetupSchema = z.object({
  timezone: z.string().max(64).optional(),
  contact: z.object({
    firstName: text,
    lastName: text,
    email: z.string().trim().email(),
    phone: text,
    linkedin: z.string().trim().max(200).optional(),
    github: z.string().trim().max(200).optional(),
  }),
  location: z.object({ city: text, state: z.string().trim().regex(/^[A-Za-z]{2}$/, 'two-letter state') }),
  experienceYears: z.number().min(0).max(60),
  master: MasterResumeSchema,
  targets: z.object({
    titles: z.array(text).min(1).max(10),
    nearbyCities: z.array(text).max(20),
    remoteUs: z.boolean(),
    industries: z.array(text).max(20),
    qaPreset: z.boolean().default(false),
    employers: z.array(EmployerInput).max(50).default([]),
  }),
  answers: z.object({
    authorizedToWorkInUs: z.boolean(),
    requiresSponsorship: z.boolean(),
    salaryUsd: z.number().int().positive().max(10_000_000).nullable(),
    noticeWeeks: z.number().int().min(0).max(26),
    willingToRelocate: z.boolean(),
    arrangements: z.array(z.enum(['remote', 'hybrid', 'onsite'])).max(3),
    over18: z.boolean(),
    backgroundCheckOk: z.boolean(),
    consentDataProcessing: z.boolean(),
  }),
});

/** The person's whole config as the core rules expect it, built from their setup. */
export function toConfig(setup: Setup): BotConfig {
  return configFromSetup({ ...setup, id: 'me', managedBy: null, authorization: null });
}

export async function getSetup(kv: KV): Promise<Setup | null> {
  return (await kv.get<Setup>(KEYS.setup)) ?? null;
}

/** Validates and saves the setup; throws with plain messages when something is missing. */
export async function saveSetup(kv: KV, input: unknown): Promise<Setup> {
  const parsed = SetupSchema.safeParse(input);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).slice(0, 4).join('; '));
  const setup = parsed.data as Setup;
  if (!setup.master.summaries.some((s) => s.approved && s.text.trim())) throw new Error('Add a summary for the top of your resume');
  toConfig(setup); // must build a valid config, or nothing is saved
  await kv.set(KEYS.setup, setup);
  return setup;
}

export async function getConfig(kv: KV): Promise<BotConfig | null> {
  const s = await getSetup(kv);
  return s ? toConfig(s) : null;
}

export async function setEmployers(kv: KV, employers: Employer[]): Promise<Setup> {
  const s = await getSetup(kv);
  if (!s) throw new Error('Set up your profile first');
  const list = z.array(EmployerInput).max(50).parse(employers);
  const next = { ...s, targets: { ...s.targets, employers: list } };
  await kv.set(KEYS.setup, next);
  return next;
}

/** Adds a company's Workday career site from a link to it (any page of the site); the same site twice is kept once. */
export async function addWorkdaySite(kv: KV, name: string, link: string): Promise<Setup> {
  const s = await getSetup(kv);
  if (!s) throw new Error('Set up your profile first');
  const workday = parseWorkdayUrl(link);
  if (!workday) throw new Error('That link isn’t a Workday career site (it looks like https://company.wd5.myworkdayjobs.com/Careers)');
  const clean = companyName.safeParse(name);
  if (!clean.success) throw new Error('Type the company name');
  if (s.targets.employers.some((e) => e.ats === 'workday' && e.workday?.host === workday.host && e.workday.site.toLowerCase() === workday.site.toLowerCase())) return s;
  return setEmployers(kv, [...s.targets.employers, { name: clean.data, ats: 'workday', workday }]);
}

/**
 * Adds companies picked from the built-in list after re-checking each one's board live; entries whose board
 * moved, closed or now belongs to someone else are skipped and reported, never guessed.
 */
export async function addCatalogCompanies(kv: KV, entries: readonly CatalogEntry[], http: PoliteHttp): Promise<{ added: string[]; skipped: string[]; unsure: string[] }> {
  const s = await getSetup(kv);
  if (!s) throw new Error('Set up your profile first');
  const out = { added: [] as string[], skipped: [] as string[], unsure: [] as string[] };
  const have = [...s.targets.employers];
  for (const c of entries) {
    if (have.some((e) => e.ats === c.ats && e.board === c.board)) continue;
    const ok = await verifyCatalogEntry(c, http);
    if (ok) {
      have.push(asEmployer(c));
      out.added.push(c.name);
    } else (ok === false ? out.skipped : out.unsure).push(c.name);
  }
  await setEmployers(kv, have);
  return out;
}
