import type { PsiRa02Q2HazardKey, WorkerRecord } from '../types';
import { PSI_RA_02_Q2_OPTIONS, summarizePsiRa02Rounds } from './psiRa02V22';

export const V22_EDU_FEEDBACK_STORAGE_KEY = 'psi_v22_edu_feedback_v1' as const;
export const V22_EDU_FEEDBACK_UPDATED_EVENT = 'psi:v22-edu-feedback-updated' as const;

export interface V22EducationFeedbackItem {
    id: string;
    jobField: string;
    workLocation: string;
    hazardSummary: string;
    actionSummary: string;
    replyDelivered: boolean;
    sourceCount: number;
}

export interface V22EducationFeedbackPayload {
    id: string;
    createdAt: string;
    opinionCount: number;
    confirmedIncidentCount: number;
    actionCount: number;
    nativeReplyCount: number;
    items: V22EducationFeedbackItem[];
    coreMessageSnippet: string;
}

const Q2_LABEL_BY_KEY: Record<PsiRa02Q2HazardKey, string> = PSI_RA_02_Q2_OPTIONS.reduce(
    (acc, item) => {
        acc[item.key] = item.labelKo;
        return acc;
    },
    {} as Record<PsiRa02Q2HazardKey, string>,
);

const cleanText = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim();

/**
 * 개인 식별 정보(성명·대필자명·서명 흔적)가 우발적으로 문장에 포함되지 않도록 마스킹합니다.
 */
const redactWorkerIdentifiers = (rawText: string, record: WorkerRecord): string => {
    let sanitized = cleanText(rawText);
    if (!sanitized) return '';
    const candidateNames = [cleanText(record.name), cleanText(record.ra02Metadata?.proxyWriterName)].filter(
        (token) => token.length >= 2,
    );
    for (const token of candidateNames) {
        sanitized = sanitized.split(token).join('[현장 근로자]');
    }
    return sanitized;
};

const resolveHazardSummary = (record: WorkerRecord): string => {
    const selected = (record.ra02Metadata?.q2SelectedHazards || [])
        .filter((key) => key !== 'none' && key !== 'unknown')
        .map((key) => Q2_LABEL_BY_KEY[key] || key);
    if (selected.length > 0) return selected.slice(0, 2).join(' · ');
    const task = redactWorkerIdentifiers(record.ra02Metadata?.q1WorkTask || '', record);
    if (task) return task;
    return '현장 위험요인 확인';
};

const resolveActionSummary = (record: WorkerRecord): string => {
    const resolvedFollowups = (record.riskFollowupEvents || [])
        .filter((event) => cleanText(event.actionDetail).length > 0)
        .sort((a, b) => cleanText(b.timestamp).localeCompare(cleanText(a.timestamp)));
    if (resolvedFollowups.length > 0) {
        return redactWorkerIdentifiers(resolvedFollowups[0].actionDetail, record);
    }
    const q4Request = redactWorkerIdentifiers(record.ra02Metadata?.q4SiteRequest || '', record);
    if (q4Request) return q4Request;
    const q4Personal = redactWorkerIdentifiers(record.ra02Metadata?.q4PersonalAction || '', record);
    if (q4Personal) return q4Personal;
    return '현장 점검 및 안전조치 이행 확인';
};

/**
 * PSI-RA-02 V2.2 기록에서 성명·서명 등 개인정보를 완전히 제거한 익명 조치·회신 요약을 추출합니다.
 */
export function extractAnonymizedV22Feedback(records: readonly WorkerRecord[]): V22EducationFeedbackPayload {
    const roundSummary = summarizePsiRa02Rounds(records);
    const grouped = new Map<string, V22EducationFeedbackItem>();

    for (const record of records) {
        const hasFollowup = (record.riskFollowupEvents || []).length > 0;
        const hasReply = (record.workerVoiceEvents || []).some(
            (event) => event.kind === 'reply' && (event.state === 'delivered' || event.state === 'confirmed'),
        );
        const hasRa02Actionable =
            Boolean(record.ra02Metadata?.q2SelectedHazards?.some((k) => k !== 'none' && k !== 'unknown')) ||
            Boolean(cleanText(record.ra02Metadata?.q4SiteRequest)) ||
            Boolean(cleanText(record.ra02Metadata?.q4PersonalAction));

        if (!hasFollowup && !hasReply && !hasRa02Actionable) continue;

        const jobField = redactWorkerIdentifiers(record.jobField || '전체 공종', record) || '전체 공종';
        const workLocation =
            redactWorkerIdentifiers(record.ra02Metadata?.q1WorkLocation || '', record) || '현장 공통 구역';
        const hazardSummary = resolveHazardSummary(record);
        const actionSummary = resolveActionSummary(record);
        const key = `${jobField}::${hazardSummary}::${actionSummary}`;

        const existing = grouped.get(key);
        if (existing) {
            existing.sourceCount += 1;
            existing.replyDelivered = existing.replyDelivered || hasReply;
        } else {
            grouped.set(key, {
                id: `v22-fb-${grouped.size + 1}`,
                jobField,
                workLocation,
                hazardSummary,
                actionSummary,
                replyDelivered: hasReply,
                sourceCount: 1,
            });
        }
    }

    const items = Array.from(grouped.values())
        .sort((a, b) => Number(b.replyDelivered) - Number(a.replyDelivered) || b.sourceCount - a.sourceCount)
        .slice(0, 6);

    const lead = items[0];
    const coreMessageSnippet = lead
        ? `[이전 회차 확인·조치 회신] ${lead.hazardSummary}(${lead.sourceCount}건) → ${lead.actionSummary}` +
          (roundSummary.nativeReplyCount > 0
              ? ` / 모국어 회신 ${roundSummary.nativeReplyCount}건 전달 완료`
              : '')
        : `[이전 회차 확인·조치 회신] 의견 ${roundSummary.opinionCount}건 · 현장 조치 ${roundSummary.actionCount}건 · 모국어 전달 ${roundSummary.nativeReplyCount}건`;

    return {
        id: `v22-feedback-${Date.now()}`,
        createdAt: new Date().toISOString(),
        opinionCount: roundSummary.opinionCount,
        confirmedIncidentCount: roundSummary.confirmedIncidentCount,
        actionCount: roundSummary.actionCount,
        nativeReplyCount: roundSummary.nativeReplyCount,
        items,
        coreMessageSnippet,
    };
}

export function publishV22FeedbackToEducation(records: readonly WorkerRecord[]): V22EducationFeedbackPayload {
    const payload = extractAnonymizedV22Feedback(records);
    if (typeof window !== 'undefined') {
        try {
            window.localStorage.setItem(V22_EDU_FEEDBACK_STORAGE_KEY, JSON.stringify(payload));
            window.dispatchEvent(new CustomEvent(V22_EDU_FEEDBACK_UPDATED_EVENT, { detail: payload }));
        } catch {
            // Ignore storage quota errors
        }
    }
    return payload;
}

export function readV22EducationFeedback(): V22EducationFeedbackPayload | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.localStorage.getItem(V22_EDU_FEEDBACK_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        const candidate = parsed as Partial<V22EducationFeedbackPayload>;
        if (!Array.isArray(candidate.items) || typeof candidate.coreMessageSnippet !== 'string') return null;
        return candidate as V22EducationFeedbackPayload;
    } catch {
        return null;
    }
}

export function clearV22EducationFeedback(): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.removeItem(V22_EDU_FEEDBACK_STORAGE_KEY);
    } catch {
        // Ignore storage errors
    }
}
