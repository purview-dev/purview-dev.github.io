import { describe, expect, test } from 'bun:test';

import { validateAgentCard } from '../../../scripts/discovery/validate';
import {
  A2A_PROTOCOL_VERSION,
  buildAgentCard,
  renderAgentCard,
} from '../../../src/lib/discovery/agent-card';

/**
 * The A2A Agent Card gives an agent that probes `/.well-known/agent-card.json` a
 * truthful description of this origin's read-only documentation surface. These
 * tests pin the fields the A2A spec requires and the "no task server" statement
 * (ADR 0020).
 */
describe('A2A Agent Card', () => {
  const card = buildAgentCard('1.2.3');

  test('carries the identity fields the A2A spec requires', () => {
    expect(card.name.length).toBeGreaterThan(0);
    expect(card.description.length).toBeGreaterThan(0);
    expect(card.version).toBe('1.2.3');
    expect(card.protocolVersion).toBe(A2A_PROTOCOL_VERSION);
  });

  test('advertises an interface with an absolute service URL and a transport', () => {
    expect(card.supportedInterfaces).toHaveLength(1);
    expect(card.supportedInterfaces[0]?.url).toBe('https://purview.dev/');
    expect(card.supportedInterfaces[0]?.transport.length).toBeGreaterThan(0);
  });

  test('declares capabilities and at least one fully-described skill', () => {
    expect(typeof card.capabilities).toBe('object');
    expect(card.skills.length).toBeGreaterThan(0);
    for (const skill of card.skills) {
      expect(skill.id.length).toBeGreaterThan(0);
      expect(skill.name.length).toBeGreaterThan(0);
      expect(skill.description.length).toBeGreaterThan(0);
    }
  });

  test('states plainly that no A2A task server is hosted', () => {
    expect(card['_comment']).toMatch(/no A2A task server/i);
  });

  test('renders valid JSON on the canonical origin, ending with a newline', () => {
    const json = renderAgentCard('1.2.3');
    expect(json.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(json) as { supportedInterfaces: { url: string }[] };
    expect(parsed.supportedInterfaces[0]?.url.startsWith('https://purview.dev/')).toBe(true);
  });

  test('the generated card passes discovery:validate', () => {
    expect(validateAgentCard(renderAgentCard('1.2.3'))).toEqual([]);
  });
});
