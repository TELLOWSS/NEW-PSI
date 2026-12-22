import type { WorkerRecord } from '../types';
import { escapeSpreadsheetCsvCell } from './spreadsheetCsv';

export const NON_SUBMISSION_GUIDANCE_STORAGE_KEY = 'psi_non_submission_guidance_v1';

export interface NonSubmissionGuidanceEntry {
    recordId: string;
    workerKey: string;
    workerName: string;
    trade: string;
    nationality: string;
    month: string;
    date: string;
    siteName: string;
    guidedAt: string;
    guidedBy: string;
    note: string;
}

export type NonSubmissionGuidanceMap = Record<string, NonSubmissionGuidanceEntry>;

export interface TradeParticipationSummary {
    trade: string;
    rosterTotal: number;
    submitted: number;
    notSubmitted: number;
    guided: number;
    participationRate: number;
}

export interface RepeatNonSubmitterAlert {
    workerKey: string;
    workerName: string;
    trade: string;
    nationality: string;
    missCount: number;
    months: string[];
    unguidedCount: number;
}

export interface NonSubmissionAnalytics {
    rosterTotal: number;
    submittedTotal: number;
    notSubmittedTotal: number;
    guidedTotal: number;
    unguidedTotal: number;
    participationRate: number;
    guidanceRate: number;
    nonSubmittedRecords: WorkerRecord[];
    byTrade: TradeParticipationSummary[];
    repeatAlerts: RepeatNonSubmitterAlert[];
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export function isNonSubmittedRecord(record: WorkerRecord): boolean {
    const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
    return meta.submitted === false || str(record.id).startsWith('raw-psi-nonsub-') || meta.rosterMatchStatus === 'not_submitted' || meta.submissionCompleteness === 'not_submitted';
}

export function getNonSubmissionWorkerKey(record: WorkerRecord): string {
    const stable = str(record.worker_uuid) || str(record.workerUuid) || str(record.portableWorkerId);
    if (stable) return `uuid:${stable}`;
    const name = str(record.name).normalize('NFKC').toLowerCase().replace(/\s+/g, '');
    const trade = str(record.jobField).normalize('NFKC').toLowerCase().replace(/\s+/g, '');
    const nat = str(record.nationality).normalize('NFKC').toLowerCase().replace(/\s+/g, '');
    return `${name || record.id}::${trade || '미확인'}::${nat || '미확인'}`;
}

export function extractNonSubmittedRecords(records: readonly WorkerRecord[]): WorkerRecord[] {
    return records.filter(isNonSubmittedRecord);
}

export function readNonSubmissionGuidanceMap(): NonSubmissionGuidanceMap {
    if (typeof window === 'undefined') return {};
    try {
        const raw = window.localStorage.getItem(NON_SUBMISSION_GUIDANCE_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return parsed as NonSubmissionGuidanceMap;
    } catch {
        return {};
    }
}

export function writeNonSubmissionGuidanceMap(map: NonSubmissionGuidanceMap): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(NON_SUBMISSION_GUIDANCE_STORAGE_KEY, JSON.stringify(map));
    } catch {
        // Ignore storage quota failures
    }
}

export function buildNonSubmissionAnalytics(
    allRecords: readonly WorkerRecord[],
    guidanceMap: NonSubmissionGuidanceMap = {},
): NonSubmissionAnalytics {
    // Deduplicate by record ID so merged saved + workspace views count accurately.
    const uniqueMap = new Map<string, WorkerRecord>();
    for (const r of allRecords) {
        if (r?.id && !uniqueMap.has(r.id)) uniqueMap.set(r.id, r);
    }
    const unique = Array.from(uniqueMap.values());
    const nonSubmittedRecords: WorkerRecord[] = [];
    const tradeMap = new Map<string, { submitted: number; notSubmitted: number; guided: number }>();
    const repeatMap = new Map<string, {
        workerName: string;
        trade: string;
        nationality: string;
        months: Set<string>;
        missCount: number;
        unguidedCount: number;
    }>();

    let submittedTotal = 0;
    let guidedTotal = 0;

    for (const record of unique) {
        const trade = str(record.jobField) || '미확인';
        const bucket = tradeMap.get(trade) || { submitted: 0, notSubmitted: 0, guided: 0 };
        if (isNonSubmittedRecord(record)) {
            nonSubmittedRecords.push(record);
            bucket.notSubmitted += 1;
            const isGuided = Boolean(guidanceMap[record.id]);
            if (isGuided) {
                bucket.guided += 1;
                guidedTotal += 1;
            }
            const wk = getNonSubmissionWorkerKey(record);
            const month = str(record.date).slice(0, 7) || '미확인';
            const rep = repeatMap.get(wk) || {
                workerName: str(record.name) || '성명 미확인',
                trade,
                nationality: str(record.nationality) || '미확인',
                months: new Set<string>(),
                missCount: 0,
                unguidedCount: 0,
            };
            rep.missCount += 1;
            rep.months.add(month);
            if (!isGuided) rep.unguidedCount += 1;
            repeatMap.set(wk, rep);
        } else {
            submittedTotal += 1;
            bucket.submitted += 1;
        }
        tradeMap.set(trade, bucket);
    }

    const notSubmittedTotal = nonSubmittedRecords.length;
    const rosterTotal = submittedTotal + notSubmittedTotal;
    const participationRate = rosterTotal > 0 ? Math.round((submittedTotal / rosterTotal) * 1000) / 10 : 0;
    const guidanceRate = notSubmittedTotal > 0 ? Math.round((guidedTotal / notSubmittedTotal) * 1000) / 10 : 100;

    const byTrade: TradeParticipationSummary[] = Array.from(tradeMap.entries())
        .map(([trade, b]) => {
            const total = b.submitted + b.notSubmitted;
            return {
                trade,
                rosterTotal: total,
                submitted: b.submitted,
                notSubmitted: b.notSubmitted,
                guided: b.guided,
                participationRate: total > 0 ? Math.round((b.submitted / total) * 1000) / 10 : 0,
            };
        })
        .sort((a, b) => b.notSubmitted - a.notSubmitted || a.participationRate - b.participationRate);

    const repeatAlerts: RepeatNonSubmitterAlert[] = Array.from(repeatMap.entries())
        .filter(([, rep]) => rep.missCount >= 2)
        .map(([workerKey, rep]) => ({
            workerKey,
            workerName: rep.workerName,
            trade: rep.trade,
            nationality: rep.nationality,
            missCount: rep.missCount,
            months: Array.from(rep.months).sort(),
            unguidedCount: rep.unguidedCount,
        }))
        .sort((a, b) => b.missCount - a.missCount || b.unguidedCount - a.unguidedCount);

    nonSubmittedRecords.sort((a, b) => str(b.date).localeCompare(str(a.date)) || str(a.jobField).localeCompare(str(b.jobField), 'ko'));

    return {
        rosterTotal,
        submittedTotal,
        notSubmittedTotal,
        guidedTotal,
        unguidedTotal: notSubmittedTotal - guidedTotal,
        participationRate,
        guidanceRate,
        nonSubmittedRecords,
        byTrade,
        repeatAlerts,
    };
}

export function buildNonSubmissionCsv(
    analytics: NonSubmissionAnalytics,
    guidanceMap: NonSubmissionGuidanceMap,
): string {
    const header = ['작성일', '성명', '공종', '국적', '계도상태', '계도일시', '교육자', '비고'];
    const rows = analytics.nonSubmittedRecords.map((r) => {
        const g = guidanceMap[r.id];
        return [
            str(r.date),
            str(r.name) || '성명 미확인',
            str(r.jobField) || '미확인',
            str(r.nationality) || '미확인',
            g ? '계도 완료' : '미실시',
            g?.guidedAt ? g.guidedAt.slice(0, 16).replace('T', ' ') : '',
            g?.guidedBy || '',
            g?.note || '',
        ];
    });
    return '\uFEFF' + [header, ...rows].map((row) => row.map(escapeSpreadsheetCsvCell).join(',')).join('\r\n');
}
