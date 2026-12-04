import { sitemapIndexUrl } from './urls';

/**
 * The generated `/robots.txt`.
 *
 * Policy, stated once and generated so it can never drift from the sitemap URL:
 *
 * - **Search indexing crawlers** (Googlebot, Bingbot, …) are welcome via the
 *   `User-agent: *` section.
 * - **AI search crawlers** (`OAI-SearchBot`, which powers ChatGPT Search) are
 *   permitted explicitly, because a general `Allow: /` is not always read as an
 *   affirmative AI-crawler policy.
 * - **Qwant** (`QwantBot`) is permitted explicitly for the same reason.
 * - **Content Signals** (`https://contentsignals.org/`, IETF
 *   `draft-romm-aipref-contentsignals`) declare in machine-readable form how
 *   the content may be used by automated systems. Purview's policy is fully
 *   open — `search`, `ai-input` and `ai-train` are all `yes` — so the site may
 *   be indexed for search, used as input to AI models (RAG/grounding) and used
 *   to train models. The signal is emitted once, in the `User-agent: *` group,
 *   which is where Content Signals consumers look for a site-wide preference;
 *   `ai-input`/`ai-train` are not crawler names, so no speculative
 *   `User-agent` blocks are invented for them.
 *
 * The `Sitemap` directive points at the sitemap index, which is what every
 * crawler above discovers the rest of the site through.
 */
export function renderRobotsTxt(): string {
  return [
    '# Purview-Dev crawler policy.',
    '# Search indexing and AI search crawlers are welcome. The Content-Signal',
    '# below declares the site content may be used for search, AI input and',
    '# AI training (https://contentsignals.org/).',
    '',
    'User-agent: *',
    'Allow: /',
    'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
    '',
    '# AI search (ChatGPT Search). Permitted explicitly.',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    '',
    '# Qwant search crawler. Permitted explicitly.',
    'User-agent: QwantBot',
    'Allow: /',
    '',
    `Sitemap: ${sitemapIndexUrl()}`,
    '',
  ].join('\n');
}
