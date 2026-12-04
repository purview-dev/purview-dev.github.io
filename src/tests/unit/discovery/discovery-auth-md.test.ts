import { describe, expect, test } from 'bun:test';

import { renderAuthMd } from '../../../src/lib/discovery/auth-md';

/**
 * `/auth.md` exists for a static site with no login, so the only thing it can
 * truthfully describe is the *absence* of a registration surface. These tests
 * pin that: the H1 the convention requires, the honest "none" statements, and
 * the pointers to the machine-readable surface that needs no credential.
 */
describe('auth.md (agent registration)', () => {
  const content = renderAuthMd();

  test('has an H1 that contains "auth.md"', () => {
    const h1 = content.match(/^#[ \t]+(.+)$/m)?.[1] ?? '';
    expect(h1.toLowerCase()).toContain('auth.md');
  });

  test('states that there is no login, registration or credential', () => {
    expect(content).toMatch(/no login/i);
    expect(content).toMatch(/no agent registration or provisioning endpoint/i);
    expect(content).toContain('`POST /agent/auth`');
  });

  test('describes the OAuth metadata as a self-describing no-auth stub', () => {
    expect(content).toContain('`agent_auth` block');
    expect(content).toContain('`/.well-known/oauth-protected-resource`');
    expect(content).toContain('`/.well-known/oauth-authorization-server`');
    expect(content).toMatch(/no-auth\s+stubs/i);
  });

  test('points at the machine-readable surface that needs no credentials', () => {
    for (const path of [
      '/llms.txt',
      '/discover.json',
      '/.well-known/api-catalog',
      '/.well-known/agent-card.json',
      '/.well-known/acp.json',
    ]) {
      expect(content).toContain(path);
    }
  });

  test('is non-empty Markdown ending with a newline', () => {
    expect(content.trim().length).toBeGreaterThan(0);
    expect(content.endsWith('\n')).toBe(true);
  });
});
