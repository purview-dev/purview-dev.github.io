import { describe, expect, test } from 'bun:test';

import {
  type WebMcpContext,
  buildWebMcpTools,
  registerWebMcpTools,
} from '../../../src/scripts/webmcp';

/**
 * WebMCP (ADR 0021): the tools the page registers on load, and the registration
 * helper. The browser API is injected so the logic is tested without a DOM.
 */

describe('WebMCP tools', () => {
  const tools = buildWebMcpTools();

  test('each tool is well-formed', () => {
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(tool.description.length).toBeGreaterThan(0);
      expect(typeof tool.inputSchema).toBe('object');
      expect(typeof tool.execute).toBe('function');
    }
    expect(tools.map((tool) => tool.name)).toEqual([
      'search-projects',
      'list-projects',
      'open-page',
    ]);
  });

  test('open-page refuses an off-origin path but navigates a site-relative one', async () => {
    const open = tools.find((tool) => tool.name === 'open-page')!;
    const refused = await open.execute({ path: 'https://evil.example/' });
    expect(refused.content[0]?.text).toContain('site-relative');
    const navigations: string[] = [];
    const global = globalThis as unknown as { location?: { assign: (path: string) => void } };
    global.location = { assign: (path: string) => navigations.push(path) };
    try {
      await open.execute({ path: '/projects/' });
    } finally {
      delete global.location;
    }
    expect(navigations).toEqual(['/projects/']);
  });
});

describe('registerWebMcpTools', () => {
  test('registers every tool with an abort signal', async () => {
    const registered: { name: string; signal?: AbortSignal }[] = [];
    const context: WebMcpContext = {
      registerTool: (tool, options) => {
        registered.push({ name: tool.name, signal: options?.signal });
      },
    };
    const count = await registerWebMcpTools(context);
    expect(count).toBe(buildWebMcpTools().length);
    expect(registered).toHaveLength(count);
    expect(registered[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  test('is a no-op when no model context is available', async () => {
    expect(await registerWebMcpTools(null)).toBe(0);
  });
});
