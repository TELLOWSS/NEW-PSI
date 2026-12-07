import type { ReportWorkspacePosition } from '../../config/psiNavigationTrail';
import React, { Suspense, lazy, useEffect, useState } from 'react';
import type { Page, WorkerRecord } from '../../types';
import { Spinner } from '../Spinner';

const A4EducationMaterial = lazy(() => import('../../pages/A4EducationMaterial'));
const AdminTraining = lazy(() => import('../../pages/AdminTraining'));
const EducationReturn = lazy(() => import('../../pages/EducationReturn'));

export type UnifiedEducationTab = 'a4' | 'qr' | 'return';

interface UnifiedEducationHubProps {
    workerRecords: WorkerRecord[];
    onNavigateToPage: (page: Page) => void;
    initialTab?: UnifiedEducationTab;
    onPositionChange?: ReportWorkspacePosition<{ hub: 'education'; tab: UnifiedEducationTab }>;
}

export const UnifiedEducationHub: React.FC<UnifiedEducationHubProps> = ({
    workerRecords,
    onNavigateToPage,
    onPositionChange,
    initialTab = 'a4',
}) => {
    const [activeTab, setActiveTab] = useState<UnifiedEducationTab>(initialTab);
    useEffect(() => { onPositionChange?.({ hub: 'education', tab: activeTab }); }, [activeTab, onPositionChange]);
    const selectTab = (tab: UnifiedEducationTab) => {
        if (tab === activeTab) return;
        onPositionChange?.({ hub: 'education', tab }, true, { hub: 'education', tab: activeTab });
        setActiveTab(tab);
    };


    const handleHubNavigation = (page: Page) => {
        if (page === 'a4-education-material') {
            selectTab('a4');
            return;
        }
        if (page === 'admin-training') {
            selectTab('qr');
            return;
        }
        onNavigateToPage(page);
    };

    return (
        <div className="psi-glass-hub" data-psi-hub="unified-education">
            <header className="psi-glass-hub-bar is-compact-home-bar no-print">
                <div className="psi-glass-hub-title">
                    <h1 className="psi-glass-hub-heading">전파교육 · 서명</h1>
                    <span className="psi-storage-scope-pill hidden 2xl:inline-flex">로컬 교육 초안 · 서버 QR 전파</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="psi-glass-tabs" role="tablist" aria-label="전파교육 · 서명 작업 단계">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'a4'}
                            className={`psi-glass-tab ${activeTab === 'a4' ? 'is-active' : ''}`}
                            onClick={() => selectTab('a4')}
                        >
                            1. 한 장 교육자료 (A4 · PPTX)
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'qr'}
                            className={`psi-glass-tab ${activeTab === 'qr' ? 'is-active' : ''}`}
                            onClick={() => selectTab('qr')}
                        >
                            2. QR · 다국어 전파
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'return'}
                            className={`psi-glass-tab ${activeTab === 'return' ? 'is-active' : ''}`}
                            onClick={() => selectTab('return')}
                        >
                            3. 환류 · 서명 현황
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => onNavigateToPage('sapa-defense-center')}
                        className="psi-glass-pill-link"
                    >
                        🛡️ 이행체계 증빙 반영 →
                    </button>
                </div>
            </header>

            <div className="psi-glass-hub-body">
                <Suspense fallback={<div className="min-h-[260px] flex items-center justify-center"><Spinner /></div>}>
                    {activeTab === 'a4' && (
                        <A4EducationMaterial
                            embeddedInHub={true}
                            workerRecords={workerRecords}
                            onOpenTraining={() => selectTab('qr')}
                        />
                    )}
                    {activeTab === 'qr' && <AdminTraining />}
                    {activeTab === 'return' && (
                        <EducationReturn
                            workerRecords={workerRecords}
                            onNavigateToPage={handleHubNavigation}
                            embeddedInHub={true}
                        />
                    )}
                </Suspense>
            </div>
        </div>
    );
};

export default UnifiedEducationHub;
