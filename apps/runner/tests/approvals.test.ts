import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { verifyApproval } from '@applypilot/core/apply/approval.ts';
import { generateApproverKey, readToken, readTrustedKeys, signApproval, writeToken } from '../src/approvals.ts';

describe('approver key on disk', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'approver-'));
    process.env['APPLYPILOT_APPROVER_DIR'] = dir;
  });
  afterEach(() => {
    delete process.env['APPLYPILOT_APPROVER_DIR'];
  });

  it('signs with the passphrase, and real runs trust the public key it wrote', async () => {
    generateApproverKey('correct horse battery');
    const token = signApproval({ applicationId: 'app_ab12', valuesHash: 'v', ttlHours: 1, passphrase: 'correct horse battery' });
    expect(await verifyApproval(token, { applicationId: 'app_ab12', valuesHash: 'v', trustedKeys: readTrustedKeys() })).toMatchObject({ ok: true });
  });

  it('a wrong passphrase signs nothing', () => {
    generateApproverKey('correct horse battery');
    expect(() => signApproval({ applicationId: 'app_ab12', valuesHash: 'v', ttlHours: 1, passphrase: 'guessed passphrase' })).toThrow();
  });

  it('never overwrites an existing key, and wants a real passphrase', () => {
    expect(() => generateApproverKey('short')).toThrow(/12 characters/);
    generateApproverKey('correct horse battery');
    expect(() => generateApproverKey('another long passphrase')).toThrow(/already exists/);
  });

  it('no key file means no trusted keys', () => {
    expect(readTrustedKeys(join(dir, 'missing.pub'))).toEqual([]);
  });

  it('tokens are stored per application id, and odd ids are refused', () => {
    writeToken(join(dir, 'approvals'), 'app_ab12', 'tok');
    expect(readToken(join(dir, 'approvals'), 'app_ab12')).toBe('tok');
    expect(readToken(join(dir, 'approvals'), '../etc/passwd')).toBeNull();
    expect(() => writeToken(join(dir, 'approvals'), '../x', 'tok')).toThrow();
  });
});
