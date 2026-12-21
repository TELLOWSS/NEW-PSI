/**
 * pages/SafetyBehaviorManagement.tsx
 *
 * 현장 불안전행동 관찰 기록 + 코칭 조치 등록 + 무결성 자동 판정 대시보드
 *
 * 핵심 UX 원칙:
 * - 프리셋 버튼 원터치 선택 (타이핑 최소화)
 * - 다중 근로자 체크박스 → 일괄 등록
 * - 트래픽라이트(🟢🟡🔴) 뱃지로 무결성 상태 시각화
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { postAdminJson } from '../utils/adminApiClient';
import { BRAND_STATUS_LABELS, TRAFFIC_LIGHT_BRAND_LABELS } from '../utils/brandLabels';
import type { WorkerRecord } from '../types';
import { InterpretationCardGrid, type InterpretationCardItem } from '../components/shared/InterpretationCardGrid';
import { NoticeCallout } from '../components/shared/NoticeCallout';
import { SummaryMetricGrid } from '../components/shared/SummaryMetricGrid';
import { BRAND_TONE } from '../utils/brandToneTokens';
import { emitPsiToast } from '../utils/psiToast';
import { getWorkerIdentityKey as getStableWorkerIdentityKey } from '../utils/workerIdentity';
import {
    appendLocalSafetyObservations,
    extractClosureLoopCounts,
    normalizeCoachingActionType,
    resolveServerWorkerUuid,
} from '../utils/safetyClosureLoopHelper';

// -----------------------------------------------------------------------
// 상수 / 프리셋 목록 (API와 동기화)
// -----------------------------------------------------------------------
const UNSAFE_BEHAVIOR_PRESETS = [
    '안전대 미체결',
    '개구부 접근',
    '보호구 미착용',
    '안전모 미착용',
    '작업발판 미설치',
    '추락방호망 미설치',
    '정리정돈 불량',
    '무단 작업구역 진입',
    '전기 안전수칙 위반',
    '화기 취급 부주의',
    '중장비 작업반경 내 접근',
    '안전통로 미확보',
    '기타',
] as const;

const SEVERITY_PRESETS = [
    { value: '낮음', label: '낮음', color: 'bg-blue-100 text-blue-700 border-blue-200' },
    { value: '보통', label: '보통', color: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
    { value: '높음', label: '높음', color: 'bg-orange-100 text-orange-700 border-orange-200' },
    { value: '즉시조치', label: '즉시조치', color: 'bg-red-100 text-red-700 border-red-200' },
] as const;

const isManagementRole = (field: string) => /관리|팀장|부장|과장|기사|공무|소장/.test(field);

const getWorkerIdentityKey = (record: WorkerRecord): string => {
    return String(
        record.worker_uuid
        || record.workerUuid
        || record.employeeId
        || record.qrId
        || `${record.name || 'unknown'}::${record.teamLeader || '미지정'}::${record.jobField || '미분류'}`,
    ).trim();
};

const inferHarnessWorkflowState = (record: Partial<WorkerRecord>): string => {
    if (record.workflowState) return record.workflowState;
    if (record.secondPassStatus === 'IN_PROGRESS') return 'second_pass_analyzing';
    if (record.reviewStatus === 'PENDING' || record.approvalStatus === 'PENDING') return 'awaiting_manager_approval';
    if (record.ocrErrorType || record.secondPassStatus === 'NEEDED') return 'manual_review_required';
    if (record.secondPassStatus === 'DONE' || record.reviewStatus === 'APPROVED' || record.approvalStatus === 'APPROVED') return 'completed';
    return 'uploaded';
};

const inferHarnessRiskDecision = (record: Partial<WorkerRecord>): string => {
    if (record.riskDecision) return record.riskDecision;
    if (record.ocrErrorType) return 'IMMEDIATE_ATTENTION';
    if (record.secondPassStatus === 'NEEDED') return 'SUPPLEMENTARY_REVIEW';
    return 'SAFE_TO_PROCEED';
};

const inferHarnessApprovalState = (record: Partial<WorkerRecord>, workflowState: string): string => {
    if (record.approvalState) return record.approvalState;
    if (record.reviewStatus === 'REJECTED') return 'REJECTED';
    if (record.reviewStatus === 'APPROVED' || record.approvalStatus === 'APPROVED') return 'APPROVED';
    if (workflowState === 'manual_review_required' || workflowState === 'awaiting_manager_approval' || workflowState === 'second_pass_analyzing') return 'PENDING';
    return 'NOT_REQUIRED';
};

const getHarnessPersistenceState = (record: Partial<WorkerRecord>): 'connected' | 'fallback' | 'pending' => {
    if (String(record.harnessPersistenceWarning || '').trim()) return 'fallback';
    if (String(record.workflowRunId || '').trim()) return 'connected';
    return 'pending';
};

const summarizeHarnessRecords = (records: WorkerRecord[]) => {
    const latestRecords = Array.from(
        records.reduce((map, record) => {
            const key = getWorkerIdentityKey(record);
            const current = map.get(key);
            if (!current || new Date(record.date).getTime() >= new Date(current.date).getTime()) {
                map.set(key, record);
            }
            return map;
        }, new Map<string, WorkerRecord>()).values(),
    );

    return latestRecords.reduce((summary, record) => {
        const workflowState = inferHarnessWorkflowState(record);
        const riskDecision = inferHarnessRiskDecision(record);
        const approvalState = inferHarnessApprovalState(record, workflowState);
        const persistenceState = getHarnessPersistenceState(record);

        summary.total += 1;
        if (String(record.workflowRunId || '').trim()) summary.runLinked += 1;
        if (persistenceState === 'connected') summary.connected += 1;
        if (persistenceState === 'fallback') summary.fallback += 1;
        if (persistenceState === 'pending') summary.pending += 1;
        if (approvalState === 'PENDING' || approvalState === 'REQUIRED') summary.approvalBacklog += 1;
        if (workflowState === 'manual_review_required' || workflowState === 'awaiting_manager_approval' || workflowState === 'second_pass_analyzing') summary.reviewNeeded += 1;
        if (riskDecision === 'IMMEDIATE_ATTENTION' || riskDecision === 'CRITICAL_STOP') summary.immediateAttention += 1;
        return summary;
    }, {
        total: 0,
        runLinked: 0,
        connected: 0,
        fallback: 0,
        pending: 0,
        approvalBacklog: 0,
        reviewNeeded: 0,
        immediateAttention: 0,
    });
};

const COACHING_ACTION_PRESETS = [
    { value: '재교육', icon: '📚' },
    { value: '현장코칭', icon: '🗣️' },
    { value: '작업중지', icon: '🛑' },
    { value: '보호구개선', icon: '🦺' },
    { value: '안전조회 특별교육', icon: '📋' },
    { value: '서면경고', icon: '✉️' },
    { value: '기타', icon: '💬' },
] as const;

const FOLLOWUP_PRESETS = [
    { value: '개선됨', label: '개선됨', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
    { value: '확인중', label: '확인중', color: 'text-amber-700 bg-amber-50 border-amber-200' },
    { value: '재발', label: '재발', color: 'text-red-700 bg-red-50 border-red-200' },
] as const;

// -----------------------------------------------------------------------
// 타입
// -----------------------------------------------------------------------
type Tab = 'observe' | 'review';
type TrafficLight = 'green' | 'yellow' | 'red';

interface IntegrityReviewRow {
    worker_id: string;
    worker_name: string;
    integrity_status: string;
    integrity_reason_codes: string[];
    computed_score: number;
    traffic_light: TrafficLight;
}

export interface WorkerOption {
    id: string;
    serverWorkerUuid?: string | null;
    name: string;
    label: string;
    trade?: string;
    nationality?: string;
    team?: string;
}

// -----------------------------------------------------------------------
// 유틸
// -----------------------------------------------------------------------
function getCurrentMonth(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function trafficLightConfig(light: TrafficLight) {
    if (light === 'green') return { bg: 'bg-emerald-100', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500', label: TRAFFIC_LIGHT_BRAND_LABELS.green };
    if (light === 'yellow') return { bg: 'bg-amber-100', text: 'text-amber-700', border: 'border-amber-200', dot: 'bg-amber-400', label: TRAFFIC_LIGHT_BRAND_LABELS.yellow };
    return { bg: 'bg-red-100', text: 'text-red-700', border: 'border-red-200', dot: 'bg-red-500', label: TRAFFIC_LIGHT_BRAND_LABELS.red };
}

function reasonCodeToKo(code: string): string {
    const map: Record<string, string> = {
        EDUCATION_INCOMPLETE: `교육 ${BRAND_STATUS_LABELS.attention}`,
        COACHING_MISSING: `코칭 ${BRAND_STATUS_LABELS.attention}`,
        REPEAT_VIOLATION: '반복 위반',
        TIMELINE_MISMATCH: '타임라인 추가 확인',
        DOCUMENT_INSUFFICIENT: '문서 점수 보완 필요',
        FOLLOWUP_PENDING: `사후조치 ${BRAND_STATUS_LABELS.attention}`,
    };
    return map[code] || code;
}

function buildWorkerOptionLabel(worker: Pick<WorkerRecord, 'name' | 'jobField' | 'teamLeader' | 'nationality' | 'employeeId' | 'qrId'>): string {
    const name = String(worker.name || '').trim() || '이름없음';
    const field = String(worker.jobField || '').trim();
    const team = String(worker.teamLeader || '').trim();
    const nationality = String(worker.nationality || '').trim();
    const employeeId = String(worker.employeeId || '').trim();
    const qrId = String(worker.qrId || '').trim();

    const identityTag = employeeId
        ? `관리식별:${employeeId}`
        : (qrId ? `QR:${qrId.slice(-6)}` : '식별보완필요');
    const profileTag = field || team
        ? `${field || '미분류'}${team ? `/${team}` : ''}`
        : (nationality || '미상');

    return `${name} (${profileTag} · ${identityTag})`;
}

export const buildSafetyBehaviorWorkerOptions = (workerRecords: WorkerRecord[]): WorkerOption[] => {
    const sorted = [...workerRecords].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const seen = new Set<string>();
    const options: WorkerOption[] = [];

    for (const worker of sorted) {
        const stableKey = getStableWorkerIdentityKey(worker);
        if (seen.has(stableKey)) continue;
        seen.add(stableKey);
        options.push({
            id: worker.id,
            serverWorkerUuid: resolveServerWorkerUuid(worker),
            name: worker.name,
            label: buildWorkerOptionLabel(worker),
            trade: worker.jobField,
            nationality: worker.nationality,
            team: worker.teamLeader,
        });
    }

    return options;
};

export const areAllVisibleWorkersSelected = (
    selectedWorkers: ReadonlySet<string>,
    visibleWorkerIds: string[],
): boolean => visibleWorkerIds.length > 0 && visibleWorkerIds.every((id) => selectedWorkers.has(id));

export const updateVisibleWorkerSelection = (
    selectedWorkers: ReadonlySet<string>,
    visibleWorkerIds: string[],
): Set<string> => {
    const uniqueVisibleIds = Array.from(new Set(visibleWorkerIds.filter(Boolean)));
    const shouldClearVisible = areAllVisibleWorkersSelected(selectedWorkers, uniqueVisibleIds);

    if (!shouldClearVisible) {
        return new Set(uniqueVisibleIds);
    }

    const next = new Set(selectedWorkers);
    uniqueVisibleIds.forEach((id) => next.delete(id));
    return next;
};

// -----------------------------------------------------------------------
// 공통 API 호출 헬퍼
// -----------------------------------------------------------------------
async function callApi(endpoint: string, body: object): Promise<{ ok: boolean; [key: string]: any }> {
    return postAdminJson<{ ok: boolean; [key: string]: any }>(endpoint, body, {
        fallbackMessage: `관리자 API 호출 ${BRAND_STATUS_LABELS.attention}`,
    });
}

// -----------------------------------------------------------------------
// 탭: 불안전행동 관찰 기록
// -----------------------------------------------------------------------
const ObserveTab: React.FC<{ assessmentMonth: string; workers: WorkerOption[] }> = ({ assessmentMonth, workers }) => {
    const [selectedWorkers, setSelectedWorkers] = useState<Set<string>>(new Set());
    const [search, setSearch] = useState('');
    const [filterTrade, setFilterTrade] = useState('전체');
    const [filterTeam, setFilterTeam] = useState('전체');

    // 필터/검색 적용된 근로자 목록
    const filteredWorkers = useMemo(() => {
        return workers.filter(w => {
            const matchesSearch =
                !search ||
                w.name.includes(search) ||
                (w.team && w.team.includes(search)) ||
                (w.trade && w.trade.includes(search)) ||
                (w.id && w.id.includes(search));
            const matchesTrade = filterTrade === '전체' || w.trade === filterTrade;
            const matchesTeam = filterTeam === '전체' || w.team === filterTeam;
            return matchesSearch && matchesTrade && matchesTeam;
        });
    }, [workers, search, filterTrade, filterTeam]);
    const filteredWorkerIds = useMemo(() => filteredWorkers.map((worker) => worker.id), [filteredWorkers]);
    const allFilteredWorkersSelected = areAllVisibleWorkersSelected(selectedWorkers, filteredWorkerIds);
    const [behaviorPreset, setBehaviorPreset] = useState<string | null>(null);
    const [severity, setSeverity] = useState<string>('보통');
    const [observerName, setObserverName] = useState('');
    const [evidenceNote, setEvidenceNote] = useState('');
    const [includeCoaching, setIncludeCoaching] = useState(true);
    const [actionType, setActionType] = useState<string | null>(null);
    const [followupResult, setFollowupResult] = useState<string>('확인중');
    const [coachName, setCoachName] = useState('');
    const [actionDetail, setActionDetail] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    useEffect(() => {
        const allowedWorkerIds = new Set(workers.map((worker) => worker.id));
        setSelectedWorkers((previous) => {
            const next = new Set<string>();
            let changed = false;
            previous.forEach((id) => {
                if (allowedWorkerIds.has(id)) next.add(id);
                else changed = true;
            });
            return changed ? next : previous;
        });
    }, [workers]);

    const observeInterpretationCards = useMemo<InterpretationCardItem[]>(() => {
        return [
            {
                eyebrow: '지금 상태',
                title: `현재 ${selectedWorkers.size}명을 관찰·코칭 대상에 묶고 있습니다.`,
                description: selectedWorkers.size > 0
                    ? '여러 근로자를 한 번에 연결해 같은 현장 신호를 동일 기준으로 남길 수 있습니다.'
                    : '먼저 대상 근로자를 고르면 현장 관찰과 코칭 기록이 누구에게 연결되는지 분명해집니다.',
            },
            {
                eyebrow: '판단 근거',
                title: `${behaviorPreset || '불안전행동 미선택'} · 심각도 ${severity} · ${includeCoaching ? '코칭 동시 등록 ON' : '코칭 동시 등록 OFF'}`,
                description: includeCoaching
                    ? `${actionType || '조치 유형 미선택'} / 사후조치 ${followupResult} 기준으로 관찰과 코칭을 같은 기록 흐름으로 묶고 있습니다.`
                    : '현재는 순수 관찰 기록만 남기고 있어, 후속 코칭은 별도 판단으로 이어집니다.',
            },
            {
                eyebrow: '다음 행동',
                title: selectedWorkers.size === 0
                    ? '대상 근로자를 먼저 선택하세요.'
                    : !behaviorPreset
                        ? '불안전행동 유형을 먼저 고르세요.'
                        : includeCoaching && !actionType
                            ? '코칭 조치 유형을 선택하면 통합 등록이 가능합니다.'
                            : '이제 통합 등록을 실행해 관찰과 코칭을 한 번에 남기세요.',
                description: '현장 입력은 지적보다 보완 흐름을 빠르게 여는 것이 목적이므로, 같은 상황을 같은 빠른 선택 기준으로 남기는 것이 중요합니다.',
            },
        ];
    }, [actionType, behaviorPreset, followupResult, includeCoaching, selectedWorkers.size, severity]);

    const toggleWorker = (id: string) => {
        setSelectedWorkers((prev) => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const toggleAll = () => {
        setSelectedWorkers((previous) => updateVisibleWorkerSelection(previous, filteredWorkerIds));
    };

    const handleSubmit = async () => {
        const validWorkerIds = new Set(workers.map((worker) => worker.id));
        const selectedWorkerIds = Array.from(selectedWorkers).filter((workerId) => validWorkerIds.has(workerId));
        if (selectedWorkerIds.length === 0) { emitPsiToast({ title: '입력 항목을 확인해 주세요', detail: '관찰 대상 근로자를 1명 이상 선택하세요.', tone: 'warning' }); return; }
        if (!behaviorPreset) { emitPsiToast({ title: '입력 항목을 확인해 주세요', detail: '불안전행동 유형을 선택하세요.', tone: 'warning' }); return; }
        if (includeCoaching && !actionType) { emitPsiToast({ title: '입력 항목을 확인해 주세요', detail: '코칭 동시 등록 시 조치 유형을 선택하세요.', tone: 'warning' }); return; }

        setSubmitting(true);
        setResult(null);
        try {
            const nowIso = new Date().toISOString();
            const normalizedCoaching = includeCoaching
                ? normalizeCoachingActionType(actionType, actionDetail)
                : { actionType: undefined, actionDetail: undefined };
            const workerMap = new Map<string, WorkerOption>(workers.map((w) => [w.id, w]));
            const serverRecords: Array<Record<string, unknown>> = [];
            const localRecords: Array<Parameters<typeof appendLocalSafetyObservations>[0][number]> = [];

            for (const rawSelectedId of selectedWorkerIds) {
                const selectedId = String(rawSelectedId);
                const option = workerMap.get(selectedId);
                const serverUuid = resolveServerWorkerUuid({
                    id: selectedId,
                    worker_uuid: option?.serverWorkerUuid,
                });
                const payloadFields = {
                    assessment_month: assessmentMonth,
                    observed_at: nowIso,
                    observer_name: observerName || undefined,
                    unsafe_behavior_flag: true,
                    unsafe_behavior_type: behaviorPreset,
                    severity_level: severity,
                    evidence_note: evidenceNote || undefined,
                    action_type: normalizedCoaching.actionType,
                    action_detail: normalizedCoaching.actionDetail,
                    action_completed_at: includeCoaching ? nowIso : undefined,
                    coach_name: includeCoaching ? (coachName || undefined) : undefined,
                    followup_result: includeCoaching ? followupResult : undefined,
                    followup_checked_at: includeCoaching ? nowIso : undefined,
                };
                if (serverUuid) {
                    serverRecords.push({ worker_id: serverUuid, ...payloadFields });
                } else {
                    localRecords.push({
                        worker_id: selectedId,
                        worker_name: option?.name,
                        assessment_month: assessmentMonth,
                        observed_at: nowIso,
                        observer_name: observerName || undefined,
                        unsafe_behavior_flag: true,
                        unsafe_behavior_type: behaviorPreset,
                        severity_level: severity,
                        evidence_note: evidenceNote || undefined,
                        action_type: normalizedCoaching.actionType,
                        action_detail: normalizedCoaching.actionDetail,
                        coach_name: includeCoaching ? (coachName || undefined) : undefined,
                        followup_result: includeCoaching ? followupResult : undefined,
                    });
                }
            }

            let observationCount = 0;
            let coachingCount = 0;
            if (serverRecords.length > 0) {
                const data = await callApi('/api/admin/safety-management', {
                    action: 'record-safety-closure-loop',
                    payload: { records: serverRecords },
                });
                const counts = extractClosureLoopCounts(data);
                observationCount = counts.insertedObservations;
                coachingCount = counts.insertedCoaching;
            }
            if (localRecords.length > 0) {
                appendLocalSafetyObservations(localRecords);
            }

            if (serverRecords.length > 0 && localRecords.length > 0) {
                setResult({ ok: true, message: `서버 등록 완료 (관찰 ${observationCount}건 / 코칭 ${coachingCount}건) + 이 기기 보관 ${localRecords.length}명` });
            } else if (serverRecords.length > 0) {
                setResult({ ok: true, message: `통합 등록 완료 (관찰 ${observationCount}건 / 코칭 ${coachingCount}건)` });
            } else {
                setResult({ ok: true, message: `[기기 보관 완료] ${localRecords.length}명 관찰 기록을 이 기기에 저장했습니다.` });
            }
            setSelectedWorkers(new Set());
            setBehaviorPreset(null);
            setEvidenceNote('');
            setActionType(null);
            setActionDetail('');
        } catch (e: any) {
            setResult({ ok: false, message: e.message });
        } finally {
            setSubmitting(false);
        }
    };

    const trades = useMemo(() => [...new Set(workers.map(w => w.trade).filter(Boolean))], [workers]);
    const teams = useMemo(() => [...new Set(workers.map(w => w.team).filter(Boolean))], [workers]);

    return (
        <div className="space-y-4 xl:space-y-0 xl:grid xl:grid-cols-[minmax(340px,0.85fr)_minmax(0,1.15fr)] xl:gap-4 xl:items-start">
            {/* 좌: 관찰 대상 근로자 (Sticky Workbench Column) */}
            <div className="rounded-2xl border border-slate-200/90 bg-white/90 p-4 shadow-sm backdrop-blur xl:sticky xl:top-4 dark:border-slate-700/80 dark:bg-slate-900/85">
                <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">1. 관찰 대상 근로자</h3>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            공종·팀으로 대상을 좁혀 일괄 선택합니다.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-black text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200">
                            선택 {selectedWorkers.size}명
                        </span>
                        <button
                            type="button"
                            onClick={toggleAll}
                            disabled={filteredWorkers.length === 0}
                            className="rounded-lg px-2 py-1 text-xs font-bold text-indigo-600 hover:bg-indigo-50 hover:text-indigo-800 disabled:opacity-40 dark:text-indigo-300 dark:hover:bg-slate-800"
                        >
                            {allFilteredWorkersSelected ? '전체 해제' : '전체 선택'}
                        </button>
                    </div>
                </div>
                <div className="mb-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                        type="text"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="이름, 팀, 공종, 식별 검색"
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <select
                        value={filterTrade}
                        onChange={e => setFilterTrade(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                        <option value="전체">공종 전체</option>
                        {trades.map(trade => (
                            <option key={trade} value={trade as string}>{trade}</option>
                        ))}
                    </select>
                    <select
                        value={filterTeam}
                        onChange={e => setFilterTeam(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                        <option value="전체">팀 전체</option>
                        {teams.map(team => (
                            <option key={team} value={team as string}>{team}</option>
                        ))}
                    </select>
                </div>
                <div className="max-h-[460px] overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2 gap-2">
                    {filteredWorkers.length === 0 ? (
                        <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-6 text-center text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-400">
                            {workers.length === 0
                                ? '등록된 실제 근로자가 없습니다. 근로자 관리에서 대상을 먼저 등록해 주세요.'
                                : '검색/필터 결과가 없습니다.'}
                        </div>
                    ) : filteredWorkers.map((w) => (
                        <label
                            key={w.id}
                            className={`flex items-center gap-2 rounded-xl border p-2.5 cursor-pointer transition-all select-none
                                ${selectedWorkers.has(w.id)
                                    ? 'border-indigo-400 bg-indigo-50/90 text-indigo-900 shadow-sm dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-100'
                                    : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200'
                                }`}
                        >
                            <input
                                type="checkbox"
                                className="h-4 w-4 accent-indigo-600"
                                checked={selectedWorkers.has(w.id)}
                                onChange={() => toggleWorker(w.id)}
                            />
                            <span className="text-xs font-semibold leading-snug">{w.label}</span>
                        </label>
                    ))}
                </div>
            </div>

            {/* 우: 불안전행동·심각도·코칭 통합 입력 패널 */}
            <div className="space-y-4">
                <div className="rounded-2xl border border-slate-200/90 bg-white/90 p-4 shadow-sm backdrop-blur dark:border-slate-700/80 dark:bg-slate-900/85">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">2. 불안전행동 유형 및 심각도</h3>
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="심각도 선택">
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">심각도</span>
                            {SEVERITY_PRESETS.map((s) => (
                                <button
                                    key={s.value}
                                    type="button"
                                    onClick={() => setSeverity(s.value)}
                                    className={`text-[11px] font-bold py-1 px-2.5 rounded-full border transition-all
                                        ${severity === s.value
                                            ? s.color + ' ring-2 ring-offset-1 ring-current'
                                            : 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                        }`}
                                >
                                    {s.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                        {UNSAFE_BEHAVIOR_PRESETS.map((preset) => (
                            <button
                                key={preset}
                                type="button"
                                onClick={() => setBehaviorPreset(preset === behaviorPreset ? null : preset)}
                                className={`min-h-[42px] text-xs font-semibold py-2 px-3 rounded-xl border transition-all text-left
                                    ${behaviorPreset === preset
                                        ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                                        : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:border-rose-300 hover:bg-rose-50 dark:bg-slate-800/70 dark:text-slate-200 dark:border-slate-700'
                                    }`}
                            >
                                {preset}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="rounded-2xl border border-slate-200/90 bg-white/90 p-4 shadow-sm backdrop-blur space-y-3.5 dark:border-slate-700/80 dark:bg-slate-900/85">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">3. 관찰자 · 증빙 메모 & 코칭 동시 등록</h3>
                        <button
                            type="button"
                            onClick={() => setIncludeCoaching((prev) => !prev)}
                            className={`px-3 py-1 rounded-full text-xs font-bold border transition-all ${includeCoaching ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-700' : 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'}`}
                        >
                            코칭 동시 등록 {includeCoaching ? 'ON' : 'OFF'}
                        </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">관찰자 이름</label>
                            <input
                                type="text"
                                value={observerName}
                                onChange={(e) => setObserverName(e.target.value)}
                                placeholder="관리감독자 이름 (선택)"
                                className="w-full text-sm border border-slate-200 bg-white rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">증빙 메모</label>
                            <input
                                type="text"
                                value={evidenceNote}
                                onChange={(e) => setEvidenceNote(e.target.value)}
                                placeholder="현장 상황 간략 기록 (선택)"
                                className="w-full text-sm border border-slate-200 bg-white rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            />
                        </div>
                    </div>

                    {includeCoaching && (
                        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-700/80">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h4 className="font-bold text-slate-700 dark:text-slate-200 text-xs">조치 유형 선택</h4>
                                <div className="flex items-center gap-1.5" role="group" aria-label="사후조치 결과 선택">
                                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">사후조치</span>
                                    {FOLLOWUP_PRESETS.map((f) => (
                                        <button
                                            key={f.value}
                                            type="button"
                                            onClick={() => setFollowupResult(f.value)}
                                            className={`text-[11px] font-bold py-1 px-2.5 rounded-lg border transition-all
                                                ${followupResult === f.value
                                                    ? f.color + ' ring-2 ring-offset-1 ring-current'
                                                    : 'bg-slate-50 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                                }`}
                                        >
                                            {f.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {COACHING_ACTION_PRESETS.map((a) => (
                                    <button
                                        key={a.value}
                                        type="button"
                                        onClick={() => setActionType(a.value === actionType ? null : a.value)}
                                        className={`flex items-center gap-2 text-xs font-semibold py-2 px-3 rounded-xl border transition-all
                                            ${actionType === a.value
                                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                                : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50 dark:bg-slate-800/70 dark:text-slate-200 dark:border-slate-700'
                                            }`}
                                    >
                                        <span>{a.icon}</span>
                                        <span>{a.value}</span>
                                    </button>
                                ))}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">코치 이름</label>
                                    <input
                                        type="text"
                                        value={coachName}
                                        onChange={(e) => setCoachName(e.target.value)}
                                        placeholder="담당 관리감독자 (선택)"
                                        className="w-full text-sm border border-slate-200 bg-white rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">조치 내용 메모</label>
                                    <input
                                        type="text"
                                        value={actionDetail}
                                        onChange={(e) => setActionDetail(e.target.value)}
                                        placeholder="코칭 내용 간략 기록 (선택)"
                                        className="w-full text-sm border border-slate-200 bg-white rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                                    />
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={submitting || workers.length === 0 || selectedWorkers.size === 0 || !behaviorPreset || (includeCoaching && !actionType)}
                    className="w-full py-3.5 rounded-2xl font-bold text-sm transition-all
                        bg-rose-600 text-white hover:bg-rose-700 active:scale-95 shadow-sm
                        disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
                >
                    {submitting ? '통합 등록 중...' : `점검+코칭 통합 등록 (${selectedWorkers.size}명 / 1회 호출)`}
                </button>

                {result && (
                    <div className={`rounded-2xl p-3 text-sm font-semibold text-center border
                        ${result.ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                        {result.ok ? '✅ ' : '❌ '}{result.message}
                    </div>
                )}

                <details className="rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-900/75">
                    <summary className="cursor-pointer text-xs font-black text-slate-700 dark:text-slate-200 select-none">
                        입력 기준 · 관찰 판단 안내 펼치기
                    </summary>
                    <div className="mt-3">
                        <InterpretationCardGrid
                            items={observeInterpretationCards}
                            className="grid-cols-1 xl:grid-cols-3"
                            cardClassName="border-slate-200 bg-slate-50"
                            eyebrowClassName="text-slate-500"
                            titleClassName="text-slate-900"
                            descriptionClassName="text-slate-600"
                        />
                    </div>
                </details>
            </div>
        </div>
    );
};

// -----------------------------------------------------------------------
// 탭: 코칭 조치 등록
// -----------------------------------------------------------------------
const CoachingTab: React.FC<{ assessmentMonth: string; workers: WorkerOption[] }> = ({ assessmentMonth, workers }) => {
    const [selectedWorkers, setSelectedWorkers] = useState<Set<string>>(new Set());
    const [actionType, setActionType] = useState<string | null>(null);
    const [followupResult, setFollowupResult] = useState<string>('확인중');
    const [coachName, setCoachName] = useState('');
    const [actionDetail, setActionDetail] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const coachingInterpretationCards = useMemo<InterpretationCardItem[]>(() => {
        return [
            {
                eyebrow: '지금 상태',
                title: `현재 ${selectedWorkers.size}명을 코칭 후속조치 대상으로 보고 있습니다.`,
                description: selectedWorkers.size > 0
                    ? '대상을 먼저 좁혀 두면 같은 조치 유형을 묶어 후속 기록 품질을 일정하게 유지할 수 있습니다.'
                    : '코칭은 누가 보완 대상인지 먼저 분명히 해야 후속 기록의 신뢰가 생깁니다.',
            },
            {
                eyebrow: '판단 근거',
                title: `${actionType || '조치 유형 미선택'} · 사후조치 ${followupResult}`,
                description: coachName || actionDetail
                    ? `코치 ${coachName || '미기록'} / 메모 ${actionDetail || '미기록'}로 후속 근거를 함께 남기고 있습니다.`
                    : '코치 이름과 메모가 없어도 등록은 가능하지만, 실제 개선 확인 근거는 약해질 수 있습니다.',
            },
            {
                eyebrow: '다음 행동',
                title: selectedWorkers.size === 0
                    ? '코칭 대상 근로자를 먼저 선택하세요.'
                    : !actionType
                        ? '조치 유형을 먼저 고르세요.'
                        : '이제 코칭 조치를 일괄 등록하고 후속 결과를 추적하세요.',
                description: '사후조치 결과까지 함께 남겨야 단순 교육 여부가 아니라 실제 개선 여부를 계속 읽을 수 있습니다.',
            },
        ];
    }, [actionDetail, actionType, coachName, followupResult, selectedWorkers.size]);

    const toggleWorker = (id: string) => {
        setSelectedWorkers((prev) => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const handleSubmit = async () => {
        if (selectedWorkers.size === 0) { emitPsiToast({ title: '입력 항목을 확인해 주세요', detail: '코칭 대상 근로자를 1명 이상 선택하세요.', tone: 'warning' }); return; }
        if (!actionType) { emitPsiToast({ title: '입력 항목을 확인해 주세요', detail: '조치 유형을 선택하세요.', tone: 'warning' }); return; }

        setSubmitting(true);
        setResult(null);
        try {
            const records = Array.from(selectedWorkers).map((workerId) => ({
                worker_id: workerId,
                assessment_month: assessmentMonth,
                action_type: actionType,
                action_detail: actionDetail || undefined,
                action_completed_at: new Date().toISOString(),
                coach_name: coachName || undefined,
                followup_result: followupResult,
                followup_checked_at: new Date().toISOString(),
            }));

            const data = await callApi('/api/admin/safety-management', {
                action: 'register-coaching-action',
                payload: { records },
            });
            setResult({ ok: true, message: `${data.inserted}건 코칭 등록 완료` });
            setSelectedWorkers(new Set());
            setActionType(null);
            setActionDetail('');
        } catch (e: any) {
            setResult({ ok: false, message: e.message });
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="space-y-5">
            <InterpretationCardGrid
                items={coachingInterpretationCards}
                className="grid-cols-1 xl:grid-cols-3"
                cardClassName="border-slate-200 bg-slate-50"
                eyebrowClassName="text-slate-500"
                titleClassName="text-slate-900"
                descriptionClassName="text-slate-600"
            />
            {/* 근로자 선택 */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
                <h3 className="font-bold text-slate-800 text-sm mb-3">코칭 대상 근로자</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {workers.length === 0 ? (
                        <div className="col-span-2 sm:col-span-3 py-4 text-center text-xs text-slate-400">
                            등록된 실제 근로자가 없습니다. 근로자 관리에서 대상을 먼저 등록해 주세요.
                        </div>
                    ) : workers.map((w) => (
                        <label
                            key={w.id}
                            className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-all select-none
                                ${selectedWorkers.has(w.id)
                                    ? 'border-indigo-400 bg-indigo-50 text-indigo-800'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300'
                                }`}
                        >
                            <input
                                type="checkbox"
                                className="w-4 h-4 accent-indigo-600"
                                checked={selectedWorkers.has(w.id)}
                                onChange={() => toggleWorker(w.id)}
                            />
                            <span className="text-xs font-semibold">{w.name}</span>
                        </label>
                    ))}
                </div>
            </div>

            {/* 코칭 조치 유형 프리셋 */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
                <h3 className="font-bold text-slate-800 text-sm mb-3">조치 유형 선택</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {COACHING_ACTION_PRESETS.map((a) => (
                        <button
                            key={a.value}
                            onClick={() => setActionType(a.value === actionType ? null : a.value)}
                            className={`flex items-center gap-2 text-xs font-semibold py-2 px-3 rounded-lg border transition-all
                                ${actionType === a.value
                                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                    : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50'
                                }`}
                        >
                            <span>{a.icon}</span>
                            <span>{a.value}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* 후속 조치 결과 */}
            <div className="bg-white rounded-xl border border-slate-200 p-4">
                <h3 className="font-bold text-slate-800 text-sm mb-3">사후조치 결과</h3>
                <div className="flex gap-2">
                    {FOLLOWUP_PRESETS.map((f) => (
                        <button
                            key={f.value}
                            onClick={() => setFollowupResult(f.value)}
                            className={`flex-1 text-xs font-bold py-2 px-2 rounded-lg border transition-all
                                ${followupResult === f.value
                                    ? f.color + ' ring-2 ring-offset-1 ring-current'
                                    : 'bg-slate-50 text-slate-500 border-slate-200'
                                }`}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* 코치 이름 + 메모 */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">코치 이름</label>
                    <input
                        type="text"
                        value={coachName}
                        onChange={(e) => setCoachName(e.target.value)}
                        placeholder="담당 관리감독자 (선택)"
                        className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300"
                    />
                </div>
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">조치 내용 메모</label>
                    <textarea
                        value={actionDetail}
                        onChange={(e) => setActionDetail(e.target.value)}
                        placeholder="코칭 내용 간략 기록 (선택)"
                        rows={2}
                        className="w-full text-sm border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none"
                    />
                </div>
            </div>

            {/* 제출 */}
            <button
                onClick={handleSubmit}
                disabled={submitting || workers.length === 0 || selectedWorkers.size === 0 || !actionType}
                className="w-full py-3 rounded-xl font-bold text-sm transition-all
                    bg-indigo-600 text-white hover:bg-indigo-700 active:scale-95
                    disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100"
            >
                {submitting ? '등록 중...' : `코칭 조치 일괄 등록 (${selectedWorkers.size}명)`}
            </button>

            {result && (
                <div className={`rounded-xl p-3 text-sm font-semibold text-center
                    ${result.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                    {result.ok ? '✅ ' : '❌ '}{result.message}
                </div>
            )}
        </div>
    );
};

// -----------------------------------------------------------------------
// 탭: 무결성 종합 판정 (트래픽라이트 대시보드)
// -----------------------------------------------------------------------
const ReviewTab: React.FC<{ assessmentMonth: string; workers: WorkerOption[] }> = ({ assessmentMonth, workers }) => {
    const [loading, setLoading] = useState(false);
    const [reviews, setReviews] = useState<IntegrityReviewRow[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [lastEvaluated, setLastEvaluated] = useState<string | null>(null);

    const runEvaluation = useCallback(async () => {
        if (workers.length === 0) {
            setError('등록된 실제 근로자가 없어 자동 판정을 실행할 수 없습니다.');
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const allWorkerIds = workers.map((w) => w.id);
            const data = await callApi('/api/admin/safety-management', {
                action: 'evaluate-worker-integrity',
                payload: {
                    worker_ids: allWorkerIds,
                    assessment_month: assessmentMonth,
                },
            });

            const nameMap = Object.fromEntries(workers.map((w) => [w.id, w.label]));

            const rows: IntegrityReviewRow[] = (data.data?.results || []).map((r: any) => ({
                worker_id: r.worker_id,
                worker_name: nameMap[r.worker_id] || r.worker_id,
                integrity_status: r.integrity_status,
                integrity_reason_codes: r.integrity_reason_codes || [],
                computed_score: r.computed_score ?? 0,
                traffic_light: r.traffic_light,
            }));

            setReviews(rows);
            setLastEvaluated(new Date().toLocaleTimeString('ko-KR'));
        } catch (e: any) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    }, [assessmentMonth, workers]);

    // 집계
    const summary = {
        green: reviews.filter((r) => r.traffic_light === 'green').length,
        yellow: reviews.filter((r) => r.traffic_light === 'yellow').length,
        red: reviews.filter((r) => r.traffic_light === 'red').length,
    };

    const reviewInterpretationCards = useMemo<InterpretationCardItem[]>(() => {
        return [
            {
                eyebrow: '지금 상태',
                title: reviews.length > 0
                    ? `${assessmentMonth} 기준 ${reviews.length}명에 대한 무결성 판정 결과를 보고 있습니다.`
                    : '아직 자동 판정이 실행되지 않아 현재 월 상태를 읽을 결과가 없습니다.',
                description: reviews.length > 0
                    ? `${summary.red + summary.yellow}명은 추가 확인이 필요해, 현장 보완 흐름을 다시 점검해야 하는 상태입니다.`
                    : '판정을 실행하면 관찰·코칭·사후조치 기록이 실제로 닫히고 있는지 한 번에 읽을 수 있습니다.',
            },
            {
                eyebrow: '판단 근거',
                title: `🟢 ${summary.green} · 🟡 ${summary.yellow} · 🔴 ${summary.red}`,
                description: summary.red > 0
                    ? '빨간 신호는 교육·코칭·사후조치 중 하나 이상이 비어 있거나 반복 위반 신호가 남아 있다는 뜻입니다.'
                    : reviews.length > 0
                        ? '빨간 신호 없이 운영되고 있어, 현재는 노란 신호 중심으로만 보완 우선순위를 나누면 됩니다.'
                        : '아직 결과가 없어 분포 근거를 만들지 못했습니다.',
            },
            {
                eyebrow: '다음 행동',
                title: summary.red > 0
                    ? '빨간 신호 근로자부터 사유 코드를 확인해 먼저 보완하세요.'
                    : reviews.length > 0
                        ? '노란 신호의 사유 코드를 보며 예방형 코칭으로 옮기세요.'
                        : '자동 판정 실행을 눌러 이번 달 상태를 먼저 읽어 보세요.',
                description: '점수만 보는 대신 사유 코드를 함께 봐야 왜 신호가 바뀌었는지 현장 수준에서 설명할 수 있습니다.',
            },
        ];
    }, [assessmentMonth, reviews.length, summary.green, summary.red, summary.yellow]);

    return (
        <div className="space-y-4 xl:space-y-0 xl:grid xl:grid-cols-[340px_minmax(0,1fr)] xl:gap-4 xl:items-start">
            {/* 좌: 판정 실행 및 신호등 요약 */}
            <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white/90 p-4 shadow-sm backdrop-blur xl:sticky xl:top-4 dark:border-slate-700/80 dark:bg-slate-900/85">
                <div className="flex items-start justify-between gap-2">
                    <div>
                        <h3 className="text-sm font-black text-slate-900 dark:text-white">
                            {assessmentMonth} 무결성 자동 판정
                        </h3>
                        <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {lastEvaluated ? `최종 실행: ${lastEvaluated}` : '관찰·코칭·사후조치 폐루프를 집계합니다.'}
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={runEvaluation}
                    disabled={loading || workers.length === 0}
                    className="w-full px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 active:scale-95 disabled:opacity-50 transition-all"
                >
                    {loading ? '판정 중...' : '자동 판정 실행'}
                </button>

                <div className="grid grid-cols-3 gap-2">
                    {[
                        { key: 'green', label: TRAFFIC_LIGHT_BRAND_LABELS.green, icon: '🟢', count: summary.green, bg: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-700/50', text: 'text-emerald-700 dark:text-emerald-300' },
                        { key: 'yellow', label: TRAFFIC_LIGHT_BRAND_LABELS.yellow, icon: '🟡', count: summary.yellow, bg: 'bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-700/50', text: 'text-amber-700 dark:text-amber-300' },
                        { key: 'red', label: TRAFFIC_LIGHT_BRAND_LABELS.red, icon: '🔴', count: summary.red, bg: 'bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-700/50', text: 'text-red-700 dark:text-red-300' },
                    ].map((s) => (
                        <div key={s.key} className={`${s.bg} border rounded-xl p-2.5 text-center`}>
                            <div className="text-lg">{s.icon}</div>
                            <div className={`text-xl font-black ${s.text}`}>{s.count}</div>
                            <div className={`text-[11px] font-bold ${s.text}`}>{s.label}</div>
                        </div>
                    ))}
                </div>

                <details className="rounded-xl border border-slate-200/80 bg-slate-50/75 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
                    <summary className="cursor-pointer text-[11px] font-black text-slate-600 dark:text-slate-300 select-none">
                        판정 해석 기준 펼치기
                    </summary>
                    <div className="mt-2">
                        <InterpretationCardGrid
                            items={reviewInterpretationCards}
                            className="grid-cols-1 gap-2.5"
                            cardClassName="border-slate-200 bg-slate-50"
                            eyebrowClassName="text-slate-500"
                            titleClassName="text-slate-900"
                            descriptionClassName="text-slate-600"
                        />
                    </div>
                </details>
            </div>

            {/* 우: 근로자별 무결성 결과 테이블 */}
            <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white/90 p-4 shadow-sm backdrop-blur dark:border-slate-700/80 dark:bg-slate-900/85">
                {error && (
                    <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700 font-semibold dark:bg-red-950/50 dark:border-red-800 dark:text-red-200">
                        ❌ {error}
                    </div>
                )}

                {reviews.length > 0 ? (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 border-b border-slate-200 dark:bg-slate-800 dark:border-slate-700">
                                <tr>
                                    <th className="text-left text-xs font-bold text-slate-500 dark:text-slate-300 py-2.5 px-3">근로자</th>
                                    <th className="text-center text-xs font-bold text-slate-500 dark:text-slate-300 py-2.5 px-2">점수</th>
                                    <th className="text-center text-xs font-bold text-slate-500 dark:text-slate-300 py-2.5 px-2">상태</th>
                                    <th className="text-left text-xs font-bold text-slate-500 dark:text-slate-300 py-2.5 px-3">사유</th>
                                </tr>
                            </thead>
                            <tbody>
                                {reviews.map((row, idx) => {
                                    const cfg = trafficLightConfig(row.traffic_light);
                                    return (
                                        <tr
                                            key={row.worker_id}
                                            className={idx % 2 === 0 ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/50 dark:bg-slate-800/40'}
                                        >
                                            <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-100">
                                                {row.worker_name}
                                            </td>
                                            <td className="py-2.5 px-2 text-center">
                                                <span className={`text-xs font-black ${
                                                    row.computed_score >= 80 ? 'text-emerald-600' :
                                                    row.computed_score >= 60 ? 'text-amber-600' : 'text-red-600'
                                                }`}>
                                                    {row.computed_score}
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-2 text-center">
                                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${cfg.bg} ${cfg.text} ${cfg.border}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                                                    {row.integrity_status}
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-3">
                                                {row.integrity_reason_codes.length > 0 ? (
                                                    <div className="flex flex-wrap gap-1">
                                                        {row.integrity_reason_codes.map((code) => (
                                                            <span
                                                                key={code}
                                                                className="text-[10px] bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 rounded px-1.5 py-0.5 font-medium"
                                                            >
                                                                {reasonCodeToKo(code)}
                                                            </span>
                                                        ))}
                                                    </div>
                                                ) : (
                                                    <span className="text-[10px] text-emerald-500 font-semibold">이상없음</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : workers.length === 0 ? (
                    <div className="bg-slate-50 rounded-xl border border-dashed border-slate-300 p-10 text-center dark:bg-slate-800/50 dark:border-slate-700">
                        <p className="text-sm text-slate-500 dark:text-slate-300 font-semibold">
                            등록된 실제 근로자가 없습니다. 근로자 관리에서 대상을 등록한 뒤 자동 판정을 실행해 주세요.
                        </p>
                    </div>
                ) : !loading ? (
                    <div className="bg-slate-50 rounded-xl border border-dashed border-slate-300 p-10 text-center dark:bg-slate-800/50 dark:border-slate-700">
                        <p className="text-sm text-slate-500 dark:text-slate-300 font-semibold">
                            「자동 판정 실행」 버튼을 눌러 근로자별 무결성을 평가하세요.
                        </p>
                    </div>
                ) : (
                    <div className="bg-slate-50 rounded-xl p-10 text-center dark:bg-slate-800/50">
                        <div className="animate-spin w-8 h-8 border-4 border-indigo-200 border-t-indigo-600 rounded-full mx-auto mb-3" />
                        <p className="text-sm text-slate-400 font-medium">판정 결과를 가져오는 중...</p>
                    </div>
                )}
            </div>
        </div>
    );
};

// -----------------------------------------------------------------------
// 메인 페이지 컴포넌트
// -----------------------------------------------------------------------
interface SafetyBehaviorManagementProps {
    workerRecords: WorkerRecord[];
}

const SafetyBehaviorManagement: React.FC<SafetyBehaviorManagementProps> = ({ workerRecords }) => {
    const [activeTab, setActiveTab] = useState<Tab>('observe');
    const [assessmentMonth, setAssessmentMonth] = useState<string>(getCurrentMonth());
    const harnessSourceRecords = useMemo(() => workerRecords.filter((record) => !isManagementRole(record.jobField)), [workerRecords]);
    const harnessSummary = useMemo(() => summarizeHarnessRecords(harnessSourceRecords), [harnessSourceRecords]);
    const workerOptions = useMemo(() => buildSafetyBehaviorWorkerOptions(workerRecords), [workerRecords]);

    const tabs: { id: Tab; label: string; icon: string }[] = [
        { id: 'observe', label: '점검+코칭 통합등록', icon: '⚠️' },
        { id: 'review', label: '무결성 판정', icon: '🏷️' },
    ];

    const pageInterpretationCards = useMemo<InterpretationCardItem[]>(() => {
        return [
            {
                eyebrow: '지금 상태',
                title: `${workerOptions.length}명 기준으로 불안전행동 관찰, 코칭, 무결성 판정을 한 흐름에서 관리합니다.`,
                description: '이 화면은 현장 신호를 발견하는 단계와 보완이 실제로 닫히는 단계를 분리하지 않고 이어서 보게 만드는 운영 허브입니다.',
            },
            {
                eyebrow: '판단 근거',
                title: activeTab === 'observe' ? '현재는 관찰·코칭 입력 흐름을 보고 있습니다.' : '현재는 무결성 판정 결과를 보고 있습니다.',
                description: activeTab === 'observe'
                    ? '빠른 선택과 일괄 선택을 이용하면 동일 현장 신호를 빠르게 기록해 입력 누락을 줄일 수 있습니다.'
                    : '트래픽라이트 결과를 이용하면 어느 근로자에게 후속 개입이 더 필요한지 즉시 가를 수 있습니다.',
            },
            {
                eyebrow: '다음 행동',
                title: activeTab === 'observe' ? '관찰과 코칭을 먼저 기록한 뒤 무결성 판정으로 넘어가세요.' : '빨간·노란 신호를 다시 observe 흐름으로 연결해 보완하세요.',
                description: '기록과 판정을 왕복해야 폐루프가 완성되므로, 한 탭에서 멈추지 않고 다음 탭으로 이어 보는 것이 중요합니다.',
            },
        ];
    }, [activeTab, workerOptions.length]);

    const harnessSummaryMetrics = useMemo(() => ([
        {
            key: 'behavior-harness-connected',
            label: '저장 연결',
            value: `${harnessSummary.connected}명`,
            helper: `처리 이력 연결 ${harnessSummary.runLinked}명 / 전체 ${harnessSummary.total}명`,
            tone: BRAND_TONE.emeraldSoft80,
            labelClassName: 'text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700',
            helperClassName: 'mt-1 text-xs font-bold text-emerald-700',
        },
        {
            key: 'behavior-harness-backlog',
            label: '검토 대기 항목',
            value: `${harnessSummary.approvalBacklog}명`,
            helper: `재검토 필요 ${harnessSummary.reviewNeeded}명`,
            tone: harnessSummary.approvalBacklog > 0 ? 'border-amber-200 bg-amber-50/80' : 'border-slate-200 bg-slate-50',
            labelClassName: `text-[10px] font-black uppercase tracking-[0.18em] ${harnessSummary.approvalBacklog > 0 ? 'text-amber-700' : 'text-slate-500'}`,
            helperClassName: `mt-1 text-xs font-bold ${harnessSummary.approvalBacklog > 0 ? 'text-amber-700' : 'text-slate-600'}`,
        },
        {
            key: 'behavior-harness-attention',
            label: '즉시 보호',
            value: `${harnessSummary.immediateAttention}명`,
            helper: activeTab === 'review' ? '판정 결과를 즉시 후속 개입으로 연결' : '관찰·코칭 기록 전에 보호 우선순위 확인',
            tone: harnessSummary.immediateAttention > 0 ? 'border-rose-200 bg-rose-50/80' : 'border-indigo-200 bg-indigo-50/70',
            labelClassName: `text-[10px] font-black uppercase tracking-[0.18em] ${harnessSummary.immediateAttention > 0 ? 'text-rose-700' : 'text-indigo-700'}`,
            helperClassName: `mt-1 text-xs font-bold ${harnessSummary.immediateAttention > 0 ? 'text-rose-700' : 'text-indigo-700'}`,
        },
        {
            key: 'behavior-harness-fallback',
            label: '저장 보완·대기',
            value: `${harnessSummary.fallback + harnessSummary.pending}명`,
            helper: `저장 보완 ${harnessSummary.fallback}명 · 대기 ${harnessSummary.pending}명`,
            tone: harnessSummary.fallback > 0 ? 'border-amber-200 bg-amber-50/80' : 'border-slate-200 bg-slate-50',
            labelClassName: `text-[10px] font-black uppercase tracking-[0.18em] ${harnessSummary.fallback > 0 ? 'text-amber-700' : 'text-slate-500'}`,
            helperClassName: `mt-1 text-xs font-bold ${harnessSummary.fallback > 0 ? 'text-amber-700' : 'text-slate-600'}`,
        },
    ]), [activeTab, harnessSummary]);

    const mobileStatusBadge = harnessSummary.immediateAttention > 0
        ? { label: '즉시 개입 우선', tone: 'bg-rose-500/20 text-rose-300 border border-rose-400/40' }
        : harnessSummary.approvalBacklog > 0
            ? { label: '검토 대기 항목 확인', tone: 'bg-amber-500/20 text-amber-300 border border-amber-400/40' }
            : { label: '관찰 루프 안정', tone: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' };

    const mobilePriorityTab: Tab = harnessSummary.immediateAttention > 0 ? 'review' : 'observe';

    return (
        <div className="psi-glass-hub mx-auto max-w-[1600px] space-y-4 p-4 sm:p-6">
            <div className="sm:hidden rounded-2xl border border-slate-800 bg-slate-950 px-4 py-4 text-white">
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <p className="text-[10px] font-black uppercase tracking-[0.14em] text-indigo-300">안전조치 · 행동관찰</p>
                        <h2 className="mt-1 text-lg font-black">안전조치 및 개선관리</h2>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${mobileStatusBadge.tone}`}>
                        {mobileStatusBadge.label}
                    </span>
                </div>

                <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-lg bg-slate-900 px-2 py-2">
                        <p className="text-[10px] text-slate-400">관찰대상</p>
                        <p className="text-sm font-black text-indigo-300">{workerOptions.length}</p>
                    </div>
                    <div className="rounded-lg bg-slate-900 px-2 py-2">
                        <p className="text-[10px] text-slate-400">즉시보호</p>
                        <p className="text-sm font-black text-rose-300">{harnessSummary.immediateAttention}</p>
                    </div>
                    <div className="rounded-lg bg-slate-900 px-2 py-2">
                        <p className="text-[10px] text-slate-400">검토 대기</p>
                        <p className="text-sm font-black text-amber-300">{harnessSummary.approvalBacklog}</p>
                    </div>
                    <div className="rounded-lg bg-slate-900 px-2 py-2">
                        <p className="text-[10px] text-slate-400">연결</p>
                        <p className="text-sm font-black text-emerald-300">{harnessSummary.connected}</p>
                    </div>
                </div>

                <div className="mt-3 flex gap-2">
                    <button
                        type="button"
                        onClick={() => setActiveTab(mobilePriorityTab)}
                        className="flex-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-black text-white"
                    >
                        우선순위 이동
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab(activeTab === 'observe' ? 'review' : 'observe')}
                        className="flex-1 rounded-xl bg-slate-700 px-3 py-2 text-xs font-black text-slate-100"
                    >
                        {activeTab === 'observe' ? '판정 보기' : '관찰 보기'}
                    </button>
                </div>
            </div>

            {/* 통합 Glassmorphism 상단 바 + 탭 + 평가 월 */}
            <header className="psi-glass-hub-bar no-print">
                <div className="psi-glass-hub-title">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="psi-glass-hub-kicker">현장 안전조치 · 불안전행동 폐루프 관제</span>
                        <span className="psi-storage-scope-pill">관찰 · 코칭 통합 · 무결성 판정</span>
                    </div>
                    <div>
                        <h1 className="psi-glass-hub-heading">안전조치 및 개선관리</h1>
                        <p className="psi-glass-hub-desc">
                            불안전행동 관찰·코칭 통합 등록과 월별 무결성 자동 판정을 한 화면에서 처리합니다.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="psi-glass-tabs" role="tablist" aria-label="안전조치 및 개선관리 영역">
                        {tabs.map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={activeTab === tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`psi-glass-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                            >
                                {tab.icon} {tab.label}
                            </button>
                        ))}
                    </div>
                    <label className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                        <span>평가 월</span>
                        <input
                            type="month"
                            value={assessmentMonth}
                            onChange={(e) => setAssessmentMonth(e.target.value)}
                            className="bg-transparent text-xs font-extrabold focus:outline-none"
                        />
                    </label>
                </div>
            </header>

            {/* 슬림 1행 4-KPI 스트립 */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-slate-200/80 bg-white/85 px-3.5 py-2.5 flex items-center justify-between dark:border-slate-700 dark:bg-slate-900/75">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">관찰 대상</span>
                    <strong className="text-lg font-black text-slate-900 dark:text-white">{workerOptions.length}명</strong>
                </div>
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/75 px-3.5 py-2.5 flex items-center justify-between dark:border-emerald-700/50 dark:bg-emerald-950/35">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">저장 연결</span>
                    <strong className="text-lg font-black text-emerald-800 dark:text-emerald-200">{harnessSummary.connected}명</strong>
                </div>
                <div className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between ${harnessSummary.approvalBacklog > 0 ? 'border-amber-200 bg-amber-50/80 dark:border-amber-700/50 dark:bg-amber-950/35' : 'border-slate-200/80 bg-white/85 dark:border-slate-700 dark:bg-slate-900/75'}`}>
                    <span className={`text-xs font-bold ${harnessSummary.approvalBacklog > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-300'}`}>검토 대기</span>
                    <strong className={`text-lg font-black ${harnessSummary.approvalBacklog > 0 ? 'text-amber-800 dark:text-amber-200' : 'text-slate-900 dark:text-white'}`}>{harnessSummary.approvalBacklog}명</strong>
                </div>
                <div className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between ${harnessSummary.immediateAttention > 0 ? 'border-rose-200 bg-rose-50/80 dark:border-rose-700/50 dark:bg-rose-950/35' : 'border-indigo-200/80 bg-indigo-50/70 dark:border-indigo-700/50 dark:bg-indigo-950/35'}`}>
                    <span className={`text-xs font-bold ${harnessSummary.immediateAttention > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-indigo-700 dark:text-indigo-300'}`}>즉시 보호</span>
                    <strong className={`text-lg font-black ${harnessSummary.immediateAttention > 0 ? 'text-rose-800 dark:text-rose-200' : 'text-indigo-800 dark:text-indigo-200'}`}>{harnessSummary.immediateAttention}명</strong>
                </div>
            </div>

            {workerOptions.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/80 px-4 py-2.5 text-xs font-semibold text-indigo-900 dark:border-indigo-700/60 dark:bg-indigo-950/45 dark:text-indigo-100">
                    <span className="font-extrabold">등록된 실제 근로자가 없어 관찰·코칭·자동 판정을 실행할 수 없습니다.</span>
                    <span className="text-indigo-700 dark:text-indigo-300">근로자 명부에서 대상을 등록하면 자동 활성화됩니다.</span>
                </div>
            )}

            <details className="rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-2.5 dark:border-slate-700 dark:bg-slate-900/75">
                <summary className="cursor-pointer text-xs font-black text-slate-700 dark:text-slate-200 select-none">
                    운영 기준 · 폐루프 판단 안내 펼치기 ({pageInterpretationCards.length}개 기준)
                </summary>
                <div className="mt-3 space-y-3">
                    <InterpretationCardGrid
                        items={pageInterpretationCards}
                        className="grid-cols-1 xl:grid-cols-3"
                        cardClassName="border-slate-200 bg-slate-50"
                        eyebrowClassName="text-slate-500"
                        titleClassName="text-slate-900"
                        descriptionClassName="text-slate-600"
                    />
                    <SummaryMetricGrid
                        items={harnessSummaryMetrics}
                        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
                        cardClassName="rounded-2xl border p-4 shadow-sm shadow-slate-100"
                    />
                    {(harnessSummary.immediateAttention > 0 || harnessSummary.approvalBacklog > 0 || harnessSummary.fallback > 0) && (
                        <NoticeCallout
                            variant={harnessSummary.immediateAttention > 0 ? 'rose' : harnessSummary.fallback > 0 ? 'amber' : 'indigo'}
                            eyebrow="우선 보호 안내"
                            title={harnessSummary.immediateAttention > 0
                                ? `불안전행동 관리 범위에서 즉시 관찰 보호 대상 ${harnessSummary.immediateAttention}명이 먼저 조치 완료되어야 합니다.`
                                : harnessSummary.fallback > 0
                                    ? `로컬 보관 ${harnessSummary.fallback}명이 있어 관찰 기록과 저장 연동 점검을 함께 진행해야 합니다.`
                                    : `검토 대기 항목이 ${harnessSummary.approvalBacklog}명이 남아 있어 코칭 이후 결재 검토 순서를 먼저 정리해야 합니다.`}
                            description={activeTab === 'observe'
                                ? '관찰·코칭 입력이 많아도 안전 이행 승인 및 저장 흐름이 끊기면 보호 조치가 닫히지 않습니다. 입력 전에 현재 검토 대기 항목을 함께 확인해야 합니다.'
                                : '무결성 판정 결과는 단독 점수로 끝나지 않고 이행 조치 승인 및 보완 흐름과 함께 닫혀야 실제 보호 루프가 완성됩니다.'}
                            className="rounded-2xl border px-4 py-3 shadow-sm"
                            bodyClassName="block"
                            titleClassName="text-sm font-black"
                            descriptionClassName="mt-1 text-xs font-semibold leading-relaxed"
                        />
                    )}
                </div>
            </details>

            {/* 탭 콘텐츠 */}
            <div>
                {activeTab === 'observe' && <ObserveTab assessmentMonth={assessmentMonth} workers={workerOptions} />}
                {activeTab === 'review' && <ReviewTab assessmentMonth={assessmentMonth} workers={workerOptions} />}
            </div>
        </div>
    );
};

export default SafetyBehaviorManagement;
