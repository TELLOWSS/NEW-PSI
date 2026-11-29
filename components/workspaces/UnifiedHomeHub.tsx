import React, { Suspense, lazy, useEffect, useState } from 'react';
import type { Page, SafetyCheckRecord, WorkerRecord } from '../../types';
import type { NexusViewState } from '../../pages/SafetyNexus';
import type { OperationsViewState } from '../dashboard/PrecisionOperationsBoard';
import { Spinner } from '../Spinner';

const SafetyNexus = lazy(() => import('../../pages/SafetyNexus'));
const Dashboard = lazy(() => import('../../pages/Dashboard'));

export type UnifiedHomeTab = 'nexus' | 'ops';

interface UnifiedHomeHubProps {
    workerRecords: WorkerRecord[];
    safetyCheckRecords: SafetyCheckRecord[];
    loadState: 'loading' | 'ready' | 'error';
    initialTrade: string;
    initialView: NexusViewState | null;
    onViewChange: (view: NexusViewState | null) => void;
    dashboardReturnTrade: string;
    dashboardView: OperationsViewState | null;
    onSetDashboardView: (view: OperationsViewState | null) => void;
    onSetDashboardReturnTrade: (trade: string) => void;
    onSetNexusInitialTrade: (trade: string) => void;
    onNavigateToPage: (page: Page) => void;
    onOpenRecord: (record: WorkerRecord, source?: 'ocr-analysis') => void;
}

const readAuthority = (): 'hq' | 'field' => {
    if (typeof window === 'undefined' || !window.localStorage) return 'hq';
    return window.localStorage.getItem('psi_nexus_workspace_authority_v1') === 'field' ? 'field' : 'hq';
};

export const UnifiedHomeHub: React.FC<UnifiedHomeHubProps> = ({
    workerRecords,
    safetyCheckRecords,
    loadState,
    initialTrade,
    initialView,
    onViewChange,
    dashboardReturnTrade,
    dashboardView,
    onSetDashboardView,
    onSetDashboardReturnTrade,
    onSetNexusInitialTrade,
    onNavigateToPage,
    onOpenRecord,
}) => {
    const [authority, setAuthority] = useState<'hq' | 'field'>(() => readAuthority());
    const [activeTab, setActiveTab] = useState<UnifiedHomeTab>(() =>
        readAuthority() === 'field' ? 'ops' : 'nexus',
    );

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const syncAuthority = () => {
            const next = readAuthority();
            setAuthority(next);
            setActiveTab(next === 'field' ? 'ops' : 'nexus');
        };
        window.addEventListener('psi-nexus-authority-updated', syncAuthority);
        window.addEventListener('storage', syncAuthority);
        return () => {
            window.removeEventListener('psi-nexus-authority-updated', syncAuthority);
            window.removeEventListener('storage', syncAuthority);
        };
    }, []);

    return (
        <div className="psi-glass-hub" data-psi-hub="unified-home">
            <header className="psi-glass-hub-bar no-print">
                <div className="psi-glass-hub-title">
                    <span className="psi-glass-hub-kicker">
                        {authority === 'hq' ? '본사 · 경영진 관제' : '현장 실행 모드'}
                    </span>
                    <div>
                        <h1 className="psi-glass-hub-heading">안전지능 홈</h1>
                        <p className="psi-glass-hub-desc">
                            {activeTab === 'nexus'
                                ? '전 현장 위험 맥락·황금구체 안전지능 네트워크를 한눈에 탐색합니다.'
                                : '오늘 즉시 처리할 승인·위험·지적 우선순위를 바로 확인합니다.'}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="psi-glass-tabs" role="tablist" aria-label="안전지능 홈 보기 전환">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'nexus'}
                            className={`psi-glass-tab ${activeTab === 'nexus' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('nexus')}
                        >
                            ✨ 안전지능 황금구체
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'ops'}
                            className={`psi-glass-tab ${activeTab === 'ops' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('ops')}
                        >
                            📋 현장 오늘 할 일
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => onNavigateToPage('sapa-defense-center')}
                        className="psi-glass-pill-link"
                    >
                        🛡️ 중대재해 방어 카드 →
                    </button>
                </div>
            </header>

            <div className="psi-glass-hub-body">
                <Suspense fallback={<div className="min-h-[260px] flex items-center justify-center"><Spinner /></div>}>
                    {activeTab === 'nexus' ? (
                        <SafetyNexus
                            workerRecords={workerRecords}
                            loadState={loadState}
                            initialTrade={initialTrade}
                            initialView={initialView}
                            onViewChange={onViewChange}
                            onNavigateToPage={onNavigateToPage}
                            onReturnDashboard={(trade) => {
                                onSetDashboardReturnTrade(trade);
                                setActiveTab('ops');
                            }}
                            onOpenRecord={(record) => onOpenRecord(record)}
                        />
                    ) : (
                        <Dashboard
                            workerRecords={workerRecords}
                            safetyCheckRecords={safetyCheckRecords}
                            setCurrentPage={onNavigateToPage}
                            initialTrade={dashboardReturnTrade}
                            initialView={dashboardView}
                            onOpenRecord={(record) => onOpenRecord(record, 'ocr-analysis')}
                            onOpenNexus={(trade, view) => {
                                onSetDashboardView(view);
                                onSetNexusInitialTrade(trade);
                                onViewChange(initialView?.trade === trade ? initialView : null);
                                setActiveTab('nexus');
                            }}
                        />
                    )}
                </Suspense>
            </div>
        </div>
    );
};

export default UnifiedHomeHub;
