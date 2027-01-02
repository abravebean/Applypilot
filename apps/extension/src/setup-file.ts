import { isPast } from '@applypilot/core/apply/past.ts';
import { remember, type RememberedAnswers } from '@applypilot/core/apply/remembered.ts';
import type { PayloadFile } from './fill-context.ts';
import { getOwnResume, saveOwnResume } from './own-resume.ts';
import { getSetup, saveSetup, SetupSchema, toConfig } from './profile.ts';
import { KEYS, oneAtATime, type KV, type Setup } from './store.ts';

/**
 * The Fill setup as a file the person keeps: for a new computer, or after "Delete all my data". It holds their resume,
 * details and answers, so it is made only when they press the button and goes nowhere but their downloads. Another program of
 * theirs may write one too, so everything read back passes the same checks as typing it in.
 */
export const SETUP_FILE = 'applypilot-fill';
/** The resume file inside is at most 3 MB, a third more as text. */
export const MOST_FILE_BYTES = 6_000_000;
const BAD = 'That file isn’t a Fill setup file.';

export async function setupFile(kv: KV): Promise<string> {
  const setup = await getSetup(kv);
  if (!setup) throw new Error('Nothing to save yet.');
  const [remembered, ownResume] = [await kv.get<RememberedAnswers>(KEYS.remembered), await getOwnResume(kv)];
  return JSON.stringify({ app: SETUP_FILE, v: 1, setup, remembered: Object.values(remembered ?? {}), ...(ownResume ? { ownResume } : {}) });
}

export interface LoadedSetup { name: string; answers: number }

/** Reads a setup file and replaces the setup here. A file that isn't right changes nothing. */
export async function loadSetupFile(kv: KV, text: string): Promise<LoadedSetup> {
  let data: { app?: unknown; setup?: unknown; remembered?: unknown; ownResume?: unknown } | null;
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    throw new Error(BAD);
  }
  if (!data || typeof data !== 'object' || data.app !== SETUP_FILE) throw new Error(BAD);
  const parsed = SetupSchema.safeParse(data.setup);
  if (!parsed.success) throw new Error(`This setup file has a mistake: ${parsed.error.issues.map((i) => i.path.join('.')).slice(0, 3).join(', ')}`);
  toConfig(parsed.data as Setup);

  const list = (Array.isArray(data.remembered) ? (data.remembered as unknown[]) : []).flatMap((x) => {
    const { label, value, instead, past } = (x ?? {}) as Record<string, unknown>;
    return typeof label === 'string' && typeof value === 'string' ? [{ label, value, ...(typeof instead === 'string' ? { instead } : {}), ...(isPast(past) ? { past } : {}) }] : [];
  });
  const file = data.ownResume as Partial<PayloadFile> | undefined;
  const own = file && typeof file.name === 'string' && typeof file.base64 === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(file.base64) ? { name: file.name, base64: file.base64 } : null;

  const setup = await saveSetup(kv, data.setup);
  const answers = await oneAtATime(async () => {
    // The file's answers win: loading it is choosing it. Private questions are dropped here as they are on a form.
    const next = remember((await kv.get<RememberedAnswers>(KEYS.remembered)) ?? {}, list);
    await kv.set(KEYS.remembered, next);
    return Object.keys(next).length;
  });
  // Another resume's file must not go out with this setup.
  await kv.remove(KEYS.ownResume);
  if (own) await saveOwnResume(kv, own).catch(() => undefined);
  return { name: setup.contact.firstName, answers };
}
