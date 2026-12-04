import { siteOrigin } from './urls';

/**
 * Web Bot Auth (`/.well-known/http-message-signatures-directory`) — ADR 0021.
 *
 * [Web Bot Auth](https://datatracker.ietf.org/wg/webbotauth/about/) lets a site
 * prove that a request it *sends* came from it: the agent publishes its public
 * signing keys in a JWKS at a well-known path, then signs each outbound request
 * with the matching private key and names itself in `Signature-Agent`. A
 * receiving site verifies the signature against the published key set.
 *
 * purview.dev sends bot requests too — `discovery:indexnow` POSTs new URLs to the
 * IndexNow endpoint — so the origin publishes a JWKS directory and signs that
 * request with `Signature-Agent` / `Signature-Input` / `Signature` headers
 * (RFC 9421 / draft-meunier-http-message-signatures). The **public** key below is
 * committed so the directory always resolves; the **private** key is a deploy
 * secret (`WEB_BOT_AUTH_PRIVATE_JWK`) — generate a pair with
 * `bun run web-bot-auth:key`. Without the secret the request is still sent, just
 * unsigned.
 */

/** A JSON Web Key. Only the fields a directory or signer needs are modelled. */
export interface WebBotAuthKey {
  kty: string;
  crv?: string;
  x?: string;
  n?: string;
  e?: string;
  alg?: string;
  use?: string;
  kid?: string;
  /** Present only on the private key. */
  d?: string;
}

export interface WebBotAuthDirectory {
  keys: WebBotAuthKey[];
}

/**
 * The origin's committed Ed25519 public key (RFC 8037). Generated with
 * `bun run web-bot-auth:key`; replace it (and the matching secret) if the key is
 * ever rotated.
 */
export const WEB_BOT_AUTH_PUBLIC_KEY: WebBotAuthKey = {
  kty: 'OKP',
  crv: 'Ed25519',
  x: 'YoIrj7Zwdn5PBUE_owV6oNo6uRAixuXNw8UxbbdV8ls',
  alg: 'Ed25519',
  use: 'sig',
  kid: 'tKATEUuaYpEzz2RCTSPE6KsUY0Pp6aYaHuzCL6Mt298',
};

/** The environment variable holding the Ed25519 private JWK that signs requests. */
export const WEB_BOT_AUTH_PRIVATE_KEY_ENV = 'WEB_BOT_AUTH_PRIVATE_JWK';

/** The JWKS directory this origin publishes. */
export function buildWebBotAuthDirectory(
  keys: readonly WebBotAuthKey[] = [WEB_BOT_AUTH_PUBLIC_KEY],
): WebBotAuthDirectory {
  return { keys: [...keys] };
}

/** Serialise the JWKS directory as the build writes it. */
export function renderWebBotAuthDirectory(): string {
  return `${JSON.stringify(buildWebBotAuthDirectory(), null, 2)}\n`;
}

/** The `Signature-Agent` value: this origin as the agent that signs its requests. */
export function signatureAgent(): string {
  return `"${siteOrigin()}"`;
}

/** Covered components of the signature, in the order they are signed. */
export const WEB_BOT_AUTH_COMPONENTS = ['@method', '@authority', '@path'] as const;

/** The signature base for the covered components and their parameters. */
export function signatureBase(options: {
  method: string;
  url: URL | string;
  created: number;
  keyId: string;
  algorithm: string;
  components?: readonly string[];
  label?: string;
}): string {
  const url = typeof options.url === 'string' ? new URL(options.url) : options.url;
  const components = options.components ?? WEB_BOT_AUTH_COMPONENTS;
  const lines = components.map((component) => {
    let value = '';
    switch (component) {
      case '@method':
        value = options.method.toUpperCase();
        break;
      case '@authority':
        value = url.host;
        break;
      case '@path':
        value = url.pathname;
        break;
      case '@target-uri':
        value = url.toString();
        break;
      default:
        value = '';
    }
    return `"${component}": ${value}`;
  });
  lines.push(
    `"@signature-params": ${signatureParams(components, options.created, options.keyId, options.algorithm)}`,
  );
  return lines.join('\n');
}

/** The `(...);created=…;keyid=…;alg=…` parameter string (without the label). */
export function signatureParams(
  components: readonly string[],
  created: number,
  keyId: string,
  algorithm: string,
): string {
  const inner = components.map((component) => `"${component}"`).join(' ');
  return `(${inner});created=${created};keyid="${keyId}";alg="${algorithm}"`;
}

/** The private Ed25519 JWK configured for signing, or null when none is set. */
export function readPrivateKey(): WebBotAuthKey | null {
  const raw = process.env[WEB_BOT_AUTH_PRIVATE_KEY_ENV];
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as WebBotAuthKey).d === 'string'
    ) {
      return parsed as WebBotAuthKey;
    }
  } catch {
    // A malformed secret is treated as "no key": sending an unsigned request is
    // better than crashing the deploy.
  }
  return null;
}

/** Sign UTF-8 text with an Ed25519 private JWK, returning a base64url signature. */
async function signEd25519(base: string, privateJwk: WebBotAuthKey): Promise<string> {
  const key = await crypto.subtle.importKey(
    'jwk',
    privateJwk as JsonWebKey,
    { name: 'Ed25519' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('Ed25519', key, new TextEncoder().encode(base));
  return Buffer.from(signature).toString('base64url');
}

/**
 * Add Web Bot Auth headers (`Signature-Agent`, `Signature-Input`, `Signature`) to
 * an outbound request when a private key is configured. When none is, the headers
 * are returned unchanged — the request still goes out, unsigned.
 */
export async function signBotRequest(
  headers: HeadersInit,
  options: { method: string; url: string; privateJwk?: WebBotAuthKey | null; now?: number },
): Promise<Headers> {
  const out = new Headers(headers);
  const privateJwk = options.privateJwk ?? readPrivateKey();
  if (!privateJwk) {
    return out;
  }
  const keyId = privateJwk.kid ?? WEB_BOT_AUTH_PUBLIC_KEY.kid ?? '';
  const created = options.now ?? Math.floor(Date.now() / 1000);
  const label = 'sig1';
  const base = signatureBase({
    method: options.method,
    url: options.url,
    created,
    keyId,
    algorithm: 'ed25519',
  });
  const signature = await signEd25519(base, privateJwk);
  const params = signatureParams(WEB_BOT_AUTH_COMPONENTS, created, keyId, 'ed25519');
  out.set('Signature-Agent', signatureAgent());
  out.set('Signature-Input', `${label}=${params}`);
  out.set('Signature', `${label}=:${signature}:`);
  return out;
}
