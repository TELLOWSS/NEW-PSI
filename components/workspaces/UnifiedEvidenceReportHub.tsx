import type { FieldFlowEntry, FieldFlowNavigate } from '../../config/psiFieldFlow';
import type { ReportWorkspacePosition } from '../../config/psiNavigationTrail';
import React, { Suspense, lazy, useEffect, useState } from 'react';
import type { BriefingData, Page, RiskForecastData, WorkerRecord } from '../../types';
import { Spinner } from '../Spinner';

const AccidentBigDataHub = lazy(() => import('../../pages/AccidentBigDataHub'));
const MonthlyGuidanceReport = lazy(() => import('../../pages/MonthlyGuidanceReport'));
const Reports = lazy(() => import('../../pages/Reports'));
const PerformanceAnalysis = lazy(() => import('../../pages/PerformanceAnalysis'));

export type UnifiedEvidenceTab = 'bigdata' | 'guidance' | 'reports' | 'analytics';

interface UnifiedEvidenceReportHubProps {
    workerRecords: WorkerRecord[];
    analyticsRecords?: WorkerRecord[];
    loadState?: 'loading' | 'ready' | 'error';
    paperDecisions?: Record<string, import('../../utils/psiPaperReview').Verdict>;
    paperKeyByRecordId?: Record<string, string>;
    workspaceLinkedCount?: number;
    briefingData: BriefingData | null;
    setBriefingData: React.Dispatch<React.SetStateAction<BriefingData | null>>;
    forecastData: RiskForecastData | null;
    setForecastData: React.Dispatch<React.SetStateAction<RiskForecastData | null>>;
    onNavigateToPage: FieldFlowNavigate;
    onOpenRecord?: (record: WorkerRecord) => void;
    onCommitWorkerUuidLinks?: (updatedRecords: WorkerRecord[]) => Promise<number>;
    initialTab?: UnifiedEvidenceTab;
    onPositionChange?: ReportWorkspacePosition<{ hub: 'evidence'; tab: UnifiedEvidenceTab }>;
}

export const UnifiedEvidenceReportHub: React.FC<UnifiedEvidenceReportHubProps> = ({
    workerRecords,
    analyticsRecords = workerRecords, loadState = "ready", paperDecisions, paperKeyByRecordId, workspaceLinkedCount = 0,
    briefingData,
    setBriefingData,
    forecastData,
    setForecastData,
    onNavigateToPage,
    onOpenRecord,
    onCommitWorkerUuidLinks,
    onPositionChange,
    initialTab = 'bigdata',
}) => {
    const [activeTab, setActiveTab] = useState<UnifiedEvidenceTab>(initialTab);
    useEffect(() => { onPositionChange?.({ hub: 'evidence', tab: activeTab }); }, [activeTab, onPositionChange]);
    const selectTab = (tab: UnifiedEvidenceTab) => {
        if (tab === activeTab) return;
        onPositionChange?.({ hub: 'evidence', tab }, true, { hub: 'evidence', tab: activeTab });
        setActiveTab(tab);
    };


    const handleHubNavigation = (page: Page, entry?: FieldFlowEntry) => {
        if (page === 'monthly-guidance-report') {
            selectTab('guidance');
            return;
        }
        if (page === 'reports') {
            selectTab('reports');
            return;
        }
        if (page === 'performance-analysis') {
            selectTab('analytics');
            return;
        }
        onNavigateToPage(page, entry);
    };

    return (
        <div className="psi-glass-hub" data-psi-hub="unified-evidence">
            <header className="psi-glass-hub-bar is-compact-home-bar no-print">
                <div className="psi-glass-hub-title">
                    <h1 className="psi-glass-hub-heading">동종재해 · 증빙리포트</h1>
                    <span className="psi-storage-scope-pill hidden 2xl:inline-flex">로컬 사례 DB · PDF/ZIP 생성</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="psi-glass-tabs" role="tablist" aria-label="동종재해 · 증빙리포트 탭 선택">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'bigdata'}
                            className={`psi-glass-tab ${activeTab === 'bigdata' ? 'is-active' : ''}`}
                            onClick={() => selectTab('bigdata')}
                        >
                            📊 동종재해 사례 DB
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'guidance'}
                            className={`psi-glass-tab ${activeTab === 'guidance' ? 'is-active' : ''}`}
                            onClick={() => selectTab('guidance')}
                        >
                            🗓️ 주기별 계도 리포트
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'reports'}
                            className={`psi-glass-tab ${activeTab === 'reports' ? 'is-active' : ''}`}
                            onClick={() => selectTab('reports')}
                        >
                            📦 제출용 증빙 · 분석 리포트
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'analytics'}
                            className={`psi-glass-tab ${activeTab === 'analytics' ? 'is-active' : ''}`}
                            onClick={() => selectTab('analytics')}
                        >
                            📈 현장·공종·근로자 통계
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => onNavigateToPage('sapa-defense-center')}
                        className="psi-glass-pill-link"
                    >
                        🛡️ 안전보건 이행 증빙 ZIP →
                    </button>
                </div>
            </header>

            <div className="psi-glass-hub-body">
                {(activeTab === 'bigdata' || activeTab === 'analytics' || activeTab === 'reports') && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300 p-3 text-sm dark:text-slate-200" role="status">
                        <span>{loadState === 'loading' ? '저장 기록을 불러오는 중입니다.' : loadState === 'error'
                            ? '저장 기록 읽기 실패 · 현재 연결한 자료만 표시합니다. 브라우저 저장소를 확인해 주세요.'
                            : '저장 기록 ' + workerRecords.length.toLocaleString() + '건 · 수기 작업대 ' + workspaceLinkedCount.toLocaleString() + '건 · 중복 ID 통합 후 ' + analyticsRecords.length.toLocaleString() + '건'}</span>
                        {analyticsRecords.length === 0 && loadState !== 'loading' ?
                            <button type="button" className="font-bold underline" onClick={() => onNavigateToPage('ocr-analysis')}>수기 분석에서 월별 자료 연결</button>
                            : activeTab === 'bigdata' && <button type="button" className="font-bold underline" onClick={() => selectTab('analytics')}>위험성평가 통계 보기 →</button>}
                    </div>
                )}
                <Suspense fallback={<div className="min-h-[260px] flex items-center justify-center"><Spinner /></div>}>
                    {activeTab === 'bigdata' && (
                        <AccidentBigDataHub
                            workerRecords={analyticsRecords}
                            onNavigateToPage={handleHubNavigation}
                            embeddedInHub={true}
                        />
                    )}
                    {activeTab === 'guidance' && (
                        <MonthlyGuidanceReport
                            workerRecords={analyticsRecords}
                            workspaceLinkedCount={workspaceLinkedCount}
                            onNavigateToPage={handleHubNavigation}
                            embeddedInHub={true}
                        />
                    )}
                    {activeTab === 'reports' && (
                        <Reports
                            workerRecords={analyticsRecords}
                            workspaceLinkedCount={workspaceLinkedCount}
                            briefingData={briefingData}
                            setBriefingData={setBriefingData}
                            forecastData={forecastData}
                            setForecastData={setForecastData}
                            onNavigateToPage={handleHubNavigation}
                            embeddedInHub={true}
                        />
                    )}
                    {activeTab === 'analytics' && (
                        <PerformanceAnalysis
                            workerRecords={analyticsRecords}
                            paperDecisions={paperDecisions}
                            paperKeyByRecordId={paperKeyByRecordId}
                            workspaceLinkedCount={workspaceLinkedCount}
                            onOpenRecord={onOpenRecord}
                            onCommitWorkerUuidLinks={workspaceLinkedCount ? undefined : onCommitWorkerUuidLinks}
                            embeddedInHub={true}
                        />
                    )}
                </Suspense>
            </div>
        </div>
    );
};

export default UnifiedEvidenceReportHub;
