/**
 * One id per person and job, so the same application can't be sent twice and a rerun knows what it already did.
 * Uses Web Crypto, which Node, Chrome and extensions all have; no files or network.
 */

/** Query parameters that only track where a click came from; everything else may identify the job (gh_jid=123). */
const TRACKING = /^(utm_.*|gh_src|source|src|ref|referrer|lever-source.*|lever-origin|fbclid|gclid)$/i;

/** One page per posting: host, path and identifying query, ignoring tracking, hash, a trailing slash and an /apply step. */
export function postingKey(u: string): string {
  try {
    const x = new URL(u);
    const path = x.pathname.replace(/\/$/, '').replace(/\/(apply|application)$/, '').replace(/\/$/, '');
    const q = [...x.searchParams].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
    return `${x.host}${path}${q.length ? `?${new URLSearchParams(q)}` : ''}`.toLowerCase();
  } catch {
    return '';
  }
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const sha256Hex = async (text: string | Uint8Array): Promise<string> =>
  hex(await globalThis.crypto.subtle.digest('SHA-256', typeof text === 'string' ? new TextEncoder().encode(text) : (text as Uint8Array<ArrayBuffer>)));

/**
 * `person` is how employers tell applicants apart: their email, normalized. `postingUrl` is the job's
 * application or posting page. Throws rather than hand out an id that two applications could share.
 */
export async function applicationId(person: string, postingUrl: string): Promise<string> {
  const who = person.trim().toLowerCase();
  if (!who) throw new Error('applicationId: no person to identify');
  const key = postingKey(postingUrl);
  if (!key) throw new Error(`applicationId: not a job link: ${postingUrl}`);
  return `app_${(await sha256Hex(`${who}\n${key}`)).slice(0, 24)}`;
}

/** What was put in one form field, as logged and approved. */
export interface FilledValue {
  label: string;
  key?: string;
  kind: string;
  value: string;
}

/** Fingerprint of everything filled into a form. An approval covers exactly these values, nothing else. */
export async function valuesHash(values: FilledValue[]): Promise<string> {
  const rows = values.map((v) => [v.label, v.key ?? '', v.kind, v.value]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return sha256Hex(JSON.stringify(rows));
}
