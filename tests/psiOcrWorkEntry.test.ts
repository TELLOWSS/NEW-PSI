import { describe, expect, it } from 'vitest';
import { resolveFieldFlowEntry, type OcrReviewEntry } from '../config/psiFieldFlow';
import { classifyOperationsRecord, listOperationsReviewRecords } from '../utils/operationsBoard';
import type { WorkerRecord } from '../types';

const scope = { trade:'철근', from:Date.parse('2026-12-01'), periodLabel:'최근 7일' };
const record = (patch: Partial<WorkerRecord>) => ({id:'SYNTH', jobField:'철근', date:'2026-12-05', safetyScore:92, ...patch}) as WorkerRecord;

describe('PSI capture and contextual review entry', () => {
    it('allows capture and scoped review only on the OCR workspace', () => {
        const review: OcrReviewEntry = {kind:'ocr-review', scope};
        expect(resolveFieldFlowEntry('ocr-analysis','ocr-capture')).toBe('ocr-capture');
        expect(resolveFieldFlowEntry('ocr-analysis',review)).toBe(review);
        expect(resolveFieldFlowEntry('education-return',review)).toBeUndefined();
    });
    it('shares the dashboard count definition, preserves period and trade, and excludes immediate signals', () => {
        const pending=record({id:'pending',reviewStatus:'PENDING'});
        const older=record({id:'older',date:'2026-11-30'});
        const invalid=record({id:'invalid',date:'unknown'});
        const other=record({id:'other',jobField:'형틀'});
        const protectedRow=record({id:'priority',reviewStatus:'PENDING',selfAssessedRiskLevel:'상'});
        const completed=record({id:'done',reviewStatus:'APPROVED'});
        const progress=record({id:'progress',secondPassStatus:'IN_PROGRESS'});
        expect(classifyOperationsRecord(protectedRow,60)).toBe('immediate');
        expect(classifyOperationsRecord(completed,60)).toBe('completed');
        expect(classifyOperationsRecord(progress,60)).toBe('progress');
        expect(listOperationsReviewRecords([older,invalid,other,protectedRow,completed,progress,pending],scope,60)).toEqual([pending]);
    });
});
