import React, { useMemo } from 'react';
import type { WorkerRecord } from '../types';
import { buildNativeLanguageEvidenceCsv, summarizeNativeLanguageEvidence } from '../utils/nativeLanguageEvidence';

export const NativeLanguageEvidencePanel: React.FC<{ records: WorkerRecord[] }> = ({ records }) => {
    const rows = useMemo(() => summarizeNativeLanguageEvidence(records), [records]);
    const download = () => {
        const time = new Date().toISOString();
        const url = URL.createObjectURL(new Blob([buildNativeLanguageEvidenceCsv(rows, time)], { type: 'text/csv;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `PSI-언어별-품질점검-${time.slice(0, 10)}.csv`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return <details className="border-b border-slate-200 bg-indigo-50 p-4 text-slate-800">
        <summary className="cursor-pointer font-bold">모국어 품질 근거 · 언어별 점검 ({records.length}건)</summary>
        <p className="my-3 text-sm">현재 PC의 전체 기록을 추가 AI 호출 없이 자체 검사합니다. 번역 누락·문자 혼입·숫자 차이·금지 오역을 자동 규칙으로 점검하며, 현장 여건상 별도 원어민 검수는 전제하지 않습니다. 등록된 언어만 표시하며 자료가 없는 언어의 품질은 추정하지 않습니다.</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr>{['언어', '기록', '구조 완결', '자동 점검 통과', '숫자 대조 필요', '외부 검수(선택)'].map(label => <th key={label} className="p-2">{label}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.language} className="border-t border-indigo-100">
                <td className="p-2">{row.language}</td><td className="p-2">{row.records}</td><td className="p-2">{row.complete}/{row.records}</td><td className="p-2">{row.checksPassed}/{row.records}</td><td className="p-2">{row.numberWarnings}</td><td className="p-2">미적용(자체 운영)</td>
            </tr>)}</tbody>
        </table></div>
        <p className="my-3 text-sm">운영 방식: 현장 실데이터 기반 용어 사전 + 5대 자동 차단 규칙(한글 혼입·인코딩·무공백 장문·금지 오역·숫자 차이) + 교차검수 결과만으로 완결 운영합니다. 향후 전사·국가 표준 확대 단계에서 필요 시 외부 원어민 자문을 선택적으로 연동할 수 있습니다.</p>
        <button type="button" onClick={download} className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-bold text-white">언어별 점검 근거 CSV 저장</button>
    </details>;
};
