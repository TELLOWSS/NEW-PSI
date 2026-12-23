import type { WorkerRecord } from '../types';
import type { Verdict } from './psiPaperReview';
import { voiceQuestionNumber } from './workerVoiceReview';

export type AnalyticsVerificationFilter = 'all' | 'verified' | 'unverified';
export type RecordVerificationState = 'verified' | 'unverified';

const HAZARD_CODE_TO_RISK_LABEL: Record<string, string> = {
    fall: '추락 위험',
    'falling-object': '낙하물 위험',
    caught: '협착 위험',
    collision: '충돌 위험',
    electric: '감전 위험',
    fire: '화재 위험',
    collapse: '붕괴 위험',
    'slip-trip': '전도/미끄러짐',
    cut: '절단/베임',
};

const HAZARD_CODE_TO_KEYWORD: Record<string, string> = {
    fall: '추락',
    'falling-object': '낙하',
    caught: '끼임',
    collision: '충돌',
    electric: '감전',
    fire: '화재',
    collapse: '붕괴',
    'slip-trip': '전도',
    cut: '절단',
};

export function isReviewRejected(record:WorkerRecord) {
    return record.reviewStatus==='REJECTED' || record.approvalState==='REJECTED';
}

export function resolveRecordVerificationState(
    record: WorkerRecord,
    paperDecisions?: Record<string, Verdict>,
    paperKeyByRecordId?: Record<string, string>,
): RecordVerificationState {
    if (isReviewRejected(record)) return 'unverified';
    const paperKey = paperKeyByRecordId?.[record.id];
    const localVerdict = paperKey ? paperDecisions?.[paperKey] : undefined;
    if (localVerdict === 'ok') return 'verified';
    if (localVerdict === 'flag' || localVerdict === 'hold') return 'unverified';

    // A second AI pass or an automatic quality flag is not a human decision.
    if (record.approvalState === 'PENDING' || record.approvalState === 'REQUIRED'
        || record.reviewStatus === 'PENDING'
        || record.approvalStatus === 'PENDING') return 'unverified';
    return record.reviewStatus === 'APPROVED' || record.approvalStatus === 'APPROVED'
        ? 'verified' : 'unverified';
}

function getCorrectionFreshness(record: WorkerRecord): { count: number; latestTs: number } {
    const history = Array.isArray(record.correctionHistory) ? record.correctionHistory : [];
    let latestTs = 0;
    for (const entry of history) {
        const parsed = Date.parse(String(entry?.timestamp || ''));
        if (Number.isFinite(parsed) && parsed > latestTs) latestTs = parsed;
    }
    return { count: history.length, latestTs };
}

export function mergeAnalyticsWorkerRecords(
    savedRecords: WorkerRecord[],
    workspaceRecords: WorkerRecord[],
): WorkerRecord[] {
    if (!workspaceRecords.length) return savedRecords;
    const workspaceById = new Map<string, WorkerRecord>();
    const merged = new Map<string, WorkerRecord>();
    for (const record of workspaceRecords) {
        if (record?.id) {
            workspaceById.set(record.id, record);
            merged.set(record.id, record);
        }
    }
    // Saved PSI records stay authoritative unless the local workspace has strictly newer inline corrections.
    for (const record of savedRecords) {
        if (!record?.id) continue;
        const existingWorkspace = workspaceById.get(record.id);
        if (existingWorkspace) {
            const wsFresh = getCorrectionFreshness(existingWorkspace);
            const savedFresh = getCorrectionFreshness(record);
            if (wsFresh.count > savedFresh.count || (wsFresh.latestTs > savedFresh.latestTs && wsFresh.count > 0)) {
                merged.set(record.id, {
                    ...record,
                    name: existingWorkspace.name,
                    jobField: existingWorkspace.jobField,
                    nationality: existingWorkspace.nationality,
                    date: existingWorkspace.date,
                    handwrittenAnswers: existingWorkspace.handwrittenAnswers,
                    pendingStructuredQuestions: existingWorkspace.pendingStructuredQuestions,
                    correctionHistory: existingWorkspace.correctionHistory,
                });
                continue;
            }
        }
        merged.set(record.id, record);
    }
    return Array.from(merged.values());
}

export function summarizeVerificationScope(
    records: WorkerRecord[],
    paperDecisions?: Record<string, Verdict>,
    paperKeyByRecordId?: Record<string, string>,
    workspaceLinkedCount = 0,
): { total: number; verified: number; unverified: number; workspaceLinked: number } {
    let verified = 0;
    let unverified = 0;
    for (const record of records) {
        if (resolveRecordVerificationState(record, paperDecisions, paperKeyByRecordId) === 'verified') {
            verified += 1;
        } else {
            unverified += 1;
        }
    }
    return { total: records.length, verified, unverified, workspaceLinked: workspaceLinkedCount };
}

export function extractStandardHazardKeywords(record: WorkerRecord): string[] {
    const meta = record.psiBigDataMeta as Record<string, unknown> | undefined;
    const rawHazards = Array.isArray(meta?.standardHazards) ? meta.standardHazards : [];
    const keywords: string[] = [];
    for (const code of rawHazards) {
        const kw = HAZARD_CODE_TO_KEYWORD[String(code).trim().toLowerCase()];
        if (kw && !keywords.includes(kw)) keywords.push(kw);
    }
    return keywords;
}

export function inferStandardHazardRiskLabel(record: WorkerRecord): string | null {
    const meta = record.psiBigDataMeta as Record<string, unknown> | undefined;
    const rawHazards = Array.isArray(meta?.standardHazards) ? meta.standardHazards : [];
    for (const code of rawHazards) {
        const label = HAZARD_CODE_TO_RISK_LABEL[String(code).trim().toLowerCase()];
        if (label) return label;
    }

    const q2 = (record.handwrittenAnswers || [])
        .filter((a) => voiceQuestionNumber(a.questionNumber) === 2)
        .map((a) => `${a.koreanTranslation || ''} ${a.answerText || ''}`)
        .join(' ');
    const combined = `${q2} ${record.koreanTranslation || ''} ${record.fullText || ''}`.trim();
    if (!combined) return null;
    if (/추락|떨어|개구부|단부|고소/.test(combined)) return '추락 위험';
    if (/협착|끼임|말림|절단/.test(combined)) return '협착 위험';
    if (/감전|누전|전기|피복|접지/.test(combined)) return '감전 위험';
    if (/화재|용접|불티|폭발|흡연/.test(combined)) return '화재 위험';
    if (/낙하|비래|떨어지/.test(combined)) return '낙하물 위험';
    if (/충돌|부딪|차량|장비/.test(combined)) return '충돌 위험';
    if (/붕괴|무너|도괴|전도/.test(combined)) return '붕괴 위험';
    if (/미끄러|넘어/.test(combined)) return '전도/미끄러짐';
    return null;
}

export function filterRecordsByVerificationScope(
    records: WorkerRecord[],
    filter: AnalyticsVerificationFilter,
    paperDecisions?: Record<string, Verdict>,
    paperKeyByRecordId?: Record<string, string>,
): WorkerRecord[] {
    if (filter === 'all') return records;
    return records.filter(
        (record) => resolveRecordVerificationState(record, paperDecisions, paperKeyByRecordId) === filter,
    );
}
