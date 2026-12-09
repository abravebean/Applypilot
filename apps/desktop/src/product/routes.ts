import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseDocument } from 'yaml';
import { z } from 'zod';
import type { BotConfig } from '../config/load.ts';
import type { PoliteHttp } from '@applypilot/core/discovery/http.ts';
import type { Db } from '../db/db.ts';
import { HttpError, readJson, send, type RouteContext } from '../dashboard/server.ts';
import { SetupBodySchema, type PeopleStore } from '../dashboard/people.ts';
import { writeProfile, type PersonSetup } from '../onboard/profile.ts';
import { findEmployerBoard } from './employers.ts';
import { RunRefused, type Runner } from './runner.ts';
import type { SettingsStore } from './settings.ts';

/** A board the app may add: only the public JSON boards it can read, with a safe slug. */
const EmployerBody = z.object({
  name: z.string().trim().min(1).max(120),
  ats: z.enum(['greenhouse', 'lever', 'ashby']),
  board: z.string().regex(/^[a-z0-9][a-z0-9-]{1,80}$/),
});

/** Your own profile: the same fields as "Add a person", minus manager and permission, plus the app's choices. */
export const OwnSetupSchema = SetupBodySchema.omit({ managedBy: true, authorization: true }).extend({
  qaPreset: z.boolean().default(false),
  employers: z.array(EmployerBody).max(50).default([]),
  timezone: z.string().regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/).optional(),
});

export interface ProductRouteDeps {
  root: string;
  db: Db;
  people: PeopleStore;
  settings: SettingsStore;
  runner: Runner;
  /** Called once setup has written the user's own profile. */
  onSetup: (config: BotConfig) => void;
  makeHttp: () => PoliteHttp;
}

export function productRoutes(deps: ProductRouteDeps) {
  const { db, people, settings, runner } = deps;

  const refuse = (err: unknown): never => {
    if (err instanceof RunRefused) throw new HttpError(409, err.message);
    throw err;
  };

  const ownNow = (ctx: RouteContext): BotConfig => {
    const own = ctx.own();
    if (!own) throw new HttpError(409, 'Set up your profile first');
    return people.reload(own.profile.id); // pick up changes made in Settings
  };

  const dryRunDone = (profileId: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM apply_attempts WHERE profile_id = ? AND mode = 'dry'`).get(profileId) as { n: number }).n > 0;

  function appState(ctx: RouteContext) {
    const own = ctx.own();
    const s = settings.read();
    if (!own) return { needsSetup: true, run: runner.state() };
    const config = people.reload(own.profile.id);
    return {
      needsSetup: false,
      name: config.profile.display_name,
      employers: config.targets.employers.map((e) => ({ name: e.name, ats: e.ats, board: e.board ?? null })),
      hasGoogleKey: Boolean(s.serpApiKey),
      practiceRunDone: dryRunDone(config.profile.id),
      practiceRunReviewed: Boolean(s.dryRunReviewedAt),
      applyBlockers: runner.applyBlockers(config),
      qaPreset: config.targets.role_family === 'qa',
      run: runner.state(),
    };
  }

  function writeEmployers(config: BotConfig, employers: z.infer<typeof EmployerBody>[]): BotConfig {
    const file = join(config.profileDir, 'targets.yaml');
    const doc = parseDocument(readFileSync(file, 'utf8'));
    doc.set('employers', employers);
    writeFileSync(file, doc.toString(), { mode: 0o600 });
    return people.reload(config.profile.id);
  }

  return async (req: IncomingMessage, res: ServerResponse, ctx: RouteContext): Promise<boolean> => {
    const { method, path } = ctx;

    if (method === 'GET' && path === '/api/app') {
      send(res, 200, appState(ctx));
      return true;
    }

    if (method === 'POST' && path === '/api/setup') {
      if (ctx.own()) throw new HttpError(409, 'Your profile is already set up');
      const parsed = OwnSetupSchema.safeParse(await readJson(req, 500_000));
      if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).slice(0, 5).join('; '));
      const b = parsed.data;
      if (!b.master.summaries.some((x) => x.approved && x.text.trim())) throw new HttpError(400, 'Add a summary for the top of your resume');
      const setup: PersonSetup = {
        id: 'me',
        managedBy: null,
        timezone: b.timezone,
        contact: b.contact,
        location: b.location,
        experienceYears: b.experienceYears,
        master: b.master,
        targets: { ...b.targets, qaPreset: b.qaPreset, employers: b.employers },
        answers: b.answers,
        authorization: null,
      };
      let config: BotConfig;
      try {
        config = writeProfile(setup, deps.root, { own: true });
      } catch (err) {
        throw new HttpError(400, (err as Error).message);
      }
      deps.onSetup(config);
      send(res, 200, { ok: true, id: config.profile.id });
      return true;
    }

    if (method === 'POST' && path === '/api/employers/lookup') {
      const body = await readJson(req);
      const names = z.array(z.string().trim().min(1).max(120)).min(1).max(20).safeParse(body['names']);
      if (!names.success) throw new HttpError(400, 'Send 1 to 20 company names');
      const http = deps.makeHttp();
      const out = [];
      for (const name of names.data) out.push(await findEmployerBoard(name, http));
      send(res, 200, out);
      return true;
    }

    if (method === 'POST' && path === '/api/employers') {
      const config = ownNow(ctx);
      const body = await readJson(req, 64_000);
      const list = z.array(EmployerBody).max(50).safeParse(body['employers']);
      if (!list.success) throw new HttpError(400, 'employers: a list of { name, ats, board }');
      writeEmployers(config, list.data);
      send(res, 200, appState(ctx));
      return true;
    }

    if (method === 'POST' && path === '/api/settings') {
      const body = await readJson(req);
      const key = body['serpApiKey'];
      if (key !== null && (typeof key !== 'string' || (key.trim() && !/^[A-Za-z0-9]{20,100}$/.test(key.trim())))) {
        throw new HttpError(400, 'That does not look like a SerpApi key (letters and digits only)');
      }
      settings.update({ serpApiKey: typeof key === 'string' && key.trim() ? key.trim() : null });
      send(res, 200, appState(ctx));
      return true;
    }

    if (path === '/api/run' && method === 'GET') {
      send(res, 200, runner.state());
      return true;
    }

    if (path === '/api/run' && method === 'POST') {
      const config = ownNow(ctx);
      const body = await readJson(req);
      const action = body['action'];
      try {
        if (action === 'search') send(res, 202, runner.search(config));
        else if (action === 'dry-run') send(res, 202, runner.dryRun(config));
        else if (action === 'apply') send(res, 202, runner.apply(config));
        else if (action === 'assist') {
          const jobId = Number(body['jobId']);
          if (!Number.isInteger(jobId) || jobId <= 0) throw new HttpError(400, 'jobId is required');
          send(res, 202, runner.assist(config, jobId));
        } else throw new HttpError(400, 'action must be search, dry-run, apply or assist');
      } catch (err) {
        refuse(err);
      }
      return true;
    }

    if (method === 'POST' && path === '/api/run/reviewed') {
      const config = ownNow(ctx);
      if (!dryRunDone(config.profile.id)) throw new HttpError(409, 'Do a practice run first, then look over the filled forms.');
      settings.update({ dryRunReviewedAt: new Date().toISOString() });
      send(res, 200, appState(ctx));
      return true;
    }

    if (method === 'POST' && (path === '/api/run/assist-submitted' || path === '/api/run/assist-cancel')) {
      try {
        send(res, 200, path.endsWith('submitted') ? await runner.assistSubmitted() : await runner.assistCancel());
      } catch (err) {
        refuse(err);
      }
      return true;
    }

    return false;
  };
}
