import React, { useState } from 'react';
import type { HandwrittenAnswer, WorkerRecord } from '../../types';
import { getReportLanguagePolicy } from '../../utils/reportLanguagePolicy';
import { currentVoiceReview, voiceMeaningWarnings, voiceQuestionNumber, voiceReviewBinding, type VoiceQuestion } from '../../utils/workerVoiceReview';

type ReviewStatus = NonNullable<HandwrittenAnswer['voiceReview']>['status'];
interface Props {
    record: WorkerRecord;
    disabled: boolean;
    onOriginal: () => void;
    onEdit: () => void;
    onAssign: (question: VoiceQuestion) => void;
    onReview: (answers: HandwrittenAnswer[], note: string) => Promise<boolean>;
}

export const WorkerVoiceCard: React.FC<Props> = ({ record, disabled, onOriginal, onEdit, onAssign, onReview }) => {
    const rows = record.handwrittenAnswers || [];
    const [selected, setSelected] = useState(() => Math.max(0, rows.findIndex(r => voiceQuestionNumber(r.questionNumber) === 2 && r.answerText?.trim())));
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const index = Math.min(selected, Math.max(0, rows.length - 1));
    const row = rows[index];
    const policy = getReportLanguagePolicy(record.language ? '' : record.nationality, record.language);
    const language = policy.code;
    const review = row && currentVoiceReview(row, language);
    const warnings = row ? voiceMeaningWarnings(row, language) : [];
    const q = row && voiceQuestionNumber(row.questionNumber);
    const button = 'min-h-10 rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-800 disabled:opacity-50';
    const update = async (status: ReviewStatus) => {
        if (!row || busy || disabled) return;
        setBusy(true);
        try {
            const answers = rows.map((answer, i) => i === index ? { ...answer, voiceReview: {status, binding: voiceReviewBinding(answer, language), timestamp: new Date().toISOString()} } : answer);
            const label = status === 'confirmed' ? '원문과 번역의 뜻 확인' : '통역 도움 요청 기록';
            const saved = await onReview(answers, `${row.questionNumber}번 문항 · ${label}`);
            setNotice(saved ? label + '을 저장했습니다.' : '저장하지 못했습니다. 기록을 다시 확인해 주세요.');
        } finally { setBusy(false); }
    };
    return <section data-worker-voice-card aria-label="근로자가 쓴 말" className="rounded-2xl border border-emerald-200 bg-white p-4 text-slate-900 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-black">근로자가 쓴 말</h3>
            {rows.length > 1 && <label className="text-sm">문항 선택 <select className="rounded-lg border p-2" value={index} onChange={e => {setSelected(Number(e.target.value));setNotice('');}}>
                {rows.map((r, i) => <option value={i} key={i}>{r.questionNumber || i+1}번 · {i+1}번째 답변</option>)}
            </select></label>}
        </div>
        <p className="mt-2 text-xs font-bold text-emerald-800">{policy.languageNameKo} · {review?.status === 'confirmed' ? '뜻 확인됨' : review?.status === 'interpreter-requested' ? '통역 도움 요청됨' : '뜻 확인 전'}</p>
        <blockquote lang={language} className="my-2 whitespace-pre-wrap break-words text-xl font-bold">{row?.answerText || '이 문항의 원문을 사진에서 확인해 주세요.'}</blockquote>
        <p className="whitespace-pre-wrap break-words text-sm"><b>{review?.status === 'confirmed' ? '확인한 한국어' : '한국어 초안'}</b>　{row?.koreanTranslation || '번역 미기록'}</p>
        {warnings.length > 0 && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-950">{warnings.join(' ')}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={button} onClick={onOriginal}>원본 사진 보기</button>
            <button type="button" className={button} onClick={onEdit}>원문·번역 수정</button>
            {row && <details><summary className={button+' cursor-pointer'}>뜻 확인·통역</summary><div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={busy || disabled || !row.answerText?.trim() || !row.koreanTranslation?.trim() || review?.status === 'confirmed'} className={button} onClick={() => void update('confirmed')}>원문과 뜻 확인함</button>
                <button type="button" disabled={busy || disabled || review?.status === 'interpreter-requested'} className={button} onClick={() => void update('interpreter-requested')}>통역 도움 요청 기록</button>
            </div></details>}
        </div>
        <div className="mt-4 border-t border-slate-200 pt-3"><p className="mb-2 text-sm"><b>오늘 확인할 일</b>　작업자가 말한 장소와 실제 상태를 확인해 주세요.</p>
        {q && <button type="button" className="rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white" onClick={() => onAssign(q)}>현장 확인 맡기기</button>}</div>
        {notice && <p role="status" className="mt-2 text-sm">{notice}</p>}
    </section>;
}
