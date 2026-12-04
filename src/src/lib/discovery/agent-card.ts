import { SITE } from '../site';
import { canonical } from './urls';

/**
 * The A2A Agent Card (`/.well-known/agent-card.json`).
 *
 * The [A2A protocol](https://a2a-protocol.org/latest/topics/agent-discovery/)
 * gives an agent a standard, well-known place to describe itself, so a client
 * agent can decide whether to delegate work to it. purview.dev is a **public,
 * read-only documentation site**: it hosts no A2A task server, and there is
 * nothing to send a task to (ADR 0001, ADR 0019).
 *
 * The card is still published, for the same reason `/auth.md` is: an agent that
 * probes the standard path deserves a truthful, machine-readable answer — "this
 * is the documentation surface; read it over plain HTTP" — instead of a 404 that
 * leaves it guessing. Every field is drawn from the site's own identity
 * (`../site`) and version, so the card can never drift from the rest of the
 * site, and the `_comment` states plainly that no task operations are served.
 *
 * See `docs/decisions/0020-oauth-and-agent-discovery.md`.
 */

/** One capability the agent advertises (A2A `AgentSkill`). */
export interface AgentCardSkill {
  id: string;
  name: string;
  description: string;
  tags: string[];
  examples: string[];
}

/** One advertised interface (A2A `AgentInterface`): a URL and its transport. */
export interface AgentCardInterface {
  url: string;
  transport: string;
  protocolBinding: string;
}

export interface AgentCard {
  protocolVersion: string;
  name: string;
  description: string;
  version: string;
  provider: { organization: string; url: string };
  documentationUrl: string;
  supportedInterfaces: AgentCardInterface[];
  capabilities: { streaming: boolean; pushNotifications: boolean; extensions: unknown[] };
  defaultInputModes: string[];
  defaultOutputModes: string[];
  skills: AgentCardSkill[];
  _comment: string;
}

/**
 * The version of the A2A protocol this card follows.
 *
 * A2A 1.0 describes itself with `supportedInterfaces`; older 0.3 clients read a
 * top-level `url` and `preferredTransport`. Only the documented surface here is
 * static, so the card targets the current spec.
 */
export const A2A_PROTOCOL_VERSION = '1.0.0';

/** The transport an agent should use to read this origin's surface. */
export const A2A_TRANSPORT = 'HTTP+JSON';

const COMMENT =
  'purview.dev is a public, read-only documentation site. It hosts no A2A task ' +
  'server and issues no credentials, so this Agent Card describes the surface a ' +
  'task-oriented agent can read — the product catalogue and the aggregated ' +
  'documentation — rather than a JSON-RPC endpoint. supportedInterfaces points at ' +
  'the origin over plain HTTP; do not expect task operations there. Published for ' +
  'agent discovery, and for detail see https://purview.dev/auth.md.';

/** The one skill this origin genuinely offers: reading its own documentation. */
function documentationSkill(): AgentCardSkill {
  return {
    id: 'purview-documentation',
    name: 'Purview documentation',
    description:
      'Answer questions about the Purview .NET library family — what each product ' +
      'does, how to install it, and how to use it — from the published catalogue ' +
      'and aggregated documentation. Read-only: no task is executed and no ' +
      'credential is required.',
    tags: ['documentation', 'dotnet', 'purview', 'read-only'],
    examples: [
      'What does ZodSharp do and how do I install it?',
      'Which Purview products support .NET 9?',
    ],
  };
}

/** Build the A2A Agent Card from the site identity and a release version. */
export function buildAgentCard(version: string): AgentCard {
  return {
    protocolVersion: A2A_PROTOCOL_VERSION,
    name: `${SITE.name} Documentation`,
    description: SITE.description,
    version,
    provider: { organization: SITE.orgName, url: canonical('/') },
    documentationUrl: canonical('/docs/'),
    supportedInterfaces: [
      { url: canonical('/'), transport: A2A_TRANSPORT, protocolBinding: A2A_TRANSPORT },
    ],
    capabilities: { streaming: false, pushNotifications: false, extensions: [] },
    defaultInputModes: ['text/plain'],
    defaultOutputModes: ['text/markdown'],
    skills: [documentationSkill()],
    _comment: COMMENT,
  };
}

/** Serialise the Agent Card as the build writes it. */
export function renderAgentCard(version: string): string {
  return `${JSON.stringify(buildAgentCard(version), null, 2)}\n`;
}
