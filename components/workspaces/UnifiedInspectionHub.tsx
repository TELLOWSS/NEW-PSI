import React, { Suspense, lazy, useState } from 'react';
import type { Page, WorkerRecord } from '../../types';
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

    return (
        <div className="psi-glass-hub" data-psi-hub="unified-inspection">
            <header className="psi-glass-hub-bar no-print">
                <div className="psi-glass-hub-title">
                    <span className="psi-glass-hub-kicker">현장 핵심 · 단일 조치 창구</span>
                    <div>
                        <h1 className="psi-glass-hub-heading">사진점검 · 지적조치 통합 허브</h1>
                        <p className="psi-glass-hub-desc">
                            현장 사진점검·즉시개선, 원청·외부 지적사항, 이행점검·불안전행동 코칭을 한 창구로 통합했습니다.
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
                            📷 사진점검 · 즉시개선
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'issues'}
                            className={`psi-glass-tab ${activeTab === 'issues' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('issues')}
                        >
                            ⚠️ 원청 · 외부 지적사항
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'compliance'}
                            className={`psi-glass-tab ${activeTab === 'compliance' ? 'is-active' : ''}`}
                            onClick={() => setActiveTab('compliance')}
                        >
                            ✅ 이행점검 · 행동·코칭
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => onNavigateToPage('sapa-defense-center')}
                        className="psi-glass-pill-link"
                    >
                        🛡️ 방어 카드 증빙 연계 →
                    </button>
                </div>
            </header>

            <div className="psi-glass-hub-body">
                <Suspense fallback={<div className="min-h-[260px] flex items-center justify-center"><Spinner /></div>}>
                    {activeTab === 'inspector' && <SafetyInspector onUnsavedChange={onUnsavedChange} />}
                    {activeTab === 'issues' && (
                        <SiteIssueManagement
                            workerRecords={workerRecords}
                            onOpenInspector={() => setActiveTab('inspector')}
                        />
                    )}
                    {activeTab === 'compliance' && (
                        <FieldSafetyComplianceHub workerRecords={workerRecords} />
                    )}
                </Suspense>
            </div>
        </div>
    );
};

export default UnifiedInspectionHub;
