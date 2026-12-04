/**
 * WebMCP (`document.modelContext` / `navigator.modelContext`) — ADR 0021.
 *
 * [WebMCP](https://webmachinelearning.github.io/webmcp/) lets a page expose its
 * own actions to an in-browser agent. On page load this module registers
 * read-only tools for the site's public surface, so an agent can search the
 * catalogue, read a project and navigate, without a separate API. Registration
 * is best-effort: on a browser without the API nothing happens, and a failure
 * never affects the page.
 *
 * The tools are defined as plain data so they are unit-testable; only
 * `registerWebMcpTools` touches the browser API.
 */

export interface WebMcpToolResult {
  content: { type: 'text'; text: string }[];
}

export interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (input: Record<string, unknown>) => Promise<WebMcpToolResult>;
}

export interface WebMcpContext {
  registerTool: (
    tool: WebMcpTool,
    options?: { signal?: AbortSignal },
  ) => Promise<unknown> | unknown;
}

/** One project as the tool reads it out of `/discover.json`. */
interface ManifestProject {
  name?: string;
  slug?: string;
  url?: string;
  description?: string;
  category?: string;
  status?: string;
  docs?: string | null;
}

function textResult(text: string): WebMcpToolResult {
  return { content: [{ type: 'text', text }] };
}

/** Load and cache the discovery manifest the read tools answer from. */
let manifestPromise: Promise<ManifestProject[]> | null = null;
function loadProjects(): Promise<ManifestProject[]> {
  manifestPromise ??= fetch('/discover.json')
    .then((response) => (response.ok ? response.json() : { projects: [] }))
    .then((data: { projects?: ManifestProject[] }) => data.projects ?? [])
    .catch(() => []);
  return manifestPromise;
}

function describe(project: ManifestProject): string {
  const bits = [project.name ?? project.slug ?? '(unnamed)'];
  if (project.status) {
    bits.push(`[${project.status}]`);
  }
  if (project.description) {
    bits.push(`— ${project.description}`);
  }
  if (project.docs) {
    bits.push(`(docs: ${project.docs})`);
  }
  return bits.join(' ');
}

/**
 * The tools this page exposes. Each names an action a reader could take —
 * searching the catalogue, listing it, and navigating to a page — and returns
 * plain text the agent can read back.
 */
export function buildWebMcpTools(): WebMcpTool[] {
  return [
    {
      name: 'search-projects',
      description:
        'Search the Purview product catalogue for projects whose name, description or category match a query.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Words to match against the catalogue.' },
        },
        required: ['query'],
        additionalProperties: false,
      },
      execute: async (input) => {
        const query = String(input.query ?? '')
          .trim()
          .toLowerCase();
        if (!query) {
          return textResult('Provide a search query.');
        }
        const projects = await loadProjects();
        const matches = projects.filter((project) =>
          [project.name, project.description, project.category, project.slug]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(query)),
        );
        if (matches.length === 0) {
          return textResult(`No projects match "${query}".`);
        }
        return textResult(
          `${matches.length} project(s) match "${query}":\n${matches.map(describe).join('\n')}`,
        );
      },
    },
    {
      name: 'list-projects',
      description: 'List every project in the Purview catalogue with its category and status.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      execute: async () => {
        const projects = await loadProjects();
        if (projects.length === 0) {
          return textResult('The catalogue is unavailable.');
        }
        return textResult(
          `Purview projects (${projects.length}):\n${projects.map(describe).join('\n')}`,
        );
      },
    },
    {
      name: 'open-page',
      description:
        'Navigate the browser to a page on purview.dev, for example a project or docs URL.',
      inputSchema: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'A site-relative path beginning with "/", e.g. /projects/zodsharp/.',
          },
        },
        required: ['path'],
        additionalProperties: false,
      },
      execute: async (input) => {
        const path = String(input.path ?? '');
        // Only site-relative paths are accepted: an absolute URL could point off
        // the origin, which a page tool must never do.
        if (!path.startsWith('/') || path.startsWith('//')) {
          return textResult('Provide a site-relative path beginning with "/".');
        }
        location.assign(path);
        return textResult(`Navigating to ${path}.`);
      },
    },
  ];
}

/**
 * Register every tool with the page's model context, if the browser provides
 * one. A single `AbortController` owns all registrations so they can be dropped
 * together (for example when the page is being torn down). Returns the number of
 * tools registered — `0` when WebMCP is unavailable.
 */
export async function registerWebMcpTools(context?: WebMcpContext | null): Promise<number> {
  const target =
    context ??
    (typeof document !== 'undefined'
      ? ((document as unknown as { modelContext?: WebMcpContext }).modelContext ??
        (typeof navigator !== 'undefined'
          ? (navigator as unknown as { modelContext?: WebMcpContext }).modelContext
          : undefined))
      : undefined);
  if (!target?.registerTool) {
    return 0;
  }
  const controller = new AbortController();
  let registered = 0;
  for (const tool of buildWebMcpTools()) {
    try {
      await target.registerTool(tool, { signal: controller.signal });
      registered += 1;
    } catch {
      // A tool the browser rejects must not stop the others.
    }
  }
  return registered;
}

// Run on page load: the readiness probe (and a real agent) only sees tools that
// were registered when the page loaded.
if (typeof document !== 'undefined') {
  void registerWebMcpTools();
}
