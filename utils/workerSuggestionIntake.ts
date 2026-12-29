import type { WorkerRecord } from '../types';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import { escapeSpreadsheetCsvCell } from './spreadsheetCsv';

export const WORKER_SUGGESTION_LEDGER_STORAGE_KEY = 'psi_worker_suggestion_ledger_v1';

export type WorkerSuggestionCategory =
    | '시설·가설 보강'
    | '장비·신호·통제'
    | '보호구·자재 지급'
    | '작업환경·정리정돈'
    | '현장 소통·제도'
    | '일반 안전 의견';

export type WorkerSuggestionStatus =
    | 'received'
    | 'reviewing'
    | 'applied'
    | 'replied'
    | 'declined';

export const WORKER_SUGGESTION_STATUS_OPTIONS: readonly { value: WorkerSuggestionStatus; label: string }[] = [
    { value: 'received', label: '청취 접수' },
    { value: 'reviewing', label: '검토 중' },
    { value: 'applied', label: '채택·조치 완료' },
    { value: 'replied', label: '회신·고지 완료' },
    { value: 'declined', label: '보류·개인 다짐' },
];

export const WORKER_SUGGESTION_STATUS_LABELS: Record<WorkerSuggestionStatus, string> = {
    received: '청취 접수',
    reviewing: '검토 중',
    applied: '채택·조치 완료',
    replied: '회신·고지 완료',
    declined: '보류·개인 다짐',
};

export const WORKER_SUGGESTION_CATEGORIES: readonly WorkerSuggestionCategory[] = [
    '시설·가설 보강',
    '장비·신호·통제',
    '보호구·자재 지급',
    '작업환경·정리정돈',
    '현장 소통·제도',
    '일반 안전 의견',
];

export interface WorkerSuggestionLedgerEntry {
    recordId: string;
    status: WorkerSuggestionStatus;
    owner: string;
    replyNote: string;
    categoryOverride?: WorkerSuggestionCategory;
    updatedAt: string;
}

export type WorkerSuggestionLedgerMap = Record<string, WorkerSuggestionLedgerEntry>;

export interface WorkerOpinionIntakeMeta {
    kind?: 'proposal' | 'personal' | 'none';
    isProposal?: boolean;
    summary?: string;
    category?: string;
    urgency?: 'immediate' | 'normal';
    clusterKey?: string;
    method?: 'ai_precomputed';
}

export interface WorkerSuggestionItem {
    recordId: string;
    workerName: string;
    trade: string;
    nationality: string;
    languageCode: string;
    date: string;
    month: string;
    siteName: string;
    generation: '1차' | '2차' | '3차' | '기타';
    sourceLabel: string;
    opinionText: string;
    originalText: string;
    personalActionText: string;
    category: WorkerSuggestionCategory;
    status: WorkerSuggestionStatus;
    urgency: 'immediate' | 'normal';
    clusterKey: string;
    owner: string;
    replyNote: string;
    updatedAt: string;
    matchBasis: 'ai_precomputed' | 'structured_q4' | 'legacy_text';
}

export interface SuggestionGroupStat {
    label: string;
    total: number;
    completed: number;
    pending: number;
}

export interface SuggestionClusterStat {
    clusterKey: string;
    label: string;
    total: number;
    immediateCount: number;
    completedCount: number;
    trades: string[];
}

export interface WorkerSuggestionAnalytics {
    submittedTotal: number;
    opinionTotal: number;
    aiPrecomputedCount: number;
    legacyKeywordCount: number;
    personalOnlyTotal: number;
    excludedNoneTotal: number;
    immediateTotal: number;
    pendingTotal: number;
    appliedOrRepliedTotal: number;
    repliedTotal: number;
    declinedTotal: number;
    actionRate: number;
    byCategory: SuggestionGroupStat[];
    byTrade: SuggestionGroupStat[];
    byGeneration: SuggestionGroupStat[];
    clusters: SuggestionClusterStat[];
    items: WorkerSuggestionItem[];
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

const FALSE_NONE_REQUEST_RE = /^(없음|없습니다|해당\s*없음|특이\s*사항\s*없음|별도\s*없음|관리자\s*도움\s*필요\s*없음|도움\s*필요\s*없음|필요\s*없음|không\s*có|khong\s*co|မရှိပါ|tidak\s*perlu|tidak\s*ada|ok|안전|주의|조심|안전에\s*주의|an\s*toàn|an\s*toan|chú\s*ý|cẩn\s*thận|none|n\/a|-|\.)+$/i;

const LEGACY_REQUEST_TRIGGER_RE = /(요청|건의|제안|부탁|바랍니다|해주세요|해\s*주|해주면|지원|지급|교체|보급|배치|설치|보강|수리|보수|점검\s*요청|출입\s*통제|하부\s*통제|통제\s*필요|조명|투광등|환기|살수|제설|방한|보온|휴게|통역|번역\s*지원|교육\s*요청|부족|고장|노후|파손|불편|개선\s*필요|도움\s*필요|필요합|필요해|필요함|추가\s*설치|마련)/;

const CATEGORY_RULES: readonly [WorkerSuggestionCategory, RegExp][] = [
    ['시설·가설 보강', /(난간|개구부|발판|비계|동바리|시스템|거푸집|갱폼|알폼|사다리|통로|계단|방호|덮개|울타리|지지대|고정|수리|보강|설치)/],
    ['장비·신호·통제', /(신호수|유도원|레미콘|차량|장비|크레인|리프트|호이스트|펌프카|지게차|줄걸이|인양|동선|통제|차단|배치|회전\s*반경)/],
    ['보호구·자재 지급', /(지급|교체|보급|안전대|안전모|안전화|안전고리|고무장갑|장갑|마스크|방진|보호구|자재|공구|부족|노후|파손|고장)/],
    ['작업환경·정리정돈', /(조명|어두|투광등|환기|분진|먼지|소음|살수|물기|결빙|눈|제설|빙판|미끄럼|정리|정돈|청소|보온|방한|폭염|온열|더위|추위)/],
    ['현장 소통·제도', /(교육|통역|번역|언어|소통|휴게|휴식|식수|간담회|안내|시간|지원|도움|건의|제안|확인|점검|관리자|반장)/],
];

function stripRequestPrefix(raw: string): string {
    return raw.replace(/^(요청|건의|현장\s*요청|개선\s*요청)\s*[:：]\s*/i, '').trim();
}

export function isSubstantiveWorkerOpinion(text?: unknown): boolean {
    const clean = stripRequestPrefix(str(text));
    return Boolean(clean && !FALSE_NONE_REQUEST_RE.test(clean));
}

export function classifyWorkerSuggestionCategory(text: string): WorkerSuggestionCategory {
    for (const [category, pattern] of CATEGORY_RULES) {
        if (pattern.test(text)) return category;
    }
    return '일반 안전 의견';
}

function resolveGeneration(record: WorkerRecord): WorkerSuggestionItem['generation'] {
    const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
    const code = str(meta.formCode || record.ocrDocumentValidation?.formCode || record.ra02Metadata?.formCode).toUpperCase();
    if (code === 'PSI-RA-02') return '3차';
    if (code === 'PSI-RA-01' || code === 'V2.1' || code === 'V2.2') return '2차';
    if (code === 'FORM-1') return '1차';
    return '기타';
}

export function readWorkerSuggestionLedgerMap(): WorkerSuggestionLedgerMap {
    if (typeof window === 'undefined') return {};
    try {
        const raw = window.localStorage.getItem(WORKER_SUGGESTION_LEDGER_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return parsed as WorkerSuggestionLedgerMap;
    } catch {
        return {};
    }
}

export function writeWorkerSuggestionLedgerMap(map: WorkerSuggestionLedgerMap): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(WORKER_SUGGESTION_LEDGER_STORAGE_KEY, JSON.stringify(map));
    } catch {
        // Ignore storage quota errors cleanly
    }
}

function pushGroupStat(map: Map<string, SuggestionGroupStat>, label: string, status: WorkerSuggestionStatus): void {
    const prev = map.get(label) || { label, total: 0, completed: 0, pending: 0 };
    prev.total += 1;
    if (status === 'applied' || status === 'replied') prev.completed += 1;
    else if (status === 'received' || status === 'reviewing') prev.pending += 1;
    map.set(label, prev);
}

export function buildWorkerSuggestionAnalytics(
    allRecords: readonly WorkerRecord[],
    ledgerMap: WorkerSuggestionLedgerMap = {},
): WorkerSuggestionAnalytics {
    const uniqueMap = new Map<string, WorkerRecord>();
    for (const r of allRecords) {
        if (r?.id && !uniqueMap.has(r.id)) uniqueMap.set(r.id, r);
    }

    const items: WorkerSuggestionItem[] = [];
    const categoryMap = new Map<string, SuggestionGroupStat>();
    const tradeMap = new Map<string, SuggestionGroupStat>();
    const generationMap = new Map<string, SuggestionGroupStat>();
    const clusterMap = new Map<string, { total: number; immediateCount: number; completedCount: number; trades: Set<string> }>();

    let submittedTotal = 0;
    let aiPrecomputedCount = 0;
    let legacyKeywordCount = 0;
    let personalOnlyTotal = 0;
    let excludedNoneTotal = 0;

    for (const record of uniqueMap.values()) {
        if (isNonSubmittedRecord(record)) continue;
        const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
        if (str(meta.submissionCompleteness) === 'full_blank') continue;
        submittedTotal += 1;

        const generation = resolveGeneration(record);
        const ra = record.ra02Metadata;
        const answers = Array.isArray(record.handwrittenAnswers) ? record.handwrittenAnswers : [];

        const rawExplicitReq = str(ra?.q4SiteRequest) || str(meta.siteImprovementRequest);
        const rawPersonal = str(ra?.q4PersonalAction);
        const q4Row = answers.find((a) => String(a?.questionNumber ?? '').match(/[1-5]/)?.[0] === '4');
        const q5Row = answers.find((a) => String(a?.questionNumber ?? '').match(/[1-5]/)?.[0] === '5');

        const aiIntake = meta.workerOpinionIntake && typeof meta.workerOpinionIntake === 'object'
            ? (meta.workerOpinionIntake as WorkerOpinionIntakeMeta)
            : null;
        const aiKind = aiIntake
            ? (aiIntake.kind === 'proposal' || aiIntake.kind === 'personal' || aiIntake.kind === 'none'
                ? aiIntake.kind
                : (aiIntake.isProposal === true ? 'proposal' : (aiIntake.isProposal === false ? 'none' : '')))
            : '';

        let opinionText = '';
        let originalText = '';
        let sourceLabel = '';
        let matchBasis: WorkerSuggestionItem['matchBasis'] | null = null;
        let aiCategory = '';
        let urgency: 'immediate' | 'normal' = 'normal';
        let clusterKey = '';

        if (aiIntake && aiKind) {
            if (aiKind === 'proposal') {
                const candidateText = stripRequestPrefix(str(aiIntake.summary) || rawExplicitReq || str(q4Row?.koreanTranslation) || str(q5Row?.koreanTranslation));
                if (candidateText && !FALSE_NONE_REQUEST_RE.test(candidateText)) {
                    opinionText = candidateText;
                    originalText = str(q4Row?.answerText) || str(q5Row?.answerText) || rawExplicitReq || candidateText;
                    sourceLabel = `${generation} AI 문맥 판별`;
                    matchBasis = 'ai_precomputed';
                    aiCategory = str(aiIntake.category);
                    urgency = aiIntake.urgency === 'immediate' ? 'immediate' : 'normal';
                    clusterKey = str(aiIntake.clusterKey).replace(/\s+/g, '_');
                    aiPrecomputedCount += 1;
                } else {
                    excludedNoneTotal += 1;
                }
            } else if (aiKind === 'personal') {
                personalOnlyTotal += 1;
                continue;
            } else {
                excludedNoneTotal += 1;
                continue;
            }
        } else if (rawExplicitReq) {
            if (isSubstantiveWorkerOpinion(rawExplicitReq)) {
                opinionText = stripRequestPrefix(rawExplicitReq);
                originalText = str(q4Row?.answerText) || opinionText;
                sourceLabel = generation === '3차' ? '3차 4번 현장 요청' : '구조화 개선 요청';
                matchBasis = 'structured_q4';
            } else {
                excludedNoneTotal += 1;
            }
        } else if (generation !== '3차') {
            // Check 1st/2nd-gen Q4 & Q5 text for clear site-improvement requests (excluding personal pledges).
            const candidates: Array<{ label: string; ko: string; orig: string }> = [
                { label: `${generation} 4번 의견`, ko: str(q4Row?.koreanTranslation) || str(q4Row?.answerText), orig: str(q4Row?.answerText) },
                { label: `${generation} 5번 의견`, ko: str(q5Row?.koreanTranslation) || str(q5Row?.answerText), orig: str(q5Row?.answerText) },
            ];
            for (const c of candidates) {
                if (!c.ko) continue;
                if (FALSE_NONE_REQUEST_RE.test(stripRequestPrefix(c.ko))) {
                    excludedNoneTotal += 1;
                    continue;
                }
                if (LEGACY_REQUEST_TRIGGER_RE.test(c.ko)) {
                    opinionText = stripRequestPrefix(c.ko);
                    originalText = c.orig || opinionText;
                    sourceLabel = c.label;
                    matchBasis = 'legacy_text';
                    legacyKeywordCount += 1;
                    break;
                }
            }
        } else if (q4Row && str(q4Row.koreanTranslation || q4Row.answerText)) {
            const q4Fallback = str(q4Row.koreanTranslation || q4Row.answerText);
            if (FALSE_NONE_REQUEST_RE.test(stripRequestPrefix(q4Fallback))) {
                excludedNoneTotal += 1;
            }
        }

        if (!opinionText || !matchBasis) {
            if (
                rawPersonal
                || str(q4Row?.koreanTranslation || q4Row?.answerText)
                || str(q5Row?.koreanTranslation || q5Row?.answerText)
            ) {
                personalOnlyTotal += 1;
            }
            continue;
        }

        const ledger = ledgerMap[record.id];
        const status: WorkerSuggestionStatus = ledger?.status && WORKER_SUGGESTION_STATUS_LABELS[ledger.status]
            ? ledger.status
            : 'received';
        const category: WorkerSuggestionCategory = ledger?.categoryOverride
            && WORKER_SUGGESTION_CATEGORIES.includes(ledger.categoryOverride)
            ? ledger.categoryOverride
            : (WORKER_SUGGESTION_CATEGORIES.includes(aiCategory as WorkerSuggestionCategory)
                ? (aiCategory as WorkerSuggestionCategory)
                : classifyWorkerSuggestionCategory(opinionText));

        const date = str(record.date) || '미확인';
        const month = /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : '미확인';
        const trade = str(record.jobField) || '미확인';
        const item: WorkerSuggestionItem = {
            recordId: record.id,
            workerName: str(record.name) || '성명 미확인',
            trade,
            nationality: str(record.nationality) || '미확인',
            languageCode: str(meta.languageCode || record.language) || 'UNKNOWN',
            date,
            month,
            siteName: str(meta.siteName || record.siteId) || '현장 미지정',
            generation,
            sourceLabel,
            opinionText,
            originalText,
            personalActionText: rawPersonal,
            category,
            status,
            urgency,
            clusterKey,
            owner: str(ledger?.owner),
            replyNote: str(ledger?.replyNote),
            updatedAt: str(ledger?.updatedAt),
            matchBasis,
        };
        items.push(item);

        pushGroupStat(categoryMap, category, status);
        pushGroupStat(tradeMap, trade, status);
        pushGroupStat(generationMap, generation, status);
        if (clusterKey) {
            const cl = clusterMap.get(clusterKey) || { total: 0, immediateCount: 0, completedCount: 0, trades: new Set<string>() };
            cl.total += 1;
            if (urgency === 'immediate') cl.immediateCount += 1;
            if (status === 'applied' || status === 'replied') cl.completedCount += 1;
            cl.trades.add(trade);
            clusterMap.set(clusterKey, cl);
        }
    }

    items.sort((a, b) => {
        const statusRank: Record<WorkerSuggestionStatus, number> = {
            received: 0,
            reviewing: 1,
            applied: 2,
            replied: 3,
            declined: 4,
        };
        const urgencyRank = (u: 'immediate' | 'normal') => (u === 'immediate' ? 0 : 1);
        return statusRank[a.status] - statusRank[b.status]
            || urgencyRank(a.urgency) - urgencyRank(b.urgency)
            || b.date.localeCompare(a.date);
    });

    const opinionTotal = items.length;
    const immediateTotal = items.filter((i) => i.urgency === 'immediate').length;
    const pendingTotal = items.filter((i) => i.status === 'received' || i.status === 'reviewing').length;
    const appliedOrRepliedTotal = items.filter((i) => i.status === 'applied' || i.status === 'replied').length;
    const repliedTotal = items.filter((i) => i.status === 'replied').length;
    const declinedTotal = items.filter((i) => i.status === 'declined').length;
    const activeTarget = opinionTotal - declinedTotal;
    const actionRate = activeTarget > 0 ? Number(((appliedOrRepliedTotal / activeTarget) * 100).toFixed(1)) : 0;

    const sortGroups = (m: Map<string, SuggestionGroupStat>) =>
        Array.from(m.values()).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'ko'));

    const clusters: SuggestionClusterStat[] = Array.from(clusterMap.entries())
        .map(([key, val]) => ({
            clusterKey: key,
            label: key.replace(/_/g, ' '),
            total: val.total,
            immediateCount: val.immediateCount,
            completedCount: val.completedCount,
            trades: Array.from(val.trades).sort((a, b) => a.localeCompare(b, 'ko')),
        }))
        .sort((a, b) => b.total - a.total || b.immediateCount - a.immediateCount || a.label.localeCompare(b.label, 'ko'));

    return {
        submittedTotal,
        opinionTotal,
        aiPrecomputedCount,
        legacyKeywordCount,
        personalOnlyTotal,
        excludedNoneTotal,
        immediateTotal,
        pendingTotal,
        appliedOrRepliedTotal,
        repliedTotal,
        declinedTotal,
        actionRate,
        byCategory: sortGroups(categoryMap),
        byTrade: sortGroups(tradeMap),
        byGeneration: sortGroups(generationMap),
        clusters,
        items,
    };
}

export function buildWorkerSuggestionInternalCsv(analytics: WorkerSuggestionAnalytics): string {
    const headers = [
        '근거 법령',
        '작성일',
        '작성월',
        '현장',
        '세대',
        '성명',
        '공종',
        '국적',
        '작성언어',
        '추출 출처',
        '판별 방식',
        '긴급도',
        '반복 주제 묶음',
        '제안 유형',
        '근로자 의견 청취 내용',
        '원문',
        '개인 행동(분리)',
        '처리 상태',
        '담당자',
        '조치·회신 메모',
        '갱신 시각',
    ];
    const rows = analytics.items.map((item) => [
        '중대재해처벌법 시행령 제4조 제7호',
        item.date,
        item.month,
        item.siteName,
        item.generation,
        item.workerName,
        item.trade,
        item.nationality,
        item.languageCode,
        item.sourceLabel,
        item.matchBasis === 'ai_precomputed' ? 'AI 문맥 판별' : item.matchBasis === 'structured_q4' ? '3차 4번 요청' : '키워드 자동',
        item.urgency === 'immediate' ? '긴급 현장확인' : '일반 검토',
        item.clusterKey ? item.clusterKey.replace(/_/g, ' ') : '',
        item.category,
        item.opinionText,
        item.originalText,
        item.personalActionText,
        WORKER_SUGGESTION_STATUS_LABELS[item.status],
        item.owner,
        item.replyNote,
        item.updatedAt,
    ]);
    return `\uFEFF${[headers, ...rows].map((row) => row.map(escapeSpreadsheetCsvCell).join(',')).join('\r\n')}\r\n`;
}

export function buildWorkerSuggestionDeidentifiedCsv(analytics: WorkerSuggestionAnalytics, filtered=false): string {
    const headers = ['구분', '항목', '의견 건수', '검토·접수 중', '조치·회신 완료', '비고'];
    const rows: unknown[][] = [
        filtered ? ['선택 범위','필터 일치 의견',analytics.opinionTotal,'','','의견이 있는 기록만 포함'] : ['전체 요약', '제출 기록지 총수', analytics.submittedTotal, '', '', '미제출·전체백지 제외'],
        [filtered?'선택 범위':'전체 요약', '근로자 의견 청취 합계', analytics.opinionTotal, analytics.pendingTotal, analytics.appliedOrRepliedTotal, `조치·회신 완료율 ${analytics.actionRate}%`],
        ...(filtered?[]:[['전체 요약', '개인 실천 다짐 분리', analytics.personalOnlyTotal, '', '', '현장 제안 집계와 분리'],
        ['전체 요약', '없음·불필요 등 제외', analytics.excludedNoneTotal, '', '', '실질 의견 아님']]),
        ...analytics.byCategory.map((g) => ['유형별', g.label, g.total, g.pending, g.completed, '비식별 집계']),
        ...analytics.byTrade.map((g) => ['공종별', g.label, g.total, g.pending, g.completed, '비식별 집계']),
        ...analytics.byGeneration.map((g) => ['세대별', g.label, g.total, g.pending, g.completed, '비식별 집계']),
        ...analytics.clusters.map((c) => ['반복 공통 주제', c.label, c.total, c.total - c.completedCount, c.completedCount, `긴급 ${c.immediateCount}건 · ${c.trades.join('/')}`]),
    ];
    return `\uFEFF${[headers, ...rows].map((row) => row.map(escapeSpreadsheetCsvCell).join(',')).join('\r\n')}\r\n`;
}
