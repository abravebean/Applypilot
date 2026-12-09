/**
 * robots.txt: the crawler reads a path only if the host's robots.txt allows it for our user agent
 * (or for "*" when no group names us). Longest matching rule wins; Allow wins a tie (RFC 9309).
 */
export interface RobotsRules {
  allow: string[];
  disallow: string[];
}

export const BOT_TOKEN = 'applypilotbot';

export function parseRobots(text: string, token = BOT_TOKEN): RobotsRules {
  const groups: Array<{ agents: string[]; rules: RobotsRules }> = [];
  let current: { agents: string[]; rules: RobotsRules } | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: { allow: [], disallow: [] } };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === 'allow' && value) current.rules.allow.push(value);
    if (key === 'disallow' && value) current.rules.disallow.push(value);
  }
  // Our group is one that names our product token exactly ("ApplyPilotBot", any case); "bot" or "" is not us.
  const mine = groups.filter((g) => g.agents.some((a) => a === token));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  return {
    allow: chosen.flatMap((g) => g.rules.allow),
    disallow: chosen.flatMap((g) => g.rules.disallow),
  };
}

function ruleMatches(rule: string, path: string): boolean {
  const anchored = rule.endsWith('$');
  const body = anchored ? rule.slice(0, -1) : rule;
  const re = new RegExp(`^${body.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}${anchored ? '$' : ''}`);
  return re.test(path);
}

export function isAllowed(rules: RobotsRules, pathAndQuery: string): boolean {
  let best = -1;
  let allowed = true;
  for (const r of rules.disallow) {
    if (ruleMatches(r, pathAndQuery) && r.length > best) {
      best = r.length;
      allowed = false;
    }
  }
  for (const r of rules.allow) {
    if (ruleMatches(r, pathAndQuery) && r.length >= best) {
      best = r.length;
      allowed = true;
    }
  }
  return allowed;
}

/** Cached per host between runs; refreshed after this many days. */
export const ROBOTS_MAX_AGE_DAYS = 7;

export interface RobotsCacheEntry {
  day: string;
  rules: RobotsRules | 'unreachable';
}

export type RobotsFetch = (url: string) => Promise<{ status: number; text: string }>;

export class Robots {
  private readonly cache: Record<string, RobotsCacheEntry>;
  private readonly today: string;
  private readonly fetchText: RobotsFetch;
  private readonly inflight = new Map<string, Promise<RobotsCacheEntry>>();

  constructor(cache: Record<string, RobotsCacheEntry>, today: string, fetchText: RobotsFetch) {
    this.cache = cache;
    this.today = today;
    this.fetchText = fetchText;
  }

  private fresh(e: RobotsCacheEntry | undefined): boolean {
    if (!e) return false;
    const age = (Date.parse(this.today) - Date.parse(e.day)) / 86_400_000;
    // An unreachable robots.txt is retried the next day, not trusted for a week.
    return age < (e.rules === 'unreachable' ? 1 : ROBOTS_MAX_AGE_DAYS);
  }

  private async load(host: string): Promise<RobotsCacheEntry> {
    let entry: RobotsCacheEntry;
    try {
      const res = await this.fetchText(`https://${host}/robots.txt`);
      // 4xx: no robots.txt, everything allowed. 5xx and 429: the site is unwell or busy; stay away
      // (RFC 9309 §2.3.1.4) and ask again next run.
      if (res.status >= 500 || res.status === 429) entry = { day: this.today, rules: 'unreachable' };
      else if (res.status >= 400) entry = { day: this.today, rules: { allow: [], disallow: [] } };
      else entry = { day: this.today, rules: parseRobots(res.text) };
    } catch {
      entry = { day: this.today, rules: 'unreachable' };
    }
    this.cache[host] = entry;
    return entry;
  }

  /** 'unreachable' means robots.txt couldn't be read this run: don't read the board, but don't hold it against it. */
  async check(url: string): Promise<'allowed' | 'disallowed' | 'unreachable'> {
    const u = new URL(url);
    let entry = this.cache[u.host];
    if (!this.fresh(entry)) {
      let p = this.inflight.get(u.host);
      if (!p) {
        p = this.load(u.host);
        this.inflight.set(u.host, p);
      }
      entry = await p;
    }
    if (entry!.rules === 'unreachable') return 'unreachable';
    return isAllowed(entry!.rules, u.pathname + u.search) ? 'allowed' : 'disallowed';
  }

  async allows(url: string): Promise<boolean> {
    return (await this.check(url)) === 'allowed';
  }

  snapshot(): Record<string, RobotsCacheEntry> {
    return this.cache;
  }
}
