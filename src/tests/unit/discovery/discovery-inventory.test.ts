import type { MirroredSkill } from '../../../src/lib/skills';

import { describe, expect, test } from 'bun:test';

import {
  buildInventory,
  INVENTORY_SCHEMA_VERSION,
  renderInventory,
} from '../../../src/lib/discovery/inventory';
import { loadProjects } from '../../../src/lib/manifest/load';

/** A stand-in for the skills mirror: one skill for zodsharp, none for anything else. */
function skillsOf(projectId: string): MirroredSkill[] {
  return projectId === 'zodsharp'
    ? [
        {
          name: 'purview-zodsharp-core',
          description: 'Use when validating with ZodSharp.',
          files: [],
        },
      ]
    : [];
}

describe('inventory.json', () => {
  const projects = loadProjects();
  const inventory = buildInventory(projects, skillsOf);

  test('carries its schema version', () => {
    expect(inventory.schema).toBe(INVENTORY_SCHEMA_VERSION);
  });

  test('lists every project that is not archived, and no archived one', () => {
    const expected = projects
      .filter((project) => project.status !== 'archived')
      .map((project) => project.id)
      .toSorted();
    expect(inventory.projects.map((project) => project.id).toSorted()).toEqual(expected);
  });

  test('lists every package a project declares, not only the primary', () => {
    for (const project of projects.filter((candidate) => candidate.status !== 'archived')) {
      const entry = inventory.projects.find((candidate) => candidate.id === project.id)!;
      expect(entry.packages.map((pkg) => pkg.id).toSorted()).toEqual(
        project.packages.map((pkg) => pkg.id).toSorted(),
      );
      if (entry.packages.length > 0) {
        // Exactly one primary, and it comes first.
        expect(entry.packages.filter((pkg) => pkg.primary)).toHaveLength(1);
        expect(entry.packages[0]!.primary).toBe(true);
      }
    }
  });

  test('links each package to the registry that publishes it, with no version', () => {
    const packages = inventory.projects.flatMap((project) => project.packages);
    expect(packages.some((pkg) => pkg.registry === 'npm')).toBe(true);
    for (const pkg of packages) {
      const registry = pkg.registry === 'npm' ? 'https://www.npmjs.com/' : 'https://www.nuget.org/';
      expect(pkg.url).toStartWith(registry);
      expect(Object.keys(pkg)).not.toContain('version');
    }
  });

  test('lists the mirrored skills, and an install command only when there are some', () => {
    const zodsharp = inventory.projects.find((project) => project.id === 'zodsharp')!;
    expect(zodsharp.skills).toEqual([
      {
        name: 'purview-zodsharp-core',
        description: 'Use when validating with ZodSharp.',
        url: 'https://purview.dev/skills/zodsharp/purview-zodsharp-core/SKILL.md',
      },
    ]);
    expect(zodsharp.install).toBe(`npx skills add ${zodsharp.repository}`);

    const withoutSkills = inventory.projects.filter((project) => project.id !== 'zodsharp');
    for (const project of withoutSkills) {
      expect(project.skills).toEqual([]);
      expect(project.install).toBeNull();
    }
  });

  test('renders valid JSON on the canonical origin', () => {
    const json = renderInventory(inventory);
    expect(json.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(json) as { projects: { url: string }[] };
    for (const project of parsed.projects) {
      expect(project.url.startsWith('https://purview.dev/')).toBe(true);
    }
  });
});
