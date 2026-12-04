# ADR 0018 — Discovery `Link` headers on the homepage

- Status: accepted
- Date: 2026-04-12

## Context

[RFC 8288](https://www.rfc-editor.org/rfc/rfc8288) defines the HTTP `Link`
response header: the same mechanism as `<link rel="…">` in HTML, except it
travels with the response itself, so a client can discover related resources
without downloading or parsing a body. It even works on responses that have no
HTML at all (`application/json`, a redirect, a `304`).

[RFC 9727 §3](https://www.rfc-editor.org/rfc/rfc9727#section-3) gives that
mechanism a standard relation for API discovery — `api-catalog`, whose target is
the origin's `/.well-known/api-catalog`. Section 3.1 allows additional
*registered* relations alongside it to describe the same resource.

Agent-readiness tooling (isitagentready.com) checks the homepage for `Link`
headers with registered relations and fails the whole "discoverability" group
when they are missing. The site already publishes every target — the RFC 9727
catalog (ADR 0017), `/discover.json`, `/llms.txt`, `/docs/`, the sitemap index —
but a static GitHub Pages host cannot emit a response header, so nothing
advertises them in the one place an agent looks first.

This is the same constraint ADR 0016 already solved for content negotiation and
the linkset media type: the origin is a file host, so header work belongs in the
edge Worker.

## Decision

Attach discovery `Link` headers to the homepage response in the Cloudflare
Worker (`worker/`), which already fronts the zone.

1. **A small, pure module owns the links.** `worker/src/links.ts` defines the
   homepage links as data and renders each as an RFC 8288 field value. Only
   IANA-registered relation types are used, and every target is root-relative:

   | `rel`         | target                   | `type`                    |
   | ------------- | ------------------------ | ------------------------- |
   | `api-catalog` | `/.well-known/api-catalog` | `application/linkset+json` |
   | `service-desc`| `/discover.json`          | `application/json`        |
   | `service-doc` | `/docs/`                  | `text/html`               |
   | `describedby` | `/llms.txt`               | `text/markdown`           |
   | `sitemap`     | `/sitemap-index.xml`      | `application/xml`         |

   The set mirrors the origin entry of the RFC 9727 API catalog
   (`src/src/lib/discovery/api-catalog.ts`), so the header and the catalog cannot
   describe different surfaces.

2. **The Worker adds the headers, preserving the origin response.** For `GET`
   and `HEAD` on the homepage (`/` or `/index.html`) the Worker clones the
   origin response and appends one `Link` header per entry — on the HTML page and
   on the negotiated Markdown alike. Every other path is passed through
   untouched, exactly as before.

## Consequences

- `checks.discoverability.linkHeaders` can pass without changing the origin or
  the build: the homepage advertises its machine-readable surface in a header an
  agent can read with `HEAD /`.
- The links are data in one module (`worker/src/links.ts`), unit-tested without
  the Cloudflare runtime, so extending them to more pages later is a data change.
- Like the rest of the Worker, this only takes effect when it is deployed
  (ADR 0016); the static site alone cannot set the header. The catalog, the
  sitemap and the LLM resources stay correct either way.
- The header and the HTML are consistent by construction: both describe the same
  generated surface, and the header reuses the catalog's own targets.

## Alternatives considered

- **Cloudflare Transform Rules (Modify Response Header).** No code and no
  deploy of ours, but it duplicates the link set in zone configuration that
  lives outside the repository and its review/CI, and it cannot read the
  catalogue. Rejected in favour of the Worker the repo already owns (ADR 0016).
- **HTML `<link>` tags only.** Already present for per-page Markdown, but they
  require parsing a body and are absent on non-HTML responses. Rejected as a
  substitute for the header; kept because they are the HTML-side equivalent.
- **Emit the header from the build.** A static file host writes files, not
  response headers, so the build cannot do it. Rejected.
