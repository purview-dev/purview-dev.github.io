# Purview-Dev website

[![Release](https://img.shields.io/github/v/release/purview-dev/purview-dev.github.io.svg)](https://github.com/purview-dev/purview-dev.github.io/releases)
[![Build](https://img.shields.io/github/actions/workflow/status/purview-dev/purview-dev.github.io/deploy.yml?label=build)](https://github.com/purview-dev/purview-dev.github.io/actions/workflows/deploy.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE.md)

The public website and unified documentation portal for the
[Purview-Dev](https://github.com/purview-dev) open-source organisation. It is a
fully static site that works as both a marketing and project-discovery site and
a single technical documentation portal for the Purview .NET product family.

- Production URL: https://purview.dev
- Documentation: aggregated from every product repository
- Releases: GitHub + NuGet metadata fetched at build time

# Beta notice

This site is currently in **beta**. Release data and aggregated documentation are refreshed from the source repositories on an ongoing basis (the deployment workflow also runs a weekly refresh).

The site is built with [Astro](https://astro.build) and
[Starlight](https://starlight.astro.build), styled with
[Tailwind CSS](https://tailwindcss.com), and enhanced with a few small
[Preact](https://preactjs.com) islands. Every page is pre-rendered to static
HTML; nothing depends on a server at runtime.

The repository is a [Bun workspace](https://bun.sh/docs/install/workspaces) whose
single package — the Astro site — lives in `src/`. All commands are run from the
repo root and delegated to the package:

```
purview-dev/                  # workspace root
├── package.json              # workspace root; delegates scripts to src/
├── justfile                  # task runner (runs in the src/ package)
├── AGENTS.md                 # repository context and agent rules (ADR 0003)
├── .agents/                  # agents, skills, and prompts for catalogue/docs work
├── skills/                   # skills product repositories install (npx skills add purview-dev/purview-dev)
├── docs/decisions/           # architectural decision records
└── src/                      # the Astro site package (@purview-dev/website)
    ├── assets/branding/      # approved branding sources (never modified)
    ├── astro.config.ts       # Astro + Starlight configuration
    ├── public/               # committed static assets (robots.txt, site.webmanifest)
    ├── scripts/              # data sync, branding, checks, fetchers
    ├── src/
    │   ├── content.config.ts # Starlight docs collection schema
    │   ├── content/docs/     # GENERATED documentation mirror (gitignored)
    │   ├── data/projects/    # Records this repo still owns (a project owns its own - ADR 0013)
    │   ├── data/external-projects.yml # Collaborations the organisation does not own
    │   ├── lib/              # manifest, releases, docs, urls, site constants
    │   ├── components/       # shared chrome, Starlight overrides, islands
    │   ├── layouts/          # SiteLayout.astro (marketing pages)
    │   ├── pages/            # Home, catalogue, releases, about, 404
    │   └── styles/global.css # design tokens + Tailwind/Starlight theme
    ├── tests/                # unit tests + built-output assertions
    └── fixtures/             # committed offline data fixtures
```

See `docs/decisions/` for the architectural decision records.

## Technology choices

| Area                      | Tool                                   | Version |
| ------------------------- | -------------------------------------- | ------- |
| Runtime / package manager | Bun                                    | 1.4.4   |
| Framework                 | Astro                                  | 7.4.5   |
| Documentation theme       | Starlight                              | 0.42.8  |
| Styling                   | Tailwind CSS                           | 4.3.3   |
| Islands                   | Preact                                 | 10.29.8 |
| Syntax highlighting       | Shiki (Astro built-in `<Code>`)        | 4.4.3   |
| Linting                   | oxlint                                 | 1.83.0  |
| Formatting                | oxfmt                                  | 0.68.0  |
| TypeScript                | 5.9.3                                  |
| Search                    | Pagefind (bundled with Starlight)      | —       |
| LLM outputs               | starlight-llms-txt                     | 0.12.0  |
| Link validation           | starlight-links-validator + dist crawl | —       |
| Sidebar topics            | starlight-sidebar-topics               | 0.9.0   |

All application and configuration code is TypeScript. oxfmt does not yet
support `.astro` files (oxc-project/oxc#15665), so `.astro` components are
formatted by hand per the project style guide; they are still linted by oxlint
and type-checked by `astro check`.

## Prerequisites

- [Bun](https://bun.sh) 1.4.4 (the version is pinned in `package.json` via
  `packageManager`)
- [Node.js](https://nodejs.org) 26 LTS (Astro's tooling enforces a minimum Node
  version; the floor is declared in `engines.node` as `>=26.0.0`)
- [Just](https://github.com/casey/just) (a command runner; install via
  `winget install casey.just`, `brew install just`, or `cargo install just`)
- Git

## Initial setup

```shell
bun install
just install-hooks   # installs Lefthook Git hooks
```

The first build needs network access to fetch documentation from the product
repositories and release metadata from GitHub/NuGet. After that, a typed cache
(`.cache/`) and committed fixtures make offline builds work.

## Bun usage

`bun` is the only package manager and runtime. Use `bun add`/`bun remove` to
change dependencies and commit `bun.lock`. Run scripts with `bun run <script>`.

## Just commands

`just` is the task runner. The authoritative validation command is:

```shell
just validate
```

It runs, in order: formatting check → lint → typecheck → unit tests → branding
asset checks → catalogue checks → production build → link crawl →
generated-output checks → built output tests.

| Recipe             | Purpose                                             |
| ------------------ | --------------------------------------------------- |
| `install`          | Install dependencies and Git hooks                  |
| `install-hooks`    | Install Lefthook Git hooks only                     |
| `data-sync`        | Refresh docs mirrors and release data (cache-first) |
| `dev`              | Start the dev server (runs data sync first)         |
| `format`           | Format all supported files and auto-fix lint        |
| `format-check`     | Verify formatting                                   |
| `lint`             | Lint all files                                      |
| `typecheck`        | `astro check` + strict TypeScript                   |
| `test`             | Deterministic unit test suite                       |
| `test-dist`        | Assert built outputs (llms, sitemap, no secrets)    |
| `build`            | Production build (runs data sync first)             |
| `ci-build`         | Full CI validation chain used by the shared pipeline |
| `preview`          | Preview the production build                        |
| `check-assets`     | Validate branding sources and generated assets      |
| `check-links`      | Validate internal links across `dist/`              |
| `check-generated`  | Validate caches and built outputs                   |
| `check-projects`   | Validate the project catalogue invariants           |
| `fetch-releases`   | Refresh release data from live sources              |
| `refresh-fixtures` | Rebuild committed test fixtures from live sources   |
| `clean`            | Remove build output, caches, and generated mirrors  |

## Lefthook setup

Lefthook installs two hooks:

- `pre-commit`: formats and lints staged files (oxfmt + `oxlint --fix`), then
  re-stages them.
- `pre-push`: runs the complete `just validate`.

Install with `just install-hooks`. The hooks call the same commands as
`package.json` scripts, the `justfile`, and CI — validation is never duplicated.

## Environment variables

See `.env.example`. All values are optional.

| Variable                    | Purpose                                                                      |
| --------------------------- | ---------------------------------------------------------------------------- |
| `SITE_URL`                  | Canonical site URL (default `https://purview.dev`)                           |
| `PAGES_BASE`                | Astro base path; `/` for custom domain/org Pages, `/repo/` for project Pages |
| `GITHUB_TOKEN`              | Optional token to raise GitHub API rate limits (never committed)             |
| `DATA_MODE`                 | `auto` (default), `live`, `cache`, or `fixture`                              |
| `DATA_FALLBACK_TO_FIXTURES` | Whether offline builds may use committed fixtures                            |

Secrets are never included in generated HTML, static JSON, or the client
bundle.

## Local development

```shell
just dev
```

The dev server starts after a data sync. Edit `src/src/pages/` for marketing
pages and a project's own `.config/purview-docs.yml` for that project's catalogue record —
the records a project does not own yet are still under `src/src/data/projects/`, and are edited here.
Documentation pages
are generated under `src/src/content/docs/` and should not be edited by hand —
change the source repository instead and re-run `just data-sync`.

## Testing and validation

Unit tests live in `src/tests/unit/` (Bun's test runner) and run without network
or live APIs — they use committed fixtures under `src/fixtures/`. Built-output
assertions live in `src/tests/dist/`. `just validate` runs everything needed to
prove the site is safe to merge.

## Branding asset handling

The approved branding sources live in `src/assets/branding/` and are never
modified. `just data-sync` runs `src/scripts/process-branding.ts`, which copies
the assets the built site needs into `src/public/` (adaptive SVG masters for the
favicon, header logo, and banner, light/dark PNG variants, raster favicons,
touch/application icons, and the generated Open Graph image). The design tokens
in `src/src/styles/global.css` are derived from the brand values in
`src/assets/branding/README.md` (purple `#8B3DFF`, deep purple `#6820D2`, ink
`#17141F`/`#FFFFFF`). `just check-assets` validates the sources and the
generated copies.

## Project catalogue

Every project publishes its catalogue record at `.config/purview-docs.yml` in its own repository
(ADR 0013), which the site reads at build time from that repository's default branch, so a record
changes in the same pull request as the project it describes. Records a project does not own yet live
under `src/src/data/projects/` — a project-owned record wins when both exist — and
`src/src/data/external-projects.yml` holds the collaborations the organisation does not own.

Everything is validated at build time by a typed Zod schema
(`src/src/lib/manifest/schema.ts`). Validation failures name the record's owner, the
offending property, the expected shape, and a remediation hint.

### Adding a new Purview-Dev project

1. Add the record at `.config/purview-docs.yml` in the project's repository (or under
   `src/src/data/projects/<id>.yml` here, until the project owns one) with a unique `id`, `name`,
   `shortDescription`, `description`, `repository` (a purview-dev repo),
   `category`, `status`, and optional `order`. Set `experimental: true` for an
   exploratory project — it is a flag orthogonal to `status` (ADR 0004).
2. Declare its NuGet packages under `packages` — every package id must belong to
   exactly one project.
3. Declare documentation under `docs`:
   - `source: github-path` + `path` for in-repo docs (optionally
     `readmeAsIndex: true`),
   - `source: wiki` for a GitHub wiki,
   - `source: readme` for projects documented by their README.

   Use `rootPage` to name the page served at `/docs/<project>/` and `exclude`
   to drop files from the aggregation — see
   [Documentation landing pages](#documentation-landing-pages).
4. Add concrete `useCases` (see [Use cases](#use-cases)) — at least one is
   expected for every active project. Each entry needs an `audience`
   (`developer`, `team-lead`, `architect`, or `contributor`), `title`,
   `scenario`, and `outcome`; `code` + `language`, `evidence`, and `docsPage`
   are optional.
5. Add relationships with `related`, or `supersededBy`/`supersedes` for
   archived projects.
6. Credit upstream work with `acknowledgments` (`name`, `url`, and an optional
   `description`) when the project is based on, or forked from, another
   project — for example ZodSharp credits the original Zod and the
   `guinhx/ZodSharp` port it was forked from.
7. Run `just validate` — the manifest schema, catalogue page, project page,
   docs aggregation, and release transforms are all regenerated from this one
   file.

### Adding an external (collaboration) project

Projects the organisation contributes to but does not own are listed under
`externalProjects` in the same file. They are rendered in a "Collaborations"
section on the catalogue page and link to their own site/repository (e.g.
`https://likec4.dev` for LikeC4) rather than the Purview catalogue.

## Use cases

Each project's `useCases` entries are the site's "concrete evidence": an
audience-tagged example of the tool solving a real problem, showing the code and
stating the outcome. Prose explains intent; a use case is meant to prove it.

- `audience` — `developer`, `team-lead`, `architect`, or `contributor`.
- `title` / `scenario` / `outcome` — the headline, the situation, and what the
  reader gets.
- `code` + `language` — a short, accurate snippet. The schema requires
  `language` whenever `code` is present.
- `evidence` — a hard fact: a before/after, a count, a generated-output excerpt,
  or a measured property (for example ZodSharp's zero-allocation valid path).
- `docsPage` — an optional docs page slug; the card links to
  `/docs/<project>/<docsPage>/`. The post-build link crawl fails the build if a
  deep link does not resolve, so these cannot rot.

Use cases surface in three places: the home page ("What it looks like in
practice"), each project page ("Use cases"), and the filterable catalogue at
`/use-cases/` (filter by audience, free-text search). Keep snippets short and
point at the documentation for depth rather than duplicating long examples.

## Documentation aggregation

Documentation is owned by each product repository and presented through this
portal. The aggregation (`src/lib/docs/aggregate.ts`) fetches each project's
docs (in-repo `docs/`, GitHub wikis via a shallow clone, or the README), then:

- injects front matter (title, description, owners, status, the experimental flag,
  last review date, source repository, edit URL),
- selects the page served at `/docs/<project>/` from `docs.rootPage`, otherwise
  the conventional `index.md`/`Home.md`/`readme.md`, otherwise the repository
  README when `readmeAsIndex: true`,
- converts GitHub alert blockquotes to Starlight asides,
- rewrites relative links and images so they resolve inside the portal, resolving
  each link against the page that contains it (which is what GitHub does),
- honours `_Sidebar.md` ordering when the source provides it,
- derives each page's slug from its path relative to the docs root (ADR 0011), so
  a topic folder stays a path segment — `schemas/Custom-Rules.md` is published at
  `/docs/<project>/schemas/custom-rules/` — while a flat corpus keeps the
  single-segment slug it always had. Each segment is reduced to lower-case
  letters, digits and dashes, so any folder name publishes a URL that needs no
  percent-encoding (`API v2 (beta)/` → `api-v2-beta/`).

### Documentation landing pages

`docs.exclude` removes source files from the aggregation *before* the landing
page is selected. That ordering is what keeps a designated `rootPage` in charge
when the repository also ships a conventional `index.md` — for example the
`index.md` stub required by a Backstage/TechDocs catalogue:

```yaml
docs:
  source: github-path
  path: docs/wiki
  rootPage: Getting-Started.md
  exclude:
    - _Sidebar.md
    - index.md
```

Without the exclusion the aggregation raises a `DocsValidationError`: naming a
non-index page in `docs.rootPage` while an `index.md`/`Home.md`/`readme.md`
already exists is otherwise treated as a misconfiguration. Exclusion patterns
match the file's base name (not its repository path) and accept `*` wildcards.

Each documentation page shows its owning project, lifecycle status, staleness
(last review older than 365 days, configurable in
`src/lib/docs/staleness.ts`), and an edit link to the source repository.

### Moving a documentation page

A page's folder is part of its URL, so reorganising a docs tree changes published
URLs. Declare the move once in the project catalogue and the build writes a
meta-refresh redirect from the old slug to the new one:

```yaml
docs:
  redirects:
    custom-rules: schemas/custom-rules
```

Redirects never overwrite a real page, and a pair is skipped while the channel has
not published the new address — so while a `live` channel is pinned to a tag from
before the move, nothing happens; at promotion each redirect appears (ADR 0011).
`docsPage` deep links are the exception: the catalogue keeps them a single path
segment, so a page the catalogue deep-links either stays at the docs root or moves
together with its deep link.

### Live and prerelease documentation

A project whose default branch is ahead of its latest release can publish two
views of its docs (ADR 0009):

```yaml
docs:
  source: github-path
  path: docs/wiki
  channels:
    live:
      ref: latest-stable   # newest non-prerelease release tag
    prerelease:
      ref: default         # the repository's default branch
```

The `live` channel is the default and keeps the canonical `/docs/<project>/`
URLs; the `prerelease` channel is served at `/docs/<project>/prerelease/`.
Versions are first-class: each published version has its own page list, its own
machine-readable bundle, and its own entry on the documentation portal — same
product, different version, therefore different docs. The sidebar stays
hierarchical, with one entry per project, and its page list follows the version
you are reading. The version itself appears only in the page switcher, which is
shown while two versions are published and names both. Only `github-path`
sources support two channels.

**Promotion is automatic.** The build publishes the prerelease channel only
while a prerelease version outranks the newest stable release — comparing GitHub
release tags with NuGet versions — so publishing `3.0.0` retires the docs for
`3.0.0-prerelease.N` on the next deploy with no manifest change. The channel
returns by itself when the next prerelease is cut. Nothing here requires a
clone-and-PR step before a deploy. Retired URLs are not left broken: the build
writes a `noindex` meta-refresh page for each one that points at the live page with
the same slug, or — for a slug the reorganised live tree now publishes somewhere
else — at the new address the project declared in `docs.redirects` (GitHub Pages
serves files only, so there is no redirect config to declare).

## Agent skills

Purview projects publish Agent Skills at `skills/<name>/SKILL.md` and deliver
them with the skills CLI (`npx`, `bunx`, `pnpm dlx` or `yarn dlx` — every runner
is offered); nothing ships a skill in a NuGet package. The catalogue declares the
skills a project authors, `just data-sync` mirrors each whole skill directory to
`public/skills/<project>/<skill>/…`, and the site presents them in project
context (ADR 0010):

- each project page lists that project's skills with the description from its
  own `SKILL.md` and a direct link to the file;
- `/skills.json` is the machine-readable index (install commands per package
  manager, URLs, files);
- `/inventory.json` lists every package and every skill each project publishes,
  and is listed in `/.well-known/api-catalog` (ADR 0022);
- `/skills/` redirects to `/projects/`, because a skill only makes sense next to
  the project that authors it.

The install block is one component (`components/SkillInstall.astro`), rendered
unchanged on every project page that declares skills, so the instructions are
identical across the suite. Each command is an Expressive Code block, so it
carries the copy button:

```yaml
skills:
  - name: pm-park
  - name: pm-shape
```

`just check-projects` fails when a declared skill has no mirror, and
`just check-generated` fails when one is missing from the build.

### Skills for product repositories

This repository also publishes skills, from `skills/` at its root, for agents
working in the product repositories (ADR 0013):

```shell
npx skills add purview-dev/purview-dev
```

| Skill | Use it to |
| --- | --- |
| `purview-site-integration` | make a repository readable by the site, and prepare its catalogue entry |
| `purview-site-docs` | lay out documentation hierarchically, pair LikeC4 and Mermaid diagrams, record moves in `_redirects.yml` |
| `purview-site-assessment` | run `scripts/assess.mjs` over a checkout and get a prioritised report with fixes |

## Release data

Release data is fetched at build time — never from the visitor's browser.
`src/lib/releases/` separates GitHub/NuGet HTTP clients, response normalisation,
semver-based version selection, project↔package association, and the typed
cache. Version selection is based on semver tags because the organisation's
changesets automation publishes `vX.Y.Z-prerelease.N` tags with the GitHub
`prerelease` flag set to `false`.

The one thing the browser does fetch is the **NuGet version numbers the page
already shows**: the build-time value renders first, then the browser re-checks
the NuGet flat-container index, applies any strictly higher version, and stores
the result in `localStorage` for six hours. This is what lets a published package
appear without redeploying the site (ADR 0008, `src/lib/releases/live.ts`). The
home-page snapshot, the package tables on `/releases/` and the project pages, and
the version pinned in the install snippets all refresh this way; the GitHub
release cards, downloads, docs, `llms*.txt`, `discover.json` and the sitemap stay
build-time.

- `just fetch-releases` fetches live data into `src/.cache/releases/releases.json`
  (typed, versioned, timestamped, gitignored).
- Without a cache, the site falls back to committed fixtures under
  `src/fixtures/releases/` and labels the data source (`live` / `cache` /
  `fixture`) in the UI.
- A package that has only prereleases is still listed: the stable cell reads `—`
  and the prerelease cell carries the version. Package membership comes from the
  catalogue (`packages:`), so a new package is one manifest entry — the release
  data supplies its versions, downloads and deprecation state.
- `just refresh-fixtures` regenerates the committed test fixtures from live
  sources (review the diff before committing).

## LLM-readable outputs

The build generates `/llms.txt`, `/llms-small.txt`, and `/llms-full.txt`
(Starlight's `starlight-llms-txt` plugin) using canonical production URLs and
the aggregated documentation.

Each documented project is also emitted as its own scoped bundle by the
discovery integration (see [docs/discovery.md](docs/discovery.md)) at
`/projects/<id>/llms.txt` (a concise index) and `/projects/<id>/llms-full.txt`
(the project's aggregated documentation), following the `llms.txt` convention at
the per-project scope. Documentation versions are first-class, so a second
published channel gets its own pair under its channel segment
(`/projects/<id>/<channel>/llms.txt`, `/projects/<id>/<channel>/llms-full.txt`):
one corpus never mixes two versions of the same page. Every bundle names its
version and links the other versions' bundles. The project page, each
documentation version's overview page, the documentation portal, `discover.json`
and `/llms.txt` all link to those paths.

The suite-level narrative in `/llms.txt` is generated from the project catalogue
(`src/src/lib/llms-details.ts`) rather than authored by hand, so it cannot drift
from the projects the site actually ships.

The built outputs are asserted by `tests/dist/` and `just check-generated`.

## Adding a project and working with agents

The repository ships agent tooling for its two recurring catalogue tasks — adding a project and
auditing the ones already published (ADR 0003):

| Task | Agent | Skills |
| ---- | ----- | ------ |
| Add and integrate a repository | `.agents/agents/catalogue-onboarder.agent.md` | `add-project-intake`, `add-catalogue-project`, `project-manifest-reference`, `docs-aggregation-rules`, `use-case-authoring`, `github-repo-metadata` |
| Audit and repair the catalogue | `.agents/agents/catalogue-auditor.agent.md` | `audit-catalogue-projects`, plus the reference skills |

`AGENTS.md` holds the repository context and the mandatory rules, `.github/copilot-instructions.md`
the always-on subset, and `.agents/prompts/` provides `add-project.prompt.md` and
`audit-projects.prompt.md`.

The deterministic half of the guarantee is `just check-projects`
(`src/scripts/check-projects.ts`), which runs inside `just validate` and fails on catalogue drift:
schema failures, documentation that does not resolve, missing or malformed use cases, unpublished or
duplicated packages, a `status` that contradicts the repository's archived flag or the NuGet release
channel, an `experimental` flag on an archived project, missing repository topics (the site's tags),
and a documented project whose default branch is not `main`. Quality observations that cannot be
decided mechanically are printed as warnings — including `experimental` paired with a stable release
channel.

## Site versioning and releases

The site is versioned like every other purview-dev repository. The single
source of truth is the `version` field in the root `package.json`; the footer
shows the current `v{version}` (linking to the repository's GitHub releases
page), read at build time by `src/src/lib/site-version.ts`.

Building and release flow run through the shared
[Purview.Build](https://purview.dev/projects/build/) system as a `Web` project
(`Build:ProjectType=Web` in `purview-build.json`): the pipeline runs the root
`package.json` scripts (`bun install`, `bun run format:check`/`bun run lint`,
`bun run test`) and the `ci:build` script, which chains data sync, typecheck,
asset checks, the production build, link crawl, generated-output checks, and
built-output tests. Releasing means bumping `version` in the root
`package.json` and merging: the `Release` workflow (`purview-release.yml`,
`release-mode: GitHubRelease`) runs the pipeline, tags `v{version}`, and uploads
the built `dist/` zip as a GitHub release asset. Content-only updates do not
need a version bump; they are handled by `deploy.yml`, which republishes the
site to GitHub Pages from the latest synced data.

## GitHub Pages deployment

This repository is the organisation Pages repository
(`purview-dev/purview-dev.github.io`), so the site is served at the root
(`https://purview-dev.github.io/`). `.github/workflows/deploy.yml` builds and
deploys through the official GitHub Pages actions (`configure-pages`,
`upload-pages-artifact`, `deploy-pages`) and resolves the deployment base and
site URL automatically:

- **Organisation Pages** (`<owner>.github.io`): base `/`, site
  `https://<owner>.github.io`.
- **Project Pages** (`<owner>/<repo>`): base `/<repo>`, site
  `https://<owner>.github.io`.
- **Custom domain** (`purview.dev`): once DNS is configured at your registrar
  (CNAME/ALIAS to `purview-dev.github.io`, or A/AAAA per GitHub's guidance), set
  the repository **variables** `SITE_URL=https://purview.dev` and `PAGES_BASE=/`,
  and configure the custom domain in **Settings → Pages → Custom domain**. The
  domain is managed through the Pages settings for the GitHub Actions
  deployment; no `public/CNAME` file is required.

Configuration notes:

- Enable Pages with **Source: GitHub Actions** in the repository settings and
  create the `github-pages` environment.
- The custom domain is configured in the repository's Pages settings
  (**Settings → Pages → Custom domain**), not by a committed `public/CNAME`
  file, so no `CNAME` needs to be maintained in the source tree.

### HTTPS for the custom domain

HTTPS is enforced at the **Cloudflare** edge, not by GitHub Pages. Because
`purview.dev` is proxied through Cloudflare (orange cloud), GitHub cannot
complete the Let's Encrypt HTTP-01 challenge, so the repository's **Enforce
HTTPS** toggle stays unavailable with the message *"your domain is not properly
configured to support HTTPS"*. This is expected, not a misconfiguration:

- Cloudflare's **Always Use HTTPS** setting redirects `http://purview.dev/…` to
  `https://purview.dev/…`, so the canonical origin is always HTTPS.
- The only side effect is that GitHub's default-domain redirect
  (`purview-dev.github.io` → `purview.dev`) targets `http://`, adding one extra
  hop before the HTTPS redirect. Search engines follow the chain to the
  canonical URL and treat it as a redirect, not a duplicate.

Do not try to force the GitHub toggle on: it would require temporarily setting
the Cloudflare DNS record to **DNS only** (grey cloud) so GitHub can issue the
certificate, and renewals can fail again once the record is proxied.

The workflow resolves the deployment base and site URL, then runs
`just validate` once: that syncs the release and documentation data live (a
fresh checkout has no cache), builds the site with the resolved base applied,
and runs every check against it. It uploads `./src/dist`.

### Repository-dispatch integration

A release in another purview-dev repository can trigger a site rebuild without
granting that repository any secrets. In that repository's release workflow,
call:

```shell
gh api repos/purview-dev/purview-dev/dispatches \
  -f event_type=purview-site-rebuild \
  -f "client_payload[repository]=purview-dev/<repo>" \
  -f "client_payload[version]=<v1.2.3>"
```

`upstream-refresh.yml` listens for `repository_dispatch` with type
`purview-site-rebuild`. It waits 15 minutes so the release's packages finish
publishing (a newer dispatch cancels a run that is still waiting, so a burst of
releases builds once), then rebuilds only if something changed upstream. The
payload is informational; the build always fetches fresh data itself.

### Nightly upstream refresh

No product repository needs the dispatch. Every night `upstream-refresh.yml`
compares each catalogue project's default-branch head, tags and package versions
with the state the deployed site recorded at build time
(`/_discovery/upstream.json`), and calls `deploy.yml` only when something moved
(ADR 0014). Run it by hand from the Actions tab (`force` rebuilds regardless), or
locally with `just upstream-check`.

The release workflow is intentionally scoped to root `package.json` changes so
content refreshes do not get blocked by an unchanged version or an existing
`v{version}` tag.

## Search & AI discovery

The site is discoverable by search engines and AI tooling through a single,
generated discovery layer: a partitioned sitemap (`/sitemap-index.xml` →
`/sitemaps/{pages,projects,llms}.xml`), `robots.txt`, root and per-project
`llms.txt` / `llms-full.txt`, a Purview-specific `/discover.json`, and `/inventory.json` —
every package and skill per project, listed in the API catalog (ADR 0022). Everything
is derived from the project catalogue, the docs manifest and the release cache —
there is no hand-maintained URL list. The homepage response advertises that
surface through HTTP `Link` headers (RFC 8288 / RFC 9727 §3), added by the edge
Worker, and `/auth.md` plus the A2A Agent Card, OAuth and ACP discovery documents
(`/.well-known/agent-card.json`, `oauth-authorization-server`,
`oauth-protected-resource`, `acp.json`) record that the site has no login, no
authorization server and no commerce (ADR 0019, ADR 0020). After a successful
deployment,
IndexNow notifies participating engines about changed URLs only.

```shell
bun run discovery:validate            # validate the built discovery artifacts
bun run discovery:manifest            # regenerate artifacts from the current caches
bun run discovery:key                 # write /<INDEXNOW_KEY>.txt from the secret
bun run discovery:indexnow --dry-run  # show what would be submitted (no network, no key)
```

One-time operator setup (Google Search Console domain property, Bing Webmaster
Tools, and the `INDEXNOW_KEY` secret) plus the full operational checklist live in
[docs/discovery.md](docs/discovery.md); see also
[docs/decisions/0007-search-and-discovery.md](docs/decisions/0007-search-and-discovery.md).

## Dependency maintenance

Dependabot (`.github/dependabot.yml`) keeps Bun dependencies and GitHub Actions
up to date. Minor/patch updates are grouped per ecosystem; major updates are
kept separate for review.

## Troubleshooting

- **Build fails with "No release data available"**: run `just fetch-releases`,
  or check that `DATA_FALLBACK_TO_FIXTURES` is not set to `false` while offline.
- **Docs are missing after a fresh clone**: run `just data-sync` once with
  network access (the docs mirror is generated and gitignored).
- **GitHub API 403s**: you have hit the unauthenticated rate limit. Set a
  `GITHUB_TOKEN` (e.g. from `gh auth token`) or wait for the limit to reset.
- **`.astro` files are not reformatted**: oxfmt does not support Astro yet
  (oxc-project/oxc#15665); format them by hand — they are still linted and
  type-checked.
- **Formatting diffs in generated content**: never edit `src/src/content/docs/`
  or `src/.cache/` by hand; regenerate them with `just data-sync`.
