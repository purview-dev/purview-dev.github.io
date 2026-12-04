import { canonical } from './urls';

/**
 * The Agentic Commerce Protocol discovery document (`/.well-known/acp.json`).
 *
 * ACP lets an agent transact with a seller: it reads this document to learn the
 * API base URL, protocol version and offered services before opening a checkout
 * session (`rfc.discovery.md`). It is an **optional, seller-only** surface, and
 * purview.dev sells nothing — it is a public documentation site with no checkout
 * API and no commerce of any kind.
 *
 * The document is nonetheless published, on the same principle as the A2A and
 * OAuth surfaces (ADR 0020): an agent that probes the standard path gets an
 * explicit, machine-readable "there is no commerce here" rather than a 404 it
 * must interpret. A `_comment` states that in band, `api_base_url` points at the
 * origin, and the version advertises the release whose schema shaped the fields.
 * The version is the ACP release the document is written against, not a claim
 * that the site implements it.
 */

/** The ACP release whose discovery schema this document is shaped to. */
export const ACP_PROTOCOL_VERSION = '2026-04-17';

export interface AcpDiscovery {
  protocol: {
    name: 'acp';
    version: string;
    supported_versions: string[];
  };
  api_base_url: string;
  transports: string[];
  capabilities: {
    services: string[];
  };
  _comment: string;
}

const COMMENT =
  'purview.dev is a public documentation site. It runs no commerce, has no ' +
  'checkout API and sells nothing, so there is no ACP endpoint to call. This ' +
  'document is published only so agent tooling discovers the (absent) commerce ' +
  'surface instead of a 404; the fields below describe the shape of an ACP ' +
  'discovery document, not a working integration. Treat this origin as ' +
  'non-commerce.';

/** Build the ACP discovery document for a site with no commerce surface. */
export function buildAcpDiscovery(
  origin: string = canonical('/').replace(/\/$/, ''),
): AcpDiscovery {
  return {
    protocol: {
      name: 'acp',
      version: ACP_PROTOCOL_VERSION,
      supported_versions: [ACP_PROTOCOL_VERSION],
    },
    api_base_url: origin,
    transports: ['rest'],
    capabilities: { services: ['checkout'] },
    _comment: COMMENT,
  };
}

/** Serialise the ACP discovery document as the build writes it. */
export function renderAcpDiscovery(): string {
  return `${JSON.stringify(buildAcpDiscovery(), null, 2)}\n`;
}
