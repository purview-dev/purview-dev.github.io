# Agent-readiness edge Worker

An edge Worker that supplies the response behaviour the static GitHub Pages
origin cannot: [content negotiation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Content_negotiation)
for Markdown (so `purview.dev` passes the `markdownNegotiation` agent-readiness
check without the managed Cloudflare feature, which needs a paid plan), the
discovery `Link` headers on the homepage (RFC 8288 / RFC 9727 §3), and the
agent-registration document `/auth.md` served as Markdown.

## Why a Worker

`purview.dev` is a static **GitHub Pages** site behind **Cloudflare on the Free
plan**:

- GitHub Pages is a file host — it cannot vary a response by request header, nor set a response
  header the build did not write into a file.
- Cloudflare's managed _Markdown for Agents_ is **Pro / Business / Enterprise
  only**, so it is unavailable on Free.

A Worker on the zone route supplies the missing edge behaviour for free.

## Behaviour

| Request                                                   | Response                                                                                                                                                  |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/.well-known/api-catalog`                                | the RFC 9727 linkset (`Content-Type: application/linkset+json; charset=utf-8` — a static host types an extension-less file as `application/octet-stream`) |
| `/auth.md`                                                | the agent-registration Markdown (`Content-Type: text/markdown; charset=utf-8` — a static host may type a `.md` file as `text/plain`)                        |
| `Accept: text/markdown` on a page with a Markdown sibling | the page's Markdown (`Content-Type: text/markdown; charset=utf-8`, `Vary: accept`, `x-markdown-tokens`)                                                   |
| `Accept: text/markdown` on any other page                 | the site-wide `/llms-full.txt`                                                                                                                            |
| `GET`/`HEAD` on the homepage (`/`)                        | the origin's response (HTML or negotiated Markdown) with the discovery `Link` headers added (RFC 8288 / RFC 9727 §3)                                       |
| anything else (browsers, non-homepage, assets, …)         | passed straight through to GitHub Pages                                                                                                                   |

The page Markdown siblings (`<page-url>index.md`) are produced by the build — see
`src/src/lib/discovery/page-markdown.ts` and `src/src/lib/discovery/emit.ts`. The
path scheme is a contract: change it here and in `src/index.ts` / `negotiate.ts`
together.

## Discovery `Link` headers

The homepage response advertises the origin's machine-readable surface through
HTTP [`Link`](https://www.rfc-editor.org/rfc/rfc8288) headers, so an agent can
find it with `HEAD /` and without parsing a body. A static file host cannot set a
response header, so the Worker adds them (`src/links.ts`, ADR 0018):

| `rel`          | target                     | `type`                     |
| -------------- | -------------------------- | -------------------------- |
| `api-catalog`  | `/.well-known/api-catalog` | `application/linkset+json` |
| `service-desc` | `/discover.json`           | `application/json`         |
| `service-doc`  | `/docs/`                   | `text/html`                |
| `describedby`  | `/llms.txt`                | `text/markdown`            |
| `sitemap`      | `/sitemap-index.xml`       | `application/xml`          |

Only IANA-registered relation types are used and every target is root-relative.
The set mirrors the origin entry of the RFC 9727 API catalog so the header and
the catalog describe the same surface. The header rides on both the HTML homepage
and its negotiated Markdown; every other path is passed through untouched.

```shell
curl -sI https://purview.dev/ | grep -i '^link:'
```

## Test

```shell
bun test worker/tests          # run from the repository root
```

## Deploy

Requires a Cloudflare API token with **Workers Scripts: Edit** for the account,
stored as the repository secrets `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`. The Worker is deployed as part of the site deployment
(`.github/workflows/deploy.yml`, the `worker` job — it runs after the Pages deploy
and is skipped when the secrets are unset). To deploy by hand:

```shell
cd worker
CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… bunx wrangler@4.171.0 deploy
```

Verify before trusting the live route:

```shell
# The workers.dev URL first (`wrangler deploy` prints it):
curl -sI -H "Accept: text/markdown" https://purview-markdown-for-agents.<account>.workers.dev/docs/zodsharp/
# expect content-type: text/markdown; charset=utf-8 and vary: accept
```

## Design

See `docs/decisions/0016-markdown-for-agents.md`.
