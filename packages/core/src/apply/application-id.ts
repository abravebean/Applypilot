/**
 * One id per person and job, so the same application can't be sent twice and a rerun knows what it already did.
 * Uses Web Crypto, which Node, Chrome and extensions all have; no files or network.
 */

/** Query parameters that only track where a click came from; everything else may identify the job (gh_jid=123). */
const TRACKING = /^(utm_.*|gh_src|source|src|ref|referrer|lever-source.*|lever-origin|fbclid|gclid)$/i;

/** Greenhouse shows one board at two addresses, and its form in a frame that names the board and job in the query. */
const GREENHOUSE = /^(?:job-)?boards\.((?:eu\.)?greenhouse\.io)$/i;
function plainAddress(x: URL): URL {
  const site = GREENHOUSE.exec(x.host)?.[1];
  if (!site) return x;
  const [board, job] = [x.searchParams.get('for'), x.searchParams.get('token')];
  if (x.pathname.startsWith('/embed/job_app') && board && job) return new URL(`https://job-boards.${site}/${encodeURIComponent(board)}/jobs/${encodeURIComponent(job)}`);
  const y = new URL(x);
  y.host = `job-boards.${site}`;
  return y;
}

/** The job named only after "#" ("/careers#/job/1"), without its /apply step. '' when the address itself names the job. */
function hashJob(x: URL): string {
  if (!/^#!?\/(?!(?:apply|application|step|page)\b).*\d/i.test(x.hash) || /\d{3,}/.test(x.pathname + x.search)) return '';
  return x.hash.replace(/\/$/, '').replace(/\/(apply|application)$/, '');
}

/** One page per posting: host, path and identifying query, ignoring tracking, a trailing slash and an /apply step. */
export function postingKey(u: string): string {
  try {
    const x = plainAddress(new URL(u));
    return keyOf(x) + hashJob(x).toLowerCase();
  } catch {
    return '';
  }
}

function keyOf(x: URL): string {
  const path = x.pathname.replace(/\/$/, '').replace(/\/(apply|application)$/, '').replace(/\/$/, '');
  const q = [...x.searchParams].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b));
  return `${x.host}${path}${q.length ? `?${new URLSearchParams(q)}` : ''}`.toLowerCase();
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
  return idFor(who, key);
}

const idFor = async (who: string, key: string): Promise<string> => `app_${(await sha256Hex(`${who}\n${key}`)).slice(0, 24)}`;

/**
 * The ids this application may have been recorded under before the two Greenhouse addresses and jobs named after "#"
 * were told apart as they are now. Look these up too before applying: an application that was sent stays sent.
 */
export async function earlierIds(person: string, postingUrl: string): Promise<string[]> {
  const now = postingKey(postingUrl);
  if (!now) return [];
  const x = plainAddress(new URL(postingUrl));
  const keys = new Set([keyOf(new URL(postingUrl)), keyOf(x)]);
  const site = GREENHOUSE.exec(x.host)?.[1];
  const [, board, job] = /^\/([^/]+)\/jobs\/(\d+)/.exec(x.pathname) ?? [];
  if (site && board && job) {
    for (const host of [`boards.${site}`, `job-boards.${site}`]) {
      keys.add(keyOf(new URL(`https://${host}/${board}/jobs/${job}`)));
      keys.add(keyOf(new URL(`https://${host}/embed/job_app?for=${board}&token=${job}`)));
    }
  }
  keys.delete(now);
  const who = person.trim().toLowerCase();
  return Promise.all([...keys].map((k) => idFor(who, k)));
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
