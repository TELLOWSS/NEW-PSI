import type { WorkerRecord } from '../types';
import { collectWorkerRiskFollowupCases } from './workerRiskFollowup';
import { getVoiceCase, voiceOpinionKey } from './workerVoiceFollowup';
import { hasPendingVoiceReview } from './workerVoiceReview';

export function workerVoiceQueueReason(record: WorkerRecord, finalized: boolean, ocrFailed: boolean): string | undefined {
    if (hasPendingVoiceReview(record)) return '원문·번역 확인';
    if (ocrFailed) return '원본 확인';
    let awaitingReply = false;
    for (const item of collectWorkerRiskFollowupCases(record.riskFollowupEvents)) {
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
