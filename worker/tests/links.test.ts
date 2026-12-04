import { describe, expect, test } from 'bun:test';

import {
  API_CATALOG_PATH,
  HOMEPAGE_LINKS,
  formatLink,
  isHomepage,
  linkHeaderValues,
} from '../src/links';

describe('isHomepage', () => {
  test('matches the root and its explicit index form', () => {
    expect(isHomepage('/')).toBe(true);
    expect(isHomepage('')).toBe(true);
    expect(isHomepage('/index.html')).toBe(true);
  });

  test('does not match any other path', () => {
    expect(isHomepage('/about/')).toBe(false);
    expect(isHomepage('/docs/zodsharp/core-concepts/')).toBe(false);
    expect(isHomepage('/projects/zodsharp/')).toBe(false);
  });
});

describe('formatLink', () => {
  test('renders an RFC 8288 Link field value', () => {
    expect(
      formatLink({
        rel: 'api-catalog',
        href: API_CATALOG_PATH,
        type: 'application/linkset+json',
      }),
    ).toBe('</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"');
  });

  test('includes a quoted title when present', () => {
    expect(formatLink({ rel: 'describedby', href: '/llms.txt', title: 'LLM site index' })).toBe(
      '</llms.txt>; rel="describedby"; title="LLM site index"',
    );
  });

  test('omits the optional type and title when absent', () => {
    expect(formatLink({ rel: 'sitemap', href: '/sitemap-index.xml' })).toBe(
      '</sitemap-index.xml>; rel="sitemap"',
    );
  });
});

describe('linkHeaderValues', () => {
  test('advertises the discovery surface on the homepage', () => {
    const values = linkHeaderValues('/');
    expect(values).toHaveLength(HOMEPAGE_LINKS.length);
    const rels = values.map((value) => /rel="([^"]+)"/.exec(value)?.[1]);
    expect(rels).toEqual(['api-catalog', 'service-desc', 'service-doc', 'describedby', 'sitemap']);
  });

  test('uses only registered relations and root-relative targets', () => {
    for (const value of linkHeaderValues('/')) {
      expect(value).toMatch(/^<\/[^>]+>; rel="[a-z-]+"/);
      expect(value).not.toContain('http');
    }
  });

  test('advertises nothing on any other path', () => {
    expect(linkHeaderValues('/about/')).toEqual([]);
    expect(linkHeaderValues('/docs/zodsharp/')).toEqual([]);
  });
});
