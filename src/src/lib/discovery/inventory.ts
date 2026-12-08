import type { ResolvedProject } from '../manifest/load';
import type { MirroredSkill } from '../skills';

import { skillEntryPath, skillsInstallCommands } from '../skills';
import { absoluteUrl, packagePageUrl } from '../urls';
import { docsUrl, projectPageUrl } from './urls';

/**
 * The `/inventory.json` document: everything the estate publishes, per project.
 *
 * `discover.json` maps the site and names each project's *primary* package;
 * `skills.json` lists the skills of the projects that publish them. Neither says,
 * in one place, every package and every skill a project publishes — which is the
 * question a consumer choosing what to install asks. This document answers it,
 * built from the same two sources so it cannot disagree with them: the catalogue
 * record's `packages` and the skills actually mirrored (ADR 0010).
 *
 * Versions are deliberately absent. A version is a registry lookup; the registry
 * URL is given instead, so a consumer reads the number where it is authoritative.
 * The document is listed in `/.well-known/api-catalog`, which is how a client
 * finds it rather than hard-coding its path.
 */

/** Bumped when a field is removed or changes meaning; adding a field is not a break. */
export const INVENTORY_SCHEMA_VERSION = 1;

export interface InventoryPackage {
  id: string;
  registry: 'nuget' | 'npm';
  primary: boolean;
  description: string | null;
  url: string;
}

export interface InventorySkill {
  name: string;
  description: string | null;
  url: string;
}

export interface InventoryProject {
  id: string;
  name: string;
  description: string;
  repository: string;
  repositoryUrl: string;
  url: string;
  docs: string | null;
  category: string;
  status: string;
  experimental: boolean;
  packages: InventoryPackage[];
  skills: InventorySkill[];
  /** The skills CLI command for this project, or null when it publishes no skills. */
  install: string | null;
}

export interface Inventory {
  schema: number;
  projects: InventoryProject[];
}

/** One project's packages, primary first, then by id. */
function packagesOf(project: ResolvedProject): InventoryPackage[] {
  const primary = project.packages.find((pkg) => pkg.primary) ?? project.packages[0];
  return project.packages
    .map((pkg) => {
      const registry = pkg.registry ?? 'nuget';
      return {
        id: pkg.id,
        registry,
        primary: pkg === primary,
        description: pkg.description ?? null,
        url: packagePageUrl(registry, pkg.id),
      };
    })
    .toSorted((a, b) => Number(b.primary) - Number(a.primary) || a.id.localeCompare(b.id));
}

/**
 * Build the inventory for the given projects. Archived projects are left out:
 * they publish nothing a consumer should choose. `skillsOf` is injected so the
 * builder is pure and testable without a mirrored `public/skills/`.
 */
export function buildInventory(
  projects: readonly ResolvedProject[],
  skillsOf: (projectId: string) => readonly MirroredSkill[],
): Inventory {
  return {
    schema: INVENTORY_SCHEMA_VERSION,
    projects: projects
      .filter((project) => project.status !== 'archived')
      .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((project) => {
        const skills = skillsOf(project.id).map((skill) => ({
          name: skill.name,
          description: skill.description,
          url: absoluteUrl(skillEntryPath(project.id, skill.name)),
        }));
        return {
          id: project.id,
          name: project.name,
          description: project.shortDescription,
          repository: project.repository,
          repositoryUrl: project.sourceUrl,
          url: projectPageUrl(project.id),
          docs: project.docs ? docsUrl(project.id) : null,
          category: project.category,
          status: project.status,
          experimental: project.experimental,
          packages: packagesOf(project),
          skills,
          install: skills.length > 0 ? skillsInstallCommands(project.repository)[0]!.command : null,
        };
      }),
  };
}

/** Serialise the inventory as the build writes it. */
export function renderInventory(inventory: Inventory): string {
  return `${JSON.stringify(inventory, null, 2)}\n`;
}
