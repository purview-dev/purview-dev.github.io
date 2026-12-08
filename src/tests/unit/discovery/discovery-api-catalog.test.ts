import { describe, expect, test } from 'bun:test';

import {
  buildApiCatalog,
  INVENTORY_TITLE,
  renderApiCatalog,
} from '../../../src/lib/discovery/api-catalog';

const PROJECTS = [{ id: 'zodsharp' }, { id: 'unions' }];

describe('API catalog (RFC 9727)', () => {
  test('lists the origin first, with its machine-readable surface', () => {
    const [site] = buildApiCatalog(PROJECTS).linkset;
    expect(site?.anchor).toBe('https://purview.dev/');
    expect(site?.['service-desc']?.[0]?.href).toBe('https://purview.dev/discover.json');
    expect(site?.['service-doc']?.[0]?.href).toBe('https://purview.dev/docs/');
    expect(site?.describedby?.[0]?.href).toBe('https://purview.dev/llms.txt');
    expect(site?.sitemap?.[0]?.href).toBe('https://purview.dev/sitemap-index.xml');
  });

  test('lists the inventory beside discover.json, told apart by title', () => {
    const [site] = buildApiCatalog(PROJECTS).linkset;
    const inventory = site?.['service-desc']?.find((link) => link.title === INVENTORY_TITLE);
    expect(inventory?.href).toBe('https://purview.dev/inventory.json');
    expect(inventory?.type).toBe('application/json');
    // Every service-desc on the origin carries a title, so a client never has to guess by position.
    for (const link of site?.['service-desc'] ?? []) {
      expect(link.title).toBeTruthy();
    }
  });

  test('gives every documented product an anchor, a description and docs', () => {
    const catalog = buildApiCatalog(PROJECTS);
    expect(catalog.linkset).toHaveLength(PROJECTS.length + 1);
    const entry = catalog.linkset.find(
      (candidate) => candidate.anchor === 'https://purview.dev/projects/zodsharp/',
    );
    expect(entry?.['service-desc']?.[0]?.href).toBe(
      'https://purview.dev/projects/zodsharp/llms-full.txt',
    );
    expect(entry?.['service-doc']?.[0]?.href).toBe('https://purview.dev/docs/zodsharp/');
  });

  test('every entry declares service-desc and service-doc', () => {
    for (const entry of buildApiCatalog(PROJECTS).linkset) {
      expect(entry['service-desc']?.length).toBeGreaterThan(0);
      expect(entry['service-doc']?.length).toBeGreaterThan(0);
    }
  });

  test('renders valid JSON on the canonical origin', () => {
    const json = renderApiCatalog(PROJECTS);
    expect(json.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(json) as { linkset: { anchor: string }[] };
    expect(parsed.linkset.length).toBeGreaterThan(0);
    for (const entry of parsed.linkset) {
      expect(entry.anchor.startsWith('https://purview.dev/')).toBe(true);
    }
  });
});
