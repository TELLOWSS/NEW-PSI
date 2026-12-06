import type { Page } from '../types';

/** The workflow is navigation, not proof that a task or risk is closed. */
export type FieldFlowEntry = 'inspection-ledger' | 'education-feedback';
export type FieldFlowPurpose = 'recheck';
export type FieldFlowNavigate = (page: Page, entry?: FieldFlowEntry) => void;

export function resolveFieldFlowEntry(page: Page, entry?: FieldFlowEntry): FieldFlowEntry | undefined {
    if (page === 'safety-compliance-hub' && entry === 'inspection-ledger') return entry;
    if (page === 'education-return' && entry === 'education-feedback') return entry;
    return undefined;
}
