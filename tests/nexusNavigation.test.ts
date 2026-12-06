import { describe, expect, it } from 'vitest';
import { nexusNodeDestination, nexusWorkbenchView } from '../utils/nexusNavigation';
import { NEXUS_SPHERE_NODES_BY_LAYER, computeTargetAnglesForLatLon, projectNodeToStage, spaceNexusLabels } from '../utils/nexusSphereProjection';

describe('Nexus workflow destinations', () => {
  it('opens all 5 risk assessment stages with the correct entry tab', () => {
    const stages = NEXUS_SPHERE_NODES_BY_LAYER.cycle.map((_, index) => nexusNodeDestination('cycle', index, 'hq'));
    expect(stages.map(x => x.kind === 'page' && x.page)).toEqual([
      'ocr-analysis', 'ocr-analysis', 'predictive-analysis', 'safety-behavior-management', 'education-return',
    ]);
    expect(stages[4]).toMatchObject({ entry: 'education-feedback' });
  });

  it('keeps distinct module destinations instead of reusing unrelated legacy pages', () => {
    expect(NEXUS_SPHERE_NODES_BY_LAYER.modules.map((_, index) => {
      const x = nexusNodeDestination('modules', index, 'field');
      return x.kind === 'page' ? x.page : x.tab;
    })).toEqual(['visit_01', 'accident-bigdata', 'safety-compliance-hub', 'training_04', 'investigate_05_02', 'inspect_03_06']);
  });

  it('keeps the structural photo routes in the unified inspection hub and other checks in risk checks', () => {
    expect(NEXUS_SPHERE_NODES_BY_LAYER.structural.map((_, index) => {
      const x = nexusNodeDestination('structural', index, 'hq');
      return x.kind === 'page' ? x.page : x.tab;
    })).toEqual([...Array(4).fill('safety-compliance-hub'), ...Array(6).fill('safety-checks')]);
  });

  it('selects the correct workspace for every role and handoff tab', () => {
    const tabs = ['equipment_photo', 'inspect_03_06', 'training_04', 'visit_01', 'investigate_05_02'] as const;
    expect(tabs.map(tab => nexusWorkbenchView('hq', tab))).toEqual(Array(5).fill('hq_ops'));
    expect(tabs.map(tab => nexusWorkbenchView('field', tab))).toEqual(['field_ops', 'field_ops', 'field_inbox', 'field_inbox', 'field_inbox']);
  });
});

it('places Korean workflow names outside the crystal in all layers and keeps true anchors unchanged', () => {
  for (const nodes of Object.values(NEXUS_SPHERE_NODES_BY_LAYER)) {
    expect(new Set(nodes.map(n => n.orbitLabel ?? n.title)).size).toBe(nodes.length);
    for (const [active, node] of nodes.entries()) {
      const angles = computeTargetAnglesForLatLon(node.latDeg, node.lonDeg);
      for (const [yaw, pitch] of [[angles.yaw, angles.pitch], [-1,.5], [0,0], [.8,-.6]]) {
        const points = nodes.map(n => projectNodeToStage(n.latDeg, n.lonDeg, yaw, pitch, { isMobile: true }));
        for (const width of [232, 280, 351, 620]) {
          const positioned = spaceNexusLabels(points, width, 330, active);
          const positions = positioned.map(p => ({ x: p.leftPct * width / 100, y: p.topPct * 3.3 }));
          expect(positioned.map(p => [p.surfaceSvgX, p.surfaceSvgY])).toEqual(points.map(p => [p.surfaceSvgX, p.surfaceSvgY]));
          for (const [i, p] of positions.entries()) {
            expect(Math.abs(p.x - width / 2) >= 50 || Math.abs(p.y - 165) >= 47).toBe(true);
            for (const q of positions.slice(i + 1)) expect(Math.abs(p.x - q.x) >= 87 || Math.abs(p.y - q.y) >= 48).toBe(true);
          }
        }
      }
    }
  }
});
