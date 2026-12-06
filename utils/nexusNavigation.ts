import type { FieldFlowEntry } from '../config/psiFieldFlow';
import type { Page } from '../types';
import type { NexusWorkbenchTab } from '../components/inspector/NexusHqCommandWorkbench';
import type { NexusWorkspaceAuthority } from './nexusHqCommandLoop';
import { NEXUS_SPHERE_NODES_BY_LAYER, type NexusOrbitLayer } from './nexusSphereProjection';

type NexusDestination =
  | { kind: 'page'; page: Page; label: string; entry?: FieldFlowEntry }
  | { kind: 'workbench'; tab: NexusWorkbenchTab; label: string };

export function nexusWorkbenchView(role: NexusWorkspaceAuthority, tab: NexusWorkbenchTab) {
  if (role === 'hq') return 'hq_ops';
  return tab === 'inspect_03_06' || tab === 'equipment_photo' ? 'field_ops' : 'field_inbox';
}

export function nexusNodeDestination(layer: NexusOrbitLayer, index: number, role: NexusWorkspaceAuthority): NexusDestination {
  const node = NEXUS_SPHERE_NODES_BY_LAYER[layer][index];
  if (layer === 'modules') {
    switch (node.index) {
      case '01': return { kind: 'workbench', tab: 'visit_01', label: role === 'hq' ? '본사 순회점검 열기' : '본사 순회 지시 수신함 열기' };
      case '02': return { kind: 'page', page: 'accident-bigdata', label: '동종재해 사례 DB 열기' };
      case '04': return { kind: 'workbench', tab: 'training_04', label: role === 'hq' ? '대표이사 안전교육 업무함 열기' : '내 현장 교육·서명함 열기' };
      case '05': return { kind: 'workbench', tab: 'investigate_05_02', label: '사고조사·보완 업무함 열기' };
      case '06': return { kind: 'workbench', tab: 'inspect_03_06', label: '조치·재점검·인계 업무함 열기' };
    }
  }
  if (node.page === 'safety-inspector') return { kind: 'page', page: 'safety-compliance-hub', label: node.action };
  if (node.page === 'education-return') return { kind: 'page', page: node.page, label: node.action, entry: 'education-feedback' };
  return { kind: 'page', page: node.page, label: node.action };
}
