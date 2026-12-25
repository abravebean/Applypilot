import { chmodSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ownerOnly } from '../src/owner-only.ts';

const mode = (p: string) => statSync(p).mode & 0o777;

describe.skipIf(process.platform === 'win32')('files the runner saves', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ap-owner-'));
  const before = process.umask();
  afterEach(() => {
    process.umask(before);
    rmSync(dir, { recursive: true, force: true });
  });

  it('are closed to other accounts, and so is the folder of earlier runs', () => {
    const home = join(dir, '.applypilot');
    mkdirSync(home);
    chmodSync(home, 0o755);
    ownerOnly(home);
    expect(mode(home)).toBe(0o700);
    mkdirSync(join(home, 'runs'));
    writeFileSync(join(home, 'runs', 'answers.json'), '{}');
    expect([mode(join(home, 'runs')), mode(join(home, 'runs', 'answers.json'))]).toEqual([0o700, 0o600]);
    expect(() => ownerOnly(join(dir, 'missing'))).not.toThrow();
  });
});
