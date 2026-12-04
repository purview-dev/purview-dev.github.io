import { describe, expect, test } from 'bun:test';

import { validateAcpDiscovery } from '../../../scripts/discovery/validate';
import {
  ACP_PROTOCOL_VERSION,
  buildAcpDiscovery,
  renderAcpDiscovery,
} from '../../../src/lib/discovery/acp';

/**
 * purview.dev sells nothing, so its ACP discovery document exists only to say
 * there is no commerce surface. These tests pin the fields the readiness check
 * looks for and the "non-commerce" statement (ADR 0020).
 */
describe('ACP discovery document', () => {
  const document = buildAcpDiscovery();

  test('names the protocol and its version', () => {
    expect(document.protocol.name).toBe('acp');
    expect(document.protocol.version).toBe(ACP_PROTOCOL_VERSION);
    expect(document.protocol.supported_versions).toContain(ACP_PROTOCOL_VERSION);
  });

  test('gives an absolute API base URL, transports and services', () => {
    expect(document.api_base_url).toBe('https://purview.dev');
    expect(document.transports.length).toBeGreaterThan(0);
    expect(document.capabilities.services.length).toBeGreaterThan(0);
  });

  test('states plainly that there is no commerce surface', () => {
    expect(document['_comment']).toMatch(/no commerce/i);
  });

  test('renders valid JSON ending with a newline', () => {
    const json = renderAcpDiscovery();
    expect(json.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(json) as { protocol: { name: string } };
    expect(parsed.protocol.name).toBe('acp');
  });

  test('the generated document passes discovery:validate', () => {
    expect(validateAcpDiscovery(renderAcpDiscovery())).toEqual([]);
  });
});
