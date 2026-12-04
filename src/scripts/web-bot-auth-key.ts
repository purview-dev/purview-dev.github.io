import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * `bun run web-bot-auth:key`
 *
 * Generate the Ed25519 key pair behind Web Bot Auth (ADR 0021). The **public**
 * key is printed in the JWK form that goes into
 * `lib/discovery/web-bot-auth.ts` (the committed
 * `/.well-known/http-message-signatures-directory`); the **private** key is
 * written to `src/.cache/web-bot-auth/private.jwk` (gitignored) so it can be set
 * as the `WEB_BOT_AUTH_PRIVATE_JWK` repository secret that signs outbound
 * requests. Neither key is committed: only the operator places the private half
 * in the secret store.
 */

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pub = publicKey.export({ format: 'jwk' }) as { kty: string; crv: string; x: string };
const priv = privateKey.export({ format: 'jwk' });

// RFC 7638 JWK thumbprint: the `kid` receivers use to select the key.
const thumbprint = JSON.stringify({ crv: pub.crv, kty: pub.kty, x: pub.x });
const kid = createHash('sha256').update(thumbprint).digest('base64url');
const publicJwk = { kty: pub.kty, crv: pub.crv, x: pub.x, alg: 'Ed25519', use: 'sig', kid };

const directory = resolve('.cache', 'web-bot-auth');
mkdirSync(directory, { recursive: true });
const privateFile = resolve(directory, 'private.jwk');
writeFileSync(privateFile, `${JSON.stringify(priv, null, 2)}\n`, 'utf8');

console.log('Public key — paste into lib/discovery/web-bot-auth.ts (WEB_BOT_AUTH_PUBLIC_KEY):\n');
console.log(JSON.stringify(publicJwk, null, 2));
console.log(`\nPrivate key written to ${privateFile}`);
console.log('Set it as the WEB_BOT_AUTH_PRIVATE_JWK repository secret to sign outbound requests.');
