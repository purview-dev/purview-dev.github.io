# ADR 0020 — Agent and OAuth discovery for a site with no login

- Status: accepted
- Date: 2026-04-12

## Context

Agent-readiness tooling (isitagentready.com) probes a set of standard `.well-known`
paths beyond the RFC 9727 API catalog (ADR 0017) and `/auth.md` (ADR 0019):

- `/.well-known/agent-card.json` — the A2A Agent Card (A2A protocol, "Agent Discovery");
- `/.well-known/oauth-authorization-server` — OAuth 2.0 Authorization Server Metadata (RFC 8414);
- `/.well-known/oauth-protected-resource` — OAuth 2.0 Protected Resource Metadata (RFC 9728);
- `/.well-known/acp.json` — the Agentic Commerce Protocol discovery document.

`purview.dev` is a **public, read-only static site with no login**: no accounts, no
hosted API, no protected resource, no authorization server and no commerce
(ADR 0001). For every one of these paths the *absence* is the truth, and ADR 0019
published nothing, letting `/auth.md` state the absence in prose — its rejected
alternatives called a published OAuth document "fabrication".

Two facts changed that judgement:

1. **A 404 is a worse answer than a stub.** An agent that probes a standard path and
   gets a 404 cannot tell "no such surface" from "not implemented yet". A small,
   well-formed document that says *"public resource, no credential required, no
   commerce here"* is a truthful, machine-readable answer; the 404 is not.
2. **The `_comment` makes it explicit.** The site already publishes a no-op surface
   on principle: the API catalog and `/auth.md` exist to describe what the origin
   serves without inventing APIs (ADR 0017, 0019). These documents are the same
   pattern, one path further, provided they say what they are in band.

## Decision

Generate the four documents at build time (from `src/src/lib/discovery/`) and write
them into `dist/.well-known/`, exactly like the API catalog and `/auth.md`:

- `agent-card.ts` — an A2A Agent Card for the read-only documentation surface: the
  required `name`/`version`/`description`, a `supportedInterfaces` entry pointing at
  the origin over `HTTP+JSON`, `capabilities`, and one fully-described `skills` entry.
- `oauth.ts` — RFC 8414 authorization-server metadata and RFC 9728 protected-resource
  metadata. The resource metadata names the origin, self-references the origin as its
  authorization server, and points `resource_documentation` at `/auth.md`.
- `acp.ts` — an ACP discovery document shaped to the spec (protocol name and version,
  API base URL, transports, services).

**Every document is explicitly a stub — that is the honesty rule.** Each carries a
top-level `_comment` stating, in band, that the origin has no task server, no
authorization server and no commerce, that the endpoints it names are reserved and
non-operational, and that nothing requires a credential. The paths the OAuth metadata
names (`/oauth/authorize`, `/oauth/token`, `/.well-known/jwks.json`) serve nothing;
the ACP `capabilities.services` value describes the shape of the document, not a
working integration. The documents are "explicit rather than implied" (ADR 0019) and
they agree with `/auth.md`.

Serving:

- The `.json` paths (`agent-card.json`, `acp.json`) are typed `application/json` by the host.
- The extension-less OAuth paths are typed `application/octet-stream` by a static host,
  which an agent that checks the media type skips, so the edge Worker sets
  `application/json` (`worker/src/index.ts`), exactly as it does for the API catalog
  (ADR 0016, ADR 0017).

`discovery:validate` fails the build when any document is missing or malformed, so a
half-formed surface never ships.

## Consequences

- `a2aAgentCard`, `oauthDiscovery`, `oauthProtectedResource` — and the commerce `acp`
  surface — resolve to well-formed documents instead of 404s, so an agent gets a
  truthful machine-readable answer.
- The documents are generated, so they track the site identity and version and cannot
  drift; each has unit, dist and Worker test coverage, and `check-generated` requires
  all four in `dist/`.
- Four more generated artifacts, and two more Worker-special-cased paths to maintain.
- **The stubs describe surfaces the origin does not serve.** That is a deliberate,
  documented trade: the alternative — a bare 404 — is *less* honest to a machine
  client, because it cannot distinguish "none" from "not yet". If Purview ever ships an
  authenticated API or a commerce flow, these documents become real and their
  `_comment` is removed; nothing else in the discovery layer changes.
- If the readiness ecosystem ever treats these documents as proof that the *flows*
  work, this decision must be revisited: the documents state plainly that they do not.

## Alternatives considered

- **Publish nothing and let `/auth.md` state the absence in prose** (ADR 0019). A
  machine client does not read prose before deciding; the 404 is indistinguishable from
  an unimplemented surface. Superseded.
- **Point the OAuth metadata at a real third-party authorization server.** Fabrication
  with a real victim: the site would name an issuer it has no relationship with.
  Rejected.
- **Implement a real authorization server in the Worker.** Adds an interactive login to
  a site that must not have one, plus a credential store to a static site. Rejected.
- **A hand-written static file per path.** Simple, but it would sit outside the
  discovery model, its validator and its version source, and could drift. Rejected in
  favour of generation.

