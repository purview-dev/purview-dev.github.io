import type { DiscoverableResource } from '../../src/lib/discovery/types';

import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { AGENT_SKILLS_SCHEMA } from '../../src/lib/discovery/agent-skills';
import { documentedProjects, loadDiscoveryContext } from '../../src/lib/discovery/resources';
import { DISCOVERY_MANIFEST_SCHEMA_VERSION } from '../../src/lib/discovery/types';
import {
  ACP_DISCOVERY_PATH,
  AGENT_CARD_PATH,
  AGENT_SKILLS_INDEX_PATH,
  API_CATALOG_PATH,
  AUTH_MD_PATH,
  DISCOVER_JSON_PATH,
  MCP_SERVER_CARD_PATH,
  OAUTH_AUTHORIZATION_SERVER_PATH,
  OAUTH_PROTECTED_RESOURCE_PATH,
  ROBOTS_PATH,
  SITEMAP_INDEX_PATH,
  WEB_BOT_AUTH_DIRECTORY_PATH,
  isCanonicalUrl,
  projectChannelLlmsFullUrl,
  projectChannelLlmsUrl,
  projectLlmsFullUrl,
  projectLlmsUrl,
  projectPageUrl,
  siteOrigin,
  sitemapIndexUrl,
} from '../../src/lib/discovery/urls';
import { loadProjects } from '../../src/lib/manifest/load';

/**
 * `bun run discovery:validate`
 *
 * Post-build validation of the generated discovery artifacts. It fails CI for
 * genuine discovery errors (missing files, malformed XML, non-absolute or
 * off-origin URLs, duplicate canonicals, a robots.txt that does not advertise
 * the sitemap or declare a Content-Signal policy, an API catalog that is not a
 * valid on-origin linkset, an A2A Agent Card, OAuth metadata or ACP document
 * that is missing a required field, a discover.json that references projects
 * that do not exist, or development URLs leaking into production output).
 */

const DEV_HOST_PATTERN = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?/i;
const LOC_PATTERN = /<loc>([^<]+)<\/loc>/g;
const LASTMOD_PATTERN = /<lastmod>([^<]+)<\/lastmod>/g;

function matches(content: string, pattern: RegExp): string[] {
  return [...content.matchAll(pattern)].map((match) => match[1] ?? '').filter(Boolean);
}

export interface DiscoveryValidationResult {
  errors: string[];
}

export interface DiscoveryValidationOptions {
  /**
   * Require the IndexNow key verification file (`/<INDEXNOW_KEY>.txt`) when
   * `INDEXNOW_KEY` is configured.
   *
   * The build never writes this file — it is written from the secret by the
   * deploy workflow via `bun run discovery:key`, *after* the build — so the
   * build pipeline (`just validate` / `ci:build`) cannot require it. Only the
   * deploy pipeline, which has just written the file, opts in with
   * `--require-indexnow-key`.
   */
  requireIndexNowKey?: boolean;
}

/**
 * Validate the IndexNow key verification file (`/<key>.txt`).
 *
 * Returns the error messages to report: empty when the key is unset/invalid
 * (nothing to check), when the file is present and correct, or when it is
 * absent and not required. `require` is only set by the deploy pipeline, which
 * writes the file after the build.
 */
export function validateIndexNowKeyFile(
  readFile: (path: string) => string | null,
  rawKey: string | undefined,
  options: { require?: boolean } = {},
): string[] {
  const key = rawKey?.trim();
  if (!key || !/^[A-Za-z0-9-]{8,128}$/.test(key)) {
    return [];
  }
  const content = readFile(`/${key}.txt`);
  if (content === null) {
    return options.require
      ? ['INDEXNOW_KEY is configured but the key verification file is missing from the build.']
      : [];
  }
  if (content.trim() !== key) {
    return ['The IndexNow key verification file does not contain the configured key.'];
  }
  return [];
}

/**
 * Validate the Content Signals declaration in `robots.txt`.
 *
 * The site must declare a preference for each of the three categories —
 * `search`, `ai-input` and `ai-train` — so consumers never have to guess a
 * default (https://contentsignals.org/). Returns the error messages to report:
 * empty when every category is declared, otherwise one message per problem.
 */
export function validateRobotsContentSignal(robots: string): string[] {
  const contentSignal = /Content-Signal:([^\n]+)/i.exec(robots);
  if (!contentSignal) {
    return ['robots.txt does not declare a Content-Signal policy.'];
  }
  const directives = contentSignal[1]?.toLowerCase() ?? '';
  const errors: string[] = [];
  for (const category of ['search', 'ai-input', 'ai-train']) {
    if (!new RegExp(`${category}\\s*=\\s*(?:yes|no)\\b`).test(directives)) {
      errors.push(`robots.txt Content-Signal does not declare a value for "${category}".`);
    }
  }
  return errors;
}

/** The RFC 9727 relations whose values are arrays of links with `href`s. */
const API_CATALOG_RELATIONS = [
  'service-desc',
  'service-doc',
  'describedby',
  'sitemap',
  'alternate',
  'status',
] as const;

/**
 * Validate the RFC 9727 API catalog (`/.well-known/api-catalog`).
 *
 * It must be JSON with a non-empty `linkset` array; every entry needs an
 * `anchor`, and every link an entry carries must stay on the canonical origin —
 * a catalogue that points off-origin, or at nothing, is worse than none. The
 * media type (`application/linkset+json`) is set by the edge Worker and cannot be
 * checked from the built files, so it is asserted where it can be: `worker/`.
 */
export function validateApiCatalog(content: string, origin: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return ['api-catalog is not valid JSON.'];
  }
  const linkset = (parsed as { linkset?: unknown }).linkset;
  if (!Array.isArray(linkset) || linkset.length === 0) {
    return ['api-catalog has no linkset entries.'];
  }
  const errors: string[] = [];
  linkset.forEach((raw, index) => {
    const entry = raw as Record<string, unknown>;
    const anchor = entry.anchor;
    if (typeof anchor !== 'string' || anchor.length === 0) {
      errors.push(`api-catalog entry ${index} has no anchor.`);
    } else if (!isCanonicalUrl(anchor, origin)) {
      errors.push(`api-catalog anchor is off-origin: ${anchor}`);
    }
    for (const relation of API_CATALOG_RELATIONS) {
      const links = entry[relation];
      if (!Array.isArray(links)) {
        continue;
      }
      for (const link of links) {
        const href = (link as { href?: unknown }).href;
        if (typeof href !== 'string' || !isCanonicalUrl(href, origin)) {
          errors.push(`api-catalog ${relation} href is off-origin: ${String(href)}`);
        }
      }
    }
  });
  return errors;
}

/**
 * Validate the agent-registration document (`/auth.md`).
 *
 * purview.dev is a static site with no login, so the document exists to state
 * that plainly. It must be non-empty Markdown whose first H1 contains `auth.md`
 * — the one structural requirement the Auth.md convention makes.
 */
export function validateAuthMd(content: string): string[] {
  if (content.trim().length === 0) {
    return ['auth.md is empty.'];
  }
  const headings = [...content.matchAll(/^#[ \t]+(.+)$/gm)].map((match) => match[1]?.trim() ?? '');
  if (headings.length === 0) {
    return ['auth.md has no H1 heading.'];
  }
  if (!(headings[0] ?? '').toLowerCase().includes('auth.md')) {
    return ['auth.md H1 heading does not contain "auth.md".'];
  }
  return [];
}

/** Whether a value is an absolute `http(s)` URL. */
function isAbsoluteHttpUrl(value: unknown): value is string {
  return typeof value === 'string' && /^https?:\/\/[^\s/]+/i.test(value);
}

/** Parse JSON, returning either the object or a single prefixed error. */
function parseJsonObject(content: string, label: string): Record<string, unknown> | string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return [`${label} is not valid JSON.`];
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return [`${label} is not a JSON object.`];
  }
  return parsed as Record<string, unknown>;
}

/**
 * Validate the A2A Agent Card (`/.well-known/agent-card.json`).
 *
 * The A2A spec's required fields are enforced — a non-empty `name`, `version`
 * and `description`, a `supportedInterfaces` entry with an absolute service URL
 * and a transport, a `capabilities` object, and at least one `skills` entry with
 * `id`, `name` and `description` — so the card an agent reads is never
 * half-formed. ADR 0020.
 */
export function validateAgentCard(content: string): string[] {
  const card = parseJsonObject(content, 'agent-card');
  if (Array.isArray(card)) {
    return card;
  }
  const errors: string[] = [];
  for (const field of ['name', 'version', 'description']) {
    const value = card[field];
    if (typeof value !== 'string' || value.trim().length === 0) {
      errors.push(`agent-card is missing a non-empty "${field}".`);
    }
  }
  const interfaces = card.supportedInterfaces;
  if (!Array.isArray(interfaces) || interfaces.length === 0) {
    errors.push('agent-card has no supportedInterfaces.');
  } else {
    interfaces.forEach((raw, index) => {
      const entry = raw as Record<string, unknown>;
      if (!isAbsoluteHttpUrl(entry.url)) {
        errors.push(`agent-card supportedInterfaces[${index}] has no absolute service URL.`);
      }
      const transport = entry.transport ?? entry.protocolBinding;
      if (typeof transport !== 'string' || transport.trim().length === 0) {
        errors.push(`agent-card supportedInterfaces[${index}] declares no transport protocol.`);
      }
    });
  }
  if (typeof card.capabilities !== 'object' || card.capabilities === null) {
    errors.push('agent-card declares no capabilities.');
  }
  const skills = card.skills;
  if (!Array.isArray(skills) || skills.length === 0) {
    errors.push('agent-card lists no skills.');
  } else {
    skills.forEach((raw, index) => {
      const skill = raw as Record<string, unknown>;
      for (const field of ['id', 'name', 'description']) {
        const value = skill[field];
        if (typeof value !== 'string' || value.trim().length === 0) {
          errors.push(`agent-card skills[${index}] is missing a non-empty "${field}".`);
        }
      }
    });
  }
  return errors;
}

/**
 * Validate the OAuth authorization-server metadata
 * (`/.well-known/oauth-authorization-server`, RFC 8414 / OIDC Discovery).
 *
 * The four endpoints the RFC requires are checked to be absolute URLs and the
 * two capability lists the readiness check looks for must be present and
 * non-empty. The document is a no-auth stub (ADR 0020), so only its shape is
 * enforced — the site does not serve the flows it describes.
 */
export function validateOAuthAuthorizationServerMetadata(content: string): string[] {
  const metadata = parseJsonObject(content, 'oauth-authorization-server');
  if (Array.isArray(metadata)) {
    return metadata;
  }
  const errors: string[] = [];
  for (const field of ['issuer', 'authorization_endpoint', 'token_endpoint', 'jwks_uri']) {
    if (!isAbsoluteHttpUrl(metadata[field])) {
      errors.push(`oauth-authorization-server "${field}" is not an absolute URL.`);
    }
  }
  for (const field of ['grant_types_supported', 'response_types_supported']) {
    const value = metadata[field];
    if (!Array.isArray(value) || value.length === 0) {
      errors.push(`oauth-authorization-server "${field}" is missing or empty.`);
    }
  }
  return errors;
}

/**
 * Validate the OAuth protected-resource metadata
 * (`/.well-known/oauth-protected-resource`, RFC 9728).
 *
 * `resource` must be an absolute URL and `authorization_servers` a non-empty
 * array of absolute URLs, so a client can always find the (here, no-auth)
 * authorization server the resource names. ADR 0020.
 */
export function validateOAuthProtectedResourceMetadata(content: string): string[] {
  const metadata = parseJsonObject(content, 'oauth-protected-resource');
  if (Array.isArray(metadata)) {
    return metadata;
  }
  const errors: string[] = [];
  if (!isAbsoluteHttpUrl(metadata.resource)) {
    errors.push('oauth-protected-resource "resource" is not an absolute URL.');
  }
  const servers = metadata.authorization_servers;
  if (!Array.isArray(servers) || servers.length === 0) {
    errors.push('oauth-protected-resource lists no authorization_servers.');
  } else {
    servers.forEach((server, index) => {
      if (!isAbsoluteHttpUrl(server)) {
        errors.push(
          `oauth-protected-resource authorization_servers[${index}] is not an absolute URL.`,
        );
      }
    });
  }
  return errors;
}

/**
 * Validate the ACP discovery document (`/.well-known/acp.json`).
 *
 * `protocol.name` must be `"acp"` with a `protocol.version`, `api_base_url` an
 * absolute `http(s)` URL, `transports` a non-empty array, and
 * `capabilities.services` a non-empty array. The document is a non-commerce stub
 * for this site (ADR 0020), so only its shape is enforced.
 */
export function validateAcpDiscovery(content: string): string[] {
  const document = parseJsonObject(content, 'acp');
  if (Array.isArray(document)) {
    return document;
  }
  const errors: string[] = [];
  const protocol = document.protocol as Record<string, unknown> | undefined;
  if (typeof protocol !== 'object' || protocol === null) {
    errors.push('acp has no protocol object.');
  } else {
    if (protocol.name !== 'acp') {
      errors.push('acp protocol.name is not "acp".');
    }
    if (typeof protocol.version !== 'string' || protocol.version.trim().length === 0) {
      errors.push('acp protocol.version is missing.');
    }
  }
  if (!isAbsoluteHttpUrl(document.api_base_url)) {
    errors.push('acp api_base_url is not an absolute URL.');
  }
  const transports = document.transports;
  if (!Array.isArray(transports) || transports.length === 0) {
    errors.push('acp lists no transports.');
  }
  const capabilities = document.capabilities as Record<string, unknown> | undefined;
  const services = capabilities?.services;
  if (!Array.isArray(services) || services.length === 0) {
    errors.push('acp capabilities.services is missing or empty.');
  }
  return errors;
}

/** SHA-256 digest form the Agent Skills Discovery RFC requires. */
const AGENT_SKILL_DIGEST = /^sha256:[0-9a-f]{64}$/;
/** A skill name: lowercase alphanumeric with internal hyphens (1-64 chars). */
const AGENT_SKILL_NAME = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

/**
 * Validate the Agent Skills Discovery index
 * (`/.well-known/agent-skills/index.json`).
 *
 * The RFC pins the `$schema`, and every entry must carry a compliant `name`, a
 * `type` of `skill-md` or `archive`, a non-empty `description`, a `url` and a
 * `sha256:` digest so a client can verify what it fetched. ADR 0021.
 */
export function validateAgentSkillsIndex(content: string): string[] {
  const index = parseJsonObject(content, 'agent-skills index');
  if (Array.isArray(index)) {
    return index;
  }
  const errors: string[] = [];
  if (index.$schema !== AGENT_SKILLS_SCHEMA) {
    errors.push(`agent-skills index "$schema" is not ${AGENT_SKILLS_SCHEMA}.`);
  }
  const skills = index.skills;
  if (!Array.isArray(skills) || skills.length === 0) {
    errors.push('agent-skills index lists no skills.');
    return errors;
  }
  skills.forEach((raw, position) => {
    const skill = raw as Record<string, unknown>;
    if (typeof skill.name !== 'string' || !AGENT_SKILL_NAME.test(skill.name)) {
      errors.push(`agent-skills skills[${position}] has an invalid name.`);
    }
    if (skill.type !== 'skill-md' && skill.type !== 'archive') {
      errors.push(`agent-skills skills[${position}] has an invalid type.`);
    }
    if (typeof skill.description !== 'string' || skill.description.trim().length === 0) {
      errors.push(`agent-skills skills[${position}] has no description.`);
    }
    if (typeof skill.url !== 'string' || skill.url.trim().length === 0) {
      errors.push(`agent-skills skills[${position}] has no url.`);
    }
    if (typeof skill.digest !== 'string' || !AGENT_SKILL_DIGEST.test(skill.digest)) {
      errors.push(`agent-skills skills[${position}] has no sha256 digest.`);
    }
  });
  return errors;
}

/**
 * Validate the Web Bot Auth JWKS directory
 * (`/.well-known/http-message-signatures-directory`).
 *
 * It must carry at least one public key, and each key must include the material
 * a verifier needs for its type (OKP `crv`/`x`, EC `crv`/`x`/`y`, RSA `n`/`e`,
 * or `oct` `k`), so a receiving site can actually verify a signature. ADR 0021.
 */
export function validateWebBotAuthDirectory(content: string): string[] {
  const directory = parseJsonObject(content, 'Web Bot Auth directory');
  if (Array.isArray(directory)) {
    return directory;
  }
  const keys = directory.keys;
  if (!Array.isArray(keys) || keys.length === 0) {
    return ['Web Bot Auth directory contains no keys.'];
  }
  const errors: string[] = [];
  keys.forEach((raw, position) => {
    const key = raw as Record<string, unknown>;
    const has = (field: string): boolean => typeof key[field] === 'string' && key[field] !== '';
    if (!has('kty')) {
      errors.push(`Web Bot Auth key[${position}] has no "kty".`);
      return;
    }
    if (key.kty === 'OKP' && !(has('crv') && has('x'))) {
      errors.push(`Web Bot Auth key[${position}] (OKP) is missing "crv"/"x".`);
    } else if (key.kty === 'EC' && !(has('crv') && has('x') && has('y'))) {
      errors.push(`Web Bot Auth key[${position}] (EC) is missing "crv"/"x"/"y".`);
    } else if (key.kty === 'RSA' && !(has('n') && has('e'))) {
      errors.push(`Web Bot Auth key[${position}] (RSA) is missing "n"/"e".`);
    } else if (key.kty === 'oct' && !has('k')) {
      errors.push(`Web Bot Auth key[${position}] (oct) is missing "k".`);
    } else if (!['OKP', 'EC', 'RSA', 'oct'].includes(String(key.kty))) {
      errors.push(`Web Bot Auth key[${position}] has an unknown "kty".`);
    }
  });
  return errors;
}

/**
 * Validate the MCP Server Card (`/.well-known/mcp/server-card.json`).
 *
 * Per SEP-1649 the card must name the server (`serverInfo.name` and `version`),
 * give a transport with an `endpoint` URL (`url` is accepted as its equivalent),
 * and declare `capabilities`. The endpoint is the read-only server in
 * `worker/src/mcp.ts`; ADR 0021.
 */
export function validateMcpServerCard(content: string): string[] {
  const card = parseJsonObject(content, 'mcp server card');
  if (Array.isArray(card)) {
    return card;
  }
  const errors: string[] = [];
  const info = card.serverInfo as Record<string, unknown> | undefined;
  if (typeof info !== 'object' || info === null) {
    errors.push('mcp server card has no serverInfo.');
  } else {
    for (const field of ['name', 'version']) {
      const value = info[field];
      if (typeof value !== 'string' || value.trim().length === 0) {
        errors.push(`mcp server card serverInfo is missing a non-empty "${field}".`);
      }
    }
  }
  const transport = card.transport as Record<string, unknown> | undefined;
  if (typeof transport !== 'object' || transport === null || typeof transport.type !== 'string') {
    errors.push('mcp server card declares no transport type.');
  }
  if (!isAbsoluteHttpUrl(transport?.endpoint ?? card.url)) {
    errors.push('mcp server card declares no transport endpoint URL.');
  }
  if (typeof card.capabilities !== 'object' || card.capabilities === null) {
    errors.push('mcp server card declares no capabilities.');
  }
  return errors;
}

export function validateDiscovery(
  dist = resolve('dist'),
  options: DiscoveryValidationOptions = {},
): DiscoveryValidationResult {
  const errors: string[] = [];
  const fail = (message: string): void => {
    errors.push(message);
  };
  const origin = siteOrigin();

  const readDist = (path: string): string | null => {
    const file = resolve(dist, path.replace(/^\//, ''));
    if (!existsSync(file) || !statSync(file).isFile()) {
      return null;
    }
    return readFileSync(file, 'utf8');
  };
  const readDistByUrl = (url: string): string | null =>
    url.startsWith(origin) ? readDist(url.slice(origin.length)) : null;
  const scanForDevUrls = (label: string, content: string): void => {
    if (DEV_HOST_PATTERN.test(content)) {
      fail(`${label} contains a development URL (localhost/loopback).`);
    }
  };

  // --- sitemap index + children -------------------------------------------
  const indexXml = readDist(SITEMAP_INDEX_PATH);
  if (!indexXml) {
    fail(`Missing sitemap index: ${SITEMAP_INDEX_PATH}`);
  }
  const childLocs = indexXml ? matches(indexXml, LOC_PATTERN) : [];
  if (indexXml && !/<sitemapindex\b/.test(indexXml)) {
    fail('sitemap-index.xml is not a <sitemapindex> document.');
  }
  if (indexXml && childLocs.length < 3) {
    fail(`sitemap-index.xml lists ${childLocs.length} child sitemap(s); expected at least 3.`);
  }

  const seenCanonical = new Map<string, string>();
  for (const child of childLocs) {
    if (!isCanonicalUrl(child, origin)) {
      fail(`Sitemap child is not on ${origin}: ${child}`);
      continue;
    }
    const childXml = readDistByUrl(child);
    if (!childXml) {
      fail(`Sitemap index references a missing child sitemap: ${child}`);
      continue;
    }
    if (!/<urlset\b/.test(childXml)) {
      fail(`Child sitemap is not a <urlset> document: ${child}`);
    }
    scanForDevUrls(child, childXml);

    const urls = matches(childXml, LOC_PATTERN);
    if (urls.length === 0) {
      fail(`Child sitemap has no <loc> entries: ${child}`);
    }
    for (const url of urls) {
      if (!isCanonicalUrl(url, origin)) {
        fail(`Sitemap URL is not absolute or off-origin (${origin}): ${url}`);
      }
      const previous = seenCanonical.get(url);
      if (previous) {
        fail(`Duplicate canonical URL in sitemaps: ${url} (in ${previous} and ${child})`);
      } else {
        seenCanonical.set(url, child);
      }
    }
    for (const lastmod of matches(childXml, LASTMOD_PATTERN)) {
      if (Number.isNaN(Date.parse(lastmod))) {
        fail(`Invalid <lastmod> value "${lastmod}" in ${child}`);
      }
    }
  }

  // --- robots.txt ----------------------------------------------------------
  const robots = readDist(ROBOTS_PATH);
  if (!robots) {
    fail(`Missing robots.txt: ${ROBOTS_PATH}`);
  } else {
    scanForDevUrls('robots.txt', robots);
    if (!robots.includes(`Sitemap: ${sitemapIndexUrl()}`)) {
      fail(`robots.txt does not reference the production sitemap: ${sitemapIndexUrl()}`);
    }
    if (!/User-agent:\s*\*/i.test(robots)) {
      fail('robots.txt does not contain a "User-agent: *" section.');
    }
    if (!/User-agent:\s*OAI-SearchBot/i.test(robots)) {
      fail('robots.txt does not explicitly permit OAI-SearchBot.');
    }
    if (!/User-agent:\s*QwantBot/i.test(robots)) {
      fail('robots.txt does not explicitly permit QwantBot.');
    }
    // Content Signals (https://contentsignals.org/): every category must be
    // declared so consumers never have to guess a default.
    for (const error of validateRobotsContentSignal(robots)) {
      fail(error);
    }
  }

  // --- api-catalog (RFC 9727) ---------------------------------------------
  const apiCatalog = readDist(API_CATALOG_PATH);
  if (!apiCatalog) {
    fail(`Missing API catalog: ${API_CATALOG_PATH}`);
  } else {
    scanForDevUrls('api-catalog', apiCatalog);
    for (const error of validateApiCatalog(apiCatalog, origin)) {
      fail(error);
    }
  }

  // --- auth.md (agent registration; none, for a static site) --------------
  const authMd = readDist(AUTH_MD_PATH);
  if (!authMd) {
    fail(`Missing auth.md: ${AUTH_MD_PATH}`);
  } else {
    scanForDevUrls('auth.md', authMd);
    for (const error of validateAuthMd(authMd)) {
      fail(error);
    }
  }

  // --- agent-readiness discovery surfaces (ADR 0020) ----------------------
  // Each standard path must resolve to a well-formed document, so an agent that
  // probes it gets the site's truthful, no-auth / no-commerce answer rather than
  // a 404. The Worker sets the media type for the extension-less paths.
  const discoverySurfaces: {
    path: string;
    label: string;
    validate: (content: string) => string[];
  }[] = [
    { path: AGENT_CARD_PATH, label: 'agent card', validate: validateAgentCard },
    {
      path: OAUTH_AUTHORIZATION_SERVER_PATH,
      label: 'OAuth authorization-server metadata',
      validate: validateOAuthAuthorizationServerMetadata,
    },
    {
      path: OAUTH_PROTECTED_RESOURCE_PATH,
      label: 'OAuth protected-resource metadata',
      validate: validateOAuthProtectedResourceMetadata,
    },
    { path: ACP_DISCOVERY_PATH, label: 'ACP discovery document', validate: validateAcpDiscovery },
    {
      path: AGENT_SKILLS_INDEX_PATH,
      label: 'Agent Skills index',
      validate: validateAgentSkillsIndex,
    },
    { path: MCP_SERVER_CARD_PATH, label: 'MCP server card', validate: validateMcpServerCard },
    {
      path: WEB_BOT_AUTH_DIRECTORY_PATH,
      label: 'Web Bot Auth directory',
      validate: validateWebBotAuthDirectory,
    },
  ];
  for (const surface of discoverySurfaces) {
    const content = readDist(surface.path);
    if (!content) {
      fail(`Missing ${surface.label}: ${surface.path}`);
      continue;
    }
    scanForDevUrls(surface.label, content);
    for (const error of surface.validate(content)) {
      fail(error);
    }
  }

  // --- root llms files -----------------------------------------------------
  // Note: the LLM bundles are documentation content and may legitimately show
  // `localhost` examples, so the development-URL scan is applied only to the
  // machine-readable discovery artifacts (sitemaps, robots, discover.json).
  for (const path of ['/llms.txt', '/llms-full.txt']) {
    const content = readDist(path);
    if (content === null) {
      fail(`Missing ${path}`);
    } else if (content.trim().length === 0) {
      fail(`${path} is empty.`);
    }
  }

  // --- discover.json -------------------------------------------------------
  const discover = readDist(DISCOVER_JSON_PATH);
  if (!discover) {
    fail(`Missing discover.json: ${DISCOVER_JSON_PATH}`);
  } else {
    scanForDevUrls('discover.json', discover);
    try {
      const manifest = JSON.parse(discover) as {
        schemaVersion?: number;
        resources?: DiscoverableResource[];
        projects?: {
          slug?: string;
          url?: string;
          llms?: { summary?: string; full?: string } | null;
          docsChannels?: {
            docs?: string;
            llms?: { summary?: string; full?: string };
          }[];
        }[];
      };
      if (manifest.schemaVersion !== DISCOVERY_MANIFEST_SCHEMA_VERSION) {
        fail('discover.json has an unexpected schemaVersion.');
      }
      if (!Array.isArray(manifest.resources)) {
        fail('discover.json is missing the resources array.');
      }
      const projectIds = new Set(loadProjects().map((project) => project.id));
      for (const project of manifest.projects ?? []) {
        const slug = project.slug ?? '';
        if (!projectIds.has(slug)) {
          fail(`discover.json references an unknown project: ${slug}`);
          continue;
        }
        if (project.url && project.url !== projectPageUrl(slug)) {
          fail(`discover.json project URL does not match the canonical page: ${project.url}`);
        }
        for (const url of [project.llms?.summary, project.llms?.full]) {
          if (url && !isCanonicalUrl(url, origin)) {
            fail(`discover.json project LLM URL is off-origin: ${url}`);
          }
        }
        // Each published documentation version is its own docs site, so its
        // docs and bundle URLs must be canonical too.
        for (const channel of project.docsChannels ?? []) {
          for (const url of [channel.docs, channel.llms?.summary, channel.llms?.full]) {
            if (url && !isCanonicalUrl(url, origin)) {
              fail(`discover.json documentation version URL is off-origin: ${url}`);
            }
          }
        }
      }
    } catch {
      fail('discover.json is not valid JSON.');
    }
  }

  // --- per-version llms resources -----------------------------------------
  // Every published documentation version has its own bundle pair: the default
  // channel at `/projects/<id>/llms*.txt`, every other channel under its
  // segment (`/projects/<id>/<channel>/llms*.txt`). A missing bundle means the
  // docs and the machine-readable representation disagree about what exists.
  const context = loadDiscoveryContext();
  for (const project of documentedProjects(context)) {
    const entry = context.docsManifest?.projects.find(
      (candidate) => candidate.projectId === project.id,
    );
    const channels = entry?.channels ?? [];
    const urls =
      channels.length > 0
        ? channels.flatMap((channel) => [
            projectChannelLlmsUrl(project.id, channel.id, channel.default),
            projectChannelLlmsFullUrl(project.id, channel.id, channel.default),
          ])
        : [projectLlmsUrl(project.id), projectLlmsFullUrl(project.id)];
    for (const url of new Set(urls)) {
      const content = readDistByUrl(url);
      if (content === null) {
        fail(`Missing per-version LLM resource: ${url}`);
      } else if (content.trim().length === 0) {
        fail(`Per-version LLM resource is empty: ${url}`);
      }
    }
  }

  // --- IndexNow key file --------------------------------------------------
  // The build never writes this file (the key is a deploy-only secret), so its
  // presence is only required when the caller opts in — the deploy workflow
  // runs this after `discovery:key`. When the file is present it must always
  // contain the configured key.
  for (const error of validateIndexNowKeyFile(readDist, process.env.INDEXNOW_KEY, {
    require: options.requireIndexNowKey,
  })) {
    fail(error);
  }

  return { errors };
}

if (import.meta.main) {
  console.log('Validating discovery artifacts...');
  const requireIndexNowKey = process.argv.includes('--require-indexnow-key');
  const { errors } = validateDiscovery(resolve('dist'), { requireIndexNowKey });
  if (errors.length > 0) {
    console.error(`Discovery validation failed with ${errors.length} issue(s):`);
    for (const error of errors) {
      console.error(`  - ${error}`);
    }
    process.exit(1);
  }
  console.log('Discovery validation passed.');
}
