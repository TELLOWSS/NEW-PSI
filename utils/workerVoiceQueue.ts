import type { WorkerRecord } from '../types';
import { collectWorkerRiskFollowupCases } from './workerRiskFollowup';
import { getVoiceCase, voiceOpinionKey } from './workerVoiceFollowup';
import { hasPendingVoiceReview } from './workerVoiceReview';

export function workerVoiceQueueReason(record: WorkerRecord, finalized: boolean, ocrFailed: boolean): string | undefined {
    const ra02Meta = record.ra02Metadata;
    const followupCases = collectWorkerRiskFollowupCases(record.riskFollowupEvents);
    if (ra02Meta) {
        if (ra02Meta.q2ValidationStatus === 'conflict') return 'Q2 체크 충돌 확인';
        if (ra02Meta.q2ValidationStatus === 'blank') return 'Q2 위험 미선택 확인';
        if (ra02Meta.q3SiteCheckNeed === 'needed' && followupCases.length === 0) return '현장 확인 필요 (Q3)';
        if (ra02Meta.supplyRequestDetected && ra02Meta.supplyRequestFollowupStatus === 'unconfirmed') return '불편/지급 상황 확인';
        if (ra02Meta.extractionCautionLanguage && hasPendingVoiceReview(record)) return '원문 대조 우선';
    }
    if (hasPendingVoiceReview(record)) return '원문·번역 확인';
    if (ocrFailed) return '원본 확인';
    let awaitingReply = false;
    for (const item of followupCases) {
        if (item.latest.status !== 'completed') return '현장 조치 확인';
        const { opinions, replies } = getVoiceCase(record, item);
        awaitingReply ||= opinions.some(opinion => {
            const reply = replies.get(voiceOpinionKey(opinion));
            return !reply || reply.state === 'draft' || reply.state === 'disputed';
        });
    }
    if (awaitingReply) return '회사 답변 대기';
    return finalized ? undefined : '기록 검토';
}
