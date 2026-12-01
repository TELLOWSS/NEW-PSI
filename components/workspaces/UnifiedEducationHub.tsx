import React, { Suspense, lazy, useState } from 'react';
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
}

export const UnifiedEducationHub: React.FC<UnifiedEducationHubProps> = ({
    workerRecords,
    onNavigateToPage,
    initialTab = 'a4',
}) => {
    const [activeTab, setActiveTab] = useState<UnifiedEducationTab>(initialTab);

    const handleHubNavigation = (page: Page) => {
        if (page === 'a4-education-material') {
            setActiveTab('a4');
            return;
        }
        if (page === 'admin-training') {
            setActiveTab('qr');
            return;
        }
        onNavigateToPage(page);
    };

    return (
        <div className="psi-glass-hub" data-psi-hub="unified-education">
            <header className="psi-glass-hub-bar no-print">
                <div className="psi-glass-hub-title">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="psi-glass-hub-kicker">현장 핵심 · 교육 전파</span>
                        <span className="psi-storage-scope-pill">로컬 교육 초안 · 서버 QR 전파</span>
                    </div>
                    <div>
                        <h1 className="psi-glass-hub-heading">전파교육 · 서명 통합 허브</h1>
                        <p className="psi-glass-hub-desc">
                            한 장 교육자료(A4·PPTX) 작성부터 다국어 QR 전파, 서명·실천 환류 추적까지 한 화면에서 완결합니다.
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="psi-glass-tabs" role="tablist" aria-label="전파교육 · 서명 작업 단계">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'a4'}
                            className={`psi-glass-tab ${activeTab === 'a4' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('a4')}
                        >
                            1. 한 장 교육자료 (A4 · PPTX)
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'qr'}
                            className={`psi-glass-tab ${activeTab === 'qr' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('qr')}
                        >
                            2. QR · 다국어 전파
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'return'}
                            className={`psi-glass-tab ${activeTab === 'return' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('return')}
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
                            workerRecords={workerRecords}
                            onOpenTraining={() => setActiveTab('qr')}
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
