# ADR 0021 — Skills, MCP, WebMCP and Web Bot Auth discovery

- Status: accepted
- Date: 2026-12-04

## Context

Agent-readiness tooling (isitagentready.com) probes four further standard
surfaces beyond the A2A card, OAuth metadata and ACP document of ADR 0020, plus a
DNS-based discovery mechanism:

- `/.well-known/agent-skills/index.json` — the Agent Skills Discovery index
  ([cloudflare/agent-skills-discovery-rfc](https://github.com/cloudflare/agent-skills-discovery-rfc), v0.2.0);
- `/.well-known/mcp/server-card.json` — an MCP Server Card
  ([SEP-1649](https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2127));
- WebMCP — in-browser tools registered on
  `document.modelContext` / `navigator.modelContext`
  ([WebMCP](https://webmachinelearning.github.io/webmcp/));
- `/.well-known/http-message-signatures-directory` — a Web Bot Auth JWKS directory
  ([WebBotAuth WG](https://datatracker.ietf.org/wg/webbotauth/about/));
- `_agents` DNS records — DNS for AI Discovery (DNS-AID).

ADR 0020 established the pattern: a standard path that an agent probes should
resolve to a **truthful, machine-readable answer** rather than a 404, and the
document must say what it is in band. This ADR applies that pattern to the four
HTTP surfaces, and — where a surface can be *real* — makes it real rather than a
stub. purview.dev genuinely publishes Agent Skills and genuinely serves its
documentation, so the Agent Skills index and the MCP server are real features,
not stubs; Web Bot Auth is real for the one bot request the site sends.

## Decision

Generate the discovery documents at build time (from `src/src/lib/discovery/`,
written by `emit.ts`), serve the runtime behaviour from the edge Worker
(`worker/`), and validate every artifact in `discovery:validate`.

### Agent Skills discovery index

`agent-skills.ts` builds `/.well-known/agent-skills/index.json` from the
`SKILL.md` files themselves: the `description` from each file's front matter and
the `digest` (`sha256:{hex}`) from its bytes, so the index cannot drift from what
is served. It lists two sets, deduplicated by name (this repository's own skills
first):

- **this repository's own skills** (`skills/<name>/SKILL.md`), copied by the
  build to `/.well-known/agent-skills/<name>/` — the location the RFC's authors
  conventionally use — so the `url` is same-origin. These are committed with the
  site, so the index is never empty;
- the **mirrored project skills** (ADR 0010) already served at
  `/skills/<project>/<name>/SKILL.md`.

### MCP Server Card and a read-only MCP server

`mcp-server-card.ts` publishes `/.well-known/mcp/server-card.json` for the
endpoint `https://purview.dev/mcp`. Because a card that advertises a server the
origin does not run would be dishonest, `worker/src/mcp.ts` implements a
**dependency-free, read-only** MCP server (Streamable HTTP, JSON-RPC 2.0) that
exposes the catalogue as tools (`search_projects`, `list_projects`,
`get_project`) and the site's machine-readable documents as resources. The card's
`capabilities` states the truth — `tools` and `resources` are served, `prompts`
are not. The server only ever fetches the origin; it writes nothing and needs no
credential.

### Web Bot Auth

`web-bot-auth.ts` publishes the JWKS directory and signs the site's outbound bot
request. The **public** Ed25519 key is committed (so the directory always
resolves); the **private** key is the `WEB_BOT_AUTH_PRIVATE_JWK` deploy secret,
generated with `bun run web-bot-auth:key`. `discovery:indexnow` signs its
`POST /indexnow` with `Signature-Agent`, `Signature-Input` and `Signature`
headers (RFC 9421 / HTTP Message Signatures). With no secret set the request is
still sent, simply unsigned.

### WebMCP

`src/src/scripts/webmcp.ts` registers read-only tools (`search-projects`,
`list-projects`, `open-page`) on page load through
`document.modelContext.registerTool()` (falling back to
`navigator.modelContext`), under one `AbortController`. It is loaded by both the
site layout and the Starlight pages, and it no-ops on a browser without the API.

### DNS for AI Discovery (DNS-AID)

DNS records are outside this repository (the zone is controlled separately), so
they are documented as a one-time operator step in `docs/discovery.md` rather
than generated. The records are `SVCB`/`HTTPS` records under `_agents` with
`alpn` and port parameters, DNSSEC-signed.

## Consequences

- `agentSkills`, `mcpServerCard`, `webMcp` and `webBotAuth` resolve to real,
  truthful surfaces instead of 404s.
- The Agent Skills index, the MCP card and the JWKS directory are generated from
  their sources, so they track the skills, the site version and the key and
  cannot drift; each has unit, dist and Worker coverage, and `check-generated`
  requires all three in `dist/`.
- The MCP server is a new runtime surface in the Worker; it is isolated to
  `POST /mcp` and its own tests, and passes every other request through as
  before. It is deployed with the Worker, so it needs
  `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` like the rest of the edge
  behaviour (the site itself needs neither).
- Web Bot Auth makes the site's IndexNow request verifiable. The committed public
  key is a real Ed25519 key; rotating it means regenerating the pair and updating
  both the constant and the secret.
- DNS-AID remains an operator action; nothing in the build can pass it alone.

## Alternatives considered

- **Stub the MCP card** (declare no capabilities, point at the origin), as ADR
  0020 does for OAuth and ACP. Rejected: the site *can* serve documentation over
  MCP cheaply, and a card that claims a capability the origin does not have — or
  omits one it could provide — is less useful than a small real server.
- **List only the mirrored project skills.** Rejected: a checkout without a data
  sync would publish an empty index, and this repository's own skills are
  published by this origin too. Both sets belong.
- **Serve the repository's skills from their GitHub URLs.** Rejected: same-origin
  URLs are simpler, verifiable against the digest, and need no second host.
- **Generate the Web Bot Auth key at build time.** Rejected: the build must not
  hold a private key, and the public directory must exist without a secret. A
  committed public key plus a deploy secret keeps the key private.
- **Sign nothing (publish the directory only).** Rejected: Web Bot Auth is only
  meaningful if the request is signed; the directory without a signature proves
  nothing.
