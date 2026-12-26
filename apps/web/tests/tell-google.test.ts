import { createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sitemapFiles } from '../src/search-pages.ts';
import { A_DAY, googleClock, liveJobs, roomNow, signIn, tellGoogle, toTell, type Told } from '../src/tell-google.ts';

const SITE = 'https://site.test';
const NOW = new Date('2026-12-26T20:00:00Z'); // noon in California
const url = (id: string) => `${SITE}/j/${id}/`;
const PAGE = '<script>{"@type":"JobPosting","jobLocation":[]}</script>';
const none: Told = { day: '', sent: 0, urls: {} };

/** A stand-in for the site and Google: `pages` answer 200, all others 404. */
function world(pages: Record<string, string>, google: () => Response = () => new Response('{}')) {
  const sent: { url: string; type: string }[] = [];
  const get = async (u: string, init?: RequestInit) => {
    if (u.startsWith('https://indexing.googleapis.com/')) {
      const res = google();
      if (res.ok) sent.push(JSON.parse(init!.body as string));
      return res;
    }
    return u in pages ? new Response(pages[u]) : new Response('', { status: 404 });
  };
  return { get, sent };
}

describe('telling Google about job pages', () => {
  it('says closed jobs first, then the newest, and leaves old postings to the sitemap', () => {
    const listed = [{ url: url('a'), posted: '2026-12-20' }, { url: url('b'), posted: '2026-12-26' }, { url: url('old'), posted: '2026-10-01' }, { url: url('known'), posted: '2026-12-26' }];
    expect(toTell(listed, { [url('known')]: '2026-12-25', [url('gone')]: '2026-12-25' }, '2026-12-26')).toEqual([
      { url: url('gone'), type: 'URL_DELETED' },
      { url: url('b'), type: 'URL_UPDATED' },
      { url: url('a'), type: 'URL_UPDATED' },
    ]);
  });

  it('sends only what the live page agrees with, and remembers it', async () => {
    const w = world({ [url('new')]: PAGE, [url('still-kept')]: PAGE, [url('no-place')]: '<script>{"@type":"JobPosting"}</script>' });
    const listed = ['new', 'not-up-yet', 'no-place'].map((id) => ({ url: url(id), posted: '2026-12-26' }));
    const saved: number[] = [];
    const r = await tellGoogle({ listed, told: { day: '2026-12-25', sent: 200, urls: { [url('gone')]: '2026-12-25', [url('still-kept')]: '2026-12-25' } }, token: 't', get: w.get, now: NOW, save: async (t) => void saved.push(t.sent) });
    expect(w.sent).toEqual([{ url: url('gone'), type: 'URL_DELETED' }, { url: url('new'), type: 'URL_UPDATED' }]);
    expect(r).toMatchObject({ added: 1, removed: 1, skipped: 3, told: { day: '2026-12-26', sent: 2 } });
    expect(Object.keys(r.told.urls).sort()).toEqual([url('new'), url('still-kept')]);
    expect(saved).toEqual([1, 2]);
    const again = await tellGoogle({ listed, told: r.told, token: 't', get: w.get, now: NOW });
    expect(again.added + again.removed).toBe(0);
  });

  it('never goes over the daily limit, and keeps some for the later crawl', async () => {
    for (let h = 0; h < 24; h++) expect(roomNow(0, h)).toBeLessThanOrEqual(A_DAY);
    expect([roomNow(0, 0), roomNow(0, 23), roomNow(200, 23), roomNow(150, 0)]).toEqual([104, 200, 0, 0]);
    const listed = Array.from({ length: 500 }, (_, i) => ({ url: url(`j${i}`), posted: '2026-12-26' }));
    const w = world(Object.fromEntries(listed.map((l) => [l.url, PAGE])));
    const first = await tellGoogle({ listed, told: none, token: 't', get: w.get, now: NOW });
    expect(first.added).toBe(roomNow(0, 12));
    expect((await tellGoogle({ listed, told: first.told, token: 't', get: w.get, now: NOW })).added).toBe(0);
  });

  it("goes by California's day, in summer and winter", () => {
    expect(googleClock(new Date('2026-12-26T07:59:00Z'))).toEqual({ day: '2026-12-25', hour: 23 });
    expect(googleClock(new Date('2026-12-26T08:00:00Z'))).toEqual({ day: '2026-12-26', hour: 0 });
    expect(googleClock(new Date('2026-07-01T07:00:00Z'))).toEqual({ day: '2026-07-01', hour: 0 });
  });

  it('stops quietly at the limit, and loudly when a person has to act', async () => {
    const listed = Array.from({ length: 9 }, (_, i) => ({ url: url(`j${i}`), posted: '2026-12-26' }));
    const pages = Object.fromEntries(listed.map((l) => [l.url, PAGE]));
    const stop = async (status: number, message = '') => (await tellGoogle({ listed, told: none, token: 't', now: NOW, get: world(pages, () => Response.json({ error: { message } }, { status })).get })).stop;
    expect(await stop(429)).toMatchObject({ broken: false });
    expect(await stop(403, 'Permission denied. Failed to verify the URL ownership.')).toMatchObject({ broken: true, why: expect.stringContaining('Owner') });
    expect(await stop(403, 'Web Search Indexing API has not been used in project 1 before or it is disabled.')).toMatchObject({ broken: true, why: expect.stringContaining('not turned on') });
    expect(await stop(500)).toMatchObject({ broken: true });
  });

  it("reads the job pages from the site's own sitemap", async () => {
    const files = sitemapFiles(SITE, { pages: [{ path: '/' }], jobs: [{ path: '/j/a/', lastmod: '2026-12-26' }, { path: "/j/b&c'/", lastmod: '2026-12-25' }] }, '2026-12-26');
    const get = async (u: string) => new Response(files.get(new URL(u).pathname.slice(1)) ?? '', { status: files.has(new URL(u).pathname.slice(1)) ? 200 : 404 });
    expect(await liveJobs(SITE, get)).toEqual([{ url: url('a'), posted: '2026-12-26' }, { url: url("b&c'"), posted: '2026-12-25' }]);
    await expect(liveJobs(SITE, async () => new Response('', { status: 503 }))).rejects.toThrow('503');
    await expect(liveJobs(SITE, async () => new Response('<html>busy</html>'))).rejects.toThrow('no job pages');
  });

  it('signs in with the key, and never repeats a bad one in the public log', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    let jwt = '';
    const google = async (_: string, init?: RequestInit) => {
      jwt = (init!.body as URLSearchParams).get('assertion')!;
      return Response.json({ access_token: 'token' });
    };
    expect(await signIn(JSON.stringify({ client_email: 'a@b.test', private_key: privateKey }), google, NOW.getTime())).toBe('token');
    const [head, body, signature] = jwt.split('.');
    expect(createVerify('RSA-SHA256').update(`${head}.${body}`).verify(publicKey, signature!, 'base64url')).toBe(true);
    expect(JSON.parse(Buffer.from(body!, 'base64url').toString())).toMatchObject({ iss: 'a@b.test', scope: 'https://www.googleapis.com/auth/indexing', aud: 'https://oauth2.googleapis.com/token' });
    const key = JSON.stringify({ client_email: 'a@b.test', private_key: privateKey }, null, 2);
    expect(await signIn(key.replace(/(.{80})/g, '$1\n'), google)).toBe('token');
    for (const bad of ['hush-hush', '{"private_key":"hush-hush"', 'null', '{"client_email":"a@b.test","private_key":"hush-hush"}']) {
      const error = await signIn(bad, google).then(() => null, (e: Error) => e);
      expect(error?.message).toMatch(/GOOGLE_INDEXING_KEY/);
      expect(error?.message).not.toContain('hush');
    }
    await expect(signIn(JSON.stringify({ client_email: 'a@b.test', private_key: privateKey }), async () => Response.json({ error: 'invalid_grant' }, { status: 400 }))).rejects.toThrow('invalid_grant');
  });
});
