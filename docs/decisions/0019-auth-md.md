# ADR 0019 — `/auth.md` for a site with no login

- Status: accepted (superseded in part by [ADR 0020](./0020-agent-and-oauth-discovery.md))
- Date: 2026-04-12

## Context

The emerging Auth.md convention asks a service to publish `/auth.md`: a
Markdown document describing how an automated agent registers and authenticates
with the origin. Agent-readiness tooling checks for the file and for an H1
heading that names `auth.md`.

`purview.dev` is a **fully static GitHub Pages site with no login**: no accounts,
no hosted API, no protected resource and therefore no credentials to issue
(ADR 0001). It does publish a rich *public* machine-readable surface — `llms.txt`
/ `llms-full.txt`, `discover.json`, the RFC 9727 API catalog and per-page
Markdown (ADR 0016, ADR 0017) — but none of it is gated.

For an origin like this, the only truthful "registration" document is one that
says there is nothing to register. Publishing OAuth Protected Resource Metadata,
an authorization-server document or an `agent_auth` block would be fabrication:
there is no authorization server behind it.

## Decision

Generate `/auth.md` at build time from `src/src/lib/discovery/auth-md.ts` and
write it from the discovery integration (exactly like `robots.txt` and the API
catalog). It is **self-contained**, because no OAuth metadata exists to reference:

- it names the **agent audience** (crawlers, retrieval/grounding agents,
  documentation and coding assistants);
- it states plainly that there is **no registration or provisioning endpoint**
  (and explicitly that there is no `POST /agent/auth` to probe);
- it lists `anonymous` as the only supported method;
- it explains that **credential use does not apply** and that the content policy
  lives in `robots.txt` (Content Signals);
- it points at the machine-readable surface an agent *can* use without a
  credential.

The document is validated by `discovery:validate` (present, non-empty, its first
H1 contains `auth.md`), required by `check-generated`, and covered by unit and
dist tests. The edge Worker serves `/auth.md` with
`Content-Type: text/markdown; charset=utf-8` — a static host may type a `.md`
file as `text/plain` — and, more generally, never re-negotiates a resource that
is already Markdown (ADR 0016).

## Consequences

- The `authMd` readiness check can pass with an honest document, and agents get
  an accurate answer ("no credential needed") instead of a 404 or a fabricated
  OAuth surface.
- One more generated artifact with a validator and tests to maintain, and one
  more path the Worker special-cases.
- If Purview ever ships a hosted API with OAuth, this document grows a
  `service-desc`-style pointer to the Protected Resource Metadata and an
  `agent_auth` block; nothing else in the discovery layer changes. Until then the
  absence is explicit rather than implied.

## Alternatives considered

- **Do nothing.** The readiness check fails and an agent has no authoritative
  answer about authentication. Rejected.
- **Publish OAuth Protected Resource Metadata / authorization-server metadata.**
  Fabrication: there is no authorization server, no protected resource and no
  scopes. A machine client would chase links that resolve to nothing. Rejected.
- **A hand-written `src/public/auth.md`.** Simpler, but it would sit outside the
  discovery model, its validator and its tests, and could drift from the content
  policy and the resource list. Rejected in favour of generation.
