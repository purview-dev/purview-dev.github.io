# ADR 0016 — Markdown for Agents: per-page Markdown and an edge negotiation Worker

- Status: accepted
- Date: 2026-04-12

## Context

Agent-readiness tooling expects a site to serve a Markdown representation of a
page when a client asks for it:

```http
GET /docs/zodsharp/core-concepts/ HTTP/2
Accept: text/markdown
```

and to keep serving HTML to everything else. Two facts constrain us:

1. **The origin cannot negotiate.** `purview.dev` is a static **GitHub Pages**
   build (ADR 0001). A file host has no `_headers` support and cannot vary a
   response by request header, so no amount of Astro code makes the origin answer
   `Accept: text/markdown`.
2. **The managed edge feature is out of reach.** Cloudflare proxies the zone, but
   its *Markdown for Agents* conversion is **Pro / Business / Enterprise** only
   (and SSL for SaaS); the zone is on the **Free** plan.

The site already publishes machine-readable Markdown, but only as *corpus*
bundles: the site-wide `/llms.txt` / `/llms-full.txt` and the per-project (and
per-version) `/projects/<id>/llms-full.txt`. Those answer "what does this project
document", not "what does *this page* say" — the concatenation of a project's
docs is not a representation of one page.

## Decision

Serve per-page Markdown, and negotiate it at the edge with a Worker the site
owns.

1. **Build emits a Markdown sibling per page.** At `astro:build:done` the
   discovery integration writes `<page-url>index.md` beside each built
   `index.html` (`/docs/zodsharp/core-concepts/index.md`) from the same docs
   mirror file the HTML is rendered from (`lib/discovery/page-markdown.ts`,
   `emit.ts`). The two representations cannot disagree. Each documentation page
   also links its own Markdown through `<link rel="alternate"
   type="text/markdown">` (`starlight/Head.astro`), replacing the previous link
   that pointed at the whole project corpus.
2. **A Cloudflare Worker negotiates.** `worker/` deploys a dependency-free
   Worker on the zone. On `Accept: text/markdown` it serves the page's Markdown
   sibling, falling back to `/llms-full.txt` for pages without one, with
   `Content-Type: text/markdown; charset=utf-8`, `Vary: accept` and
   `x-markdown-tokens`. Every other request is passed straight through to GitHub
   Pages, so HTML stays the default and nothing else changes.

## Consequences

- The `markdownNegotiation` check can pass on the Free plan, with no plan change.
- This is the **first runtime component** in an otherwise build-time-static
  architecture. It is deliberately tiny (no dependencies), sits only in front of
  the origin, and changes no origin behaviour; but it is a new deploy surface
  (the `worker` job in `.github/workflows/deploy.yml`, `wrangler.toml`) and a new
  thing to keep working.
- **The Worker is the designated home for future edge work.** Anything that needs
  a request header read or a response header set — another `.well-known` media
  type (as in ADR 0017), content negotiation, or cached HTML headers GitHub Pages
  cannot express — is added to `worker/src/index.ts` and covered by
  `worker/tests/`. It is never bolted onto the build, which only writes files, and
  never assumed of the static host.
- The Worker is deployed **only when `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` are configured**, so the site and its CI keep working
  without it.
- If the zone ever moves to a paid plan, the managed Markdown for Agents feature
  can replace the Worker; the per-page Markdown siblings remain useful either way.

## Alternatives considered

- **Do nothing / rely on `llms-full.txt`.** Cheapest, but there is no per-page
  representation and the negotiation check stays red. Rejected.
- **Cloudflare managed Markdown for Agents.** Zero code, but requires a paid
  plan. Unavailable; kept as the documented upgrade path.
- **A Worker that converts HTML to Markdown at request time.** Avoids build
  changes, but needs a converter library in the Worker and produces messier
  output than the source Markdown. Rejected in favour of build-time Markdown.
