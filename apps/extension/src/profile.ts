import { z } from 'zod';
import { configFromSetup, LANGUAGE_LEVELS } from '@applypilot/core/onboard/setup.ts';
import { MasterResumeSchema } from '@applypilot/core/config/schema.ts';
import type { BotConfig } from '@applypilot/core/config/types.ts';
import { isWorkdaySite, type WorkdaySite } from '@applypilot/core/discovery/sources/workday.ts';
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
  location: z.object({ city: text, state: z.string().trim().regex(/^[A-Za-z]{2}$/, 'two-letter state'), street: z.string().trim().max(200).optional(), zip: z.string().trim().max(12).optional() }),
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
    hourlyUsd: z.number().positive().max(10_000).nullable().optional(),
    howDidYouHear: z.string().trim().max(80).nullable().optional(),
    noticeWeeks: z.number().int().min(0).max(26).optional(),
    willingToRelocate: z.boolean().optional(),
    arrangements: z.array(z.enum(['remote', 'hybrid', 'onsite'])).max(3),
    over18: z.boolean().optional(),
    relativeAtCompany: z.boolean().optional(),
    drugScreenOk: z.boolean().optional(),
    boundByNonCompete: z.boolean().optional(),
    driversLicense: z.boolean().optional(),
    activeClearance: z.boolean().optional(),
    willingToTravel: z.boolean().optional(),
    textsOk: z.boolean().optional(),
    workedForThemBefore: z.boolean().optional(),
    usCitizen: z.boolean().optional(),
    greenCard: z.boolean().optional(),
    essentialDutiesOk: z.boolean().optional(),
    reliableTransportation: z.boolean().optional(),
    backgroundCheckOk: z.boolean().optional(),
    languages: z.array(z.object({ language: z.string().trim().min(1).max(60), level: z.enum(LANGUAGE_LEVELS).optional() })).max(5).optional(),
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
  toConfig(setup); // must build a valid config, or nothing is saved
  await kv.set(KEYS.setup, setup);
  return setup;
}

export async function getConfig(kv: KV): Promise<BotConfig | null> {
  const s = await getSetup(kv);
  return s ? toConfig(s) : null;
}



