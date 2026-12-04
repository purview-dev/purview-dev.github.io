/**
 * A read-only MCP server for purview.dev (Streamable HTTP) — ADR 0021.
 *
 * The MCP Server Card at `/.well-known/mcp/server-card.json` advertises this
 * endpoint; the card is honest only if the endpoint is real, so it lives here.
 * The server is dependency-free and read-only: it exposes the
 * site's own catalogue (`/discover.json`) as tools and its machine-readable
 * documents as resources, and it never writes, authenticates or calls anything
 * but the origin. It answers a JSON-RPC 2.0 `POST /mcp` with a single JSON
 * response (the Streamable HTTP transport permits this; SSE is not needed for
 * request/response methods).
 *
 * The pure request/response logic is separated from the origin fetch so it can
 * be unit-tested without the Cloudflare runtime.
 */

/** The path this server answers on, and the `url` in the server card. */
export const MCP_PATH = '/mcp';

/** The MCP protocol revision this server implements. */
export const MCP_PROTOCOL_VERSION = '2025-06-18';

/** The server implementation's own version (the card carries the site version). */
export const MCP_SERVER_VERSION = '1.0.0';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

/** The tools the server offers — all read-only views of the catalogue. */
export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'search_projects',
    description: 'Search the Purview product catalogue by name, description or category.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Words to match.' } },
      required: ['query'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_projects',
    description: 'List every project in the Purview catalogue.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_project',
    description: 'Get one project’s catalogue entry by its slug (for example "zodsharp").',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The project slug.' } },
      required: ['id'],
      additionalProperties: false,
    },
  },
];

/** The origin's machine-readable documents, exposed as MCP resources. */
export const MCP_RESOURCES: readonly McpResourceDefinition[] = [
  {
    uri: 'https://purview.dev/llms.txt',
    name: 'llms.txt',
    description: 'The site-wide index of documentation for language models.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'https://purview.dev/llms-full.txt',
    name: 'llms-full.txt',
    description: 'The full documentation corpus for language models.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'https://purview.dev/discover.json',
    name: 'discover.json',
    description: 'The machine-readable map of the site and its projects.',
    mimeType: 'application/json',
  },
  {
    uri: 'https://purview.dev/auth.md',
    name: 'auth.md',
    description: 'The agent-registration document (this site has no login).',
    mimeType: 'text/markdown',
  },
  {
    uri: 'https://purview.dev/sitemap-index.xml',
    name: 'sitemap-index.xml',
    description: 'The sitemap index.',
    mimeType: 'application/xml',
  },
];

export interface McpDependencies {
  /** Fetch a site-relative path from the origin, bypassing this Worker. */
  fetchPath: (path: string) => Promise<Response>;
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

/** One project as `/discover.json` describes it (only the fields tools use). */
interface CatalogProject {
  name?: string;
  slug?: string;
  description?: string;
  category?: string;
  status?: string;
  url?: string;
  docs?: string | null;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function describe(project: CatalogProject): string {
  const parts = [project.name ?? project.slug ?? '(unnamed)'];
  if (project.category) {
    parts.push(`(${project.category})`);
  }
  if (project.status) {
    parts.push(`[${project.status}]`);
  }
  if (project.description) {
    parts.push(`— ${project.description}`);
  }
  return parts.join(' ');
}

async function readProjects(deps: McpDependencies): Promise<CatalogProject[]> {
  const response = await deps.fetchPath('/discover.json');
  if (!response.ok) {
    return [];
  }
  const data = (await response.json()) as { projects?: CatalogProject[] };
  return data.projects ?? [];
}

interface ToolResult {
  content: { type: 'text'; text: string }[];
  isError: boolean;
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
  deps: McpDependencies,
): Promise<ToolResult> {
  const text = (value: string): ToolResult => ({
    content: [{ type: 'text', text: value }],
    isError: false,
  });
  const failure = (value: string): ToolResult => ({
    content: [{ type: 'text', text: value }],
    isError: true,
  });
  const projects = await readProjects(deps);
  switch (name) {
    case 'search_projects': {
      const query = String(args.query ?? '').trim().toLowerCase();
      if (!query) {
        return failure('Provide a query.');
      }
      const matches = projects.filter((project) =>
        [project.name, project.description, project.category, project.slug]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query)),
      );
      return text(
        matches.length === 0
          ? `No projects match "${query}".`
          : `${matches.length} project(s):\n${matches.map(describe).join('\n')}`,
      );
    }
    case 'list_projects':
      return text(
        projects.length === 0
          ? 'The catalogue is unavailable.'
          : `Purview projects (${projects.length}):\n${projects.map(describe).join('\n')}`,
      );
    case 'get_project': {
      const id = String(args.id ?? '').trim().toLowerCase();
      const project = projects.find((candidate) => candidate.slug?.toLowerCase() === id);
      return project ? text(JSON.stringify(project, null, 2)) : failure(`No project "${id}".`);
    }
    default:
      return failure(`Unknown tool: ${name}`);
  }
}

const INSTRUCTIONS =
  'A read-only MCP server for the Purview .NET product family. Search the ' +
  'catalogue with search_projects, read a project with get_project, and read the ' +
  'site documentation through the resources. Nothing is written and no ' +
  'credential is required.';

/**
 * The MCP request handler. Answers a JSON-RPC 2.0 `POST` with one JSON response,
 * so a Streamable HTTP client can call it without a persistent session. Only
 * `POST` is accepted; a notification (no `id`) gets an empty `202`.
 */
export function createMcpServer(
  deps: McpDependencies,
): (request: Request) => Promise<Response> {
  const serverInfo = { name: 'Purview documentation', version: MCP_SERVER_VERSION };
  return async (request) => {
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: { allow: 'POST' } });
    }
    let message: JsonRpcRequest;
    try {
      message = (await request.json()) as JsonRpcRequest;
    } catch {
      return jsonResponse(
        { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
        400,
      );
    }
    const id = message.id ?? null;
    const method = message.method ?? '';
    const params = message.params ?? {};
    const notification = message.id === undefined;
    try {
      switch (method) {
        case 'initialize':
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: MCP_PROTOCOL_VERSION,
              capabilities: {
                tools: { listChanged: false },
                resources: { listChanged: false },
              },
              serverInfo,
              instructions: INSTRUCTIONS,
            },
          });
        case 'notifications/initialized':
        case 'notifications/cancelled':
          return new Response(null, { status: 202 });
        case 'ping':
          return jsonResponse({ jsonrpc: '2.0', id, result: {} });
        case 'tools/list':
          return jsonResponse({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } });
        case 'tools/call':
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            result: await callTool(
              String(params.name ?? ''),
              (params.arguments as Record<string, unknown>) ?? {},
              deps,
            ),
          });
        case 'resources/list':
          return jsonResponse({ jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } });
        case 'resources/read': {
          const uri = String(params.uri ?? '');
          const resource = MCP_RESOURCES.find((candidate) => candidate.uri === uri);
          if (!resource) {
            return jsonResponse({
              jsonrpc: '2.0',
              id,
              error: { code: -32002, message: `Resource not found: ${uri}` },
            });
          }
          const response = await deps.fetchPath(new URL(resource.uri).pathname);
          if (!response.ok) {
            return jsonResponse({
              jsonrpc: '2.0',
              id,
              error: { code: -32002, message: `Resource unavailable: ${uri}` },
            });
          }
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                { uri, mimeType: resource.mimeType, text: await response.text() },
              ],
            },
          });
        }
        case 'prompts/list':
          return jsonResponse({ jsonrpc: '2.0', id, result: { prompts: [] } });
        default:
          if (notification) {
            return new Response(null, { status: 202 });
          }
          return jsonResponse({
            jsonrpc: '2.0',
            id,
            error: { code: -32601, message: `Method not found: ${method}` },
          });
      }
    } catch (error) {
      return jsonResponse({
        jsonrpc: '2.0',
        id,
        error: {
          code: -32603,
          message: error instanceof Error ? error.message : 'Internal error',
        },
      });
    }
  };
}
