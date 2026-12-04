import { describe, expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';

import { validateWebBotAuthDirectory } from '../../../scripts/discovery/validate';
import {
  WEB_BOT_AUTH_COMPONENTS,
  WEB_BOT_AUTH_PUBLIC_KEY,
  type WebBotAuthKey,
  buildWebBotAuthDirectory,
  renderWebBotAuthDirectory,
  signatureBase,
  signatureParams,
  signBotRequest,
} from '../../../src/lib/discovery/web-bot-auth';

/**
 * Web Bot Auth (ADR 0021): the JWKS directory this origin publishes, and the
 * signer that stamps its outbound bot requests.
 */

describe('Web Bot Auth directory', () => {
  test('carries the committed Ed25519 public key with its material', () => {
    const directory = buildWebBotAuthDirectory();
    expect(directory.keys).toHaveLength(1);
    const key = directory.keys[0]!;
    expect(key.kty).toBe('OKP');
    expect(key.crv).toBe('Ed25519');
    expect(typeof key.x).toBe('string');
    expect(key.x).toBe(WEB_BOT_AUTH_PUBLIC_KEY.x);
    // The public key must never carry private material.
    expect(key.d).toBeUndefined();
  });

  test('renders a JWKS document that passes discovery:validate', () => {
    const json = renderWebBotAuthDirectory();
    expect(json.endsWith('\n')).toBe(true);
    expect(validateWebBotAuthDirectory(json)).toEqual([]);
  });

  test('rejects a directory with no keys or an incomplete key', () => {
    expect(validateWebBotAuthDirectory('{"keys":[]}')).toEqual([
      'Web Bot Auth directory contains no keys.',
    ]);
    expect(validateWebBotAuthDirectory('{"keys":[{"kty":"OKP","crv":"Ed25519"}]}')).toContain(
      'Web Bot Auth key[0] (OKP) is missing "crv"/"x".',
    );
  });
});

describe('HTTP Message Signatures', () => {
  test('the signature base covers the method, authority and path', () => {
    const base = signatureBase({
      method: 'POST',
      url: 'https://api.indexnow.org/indexnow',
      created: 1_700_000_000,
      keyId: 'kid-1',
      algorithm: 'ed25519',
    });
    expect(base).toContain('"@method": POST');
    expect(base).toContain('"@authority": api.indexnow.org');
    expect(base).toContain('"@path": /indexnow');
    expect(base).toContain(
      `"@signature-params": ${signatureParams(WEB_BOT_AUTH_COMPONENTS, 1_700_000_000, 'kid-1', 'ed25519')}`,
    );
  });

  test('signBotRequest adds Signature-Agent / Signature-Input / Signature', async () => {
    const { privateKey } = generateKeyPairSync('ed25519');
    const privateJwk = {
      ...privateKey.export({ format: 'jwk' }),
      kid: 'kid-test',
    } as WebBotAuthKey;
    const headers = await signBotRequest(
      { 'Content-Type': 'application/json' },
      {
        method: 'POST',
        url: 'https://api.indexnow.org/indexnow',
        privateJwk,
        now: 1_700_000_000,
      },
    );
    expect(headers.get('Signature-Agent')).toBe('"https://purview.dev"');
    expect(headers.get('Signature-Input')).toContain('sig1=("@method" "@authority" "@path")');
    expect(headers.get('Signature-Input')).toContain('keyid="kid-test"');
    expect(headers.get('Signature')).toMatch(/^sig1=:[A-Za-z0-9_-]+:$/);
    // The original header is preserved.
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  test('signBotRequest leaves the request untouched without a key', async () => {
    const headers = await signBotRequest(
      { 'Content-Type': 'application/json' },
      { method: 'POST', url: 'https://api.indexnow.org/indexnow', privateJwk: null },
    );
    expect(headers.get('Signature')).toBeNull();
    expect(headers.get('Signature-Agent')).toBeNull();
  });
});
