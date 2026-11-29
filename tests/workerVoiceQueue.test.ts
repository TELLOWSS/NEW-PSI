import { describe, expect, it } from 'vitest';
import type { WorkerRecord, WorkerRiskFollowupEvent, WorkerVoiceEvent } from '../types';
import { workerVoiceQueueReason } from '../utils/workerVoiceQueue';

const record = { id: 'one', language: 'ko', nationality: '대한민국', handwrittenAnswers: [] } as WorkerRecord;
const complete: WorkerRiskFollowupEvent = {
    id: 'complete', caseId: 'rail', questionNumber: 2, status: 'completed',
    timestamp: '2026-11-20T08:00:00Z', actor: '관리자 A', owner: '담당자 B', actionDetail: '현장 확인',
};
const delivered: WorkerVoiceEvent = {
    id: 'reply', caseId: 'rail', timestamp: '2026-11-20T09:00:00Z', actor: '관리자 A',
    kind: 'reply', state: 'delivered', completionId: 'complete', language: 'ko', message: '2층 현장 확인 결과를 전달했습니다.',
    opinion: { recordId: 'one', questionNumber: 2 },
};

describe('worker voice review inbox', () => {
    it('shows outstanding work for an approved record and includes a new reply cycle after reopening', () => {
        const checked = { ...record, riskFollowupEvents: [complete] };
        expect(workerVoiceQueueReason(checked, true, false)).toBe('회사 답변 대기');
        const answered = { ...checked, workerVoiceEvents: [delivered] };
        expect(workerVoiceQueueReason(answered, true, false)).toBeUndefined();
        const reopened = { ...answered, riskFollowupEvents: [complete, { ...complete, id: 'next', status: 'reopened' as const }] };
        expect(workerVoiceQueueReason(reopened, true, false)).toBe('현장 조치 확인');
        const rechecked = { ...reopened, riskFollowupEvents: [...reopened.riskFollowupEvents, { ...complete, id: 'second-completion' }] };
        expect(workerVoiceQueueReason(rechecked, true, false)).toBe('회사 답변 대기');
    });
    it('keeps pending and failed legacy records reachable, and omits finalized records with no work', () => {
        expect(workerVoiceQueueReason(record, false, false)).toBe('기록 검토');
        expect(workerVoiceQueueReason(record, true, true)).toBe('원본 확인');
        expect(workerVoiceQueueReason(record, true, false)).toBeUndefined();
    });
});
