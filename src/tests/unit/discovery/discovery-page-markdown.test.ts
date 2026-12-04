import { describe, expect, test } from 'bun:test';

import { docsPageMarkdownPath } from '../../../src/lib/discovery/page-markdown';

/**
 * A page's Markdown sibling is what the Markdown-negotiation worker serves, so
 * the path scheme is a contract between the build and the worker. These tests
 * pin it: `<page-url>index.md`, with the channel segment mirroring the HTML URL.
 */
describe('docs page Markdown paths', () => {
  test('a landing page is the channel base plus index.md', () => {
    expect(docsPageMarkdownPath('zodsharp', 'live', true, 'index')).toBe('/docs/zodsharp/index.md');
    expect(docsPageMarkdownPath('zodsharp', 'prerelease', false, 'index')).toBe(
      '/docs/zodsharp/prerelease/index.md',
    );
  });

  test('a page mirrors the HTML URL and adds /index.md', () => {
    expect(docsPageMarkdownPath('zodsharp', 'live', true, 'core-concepts')).toBe(
      '/docs/zodsharp/core-concepts/index.md',
    );
    // A nested slug (ADR 0011) stays a path segment.
    expect(docsPageMarkdownPath('zodsharp', 'live', true, 'schemas/custom-rules')).toBe(
      '/docs/zodsharp/schemas/custom-rules/index.md',
    );
  });

  test('a non-default channel keeps its segment', () => {
    expect(docsPageMarkdownPath('zodsharp', 'prerelease', false, 'core-concepts')).toBe(
      '/docs/zodsharp/prerelease/core-concepts/index.md',
    );
  });
});
