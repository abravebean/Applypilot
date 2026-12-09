import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser } from 'playwright';

/**
 * Test world for the product app, with no internet:
 * - `nurseFetch` answers the Greenhouse/Lever/Ashby APIs for a fictional "Denver Health" board.
 * - `startMockForms` serves the existing mock application forms over HTTPS.
 * - `mappedBrowser` sends job-boards.greenhouse.io to that local server, so the app opens the same
 *   URL it would in real life and gets a local mock form instead.
 */

const FORMS = resolve('tests/fixtures/forms');

export const NURSE_JOBS = [
  {
    id: 101,
    title: 'Registered Nurse - Telemetry',
    location: { name: 'Denver, CO' },
    absolute_url: 'https://job-boards.greenhouse.io/denverhealth/jobs/101',
    content:
      '&lt;p&gt;Join our telemetry unit.&lt;/p&gt;&lt;h3&gt;Requirements&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;Active Colorado RN license&lt;/li&gt;&lt;li&gt;2+ years of acute care experience&lt;/li&gt;&lt;li&gt;BLS and ACLS&lt;/li&gt;&lt;li&gt;Telemetry monitoring, IV therapy, patient assessment&lt;/li&gt;&lt;li&gt;Epic EHR&lt;/li&gt;&lt;/ul&gt;&lt;p&gt;A Level I trauma hospital and healthcare system.&lt;/p&gt;',
    first_published: '2026-12-07T10:00:00Z',
  },
  {
    id: 102,
    title: 'Registered Nurse - Medical Surgical',
    location: { name: 'Aurora, CO' },
    absolute_url: 'https://job-boards.greenhouse.io/denverhealth/jobs/102',
    content:
      '&lt;h3&gt;Requirements&lt;/h3&gt;&lt;ul&gt;&lt;li&gt;Colorado RN license&lt;/li&gt;&lt;li&gt;1+ years med-surg experience&lt;/li&gt;&lt;li&gt;Wound care, medication administration, BLS&lt;/li&gt;&lt;/ul&gt;&lt;p&gt;Community hospital.&lt;/p&gt;',
    first_published: '2026-12-06T10:00:00Z',
  },
  {
    id: 103,
    title: 'Senior Software Engineer',
    location: { name: 'Denver, CO' },
    absolute_url: 'https://job-boards.greenhouse.io/denverhealth/jobs/103',
    content: '&lt;ul&gt;&lt;li&gt;8+ years of Java and Kubernetes&lt;/li&gt;&lt;/ul&gt;',
    first_published: '2026-12-06T10:00:00Z',
  },
];

/** Which mock form each job's hosted application page shows. */
export const NURSE_FORMS: Record<string, string> = {
  '/denverhealth/jobs/101': 'greenhouse.html',
  '/denverhealth/jobs/102': 'unknown-question.html',
  '/denverhealth/jobs/103': 'greenhouse.html',
};

export function nurseFetch(): typeof fetch & { calls: string[] } {
  const calls: string[] = [];
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const f = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(url);
    if (url === 'https://boards-api.greenhouse.io/v1/boards/denverhealth') return json({ name: 'Denver Health' });
    if (url.startsWith('https://boards-api.greenhouse.io/v1/boards/denverhealth/jobs')) return json({ jobs: NURSE_JOBS });
    return json({ status: 404, error: 'Not found' }, 404);
  }) as typeof fetch & { calls: string[] };
  f.calls = calls;
  return f;
}

export async function startMockForms(): Promise<{ port: number; server: Server; submitted: () => string[] }> {
  const dir = mkdtempSync(join(tmpdir(), 'ap-tls-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'), '-days', '2', '-subj', '/CN=job-boards.greenhouse.io'], { stdio: 'ignore' });
  const posts: string[] = [];
  const server = createServer({ key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) }, (req, res) => {
    const u = new URL(req.url ?? '/', 'https://x');
    // The app opens Greenhouse's embeddable form (/embed/job_app?for=<board>&token=<id>) for hosted job pages.
    const path = u.pathname === '/embed/job_app' ? `/${u.searchParams.get('for')}/jobs/${u.searchParams.get('token')}` : u.pathname;
    if (req.method !== 'GET') {
      posts.push(path); // mock forms never post; anything here would be data leaving the browser
      res.writeHead(204).end();
      return;
    }
    if (u.pathname.endsWith('/_guard.js')) {
      res.writeHead(200, { 'content-type': 'text/javascript' }).end(readFileSync(join(FORMS, '_guard.js')));
      return;
    }
    const form = NURSE_FORMS[path];
    if (!form) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(readFileSync(join(FORMS, form)));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  return { port: (server.address() as AddressInfo).port, server, submitted: () => [...posts] };
}

export async function mappedBrowser(port: number, headless = true): Promise<Browser> {
  const opts = {
    headless,
    // --no-proxy-server: a machine-wide proxy (CI, sandboxes) must not swallow the mapped host.
    args: [`--host-resolver-rules=MAP job-boards.greenhouse.io 127.0.0.1:${port}`, '--ignore-certificate-errors', '--no-proxy-server'],
  };
  // Like the app: the installed Chrome when there is one, else Playwright's Chromium.
  try {
    return await chromium.launch({ ...opts, channel: 'chrome' });
  } catch {
    return chromium.launch(opts);
  }
}

/** A JSON client for the app's API that sends the same headers the app's own page does. */
export function client(base: string) {
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json', origin: base },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { get: (p: string) => call('GET', p), post: (p: string, b: unknown = {}) => call('POST', p, b) };
}

/** Polls until the app's current run finishes. */
export async function waitForRun(api: ReturnType<typeof client>, timeoutMs = 120_000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const { body } = await api.get('/api/run');
    if (!body.running) return body;
    if (Date.now() > end) throw new Error(`run still going: ${JSON.stringify(body.log.slice(-3))}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** The setup body the app's first-run wizard sends, built from a resume draft. */
export function nurseSetup(draft: { master: Record<string, unknown> & { summaries: unknown[]; experience: Array<Record<string, unknown>> } }) {
  return {
    contact: { firstName: 'Maria', lastName: 'Lopez', email: 'maria.lopez@example.com', phone: '303-555-0188' },
    location: { city: 'Denver', state: 'CO' },
    experienceYears: 4,
    master: draft.master,
    targets: { titles: ['Registered Nurse', 'RN'], nearbyCities: ['Aurora', 'Lakewood'], remoteUs: false, industries: ['healthcare', 'hospital'] },
    answers: {
      authorizedToWorkInUs: true,
      requiresSponsorship: false,
      salaryUsd: null,
      noticeWeeks: 2,
      willingToRelocate: false,
      arrangements: ['onsite'],
      over18: true,
      backgroundCheckOk: true,
      consentDataProcessing: true,
    },
    qaPreset: false,
    employers: [{ name: 'Denver Health', ats: 'greenhouse', board: 'denverhealth' }],
    timezone: 'America/Denver',
  };
}
