import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { validateAgentSkillsIndex } from '../../../scripts/discovery/validate';
import {
  AGENT_SKILLS_SCHEMA,
  type PublishedAgentSkill,
  buildAgentSkillsIndex,
  listRepositorySkills,
  renderAgentSkillsIndex,
  sha256Digest,
  sha256DigestFile,
} from '../../../src/lib/discovery/agent-skills';

/**
 * The Agent Skills Discovery index (`/.well-known/agent-skills/index.json`) is
 * the machine-readable answer to "what skills does purview.dev publish?" (ADR
 * 0021). These tests pin the schema, the digests and the validator.
 */

function tempRoot(): string {
  return mkdtempSync(join(tmpdir(), 'purview-skills-'));
}

function writeSkill(root: string, name: string, body: string): void {
  const dir = join(root, 'skills', name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), body, 'utf8');
}

describe('Agent Skills digests', () => {
  test('sha256Digest uses the sha256: prefix and a hex digest', () => {
    // Known vector: the SHA-256 of the empty string.
    expect(sha256Digest('')).toBe(
      'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  test('sha256DigestFile hashes the file bytes', () => {
    const root = tempRoot();
    writeSkill(root, 'demo', '---\nname: demo\ndescription: A demo.\n---\n# Demo\n');
    const skill = listRepositorySkills(root)[0]!;
    expect(sha256DigestFile(skill.skillFile)).toBe(
      sha256Digest('---\nname: demo\ndescription: A demo.\n---\n# Demo\n'),
    );
  });
});

describe('Repository skills', () => {
  test('discovers each skill and reads its folded description as prose', () => {
    const root = tempRoot();
    writeSkill(
      root,
      'alpha',
      '---\nname: alpha\ndescription: >-\n  A folded description that\n  spans two lines.\n---\n',
    );
    writeSkill(root, 'beta', '---\nname: beta\ndescription: Inline description.\n---\n');
    const skills = listRepositorySkills(root);
    expect(skills.map((skill) => skill.name)).toEqual(['alpha', 'beta']);
    expect(skills[0]?.description).toBe('A folded description that spans two lines.');
    expect(skills[1]?.description).toBe('Inline description.');
    expect(skills[0]?.urlPath).toBe('/.well-known/agent-skills/alpha/SKILL.md');
  });

  test('keeps a description whose YAML has an unquoted colon in it', () => {
    const root = tempRoot();
    writeSkill(
      root,
      'gamma',
      '---\nname: gamma\ndescription: Use for docs; maintains the site (maintain: dependency, lockfile), or checks it.\n---\n',
    );
    const skill = listRepositorySkills(root)[0]!;
    expect(skill.description).toBe(
      'Use for docs; maintains the site (maintain: dependency, lockfile), or checks it.',
    );
    expect(validateAgentSkillsIndex(renderAgentSkillsIndex([skill]))).toEqual([]);
  });

  test('returns nothing when the repository has no skills folder', () => {
    expect(listRepositorySkills(tempRoot())).toEqual([]);
  });
});

describe('Agent Skills index', () => {
  test('builds an index that satisfies the RFC schema', () => {
    const root = tempRoot();
    writeSkill(root, 'alpha', '---\nname: alpha\ndescription: Alpha.\n---\n');
    const skills: PublishedAgentSkill[] = listRepositorySkills(root);
    const index = buildAgentSkillsIndex(skills);
    expect(index.$schema).toBe(AGENT_SKILLS_SCHEMA);
    expect(index.skills).toHaveLength(1);
    expect(index.skills[0]?.name).toBe('alpha');
    expect(index.skills[0]?.type).toBe('skill-md');
    expect(index.skills[0]?.description).toBe('Alpha.');
    expect(index.skills[0]?.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  test('renders JSON that passes discovery:validate', () => {
    const root = tempRoot();
    writeSkill(root, 'alpha', '---\nname: alpha\ndescription: Alpha.\n---\n');
    const json = renderAgentSkillsIndex(listRepositorySkills(root));
    expect(json.endsWith('\n')).toBe(true);
    expect(validateAgentSkillsIndex(json)).toEqual([]);
  });

  test('rejects a bad schema, empty list, bad digest and bad name', () => {
    expect(validateAgentSkillsIndex('{ "skills": [] }')).toContain(
      `agent-skills index "$schema" is not ${AGENT_SKILLS_SCHEMA}.`,
    );
    expect(
      validateAgentSkillsIndex(JSON.stringify({ $schema: AGENT_SKILLS_SCHEMA, skills: [] })),
    ).toContain('agent-skills index lists no skills.');
    const bad = JSON.stringify({
      $schema: AGENT_SKILLS_SCHEMA,
      skills: [{ name: 'Bad Name', type: 'nope', description: '', url: '', digest: 'md5' }],
    });
    const errors = validateAgentSkillsIndex(bad);
    expect(errors.length).toBeGreaterThanOrEqual(4);
  });

  test('rejects content that is not valid JSON', () => {
    expect(validateAgentSkillsIndex('not json')).toEqual(['agent-skills index is not valid JSON.']);
  });
});
