/**
 * Discovery `Link` response headers (RFC 8288) for the edge Worker.
 *
 * RFC 9727 §3 defines the `api-catalog` link relation: a `Link` header field
 * with `rel="api-catalog"` points a client at the origin's API catalog
 * (`/.well-known/api-catalog`). Section 3.1 allows further *registered* link
 * relations to describe the same resource, so the homepage also advertises the
 * origin's other machine-readable surfaces with `service-desc`, `service-doc`,
 * `describedby` and `sitemap`.
 *
 * Only IANA-registered relation types are used and every target is
 * root-relative, which RFC 8288 permits and the Web Linking convention prefers
 * for portability across protocols and ports. These are pure functions so the
 * decision logic is unit-testable without the Cloudflare runtime; `src/index.ts`
 * attaches the header to the homepage response. A static GitHub Pages host
 * cannot set a response header, which is why this lives at the edge (ADR 0018).
 *
 * The links mirror the origin entry of the RFC 9727 API catalog
 * (`src/src/lib/discovery/api-catalog.ts`), so the header and the catalog agree.
 */

/** RFC 9727 well-known URI, served with its `application/linkset+json` type. */
export const API_CATALOG_PATH = '/.well-known/api-catalog';

export interface DiscoveryLink {
  /** An IANA-registered link relation type. */
  rel: string;
  /** Root-relative URI reference of the linked resource. */
  href: string;
  /** Optional media type of the target, so the link is self-describing. */
  type?: string;
  /** Optional human-readable title of the target. */
  title?: string;
}

/**
 * The discovery links every homepage response advertises: the origin's
 * machine-readable surface, in the order the API catalog lists it.
 */
export const HOMEPAGE_LINKS: readonly DiscoveryLink[] = [
  {
    rel: 'api-catalog',
    href: API_CATALOG_PATH,
    type: 'application/linkset+json',
    title: 'API catalog',
  },
  {
    rel: 'service-desc',
    href: '/discover.json',
    type: 'application/json',
    title: 'Discovery manifest',
  },
  { rel: 'service-doc', href: '/docs/', type: 'text/html', title: 'Documentation' },
  { rel: 'describedby', href: '/llms.txt', type: 'text/markdown', title: 'LLM site index' },
  { rel: 'sitemap', href: '/sitemap-index.xml', type: 'application/xml', title: 'Sitemap' },
];

/** Whether a request path is the site homepage. */
export function isHomepage(pathname: string): boolean {
  const path = pathname === '' ? '/' : pathname;
  return path === '/' || path === '/index.html';
}

/** Render one discovery link as an RFC 8288 `Link` header field value. */
export function formatLink(link: DiscoveryLink): string {
  const parts = [`<${link.href}>`, `rel="${link.rel}"`];
  if (link.type) {
    parts.push(`type="${link.type}"`);
  }
  if (link.title) {
    parts.push(`title="${link.title}"`);
  }
  return parts.join('; ');
}

/**
 * The `Link` header field values a response for `pathname` should carry.
 *
 * Only the homepage advertises the discovery surface today; every other path
 * returns an empty list and is left exactly as the origin sent it.
 */
export function linkHeaderValues(pathname: string): string[] {
  return isHomepage(pathname) ? HOMEPAGE_LINKS.map(formatLink) : [];
}
