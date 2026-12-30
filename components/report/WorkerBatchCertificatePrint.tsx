import React, { Suspense, lazy } from 'react';
import { createPortal } from 'react-dom';
import type { WorkerRecord } from '../../types';

const ReportTemplate = lazy(() =>
    import('../ReportTemplate').then((module) => ({ default: module.ReportTemplate })),
);

export interface BatchCertificateEntry {
    record: WorkerRecord;
    history: WorkerRecord[];
}

interface WorkerBatchCertificatePrintProps {
    entries: BatchCertificateEntry[];
}

/**
 * Worker pre-writing handout print portal.
 * Always prints ONLY the 1-page worker-facing native certificate (never the
 * Korean administrator appendix or internal scoring rationale).
 */
export const WorkerBatchCertificatePrint: React.FC<WorkerBatchCertificatePrintProps> = ({
    entries,
}) => {
    if (typeof document === 'undefined' || entries.length === 0) return null;

    return createPortal(
        <div
            className="report-batch-print-portal"
            style={{ fontFamily: "'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif" }}
        >
            <style>{`
                .report-batch-print-portal { display: none; }
                @media print {
                    @page { size: A4 portrait; margin: 0; }
                    html:has(body[data-report-batch-print='true']),
                    body[data-report-batch-print='true'] {
                        margin: 0 !important;
                        padding: 0 !important;
                        background: #ffffff !important;
                        overflow: visible !important;
                    }
                    body[data-report-batch-print='true'] > *:not(.report-batch-print-portal) {
                        display: none !important;
                    }
                    body[data-report-batch-print='true'] > .report-batch-print-portal {
                        display: block !important;
                        width: 210mm !important;
                        margin: 0 auto !important;
                    }
                    .report-batch-print-sheet {
                        break-after: page;
                        page-break-after: always;
                        break-inside: avoid;
                        page-break-inside: avoid;
                    }
                    .report-batch-print-sheet:last-child {
                        break-after: auto;
                        page-break-after: auto;
                    }
                }
            `}</style>
            {entries.map(({ record, history }) => (
                <div key={record.id} className="report-batch-print-sheet">
                    <Suspense
                        fallback={
                            <div className="w-[210mm] min-h-[297mm] bg-white p-8 text-sm font-bold text-slate-400">
                                인증서 불러오는 중...
                            </div>
                        }
                    >
                        <ReportTemplate
                            record={record}
                            history={history}
                            includeAdminAppendix={false}
                        />
                    </Suspense>
                </div>
            ))}
        </div>,
        document.body,
    );
};
