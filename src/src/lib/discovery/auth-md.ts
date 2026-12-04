/**
 * The generated `/auth.md` (the Auth.md agent-registration document).
 *
 * purview.dev is a **public static site**: no login, no accounts and no hosted
 * API (ADR 0001). The Auth.md convention expects a service to describe how an
 * agent registers and authenticates; for this origin the honest answer is that
 * it does not, so the document exists to say that plainly and to point agents at
 * the machine-readable surface they can use without any credential.
 *
 * It is generated — like `robots.txt` and the RFC 9727 API catalog — so the
 * no-registration statement, the content policy and the resource list stay
 * consistent with the rest of the site, and it is validated by
 * `discovery:validate`. See `docs/decisions/0019-auth-md.md`.
 */
export function renderAuthMd(): string {
  return `# auth.md

Purview-Dev (\`purview.dev\`) is a **public static website**. It has no login, no
user accounts and no hosted API, so there is nothing to authenticate to and no
agent registration to complete. This document is deliberately self-contained: it
states the empty registration surface rather than linking OAuth metadata that
this origin does not publish.

## Agent audience

Any automated client — search and AI crawlers, retrieval and grounding agents,
documentation and coding assistants — that reads, indexes or cites the
Purview-Dev catalogue and documentation.

## Registration and provisioning

**None.** This origin publishes no protected resource and issues no credentials:

- no sign-up, accounts or login;
- no agent registration or provisioning endpoint;
- **no \`POST /agent/auth\`** — do not probe it; nothing is created, emailed or
  issued;
- no API keys, client registration, tokens or secrets.

There is no OAuth 2.0 / OIDC authorization server, so no
\`/.well-known/oauth-protected-resource\`, no
\`/.well-known/oauth-authorization-server\` and no \`agent_auth\` block are
published. A request for credentials does not originate from this site.

## Supported methods

\`anonymous\` — every resource is public. There is no interactive or agent
registration method to advertise, and assertion-based flows such as ID-JAG or
verified-email do not apply, because there is no protected resource to issue a
credential for.

## Credential use

Not applicable — no credentials exist to issue, present or revoke, and none are
ever requested. All content is read anonymously. How the content may be used by
automated systems is declared machine-readably in [robots.txt](/robots.txt)
(Content Signals: \`search=yes, ai-input=yes, ai-train=yes\`).

## What an agent can use instead (no credentials required)

- \`/llms.txt\`, \`/llms-full.txt\` — the site's documentation for language models.
- \`/discover.json\` — the machine-readable site map.
- \`/.well-known/api-catalog\` — the RFC 9727 linkset.
- Any page with \`Accept: text/markdown\` — its Markdown representation.
- \`/sitemap-index.xml\` — the sitemaps.
`;
}
