import type { ReportWorkspacePosition, WorkspacePosition } from '../../config/psiNavigationTrail';
import type { ExternalActionTarget } from '../../pages/SafetyInspector';
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { Page, WorkerRecord } from '../../types';
import {
    publishPhotoInspectionToUnifiedIssues,
    readUnifiedInspectionIssues,
    summarizeUnifiedInspectionIssues,
} from '../../utils/unifiedInspectionIssueStore';
import { SITE_ISSUES_UPDATED_EVENT } from '../../utils/siteIssueStorage';
import { Spinner } from '../Spinner';

const SafetyInspector = lazy(() => import('../../pages/SafetyInspector'));
const SiteIssueManagement = lazy(() => import('../../pages/SiteIssueManagement'));
const FieldSafetyComplianceHub = lazy(() => import('../../pages/FieldSafetyComplianceHub'));
const InspectorGlobalActionRegister = lazy(() => import('../inspector/InspectorGlobalActionRegister'));

export type UnifiedInspectionTab = 'inspector' | 'issues' | 'compliance';
export type UnifiedIssueSubView = 'site-ledger' | 'hq-sla';

interface UnifiedInspectionHubProps {
    workerRecords: WorkerRecord[];
    onUnsavedChange?: (dirty: boolean) => void;
    onNavigateToPage: (page: Page) => void;
    initialTab?: UnifiedInspectionTab;
    initialRegisterView?: UnifiedIssueSubView;
    initialActionTarget?: ExternalActionTarget | null;
    onPositionChange?: ReportWorkspacePosition<Extract<WorkspacePosition, { hub: 'inspection' }>>;
}

export const UnifiedInspectionHub: React.FC<UnifiedInspectionHubProps> = ({
    workerRecords,
    onUnsavedChange,
    onNavigateToPage,
    initialTab = 'inspector',
    initialRegisterView = 'site-ledger',
    initialActionTarget = null,
    onPositionChange,
}) => {
    const [activeTab, setActiveTab] = useState<UnifiedInspectionTab>(initialTab);
    const [issueRegisterView, setIssueRegisterView] = useState<UnifiedIssueSubView>(initialRegisterView);
    const [resumeActionTarget, setResumeActionTarget] = useState<ExternalActionTarget | null>(initialActionTarget);
    const [issueSummary, setIssueSummary] = useState(() =>
        summarizeUnifiedInspectionIssues(readUnifiedInspectionIssues().items),
    );
    const [bridgeNotice, setBridgeNotice] = useState<string>('');
    const inspectorDirty = useRef(false);
    const reportInspectorDirty = useCallback((dirty: boolean) => {
        inspectorDirty.current = dirty;
        onUnsavedChange?.(dirty);
    }, [onUnsavedChange]);

    useEffect(() => {
        onPositionChange?.({ hub: 'inspection', tab: activeTab, register: issueRegisterView, target: resumeActionTarget });
    }, [activeTab, issueRegisterView, resumeActionTarget, onPositionChange]);

    const moveToInspection = (tab: UnifiedInspectionTab, register = issueRegisterView, target: ExternalActionTarget | null = null, sourceTarget = resumeActionTarget) => {
        if (tab === activeTab && register === issueRegisterView && target === resumeActionTarget) return;
        onPositionChange?.(
            { hub: 'inspection', tab, register, target },
            true,
            { hub: 'inspection', tab: activeTab, register: issueRegisterView, target: sourceTarget },
        );
        setIssueRegisterView(register);
        setResumeActionTarget(target);
        setActiveTab(tab);
    };

    const switchInspectionTab = (next: UnifiedInspectionTab) => {
        if (next === activeTab) return;
        if (activeTab === 'inspector' && inspectorDirty.current &&
            !window.confirm('저장하지 않은 사진점검 또는 조치 초안이 있습니다. 저장하지 않고 다른 탭으로 이동할까요?')) return;
        reportInspectorDirty(false);
        moveToInspection(next);
    };

    useEffect(() => {
        const refreshIssues = () => {
            setIssueSummary(
                summarizeUnifiedInspectionIssues(readUnifiedInspectionIssues().items),
            );
        };
        refreshIssues();
        window.addEventListener(SITE_ISSUES_UPDATED_EVENT, refreshIssues);
        window.addEventListener('storage', refreshIssues);
        return () => {
            window.removeEventListener(SITE_ISSUES_UPDATED_EVENT, refreshIssues);
            window.removeEventListener('storage', refreshIssues);
        };
    }, []);

    return (
        <div className="psi-glass-hub" data-psi-hub="unified-inspection">
            <header className="psi-glass-hub-bar no-print">
                <div className="psi-glass-hub-title">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="psi-glass-hub-kicker">현장 핵심 · 사진·지적·개선관제 일원화</span>
                        <span className="psi-storage-scope-pill">로컬 대장 + 서버 사진조치 SLA</span>
                    </div>
                    <div>
                        <h1 className="psi-glass-hub-heading">사진점검 · 지적조치 통합 허브</h1>
                        <p className="psi-glass-hub-desc">
                            현장 사진점검에서 발행한 조치, 본사·전현장 사진조치 SLA 관제, 원청·외부·자체 지적 대장을 단일 허브에서 일원화합니다.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="psi-glass-tabs" role="tablist" aria-label="사진점검 · 지적조치 영역 선택">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'inspector'}
                            className={`psi-glass-tab ${activeTab === 'inspector' ? 'is-active' : ''}`}
                            onClick={() => switchInspectionTab('inspector')}
                        >
                            📷 현장 사진점검
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'issues'}
                            className={`psi-glass-tab ${activeTab === 'issues' ? 'is-active' : ''}`}
                            onClick={() => switchInspectionTab('issues')}
                        >
                            📋 통합 지적 · 개선관제
                            {issueSummary.pendingTotal > 0 && (
                                <span className="ml-1.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">
                                    {issueSummary.pendingTotal}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'compliance'}
                            className={`psi-glass-tab ${activeTab === 'compliance' ? 'is-active' : ''}`}
                            onClick={() => switchInspectionTab('compliance')}
                        >
                            ✅ 정기 이행점검 · 행동코칭
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => onNavigateToPage('sapa-defense-center')}
                        className="psi-glass-pill-link"
                    >
                        🛡️ 이행체계 증빙 연계 →
                    </button>
                </div>
            </header>

            {bridgeNotice && (
                <div
                    role="status"
                    className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300/80 bg-emerald-50/90 px-4 py-2.5 text-xs font-extrabold text-emerald-900 shadow-sm dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-100"
                >
                    <span>{bridgeNotice}</span>
                    <button
                        type="button"
                        onClick={() => setBridgeNotice('')}
                        className="rounded-lg px-2 py-1 text-xs font-bold hover:bg-emerald-200/50 dark:hover:bg-emerald-800/50"
                        aria-label="알림 닫기"
                    >
                        닫기
                    </button>
                </div>
            )}

            <div className="psi-glass-hub-body">
                <Suspense fallback={<div className="min-h-[260px] flex items-center justify-center"><Spinner /></div>}>
                    {activeTab === 'inspector' && (
                        <SafetyInspector
                            embeddedInHub={true}
                            externalActionTarget={resumeActionTarget}
                            onOpenHqRegister={() => {
                                moveToInspection('issues', 'hq-sla');
                            }}
                            onUnsavedChange={reportInspectorDirty}
                            onPublishIssueToRegister={(draft) => {
                                const res = publishPhotoInspectionToUnifiedIssues(draft);
                                if (!res.ok) {
                                    setBridgeNotice(res.warning || '통합 지적 대장에 등록하지 못했습니다.');
                                    return;
                                }
                                setBridgeNotice(
                                    `사진점검 결과('${res.issue?.location}')를 통합 지적·개선관제 대장으로 발행했습니다.`,
                                );
                                moveToInspection('issues', 'site-ledger', null,
                                    draft.inspectionId ? { inspectionId: draft.inspectionId, token: Date.now() } : null);
                            }}
                        />
                    )}
                    {activeTab === 'issues' && (
                        <div className="space-y-4">
                            <div className="psi-issues-subview-bar no-print" data-psi-issues-subview="true">
                                <div className="psi-issues-subview-tabs" role="tablist" aria-label="통합 지적·개선관제 세부 보기">
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={issueRegisterView === 'site-ledger'}
                                        onClick={() => moveToInspection('issues', 'site-ledger')}
                                        className={`psi-issues-subtab ${issueRegisterView === 'site-ledger' ? 'is-active' : ''}`}
                                    >
                                        <span>📋 현장 통합 지적 · 시정 대장</span>
                                        <small>원청·외부·자체·사진발행 통합, 공문 AI 추출</small>
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={issueRegisterView === 'hq-sla'}
                                        onClick={() => moveToInspection('issues', 'hq-sla')}
                                        className={`psi-issues-subtab ${issueRegisterView === 'hq-sla' ? 'is-active' : ''}`}
                                    >
                                        <span>🏢 본사 · 전현장 사진조치 SLA 관제</span>
                                        <small>사진점검 서버 기반 이행률·기한초과·재점검 추적</small>
                                    </button>
                                </div>
                                {issueRegisterView === 'hq-sla' && (
                                    <button
                                        type="button"
                                        onClick={() => switchInspectionTab('inspector')}
                                        className="psi-glass-pill-link shrink-0"
                                    >
                                        ← 현장 사진점검으로
                                    </button>
                                )}
                            </div>

                            {issueRegisterView === 'site-ledger' ? (
                                <SiteIssueManagement
                                    workerRecords={workerRecords}
                                    onOpenInspector={() => switchInspectionTab('inspector')}
                                    onOpenLinkedInspection={inspectionId => {
                                        moveToInspection('inspector', issueRegisterView, { inspectionId, token: Date.now() });
                                    }}
                                />
                            ) : (
                                <section className="psi-glass-hq-register-shell" aria-label="본사 · 전현장 사진조치 SLA 관제">
                                    <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <p className="text-[11px] font-black tracking-wider text-teal-700 dark:text-teal-300 uppercase">
                                                HQ · Multi-Site Photo Action SLA
                                            </p>
                                            <h2 className="mt-0.5 text-lg font-black text-slate-900 dark:text-slate-100">
                                                여러 현장의 사진점검 미결 조치·기한 초과·재점검 대기를 통합 관제합니다
                                            </h2>
                                            <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                                기존 사진점검 내부에 중첩되어 있던 본사 관제 기능을 통합 지적·개선관제 탭으로 일원화했습니다. 각 조치 카드를 누르면 해당 원점검 재점검 화면으로 즉시 이동합니다.
                                            </p>
                                        </div>
                                    </div>
                                    <InspectorGlobalActionRegister
                                        defaultOpen={true}
                                        blocked={false}
                                        onOpenAction={(inspectionId, actionId) => {
                                            moveToInspection('inspector', issueRegisterView, { inspectionId, actionId, token: Date.now() });
                                        }}
                                    />
                                </section>
                            )}
                        </div>
                    )}
                    {activeTab === 'compliance' && (
                        <FieldSafetyComplianceHub
                            workerRecords={workerRecords}
                            onOpenUnifiedIssues={() => {
                                moveToInspection('issues', 'site-ledger');
                            }}
                        />
                    )}
                </Suspense>
            </div>
        </div>
    );
};

export default UnifiedInspectionHub;
