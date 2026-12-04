import type { ResolvedProject } from '../manifest/load';

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';

import { SKILLS_PUBLIC_DIR, listMirroredSkills, skillEntryPath } from '../skills';
import { AGENT_SKILLS_PUBLIC_PATH, agentSkillUrlPath } from './urls';

/**
 * The Agent Skills Discovery index (`/.well-known/agent-skills/index.json`).
 *
 * The [Agent Skills Discovery RFC](https://github.com/cloudflare/agent-skills-discovery-rfc)
 * (v0.2.0) gives an origin one predictable place to say **which Agent Skills it
 * publishes**, so an agent does not have to search GitHub to find them. The
 * index is a flat list: every entry names an artifact (`type`), a `url`, a
 * `description` and a SHA-256 `digest` so a client can verify what it fetched.
 *
 * purview.dev publishes skills from two places, and both belong in the index:
 *
 * - its **own** skills, the ones this repository ships at `skills/<name>/` and
 *   which product repositories install with `npx skills add purview-dev/purview-dev`
 *   (`purview-site-integration`, `purview-site-docs`, `purview-site-assessment`,
 *   …). The build copies each one under `/.well-known/agent-skills/<name>/`, the
 *   location the RFC's authors conventionally use, so the `url` is same-origin;
 * - the **mirrored project skills** (ADR 0010) the site already serves at
 *   `/skills/<project>/<name>/SKILL.md`, so a single index describes everything
 *   this origin offers.
 *
 * The index is generated from the files themselves — the descriptions from each
 * `SKILL.md` front matter, the digests from its bytes — so it cannot drift from
 * what is actually served. See `docs/decisions/0021-skills-mcp-and-web-bot-auth.md`.
 */

/** The schema URI the RFC pins for this version of the index. */
export const AGENT_SKILLS_SCHEMA = 'https://schemas.agentskills.io/discovery/0.2.0/schema.json';

/** A skill artifact is either a single `SKILL.md` or a bundled archive. */
export type AgentSkillType = 'skill-md' | 'archive';

/** One entry in the discovery index. */
export interface AgentSkillIndexEntry {
  name: string;
  type: AgentSkillType;
  description: string;
  url: string;
  digest: string;
}

export interface AgentSkillsIndex {
  $schema: string;
  skills: AgentSkillIndexEntry[];
}

/**
 * One skill this origin is about to serve, before it becomes an index entry.
 *
 * `serveDir` is set only for the repository's own skills, which the build copies
 * into `dist/.well-known/agent-skills/<name>/`; the mirrored project skills are
 * already served from `public/skills/` (copied verbatim by Astro), so they have
 * no directory to copy and are omitted here.
 */
export interface PublishedAgentSkill {
  name: string;
  description: string;
  /** Absolute path of the `SKILL.md` the digest is computed over. */
  skillFile: string;
  /** Directory to copy to the published location, when it is this repo's own. */
  serveDir?: string;
  /** Site-relative URL of the SKILL.md artifact. */
  urlPath: string;
}

/** `sha256:{hex}` digest of a file's bytes, the digest form the RFC requires. */
export function sha256DigestFile(file: string): string {
  const hex = createHash('sha256').update(readFileSync(file)).digest('hex');
  return `sha256:${hex}`;
}

/** `sha256:{hex}` digest of a UTF-8 string (used in tests). */
export function sha256Digest(text: string): string {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}

/** The `description:` front matter of a `SKILL.md`, or `''` when it has none. */
function readDescription(skillFile: string): string {
  if (!existsSync(skillFile)) {
    return '';
  }
  const match = /^---\s*\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(skillFile, 'utf8'));
  if (!match?.[1]) {
    return '';
  }
  // The front matter is YAML, so it is parsed as YAML: a folded description
  // (`description: >-` followed by an indented paragraph) must reach the index
  // as its prose, never as the literal marker.
  try {
    const parsed: unknown = parseYaml(match[1]);
    const value = (parsed as { description?: unknown } | null)?.description;
    return typeof value === 'string' ? value.trim() : '';
  } catch {
    return '';
  }
}

/**
 * The repository's own Agent Skills (`skills/<name>/SKILL.md` at the repo root).
 *
 * These are committed with the site, so the index always has at least these
 * entries even on a checkout that has not run a data sync.
 */
export function listRepositorySkills(root: string): PublishedAgentSkill[] {
  const skillsRoot = join(root, 'skills');
  if (!existsSync(skillsRoot) || !statSync(skillsRoot).isDirectory()) {
    return [];
  }
  return readdirSync(skillsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      description: readDescription(join(skillsRoot, entry.name, 'SKILL.md')),
      skillFile: join(skillsRoot, entry.name, 'SKILL.md'),
      serveDir: join(skillsRoot, entry.name),
      urlPath: agentSkillUrlPath(entry.name),
    }))
    .filter((skill) => existsSync(skill.skillFile))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/** The mirrored project skills the site already serves at `/skills/<id>/<name>/`. */
export function listProjectSkills(projects: readonly ResolvedProject[]): PublishedAgentSkill[] {
  const skills: PublishedAgentSkill[] = [];
  for (const project of projects) {
    for (const skill of listMirroredSkills(project.id)) {
      skills.push({
        name: skill.name,
        description: skill.description ?? '',
        skillFile: join(SKILLS_PUBLIC_DIR, project.id, skill.name, 'SKILL.md'),
        urlPath: skillEntryPath(project.id, skill.name),
      });
    }
  }
  return skills;
}

/**
 * Every skill this origin publishes: its own first (so they win a name clash),
 * then the mirrored project skills, deduplicated by name because the RFC's
 * `name` is the skill's identity within the index.
 */
export function collectPublishedSkills(
  root: string,
  projects: readonly ResolvedProject[],
): PublishedAgentSkill[] {
  const seen = new Set<string>();
  const published: PublishedAgentSkill[] = [];
  for (const skill of [...listRepositorySkills(root), ...listProjectSkills(projects)]) {
    if (seen.has(skill.name)) {
      continue;
    }
    seen.add(skill.name);
    published.push(skill);
  }
  return published;
}

/** Build the index document from a set of published skills. */
export function buildAgentSkillsIndex(skills: readonly PublishedAgentSkill[]): AgentSkillsIndex {
  return {
    $schema: AGENT_SKILLS_SCHEMA,
    skills: skills.map((skill) => ({
      name: skill.name,
      type: 'skill-md' as const,
      description: skill.description,
      url: skill.urlPath,
      digest: sha256DigestFile(skill.skillFile),
    })),
  };
}

/** Serialise the index as the build writes it. */
export function renderAgentSkillsIndex(skills: readonly PublishedAgentSkill[]): string {
  return `${JSON.stringify(buildAgentSkillsIndex(skills), null, 2)}\n`;
}

/** The site-relative directory the repository's own skills are published under. */
export function agentSkillServePath(name: string): string {
  return `${AGENT_SKILLS_PUBLIC_PATH}/${name}`;
}
