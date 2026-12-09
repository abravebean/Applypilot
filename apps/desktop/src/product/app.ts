import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, BrowserContext } from 'playwright';
import { loadConfig, type BotConfig } from '../config/load.ts';
import { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import { openDb, type Db } from '../db/db.ts';
import { startDashboard, type Dashboard } from '../dashboard/server.ts';
import { fileProfiles } from '../dashboard/people.ts';
import { createRunner, type Runner } from './runner.ts';
import { productRoutes } from './routes.ts';
import { settingsStore } from './settings.ts';

/**
 * ApplyPilot for one person on their own computer: their profile, jobs, resumes and applications all live
 * under `root` (the desktop app passes its user-data folder). Nothing here needs a terminal or a config file.
 */
export interface ProductAppOptions {
  root: string;
  port?: number;
  launchBrowser?: () => Promise<Browser>;
  launchAssist?: (profileDir: string) => Promise<BrowserContext>;
  /** Replaces the network for tests and the offline demo. */
  fetchImpl?: typeof fetch;
  pacingSeconds?: [number, number];
  /** Minimum gap between requests to one host. */
  minIntervalMs?: number;
  log?: (msg: string) => void;
}

export interface ProductApp {
  url: string;
  db: Db;
  runner: Runner;
  dashboard: Dashboard;
  close: () => Promise<void>;
}

export const USER_AGENT = 'ApplyPilot/0.1 (personal job search on the user\'s own computer; low request rate)';

export async function startProductApp(opts: ProductAppOptions): Promise<ProductApp> {
  const { root } = opts;
  mkdirSync(join(root, 'data', 'exports'), { recursive: true });
  const db = openDb(join(root, 'data', 'app.db'));
  const people = fileProfiles(root);
  const settings = settingsStore(root);
  const own: BotConfig | null = existsSync(join(root, 'profiles', 'me', 'profile.yaml')) ? loadConfig('me', root) : null;

  const browserMod = () => import('../browser.ts');
  // ApplyPilot fills applications in the person's own Google Chrome; say so plainly when it's missing.
  const needsChrome = (err: unknown): never => {
    const msg = (err as Error).message ?? '';
    if (/Executable doesn't exist|Chromium distribution 'chrome' is not found|browserType\.launch/i.test(msg)) {
      throw new Error('ApplyPilot uses Google Chrome to fill applications. Install Chrome (google.com/chrome), then press the button again.');
    }
    throw err;
  };
  const makeHttp = (config?: BotConfig) =>
    new PoliteHttp({
      userAgent: USER_AGENT,
      minIntervalMs: opts.minIntervalMs ?? config?.rules.http.min_interval_ms_per_host ?? 1000,
      ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
    });

  const runner = createRunner({
    db,
    root,
    settings,
    launchBrowser: opts.launchBrowser ?? (async () => (await browserMod()).launchBrowser({ headless: true }).catch(needsChrome)),
    launchAssist: opts.launchAssist ?? (async (dir) => (await browserMod()).launchAssistContext(dir).catch(needsChrome)),
    makeHttp,
    pacingSeconds: opts.pacingSeconds,
  });

  let dashboard: Dashboard | null = null;
  const routes = productRoutes({
    root,
    db,
    people,
    settings,
    runner,
    makeHttp: () => makeHttp(),
    onSetup: (config) => dashboard?.setOwn(config),
  });

  dashboard = await startDashboard({
    db,
    config: own,
    port: opts.port ?? 0,
    exportDir: join(root, 'data', 'exports'),
    resumesDir: join(root, 'data', 'resumes'),
    screenshotsDir: join(root, 'data', 'applications'),
    people,
    routes,
    log: opts.log,
  });

  return {
    url: dashboard.url,
    db,
    runner,
    dashboard,
    close: async () => {
      await runner.idle().catch(() => {});
      await dashboard!.close();
      db.close();
    },
  };
}
