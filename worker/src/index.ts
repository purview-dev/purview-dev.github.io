import { API_CATALOG_PATH, linkHeaderValues } from './links';
import {
  FALLBACK_MARKDOWN_PATH,
  estimateTokens,
  markdownCandidatePath,
  wantsMarkdown,
} from './negotiate';

/**
 * Agent-readiness edge behaviour for purview.dev — Cloudflare Worker.
 *
 * purview.dev is a static GitHub Pages site behind Cloudflare on the Free plan:
 * a file host cannot vary a response by request header, and Cloudflare's managed
 * Markdown-for-Agents conversion needs a paid plan. This Worker supplies the two
 * things a static host cannot:
 *
 * - **Markdown for Agents.** A `GET` with `Accept: text/markdown` is answered
 *   with Markdown (`Content-Type: text/markdown`, `Vary: accept`,
 *   `x-markdown-tokens`). The Markdown served is the page's own sibling
 *   (`<page-url>index.md`, built by `src/src/lib/discovery/emit.ts`), falling
 *   back to the site-wide `/llms-full.txt` corpus when a page has no Markdown of
 *   its own (ADR 0016).
 * - **Discovery `Link` headers.** The homepage response advertises the origin's
 *   machine-readable surface through `Link` headers (RFC 8288 / RFC 9727 §3),
 *   whatever representation it served (ADR 0018).
 * - **Agent registration `/auth.md`.** Served as Markdown whatever the host typed
 *   the file as; the document states there is nothing to register (ADR 0019).
 *
 * Every other request is passed straight through to the origin, so HTML stays
 * the default and nothing else changes. See `README.md` next to this file for
 * deployment, and `docs/decisions/0016-markdown-for-agents.md` /
 * `docs/decisions/0018-link-headers.md` for the design.
 */

const MARKDOWN_CONTENT_TYPE = 'text/markdown; charset=utf-8';
const LINKSET_CONTENT_TYPE = 'application/linkset+json; charset=utf-8';

/** RFC 9727 API catalog path, also advertised as the homepage `api-catalog` link. */
export { API_CATALOG_PATH };

/** Auth.md agent-registration document, served as Markdown whatever the host types it. */
export const AUTH_MD_PATH = '/auth.md';

/**
 * Marks a subrequest this Worker made. When it re-enters the Worker, the
 * handler hands it straight to the origin (`fetch(request)`), which terminates
 * the self-invocation — the standard Cloudflare route-bypass pattern.
 */
export const ORIGIN_BYPASS_HEADER = 'x-purview-origin-bypass';

/** Fetch a path on this zone without re-entering this Worker. */
async function fetchOrigin(request: Request, path: string): Promise<Response> {
  const target = new URL(path, request.url);
  return fetch(
    new Request(target, {
      method: 'GET',
      headers: { [ORIGIN_BYPASS_HEADER]: '1', accept: 'text/plain, text/markdown, */*' },
    }),
  );
}

/**
 * Serve the API catalog with its RFC 9727 media type. A static host types an
 * extension-less file as `application/octet-stream`, which agents that strictly
 * check the type will skip, so the header is set here.
 */
async function serveApiCatalog(request: Request): Promise<Response> {
  const source = await fetchOrigin(request, API_CATALOG_PATH);
  const body = await source.text();
  if (!source.ok) {
    return new Response(body || 'Not found', {
      status: source.status,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  return new Response(body, {
    status: 200,
    headers: { 'content-type': LINKSET_CONTENT_TYPE, 'cache-control': 'public, max-age=300' },
  });
}

/**
 * Serve the agent-registration document (`/auth.md`) as Markdown. The file is
 * plain Markdown on the origin, but a static host may type a `.md` file as
 * `text/plain`, so the type is set here (ADR 0019).
 */
async function serveAuthMd(request: Request): Promise<Response> {
  const source = await fetchOrigin(request, AUTH_MD_PATH);
  const body = await source.text();
  if (!source.ok) {
    return new Response(body || 'Not found', {
      status: source.status,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  return new Response(body, {
    status: 200,
    headers: { 'content-type': MARKDOWN_CONTENT_TYPE, 'cache-control': 'public, max-age=300' },
  });
}

/**
 * Negotiate a `text/markdown` request into the page's Markdown, falling back to
 * the site-wide corpus and finally to the origin's HTML.
 */
async function serveMarkdown(request: Request, pathname: string): Promise<Response> {
  let source = await fetchOrigin(request, markdownCandidatePath(pathname));
  if (!source.ok) {
    source = await fetchOrigin(request, FALLBACK_MARKDOWN_PATH);
  }
  if (!source.ok) {
    // Nothing machine-readable to serve: fall back to the HTML page.
    return fetch(request);
  }

  const body = await source.text();
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': MARKDOWN_CONTENT_TYPE,
      vary: 'accept',
      'x-markdown-tokens': String(estimateTokens(body)),
      'cache-control': 'public, max-age=300',
    },
  });
}

/**
 * Attach the discovery `Link` headers for a path to whatever the origin served,
 * preserving its status and headers. A static GitHub Pages host cannot set a
 * response header, so it is added at the edge (RFC 8288 / RFC 9727 §3).
 */
function addLinkHeaders(response: Response, values: readonly string[]): Response {
  if (values.length === 0) {
    return response;
  }
  const headers = new Headers(response.headers);
  for (const value of values) {
    headers.append('link', value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    // A subrequest from this Worker: pass it to the origin, do not re-negotiate.
    if (request.headers.get(ORIGIN_BYPASS_HEADER) === '1') {
      return fetch(request);
    }
    const { pathname } = new URL(request.url);
    // The API catalog is served with its RFC 9727 media type whatever the origin
    // sent (a static host types an extension-less file as application/octet-stream).
    if (request.method === 'GET' && pathname === API_CATALOG_PATH) {
      return serveApiCatalog(request);
    }
    // The agent-registration document is Markdown whatever the host typed a `.md`
    // file as (a static host may serve it as text/plain).
    if (request.method === 'GET' && pathname === AUTH_MD_PATH) {
      return serveAuthMd(request);
    }
    // Only GET (negotiation and links) and HEAD (links) carry edge behaviour;
    // every other method is passthrough.
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return fetch(request);
    }

    // A resource that is already Markdown is never re-negotiated: the page-level
    // negotiation below would otherwise answer a `.md` URL with the site corpus.
    const markdown =
      request.method === 'GET' &&
      !pathname.toLowerCase().endsWith('.md') &&
      wantsMarkdown(request.headers.get('accept'));
    const links = linkHeaderValues(pathname);
    if (!markdown && links.length === 0) {
      return fetch(request);
    }

    const response = markdown ? await serveMarkdown(request, pathname) : await fetch(request);
    return addLinkHeaders(response, links);
  },
};
