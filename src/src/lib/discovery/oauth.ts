import { SITE } from '../site';
import { canonical, authMdUrl } from './urls';

/**
 * OAuth discovery metadata for an origin that has nothing to protect.
 *
 * Two standards describe how an agent authenticates to a service:
 *
 * - **OAuth 2.0 Authorization Server Metadata** (RFC 8414, also served by OIDC
 *   Discovery at `/.well-known/openid-configuration`), which describes the
 *   server that issues tokens;
 * - **OAuth 2.0 Protected Resource Metadata** (RFC 9728), which describes the
 *   resource those tokens are for and names the authorization server(s).
 *
 * purview.dev has **neither**: it is a public, read-only static site with no
 * login, no protected resource and therefore no authorization server (ADR 0001,
 * ADR 0019). As with the A2A card, the documents are still published so agent
 * tooling resolves the standard paths to a truthful answer — "nothing here
 * requires a credential" — instead of a 404. Because there is no server behind
 * them, each document says so in a machine-readable `_comment`, and the
 * endpoints it names are reserved, non-operational paths; the protected-resource
 * document points an agent at `/auth.md` for the human-readable explanation.
 *
 * See `docs/decisions/0020-oauth-and-agent-discovery.md`.
 */

export interface OAuthAuthorizationServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  grant_types_supported: string[];
  response_types_supported: string[];
  scopes_supported: string[];
  token_endpoint_auth_methods_supported: string[];
  _comment: string;
}

export interface OAuthProtectedResourceMetadata {
  resource: string;
  authorization_servers: string[];
  scopes_supported: string[];
  resource_name: string;
  resource_documentation: string;
  _comment: string;
}

const AUTHORIZATION_SERVER_COMMENT =
  'purview.dev is a public, read-only static site. It issues no credentials and ' +
  'has no login, so there is no authorization server behind this document. The ' +
  'endpoints below are reserved, non-operational paths published only so OAuth ' +
  'tooling can discover the (empty) surface; do not run a flow against them. ' +
  'Every resource on this site is public and needs no token. See ' +
  'https://purview.dev/auth.md.';

const PROTECTED_RESOURCE_COMMENT =
  'purview.dev protects no resource: the whole site is public and anonymous, so ' +
  'no bearer token is ever required. This document is published per RFC 9728 so ' +
  'an agent discovers that fact rather than assuming a resource it cannot read. ' +
  'authorization_servers self-references the origin, whose metadata is likewise ' +
  'a no-auth stub. See the resource documentation for the explanation.';

/** RFC 8414 authorization-server metadata for a site that has no such server. */
export function buildOAuthAuthorizationServer(
  origin: string = canonical('/').replace(/\/$/, ''),
): OAuthAuthorizationServerMetadata {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    jwks_uri: `${origin}/.well-known/jwks.json`,
    grant_types_supported: ['authorization_code'],
    response_types_supported: ['code'],
    scopes_supported: ['read'],
    token_endpoint_auth_methods_supported: ['none'],
    _comment: AUTHORIZATION_SERVER_COMMENT,
  };
}

/** RFC 9728 protected-resource metadata for a site that protects nothing. */
export function buildOAuthProtectedResource(
  origin: string = canonical('/').replace(/\/$/, ''),
): OAuthProtectedResourceMetadata {
  return {
    resource: origin,
    authorization_servers: [origin],
    scopes_supported: ['read'],
    resource_name: `${SITE.fullName} website and documentation`,
    resource_documentation: authMdUrl(),
    _comment: PROTECTED_RESOURCE_COMMENT,
  };
}

/** Serialise the authorization-server metadata as the build writes it. */
export function renderOAuthAuthorizationServer(): string {
  return `${JSON.stringify(buildOAuthAuthorizationServer(), null, 2)}\n`;
}

/** Serialise the protected-resource metadata as the build writes it. */
export function renderOAuthProtectedResource(): string {
  return `${JSON.stringify(buildOAuthProtectedResource(), null, 2)}\n`;
}
