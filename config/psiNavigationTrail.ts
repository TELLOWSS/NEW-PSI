import type { HarnessDrilldown } from './psiFieldFlow';
import type { Page } from '../types';
import type { ExternalActionTarget } from '../pages/SafetyInspector';

export type DashboardPosition = { layout: 'basic' | 'advanced'; drilldown: HarnessDrilldown | null };

export type WorkerListPosition = {
  hub: 'workers';
  unassigned: boolean;
  harness: HarnessDrilldown | null;
  search: string;
  trade: string;
  crew: string;
  level: string;
  reliability: 'all' | 'trusted' | 'needs-review';
  photo: 'all' | 'with-photo' | 'missing-photo';
  unassignedExpanded: boolean;
  harnessExpanded: boolean;
};

export type OcrWorkflowIntent = 'new' | 'backup' | 'records' | 'review' | 'board-review' | null;

export type OcrPosition = {
  hub: 'ocr';
  intent: OcrWorkflowIntent;
  reviewLimit: number;
  captureCollapsed: boolean;
  recordsExpanded: boolean;
  drawerExpanded: boolean;
  controlsExpanded: boolean;
  workerGroup: string | null;
  renderLimit: number;
};

export type WorkspacePosition =
  | WorkerListPosition
  | OcrPosition
  | { hub: 'home'; tab: 'nexus' | 'ops' }
  | { hub: 'education'; tab: 'a4' | 'qr' | 'return' }
  | { hub: 'evidence'; tab: 'bigdata' | 'guidance' | 'reports' | 'analytics' }
  | { hub: 'inspection'; tab: 'inspector' | 'issues' | 'compliance'; register: 'site-ledger' | 'hq-sla'; target?: ExternalActionTarget | null };

export type ReportWorkspacePosition<P extends WorkspacePosition> =
  (next: P, remember?: boolean, source?: P) => void;

const positionsByPage: Partial<Record<Page, WorkspacePosition['hub']>> = {
  'safety-nexus': 'home',
  'worker-management': 'workers',
  'ocr-analysis': 'ocr',
  'education-return': 'education',
  'accident-bigdata': 'evidence',
  'safety-compliance-hub': 'inspection',
};

export function positionBelongsToPage(page: Page, position?: WorkspacePosition) {
  return !!position && positionsByPage[page] === position.hub;
}

export const pushTrail = <T,>(trail: readonly T[], next: T): T[] => [...trail.slice(-23), next];

export function findTrailBack<T>(trail: readonly T[], isReachable: (target: T) => boolean) {
  for (let index = trail.length - 1; index >= 0; index--) {
    const target = trail[index];
    if (isReachable(target)) return { target, remaining: trail.slice(0, index) };
  }
  return { target: undefined, remaining: [] };
}
