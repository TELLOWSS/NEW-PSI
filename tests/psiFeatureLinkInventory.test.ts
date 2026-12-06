import { readdirSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { routeMetaMap } from '../config/routeMeta';
import { NEXUS_SPHERE_NODES_BY_LAYER } from '../utils/nexusSphereProjection';
import { nexusNodeDestination } from '../utils/nexusNavigation';

const read = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const registered = new Set(Object.keys(routeMetaMap));
const pages = [
  ...readdirSync(new URL('../pages/', import.meta.url)).filter(p => p.endsWith('.tsx')).map(p => 'pages/' + p),
  ...readdirSync(new URL('../components/workspaces/', import.meta.url)).filter(p => p.endsWith('.tsx')).map(p => 'components/workspaces/' + p),
  'App.tsx',
];

describe('PSI internal destination inventory', () => {
  it('registers all literal feature handoffs on the administrative application router', () => {
    const app = read('App.tsx');
    const screens = new Set(Array.from(app.matchAll(/currentPage === '([a-z-]+)'/g), m => m[1]));
    const links = pages.flatMap(file => Array.from(
      read(file).matchAll(/\b(?:navigateToPage|onNavigateToPage|setCurrentPage)\s*\(\s*['"]([a-z-]+)['"]/g),
      match => ({ file, target: match[1] }),
    ));
    expect(links.length).toBeGreaterThan(30);
    expect(links.filter(({ target }) => !registered.has(target) || !screens.has(target))).toEqual([]);
  });
  it('gives all 21 named points a registered page or a known workbench tab', () => {
    const tabs = new Set(['visit_01', 'equipment_photo', 'inspect_03_06', 'investigate_05_02', 'training_04']);
    const layers = ['cycle', 'modules', 'structural'] as const;
    for (const role of ['hq','field'] as const) {
      const destinations = layers.flatMap(layer => NEXUS_SPHERE_NODES_BY_LAYER[layer].map((_, i) => nexusNodeDestination(layer, i, role)));
      expect(destinations).toHaveLength(21);
      for (const d of destinations) expect(d.kind === 'page' ? registered.has(d.page) : tabs.has(d.tab)).toBe(true);
    }
  });
});
