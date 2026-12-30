import React, { useMemo, useState } from 'react';
import type { WorkerRecord } from '../types';
import { buildNativeLanguageEvidenceCsv, summarizeNativeLanguageEvidence } from '../utils/nativeLanguageEvidence';
import {
    buildFieldVocabularyCsv,
    buildFieldVocabularyReport,
    CONSTRUCTION_SYNONYM_ONTOLOGY,
    REAL_WORKER_NATIVE_CORPUS_INSIGHTS,
} from '../utils/nativeFieldLexicon';

function triggerDownload(content: string, filename: string, mime: string) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const NativeLanguageEvidencePanel: React.FC<{ records: WorkerRecord[] }> = ({ records }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [selectedLang, setSelectedLang] = useState<string>('all');
    const [manualViewMode, setManualViewMode] = useState<'live' | 'baseline' | null>(null);

    const viewMode: 'live' | 'baseline' = manualViewMode ?? (records.length > 0 ? 'live' : 'baseline');

    const rows = useMemo(() => (isOpen ? summarizeNativeLanguageEvidence(records) : []), [isOpen, records]);
    const vocabReport = useMemo(() => (isOpen ? buildFieldVocabularyReport(records, 12) : null), [isOpen, records]);

    const baselineRows = useMemo(() => {
        const hits = REAL_WORKER_NATIVE_CORPUS_INSIGHTS.ontologyBaselineHitsById;
        return CONSTRUCTION_SYNONYM_ONTOLOGY.map((c) => {
            const stat = hits[c.id] || { sheetHits: 0, languageCount: 0 };
            return {
                id: c.id,
                canonicalKo: c.canonicalKo,
                category: c.category,
                sheetHits: stat.sheetHits,
                languageCount: stat.languageCount,
                mistranslationTrap: c.mistranslationTrap,
            };
        }).sort((a, b) => b.sheetHits - a.sheetHits);
    }, []);

    const conceptLabelMap = useMemo(() => {
        const mp = new Map<string, string>();
        for (const r of vocabReport?.ontologyRows || []) mp.set(r.id, r.canonicalKo);
        return mp;
    }, [vocabReport]);

    const langCodes = useMemo(() => {
        if (!vocabReport) return [];
        return Object.keys(vocabReport.topTermsByLang).sort((a, b) => a.localeCompare(b));
    }, [vocabReport]);

    const visibleLangEntries = useMemo(() => {
        if (!vocabReport) return [];
        const entries = Object.entries(vocabReport.topTermsByLang).sort(([a], [b]) => a.localeCompare(b));
        return selectedLang === 'all' ? entries : entries.filter(([lg]) => lg === selectedLang);
    }, [vocabReport, selectedLang]);

    const totalCandidates = useMemo(() => {
        if (!vocabReport) return 0;
        return Object.values(vocabReport.unregisteredCandidatesByLang).reduce<number>(
            (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
            0,
        );
    }, [vocabReport]);

    const downloadEvidence = () => {
        const time = new Date().toISOString();
        triggerDownload(
            buildNativeLanguageEvidenceCsv(rows, time),
            `PSI-언어별-품질점검-${time.slice(0, 10)}.csv`,
            'text/csv;charset=utf-8',
        );
    };

    const downloadVocabCsv = () => {
        const report = vocabReport || buildFieldVocabularyReport(records, 12);
        triggerDownload(
            buildFieldVocabularyCsv(report),
            `PSI-현장어-사전현황-${report.generatedAt.slice(0, 10)}.csv`,
            'text/csv;charset=utf-8',
        );
    };

    const downloadVocabJson = () => {
        const report = vocabReport || buildFieldVocabularyReport(records, 12);
        triggerDownload(
            JSON.stringify(report, null, 2),
            `PSI-현장어-집계-${report.generatedAt.slice(0, 10)}.json`,
            'application/json;charset=utf-8',
        );
    };

    return (
        <details
            className="border-b border-slate-200 bg-indigo-50 p-4 text-slate-800"
            onToggle={(e) => setIsOpen(e.currentTarget.open)}
            data-psi-native-evidence-panel="true"
        >
            <summary className="cursor-pointer font-bold">
                모국어 품질 근거 · 현장어 누적 현황
                <span className="ml-2 text-xs font-semibold text-indigo-700">
                    (현재 불러온 기록 {records.length.toLocaleString()}건 · 내장 기준 사전 {REAL_WORKER_NATIVE_CORPUS_INSIGHTS.totalSubmitted.toLocaleString()}건)
                </span>
            </summary>

            <p className="my-3 text-sm">
                <strong>용인 2·3단지 17개월 실측({REAL_WORKER_NATIVE_CORPUS_INSIGHTS.totalSubmitted.toLocaleString()}건 제출 · 오역 {REAL_WORKER_NATIVE_CORPUS_INSIGHTS.crossAuditFixed}건 차단)</strong>으로 쌓아 둔
                기준 사전·오역 차단 규칙은 프로그램 안에 <strong>영구 내장</strong>되어 있어, 현재 기기에 불러온 기록이 0건이어도 사라지지 않습니다.
            </p>

            {/* 보기 전환 탭: 현재 기기 파일 vs 내장 17개월 기준 사전 */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    onClick={() => setManualViewMode('baseline')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                        viewMode === 'baseline'
                            ? 'bg-indigo-700 text-white shadow-sm'
                            : 'border border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-100'
                    }`}
                >
                    내장 기준 사전 ({REAL_WORKER_NATIVE_CORPUS_INSIGHTS.totalSubmitted.toLocaleString()}건 실측)
                </button>
                <button
                    type="button"
                    onClick={() => setManualViewMode('live')}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-black transition ${
                        viewMode === 'live'
                            ? 'bg-teal-700 text-white shadow-sm'
                            : 'border border-teal-200 bg-white text-teal-900 hover:bg-teal-50'
                    }`}
                >
                    현재 불러온 기록 실시간 집계 ({records.length.toLocaleString()}건)
                </button>
            </div>

            {viewMode === 'baseline' && (
                <div className="space-y-3 rounded-2xl border border-indigo-200 bg-white p-4" data-psi-field-vocab-baseline="true">
                    <div>
                        <h4 className="text-sm font-black text-slate-900">
                            프로그램 내장 기준 사전 자산 ({REAL_WORKER_NATIVE_CORPUS_INSIGHTS.sourceDataset})
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-600">
                            개인 실명·서명은 제외된 비식별 기준치입니다. 현재 기기 파일이 비어 있을 때도 아래 12개 언어 용어·오역 차단 규칙은 계속 작동합니다.
                        </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                            <div className="font-semibold text-slate-500">기준 제출 기록</div>
                            <div className="mt-0.5 text-base font-black text-slate-900">
                                {REAL_WORKER_NATIVE_CORPUS_INSIGHTS.totalSubmitted.toLocaleString()}건
                            </div>
                        </div>
                        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2">
                            <div className="font-semibold text-indigo-800">치명 오역 규칙 차단</div>
                            <div className="mt-0.5 text-base font-black text-indigo-900">
                                {REAL_WORKER_NATIVE_CORPUS_INSIGHTS.crossAuditFixed}건
                                <span className="ml-1 text-[10px] font-semibold text-indigo-700">
                                    ({REAL_WORKER_NATIVE_CORPUS_INSIGHTS.crossAuditRows}행 검수)
                                </span>
                            </div>
                        </div>
                        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                            <div className="font-semibold text-amber-800">미얀마 라틴(소수문자)</div>
                            <div className="mt-0.5 text-base font-black text-amber-900">
                                {REAL_WORKER_NATIVE_CORPUS_INSIGHTS.myanmarScriptSplit.latinMinority}건
                                <span className="ml-1 text-[10px] font-semibold text-amber-700">
                                    (버마어 {REAL_WORKER_NATIVE_CORPUS_INSIGHTS.myanmarScriptSplit.unicode}건)
                                </span>
                            </div>
                        </div>
                        <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2">
                            <div className="font-semibold text-teal-800">국적 기반 언어 복구</div>
                            <div className="mt-0.5 text-base font-black text-teal-900">
                                {REAL_WORKER_NATIVE_CORPUS_INSIGHTS.recoveredUnknownLang}건
                            </div>
                        </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-slate-100 text-slate-700">
                                <tr>
                                    <th className="p-2 font-bold">표준 안전 개념</th>
                                    <th className="p-2 font-bold">분류</th>
                                    <th className="p-2 text-right font-bold">17개월 실측</th>
                                    <th className="p-2 text-right font-bold">언어 수</th>
                                    <th className="p-2 font-bold">오역 주의</th>
                                </tr>
                            </thead>
                            <tbody>
                                {baselineRows.map((row) => (
                                    <tr key={row.id} className="border-t border-slate-100">
                                        <td className="p-2 font-bold text-slate-900">{row.canonicalKo}</td>
                                        <td className="p-2 text-slate-600">{row.category}</td>
                                        <td className="p-2 text-right font-bold text-slate-900">
                                            {row.sheetHits === 0 ? (
                                                <span className="font-semibold text-slate-400">0건 (예방 사전)</span>
                                            ) : (
                                                `${row.sheetHits.toLocaleString()}건`
                                            )}
                                        </td>
                                        <td className="p-2 text-right text-slate-700">
                                            {row.languageCount > 0 ? `${row.languageCount}개` : '—'}
                                        </td>
                                        <td className="p-2 text-slate-600">{row.mistranslationTrap}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <div className="space-y-1.5">
                        <p className="text-xs font-bold text-slate-700">언어별 대표 수기 다빈도 표현 (익명 스냅샷)</p>
                        <div className="flex flex-wrap gap-1.5">
                            {Object.entries(REAL_WORKER_NATIVE_CORPUS_INSIGHTS.topFieldTermsByLang).map(([lg, terms]) => (
                                <div key={lg} className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px]">
                                    <b className="mr-1.5 text-indigo-800">{lg.toUpperCase()}</b>
                                    <span className="text-slate-700">{terms.slice(0, 4).join(' · ')}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* 1. 언어별 자동 품질 점검 */}
            {viewMode === 'live' && (
                <>
            <div className="overflow-x-auto rounded-xl border border-indigo-100 bg-white">
                <table className="w-full text-left text-sm">
                    <thead className="bg-indigo-50/70">
                        <tr>
                            {['언어', '기록', '구조 완결', '자동 점검 통과', '숫자 대조 필요', '외부 검수(선택)'].map((label) => (
                                <th key={label} className="p-2 font-bold text-slate-700">{label}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => (
                            <tr key={row.language} className="border-t border-indigo-100">
                                <td className="p-2">{row.language}</td>
                                <td className="p-2">{row.records}</td>
                                <td className="p-2">{row.complete}/{row.records}</td>
                                <td className="p-2">{row.checksPassed}/{row.records}</td>
                                <td className="p-2">{row.numberWarnings}</td>
                                <td className="p-2 text-slate-500">미적용(자체 운영)</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    onClick={downloadEvidence}
                    className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-bold text-white hover:bg-indigo-800"
                >
                    언어별 점검 근거 CSV 저장
                </button>
            </div>

            {/* 2. 방법 A — 실시간 현장어 누적 & 12대 핵심 개념 매칭 */}
            {vocabReport && (
                <div
                    className="mt-4 space-y-3 rounded-2xl border border-teal-200 bg-white p-4"
                    data-psi-field-vocab-section="true"
                >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <h4 className="text-sm font-black text-slate-900">
                                현장어 누적 · 12개 핵심 안전 개념 매칭 현황 (로컬 자체 집계)
                            </h4>
                            <p className="mt-0.5 text-xs text-slate-600">
                                매달 기록을 불러온 뒤 아래 JSON으로 내려두면, 현장 용어 사전을 다음 버전으로 손쉽게 확장할 수 있습니다.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={downloadVocabCsv}
                                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-800"
                            >
                                현장어·사전 현황 CSV 저장
                            </button>
                            <button
                                type="button"
                                onClick={downloadVocabJson}
                                className="rounded-lg border border-teal-700 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-900 hover:bg-teal-100"
                            >
                                현장어 집계 JSON 저장
                            </button>
                        </div>
                    </div>

                    {/* 요약 지표 */}
                    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                            <div className="font-semibold text-slate-500">분석 제출 기록</div>
                            <div className="mt-0.5 text-base font-black text-slate-900">{vocabReport.totalSubmitted.toLocaleString()}건</div>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                            <div className="font-semibold text-slate-500">매칭된 핵심 개념</div>
                            <div className="mt-0.5 text-base font-black text-teal-800">
                                {vocabReport.matchedConceptCount} / {vocabReport.ontologyRows.length}
                            </div>
                        </div>
                        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                            <div className="font-semibold text-amber-800">미얀마 라틴(소수문자)</div>
                            <div className="mt-0.5 text-base font-black text-amber-900">
                                {vocabReport.myanmarScriptSplit.latinMinority}건
                                <span className="ml-1 text-[10px] font-semibold text-amber-700">
                                    (버마어 {vocabReport.myanmarScriptSplit.unicode}건)
                                </span>
                            </div>
                        </div>
                        <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2">
                            <div className="font-semibold text-sky-800">사전 미등록 후보</div>
                            <div className="mt-0.5 text-base font-black text-sky-900">{totalCandidates}개</div>
                        </div>
                    </div>

                    {/* 12대 핵심 개념 매칭 표 */}
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-slate-100 text-slate-700">
                                <tr>
                                    <th className="p-2 font-bold">표준 안전 개념</th>
                                    <th className="p-2 font-bold">분류</th>
                                    <th className="p-2 text-right font-bold">출현 기록</th>
                                    <th className="p-2 text-right font-bold">언어 수</th>
                                    <th className="p-2 font-bold">오역 주의</th>
                                </tr>
                            </thead>
                            <tbody>
                                {vocabReport.ontologyRows.map((row) => (
                                    <tr key={row.id} className="border-t border-slate-100">
                                        <td className="p-2 font-bold text-slate-900">{row.canonicalKo}</td>
                                        <td className="p-2 text-slate-600">{row.category}</td>
                                        <td className="p-2 text-right font-bold text-slate-900">
                                            {row.sheetHits === 0 ? (
                                                <span className="font-semibold text-slate-400">0건 (예방 사전)</span>
                                            ) : (
                                                `${row.sheetHits.toLocaleString()}건`
                                            )}
                                        </td>
                                        <td className="p-2 text-right text-slate-700">
                                            {row.languageCount > 0 ? `${row.languageCount}개` : '—'}
                                        </td>
                                        <td className="p-2 text-slate-600">{row.mistranslationTrap}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* 언어별 다빈도 현장어 · 신규 후보 */}
                    <div>
                        <div className="mb-2 flex flex-wrap items-center gap-1.5">
                            <span className="mr-1 text-xs font-bold text-slate-700">언어별 현장어 TOP:</span>
                            <button
                                type="button"
                                onClick={() => setSelectedLang('all')}
                                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${selectedLang === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                            >
                                전체
                            </button>
                            {langCodes.map((lg) => (
                                <button
                                    key={lg}
                                    type="button"
                                    onClick={() => setSelectedLang(lg)}
                                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${selectedLang === lg ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
                                >
                                    {lg.toUpperCase()}
                                </button>
                            ))}
                        </div>

                        {visibleLangEntries.length === 0 ? (
                            <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                                외국어 수기 원문이 포함된 기록을 불러오면 언어별 다빈도 현장어와 신규 후보가 여기에 자동 집계됩니다.
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {visibleLangEntries.map(([lg, items]) => (
                                    <div key={lg} className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
                                        <div className="mb-1.5 text-xs font-black text-slate-800">
                                            {lg.toUpperCase()}
                                            <span className="ml-2 text-[11px] font-semibold text-slate-500">
                                                사전 등록 {items.filter((i) => i.matchedConcepts.length > 0).length} · 신규 후보{' '}
                                                {items.filter((i) => i.matchedConcepts.length === 0 && i.count >= 2).length}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {items.map((item) => {
                                                const isMapped = item.matchedConcepts.length > 0;
                                                const isCandidate = !isMapped && item.count >= 2;
                                                const tooltip = isMapped
                                                    ? `연결 개념: ${item.matchedConcepts.map((id) => conceptLabelMap.get(id) || id).join(', ')}`
                                                    : isCandidate
                                                        ? '사전 미등록 신규 후보 (2회 이상 출현)'
                                                        : '1회 출현';
                                                return (
                                                    <span
                                                        key={`${lg}-${item.term}`}
                                                        title={tooltip}
                                                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                                            isMapped
                                                                ? 'border-teal-300 bg-teal-50 text-teal-900'
                                                                : isCandidate
                                                                    ? 'border-sky-300 bg-sky-50 text-sky-900'
                                                                    : 'border-slate-200 bg-white text-slate-600'
                                                        }`}
                                                    >
                                                        <span>{item.term}</span>
                                                        <b className="text-[10px] opacity-80">· {item.count}</b>
                                                        {isMapped && <span className="text-[9px] font-black text-teal-700">등록</span>}
                                                        {isCandidate && <span className="text-[9px] font-black text-sky-700">후보</span>}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            )}
                </>
            )}

            <p className="mt-3 text-xs text-slate-600">
                운영 방식: 현장 실데이터 기반 용어 사전 + 5대 자동 차단 규칙(한글 혼입·인코딩·무공백 장문·금지 오역·숫자 차이) + 교차검수 결과만으로 완결 운영합니다.
                향후 전사·국가 표준 확대 단계에서 필요 시 외부 원어민 자문을 선택적으로 연동할 수 있습니다.
            </p>
        </details>
    );
};
