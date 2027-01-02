import { generateKeyPairSync, createPrivateKey, sign, type KeyPairKeyObjectResult } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import type { SigningKey, PublicKey } from './index';

export type KeyRef = { kind: 'enclave' | 'software' | 'dpapi'; ref: string; jwk: PublicKey };

// DPAPI uses the signed-in Windows user's profile. No secrets in arguments or environment.
function protect(value: string, action: 'Protect' | 'Unprotect') {
  const result = spawnSync(
    join(
      process.env['SystemRoot'] ?? 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    ),
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$ErrorActionPreference = "Stop"; Add-Type -AssemblyName System.Security; $data = [Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${action}($data, $null, 'CurrentUser'))`,
    ],
    { input: value, encoding: 'utf8', timeout: 10000, windowsHide: true },
  );
  if (result.status !== 0 || !result.stdout.trim()) throw new Error('Windows key protection failed');
  return result.stdout.trim();
}

function supportsMLDSA() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  return major > 24 || (major === 24 && minor >= 6);
}

export class UnsupportedKeyError extends Error {}

export function createKey(helper?: string): KeyRef {
  if (helper && existsSync(helper)) {
    const output = spawnSync(helper, [], { input: '', encoding: 'utf8', timeout: 10000 });
    if (output.status !== 2) {
      const [ref, raw] = (output.stdout ?? '').trim().split('\n');
      if (output.status !== 0 || !ref || !raw) throw new Error('Secure Enclave key creation failed.');
      const pub = Buffer.from(raw, 'base64');
      if (pub.length !== 2592) throw new Error('Invalid Secure Enclave public key.');
      return { kind: 'enclave', ref, jwk: { alg: 'ML-DSA-87', kty: 'AKP', pub: pub.toString('base64url') } };
    }
  }
  // ML-DSA key generation and JWK export require a recent Node runtime.
  const ml = supportsMLDSA();
  const pair =
    ml ?
      (generateKeyPairSync as (type: string) => KeyPairKeyObjectResult)('ml-dsa-87')
    : generateKeyPairSync('ec', { namedCurve: 'secp384r1' });
  const { x, y, pub } = pair.publicKey.export({ format: 'jwk' }) as { x?: string; y?: string; pub?: string };
  const jwk: PublicKey =
    ml ? { alg: 'ML-DSA-87', kty: 'AKP', pub: pub! } : { crv: 'P-384', kty: 'EC', x: x!, y: y! };
  const ref = pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  return process.platform === 'win32' ?
      { kind: 'dpapi', ref: protect(ref, 'Protect'), jwk }
    : { kind: 'software', ref, jwk };
}

export function signer(key: KeyRef, helper?: string): SigningKey {
  // A different installation of lim (or nvm) may use an older Node.
  if (key.kind !== 'enclave' && key.jwk.kty === 'AKP' && !supportsMLDSA())
    throw new UnsupportedKeyError(
      'This session requires Node 24.6 or later. Switch back to that runtime or run lim login to enroll a new key.',
    );
  return {
    jwk: key.jwk,
    async sign(input) {
      if (key.kind === 'enclave') {
        if (!helper) throw new Error('Missing Secure Enclave helper');
        const result = spawnSync(helper, [], {
          input: key.ref + '\n' + Buffer.from(input).toString(),
          encoding: 'utf8',
          timeout: 10000,
        });
        if (result.status !== 0) throw new Error('Secure Enclave signing failed.');
        return Buffer.from(result.stdout.trim(), 'base64');
      }
      const ref = key.kind === 'dpapi' ? protect(key.ref, 'Unprotect') : key.ref;
      const privateKey = createPrivateKey({ key: Buffer.from(ref, 'base64'), type: 'pkcs8', format: 'der' });
      return key.jwk.kty === 'AKP' ?
          sign(null, input, privateKey)
        : sign('sha384', input, { key: privateKey, dsaEncoding: 'ieee-p1363' });
    },
  };
}
