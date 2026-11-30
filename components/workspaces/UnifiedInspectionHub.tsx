import React, { Suspense, lazy, useEffect, useState } from 'react';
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

export type UnifiedInspectionTab = 'inspector' | 'issues' | 'compliance';

interface UnifiedInspectionHubProps {
    workerRecords: WorkerRecord[];
    onUnsavedChange?: (dirty: boolean) => void;
    onNavigateToPage: (page: Page) => void;
    initialTab?: UnifiedInspectionTab;
}

export const UnifiedInspectionHub: React.FC<UnifiedInspectionHubProps> = ({
    workerRecords,
    onUnsavedChange,
    onNavigateToPage,
    initialTab = 'inspector',
}) => {
    const [activeTab, setActiveTab] = useState<UnifiedInspectionTab>(initialTab);
    const [issueSummary, setIssueSummary] = useState(() =>
        summarizeUnifiedInspectionIssues(readUnifiedInspectionIssues().items),
    );
    const [bridgeNotice, setBridgeNotice] = useState<string>('');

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
                    <span className="psi-glass-hub-kicker">현장 핵심 · 사진·지적·이행 일원화</span>
                    <div>
                        <h1 className="psi-glass-hub-heading">사진점검 · 지적조치 통합 허브</h1>
                        <p className="psi-glass-hub-desc">
                            사진점검 분석 결과를 단일 통합 지적·개선 대장(원청·외부·자체 통합)으로 바로 발행하고 정기 이행점검까지 하나로 연결합니다.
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
                            onClick={() => setActiveTab('inspector')}
                        >
                            📷 사진점검 · AI 분석
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'issues'}
                            className={`psi-glass-tab ${activeTab === 'issues' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('issues')}
                        >
                            📋 통합 지적 · 개선조치 대장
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
                            onClick={() => setActiveTab('compliance')}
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
                            onUnsavedChange={onUnsavedChange}
                            onPublishIssueToRegister={(draft) => {
                                const res = publishPhotoInspectionToUnifiedIssues(draft);
                                if (!res.ok) {
                                    setBridgeNotice(res.warning || '통합 지적 대장에 등록하지 못했습니다.');
                                    return;
                                }
                                setBridgeNotice(
                                    `사진점검 결과('${res.issue?.location}')를 통합 지적·개선조치 대장으로 발행했습니다.`,
                                );
                                setActiveTab('issues');
                            }}
                        />
                    )}
                    {activeTab === 'issues' && (
                        <SiteIssueManagement
                            workerRecords={workerRecords}
                            onOpenInspector={() => setActiveTab('inspector')}
                        />
                    )}
                    {activeTab === 'compliance' && (
                        <FieldSafetyComplianceHub
                            workerRecords={workerRecords}
                            onOpenUnifiedIssues={() => setActiveTab('issues')}
                        />
                    )}
                </Suspense>
            </div>
        </div>
    );
};

export default UnifiedInspectionHub;
