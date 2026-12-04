/**
 * Per-page Markdown representations of the aggregated documentation.
 *
 * `llms.txt` / `llms-full.txt` are *corpus* bundles: one document for a whole
 * project (or the whole site). They answer "what does this project document",
 * not "what does this page say". An agent that requests one URL with
 * `Accept: text/markdown` needs the Markdown for *that page*, so every
 * aggregated documentation page is also published as its own Markdown document
 * at `<page-url>index.md` (for example `/docs/zodsharp/core-concepts/index.md`).
 *
 * The Markdown is a sibling of the built `index.html`, written from the exact
 * same mirror file the HTML is rendered from, so the two cannot disagree about
 * the content. The path scheme (`<page path>/index.md`) is the contract the
 * Cloudflare Worker in `worker/` relies on to map a page URL to its Markdown;
 * change it here and in `worker/src/negotiate.ts` together.
 */

/**
 * Site-relative path of a documentation page's Markdown representation.
 *
 * `slug` is the page's slug from the docs root (`index` for the landing page),
 * `isDefault` selects the channel that owns the canonical `/docs/<id>/` URLs.
 */
export function docsPageMarkdownPath(
  projectId: string,
  channelId: string,
  isDefault: boolean,
  slug: string,
): string {
  const base = isDefault ? `/docs/${projectId}/` : `/docs/${projectId}/${channelId}/`;
  return slug === 'index' ? `${base}index.md` : `${base}${slug}/index.md`;
}
