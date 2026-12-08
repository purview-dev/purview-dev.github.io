# ADR 0022 — An inventory of every package and skill, listed in the API catalog

- Status: accepted
- Date: 2026-12-08

## Context

Tooling outside this repository needs to answer one question: *what does each Purview project
publish?* — every NuGet and npm package, and every Agent Skill. The engineering playbook's
`purview-estate-catalogue` skill asks it to let a person choose which projects' skills to install.

The site already holds every fact, but no one document states them:

- `/discover.json` names each project's **primary** package only.
- `/skills.json` lists skills, and only for projects that publish some.
- `/_discovery/upstream.json` has every package, but it is internal deployment state, not a contract.

Without a published answer, the playbook was about to generate a second copy of the same data
itself — from the GitHub trees, NuGet and npm — which is two sources of truth for one fact, refreshed
on two schedules.

## Decision

1. **Publish `/inventory.json`** (`lib/discovery/inventory.ts`, served by `pages/inventory.json.ts`):
   one entry per non-archived project with its identity, every package its catalogue record declares
   (`id`, `registry`, `primary`, `description`, registry `url`), every mirrored skill (`name`,
   `description`, `url`) and the skills CLI command, or `null` when it publishes none.
2. **No versions.** A version is a registry lookup; the registry URL is given so a consumer reads it
   where it is authoritative, and the document does not change on every release.
3. **List it in `/.well-known/api-catalog`** as a second `service-desc` on the origin entry, beside
   `/discover.json`. Both carry an RFC 8288 `title` so a client tells them apart by title rather than
   by position — the title is part of the contract.
4. **Same sources, same checks.** The document is built from `loadProjects()` and `listMirroredSkills()`,
   the sources `discover.json` and `skills.json` use, so it cannot disagree with them; a unit test
   covers the builder, and a built-output test asserts the dist file matches the catalogue and the
   mirror and is listed in the API catalog.

## Consequences

- A consumer discovers the inventory from the API catalog and reads one document; the playbook no
  longer generates its own copy.
- The document is rebuilt whenever the site is — nightly when an upstream project changed
  (`upstream-refresh.yml`) and on every deploy — so it is never staler than the site.
- Schema 1 is additive-safe: a new field is not a break; removing or redefining one bumps `schema`.

## Alternatives considered

- **Add `packages[]` to `discover.json`.** It would change the meaning of a versioned, published
  document whose `package` field consumers already read. Rejected in favour of a new document.
- **Add packages to `skills.json`.** It would then have to list projects that publish no skills,
  changing what that index means. Rejected.
- **Publish `upstream.json` as the contract.** It is deployment state, shaped for change detection,
  and carries versions and hashes no consumer should depend on. Rejected.
