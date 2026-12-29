import type { WorkerRecord } from '../types';
import type { readEvidence } from './psiEvidence';
import type { Decisions, PaperCorrections } from './psiPaperReview';
import type { SignatureBankIndex } from './signatureReferenceBank';

export type PaperWorkspaceStep = 'import' | 'check' | 'stats' | 'work' | 'report';
export type PaperArchiveState = Awaited<ReturnType<typeof readEvidence>> | undefined;

export interface PaperWorkspaceSessionSnapshot {
    step?: PaperWorkspaceStep;
    dirty: boolean;
    files: File[];
    archive: PaperArchiveState;
    decisions: Decisions;
    corrections: PaperCorrections;
    workspaceRecords: WorkerRecord[];
    paperKeyByRecordId: Record<string, string>;
    reviewFilter: string;
    smartSort: boolean;
    onlyOk: boolean;
    plan?: import('./assessmentRounds').Plan;
    extraFilters?: Partial<Record<'phase'|'provenance'|'hazard',string>>;
    signatureBank?: SignatureBankIndex;
}

const createEmptySession = (): PaperWorkspaceSessionSnapshot => ({
    step: undefined,
    dirty: false,
    files: [],
    archive: undefined,
    decisions: new Map(),
    corrections: new Map(),
    workspaceRecords: [],
    paperKeyByRecordId: {},
    reviewFilter: 'all',
    smartSort: true,
    onlyOk: false,
    signatureBank: undefined,
});

let activeSession: PaperWorkspaceSessionSnapshot = createEmptySession();

export function getPaperWorkspaceSession(): PaperWorkspaceSessionSnapshot {
    return activeSession;
}

export function updatePaperWorkspaceSession(patch: Partial<PaperWorkspaceSessionSnapshot>): void {
    activeSession = { ...activeSession, ...patch };
}

export function clearPaperWorkspaceSession(): void {
    activeSession = createEmptySession();
}
