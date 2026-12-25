import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Run = { number: number; jobs: Record<string, string | null> };

/** Runs scripts/publish-turn.sh as run 50, with stand-ins for the live site and GitHub (null: can't be reached). */
function turn(live: string | null, runs: Run[] | null): string {
  const bin = mkdtempSync(join(tmpdir(), 'turn-'));
  const program = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  writeFileSync(join(bin, 'live.json'), live ?? '');
  program('curl', live === null ? 'exit 22' : `cat ${bin}/live.json`);
  // `gh api <path> --jq <filter>`: the filter is the real one, run on the stand-in's answer.
  for (const r of runs ?? []) writeFileSync(join(bin, `${r.number}.json`), JSON.stringify({ jobs: Object.entries(r.jobs).map(([name, conclusion]) => ({ name, conclusion })) }));
  writeFileSync(join(bin, 'runs.json'), JSON.stringify({ workflow_runs: (runs ?? []).map((r) => ({ id: r.number, run_number: r.number })) }));
  program('gh', runs === null ? 'exit 1' : `case "$2" in *workflows*) f=runs.json ;; *) f=$(basename "$(dirname "$2")").json ;; esac\nexec jq -r "$4" "${bin}/$f"`);
  const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, LIVE: 'https://site.test/', GITHUB_RUN_NUMBER: '50', GITHUB_REPOSITORY: 'a/b' };
  return execFileSync('bash', [join(import.meta.dirname, '../../../scripts/publish-turn.sh')], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

const ready = { newest: 'success', test: 'success', build: 'success', publish: null };

describe('which run publishes the site', () => {
  it('this one, when what is live is older and nothing newer is ready', () => {
    expect(turn('{"run":49}', [{ number: 49, jobs: ready }, { number: 50, jobs: ready }])).toBe('true');
    expect(turn('{"run":49}', [{ number: 51, jobs: { ...ready, build: null } }, { number: 52, jobs: { ...ready, test: 'failure', publish: 'skipped' } }])).toBe('true');
    expect(turn('{"run":49}', [{ number: 51, jobs: { newest: 'success', test: 'skipped', build: 'skipped', publish: 'skipped' } }])).toBe('true');
    expect(turn('{"run":49}', [{ number: 51, jobs: { ...ready, publish: 'failure' } }])).toBe('true');
  });
  it('not this one, when a newer one is live, waiting its turn or published', () => {
    expect(turn('{"run":51}', [])).toBe('false');
    expect(turn('{"run":49}', [{ number: 52, jobs: { ...ready, build: null } }, { number: 51, jobs: ready }])).toBe('false');
    expect(turn('{"run":49}', [{ number: 51, jobs: { ...ready, publish: 'success' } }])).toBe('false');
  });
  it('this one, when the site or GitHub gives no answer, or a site from before runs were numbered', () => {
    expect(turn(null, null)).toBe('true');
    expect(turn('<html>busy</html>', [])).toBe('true');
    expect(turn('{"build":"abc"}', [])).toBe('true');
  });
});
