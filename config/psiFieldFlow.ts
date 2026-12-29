import type { Page } from '../types';

/** The workflow is navigation, not proof that a task or risk is closed. */
export type HarnessDrilldown = {
    type: 'approval-backlog' | 'immediate-attention' | 'fallback-pending' | 'trade-hotspot';
    trade?: string;
};
export type WorkerListEntry = { kind: 'worker-list'; drilldown: 'unassigned' | HarnessDrilldown | null };
export type OperationsReviewScope = { trade: string; from?: number; through?: number; periodLabel: string };
export type OcrReviewEntry = { kind: 'ocr-review'; scope: OperationsReviewScope };

export function getOcrReviewEntry(entry?: FieldFlowEntry): OcrReviewEntry | undefined {
    return entry && typeof entry === 'object' && entry.kind === 'ocr-review' ? entry : undefined;
}

export type HomeEntry = 'home-today' | 'home-work' | 'home-review' | 'home-quick';
export type PaperTask='paper-stats'|'paper-trade'|'paper-requests'|'paper-check';
export const paperTask=(entry?:FieldFlowEntry):PaperTask|undefined=>
    entry==='paper-stats'||entry==='paper-trade'||entry==='paper-requests'||entry==='paper-check'?entry:undefined;
export type FieldFlowEntry = PaperTask | HomeEntry | 'ocr-capture' | OcrReviewEntry | 'inspection-ledger' | 'inspection-photo' | 'education-feedback' | 'education-qr' | 'evidence-reports' | WorkerListEntry;

export function getWorkerListEntry(entry?: FieldFlowEntry): WorkerListEntry | undefined {
    return entry && typeof entry === 'object' && entry.kind === 'worker-list' ? entry : undefined;
}
export type FieldFlowPurpose = 'recheck';
export type FieldFlowNavigate = (page: Page, entry?: FieldFlowEntry) => void;

export function resolveFieldFlowEntry(page: Page, entry?: FieldFlowEntry): FieldFlowEntry | undefined {
    if (page === 'safety-nexus' && (entry === 'home-today' || entry === 'home-work' || entry === 'home-review' || entry === 'home-quick')) return entry;
    if (page === 'safety-compliance-hub' && (entry === 'inspection-ledger' || entry === 'inspection-photo')) return entry;
    if (page === 'accident-bigdata' && entry === 'evidence-reports') return entry;
    if (page === 'education-return' && (entry === 'education-feedback' || entry === 'education-qr')) return entry;
    if (page === 'ocr-analysis') return entry === 'ocr-capture' ? entry : paperTask(entry) ?? getOcrReviewEntry(entry);
    return page === 'worker-management' ? getWorkerListEntry(entry) : undefined;
}
