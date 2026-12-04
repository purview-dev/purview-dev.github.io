/**
 * Content negotiation for "Markdown for Agents" (Cloudflare Worker).
 *
 * These are pure functions so the decision logic is unit-testable without the
 * Cloudflare runtime. `src/index.ts` wires them into the request handler; the
 * page path scheme is the contract with the build (see
 * `src/src/lib/discovery/page-markdown.ts`).
 */

/** Site-relative path served when a page has no Markdown sibling of its own. */
export const FALLBACK_MARKDOWN_PATH = '/llms-full.txt';

/**
 * True when the request explicitly asks for Markdown.
 *
 * Only an explicit `text/markdown` counts: a browser's wildcard accept is not a
 * Markdown request and must keep getting HTML. A media range with `q=0` is a
 * rejection and is ignored.
 */
export function wantsMarkdown(accept: string | null | undefined): boolean {
  if (!accept) {
    return false;
  }
  for (const entry of accept.split(',')) {
    const [rawType, ...params] = entry.split(';');
    if (rawType?.trim().toLowerCase() !== 'text/markdown') {
      continue;
    }
    const q = params
      .map((param) => param.trim().toLowerCase())
      .find((param) => param.startsWith('q='));
    if (q !== undefined && Number(q.slice(2)) === 0) {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * The Markdown sibling of a page URL: `<path>/index.md`.
 *
 * `/docs/zodsharp/core-concepts/` -> `/docs/zodsharp/core-concepts/index.md`
 * `/about` -> `/about/index.md`, `/` -> `/index.md`.
 */
export function markdownCandidatePath(pathname: string): string {
  const withoutQuery = (pathname.split('?')[0] ?? '/').split('#')[0] ?? '/';
  const withSlash = withoutQuery.endsWith('/') ? withoutQuery : `${withoutQuery}/`;
  return `${withSlash}index.md`;
}

/**
 * A coarse, model-agnostic token estimate (~4 characters per token), reported in
 * the `x-markdown-tokens` header so agents can budget before downloading.
 */
export function estimateTokens(markdown: string): number {
  return Math.ceil(markdown.length / 4);
}
