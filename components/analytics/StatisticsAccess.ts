import { createContext, type ReactNode } from 'react';
import type { WorkerRecord } from '../../types';

export type ReviewTarget = { question?: 1 | 2 | 3 | 4 | 5; caseId?: string };
export const StatisticsAccess = createContext<{
    saved: WorkerRecord[];
    site?: string;
    detail: (record: WorkerRecord, scope: WorkerRecord[], target: ReviewTarget, close: () => void) => ReactNode;
} | null>(null);
