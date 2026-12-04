import { describe, expect, test } from 'bun:test';

import {
  validateOAuthAuthorizationServerMetadata,
  validateOAuthProtectedResourceMetadata,
} from '../../../scripts/discovery/validate';
import {
  buildOAuthAuthorizationServer,
  buildOAuthProtectedResource,
  renderOAuthAuthorizationServer,
  renderOAuthProtectedResource,
} from '../../../src/lib/discovery/oauth';

/**
 * purview.dev has no login and protects nothing, so the OAuth discovery
 * documents exist to say exactly that. These tests pin the fields the readiness
 * check looks for and the "no credential required" statement (ADR 0020).
 */
describe('OAuth discovery for a no-login site', () => {
  const server = buildOAuthAuthorizationServer();
  const resource = buildOAuthProtectedResource();

  test('authorization-server metadata names the issuer and endpoints', () => {
    expect(server.issuer).toBe('https://purview.dev');
    for (const url of [server.authorization_endpoint, server.token_endpoint, server.jwks_uri]) {
      expect(url.startsWith('https://purview.dev/')).toBe(true);
    }
    expect(server.grant_types_supported.length).toBeGreaterThan(0);
    expect(server.response_types_supported.length).toBeGreaterThan(0);
  });

  test('protected-resource metadata names the resource and its authorization server', () => {
    expect(resource.resource).toBe('https://purview.dev');
    expect(resource.authorization_servers).toEqual(['https://purview.dev']);
    expect(resource.resource_documentation).toBe('https://purview.dev/auth.md');
  });

  test('both documents state that no credential is required', () => {
    expect(server['_comment']).toMatch(/no authorization server/i);
    expect(resource['_comment']).toMatch(/no bearer token/i);
  });

  test('render as valid JSON ending with a newline', () => {
    for (const json of [renderOAuthAuthorizationServer(), renderOAuthProtectedResource()]) {
      expect(json.endsWith('\n')).toBe(true);
      expect(() => JSON.parse(json)).not.toThrow();
    }
  });

  test('the generated metadata passes discovery:validate', () => {
    expect(validateOAuthAuthorizationServerMetadata(renderOAuthAuthorizationServer())).toEqual([]);
    expect(validateOAuthProtectedResourceMetadata(renderOAuthProtectedResource())).toEqual([]);
  });
});
