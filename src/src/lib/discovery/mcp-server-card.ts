import { SITE } from '../site';
import { mcpEndpointUrl } from './urls';

/**
 * The MCP Server Card (`/.well-known/mcp/server-card.json`).
 *
 * [SEP-1649](https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2127)
 * gives a Model Context Protocol server a well-known place to describe itself —
 * its `serverInfo`, how to reach it (`transport`/`url`) and which capability
 * families it offers — so a client can discover it without out-of-band config.
 *
 * purview.dev is a read-only documentation site, and the card describes exactly
 * that: a **read-only MCP server** served by the edge Worker at `/mcp`
 * (`worker/src/mcp.ts`) which exposes the catalogue and the aggregated
 * documentation as tools (`search_projects`, `get_project`, `list_projects`) and
 * resources (`/llms.txt`, `/discover.json`, …). The card is generated from the
 * site identity and the release version, and `capabilities` states the truth:
 * tools and resources are served, prompts are not. See
 * `docs/decisions/0021-skills-mcp-and-web-bot-auth.md`.
 */

/** The transport the `/mcp` endpoint speaks (MCP Streamable HTTP). */
export const MCP_TRANSPORT = 'streamable-http';

export interface McpServerCard {
  serverInfo: { name: string; version: string };
  description: string;
  /** The endpoint an MCP client connects to. */
  url: string;
  transport: { type: string; endpoint: string };
  capabilities: { tools: boolean; resources: boolean; prompts: boolean };
  instructions: string;
}

const INSTRUCTIONS =
  'A read-only MCP server for the Purview .NET product family. Use ' +
  'search_projects and list_projects to find a product, get_project for its ' +
  'catalogue entry, and the resources to read the site-wide documentation. ' +
  'Nothing is written and no credential is required.';

/** Build the MCP Server Card from the site identity and a release version. */
export function buildMcpServerCard(version: string): McpServerCard {
  return {
    serverInfo: { name: `${SITE.name} documentation`, version },
    description: SITE.description,
    url: mcpEndpointUrl(),
    transport: { type: MCP_TRANSPORT, endpoint: mcpEndpointUrl() },
    capabilities: { tools: true, resources: true, prompts: false },
    instructions: INSTRUCTIONS,
  };
}

/** Serialise the MCP Server Card as the build writes it. */
export function renderMcpServerCard(version: string): string {
  return `${JSON.stringify(buildMcpServerCard(version), null, 2)}\n`;
}
