const SECRET_PARAMS = /^(api[_-]?key|key|token|access[_-]?token|auth|secret|password|signature)$/i;

/** Replaces secret query-parameter values so URLs are safe to log or store. */
export function redactUrl(url: string): string {
  try {
    const u = new URL(url);
    for (const name of [...u.searchParams.keys()]) {
      if (SECRET_PARAMS.test(name)) u.searchParams.set(name, 'REDACTED');
    }
    return u.toString();
  } catch {
    return url.replace(/([?&](?:api[_-]?key|key|token|access[_-]?token)=)[^&#]*/gi, '$1REDACTED');
  }
}

export class HttpError extends Error {
  override name = 'HttpError';
  readonly status: number;
  /** Redacted: safe to log and persist. */
  readonly url: string;
  constructor(status: number, url: string, body: string) {
    const safeUrl = redactUrl(url);
    const detail = body && !body.trimStart().startsWith('<') ? `: ${body.slice(0, 200)}` : '';
    super(`HTTP ${status} for ${safeUrl}${detail}`);
    this.status = status;
    this.url = safeUrl;
  }
}

/**
 * Hosts sharing one backend are rate-limited as one: every *.myworkdayjobs.com
 * career site sits behind the same Workday edge, which 429s bursts across tenants.
 */
export interface RateLimitGroup {
  hostSuffix: string;
  minIntervalMs: number;
}

export const DEFAULT_RATE_LIMIT_GROUPS: RateLimitGroup[] = [
  { hostSuffix: 'myworkdayjobs.com', minIntervalMs: 3000 },
  { hostSuffix: 'myworkdaysite.com', minIntervalMs: 3000 },
  // Every company's board is its own subdomain of one Recruitee backend.
  { hostSuffix: 'recruitee.com', minIntervalMs: 1000 },
  // The same for BambooHR: every company's careers site is a subdomain of one service.
  { hostSuffix: 'bamboohr.com', minIntervalMs: 1000 },
  // Breezy: every company's board is a subdomain of breezy.hr. Personio: .de and .com are each one service.
  { hostSuffix: 'breezy.hr', minIntervalMs: 1000 },
  { hostSuffix: 'jobs.personio.de', minIntervalMs: 1000 },
  { hostSuffix: 'jobs.personio.com', minIntervalMs: 1000 },
  // Teamtailor and JazzHR: every company's board is a subdomain of one service. Gem: every board is read from one API host.
  { hostSuffix: 'teamtailor.com', minIntervalMs: 1000 },
  { hostSuffix: 'applytojob.com', minIntervalMs: 1000 },
  { hostSuffix: 'api.gem.com', minIntervalMs: 1000 },
  // The same for Hireology and Paylocity.
  { hostSuffix: 'api.hireology.com', minIntervalMs: 1000 },
  { hostSuffix: 'recruiting.paylocity.com', minIntervalMs: 1000 },
  // Oracle: every employer's careers site is a subdomain of its cloud.
  { hostSuffix: 'oraclecloud.com', minIntervalMs: 1000 },
  // iSolved: the same, on the two addresses its careers sites have.
  { hostSuffix: 'isolvedhire.com', minIntervalMs: 1000 },
  { hostSuffix: 'applicantpro.com', minIntervalMs: 1000 },
  // AppliTrack: every school district's list comes from one service.
  { hostSuffix: 'www.applitrack.com', minIntervalMs: 1000 },
];

export interface PoliteHttpOptions {
  userAgent: string;
  /** Minimum gap between two requests to the same host. */
  minIntervalMs: number;
  groups?: RateLimitGroup[];
  timeoutMs?: number;
  retries?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /**
   * Providers that get one cool-down instead of being dropped for the whole run at their first rate limit: the
   * bucket (host suffix of a group, or a host) rests `waitMs`, then continues at half the pace. A second rate
   * limit after that ends the provider for the run, as it always did. Others keep the old, stricter rule.
   */
  cooldown?: { buckets: string[]; waitMs: number };
}

/** One host behind every employer of a job system answered this many requests in a row with 502, 503 or 504: it is down. */
const DOWN_AFTER = 5;
/** A system that is down rests this long and is asked once more, this many times; then it is left for the next run. */
const DOWN_REST_MS = 10 * 60_000;
const DOWN_RESTS = 6;

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** "fetch failed" says nothing; its cause (ENOTFOUND, ECONNRESET, a timeout) says what went wrong. */
export function networkErrorText(err: unknown): string {
  const e = err as { message?: string; name?: string; cause?: { code?: string; message?: string } };
  if (e?.name === 'TimeoutError') return 'request timed out';
  const cause = e?.cause?.code ?? e?.cause?.message;
  return cause ? `${e?.message ?? 'network error'} (${cause})` : (e?.message ?? String(err));
}

/**
 * fetch() wrapper that is polite to job boards: one request at a time per host
 * with a minimum gap, an honest User-Agent, a timeout, and bounded retries that
 * honor Retry-After on 429/5xx.
 */
export class PoliteHttp {
  private readonly opts: Required<PoliteHttpOptions>;
  private readonly nextSlotByHost = new Map<string, number>();
  /** Buckets still answering 429 after every retry. Left alone for the rest of this run. */
  private readonly rateLimited = new Set<string>();
  /** Buckets resting after a rate limit: when they may be asked again, and how much slower from then on. */
  private readonly cooling = new Map<string, { until: number }>();
  private readonly slowedBuckets = new Set<string>();
  /** Failed answers in a row from a host that serves a whole job system. */
  private readonly downCount = new Map<string, number>();
  requestCount = 0;
  private offline = false;

  constructor(opts: PoliteHttpOptions) {
    this.opts = {
      timeoutMs: 20_000,
      retries: 4,
      groups: DEFAULT_RATE_LIMIT_GROUPS,
      fetchImpl: globalThis.fetch.bind(globalThis),
      sleep: realSleep,
      now: Date.now,
      cooldown: { buckets: [], waitMs: 0 },
      ...opts,
    };
  }

  /** The rate-limit bucket for a host and its minimum gap. */
  bucketFor(host: string): { key: string; intervalMs: number } {
    const group = this.opts.groups.find((g) => host === g.hostSuffix || host.endsWith(`.${g.hostSuffix}`));
    return group
      ? { key: group.hostSuffix, intervalMs: group.minIntervalMs }
      : { key: host, intervalMs: this.opts.minIntervalMs };
  }

  private async waitForSlot(host: string): Promise<void> {
    const { key, intervalMs } = this.bucketFor(host);
    const now = this.opts.now();
    const slot = Math.max(now, this.nextSlotByHost.get(key) ?? 0);
    this.nextSlotByHost.set(key, slot + intervalMs * (this.slowedBuckets.has(key) ? 2 : 1));
    if (slot > now) await this.opts.sleep(slot - now);
  }

  rateLimitedGroups(): string[] {
    return [...new Set([...this.rateLimited, ...this.slowedBuckets])];
  }

  async request(url: string, init: RequestInit = {}): Promise<Response> {
    const host = new URL(url).host;
    const bucket = this.bucketFor(host).key;
    // Circuit breaker: a site that is still rate-limiting us after every retry won't recover in minutes,
    // and asking again (e.g. the next Workday tenant on the same edge) only burns time and its patience.
    if (this.rateLimited.has(bucket)) throw new HttpError(429, url, `skipped: ${bucket} rate-limited earlier in this run`);
    // The same for a system that stayed down through every rest: its boards wait for the next run.
    if ((this.downCount.get(host) ?? 0) >= DOWN_AFTER + DOWN_RESTS) throw new HttpError(503, url, `skipped: ${host} was down earlier in this run`);
    // A bucket on its cool-down rests until the time is up (the rest of the run's lane waits with it).
    const resting = this.cooling.get(bucket);
    if (resting && resting.until > this.opts.now()) await this.opts.sleep(resting.until - this.opts.now());
    this.cooling.delete(bucket);
    let attempt = 0;
    for (;;) {
      await this.waitForSlot(host);
      this.requestCount++;
      let res: Response;
      try {
        res = await this.opts.fetchImpl(url, {
          ...init,
          headers: { 'User-Agent': this.opts.userAgent, Accept: 'application/json', ...init.headers },
          signal: AbortSignal.timeout(this.opts.timeoutMs),
        });
      } catch (err) {
        // Network-level failure (Wi-Fi drop, DNS, reset, timeout): one blip used to fail every board in a run.
        // Retried with the same backoff as a 5xx; the last failure names its cause.
        // After one request has used up its retries, the network is likely down: later requests try once each,
        // so a dead connection can't stretch a run by minutes per board.
        if (attempt >= (this.offline ? 0 : this.opts.retries)) {
          this.offline = true;
          throw new Error(networkErrorText(err), { cause: err });
        }
        attempt++;
        await this.opts.sleep(Math.min(5000 * 2 ** attempt, 60_000));
        continue;
      }
      this.offline = false;
      const retryable = res.status === 429 || res.status >= 500;
      if (res.ok || !retryable || attempt >= this.opts.retries) {
        if (res.status === 429) {
          const { buckets, waitMs } = this.opts.cooldown;
          if (buckets.includes(bucket) && !this.slowedBuckets.has(bucket)) {
            // First time: rest, then go on at half the pace. The board that hit it is read tomorrow.
            this.slowedBuckets.add(bucket);
            this.cooling.set(bucket, { until: this.opts.now() + waitMs });
          } else this.rateLimited.add(bucket);
        }
        if (host === bucket) {
          const failed = res.status >= 502 && res.status <= 504 ? (this.downCount.get(host) ?? 0) + 1 : 0;
          this.downCount.set(host, failed);
          if (failed >= DOWN_AFTER) this.cooling.set(bucket, { until: this.opts.now() + DOWN_REST_MS });
        }
        if (!res.ok) throw new HttpError(res.status, url, await res.text().catch(() => ''));
        return res;
      }
      attempt++;
      const retryAfter = Number(res.headers.get('retry-after'));
      // 10s, 20s, 40s, 60s unless the server says otherwise.
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000 * 2 ** attempt;
      await this.opts.sleep(Math.min(backoff, 60_000));
    }
  }

  async json<T>(url: string, init: RequestInit = {}): Promise<T> {
    const res = await this.request(url, init);
    return (await res.json()) as T;
  }

  async postJson<T>(url: string, body: unknown): Promise<T> {
    return this.json<T>(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
}
