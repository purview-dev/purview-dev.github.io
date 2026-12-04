import { describe, expect, test } from 'bun:test';

import { MCP_PROTOCOL_VERSION, MCP_SERVER_VERSION, createMcpServer } from '../src/mcp';

/**
 * The read-only MCP server behind the MCP Server Card (ADR 0021). The origin
 * fetch is injected, so these tests exercise the JSON-RPC logic directly.
 */

const DISCOVER = {
  projects: [
    {
      name: 'ZodSharp',
      slug: 'zodsharp',
      description: 'Zod-style schema validation for C#.',
      category: 'Validation',
      status: 'stable',
      url: 'https://purview.dev/projects/zodsharp/',
      docs: 'https://purview.dev/docs/zodsharp/',
    },
  ],
};

function createServer(): (request: Request) => Promise<Response> {
  return createMcpServer({
    fetchPath: async (path: string) => {
      if (path === '/discover.json') {
        return Response.json(DISCOVER);
      }
      if (path === '/llms.txt') {
        return new Response('# Purview\n', {
          status: 200,
          headers: { 'content-type': 'text/markdown' },
        });
      }
      return new Response('not found', { status: 404 });
    },
  });
}

async function call(body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const response = await createServer()(
    new Request('https://purview.dev/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, json: (await response.json()) as Record<string, unknown> };
}

function resultOf(json: Record<string, unknown>): Record<string, unknown> {
  return (json.result ?? {}) as Record<string, unknown>;
}

describe('MCP server', () => {
  test('initialize returns the protocol version, capabilities and server info', async () => {
    const { json } = await call({ jsonrpc: '2.0', id: 1, method: 'initialize' });
    const result = resultOf(json);
    expect(result.protocolVersion).toBe(MCP_PROTOCOL_VERSION);
    expect((result.serverInfo as { version?: string }).version).toBe(MCP_SERVER_VERSION);
    expect((result.capabilities as { tools?: unknown }).tools).toBeDefined();
  });

  test('tools/list lists the read-only tools', async () => {
    const { json } = await call({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = resultOf(json).tools as { name: string; inputSchema: unknown }[];
    expect(tools.map((tool) => tool.name)).toEqual([
      'search_projects',
      'list_projects',
      'get_project',
    ]);
    expect(tools[0]?.inputSchema).toBeDefined();
  });

  test('tools/call search_projects answers from the catalogue', async () => {
    const { json } = await call({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'search_projects', arguments: { query: 'zod' } },
    });
    const content = resultOf(json).content as { text: string }[];
    expect(content[0]?.text).toContain('ZodSharp');
  });

  test('tools/call get_project returns the catalogue entry', async () => {
    const { json } = await call({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'get_project', arguments: { id: 'zodsharp' } },
    });
    const content = resultOf(json).content as { text: string }[];
    expect(content[0]?.text).toContain('"slug": "zodsharp"');
  });

  test('resources/list and resources/read expose the origin documents', async () => {
    const list = await call({ jsonrpc: '2.0', id: 5, method: 'resources/list' });
    const resources = resultOf(list.json).resources as { uri: string }[];
    expect(resources.some((resource) => resource.uri.endsWith('/llms.txt'))).toBe(true);

    const read = await call({
      jsonrpc: '2.0',
      id: 6,
      method: 'resources/read',
      params: { uri: 'https://purview.dev/llms.txt' },
    });
    const contents = resultOf(read.json).contents as { text: string; mimeType: string }[];
    expect(contents[0]?.text).toContain('# Purview');
    expect(contents[0]?.mimeType).toBe('text/markdown');
  });

  test('an unknown method is a JSON-RPC error, not a crash', async () => {
    const { json } = await call({ jsonrpc: '2.0', id: 7, method: 'does/not/exist' });
    expect((json.error as { code?: number }).code).toBe(-32601);
  });

  test('a notification gets an empty 202', async () => {
    const response = await createServer()(
      new Request('https://purview.dev/mcp', {
        method: 'POST',
        body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      }),
    );
    expect(response.status).toBe(202);
  });

  test('only POST is accepted', async () => {
    const response = await createServer()(new Request('https://purview.dev/mcp'));
    expect(response.status).toBe(405);
  });
});
