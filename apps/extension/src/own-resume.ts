import type { PayloadFile } from './fill-context.ts';
import { KEYS, type KV } from './store.ts';

/**
 * The person's own resume file, exactly as they chose it, so Fill can attach it instead of the one made for the job.
 * Kept on their computer only.
 */
const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
};
export const OWN_RESUME_ACCEPT = '.pdf,.docx,.doc';
/** Chrome keeps 10 MB for an extension in all, and most forms take 5 MB or less. */
export const MOST_BYTES = 3_000_000;

export const fileType = (name: string): string | null => TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? null;

/** Why a file can't be kept, in words for the person. Null: it can. */
export function cannotKeep(name: string, bytes: number): string | null {
  if (!fileType(name)) return 'Choose a PDF or Word file.';
  if (!bytes) return 'That file is empty.';
  if (bytes > MOST_BYTES) return 'That file is over 3 MB. Save a smaller copy and choose that.';
  return null;
}

export const getOwnResume = async (kv: KV): Promise<PayloadFile | null> => (await kv.get<PayloadFile>(KEYS.ownResume)) ?? null;

export async function saveOwnResume(kv: KV, file: PayloadFile): Promise<void> {
  const problem = cannotKeep(file.name, Math.floor((file.base64.length * 3) / 4));
  if (problem) throw new Error(problem);
  await kv.set(KEYS.ownResume, { name: file.name.slice(-200), base64: file.base64 } satisfies PayloadFile);
}
