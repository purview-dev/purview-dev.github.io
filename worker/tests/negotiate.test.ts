import { describe, expect, test } from 'bun:test';

import { estimateTokens, markdownCandidatePath, wantsMarkdown } from '../src/negotiate';

describe('wantsMarkdown', () => {
  test('is false when there is no Accept header', () => {
    expect(wantsMarkdown(null)).toBe(false);
    expect(wantsMarkdown(undefined)).toBe(false);
    expect(wantsMarkdown('')).toBe(false);
  });

  test('is false for browser and wildcard accepts', () => {
    expect(wantsMarkdown('text/html')).toBe(false);
    expect(wantsMarkdown('text/html,application/xhtml+xml,*/*;q=0.8')).toBe(false);
  });

  test('is true when text/markdown is one of the options', () => {
    expect(wantsMarkdown('text/markdown')).toBe(true);
    expect(wantsMarkdown('text/html, text/markdown')).toBe(true);
    expect(wantsMarkdown('TEXT/MARKDOWN')).toBe(true);
    expect(wantsMarkdown('text/markdown; charset=utf-8')).toBe(true);
  });

  test('honours an explicit q=0 rejection', () => {
    expect(wantsMarkdown('text/markdown;q=0')).toBe(false);
    expect(wantsMarkdown('text/markdown; q=0.0')).toBe(false);
    expect(wantsMarkdown('text/html, text/markdown;q=0.9')).toBe(true);
  });
});

describe('markdownCandidatePath', () => {
  test('maps a page URL to its Markdown sibling', () => {
    expect(markdownCandidatePath('/')).toBe('/index.md');
    expect(markdownCandidatePath('/docs/zodsharp/core-concepts/')).toBe(
      '/docs/zodsharp/core-concepts/index.md',
    );
    expect(markdownCandidatePath('/docs/zodsharp/core-concepts')).toBe(
      '/docs/zodsharp/core-concepts/index.md',
    );
    expect(markdownCandidatePath('/about?x=1#section')).toBe('/about/index.md');
  });
});

describe('estimateTokens', () => {
  test('is a non-negative, monotonic estimate', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('a'.repeat(400))).toBeGreaterThanOrEqual(100);
  });
});
