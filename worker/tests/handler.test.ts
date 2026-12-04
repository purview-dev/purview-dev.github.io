import { afterEach, describe, expect, test } from 'bun:test';

import handler, { ORIGIN_BYPASS_HEADER } from '../src/index';

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Replace the global fetch with a recorder that resolves a canned response. */
function stub(resolver: (url: string) => Response): { calls: string[] } {
  const calls: string[] = [];
  globalThis.fetch = ((input: Request | string | URL) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push(url);
    return Promise.resolve(resolver(url));
  }) as unknown as typeof fetch;
  return { calls };
}

const MARKDOWN = '# Core concepts\n\nSome body text.\n';

describe('markdown negotiation handler', () => {
  test('passes non-markdown requests straight through', async () => {
    const { calls } = stub(() => new Response('<html>page</html>', { status: 200 }));
    const response = await handler.fetch(
      new Request('https://purview.dev/docs/zodsharp/', { headers: { accept: 'text/html' } }),
    );
    expect(await response.text()).toBe('<html>page</html>');
    expect(calls).toEqual(['https://purview.dev/docs/zodsharp/']);
  });

  test('serves the page Markdown sibling with the right headers', async () => {
    stub((url) =>
      url.endsWith('/core-concepts/index.md')
        ? new Response(MARKDOWN, { status: 200 })
        : new Response('missing', { status: 404 }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/docs/zodsharp/core-concepts/', {
        headers: { accept: 'text/markdown' },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(response.headers.get('vary')).toBe('accept');
    expect(response.headers.get('x-markdown-tokens')).toBe(String(Math.ceil(MARKDOWN.length / 4)));
    expect(await response.text()).toBe(MARKDOWN);
  });

  test('falls back to the site corpus when a page has no Markdown sibling', async () => {
    const { calls } = stub((url) =>
      url.endsWith('/llms-full.txt')
        ? new Response('# Whole corpus', { status: 200 })
        : new Response('missing', { status: 404 }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/about/', { headers: { accept: 'text/markdown' } }),
    );
    expect(await response.text()).toBe('# Whole corpus');
    expect(calls).toEqual([
      'https://purview.dev/about/index.md',
      'https://purview.dev/llms-full.txt',
    ]);
  });

  test('falls back to the HTML page when nothing machine-readable exists', async () => {
    stub((url) =>
      url.endsWith('.md') || url.endsWith('/llms-full.txt')
        ? new Response('no', { status: 404 })
        : new Response('<html>fallback</html>', { status: 200 }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/nowhere/', { headers: { accept: 'text/markdown' } }),
    );
    expect(await response.text()).toBe('<html>fallback</html>');
  });

  test('never re-negotiates its own subrequests', async () => {
    const { calls } = stub(() => new Response('origin', { status: 200 }));
    const response = await handler.fetch(
      new Request('https://purview.dev/docs/zodsharp/', {
        headers: { [ORIGIN_BYPASS_HEADER]: '1', accept: 'text/markdown' },
      }),
    );
    expect(await response.text()).toBe('origin');
    expect(calls).toEqual(['https://purview.dev/docs/zodsharp/']);
  });

  test('serves the API catalog as a linkset, overriding the origin type', async () => {
    const { calls } = stub(
      () =>
        new Response('{"linkset":[]}', {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' },
        }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/.well-known/api-catalog'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/linkset+json; charset=utf-8');
    expect(await response.text()).toBe('{"linkset":[]}');
    expect(calls).toEqual(['https://purview.dev/.well-known/api-catalog']);
  });

  test('propagates a missing API catalog instead of inventing one', async () => {
    stub(() => new Response('Not Found', { status: 404 }));
    const response = await handler.fetch(
      new Request('https://purview.dev/.well-known/api-catalog'),
    );
    expect(response.status).toBe(404);
  });
});

describe('discovery Link headers', () => {
  test('adds the discovery Link headers to the homepage response', async () => {
    stub(
      () =>
        new Response('<html>home</html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/', { headers: { accept: 'text/html' } }),
    );
    expect(response.status).toBe(200);
    // The origin's own headers survive the addition.
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
    const link = response.headers.get('link') ?? '';
    expect(link).toContain('</.well-known/api-catalog>; rel="api-catalog"');
    for (const rel of ['api-catalog', 'service-desc', 'service-doc', 'describedby', 'sitemap']) {
      expect(link).toContain(`rel="${rel}"`);
    }
    expect(await response.text()).toBe('<html>home</html>');
  });

  test('keeps the headers on the negotiated Markdown homepage', async () => {
    stub((url) =>
      url.endsWith('/index.md')
        ? new Response(MARKDOWN, { status: 200 })
        : new Response('missing', { status: 404 }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/', { headers: { accept: 'text/markdown' } }),
    );
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(response.headers.get('vary')).toBe('accept');
    expect(response.headers.get('link') ?? '').toContain('rel="api-catalog"');
  });

  test('adds no Link headers to any other page', async () => {
    stub(() => new Response('<html>about</html>', { status: 200 }));
    const response = await handler.fetch(
      new Request('https://purview.dev/about/', { headers: { accept: 'text/html' } }),
    );
    expect(response.headers.get('link')).toBeNull();
  });

  test('advertises the headers on a HEAD request without a body subrequest', async () => {
    const { calls } = stub(() => new Response(null, { status: 200 }));
    const response = await handler.fetch(new Request('https://purview.dev/', { method: 'HEAD' }));
    expect(response.headers.get('link') ?? '').toContain('rel="service-desc"');
    // A HEAD request is passed straight through; no Markdown sibling is fetched.
    expect(calls).toEqual(['https://purview.dev/']);
  });
});

describe('auth.md', () => {
  test('serves /auth.md as Markdown regardless of the origin content type', async () => {
    stub(
      () =>
        new Response('# auth.md\n', {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        }),
    );
    const response = await handler.fetch(new Request('https://purview.dev/auth.md'));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(await response.text()).toBe('# auth.md\n');
  });

  test('does not re-negotiate a resource that is already Markdown', async () => {
    const { calls } = stub(() => new Response('# page\n', { status: 200 }));
    const response = await handler.fetch(
      new Request('https://purview.dev/docs/zodsharp/core-concepts/index.md', {
        headers: { accept: 'text/markdown' },
      }),
    );
    expect(await response.text()).toBe('# page\n');
    // The Markdown sibling is served directly; the site corpus is never fetched.
    expect(calls).toEqual(['https://purview.dev/docs/zodsharp/core-concepts/index.md']);
  });

  test('propagates a missing auth.md instead of inventing one', async () => {
    stub(() => new Response('Not Found', { status: 404 }));
    const response = await handler.fetch(new Request('https://purview.dev/auth.md'));
    expect(response.status).toBe(404);
  });
});

describe('OAuth .well-known JSON', () => {
  test('serves the extension-less authorization-server metadata as JSON', async () => {
    const { calls } = stub(
      () =>
        new Response('{"issuer":"https://purview.dev"}', {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' },
        }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/.well-known/oauth-authorization-server'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await response.text()).toBe('{"issuer":"https://purview.dev"}');
    expect(calls).toEqual(['https://purview.dev/.well-known/oauth-authorization-server']);
  });

  test('serves the extension-less protected-resource metadata as JSON', async () => {
    stub(
      () =>
        new Response('{"resource":"https://purview.dev"}', {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' },
        }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/.well-known/oauth-protected-resource'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
  });

  test('propagates a missing document instead of inventing one', async () => {
    stub(() => new Response('Not Found', { status: 404 }));
    const response = await handler.fetch(
      new Request('https://purview.dev/.well-known/oauth-protected-resource'),
    );
    expect(response.status).toBe(404);
  });
});

describe('Web Bot Auth directory', () => {
  test('serves the extension-less JWKS directory as JSON', async () => {
    const { calls } = stub(
      () =>
        new Response('{"keys":[]}', {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' },
        }),
    );
    const response = await handler.fetch(
      new Request('https://purview.dev/.well-known/http-message-signatures-directory'),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(await response.text()).toBe('{"keys":[]}');
    expect(calls).toEqual(['https://purview.dev/.well-known/http-message-signatures-directory']);
  });
});

describe('MCP endpoint', () => {
  test('routes POST /mcp to the read-only MCP server', async () => {
    stub(() => Response.json({ projects: [] }));
    const response = await handler.fetch(
      new Request('https://purview.dev/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { result?: { serverInfo?: { name?: string } } };
    expect(body.result?.serverInfo?.name).toBeTruthy();
  });

  test('answers 405 to a GET /mcp', async () => {
    stub(() => new Response('origin', { status: 200 }));
    const response = await handler.fetch(new Request('https://purview.dev/mcp'));
    expect(response.status).toBe(405);
  });
});
