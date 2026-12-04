import { describe, expect, test } from 'bun:test';

import { validateMcpServerCard } from '../../../scripts/discovery/validate';
import {
  MCP_TRANSPORT,
  buildMcpServerCard,
  renderMcpServerCard,
} from '../../../src/lib/discovery/mcp-server-card';

/**
 * The MCP Server Card (`/.well-known/mcp/server-card.json`) describes the
 * read-only MCP server at `/mcp` (ADR 0021). These tests pin the SEP-1649 fields
 * and the honest capability statement.
 */
describe('MCP Server Card', () => {
  const card = buildMcpServerCard('1.2.3');

  test('names the server with a version', () => {
    expect(card.serverInfo.name.length).toBeGreaterThan(0);
    expect(card.serverInfo.version).toBe('1.2.3');
  });

  test('advertises the Streamable HTTP endpoint', () => {
    expect(card.transport.type).toBe(MCP_TRANSPORT);
    expect(card.transport.endpoint).toBe('https://purview.dev/mcp');
    expect(card.url).toBe('https://purview.dev/mcp');
  });

  test('declares tools and resources, but no prompts', () => {
    expect(card.capabilities).toEqual({ tools: true, resources: true, prompts: false });
  });

  test('renders JSON that passes discovery:validate', () => {
    const json = renderMcpServerCard('1.2.3');
    expect(json.endsWith('\n')).toBe(true);
    expect(validateMcpServerCard(json)).toEqual([]);
  });

  test('the validator rejects a card without serverInfo, transport or capabilities', () => {
    expect(validateMcpServerCard('{}')).toEqual([
      'mcp server card has no serverInfo.',
      'mcp server card declares no transport type.',
      'mcp server card declares no transport endpoint URL.',
      'mcp server card declares no capabilities.',
    ]);
  });
});
