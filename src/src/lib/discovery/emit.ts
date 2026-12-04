import type { DiscoveryContext, SitemapPartition } from './resources';
import type { DiscoverableResource } from './types';

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { DOCS_OUTPUT_DIR } from '../docs/aggregate';
import { findWorkspaceRoot, readVersion } from '../site-version';
import { renderAcpDiscovery } from './acp';
import { renderAgentCard } from './agent-card';
import {
  collectPublishedSkills,
  agentSkillServePath,
  renderAgentSkillsIndex,
} from './agent-skills';
import { renderApiCatalog } from './api-catalog';
import { renderAuthMd } from './auth-md';
import {
  buildDeploymentState,
  buildDiscoveryManifest,
  buildManifestProjects,
  serializeJson,
} from './manifest';
import { renderMcpServerCard } from './mcp-server-card';
import { renderOAuthAuthorizationServer, renderOAuthProtectedResource } from './oauth';
import { docsPageMarkdownPath } from './page-markdown';
import { renderProjectLlms, renderProjectLlmsFull } from './project-llms';
import {
  buildResources,
  documentedProjects,
  loadDiscoveryContext,
  normalizePagePath,
  partitionResources,
} from './resources';
import { renderRobotsTxt } from './robots';
import { latestLastmod, renderSitemapIndex, renderUrlset } from './sitemap';
import {
  ACP_DISCOVERY_PATH,
  AGENT_CARD_PATH,
  AGENT_SKILLS_INDEX_PATH,
  API_CATALOG_PATH,
  AUTH_MD_PATH,
  MCP_SERVER_CARD_PATH,
  OAUTH_AUTHORIZATION_SERVER_PATH,
  OAUTH_PROTECTED_RESOURCE_PATH,
  SITEMAP_INDEX_PATH,
  WEB_BOT_AUTH_DIRECTORY_PATH,
  docsChannelUrl,
  docsUrl,
  projectChannelLlmsFullPath,
  projectChannelLlmsFullUrl,
  projectChannelLlmsPath,
  projectChannelLlmsUrl,
  sitemapLlmsUrl,
  sitemapPagesUrl,
  sitemapProjectsUrl,
} from './urls';
import { renderWebBotAuthDirectory } from './web-bot-auth';

/**
 * Emit every discovery artifact from the discovery model. Shared by the Astro
 * integration (which passes Astro's real page list) and the `discovery:manifest`
 * CLI (which reconstructs the page list from an existing `dist/`), so the two
 * can never diverge.
 */

export interface DiscoveryLogger {
  info(message: string): void;
  warn(message: string): void;
}

export interface EmitOptions {
  /** Absolute path to the build output directory. */
  dist: string;
  /** Astro pathnames (e.g. `''`, `about/`, `docs/zodsharp/core-concepts/`). */
  pagePaths: readonly string[];
  logger?: DiscoveryLogger;
  context?: DiscoveryContext;
}

export interface EmitResult {
  resources: DiscoverableResource[];
  partition: SitemapPartition;
}

const silentLogger: DiscoveryLogger = { info: () => {}, warn: () => {} };

/** Recursively copy a directory into the build output (for this repo's skills). */
function copyDir(source: string, target: string): void {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isDirectory()) {
      copyDir(from, to);
    } else {
      copyFileSync(from, to);
    }
  }
}

export function emitDiscoveryArtifacts(options: EmitOptions): EmitResult {
  const logger = options.logger ?? silentLogger;
  const ctx = options.context ?? loadDiscoveryContext();
  const generatedAt = new Date().toISOString();

  const pagePaths = [...options.pagePaths];
  if (!pagePaths.some((path) => normalizePagePath(path) === '')) {
    pagePaths.push('');
  }

  const resources = buildResources(pagePaths, ctx);
  const partition = partitionResources(resources);

  const write = (relative: string, content: string): void => {
    const target = join(options.dist, relative);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, 'utf8');
  };

  write('sitemaps/pages.xml', renderUrlset(partition.pages));
  write('sitemaps/projects.xml', renderUrlset(partition.projects));
  write('sitemaps/llms.xml', renderUrlset(partition.llms));
  write(
    SITEMAP_INDEX_PATH.replace(/^\//, ''),
    renderSitemapIndex([
      { loc: sitemapPagesUrl(), lastmod: latestLastmod(partition.pages) },
      { loc: sitemapProjectsUrl(), lastmod: latestLastmod(partition.projects) },
      { loc: sitemapLlmsUrl(), lastmod: latestLastmod(partition.llms) },
    ]),
  );

  write('robots.txt', renderRobotsTxt());
  // RFC 9727 API catalog: an index of the origin's machine-readable surface.
  write(API_CATALOG_PATH.replace(/^\//, ''), renderApiCatalog(documentedProjects(ctx)));
  // Agent registration (Auth.md): this site has no login, so the document exists
  // to say there is nothing to register — see `lib/discovery/auth-md.ts`.
  write(AUTH_MD_PATH.replace(/^\//, ''), renderAuthMd());

  // Agent-readiness discovery surfaces (ADR 0020). purview.dev is a public site
  // with no login, so each document states what it is: an A2A Agent Card for the
  // read-only documentation surface, OAuth metadata declaring that nothing needs
  // a credential, and an ACP document declaring that there is no commerce. They
  // are generated from the site identity and version so they cannot drift.
  const siteVersion = readVersion(findWorkspaceRoot());
  write(AGENT_CARD_PATH.replace(/^\//, ''), renderAgentCard(siteVersion));
  write(OAUTH_AUTHORIZATION_SERVER_PATH.replace(/^\//, ''), renderOAuthAuthorizationServer());
  write(OAUTH_PROTECTED_RESOURCE_PATH.replace(/^\//, ''), renderOAuthProtectedResource());
  write(ACP_DISCOVERY_PATH.replace(/^\//, ''), renderAcpDiscovery());

  // Agent Skills discovery (ADR 0021): this repository's own skills are copied
  // under `/.well-known/agent-skills/<name>/` (the RFC's conventional location)
  // and the index lists them, together with the mirrored project skills, with a
  // SHA-256 digest per artifact.
  const root = findWorkspaceRoot();
  const publishedSkills = collectPublishedSkills(root, ctx.projects);
  for (const skill of publishedSkills) {
    if (skill.serveDir) {
      copyDir(
        skill.serveDir,
        join(options.dist, agentSkillServePath(skill.name).replace(/^\//, '')),
      );
    }
  }
  write(AGENT_SKILLS_INDEX_PATH.replace(/^\//, ''), renderAgentSkillsIndex(publishedSkills));

  // MCP Server Card (`/.well-known/mcp/server-card.json`) and the Web Bot Auth
  // JWKS directory (`/.well-known/http-message-signatures-directory`) — ADR 0021.
  // Both describe real surfaces: the read-only MCP server in `worker/` and the
  // Signatures added to the site's outbound IndexNow request.
  write(MCP_SERVER_CARD_PATH.replace(/^\//, ''), renderMcpServerCard(siteVersion));
  write(WEB_BOT_AUTH_DIRECTORY_PATH.replace(/^\//, ''), renderWebBotAuthDirectory());

  const manifest = buildDiscoveryManifest({
    resources,
    projects: buildManifestProjects(
      ctx.projects,
      ctx.releaseData,
      ctx.dataSource,
      ctx.docsManifest,
    ),
    generatedAt,
  });
  write('discover.json', serializeJson(manifest));

  for (const project of documentedProjects(ctx)) {
    const manifestEntry = ctx.docsManifest?.projects.find(
      (entry) => entry.projectId === project.id,
    );
    const channels = manifestEntry?.channels ?? [];
    const llmsChannels = channels.map((channel) => ({
      id: channel.id,
      label: channel.label,
      version: channel.version,
      ref: channel.ref,
      default: channel.default,
    }));
    // Every published version gets its own machine-readable bundle (ADR 0009):
    // the same product at two versions is two documentation sets, and one corpus
    // holding both would leave a model unable to tell which version it read. The
    // default channel keeps the historical `/projects/<id>/llms*.txt` paths; the
    // others mirror the docs URL shape under their channel segment.
    const targets: (typeof channels)[number][] | [undefined] =
      channels.length > 0 ? channels : [undefined];
    for (const channel of targets) {
      const channelId = channel?.id ?? 'live';
      const isDefault = channel?.default ?? true;
      const summaryPath = projectChannelLlmsPath(project.id, channelId, isDefault);
      const fullPath = projectChannelLlmsFullPath(project.id, channelId, isDefault);
      const projectPages = (channel?.pages ?? []).map((page) => ({
        slug: page.slug,
        title: page.title,
      }));
      const sourceDir = isDefault
        ? resolve(DOCS_OUTPUT_DIR, 'docs', project.id)
        : resolve(DOCS_OUTPUT_DIR, 'docs', project.id, channelId);
      const readPage = (slug: string): string | null => {
        const file = resolve(sourceDir, `${slug}.md`);
        return existsSync(file) ? readFileSync(file, 'utf8') : null;
      };
      const llmsOptions = {
        ...(channel ? { channel } : {}),
        channels: llmsChannels,
        docsBaseUrl: channel
          ? docsChannelUrl(project.id, channel.id, channel.default)
          : docsUrl(project.id),
        fullUrl: projectChannelLlmsFullUrl(project.id, channelId, isDefault),
      };
      write(summaryPath.replace(/^\//, ''), renderProjectLlms(project, projectPages, llmsOptions));
      write(
        fullPath.replace(/^\//, ''),
        renderProjectLlmsFull(project, projectPages, readPage, {
          ...llmsOptions,
          summaryUrl: projectChannelLlmsUrl(project.id, channelId, isDefault),
        }),
      );
      // Each page is also published as its own Markdown document, a sibling of
      // the built `index.html`, so a `text/markdown` request for one page can be
      // answered with that page instead of the whole project corpus. The Worker
      // in `worker/` maps a page URL to this sibling (`<page-url>index.md`).
      for (const page of channel?.pages ?? []) {
        const content = readPage(page.slug);
        if (content) {
          write(
            docsPageMarkdownPath(project.id, channelId, isDefault, page.slug).replace(/^\//, ''),
            content.endsWith('\n') ? content : `${content}\n`,
          );
        }
      }
    }
  }

  const stateFile = resolve('.cache', 'discovery', 'state.json');
  mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, serializeJson(buildDeploymentState(resources, generatedAt)), 'utf8');

  logger.info(
    `Discovery: ${resources.length} resources — ${partition.pages.length} pages, ` +
      `${partition.projects.length} project/documentation, ${partition.llms.length} llms.`,
  );

  return { resources, partition };
}

/** Whether a string is a valid IndexNow key (protocol: 8-128 chars of [A-Za-z0-9-]). */
export function isValidIndexNowKey(key: string): boolean {
  return /^[A-Za-z0-9-]{8,128}$/.test(key);
}

export interface IndexNowKeyResult {
  ok: boolean;
  /** Written file path, when a file was written. */
  file?: string;
  message: string;
}

/**
 * Write the IndexNow key verification file (`/<key>.txt`) into the built site.
 *
 * The key is a CI secret and is deliberately **not** part of the build: the
 * build never sees it. The deploy workflow runs `bun run discovery:key` after
 * the build, supplying `INDEXNOW_KEY` from the repository secret, and this
 * writes the file IndexNow fetches to prove ownership of the domain.
 */
export function writeIndexNowKeyFile(dist: string, rawKey: string | undefined): IndexNowKeyResult {
  const key = rawKey?.trim();
  if (!key) {
    return { ok: false, message: 'INDEXNOW_KEY is not set; no key verification file was written.' };
  }
  if (!isValidIndexNowKey(key)) {
    return {
      ok: false,
      message:
        'INDEXNOW_KEY is not a valid IndexNow key (expected 8-128 characters of [A-Za-z0-9-]).',
    };
  }
  if (!existsSync(dist)) {
    return { ok: false, message: `Build output directory does not exist: ${dist}` };
  }
  const file = join(dist, `${key}.txt`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${key}\n`, 'utf8');
  return { ok: true, file, message: 'Wrote the IndexNow key verification file.' };
}
