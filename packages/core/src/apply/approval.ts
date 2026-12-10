/**
 * Approval tokens: the only way to get a SubmitPermit, and nothing submits without a SubmitPermit.
 *
 * Kevin holds an Ed25519 private key (passphrase-protected, on his own computer, never in the repo). A token is
 * his signature over one application id, the fingerprint of the exact values the dry run filled, an expiry and
 * a one-time nonce. Code that submits holds only public keys, so it can check a token but never make one.
 * Without a trusted key, a token, a matching application and identical values, there is no permit.
 *
 * Threat model: this stops accidental and unsupervised submission (an agent or cron job "forgetting" the dry-run
 * rule, a stale approval reused for a changed form). It can't stop someone who has both the private key and its
 * passphrase.
 */

declare const permitBrand: unique symbol;
/** Proof that a valid approval token was checked for this application and these values. Only verifyApproval makes one. */
export interface SubmitPermit {
  readonly [permitBrand]: true;
  readonly applicationId: string;
  readonly valuesHash: string;
  readonly nonce: string;
  readonly expiresAt: string;
}

/** Permits verifyApproval issued in this process. A cast object is not in here. */
const issued = new WeakSet<object>();

export interface ApprovalClaims {
  v: 1;
  app: string;
  values: string;
  exp: string;
  nonce: string;
}

const subtle = () => globalThis.crypto.subtle;
const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string): Uint8Array<ArrayBuffer> => {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('not base64url');
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** The bytes a token signs. Shared with the CLI that signs with node:crypto. */
export function claimsPayload(claims: ApprovalClaims): string {
  return b64url(new TextEncoder().encode(JSON.stringify(claims)));
}

export function newClaims(o: { applicationId: string; valuesHash: string; ttlHours: number; now?: Date }): ApprovalClaims {
  if (!(o.ttlHours > 0 && o.ttlHours <= 24 * 14)) throw new Error('ttlHours must be between 0 and 336');
  const now = o.now ?? new Date();
  const nonce = b64url(globalThis.crypto.getRandomValues(new Uint8Array(12)));
  return { v: 1, app: o.applicationId, values: o.valuesHash, exp: new Date(now.getTime() + o.ttlHours * 3_600_000).toISOString(), nonce };
}

export const assembleToken = (payload: string, signature: Uint8Array) => `${payload}.${b64url(signature)}`;

/** Signs a token with a Web Crypto private key (tests, or a browser-held key). The CLI signs the same payload with node:crypto. */
export async function createApprovalToken(privateKey: CryptoKey, o: { applicationId: string; valuesHash: string; ttlHours: number; now?: Date }): Promise<string> {
  const payload = claimsPayload(newClaims(o));
  const sig = await subtle().sign('Ed25519', privateKey, new TextEncoder().encode(payload));
  return assembleToken(payload, new Uint8Array(sig));
}

/** A public key as text (raw 32 bytes, base64url): what goes in the trusted-keys file. */
export async function publicKeyText(publicKey: CryptoKey): Promise<string> {
  return b64url(new Uint8Array(await subtle().exportKey('raw', publicKey)));
}

export type ApprovalCheck = { ok: true; permit: SubmitPermit } | { ok: false; reason: string };

export async function verifyApproval(
  token: string | null | undefined,
  expect: { applicationId: string; valuesHash: string; trustedKeys: string[]; now?: Date },
): Promise<ApprovalCheck> {
  const no = (reason: string): ApprovalCheck => ({ ok: false, reason });
  if (!token?.trim()) return no('No approval token for this application. Review the dry run, then approve it.');
  const keys = expect.trustedKeys.map((k) => k.trim()).filter(Boolean);
  if (!keys.length) return no('No approver key on this computer, so nothing can be approved. Run the approver setup first.');
  const parts = token.trim().split('.');
  if (parts.length !== 2) return no('Approval token is malformed.');
  const [payload, sigText] = parts as [string, string];
  let claims: ApprovalClaims;
  let sig: Uint8Array<ArrayBuffer>;
  try {
    claims = JSON.parse(new TextDecoder().decode(fromB64url(payload))) as ApprovalClaims;
    sig = fromB64url(sigText);
  } catch {
    return no('Approval token is malformed.');
  }
  let signed = false;
  for (const k of keys) {
    try {
      const key = await subtle().importKey('raw', fromB64url(k), { name: 'Ed25519' }, false, ['verify']);
      if (await subtle().verify('Ed25519', key, sig, new TextEncoder().encode(payload))) signed = true;
    } catch {
      // a broken key line never verifies anything
    }
  }
  if (!signed) return no('Approval token signature does not match a trusted approver key.');
  if (claims.v !== 1 || typeof claims.app !== 'string' || typeof claims.values !== 'string' || typeof claims.nonce !== 'string' || !claims.nonce) {
    return no('Approval token is malformed.');
  }
  if (claims.app !== expect.applicationId) return no('Approval token is for another application.');
  if (claims.values !== expect.valuesHash) return no('Form values changed since the dry run that was approved. Run the dry run again and review the new values.');
  const exp = Date.parse(claims.exp);
  if (!Number.isFinite(exp) || exp <= (expect.now ?? new Date()).getTime()) return no('Approval token expired. Approve it again.');
  const permit = Object.freeze({ applicationId: claims.app, valuesHash: claims.values, nonce: claims.nonce, expiresAt: claims.exp }) as unknown as SubmitPermit;
  issued.add(permit);
  return { ok: true, permit };
}

/** Checked right before pressing submit: the permit is real and is for this application and these values. */
export function assertPermit(permit: SubmitPermit, applicationId: string, valuesHash: string): void {
  if (typeof permit !== 'object' || permit === null || !issued.has(permit)) throw new Error('Submit permit was not issued by verifyApproval: refusing to submit');
  if (permit.applicationId !== applicationId || permit.valuesHash !== valuesHash) throw new Error('Submit permit is for another application or other values: refusing to submit');
}
