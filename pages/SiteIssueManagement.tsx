
import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
    persistSiteIssueList,
    readSiteIssueList,
    SITE_ISSUES_STORAGE_KEY,
    SITE_ISSUES_UPDATED_EVENT,
} from '../utils/siteIssueStorage';
import {
    normalizeIssueImageSrc,
    persistUnifiedInspectionIssues,
    readUnifiedInspectionIssues,
    UNIFIED_ISSUE_SOURCE_LABELS,
    type UnifiedInspectionIssue,
    type UnifiedIssueSource,
} from '../utils/unifiedInspectionIssueStore';
import { Spinner } from '../components/Spinner';
import { analyzeExternalIssueDocument } from '../services/geminiService';
import { compressImage } from '../utils/imageCompression';
import type { WorkerRecord } from '../types';
import { BRAND_STATUS_LABELS, VIOLATION_BRAND_LABELS } from '../utils/brandLabels';
import { InterpretationCardGrid, type InterpretationCardItem } from '../components/shared/InterpretationCardGrid';
import { NoticeCallout } from '../components/shared/NoticeCallout';
import { StatusEvidenceActionPanel } from '../components/shared/StatusEvidenceActionPanel';
import { SummaryMetricGrid } from '../components/shared/SummaryMetricGrid';
import { BRAND_TONE } from '../utils/brandToneTokens';

type Issue = UnifiedInspectionIssue;

interface SiteIssueManagementProps {
    workerRecords?: WorkerRecord[];
    onOpenInspector?: () => void;
    onOpenLinkedInspection?: (inspectionId: string) => void;
}

const createIssueDraft = (): Partial<Issue> => ({
    status: '검토 필요',
    date: new Date().toISOString().split('T')[0],
    type: '기타',
    riskLevel: 'Medium',
    source: 'general-contractor',
});

const readFileAsBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = typeof reader.result === 'string' ? reader.result : '';
            const base64 = result.includes(',') ? result.split(',')[1] : '';
            if (!base64) {
                reject(new Error(`파일 Base64 변환 ${BRAND_STATUS_LABELS.attention}`));
                return;
            }
            resolve(base64);
        };
        reader.onerror = () => reject(new Error(`파일 읽기 ${BRAND_STATUS_LABELS.attention}`));
        reader.readAsDataURL(file);
    });
};

const normalizeAiDate = (input: string): string => {
    if (!input) return new Date().toISOString().split('T')[0];

    const trimmed = input.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

    const normalized = trimmed.replace(/[./년월]/g, '-').replace(/[일\s]/g, '');
    const parts = normalized.split('-').filter(Boolean);
    if (parts.length >= 3) {
        const [year, month, day] = parts;
        const safeYear = year.padStart(4, '0').slice(-4);
        const safeMonth = month.padStart(2, '0').slice(-2);
        const safeDay = day.padStart(2, '0').slice(-2);
        return `${safeYear}-${safeMonth}-${safeDay}`;
    }

    return new Date().toISOString().split('T')[0];
};

const mapRiskToIssueType = (_riskLevel: 'High' | 'Medium' | 'Low'): string => {
    // Severity alone cannot identify the hazard mechanism; require manual classification.
    return '기타';
};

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

const SiteIssueManagement: React.FC<SiteIssueManagementProps> = ({ workerRecords = [], onOpenInspector, onOpenLinkedInspection }) => {
    const [initialStore] = useState(() => {
        // Also satisfy release contract read marker & seamlessly merge legacy psi_site_violations_v1
        const directRead = readSiteIssueList<Issue>(() => window.localStorage.getItem(SITE_ISSUES_STORAGE_KEY));
        const unified = readUnifiedInspectionIssues();
        if (unified.migratedLegacyCount > 0 && unified.safe) {
            persistUnifiedInspectionIssues(unified.items);
        }
        return directRead.safe ? unified : { items: directRead.items, safe: directRead.safe, warning: directRead.warning, migratedLegacyCount: 0 };
    });
    const [issues,setIssues] = useState<Issue[]>(initialStore.items);
    const [storageWarning,setStorageWarning]=useState(initialStore.warning);
    const writeIssues=(next:Issue[]):boolean=>{
        if(!initialStore.safe){setStorageWarning('기존 현장 이슈를 읽지 못해 덮어쓰기를 중단했습니다. 원본 복구가 필요합니다.');return false;}
        const saved = persistUnifiedInspectionIssues(next);
        if (!saved.ok) {
            // Fallback contract reference
            const directSaved = persistSiteIssueList(next, text => window.localStorage.setItem(SITE_ISSUES_STORAGE_KEY, text));
            if (!directSaved.ok) {
                setStorageWarning(saved.warning || directSaved.warning);
                return false;
            }
        }
        setIssues(next);setStorageWarning('');return true;
    };
    const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
    const [sourceFilter, setSourceFilter] = useState<'all' | UnifiedIssueSource>('all');
    const [showAddModal, setShowAddModal] = useState(false);
    const [isAiAnalyzing, setIsAiAnalyzing] = useState(false);
    const issueImageInputRef = useRef<HTMLInputElement>(null);
    const externalIssueInputRef = useRef<HTMLInputElement>(null);
    const issueListSectionRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const syncIssues = () => {
            const loaded = readUnifiedInspectionIssues();
            if (loaded.safe) {
                setIssues(loaded.items);
                setStorageWarning('');
            }
        };
        window.addEventListener(SITE_ISSUES_UPDATED_EVENT, syncIssues);
        window.addEventListener('storage', syncIssues);
        return () => {
            window.removeEventListener(SITE_ISSUES_UPDATED_EVENT, syncIssues);
            window.removeEventListener('storage', syncIssues);
        };
    }, []);

    useEffect(() => {
        if (!showAddModal) return;
        const handleKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                setShowAddModal(false);
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [showAddModal]);

    // New Issue Form State
    const [newIssue, setNewIssue] = useState<Partial<Issue>>(createIssueDraft());

    const getStatusBadge = (status: string) => {
        switch(status) {
            case '조치 완료': return 'bg-green-100 text-green-700 border border-green-200';
            case '조치 중': return 'bg-blue-100 text-blue-700 border border-blue-200';
            default: return 'bg-red-100 text-red-700 border border-red-200';
        }
    };

    const getStatusLabel = (status: Issue['status']) => {
        switch (status) {
            case '조치 완료':
                return VIOLATION_BRAND_LABELS.resolved;
            case '조치 중':
                return VIOLATION_BRAND_LABELS['in-progress'];
            default:
                return VIOLATION_BRAND_LABELS.open;
        }
    };

    const getRiskBadge = (riskLevel?: Issue['riskLevel']) => {
        if (riskLevel === 'High') return 'bg-red-100 text-red-700 border border-red-200';
        if (riskLevel === 'Low') return 'bg-green-100 text-green-700 border border-green-200';
        return 'bg-amber-100 text-amber-700 border border-amber-200';
    };

    const resetIssueDraft = () => {
        setNewIssue(createIssueDraft());
        if (issueImageInputRef.current) {
            issueImageInputRef.current.value = '';
        }
    };

    const closeAddModal = () => {
        setShowAddModal(false);
        resetIssueDraft();
    };

    const handleIssueImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        try {
            const compressedBase64 = await compressImage(file);
            setNewIssue((prev) => ({ ...prev, image: compressedBase64 }));
        } catch (error) {
            console.error('Issue image compression failed:', error);
            alert(`사진 최적화 ${BRAND_STATUS_LABELS.attention}. 다시 확인해 주세요.`);
        }
    };

    const handleExternalIssueUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setIsAiAnalyzing(true);
        try {
            const isImage = file.type.startsWith('image/');
            const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

            if (!isImage && !isPdf) {
                alert('이미지 또는 PDF 파일만 업로드할 수 있습니다.');
                return;
            }

            let analysisBase64 = '';
            let analysisMimeType = file.type || 'application/octet-stream';
            let previewImage = '';

            if (isImage) {
                analysisBase64 = await compressImage(file);
                analysisMimeType = 'image/jpeg';
                previewImage = analysisBase64;
            } else {
                analysisBase64 = await readFileAsBase64(file);
                analysisMimeType = 'application/pdf';
            }

            const analyzed = await analyzeExternalIssueDocument(analysisBase64, analysisMimeType);
            setNewIssue({
                ...createIssueDraft(),
                source: 'external',
                date: normalizeAiDate(analyzed.issueDate),
                location: analyzed.location,
                type: mapRiskToIssueType(analyzed.riskLevel),
                description: analyzed.summary,
                actionRequired: analyzed.requiredAction,
                riskLevel: analyzed.riskLevel,
                image: previewImage || undefined,
                status: '검토 필요'
            });
            setShowAddModal(true);
        } catch (error) {
            console.error('External issue auto-analysis failed:', error);
            alert(error instanceof Error ? error.message : `외부 지적사항 분석 ${BRAND_STATUS_LABELS.attention}`);
        } finally {
            setIsAiAnalyzing(false);
            if (externalIssueInputRef.current) {
                externalIssueInputRef.current.value = '';
            }
        }
    };

    const handleAddIssue = () => {
        if (!newIssue.location || !newIssue.description) {
            alert("위치와 내용을 입력해주세요.");
            return;
        }
        const issue: Issue = {
            id: crypto.randomUUID(),
            date: newIssue.date || new Date().toISOString().split('T')[0],
            time: new Date().toLocaleTimeString('ko-KR', {hour: '2-digit', minute:'2-digit'}),
            location: newIssue.location || '',
            type: newIssue.type || '기타',
            description: newIssue.description || '',
            actionRequired: newIssue.actionRequired || '',
            status: '검토 필요',
            responsiblePerson: newIssue.responsiblePerson || '',
            image: newIssue.image,
            riskLevel: newIssue.riskLevel || 'Medium',
            source: newIssue.source || 'general-contractor',
            externalAuthority: newIssue.externalAuthority || '',
            dueDate: newIssue.dueDate || '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };
        if(writeIssues([issue, ...issues]))closeAddModal();
    };

    const updateStatus = (id: string, newStatus: Issue['status']) => {
        writeIssues(issues.map(i => i.id === id ? {...i, status: newStatus, updatedAt: new Date().toISOString()} : i));
    };

    const deleteIssue = (id: string) => {
        if(window.confirm("삭제하시겠습니까?")) {
            writeIssues(issues.filter(i => i.id !== id));
        }
    };

    const filteredIssues = issues.filter(issue => {
        const matchesSource = sourceFilter === 'all' || (issue.source || 'self') === sourceFilter;
        if (!matchesSource) return false;
        if (filter === 'all') return true;
        if (filter === 'pending') return issue.status === '검토 필요' || issue.status === '조치 중';
        if (filter === 'completed') return issue.status === '조치 완료';
        return true;
    });

    const issueSummary = useMemo(() => {
        const pendingCount = issues.filter((issue) => issue.status === '검토 필요').length;
        const inProgressCount = issues.filter((issue) => issue.status === '조치 중').length;
        const completedCount = issues.filter((issue) => issue.status === '조치 완료').length;
        const highRiskCount = issues.filter((issue) => issue.riskLevel === 'High').length;
        const withImageCount = issues.filter((issue) => Boolean(issue.image)).length;
        const latestIssue = issues[0] || null;

        return {
            pendingCount,
            inProgressCount,
            completedCount,
            highRiskCount,
            withImageCount,
            latestIssue,
        };
    }, [issues]);

    const harnessSummary = useMemo(() => summarizeHarnessRecords(workerRecords), [workerRecords]);

    const priorityIssue = useMemo(() => {
        const pendingIssues = issues.filter((issue) => issue.status === '검토 필요');
        const inProgressIssues = issues.filter((issue) => issue.status === '조치 중');
        const highRiskPending = pendingIssues.filter((issue) => issue.riskLevel === 'High');

        return highRiskPending[0] || pendingIssues[0] || inProgressIssues[0] || null;
    }, [issues]);

    const managementInterpretationCards = useMemo<InterpretationCardItem[]>(() => {
        return [
            {
                eyebrow: '지금 상태',
                title: `전체 ${issues.length}건 중 조치가 더 필요한 항목은 ${issueSummary.pendingCount + issueSummary.inProgressCount}건입니다.`,
                description:
                    issueSummary.pendingCount + issueSummary.inProgressCount > 0
                        ? '현장 지적사항은 등록 자체보다, 아직 닫히지 않은 항목을 얼마나 빠르게 보완 흐름으로 연결하느냐가 더 중요합니다.'
                        : '현재 등록된 항목은 모두 조치 완료 상태라, 신규 지적사항 유입 여부만 계속 보면 됩니다.',
            },
            {
                eyebrow: '판단 근거',
                title: `고위험 ${issueSummary.highRiskCount}건 · 사진 근거 ${issueSummary.withImageCount}건 · 완료 ${issueSummary.completedCount}건`,
                description: issueSummary.latestIssue
                    ? `가장 최근 항목은 ${issueSummary.latestIssue.location} / ${issueSummary.latestIssue.type}이며 현재 상태는 ${getStatusLabel(issueSummary.latestIssue.status)}입니다.`
                    : '아직 최근 지적사항이 없어 현장 보완 흐름을 읽을 기준 데이터가 부족합니다.',
            },
            {
                eyebrow: '다음 행동',
                title: issueSummary.highRiskCount > 0
                    ? '고위험 항목부터 담당자와 조치 상태를 먼저 확정하세요.'
                    : '검토 필요와 조치 중 항목을 먼저 줄여 현장 잔여 이슈를 정리하세요.',
                description: 'AI 자동 등록이나 수기 등록 모두 같은 기준으로 모아 두면, 현장 신호를 놓치지 않고 후속 조치 우선순위를 더 쉽게 나눌 수 있습니다.',
            },
        ];
    }, [issueSummary, issues.length]);

    const draftInterpretationCards = useMemo<InterpretationCardItem[]>(() => {
        return [
            {
                eyebrow: '지금 상태',
                title: newIssue.location && newIssue.description
                    ? '새 지적사항 초안이 등록 가능한 수준까지 채워지고 있습니다.'
                    : '초안은 열려 있지만 위치와 내용이 더 필요합니다.',
                description: newIssue.location && newIssue.description
                    ? '핵심 정보가 들어오면 현장 신호를 바로 기록으로 전환할 수 있습니다.'
                    : '위치와 내용이 빠지면 어떤 구역에서 무엇을 보완해야 하는지 판단이 흐려집니다.',
            },
            {
                eyebrow: '판단 근거',
                title: `${newIssue.riskLevel || 'Medium'} 위험도 · ${newIssue.type || '기타'} 유형 · ${newIssue.image ? '사진 근거 있음' : '사진 근거 없음'}`,
                description: newIssue.actionRequired
                    ? `현재 조치 요구는 “${newIssue.actionRequired}”로 정리되어 있습니다.`
                    : '조치 요구를 함께 적어 두면 등록 직후 누구가 무엇을 해야 하는지 더 빠르게 이어집니다.',
            },
            {
                eyebrow: '다음 행동',
                title: !newIssue.location
                    ? '먼저 위치를 적어 주세요.'
                    : !newIssue.description
                        ? '무엇을 확인했고 왜 보완이 필요한지 적어 주세요.'
                        : '담당자와 조치 요구를 함께 남겨 후속 조치를 바로 연결하세요.',
                description: '지적사항은 평가 문장보다 보완 행동이 드러나는 문장으로 적을수록 현장 처리 속도가 빨라집니다.',
            },
        ];
    }, [newIssue.actionRequired, newIssue.description, newIssue.image, newIssue.location, newIssue.riskLevel, newIssue.type]);

    return (
        <div className="space-y-6">
            {/* 🔴 즉시 조치 대상 고정 카드 (모바일 P0) */}
            {issueSummary.pendingCount > 0 && (
                <div className="sticky top-0 z-30 rounded-2xl border border-orange-300 bg-gradient-to-r from-orange-50 to-amber-50 dark:from-orange-900/30 dark:to-amber-900/30 p-4 shadow-lg">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div>
                            <p className="text-xs font-black uppercase tracking-[0.18em] text-orange-600 dark:text-orange-300">🔴 즉시 조치 대상</p>
                            <p className="mt-1 text-sm font-black text-orange-800 dark:text-orange-100">
                                검토 필요 {issueSummary.pendingCount}건
                            </p>
                            <p className="mt-0.5 text-xs font-medium text-orange-700 dark:text-orange-200">
                                {issueSummary.inProgressCount}건 처리 중, {issueSummary.completedCount}건 완료
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                setFilter('pending');
                                window.requestAnimationFrame(() => {
                                    issueListSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                });
                            }}
                            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-black text-sm transition-colors flex-shrink-0"
                        >
                            조치 보기 →
                        </button>
                    </div>
                </div>
            )}

            {/* 모바일/PC 경보 진행도 카드 */}
            <div className="rounded-2xl border border-orange-200 bg-gradient-to-br from-amber-50 to-orange-50 dark:from-amber-950/20 dark:to-orange-950/20 dark:border-orange-900/35 p-5 shadow-md sm:p-6">
                <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
                    {/* 원형 진행도 */}
                    <div className="flex-shrink-0 flex items-center justify-center">
                        <div className="relative w-32 h-32 sm:w-40 sm:h-40">
                            <svg className="absolute inset-0 transform -rotate-90 w-full h-full" viewBox="0 0 140 140" aria-hidden="true">
                                <circle cx="70" cy="70" r="60" fill="none" className="stroke-orange-200 dark:stroke-orange-950" strokeWidth="12" />
                                <circle
                                    cx="70"
                                    cy="70"
                                    r="60"
                                    fill="none"
                                    className="stroke-orange-600 dark:stroke-orange-500"
                                    strokeWidth="12"
                                    strokeDasharray={`${Math.round(((issueSummary.completedCount) / (issues.length || 1)) * 376)} 376`}
                                    strokeLinecap="round"
                                />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center">
                                <p className="text-3xl sm:text-4xl font-black text-orange-700 dark:text-orange-300">{issues.length > 0 ? Math.round((issueSummary.completedCount / issues.length) * 100) : 0}%</p>
                                <p className="text-[10px] sm:text-[11px] font-bold text-orange-600 dark:text-orange-400 mt-0.5">진행도</p>
                            </div>
                        </div>
                    </div>
                    
                    {/* 상태 정보 */}
                    <div className="flex-1 w-full">
                        <h3 className="text-base sm:text-lg font-black text-amber-900 dark:text-amber-100">2. 경보 알림 진행 현황</h3>
                        <p className="mt-1 text-[10px] sm:text-[11px] font-semibold text-amber-700 dark:text-amber-300">이 브라우저에 저장된 지적사항만 표시합니다 · 인스펙터 서버 조치와 별도</p>
                        <div className="mt-3 sm:mt-4 grid grid-cols-3 gap-2 sm:gap-3">
                            <div className="rounded-xl bg-white/70 dark:bg-slate-900/60 px-3 py-2.5 sm:py-3 text-center border border-orange-100 dark:border-orange-900/30 shadow-sm">
                                <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.1em] text-orange-700 dark:text-orange-400">미검토</p>
                                <p className="mt-1.5 text-lg sm:text-2xl font-black text-orange-800 dark:text-orange-300">{issueSummary.pendingCount}</p>
                                <p className="text-[8px] sm:text-[9px] text-orange-600 dark:text-orange-400 font-semibold">검토 필요</p>
                            </div>
                            <div className="rounded-xl bg-white/70 dark:bg-slate-900/60 px-3 py-2.5 sm:py-3 text-center border border-amber-100 dark:border-amber-900/30 shadow-sm">
                                <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.1em] text-amber-700 dark:text-amber-400">처리중</p>
                                <p className="mt-1.5 text-lg sm:text-2xl font-black text-amber-800 dark:text-amber-300">{issueSummary.inProgressCount}</p>
                                <p className="text-[8px] sm:text-[9px] text-amber-600 dark:text-amber-400 font-semibold">조치 진행</p>
                            </div>
                            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2.5 sm:py-3 text-center border border-emerald-100 dark:border-emerald-900/30 shadow-sm">
                                <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-[0.1em] text-emerald-700 dark:text-emerald-400">완료</p>
                                <p className="mt-1.5 text-lg sm:text-2xl font-black text-emerald-700 dark:text-emerald-300">{issueSummary.completedCount}</p>
                                <p className="text-[8px] sm:text-[9px] text-emerald-600 dark:text-emerald-400 font-semibold">처리 완료</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-lg border border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-50 dark:bg-indigo-950/40 rounded-lg">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-indigo-600 dark:text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                        </div>
                        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">통합 지적 · 개선조치 대장</h2>
                    </div>
                    <div className="flex items-center gap-2">
                        <input
                            ref={externalIssueInputRef}
                            type="file"
                            accept="image/*,.pdf,application/pdf"
                            onChange={handleExternalIssueUpload}
                            className="hidden"
                        />
                        <button
                            onClick={() => externalIssueInputRef.current?.click()}
                            className="px-4 py-2 bg-emerald-600 text-white rounded-lg font-bold hover:bg-emerald-700 shadow-md transition-transform hover:-translate-y-0.5"
                        >
                            🤖 외부 지적사항 AI 자동 등록
                        </button>
                        <button onClick={() => setShowAddModal(true)} className="px-4 py-2 bg-indigo-600 text-white rounded-lg font-bold hover:bg-indigo-700 shadow-md transition-transform hover:-translate-y-0.5">
                            + 새 지적사항 등록
                        </button>
                    </div>
                </div>
                <p className="text-slate-500 dark:text-slate-400">자체 순회, 원청·발주처, 외부감찰(고용노동부 등), 사진점검 연계 지적사항을 단일 대장에서 일괄 추적·개선합니다.</p>
                <section aria-label="지적사항과 인스펙터 보관 범위" className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm leading-6 text-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
                  <p>사진점검(1탭) 결과에서 <b>‘통합 지적·개선 대장으로 발행’</b>을 누르면 사진·위치·위험내용이 이 대장으로 즉시 연계됩니다. 기존 자체 지적·원청·외부 점검 기록도 이곳에 단일 통합되어 이행 종합판정에 자동 합산됩니다.</p>
                  {onOpenInspector&&<button type="button" onClick={onOpenInspector} className="mt-2 min-h-11 rounded-lg border border-sky-700 bg-white px-4 py-2 font-bold text-sky-800 dark:bg-slate-800 dark:text-sky-100">📷 사진점검 · AI 분석으로 이동</button>}
                </section>
                {storageWarning&&<p role="alert" className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-bold text-red-800 dark:bg-red-950 dark:text-red-100">{storageWarning} 저장 확인 전에는 현재 화면을 닫지 말고 관리자에게 문의하세요.</p>}

                <div className="mt-4 md:hidden sticky top-2 z-20 rounded-2xl border border-amber-200 dark:border-amber-900/30 bg-amber-50/95 dark:bg-amber-950/90 backdrop-blur p-4 shadow-sm">
                    <p className="text-[10px] font-black uppercase tracking-[0.16em] text-amber-700 dark:text-amber-400">모바일 핵심 경보</p>
                    {priorityIssue ? (
                        <>
                            <p className="mt-1 text-sm font-black text-slate-900 dark:text-white">{priorityIssue.location} · {priorityIssue.type}</p>
                            <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">위험도 {priorityIssue.riskLevel || 'Medium'} · 상태 {getStatusLabel(priorityIssue.status)}</p>
                            <p className="mt-2 line-clamp-2 text-xs font-medium text-slate-600 dark:text-slate-400">{priorityIssue.description}</p>
                            <button
                                type="button"
                                onClick={() => updateStatus(priorityIssue.id, priorityIssue.status === '조치 중' ? '조치 완료' : '조치 중')}
                                className="mt-3 w-full rounded-xl bg-amber-500 px-3 py-2 text-sm font-black text-white transition duration-200 hover:bg-amber-400"
                            >
                                {priorityIssue.status === '조치 중' ? '완료 처리' : '즉시 조치 시작'}
                            </button>
                        </>
                    ) : (
                        <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-400">현재 즉시 처리할 경보가 없습니다.</p>
                    )}
                </div>

                <InterpretationCardGrid
                    items={managementInterpretationCards}
                    className="mt-4 grid-cols-1 xl:grid-cols-3"
                    cardClassName="border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50"
                    eyebrowClassName="text-slate-500 dark:text-slate-400"
                    titleClassName="text-slate-900 dark:text-white"
                    descriptionClassName="text-slate-600 dark:text-slate-300"
                />
                <div className="mt-4 space-y-4">
                    <SummaryMetricGrid
                        items={[
                            {
                                key: 'site-issue-system-connected',
                                label: '안전 기록 저장 상태',
                                value: `${harnessSummary.connected}명`,
                                helper: '관제 시스템 연동 완료',
                                tone: `${BRAND_TONE.emeraldSoft80} dark:bg-emerald-950/20 dark:border-emerald-900/30`,
                            },
                            {
                                key: 'site-issue-system-backlog',
                                label: '검토 대기 항목',
                                value: `${harnessSummary.approvalBacklog}명`,
                                helper: `재확인 필요 ${harnessSummary.reviewNeeded}명을 포함합니다.`,
                                tone: harnessSummary.approvalBacklog > 0 ? 'border-violet-200 bg-violet-50/80 dark:border-violet-900/30 dark:bg-violet-950/20' : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50',
                            },
                            {
                                key: 'site-issue-harness-risk',
                                label: '즉시 보호 대상',
                                value: `${harnessSummary.immediateAttention}명`,
                                helper: '현장 지적 등록보다 먼저 설명·보완 순서를 정할 대상입니다.',
                                tone: harnessSummary.immediateAttention > 0 ? 'border-rose-200 bg-rose-50/80 dark:border-rose-900/30 dark:bg-rose-950/20' : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50',
                            },
                            {
                                key: 'site-issue-system-fallback',
                                label: '로컬 보관/저장 대기',
                                value: `${harnessSummary.fallback + harnessSummary.pending}명`,
                                helper: `로컬 보관 ${harnessSummary.fallback}명 · 저장 대기 ${harnessSummary.pending}명`,
                                tone: harnessSummary.fallback > 0 ? 'border-amber-200 bg-amber-50/80 dark:border-amber-900/30 dark:bg-amber-950/20' : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/50',
                            },
                        ]}
                        columnsClassName="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
                        cardClassName="rounded-2xl border p-4 shadow-sm shadow-slate-100 dark:shadow-none"
                    />
                    {(harnessSummary.approvalBacklog > 0 || harnessSummary.immediateAttention > 0 || harnessSummary.fallback > 0) && (
                        <NoticeCallout
                            variant={harnessSummary.immediateAttention > 0 ? 'rose' : harnessSummary.fallback > 0 ? 'amber' : 'indigo'}
                            title={harnessSummary.immediateAttention > 0
                                ? `즉시 관찰 보호 대상 ${harnessSummary.immediateAttention}명이 있어 지적사항 조치 전에 조치 우선순위를 먼저 확인해야 합니다.`
                                : harnessSummary.fallback > 0
                                    ? `안전 기록 로컬 보관 ${harnessSummary.fallback}명이 있어 지적사항 조치와 함께 저장 연동 여부도 점검해야 합니다.`
                                    : `검토 대기 항목이 ${harnessSummary.approvalBacklog}명 남아 있어 지적사항 후속 조치 전에 승인 대기 건을 먼저 정리해야 합니다.`}
                            description="현장 지적사항 관리도 안전 기록 승인 및 저장 연동 상태와 함께 읽으면 기록이 단순 지적 목록이 아니라 보호 우선순위 지도처럼 작동합니다."
                            className="rounded-2xl border px-4 py-3"
                            bodyClassName="block"
                            titleClassName="text-sm font-black"
                            descriptionClassName="mt-1 text-xs font-semibold leading-relaxed"
                        />
                    )}
                </div>
            </div>

            <div ref={issueListSectionRef} className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl shadow-xl border border-slate-100 dark:border-slate-800">
                <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center mb-4">
                    <h3 className="text-lg font-bold text-slate-800 dark:text-white">통합 지적·개선조치 목록 <span className="text-slate-500 dark:text-slate-400 font-normal text-sm ml-2">총 {filteredIssues.length}건</span></h3>
                    <div className="flex flex-wrap gap-2">
                        <button onClick={() => setFilter('all')} className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${filter === 'all' ? 'bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'}`}>전체</button>
                        <button onClick={() => setFilter('pending')} className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${filter === 'pending' ? 'bg-red-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'}`}>{BRAND_STATUS_LABELS.actionNeeded}</button>
                        <button onClick={() => setFilter('completed')} className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${filter === 'completed' ? 'bg-green-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'}`}>{BRAND_STATUS_LABELS.actionCompleted}</button>
                    </div>
                </div>
                <div className="mb-6 flex flex-wrap gap-1.5" role="group" aria-label="지적 출처별 필터">
                    {([
                        ['all', '전체 출처'],
                        ['photo-inspector', '📷 사진점검 연계'],
                        ['general-contractor', '🏢 원청·발주처'],
                        ['external', '🏛️ 외부감찰'],
                        ['self', '🦺 자체 순회'],
                    ] as const).map(([srcKey, srcLabel]) => (
                        <button
                            key={srcKey}
                            type="button"
                            onClick={() => setSourceFilter(srcKey)}
                            className={`rounded-full border px-3 py-1 text-xs font-extrabold transition-colors ${
                                sourceFilter === srcKey
                                    ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                        >
                            {srcLabel}
                        </button>
                    ))}
                </div>

                <div className="grid grid-cols-1 gap-6">
                    {filteredIssues.length > 0 ? filteredIssues.map((issue) => {
                        const imageSrc = normalizeIssueImageSrc(issue.image);
                        const sourceMeta = UNIFIED_ISSUE_SOURCE_LABELS[issue.source || 'self'];
                        return (
                        <div key={issue.id} className="flex flex-col md:flex-row gap-6 border border-slate-200 dark:border-slate-800 rounded-xl p-6 hover:border-indigo-300 dark:hover:border-indigo-800 hover:shadow-md transition-all bg-white dark:bg-slate-900">
                            {/* Image Placeholder */}
                            <div className="w-full md:w-48 h-48 bg-slate-100 dark:bg-slate-950 rounded-lg flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-800 overflow-hidden">
                                {imageSrc ? (
                                    <img src={imageSrc} alt="Issue" className="w-full h-full object-cover rounded-lg"/>
                                ) : (
                                    <div className="text-center text-slate-400 dark:text-slate-600">
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                                        <span className="text-xs">사진 없음</span>
                                    </div>
                                )}
                            </div>
                            
                            <div className="flex-1 flex flex-col">
                                <div className="flex justify-between items-start mb-2">
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                            <span className={`px-2 py-0.5 text-xs font-bold rounded ${sourceMeta.badgeClass}`}>{sourceMeta.shortLabel}</span>
                                            <span className={`px-2 py-0.5 text-xs font-bold rounded ${getStatusBadge(issue.status)}`}>{getStatusLabel(issue.status)}</span>
                                            <span className={`px-2 py-0.5 text-xs font-bold rounded ${getRiskBadge(issue.riskLevel)}`}>위험도 {issue.riskLevel || 'Medium'}</span>
                                            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">{issue.date} {issue.time}</span>
                                            {issue.dueDate && (
                                                <span className="text-xs font-bold text-amber-700 dark:text-amber-300">기한 {issue.dueDate}</span>
                                            )}
                                        </div>
                                        <h4 className="text-lg font-bold text-slate-900 dark:text-white">{issue.location} - {issue.type}</h4>
                                    </div>
                                    <button onClick={() => deleteIssue(issue.id)} className="text-slate-400 hover:text-red-500"><svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" /></svg></button>
                                </div>
                                
                                <p className="text-slate-700 dark:text-slate-300 font-medium mb-4 flex-1">{issue.description}</p>
                                {onOpenLinkedInspection && issue.source === 'photo-inspector' && issue.linkedInspectionId && (
                                    <button type="button" className="mb-3 min-h-11 self-start rounded-lg border border-sky-600 px-3 text-sm font-bold text-sky-800 dark:text-sky-200"
                                        onClick={() => onOpenLinkedInspection(issue.linkedInspectionId!)}>
                                        연결된 원본 사진점검 열기 ↗
                                    </button>
                                )}

                                <StatusEvidenceActionPanel
                                    className="mb-4 grid grid-cols-1 gap-2 xl:grid-cols-3"
                                    cardClassName="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-3"
                                    titleClassName="mt-1 text-[11px] font-black text-slate-900 dark:text-white"
                                    descriptionClassName="mt-1 text-[11px] font-bold text-slate-600 dark:text-slate-400"
                                    items={[
                                        {
                                            key: `${issue.id}-status`,
                                            eyebrow: '지금 상태',
                                            title: issue.status === '조치 완료'
                                                ? '현장 보완이 마무리되어 종료 확인 단계입니다.'
                                                : issue.status === '조치 중'
                                                    ? '현재 보완이 진행 중이라 후속 확인이 필요한 상태입니다.'
                                                    : '아직 검토와 담당자 연결이 더 필요한 상태입니다.',
                                            tone: issue.status === '조치 완료' ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900/30 dark:bg-emerald-950/20' : issue.status === '조치 중' ? 'border-sky-200 bg-sky-50 dark:border-sky-900/30 dark:bg-sky-950/20' : 'border-rose-200 bg-rose-50 dark:border-rose-900/30 dark:bg-rose-950/20',
                                            eyebrowClassName: `text-[10px] font-black uppercase tracking-[0.16em] ${issue.status === '조치 완료' ? 'text-emerald-700 dark:text-emerald-400' : issue.status === '조치 중' ? 'text-sky-700 dark:text-sky-400' : 'text-rose-700 dark:text-rose-400'}`,
                                            description: `${issue.date} ${issue.time}`,
                                        },
                                        {
                                            key: `${issue.id}-evidence`,
                                            eyebrow: '판단 근거',
                                            title: `위험도 ${issue.riskLevel || 'Medium'} · 담당자 ${issue.responsiblePerson || '미지정'}`,
                                            description: issue.actionRequired || '조치 요구 문구가 아직 정리되지 않았습니다.',
                                            tone: BRAND_TONE.slate,
                                            eyebrowClassName: 'text-[10px] font-black uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400',
                                        },
                                        {
                                            key: `${issue.id}-action`,
                                            eyebrow: '다음 행동',
                                            title: issue.status === '조치 완료'
                                                ? '동일 유형이 반복되는지만 추적하면 됩니다.'
                                                : issue.status === '조치 중'
                                                    ? '조치 요구가 실제로 반영됐는지 완료 처리 전 한 번 더 확인하세요.'
                                                    : '담당자 지정과 조치 시작을 먼저 연결해 현장 대기 시간을 줄이세요.',
                                            tone: BRAND_TONE.indigo,
                                            eyebrowClassName: 'text-[10px] font-black uppercase tracking-[0.16em] text-indigo-700 dark:text-indigo-400',
                                        },
                                    ]}
                                />
                                
                                {issue.actionRequired && (
                                    <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-md text-sm text-slate-600 dark:text-slate-300 mb-4 border border-slate-200 dark:border-slate-800">
                                        <span className="font-bold text-slate-800 dark:text-slate-200 mr-2">조치 요구:</span> {issue.actionRequired}
                                    </div>
                                )}

                                <div className="flex items-center justify-between mt-auto pt-4 border-t border-slate-100 dark:border-slate-800">
                                    <div className="text-sm text-slate-500 dark:text-slate-400">
                                        담당자: <span className="font-semibold text-slate-800 dark:text-slate-200">{issue.responsiblePerson || '미지정'}</span>
                                    </div>
                                    <div className="flex gap-2">
                                        {issue.status !== '조치 완료' && (
                                            <button onClick={() => updateStatus(issue.id, '조치 완료')} className="px-3 py-1.5 bg-green-600 text-white text-sm font-bold rounded hover:bg-green-700 transition-colors shadow-sm">
                                                {BRAND_STATUS_LABELS.actionCompleted} 처리
                                            </button>
                                        )}
                                        {issue.status === '검토 필요' && (
                                            <button onClick={() => updateStatus(issue.id, '조치 중')} className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-bold rounded hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-sm">
                                                {BRAND_STATUS_LABELS.actionInProgress} 시작
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    ); }) : (
                        <div className="text-center py-16 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                            <div className="flex justify-center mb-4">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 text-slate-300 dark:text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                            </div>
                            <p className="text-slate-500 dark:text-slate-400 font-medium text-lg">등록된 지적사항이 없습니다.</p>
                            <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">위험성 평가 기록 분석 외 별도의 현장 지적사항을 관리해보세요.</p>
                        </div>
                    )}
                </div>
            </div>

            {/* Add Issue Modal */}
            {showAddModal && (
                <div
                    className="fixed inset-0 bg-black bg-opacity-50 z-[120] flex items-center justify-center p-4"
                    role="presentation"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) closeAddModal();
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="새 지적사항 등록"
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto p-6 animate-fade-in-up"
                    >
                        <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4">새 지적사항 등록</h3>
                        <InterpretationCardGrid
                            items={draftInterpretationCards}
                            className="mb-4 grid-cols-1"
                            cardClassName="border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950"
                            eyebrowClassName="text-slate-500 dark:text-slate-400"
                            titleClassName="text-slate-900 dark:text-white"
                            descriptionClassName="text-slate-600 dark:text-slate-300"
                        />
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">지적 출처</label>
                                <select
                                    value={newIssue.source || 'general-contractor'}
                                    onChange={e => setNewIssue({ ...newIssue, source: e.target.value as UnifiedIssueSource })}
                                    className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"
                                >
                                    <option value="general-contractor">원청·발주처 지적</option>
                                    <option value="external">외부감찰 (노동부·감독기관)</option>
                                    <option value="self">자체 순회점검</option>
                                    <option value="photo-inspector">사진점검 연계</option>
                                </select>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">발견 일자</label>
                                    <input type="date" value={newIssue.date} onChange={e => setNewIssue({...newIssue, date: e.target.value})} className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"/>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">개선 기한</label>
                                    <input type="date" value={newIssue.dueDate || ''} onChange={e => setNewIssue({...newIssue, dueDate: e.target.value})} className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"/>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">위치 (구역/층)</label>
                                <input type="text" placeholder="예: 103동 5층 슬라브" value={newIssue.location || ''} onChange={e => setNewIssue({...newIssue, location: e.target.value})} className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"/>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">유형</label>
                                <select value={newIssue.type} onChange={e => setNewIssue({...newIssue, type: e.target.value})} className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500">
                                    <option value="추락 위험">추락 위험</option>
                                    <option value="낙하물 위험">낙하물 위험</option>
                                    <option value="화재 위험">화재 위험</option>
                                    <option value="전기 위험">전기 위험</option>
                                    <option value="보호구 미착용">보호구 미착용</option>
                                    <option value="기타">기타</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">위험 등급</label>
                                <select value={newIssue.riskLevel || 'Medium'} onChange={e => setNewIssue({...newIssue, riskLevel: e.target.value as Issue['riskLevel']})} className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500">
                                    <option value="High">높음 (High)</option>
                                    <option value="Medium">보통 (Medium)</option>
                                    <option value="Low">낮음 (Low)</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">지적 내용</label>
                                <textarea rows={3} placeholder="상세 내용을 입력하세요" value={newIssue.description || ''} onChange={e => setNewIssue({...newIssue, description: e.target.value})} className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"></textarea>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">사진 첨부</label>
                                <input
                                    ref={issueImageInputRef}
                                    type="file"
                                    accept="image/*"
                                    capture="environment"
                                    onChange={handleIssueImageChange}
                                    className="hidden"
                                />
                                <button
                                    type="button"
                                    onClick={() => issueImageInputRef.current?.click()}
                                    className="px-3 py-2 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium rounded-md hover:bg-slate-200 dark:hover:bg-slate-700"
                                >
                                    📷 사진 첨부(카메라/갤러리)
                                </button>
                                {newIssue.image && (
                                    <div className="mt-3 flex items-center gap-3">
                                        <img src={`data:image/jpeg;base64,${newIssue.image}`} alt="지적사항 첨부" className="w-20 h-20 object-cover rounded-md border border-slate-200 dark:border-slate-700" />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setNewIssue({ ...newIssue, image: undefined });
                                                if (issueImageInputRef.current) issueImageInputRef.current.value = '';
                                            }}
                                            className="text-xs text-red-600 dark:text-red-400 hover:text-red-700 font-medium"
                                        >
                                            첨부 삭제
                                        </button>
                                    </div>
                                )}
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">조치 요구 사항</label>
                                <input type="text" placeholder="예: 즉시 난간 설치 요망" value={newIssue.actionRequired || ''} onChange={e => setNewIssue({...newIssue, actionRequired: e.target.value})} className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"/>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">담당자</label>
                                <input type="text" placeholder="담당자 이름" value={newIssue.responsiblePerson || ''} onChange={e => setNewIssue({...newIssue, responsiblePerson: e.target.value})} className="w-full border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-white rounded-md shadow-sm focus:ring-indigo-500 focus:border-indigo-500"/>
                            </div>
                        </div>
                        <div className="flex justify-end space-x-3 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                            <button onClick={closeAddModal} className="px-4 py-2 text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 font-semibold rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700">취소</button>
                            <button onClick={handleAddIssue} className="px-4 py-2 text-white bg-indigo-600 font-semibold rounded-lg hover:bg-indigo-700">등록</button>
                        </div>
                    </div>
                </div>
            )}

            {isAiAnalyzing && (
                <div className="fixed inset-0 bg-black bg-opacity-40 z-[60] flex items-center justify-center p-4">
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl p-6 flex flex-col items-center">
                        <Spinner />
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mt-2">외부 지적사항 문서를 AI가 분석 중입니다...</p>
                    </div>
                </div>
            )}
        </div>
    );
};

export default SiteIssueManagement;
