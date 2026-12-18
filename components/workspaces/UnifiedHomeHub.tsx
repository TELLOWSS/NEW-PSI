import {PsiDaily, ReviewBadge, type HomeLaunch} from './PsiDaily';
import type { DashboardPosition, ReportWorkspacePosition } from '../../config/psiNavigationTrail';
import type { FieldFlowNavigate } from '../../config/psiFieldFlow';
import { nextNexusEntryView } from '../../utils/nexusEntryView';
import { PSI_BRAND } from '../../lib/brand/ridgeline.mjs';
import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SafetyCheckRecord, WorkerRecord } from '../../types';
import type { NexusViewState } from '../../pages/SafetyNexus';
import type { OperationsViewState } from '../dashboard/PrecisionOperationsBoard';
import { Spinner } from '../Spinner';

const SafetyNexus = lazy(() => import('../../pages/SafetyNexus'));
const Dashboard = lazy(() => import('../../pages/Dashboard'));

export type UnifiedHomeTab = 'nexus' | 'ops';

interface UnifiedHomeHubProps {
    entry?: import('../../config/psiFieldFlow').HomeEntry;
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
    onNavigateToPage: FieldFlowNavigate;
    onNavigateFromSphere?: FieldFlowNavigate;
    resumeSphere?: boolean;
    restoreTab?: UnifiedHomeTab;
    initialDashboardPosition?: DashboardPosition;
    onDashboardPositionChange?: (position: DashboardPosition) => void;
    onPositionChange?: ReportWorkspacePosition<{ hub: 'home'; tab: UnifiedHomeTab }>;
    onBoardPositionChange?: (trade: string, view: OperationsViewState) => void;
    onOpenRecord: (record: WorkerRecord, source?: 'ocr-analysis') => void;
}

const readAuthority = (): 'hq' | 'field' => {
    if (typeof window === 'undefined' || !window.localStorage) return 'hq';
    return window.localStorage.getItem('psi_nexus_workspace_authority_v1') === 'field' ? 'field' : 'hq';
};

export const UnifiedHomeHub: React.FC<UnifiedHomeHubProps> = ({
    entry, workerRecords,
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
    onNavigateFromSphere,
    resumeSphere,
    restoreTab,
    initialDashboardPosition,
    onDashboardPositionChange,
    onPositionChange,
    onBoardPositionChange,
    onOpenRecord,
}) => {
    const [authority, setAuthority] = useState<'hq' | 'field'>(() => readAuthority());
    const [siteId, setSiteId] = useState<string | undefined>(() => initialView?.workspaceRole===authority ? initialView.siteScope : undefined);
    const [quick,setQuick]=useState(entry==='home-quick'&&authority==='field');
    const [launch, setLaunch] = useState<HomeLaunch | undefined>(entry==='home-review' ? {kind:'photo'} : undefined);
    const [activeTab, setActiveTab] = useState<UnifiedHomeTab>(() =>
        restoreTab ?? (entry ? entry === 'home-review' ? 'nexus' : 'ops' : readAuthority() === 'field' && !resumeSphere && initialView?.priority !== 'recheck-all' ? 'ops' : 'nexus'),
    );

    const authorityRef = useRef(authority);
    const bodyRef = useRef<HTMLDivElement>(null);
    const scrollByTab = useRef<Partial<Record<UnifiedHomeTab, number>>>({});
    const restoreInternalTab = useRef(false);
    const operationsSelection = useRef<{ trade: string; view: OperationsViewState } | null>(null);
    const dashboardPosition = useRef(initialDashboardPosition);
    const saveDashboardPosition = useCallback((position: DashboardPosition) => {
        dashboardPosition.current = position;
        onDashboardPositionChange?.(position);
    }, [onDashboardPositionChange]);
    const saveOperationsSelection = useCallback((trade: string, view: OperationsViewState) => {
        operationsSelection.current = { trade, view };
        onBoardPositionChange?.(trade, view);
    }, [onBoardPositionChange]);

    useEffect(() => { onPositionChange?.({ hub: 'home', tab: activeTab }); }, [activeTab, onPositionChange]);

    const switchTab = (next: UnifiedHomeTab) => {
        if (next === activeTab) return;
        onPositionChange?.({ hub: 'home', tab: next }, true, { hub: 'home', tab: activeTab });
        const scroll = bodyRef.current?.closest<HTMLElement>('#psi-main-content');
        if (scroll) scrollByTab.current[activeTab] = scroll.scrollTop;
        restoreInternalTab.current = true;
        setActiveTab(next);
    };

    useLayoutEffect(() => {
        // The app shell owns page-entry scroll; this hub restores only switches inside the page.
        if (!restoreInternalTab.current) return;
        restoreInternalTab.current = false;
        const body = bodyRef.current;
        const scroll = body?.closest<HTMLElement>('#psi-main-content');
        if (!body || !scroll) return;
        const target = scrollByTab.current[activeTab] ?? 0;
        let stopped = false;
        const stop = () => {
            stopped = true;
            observer.disconnect();
            clearTimeout(timer);
            scroll.removeEventListener('wheel', stop);
            scroll.removeEventListener('touchstart', stop);
            scroll.removeEventListener('keydown', stop);
        };
        const restore = () => {
            if (stopped || scroll.scrollHeight - scroll.clientHeight < target) return;
            scroll.scrollTo({ top: target, behavior: 'instant' });
            stop();
        };
        const observer = new ResizeObserver(restore);
        const timer = setTimeout(() => {
            if (!stopped) scroll.scrollTo({ top: target, behavior: 'instant' });
            stop();
        }, 2000);
        observer.observe(body);
        scroll.addEventListener('wheel', stop, { passive: true });
        scroll.addEventListener('touchstart', stop, { passive: true });
        scroll.addEventListener('keydown', stop);
        restore();
        return stop;
    }, [activeTab]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const syncAuthority = (event: Event) => {
            if (event instanceof StorageEvent && event.key !== null && event.key !== 'psi_nexus_workspace_authority_v1') return;
            const next = readAuthority();
            if (authorityRef.current === next) return;
            authorityRef.current = next;
            scrollByTab.current = {};
            operationsSelection.current = null;
            dashboardPosition.current = undefined;
            setQuick(false);
            setAuthority(next);
            setSiteId(undefined);
            setLaunch(undefined);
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
            <header className="psi-glass-hub-bar is-compact-home-bar no-print">
                <div className="psi-glass-hub-title">
                    <span className="psi-glass-hub-kicker">
                        {PSI_BRAND.descriptor}
                    </span>
                    <h1 className="psi-glass-hub-heading">{authority === 'hq' ? PSI_BRAND.hq : PSI_BRAND.field}</h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <a href={PSI_BRAND.experience} className="psi-glass-pill-link">
                        PSI 소개 · 한 현장의 한 달
                    </a>
                    <div className="psi-glass-tabs" role="tablist" aria-label="위험관리 홈 보기 전환">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'nexus'}
                            data-testid="psi-home-nexus-tab"
                            className={`psi-glass-tab ${activeTab === 'nexus' ? 'is-active' : ''}`}
                            onClick={() => {
                                if (activeTab === 'nexus') return;
                                setLaunch(undefined);
                                // Leave role switches and ordinary tab restoration alone.
                                // An explicit return from a daily task should reopen the sphere.
                                if (launch && launch.kind!=='orb' && initialView?.workspaceRole===authority) {
                                    scrollByTab.current.nexus=0;
                                    onViewChange({...initialView,workspaceView:authority==='field'?'field_sphere':'hq_command',workbenchTrail:[]});
                                }
                                switchTab('nexus');
                            }}
                        >
                            3D 위험 관제
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'ops'}
                            data-testid="psi-home-ops-tab"
                            className={`psi-glass-tab ${activeTab === 'ops' ? 'is-active' : ''}`}
                            onClick={() => switchTab('ops')}
                        >
                            오늘 확인할 일{authority==='hq'&&activeTab==='nexus'&&<ReviewBadge siteId={siteId}/>}
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => onNavigateToPage('sapa-defense-center')}
                        className="psi-glass-pill-link"
                    >
                        🛡️ 안전보건 이행체계 →
                    </button>
                </div>
            </header>

            <div className="psi-glass-hub-body" ref={bodyRef}>
                <Suspense fallback={<div className="min-h-[260px] flex items-center justify-center"><Spinner /></div>}>
                    {activeTab === 'nexus' ? (
                        <SafetyNexus key={authority}
                            launch={launch} onReturnTasks={()=>switchTab('ops')} onScopeChange={setSiteId} homeSiteId={siteId}
                            workerRecords={workerRecords}
                            loadState={loadState}
                            initialTrade={initialTrade}
                            initialView={initialView}
                            initialRole={authority}
                            resumeSphere
                            onViewChange={onViewChange}
                            onNavigateToPage={onNavigateToPage}
                            onNavigateFromSphere={onNavigateFromSphere}
                            onReturnDashboard={(trade) => {
                                onSetDashboardReturnTrade(operationsSelection.current?.trade ?? trade);
                                switchTab('ops');
                            }}
                            onOpenRecord={(record) => onOpenRecord(record)}
                        />
                    ) : (
                        <>
                        <PsiDaily quick={quick} onQuickOpen={()=>setQuick(false)} key={authority+':'+siteId} role={authority} siteId={siteId} selectSite={setSiteId} navigate={onNavigateToPage}
                            open={target=>{scrollByTab.current.nexus=0;setLaunch(target);switchTab('nexus');}}/>
                        <Dashboard
                            workerRecords={workerRecords}
                            safetyCheckRecords={safetyCheckRecords}
                            setCurrentPage={onNavigateToPage}
                            initialTrade={operationsSelection.current?.trade ?? dashboardReturnTrade}
                            initialView={operationsSelection.current?.view ?? dashboardView}
                            onOperationsViewChange={saveOperationsSelection}
                            initialDashboardPosition={dashboardPosition.current}
                            onDashboardPositionChange={saveDashboardPosition}
                            onOpenRecord={(record) => onOpenRecord(record, 'ocr-analysis')}
                            onOpenNexus={(trade, view, purpose) => {
                                setLaunch(undefined);
                                onSetDashboardView(view);
                                onSetNexusInitialTrade(trade);
                                switchTab('nexus');
                                onViewChange(nextNexusEntryView(initialView, trade, purpose));
                            }}
                        />
                        </>
                    )}
                </Suspense>
            </div>
        </div>
    );
};

export default UnifiedHomeHub;
