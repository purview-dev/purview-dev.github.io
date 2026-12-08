import type { APIRoute } from 'astro';

import { buildInventory, renderInventory } from '~/lib/discovery/inventory';
import { loadProjects } from '~/lib/manifest/load';
import { listMirroredSkills } from '~/lib/skills';

/**
 * Every package and every Agent Skill the estate publishes, per project — the
 * document a consumer reads to choose what to install. Built from the catalogue
 * and the skills mirror, so it agrees with `/discover.json` and `/skills.json`;
 * listed in `/.well-known/api-catalog`.
 */
export const GET: APIRoute = () =>
  new Response(renderInventory(buildInventory(loadProjects(), (id) => listMirroredSkills(id))), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
