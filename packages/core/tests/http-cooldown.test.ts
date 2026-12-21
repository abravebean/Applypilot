import { describe, expect, it } from 'vitest';
import { HttpError, PoliteHttp } from '../src/discovery/http.ts';

/** A fake clock whose sleeps move time, so waits are counted rather than waited for. */
function clock() {
  let t = 1_000_000;
  const slept: number[] = [];
  return { now: () => t, sleep: async (ms: number) => { slept.push(ms); t += ms; }, slept, at: () => t };
}
const limited = async () => new Response('slow down', { status: 429 });

describe('PoliteHttp cool-down for a provider that rate-limits', () => {
  const url = 'https://apply.workable.com/api/v1/widget/accounts/acme';

  it('without a cool-down, one exhausted 429 ends the provider for the run (as before)', async () => {
    const c = clock();
    const http = new PoliteHttp({ userAgent: 't', minIntervalMs: 0, retries: 0, fetchImpl: limited as typeof fetch, sleep: c.sleep, now: c.now });
    await expect(http.request(url)).rejects.toMatchObject({ status: 429 });
    const before = http.requestCount;
    await expect(http.request(url)).rejects.toThrow(/rate-limited earlier/);
    expect(http.requestCount).toBe(before); // nothing was sent
  });

  it('with one: rests, then asks again at half the pace; a second rate limit ends it for the run', async () => {
    const c = clock();
    let answer: 'limited' | 'ok' = 'limited';
    const fetchImpl = (async () => (answer === 'limited' ? limited() : new Response('{}', { status: 200 }))) as typeof fetch;
    const http = new PoliteHttp({ userAgent: 't', minIntervalMs: 1000, retries: 0, fetchImpl, sleep: c.sleep, now: c.now, cooldown: { buckets: ['apply.workable.com'], waitMs: 600_000 } });
    await expect(http.request(url)).rejects.toMatchObject({ status: 429 });
    expect(http.rateLimitedGroups()).toEqual(['apply.workable.com']);
    // The next request waits the whole rest first, and is sent.
    answer = 'ok';
    const n = http.requestCount;
    await http.request(url);
    expect(http.requestCount).toBe(n + 1);
    expect(c.slept.some((ms) => ms >= 599_000)).toBe(true);
    // From then on the gap between requests is doubled.
    c.slept.length = 0;
    await http.request(url);
    await http.request(url);
    expect(Math.max(...c.slept)).toBeGreaterThanOrEqual(2000);
    // Limited again after the rest: the provider is done for the run.
    answer = 'limited';
    await expect(http.request(url)).rejects.toMatchObject({ status: 429 });
    const sent = http.requestCount;
    await expect(http.request(url)).rejects.toBeInstanceOf(HttpError);
    expect(http.requestCount).toBe(sent);
  });

  it('other providers keep the strict rule', async () => {
    const c = clock();
    const http = new PoliteHttp({ userAgent: 't', minIntervalMs: 0, retries: 0, fetchImpl: limited as typeof fetch, sleep: c.sleep, now: c.now, cooldown: { buckets: ['apply.workable.com'], waitMs: 600_000 } });
    await expect(http.request('https://acme.wd5.myworkdayjobs.com/x')).rejects.toMatchObject({ status: 429 });
    await expect(http.request('https://acme.wd5.myworkdayjobs.com/x')).rejects.toThrow(/rate-limited earlier/);
    expect(c.slept).toEqual([]);
  });
});
