import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { assembleToken, claimsPayload, newClaims } from '@applypilot/core/apply/approval.ts';

/**
 * Where approvals live on the approver's computer. The private key never goes in the repo or in data/.
 *  - ~/.applypilot/approver.key  Ed25519 private key, encrypted with a passphrase only Kevin knows
 *  - ~/.applypilot/approver.pub  its public key (one per line; what real runs trust)
 *  - ~/.applypilot/approvals/<applicationId>.token  one signed approval per application (ids include the person,
 *    so one folder serves every profile, whatever folder the app or CLI runs from)
 */
export const approverDir = () => process.env['APPLYPILOT_APPROVER_DIR'] || join(homedir(), '.applypilot');
export const approverKeyPath = () => join(approverDir(), 'approver.key');
export const approverPubPath = () => join(approverDir(), 'approver.pub');
export const defaultApprovalsDir = () => process.env['APPLYPILOT_APPROVALS_DIR'] || join(approverDir(), 'approvals');

export function readTrustedKeys(path = approverPubPath()): string[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

export function readToken(dir: string, applicationId: string): string | null {
  if (!/^app_[0-9a-f]+$/.test(applicationId)) return null;
  const path = join(dir, `${applicationId}.token`);
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : null;
}

/** Makes the approver key pair. Refuses to overwrite an existing key. */
export function generateApproverKey(passphrase: string): { publicKey: string; keyPath: string; pubPath: string } {
  if (passphrase.length < 12) throw new Error('Use a passphrase of at least 12 characters');
  const keyPath = approverKeyPath();
  const pubPath = approverPubPath();
  if (existsSync(keyPath)) throw new Error(`${keyPath} already exists; delete it first to make a new key`);
  mkdirSync(dirname(keyPath), { recursive: true, mode: 0o700 });
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase }), { mode: 0o600 });
  chmodSync(keyPath, 0o600);
  const pub = publicKey.export({ format: 'jwk' }).x!;
  writeFileSync(pubPath, `# ApplyPilot approver public key (safe to share)\n${pub}\n`);
  return { publicKey: pub, keyPath, pubPath };
}

/** Signs one approval with the passphrase-protected key. Throws on a wrong passphrase. */
export function signApproval(o: { applicationId: string; valuesHash: string; ttlHours: number; passphrase: string; keyPath?: string }): string {
  const key = createPrivateKey({ key: readFileSync(o.keyPath ?? approverKeyPath()), passphrase: o.passphrase });
  const payload = claimsPayload(newClaims(o));
  return assembleToken(payload, new Uint8Array(sign(null, Buffer.from(payload), key)));
}

export function writeToken(dir: string, applicationId: string, token: string): string {
  if (!/^app_[0-9a-f]+$/.test(applicationId)) throw new Error(`Not an application id: ${applicationId}`);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${applicationId}.token`);
  writeFileSync(path, `${token}\n`, { mode: 0o600 });
  return path;
}
