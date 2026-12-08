import {
  canonical,
  discoverJsonUrl,
  docsUrl,
  inventoryJsonUrl,
  projectLlmsFullUrl,
  projectPageUrl,
  rootLlmsUrl,
  sitemapIndexUrl,
} from './urls';

/**
 * The `/.well-known/api-catalog` document (RFC 9727).
 *
 * Despite the name, an API catalog is not limited to REST APIs: it is a
 * [linkset](https://www.rfc-editor.org/rfc/rfc9264) — a machine-readable index of
 * the resources an origin publishes. The Purview products are .NET libraries
 * rather than hosted HTTP services, so the catalogue describes what this origin
 * genuinely serves and can describe mechanically:
 *
 * - one entry for the origin itself, pointing at the site-wide machine-readable
 *   surface (`/discover.json`, `/inventory.json`, `/llms.txt`, the sitemap index,
 *   the docs portal);
 * - one entry per documented product, whose public interface is described by the
 *   product's `llms-full.txt` (`service-desc`) and documented at `/docs/<id>/`
 *   (`service-doc`).
 *
 * Every URL is on the canonical origin, so the document satisfies the RFC's
 * "every URL the catalogue points at is from the same origin" expectation. The
 * media type is `application/linkset+json`; a static host serves an
 * extension-less file as `application/octet-stream`, so the edge Worker sets the
 * header (see `worker/`).
 */

export interface ApiCatalogLink {
  href: string;
  type?: string;
  /** RFC 8288 target attribute: tells two links of one relation apart. */
  title?: string;
}

export interface ApiCatalogEntry {
  anchor: string;
  'service-desc'?: ApiCatalogLink[];
  'service-doc'?: ApiCatalogLink[];
  describedby?: ApiCatalogLink[];
  sitemap?: ApiCatalogLink[];
  alternate?: ApiCatalogLink[];
  status?: ApiCatalogLink[];
}

export interface ApiCatalog {
  linkset: ApiCatalogEntry[];
}

/**
 * The titles that tell the origin's two `service-desc` links apart. A client
 * looking for the inventory matches the title (then the path), so both are part
 * of the contract.
 */
export const DISCOVER_TITLE = 'Purview discovery manifest';
export const INVENTORY_TITLE = 'Purview inventory: every package and skill, per project';

const HTML = 'text/html';
const MARKDOWN = 'text/markdown';
const JSON_TYPE = 'application/json';
const XML = 'application/xml';

/** The origin's own machine-readable surface. */
function siteEntry(): ApiCatalogEntry {
  return {
    anchor: canonical('/'),
    'service-desc': [
      { href: discoverJsonUrl(), type: JSON_TYPE, title: DISCOVER_TITLE },
      { href: inventoryJsonUrl(), type: JSON_TYPE, title: INVENTORY_TITLE },
    ],
    'service-doc': [{ href: canonical('/docs/'), type: HTML }],
    describedby: [{ href: rootLlmsUrl(), type: MARKDOWN }],
    sitemap: [{ href: sitemapIndexUrl(), type: XML }],
  };
}

/** One documented product: its documentation and machine-readable description. */
function projectEntry(project: { id: string }): ApiCatalogEntry {
  return {
    anchor: projectPageUrl(project.id),
    'service-desc': [{ href: projectLlmsFullUrl(project.id), type: MARKDOWN }],
    'service-doc': [{ href: docsUrl(project.id), type: HTML }],
  };
}

/** The linkset for the given documented projects, origin entry first. */
export function buildApiCatalog(projects: readonly { id: string }[]): ApiCatalog {
  return { linkset: [siteEntry(), ...projects.map(projectEntry)] };
}

/** Serialise the API catalog as the build writes it. */
export function renderApiCatalog(projects: readonly { id: string }[]): string {
  return `${JSON.stringify(buildApiCatalog(projects), null, 2)}\n`;
}
