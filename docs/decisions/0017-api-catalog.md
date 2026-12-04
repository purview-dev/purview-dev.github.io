# ADR 0017 — An RFC 9727 API catalog for a site with no hosted APIs

- Status: accepted
- Date: 2026-04-12

## Context

RFC 9727 defines `/.well-known/api-catalog`: a machine-readable **linkset**
(RFC 9264) that helps automated clients discover what an origin publishes.
Agent-readiness tooling checks for it, and the media type must be
`application/linkset+json`.

Two facts shaped the decision:

1. **Purview publishes no HTTP APIs.** The products are .NET libraries — source
   generators, validation, containers, observability, an event-sourcing
   framework — not hosted services. There is no REST API, and therefore no
   OpenAPI document, to point `service-desc` at in the usual sense.
2. **The name is narrower than the standard.** RFC 9727 is explicitly *not*
   limited to REST APIs: its useful relations (`describedby`, `sitemap`,
   `alternate`, `license`) point at resources that are not APIs at all. Read
   plainly, `/.well-known/api-catalog` is *an index of every machine-readable
   thing on the origin*.

purview.dev *does* publish a rich machine-readable surface: `/discover.json`,
`/llms.txt` and `/llms-full.txt`, the partitioned sitemaps, per-project
`llms-full.txt` bundles, and per-page Markdown (ADR 0016).

## Decision

Publish `/.well-known/api-catalog` as an index of that surface, built from the
catalogue at build time (`lib/discovery/api-catalog.ts`):

- **Origin entry** (`anchor: https://purview.dev/`) — `service-desc` →
  `/discover.json`, `service-doc` → `/docs/`, `describedby` → `/llms.txt`,
  `sitemap` → `/sitemap-index.xml`.
- **One entry per documented product** — `anchor` → the project page,
  `service-desc` → the product's `llms-full.txt` (the machine-readable
  description of its public interface), `service-doc` → `/docs/<id>/`.

Every URL is on the canonical origin, and `discovery:validate` fails the build on
a missing, malformed or off-origin catalog.

The media type is the one thing the static origin cannot set: a file host types
an extension-less file as `application/octet-stream`. The Cloudflare Worker
(ADR 0016) sets `Content-Type: application/linkset+json` for the path.

## Consequences

- The catalog is generated, never hand-maintained, so it cannot drift from the
  catalogue, and it is covered by the unit, dist and discovery checks.
- It truthfully describes what the origin serves without inventing REST APIs.
  If Purview ever ships a hosted API, its OpenAPI document becomes the
  `service-desc` of a new entry and nothing else changes.
- Passing the readiness check depends on the Worker being deployed (ADR 0016);
  the static file alone carries the wrong media type.

## Alternatives considered

- **List the products as REST APIs.** Fabrication: there are none. Rejected.
- **Ship no catalog.** Honest but leaves a standards-track discovery surface
  unimplemented for a site whose whole purpose is discovery. Rejected.
- **A hand-written static file.** Simple, but it would drift from the catalogue
  and could point at pages that no longer exist. Rejected in favour of generation.
