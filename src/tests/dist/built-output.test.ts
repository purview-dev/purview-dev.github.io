import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { LOCAL_PATH_PATTERNS, SECRET_PATTERNS } from '../../src/lib/build-paths';
import { DISCOVERY_MANIFEST_SCHEMA_VERSION } from '../../src/lib/discovery/types';
import { readDocsManifest } from '../../src/lib/docs/aggregate';
import { channelDisplayLabel } from '../../src/lib/docs/channels';
import { docSectionLabel } from '../../src/lib/docs/sidebar';
import { buildLlmsDetails } from '../../src/lib/llms-details';
import { loadProjects } from '../../src/lib/manifest/load';
import { compareNuGetVersions } from '../../src/lib/nuget-version';
import { getReleaseIndex } from '../../src/lib/releases/runtime';
import { projectReleaseSummary } from '../../src/lib/releases/transform';
import {
  listMirroredSkills,
  skillEntryPath,
  skillSitePath,
  skillsInstallCommands,
} from '../../src/lib/skills';
import { absoluteUrl } from '../../src/lib/urls';

const DIST = resolve('dist');

function requireBuilt(file: string): string {
  const path = resolve(DIST, file);
  if (!existsSync(path)) {
    throw new Error(`Required build output missing: ${file}. Run \`just build\` first.`);
  }
  return readFileSync(path, 'utf8');
}

describe('built llms outputs', () => {
  test('all three llms files exist', () => {
    expect(existsSync(resolve(DIST, 'llms.txt'))).toBe(true);
    expect(existsSync(resolve(DIST, 'llms-small.txt'))).toBe(true);
    expect(existsSync(resolve(DIST, 'llms-full.txt'))).toBe(true);
  });

  test('llms.txt uses canonical production URLs', () => {
    const content = requireBuilt('llms.txt');
    expect(content).toContain('https://purview.dev/llms-small.txt');
    expect(content).toContain('https://purview.dev/llms-full.txt');
    expect(content).toContain('https://github.com/purview-dev');
  });

  test('llms.txt suite narrative is generated from the catalogue', () => {
    const content = requireBuilt('llms.txt');
    // The narrative must be exactly what the generator produces, so it cannot
    // drift from the published projects or be hand-edited back into the config.
    for (const paragraph of buildLlmsDetails(loadProjects()).split('\n\n')) {
      expect(content, `llms.txt is missing generated paragraph: ${paragraph}`).toContain(paragraph);
    }
  });

  test('llms-full.txt includes aggregated documentation content', () => {
    const content = requireBuilt('llms-full.txt');
    expect(content.trim().length).toBeGreaterThan(10_000);
    expect(content).toContain('Purview');
  });

  test('llms outputs exclude secrets and local build paths', () => {
    const content = [
      requireBuilt('llms.txt'),
      requireBuilt('llms-small.txt'),
      requireBuilt('llms-full.txt'),
    ].join('\n');
    for (const pattern of SECRET_PATTERNS) {
      expect(content, `llms outputs match secret pattern ${pattern}`).not.toMatch(pattern);
    }
    for (const pattern of LOCAL_PATH_PATTERNS) {
      expect(content, `llms outputs match local path pattern ${pattern}`).not.toMatch(pattern);
    }
  });
});

describe('built per-project llms outputs', () => {
  const docsProjects = loadProjects().filter(
    (project) => project.docs && project.status !== 'archived',
  );

  // The discovery integration emits a concise and a full machine-readable bundle
  // for every documented, non-archived project at the llms.txt convention path
  // under /projects/<id>/. The UI links to those exact paths.
  test('both bundles are built for every documented project', () => {
    expect(docsProjects.length).toBeGreaterThan(0);
    for (const project of docsProjects) {
      const summary = requireBuilt(`projects/${project.id}/llms.txt`);
      expect(summary.trim().length, `${project.id} llms.txt is empty`).toBeGreaterThan(0);
      expect(summary, `${project.id} llms.txt lacks the project name`).toContain(project.name);
      const full = requireBuilt(`projects/${project.id}/llms-full.txt`);
      expect(full.trim().length, `${project.id} llms-full.txt is empty`).toBeGreaterThan(0);
      // The full bundle is the header plus every aggregated page, so it must be
      // longer than the concise index. Asserting a word such as "Purview" only
      // holds for projects whose documentation happens to mention the
      // organisation: AstroC4 documents an npm package and never does.
      expect(full.length, `${project.id} llms-full.txt lacks aggregated content`).toBeGreaterThan(
        summary.length,
      );
    }
  });

  test('the llms.txt entrypoint links every project bundle', () => {
    const content = requireBuilt('llms.txt');
    for (const project of docsProjects) {
      expect(content, `llms.txt does not link ${project.id}`).toContain(
        `https://purview.dev/projects/${project.id}/llms.txt`,
      );
    }
  });

  test('scoped bundles exclude secrets and local build paths', () => {
    for (const project of docsProjects) {
      const content = [
        requireBuilt(`projects/${project.id}/llms.txt`),
        requireBuilt(`projects/${project.id}/llms-full.txt`),
      ].join('\n');
      for (const pattern of SECRET_PATTERNS) {
        expect(content, `${project.id} bundle matches secret pattern ${pattern}`).not.toMatch(
          pattern,
        );
      }
      for (const pattern of LOCAL_PATH_PATTERNS) {
        expect(content, `${project.id} bundle matches local path pattern ${pattern}`).not.toMatch(
          pattern,
        );
      }
    }
  });
});
describe('built project pages', () => {
  test('the ZodSharp project page credits its upstream work', () => {
    const content = requireBuilt('projects/zodsharp/index.html');
    expect(content).toContain('Acknowledgments');
    expect(content).toContain('https://github.com/colinhacks/zod');
    expect(content).toContain('https://github.com/guinhx/ZodSharp');
  });

  test('the Where it fits panels use theme-aware classes', () => {
    const content = requireBuilt('projects/zodsharp/index.html');
    expect(content).toContain('class="pv-fit-panel rounded-xl p-5"');
    expect(content).toContain('class="pv-avoid-panel rounded-xl p-5"');
    // The previous utilities mixed against transparency rather than against
    // --color-surface, so the tint vanished in dark mode and the two panels
    // became indistinguishable.
    expect(content).not.toContain('border-brand/20 bg-brand/5 p-5');
  });
});

describe('built GitHub links and star calls to action', () => {
  test('project pages link to the repository and invite a star', () => {
    const content = requireBuilt('projects/event-sourcing/index.html');
    expect(content).toContain('https://github.com/purview-dev/event-sourcing');
    expect(content).toContain('Star on GitHub');
  });

  test('documentation pages link to the repository and invite a star', () => {
    const content = requireBuilt('docs/event-sourcing/index.html');
    expect(content).toContain('https://github.com/purview-dev/event-sourcing');
    expect(content).toContain('Star on GitHub');
  });
});

describe('built docs strip mkdocs markup', () => {
  // `containers` still publishes a mkdocs Material site, whose attr_list
  // buttons (`[x](y){ .md-button }`) rendered as literal text through the
  // portal. `src/lib/docs/mkdocs.ts` strips them during aggregation.
  test('aggregated pages render no mkdocs-only markup', () => {
    const content = requireBuilt('docs/containers/index.html');
    expect(content).not.toContain('md-button');
    expect(content).toContain('/docs/containers/getting-started/');
  });
});

describe('built docs titles', () => {
  // The aggregated Markdown's own `# Title` used to stay in the body under the
  // page header that renders the same title, so every page showed it twice.
  test('every aggregated page has exactly one h1', () => {
    const offenders: string[] = [];
    for (const project of readDocsManifest()?.projects ?? []) {
      for (const channel of project.channels) {
        const base = channel.default
          ? ['docs', project.projectId]
          : ['docs', project.projectId, channel.id];
        for (const page of channel.pages) {
          const slug = page.slug === 'index' ? '' : page.slug.replace(/\/index$/, '');
          const file = [...base, slug, 'index.html'].filter(Boolean).join('/');
          const count = (requireBuilt(file).match(/<h1[\s>]/g) ?? []).length;
          if (count !== 1) {
            offenders.push(`${file} (${count})`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('built agent skills', () => {
  /**
   * The published skill set is data, not site content: `just data-sync`
   * discovers each project's skills from its own repository at the ref its
   * documentation follows, so an upstream skill that is added, renamed or
   * retired is an upstream change rather than a red build. Every case below
   * reads the mirror — the set the sync actually published — and the catalogue,
   * and never names a skill.
   */
  const publishers = loadProjects()
    .filter((project) => project.status !== 'archived')
    .map((project) => ({ project, skills: listMirroredSkills(project.id) }))
    .filter(({ skills }) => skills.length > 0);

  test('skills live with their project, and the old list page redirects', () => {
    // `/skills/` was a site-wide list out of context; each project page now owns
    // its skills, so the old URL forwards to the catalogue instead of 404ing.
    const redirect = requireBuilt('skills/index.html');
    expect(redirect).toContain('http-equiv="refresh" content="0; url=/projects/"');
    expect(redirect).toContain('name="robots" content="noindex, follow"');
    expect(publishers.length).toBeGreaterThan(0);
  });

  test('the machine-readable index describes exactly what was mirrored', () => {
    const manifest = JSON.parse(requireBuilt('skills.json')) as {
      schema: number;
      projects: {
        id: string;
        repository: string;
        install: { command: string; commands: { id: string; command: string }[] };
        skills: { name: string; description: string | null; directory: string; url: string }[];
      }[];
    };
    expect(manifest.schema).toBe(2);

    // No more (a project that stopped publishing skills) and no less (a
    // truncated set): the index describes the mirror, project for project and
    // skill for skill.
    expect(manifest.projects.map((entry) => entry.id)).toEqual(
      publishers.map(({ project }) => project.id),
    );
    for (const { project, skills } of publishers) {
      const entry = manifest.projects.find((candidate) => candidate.id === project.id);
      expect(entry, `${project.id} is missing from skills.json`).toBeDefined();
      expect(entry!.repository).toBe(project.repository);
      expect(entry!.skills.map((skill) => skill.name)).toEqual(skills.map((skill) => skill.name));

      const commands = skillsInstallCommands(project.repository);
      expect(entry!.install.command).toBe(commands[0]!.command);
      expect(entry!.install.commands.map((command) => command.id)).toEqual(
        commands.map((command) => command.id),
      );

      for (const skill of entry!.skills) {
        expect(skill.directory).toBe(absoluteUrl(skillSitePath(project.id, skill.name)));
        expect(skill.url).toBe(absoluteUrl(skillEntryPath(project.id, skill.name)));
        // The description is the skill's own `description:` front matter, which
        // the CLI requires — and a folded (`description: >-`) one must reach the
        // index as its prose, never as the raw marker.
        expect(skill.description, `${project.id}/${skill.name} has no description`).toBeTruthy();
        expect(skill.description).not.toBe('>-');
      }
    }
  });

  test('every mirrored skill is served from purview.dev', () => {
    // The build copies `public/skills/**` verbatim, so this asserts the mirror
    // and the build agree: every skill the sync published — and every file
    // inside it, templates included — answers at its stable URL.
    let served = 0;
    for (const { project, skills } of publishers) {
      for (const skill of skills) {
        const entry = requireBuilt(`skills/${project.id}/${skill.name}/SKILL.md`);
        expect(entry, `${project.id}/${skill.name} does not name itself`).toContain(skill.name);
        for (const file of skill.files) {
          expect(
            existsSync(resolve(DIST, 'skills', project.id, skill.name, file.path)),
            `${project.id}/${skill.name}/${file.path} is not served`,
          ).toBe(true);
        }
        served += skill.files.length;
      }
    }
    // Guard against the loop silently doing nothing if the mirror disappears.
    expect(served).toBeGreaterThan(0);
  });

  test('the project page lists its skills with descriptions', () => {
    // `results` publishes a documentation tree and skills together, so its page
    // is the one that renders them; the names come from the mirror.
    const publisher = publishers.find(({ project }) => project.id === 'results');
    expect(publisher).toBeDefined();
    const page = requireBuilt(`projects/${publisher!.project.id}/index.html`);
    expect(page).toContain('id="agent-skills"');
    // Every listed name is followed by its own description, which is the same
    // text the front matter carries.
    const section = page.slice(page.indexOf('id="agent-skills"'));
    for (const skill of publisher!.skills) {
      const at = section.indexOf(skill.name);
      expect(at, `${skill.name} is not listed on the page`).toBeGreaterThan(-1);
      expect(section.slice(at, at + 400), `${skill.name} has no description`).toContain(
        'text-muted',
      );
    }
  });

  test('every package manager is shown as copyable Expressive Code', () => {
    const publisher = publishers.find(({ project }) => project.id === 'results');
    expect(publisher).toBeDefined();
    const page = requireBuilt(`projects/${publisher!.project.id}/index.html`);
    const commands = skillsInstallCommands(publisher!.project.repository);
    expect(commands.length).toBeGreaterThan(1);
    for (const { command } of commands) {
      expect(page).toContain(command);
      // Expressive Code renders a copy button per command, so the reader pastes
      // instead of retyping. `data-code` is the exact text it copies.
      expect(page).toContain(`data-code="${command}"`);
    }
    expect(page).toContain('title="Copy to clipboard"');
  });
});

describe('built use cases', () => {
  test('project pages render a use-case section with concrete code', () => {
    const content = requireBuilt('projects/telemetry-sourcegenerator/index.html');
    expect(content).toContain('Use cases');
    expect(content).toContain('IOrderServiceTelemetry');
    expect(content).toContain('pv-code-frame');
    expect(content).toContain('What you get:');
    // Shiki (Astro's built-in <Code>) highlights the snippet at build time.
    expect(content).toContain('astro-code');
    expect(content).toContain('data-language="csharp"');
    // Long lines wrap rather than producing a horizontal scrollbar.
    expect(content).toContain('white-space: pre-wrap');
  });

  test('the home page shows what it looks like in practice', () => {
    const content = requireBuilt('index.html');
    expect(content).toContain('What it looks like in practice');
    expect(content).toContain('/use-cases/');
  });

  test('the use-cases page lists filterable, audience-tagged examples', () => {
    const content = requireBuilt('use-cases/index.html');
    expect(content).toContain('All audiences');
    expect(content).toContain('data-usecase-audience="developer"');
    expect(content).toContain('data-usecase-search=');
  });

  test('deep-linked use cases resolve to real docs paths', () => {
    // Existence of the target page is enforced by the post-build link crawl
    // (`just check-links`); this guards the rendered link shape.
    const content = requireBuilt('projects/event-sourcing/index.html');
    expect(content).toContain('/docs/event-sourcing/sql-server-guide/');
  });
});

describe('built package versions', () => {
  // Packages whose newest published version is a prerelease: they have never
  // shipped a stable release, so their stable cell is empty by design. The set
  // comes from the release data the site was built with rather than a pinned
  // package, so a release turning one of them stable moves the test on instead of
  // turning the build red for a product decision that was made on purpose.
  const prereleaseOnly = (() => {
    const index = getReleaseIndex();
    return loadProjects()
      .filter((project) => project.status !== 'archived')
      .flatMap((project) =>
        projectReleaseSummary(project, index.data, index.source)
          .packages.filter((pkg) => pkg.latestStable === null && pkg.latestPrerelease !== null)
          .map((pkg) => ({
            projectId: project.id,
            packageId: pkg.packageId,
            version: pkg.latestPrerelease!,
          })),
      );
  })();

  test('a package prerelease that trails its stable release is withheld', () => {
    const telemetry = loadProjects().find((project) => project.id === 'telemetry-sourcegenerator');
    expect(telemetry).toBeDefined();
    const index = getReleaseIndex();
    const summary = projectReleaseSummary(telemetry!, index.data, index.source);
    const pkg = summary.packages.find(
      (entry) => entry.packageId === 'Purview.Telemetry.SourceGenerator',
    );
    expect(pkg?.latestStable).not.toBeNull();
    expect(pkg?.latestPrerelease).not.toBeNull();
    // The package is a trailing prerelease (e.g. 5.0.0-prerelease.19 beside
    // stable 5.0.2), so the table must not advertise it as a current version.
    expect(compareNuGetVersions(pkg!.latestPrerelease!, pkg!.latestStable!)).toBeLessThan(0);
    const content = requireBuilt('projects/telemetry-sourcegenerator/index.html');
    expect(content).not.toContain(pkg!.latestPrerelease!);
  });

  test.skipIf(prereleaseOnly.length === 0)(
    'a package with only prereleases is still listed',
    () => {
      // The package listing is not a stable-only view: a package that has never
      // published a stable version still appears, with its prerelease shown (and
      // pinned in its install snippet) instead of an empty row.
      for (const { projectId, packageId, version } of prereleaseOnly) {
        const content = requireBuilt(`projects/${projectId}/index.html`);
        expect(content, `${projectId} omits ${packageId}`).toContain(packageId);
        expect(content, `${projectId} does not show ${packageId} ${version}`).toContain(version);
      }
    },
  );
});

describe('built llms links', () => {
  // The LLM text bundles are plain files rather than site pages, so every link
  // to one must opt into the external-link treatment.
  test('every llms text link opens in a new tab like an external link', () => {
    const { glob } = require('fast-glob');
    const files = glob.sync('**/*.html', { cwd: DIST });
    const anchor = /<a\b[^>]*href="[^"]*llms(?:-small|-full)?\.txt"[^>]*>/g;

    let checked = 0;
    for (const file of files) {
      const content = readFileSync(resolve(DIST, file), 'utf8');
      for (const tag of content.match(anchor) ?? []) {
        checked += 1;
        expect(tag, `${file}: ${tag}`).toContain('target="_blank"');
        expect(tag, `${file}: ${tag}`).toContain('rel="noopener noreferrer"');
      }
    }

    // Guard against the assertions silently passing if the regex stops matching.
    expect(checked).toBeGreaterThan(0);
  });
});

describe('built SEO outputs', () => {
  test('sitemap index references the partitioned child sitemaps', () => {
    const content = requireBuilt('sitemap-index.xml');
    expect(content).toContain('https://purview.dev/sitemaps/pages.xml');
    expect(content).toContain('https://purview.dev/sitemaps/projects.xml');
    expect(content).toContain('https://purview.dev/sitemaps/llms.xml');
  });

  test('robots.txt references the sitemap index', () => {
    const content = requireBuilt('robots.txt');
    expect(content).toContain('Sitemap: https://purview.dev/sitemap-index.xml');
  });

  test('robots.txt declares a Content-Signal policy', () => {
    const content = requireBuilt('robots.txt');
    expect(content).toContain('Content-Signal: search=yes, ai-input=yes, ai-train=yes');
  });

  test('publishes the RFC 9727 API catalog', () => {
    const catalog = JSON.parse(requireBuilt('.well-known/api-catalog')) as {
      linkset: { anchor?: string }[];
    };
    expect(Array.isArray(catalog.linkset)).toBe(true);
    expect(catalog.linkset.length).toBeGreaterThan(1);
    expect(catalog.linkset[0]?.anchor).toBe('https://purview.dev/');
  });

  test('publishes the inventory the API catalog lists, matching the catalogue and the mirror', () => {
    const catalog = JSON.parse(requireBuilt('.well-known/api-catalog')) as {
      linkset: { 'service-desc'?: { href: string; title?: string }[] }[];
    };
    const listed = catalog.linkset[0]?.['service-desc']?.map((link) => link.href) ?? [];
    expect(listed).toContain('https://purview.dev/inventory.json');

    const inventory = JSON.parse(requireBuilt('inventory.json')) as {
      schema: number;
      projects: {
        id: string;
        packages: { id: string; primary: boolean }[];
        skills: { name: string; description: string | null }[];
      }[];
    };
    expect(inventory.schema).toBe(1);

    // No more and no less than the catalogue's live projects, every package each
    // declares, and every skill the mirror holds.
    const live = loadProjects().filter((project) => project.status !== 'archived');
    expect(inventory.projects.map((entry) => entry.id).toSorted()).toEqual(
      live.map((project) => project.id).toSorted(),
    );
    for (const project of live) {
      const entry = inventory.projects.find((candidate) => candidate.id === project.id)!;
      expect(entry.packages.map((pkg) => pkg.id).toSorted()).toEqual(
        project.packages.map((pkg) => pkg.id).toSorted(),
      );
      expect(entry.skills.map((skill) => skill.name)).toEqual(
        listMirroredSkills(project.id).map((skill) => skill.name),
      );
      for (const skill of entry.skills) {
        expect(skill.description, `${project.id}/${skill.name} has no description`).toBeTruthy();
      }
    }
  });

  test('publishes an A2A Agent Card at the well-known path', () => {
    const card = JSON.parse(requireBuilt('.well-known/agent-card.json')) as {
      name?: string;
      version?: string;
      supportedInterfaces?: { url?: string; transport?: string }[];
      skills?: unknown[];
    };
    expect(card.name).toBeTruthy();
    expect(card.version).toBeTruthy();
    expect(card.supportedInterfaces?.[0]?.url).toBe('https://purview.dev/');
    expect(card.supportedInterfaces?.[0]?.transport).toBeTruthy();
    expect(card.skills?.length).toBeGreaterThan(0);
  });

  test('publishes OAuth metadata for a site with nothing to protect', () => {
    const server = JSON.parse(requireBuilt('.well-known/oauth-authorization-server')) as {
      issuer?: string;
      authorization_endpoint?: string;
      token_endpoint?: string;
      jwks_uri?: string;
    };
    expect(server.issuer).toBe('https://purview.dev');
    expect(server.authorization_endpoint).toContain('https://purview.dev/');
    expect(server.token_endpoint).toContain('https://purview.dev/');
    expect(server.jwks_uri).toContain('https://purview.dev/');
    const resource = JSON.parse(requireBuilt('.well-known/oauth-protected-resource')) as {
      resource?: string;
      authorization_servers?: string[];
    };
    expect(resource.resource).toBe('https://purview.dev');
    expect(resource.authorization_servers).toContain('https://purview.dev');
  });

  test('publishes an ACP discovery document shaped per the discovery RFC', () => {
    const document = JSON.parse(requireBuilt('.well-known/acp.json')) as {
      protocol?: { name?: string; version?: string };
      api_base_url?: string;
      transports?: string[];
      capabilities?: { services?: string[] };
    };
    expect(document.protocol?.name).toBe('acp');
    expect(document.protocol?.version).toBeTruthy();
    expect(document.api_base_url).toBe('https://purview.dev');
    expect(document.transports?.length).toBeGreaterThan(0);
    expect(document.capabilities?.services?.length).toBeGreaterThan(0);
  });

  test('publishes an Agent Skills discovery index', () => {
    const index = JSON.parse(requireBuilt('.well-known/agent-skills/index.json')) as {
      $schema?: string;
      skills?: { name?: string; type?: string; url?: string; digest?: string }[];
    };
    expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
    expect(index.skills?.length ?? 0).toBeGreaterThan(0);
    for (const skill of index.skills ?? []) {
      expect(skill.name).toBeTruthy();
      expect(skill.type).toBe('skill-md');
      expect(skill.url).toBeTruthy();
      expect(skill.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    }
  });

  test('publishes an MCP Server Card for the read-only /mcp server', () => {
    const card = JSON.parse(requireBuilt('.well-known/mcp/server-card.json')) as {
      serverInfo?: { name?: string; version?: string };
      transport?: { type?: string; endpoint?: string };
      capabilities?: { tools?: boolean };
    };
    expect(card.serverInfo?.name).toBeTruthy();
    expect(card.serverInfo?.version).toBeTruthy();
    expect(card.transport?.endpoint).toBe('https://purview.dev/mcp');
    expect(card.capabilities?.tools).toBe(true);
  });

  test('publishes a Web Bot Auth JWKS directory with a public key', () => {
    const directory = JSON.parse(requireBuilt('.well-known/http-message-signatures-directory')) as {
      keys?: { kty?: string; crv?: string; x?: string; d?: string }[];
    };
    expect(directory.keys?.length ?? 0).toBeGreaterThan(0);
    expect(directory.keys?.[0]?.kty).toBe('OKP');
    expect(directory.keys?.[0]?.crv).toBe('Ed25519');
    expect(directory.keys?.[0]?.x).toBeTruthy();
    // A public directory must never carry private material.
    expect(directory.keys?.[0]?.d).toBeUndefined();
  });

  test('publishes a self-contained auth.md that states there is no login', () => {
    const content = requireBuilt('auth.md');
    const h1 = content.match(/^#[ \t]+(.+)$/m)?.[1] ?? '';
    expect(h1.toLowerCase()).toContain('auth.md');
    expect(content).toMatch(/no login/i);
    expect(content).toContain('/llms.txt');
  });

  test('discover.json is generated and references the canonical site', () => {
    const manifest = JSON.parse(requireBuilt('discover.json')) as {
      schemaVersion: number;
      url: string;
      sitemaps: { index: string };
      resources: unknown[];
      projects: { slug: string }[];
    };
    expect(manifest.schemaVersion).toBe(DISCOVERY_MANIFEST_SCHEMA_VERSION);
    expect(manifest.url).toBe('https://purview.dev/');
    expect(manifest.sitemaps.index).toBe('https://purview.dev/sitemap-index.xml');
    expect(manifest.resources.length).toBeGreaterThan(0);
    expect(manifest.projects.length).toBeGreaterThan(0);
  });

  test('project pages expose their machine-readable representation', () => {
    const content = requireBuilt('projects/zodsharp/index.html');
    expect(content).toContain('rel="alternate"');
    expect(content).toContain('https://purview.dev/projects/zodsharp/llms-full.txt');
    expect(content).toContain('/projects/zodsharp/llms.txt');
    expect(content).toContain('"@type":"SoftwareSourceCode"');
  });

  test('key brand assets are present in the build', () => {
    for (const file of [
      'favicon.svg',
      'favicon-32.png',
      'apple-touch-icon.png',
      'og/default.png',
      'site.webmanifest',
    ]) {
      expect(existsSync(resolve(DIST, file)), `missing ${file}`).toBe(true);
    }
  });
});

describe('built HTML safety', () => {
  test('no local paths or secrets leak into generated pages', () => {
    const { glob } = require('fast-glob');
    const files = glob.sync('**/*.html', { cwd: DIST });
    for (const file of files) {
      const content = readFileSync(resolve(DIST, file), 'utf8');
      for (const pattern of LOCAL_PATH_PATTERNS) {
        expect(content, `${file} matches local path pattern ${pattern}`).not.toMatch(pattern);
      }
      for (const pattern of SECRET_PATTERNS) {
        expect(content, `${file} matches secret pattern ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});

describe('built home-page version snapshot', () => {
  test('renders one rolled-up version row per active project', () => {
    const content = requireBuilt('index.html');
    const rows = content.match(/data-project-id="[^"]+"/g) ?? [];
    expect(rows.length).toBeGreaterThanOrEqual(8);
    // The per-package table (and its legacy filter hook) moved to /releases/.
    expect(content).not.toContain('data-package-project');
    expect(content).not.toContain('PackageVersions');
    // The rows are server-rendered with the build-time versions, and the page
    // also ships the payload and script the browser uses to re-check NuGet, so a
    // published version appears without a redeploy (ADR 0008).
    expect(content).toContain('pv-version-badge');
    expect(content).toContain('id="pv-version-data"');
  });
});

describe('built footer version', () => {
  test('homepage footer shows the workspace root version', () => {
    const manifest = JSON.parse(readFileSync(resolve('..', 'package.json'), 'utf8')) as {
      version?: string;
    };
    const version = manifest.version;
    expect(version).toBeTruthy();

    const content = requireBuilt('index.html');
    expect(content).toContain(`>\nv${version} <`);
    expect(content).toContain('https://github.com/purview-dev/purview-dev.github.io/releases');
  });
});

describe('built documentation channels', () => {
  // ADR 0009: a project publishes a live channel (canonical URLs) and, while a
  // prerelease line is in flight, a second channel at `/docs/<id>/prerelease/`.
  // Promotion is automatic, so this block has to hold in *both* worlds: the
  // two-channel assertions run only while that channel exists, and the promoted
  // shape — no switcher at all, retired URLs redirecting — is asserted instead of
  // being assumed away. Labels come from the docs cache, so nothing hard-codes
  // the current release.
  const manifest = readDocsManifest();
  const zodsharp = manifest?.projects.find((project) => project.projectId === 'zodsharp');
  const live = zodsharp?.channels.find((channel) => channel.default);
  const prerelease = zodsharp?.channels.find((channel) => !channel.default);
  const prereleaseIndex = 'docs/zodsharp/prerelease/index.html';

  test('ZodSharp publishes its live channel, and a prerelease tree only while that line is in flight', () => {
    expect(live?.pages.length ?? 0).toBeGreaterThan(0);
    expect(existsSync(resolve(DIST, 'docs/zodsharp/index.html'))).toBe(true);
    if (prerelease) {
      expect(prerelease.pages.length).toBeGreaterThan(0);
      // A published channel owns its URLs: no redirect may shadow it.
      expect(requireBuilt(prereleaseIndex)).not.toContain('http-equiv="refresh"');
    }
  });

  test.skipIf(!prerelease)('the sidebar lists the project once and hides the versions', () => {
    // The reader is on the prerelease version: its page list is the sidebar
    // body, but the topic picker still lists `ZodSharp` exactly once and no
    // version label appears in any option.
    const content = requireBuilt(prereleaseIndex);
    const optionLabels = [...content.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((match) =>
      (match[1] ?? '').trim(),
    );
    expect(optionLabels).toContain('ZodSharp');
    expect(optionLabels.some((label) => label.includes(live!.label))).toBe(false);
    expect(optionLabels.some((label) => label.includes(prerelease!.label))).toBe(false);
    expect((content.match(/value="\/docs\/zodsharp/g) ?? []).length).toBe(1);

    // The page switcher is the only place versions appear, and it shows both.
    expect(content).toContain(channelDisplayLabel(live!));
    expect(content).toContain(channelDisplayLabel(prerelease!));
  });

  test('the version switcher only appears while a second version is published', () => {
    // A single-channel project has no version to choose.
    expect(requireBuilt('docs/results/index.html')).not.toContain('doc-channel-menu');
  });

  test.skipIf(!prerelease)('each documentation version publishes its own llms bundles', () => {
    for (const file of [
      'projects/zodsharp/llms.txt',
      'projects/zodsharp/llms-full.txt',
      'projects/zodsharp/prerelease/llms.txt',
      'projects/zodsharp/prerelease/llms-full.txt',
    ]) {
      expect(existsSync(resolve(DIST, file))).toBe(true);
    }
    // Every bundle names the version it documents...
    expect(requireBuilt('projects/zodsharp/llms.txt')).toContain(`- Version: ${live!.version}`);
    const prereleaseFull = requireBuilt('projects/zodsharp/prerelease/llms-full.txt');
    expect(prereleaseFull).toContain(`- Version: ${prerelease!.version}`);
    expect(prereleaseFull).toContain('/docs/zodsharp/prerelease/');
    // ...and carries one version's pages only, so a model cannot mix them.
    expect(requireBuilt('projects/zodsharp/llms-full.txt')).not.toContain(
      '/docs/zodsharp/prerelease/',
    );
    // discover.json describes each version as its own docs site.
    const discover = JSON.parse(requireBuilt('discover.json')) as {
      projects: { slug: string; docsChannels: { id: string; llms: { summary: string } }[] }[];
    };
    const zodsharpEntry = discover.projects.find((project) => project.slug === 'zodsharp');
    expect(zodsharpEntry?.docsChannels.map((channel) => channel.id)).toEqual([
      'live',
      'prerelease',
    ]);
    expect(zodsharpEntry?.docsChannels[1]?.llms.summary).toBe(
      'https://purview.dev/projects/zodsharp/prerelease/llms.txt',
    );
  });

  test.skipIf(!prerelease)('each version overview links its own machine-readable bundles', () => {
    // The overview page of a version advertises that version's bundle, not the
    // project's default one: the link follows the docs the reader is reading.
    const prereleaseContent = requireBuilt(prereleaseIndex);
    expect(prereleaseContent).toContain('href="/projects/zodsharp/prerelease/llms.txt"');
    expect(prereleaseContent).toContain('href="/projects/zodsharp/prerelease/llms-full.txt"');
    const liveContent = requireBuilt('docs/zodsharp/index.html');
    expect(liveContent).toContain('href="/projects/zodsharp/llms.txt"');
    expect(liveContent).not.toContain('href="/projects/zodsharp/prerelease/llms.txt"');
  });

  test.skipIf(!prerelease)('the live page offers the prerelease channel', () => {
    const content = requireBuilt('docs/zodsharp/index.html');
    expect(content).toContain('/docs/zodsharp/prerelease/');
    expect(content).toContain(channelDisplayLabel(live!));
    expect(content).toContain(channelDisplayLabel(prerelease!));
  });

  test.skipIf(!prerelease)('a prerelease page says so and links back to the live channel', () => {
    const content = requireBuilt(prereleaseIndex);
    expect(content).toContain('Prerelease.');
    expect(content).toContain('href="/docs/zodsharp/"');
  });

  test.skipIf(!prerelease)('the channel switcher is a drop-down that names each version', () => {
    const content = requireBuilt('docs/zodsharp/index.html');
    // A native disclosure keeps every version reachable without JavaScript, and
    // each option stays a real link.
    expect(content).toContain('class="doc-channel-menu');
    expect(content).toContain('<summary');
    expect(content).toContain('class="doc-channel-options');
    // The option names the version the branch ships — not the branch — and the
    // branch stays available as the tooltip.
    expect(channelDisplayLabel(prerelease!)).not.toContain('main');
    expect(content).toContain(channelDisplayLabel(prerelease!));
    expect(content).toContain(`title="Documentation from ${prerelease!.ref}"`);
  });

  test.skipIf(prerelease !== undefined)(
    'a promoted channel leaves nothing of itself in the UI',
    () => {
      // The line shipped, so the channel is withheld: the switcher has to disappear
      // rather than advertise a version that no longer exists, and the live page
      // must not link the retired tree.
      const content = requireBuilt('docs/zodsharp/index.html');
      expect(content).not.toContain('doc-channel-menu');
      expect(content).not.toContain('/docs/zodsharp/prerelease/');
      expect(content).not.toContain('Prerelease ');
      // One channel means one tree: the sidebar keeps its flat list, and the docs
      // landing page stops counting versions.
      expect(content).not.toContain('Live 2');
      expect(requireBuilt('docs/index.html')).not.toContain('2 versions');
    },
  );

  test.skipIf(prerelease !== undefined)(
    'a promoted channel redirects its retired URLs to the live pages',
    () => {
      const redirect = requireBuilt(prereleaseIndex);
      expect(redirect).toContain('<meta http-equiv="refresh" content="0; url=/docs/zodsharp/"');
      expect(redirect).toContain('<link rel="canonical" href="https://purview.dev/docs/zodsharp/"');
      expect(redirect).toContain('<meta name="robots" content="noindex, follow"');
      expect(redirect).toContain('data-pagefind-ignore');
      // An old bookmark of a page the live channel still publishes lands on that
      // page, not on the retired tree.
      expect(requireBuilt('docs/zodsharp/prerelease/concepts/core-concepts/index.html')).toContain(
        'url=/docs/zodsharp/concepts/core-concepts/',
      );
      // A deep page whose slug only existed in the retired channel follows the
      // move the project declared: the release that promoted the channel also
      // reorganised its pages into topic folders, so the retired flat URL points
      // straight at the live page rather than at a redirect inside the dead base.
      expect(requireBuilt('docs/zodsharp/prerelease/core-concepts/index.html')).toContain(
        'url=/docs/zodsharp/concepts/core-concepts/',
      );
    },
  );

  test('the single-channel projects keep the canonical layout', () => {
    // Event Sourcing declares no channels, so it must not grow a second tree.
    expect(existsSync(resolve(DIST, 'docs/event-sourcing/index.html'))).toBe(true);
    expect(existsSync(resolve(DIST, 'docs/event-sourcing/prerelease'))).toBe(false);
  });

  test('the docs sidebar mirrors the documentation tree of each published channel', () => {
    // A page's folder is a path segment of its URL (ADR 0011), so the sidebar
    // nests it as a group and the page names its section above the title. A
    // channel whose pages all sit at the docs root renders neither, which is what
    // keeps a flat corpus looking exactly as it did before folders existed.
    const channels = [live, prerelease].filter(
      (channel): channel is NonNullable<typeof channel> => channel !== undefined,
    );
    expect(channels.length).toBeGreaterThan(0);

    for (const channel of channels) {
      const site = channel.default ? '/docs/zodsharp/' : `/docs/zodsharp/${channel.id}/`;
      const distBase = channel.default ? 'docs/zodsharp/' : `docs/zodsharp/${channel.id}/`;
      const content = requireBuilt(`${distBase}index.html`);
      const start = content.indexOf('class="sidebar-content');
      const sidebar = content.slice(start, content.indexOf('</sl-sidebar-pane', start));
      const folders = [
        ...new Set(
          channel.pages
            .filter((page) => page.slug.includes('/'))
            .map((page) => page.slug.split('/')[0] ?? ''),
        ),
      ];

      if (folders.length === 0) {
        expect(sidebar).not.toContain('group-label');
      }
      for (const folder of folders) {
        // One group per folder, labelled with the segment spelled out, holding
        // links to the hierarchical addresses.
        expect(sidebar).toContain('group-label');
        expect(sidebar).toContain(`>${docSectionLabel(folder)}<`);
      }

      const nested = channel.pages.find((page) => page.slug.includes('/'));
      if (nested) {
        expect(sidebar).toContain(`href="${site}${nested.slug}/"`);
        const page = requireBuilt(`${distBase}${nested.slug}/index.html`);
        expect(page).toContain('class="doc-sections');
      }
      const atRoot = channel.pages.find(
        (page) => page.slug !== 'index' && !page.slug.includes('/'),
      );
      if (atRoot) {
        const page = requireBuilt(`${distBase}${atRoot.slug}/index.html`);
        expect(page).not.toContain('class="doc-sections');
      }
    }
  });
});

describe('search metadata and browse surfaces (ADR 0015)', () => {
  const active = loadProjects().filter((project) => project.status !== 'archived');
  const documented = active.filter((project) => project.docs);

  function titleOf(file: string): string {
    return /<title>([^<]*)<\/title>/.exec(requireBuilt(file))?.[1] ?? '';
  }

  type CatalogueProject = ReturnType<typeof loadProjects>[number];

  function requireProject(predicate: (candidate: CatalogueProject) => boolean): CatalogueProject {
    const found = active.find(predicate);
    if (!found) {
      throw new Error('the catalogue must define a project that satisfies this test');
    }
    return found;
  }

  function requireDocumentedProject(): CatalogueProject {
    const found = documented.find((candidate) => candidate.id === 'zodsharp') ?? documented[0];
    if (!found) {
      throw new Error('the catalogue must document at least one project');
    }
    return found;
  }

  test('a documentation title names the project it documents, and the site', () => {
    // `Unions | Purview Dev` is not findable; `… — Unions documentation | Purview Dev` is.
    for (const project of documented) {
      const title = titleOf(`docs/${project.id}/index.html`);
      expect(title).toContain(project.name);
      expect(title.endsWith('| Purview Dev')).toBe(true);
      // The brand is appended once, not once per render.
      expect(title.split('Purview Dev')).toHaveLength(2);
      // And the title is what a result actually shows.
      expect(title.length, `${title} (${title.length})`).toBeLessThanOrEqual(70);
    }
  });

  test('the catalogue page title leads with the product, not the display name', () => {
    const project = requireProject((candidate) => candidate.packages.length > 0);
    const primary = project.packages.find((pkg) => pkg.primary) ?? project.packages[0];
    const title = titleOf(`projects/${project.id}/index.html`);
    // The package id is what a reader searches for; the display name is not.
    expect(title.startsWith(`${primary?.id} — `)).toBe(true);
    expect(title).toContain('| Purview Dev');
  });

  test('a project page is described as source code and as an application', () => {
    const project = requireProject((candidate) => candidate.packages.length > 0);
    const html = requireBuilt(`projects/${project.id}/index.html`);
    expect(html).toContain('"@type":"SoftwareSourceCode"');
    expect(html).toContain('"@type":"SoftwareApplication"');
    expect(html).toContain('"@type":"BreadcrumbList"');
  });

  test('a documentation page carries a TechArticle and a breadcrumb trail', () => {
    const html = requireBuilt(`docs/${requireDocumentedProject().id}/index.html`);
    expect(html).toContain('"@type":"TechArticle"');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).toContain('"name":"Documentation"');
  });

  test('a documentation page is an article to a social crawler, not a website', () => {
    const html = requireBuilt(`docs/${requireDocumentedProject().id}/index.html`);
    // The site sets no `og:type` globally, so Starlight's `article` survives.
    expect(html).toMatch(/<meta property="og:type" content="article"\s*\/?>/);
    expect(html).not.toMatch(/<meta property="og:type" content="website"\s*\/?>/);
  });

  test('the browse hubs are built', () => {
    expect(existsSync(resolve(DIST, 'topics/index.html'))).toBe(true);
    expect(existsSync(resolve(DIST, 'categories/index.html'))).toBe(true);
    expect(existsSync(resolve(DIST, 'packages/index.html'))).toBe(true);
  });

  test('the catalogue links the browse surfaces', () => {
    const html = requireBuilt('projects/index.html');
    expect(html).toContain('/topics/');
    expect(html).toContain('/categories/');
    expect(requireBuilt('index.html')).toContain('/topics/');
  });

  test('a documentation page links the topics it carries', () => {
    // Every hub that exists is reachable from the documentation as well as from
    // the catalogue, which is what makes the docs pages a crawl path.
    const topicsIndex = requireBuilt('topics/index.html');
    const href = /href="\/topics\/([a-z0-9-]+)\/"/.exec(topicsIndex)?.[1];
    expect(href).toBeDefined();
    const linked = documented.some((project) =>
      requireBuilt(`docs/${project.id}/index.html`).includes(`/topics/${href}/`),
    );
    expect(linked).toBe(true);
  });
});
