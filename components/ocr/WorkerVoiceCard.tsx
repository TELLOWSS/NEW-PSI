import React, { useState } from 'react';
import { evidenceReviewOptions, reviewEvidence, verdicts, type Decision } from '../../utils/psiEvidence';
import type { HandwrittenAnswer, WorkerRecord } from '../../types';
import { getReportLanguagePolicy } from '../../utils/reportLanguagePolicy';
import { currentVoiceReview, voiceMeaningWarnings, voiceQuestionNumber, voiceReviewBinding, type VoiceQuestion } from '../../utils/workerVoiceReview';
import {
    collectPsiRa02ReviewFlags,
    countsAsActualIncident,
    detectSupplyOrComfortRequest,
    isFourQuestionRa02Form,
    PSI_RA_02_Q2_OPTIONS,
} from '../../utils/psiRa02V22';

type ReviewStatus = NonNullable<HandwrittenAnswer['voiceReview']>['status'];
interface Props {
    record: WorkerRecord;
    disabled: boolean;
    onOriginal: () => void;
    onEdit: () => void;
    onAssign: (question: VoiceQuestion) => void;
    onReview: (answers: HandwrittenAnswer[], note: string) => Promise<boolean>;
}

const Q3_EXPERIENCE_LABELS: Record<string, string> = {
    direct: '직접 겪음',
    witnessed: '목격',
    anticipated: '예상(사고 건수 제외)',
    unknown: '미확인',
};

const Q3_SITE_CHECK_LABELS: Record<string, string> = {
    needed: '현장 확인 필요',
    not_needed: '현장 확인 불필요(판정 대체 아님)',
    unknown: '미확인',
};

export const WorkerVoiceCard: React.FC<Props> = ({ record, disabled, onOriginal, onEdit, onAssign, onReview }) => {
    const rows = record.handwrittenAnswers || [];
    const evidence = evidenceReviewOptions(record);
    const decide = async (choice: Decision) => {
        if (disabled || busy || !evidence.canReview) return;
        setBusy(true);
        try {
            const saved = await onReview(reviewEvidence(record, choice), 'Q' + evidence.target + ' · ' + verdicts[choice]);
            setNotice(saved ? verdicts[choice] + ' 기록을 저장했습니다.' : '저장하지 못했습니다. 다시 확인해 주세요.');
        } catch {
            setNotice('저장하지 못했습니다. 원문과 저장 상태를 확인해 주세요.');
        } finally { setBusy(false); }
    };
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
    const ra02Meta = record.ra02Metadata;
    const isRa02 = isFourQuestionRa02Form(record);
    const ra02Flags = collectPsiRa02ReviewFlags(record);
    const supplyCheck = detectSupplyOrComfortRequest(
        [row?.koreanTranslation, row?.answerText, ra02Meta?.q4SiteRequest, ra02Meta?.q4PersonalAction].filter(Boolean).join('\n'),
    );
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
            <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-black">근로자가 쓴 말</h3>
                {isRa02 && (
                    <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-extrabold text-teal-800">
                        {ra02Meta?.formCode || 'PSI-RA-02'} · {ra02Meta?.revision || 'Rev. 2.2'}{ra02Meta?.languageCode && ra02Meta.languageCode !== 'UNKNOWN' ? ` · ${ra02Meta.languageCode}` : ''}
                    </span>
                )}
                {ra02Meta?.writingMode === 'assisted' && (
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-800">
                        도움 작성 · 감점 제외
                    </span>
                )}
            </div>
            {rows.length > 1 && <label className="text-sm">문항 선택 <select className="rounded-lg border p-2" value={index} onChange={e => {setSelected(Number(e.target.value));setNotice('');}}>
                {rows.map((r, i) => <option value={i} key={i}>{r.questionNumber || i+1}번 · {i+1}번째 답변</option>)}
            </select></label>}
        </div>
        <p className="mt-2 text-xs font-bold text-emerald-800">{policy.languageNameKo} · {review?.status === 'confirmed' ? '뜻 확인됨' : review?.status === 'interpreter-requested' ? '통역 도움 요청됨' : '뜻 확인 전'}</p>
        <blockquote lang={language} className="my-2 whitespace-pre-wrap break-words text-xl font-bold">{row?.answerText || '이 문항의 원문을 사진에서 확인해 주세요.'}</blockquote>
        <p className="whitespace-pre-wrap break-words text-sm"><b>{review?.status === 'confirmed' ? '확인한 한국어' : '한국어 초안'}</b>　{row?.koreanTranslation || '번역 미기록'}</p>
        {warnings.length > 0 && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-950">{warnings.join(' ')}</p>}

        {isRa02 && ra02Meta && (
            <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs" data-psi-ra02-summary="true">
                {ra02Flags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                        {ra02Flags.map((flag) => (
                            <span
                                key={flag.id}
                                className={`rounded-full px-2.5 py-0.5 font-extrabold border ${
                                    flag.severity === 'priority'
                                        ? 'border-rose-300 bg-rose-50 text-rose-900'
                                        : flag.severity === 'warning'
                                            ? 'border-amber-300 bg-amber-50 text-amber-900'
                                            : 'border-slate-300 bg-white text-slate-700'
                                }`}
                            >
                                {flag.label}
                            </span>
                        ))}
                    </div>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                        <p className="font-black text-slate-600">Q1 장소 · 하는 일</p>
                        <p className="mt-0.5 font-bold text-slate-900">
                            {ra02Meta.q1WorkLocation ? `장소: ${ra02Meta.q1WorkLocation}` : '장소 미확정(담당자 확인)'}
                            {ra02Meta.q1WorkTask ? ` · 작업: ${ra02Meta.q1WorkTask}` : ''}
                        </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                        <p className="font-black text-slate-600">Q2 위험 선택 ({ra02Meta.q2ValidationStatus === 'conflict' ? '충돌 · 임의보정 금지' : ra02Meta.q2ValidationStatus === 'blank' ? '빈칸' : '정상'})</p>
                        <p className="mt-0.5 font-bold text-slate-900">
                            {ra02Meta.q2SelectedHazards.length > 0
                                ? ra02Meta.q2SelectedHazards
                                    .map((k) => PSI_RA_02_Q2_OPTIONS.find((opt) => opt.key === k)?.labelKo || k)
                                    .join(', ')
                                : '선택 없음(원본 확인)'}
                        </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                        <p className="font-black text-slate-600">Q3 경험 · 현장 확인</p>
                        <p className="mt-0.5 font-bold text-slate-900">
                            {Q3_EXPERIENCE_LABELS[ra02Meta.q3ExperienceSource]} · {Q3_SITE_CHECK_LABELS[ra02Meta.q3SiteCheckNeed]}
                            {!countsAsActualIncident(ra02Meta) && ra02Meta.q3ExperienceSource === 'anticipated' ? ' (사고 건수 미포함)' : ''}
                        </p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                        <p className="font-black text-slate-600">Q4 개인 행동 · 현장 개선</p>
                        <p className="mt-0.5 font-bold text-slate-900">
                            {ra02Meta.q4Status === 'unrecorded'
                                ? '미기재(제출 의견 원문 보존)'
                                : [ra02Meta.q4PersonalAction && `개인: ${ra02Meta.q4PersonalAction}`, ra02Meta.q4SiteRequest && `현장요청: ${ra02Meta.q4SiteRequest}`].filter(Boolean).join(' / ')}
                        </p>
                    </div>
                </div>
                {(ra02Meta.supplyRequestDetected || supplyCheck.detected) && (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
                        <p className="font-black">지급·불편 요청 확인 가이드 (자동 확정 금지)</p>
                        <p className="mt-0.5 leading-relaxed">
                            "{supplyCheck.followupQuestion}" — {supplyCheck.guidance}
                        </p>
                    </div>
                )}
                <details className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                    <summary className="cursor-pointer font-bold text-slate-700">참여 증빙 정보 (의견 분석과 분리)</summary>
                    <p className="mt-1 text-slate-600">
                        작성 방식: {ra02Meta.writingMode === 'assisted' ? `도움·대필 (${ra02Meta.proxyWriterName || '대필자 확인 필요'})` : ra02Meta.writingMode === 'self' ? '본인 직접 작성' : '원본 확인'} · 서명 검증: {ra02Meta.signatureVerified === false ? '불분명(증빙 권한자 확인)' : '확인 대상'} · 교육 공유 자료에서는 성명·서명 이미지를 제외합니다.
                    </p>
                </details>
            </div>
        )}

        {evidence.target && <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-950">
            <b>Q{evidence.target} · {evidence.decision ? verdicts[evidence.decision] : '원문 확인 전'}</b>
            <p className="my-2">{evidence.target === 4
                ? '본인이 할 일과 현장에 바라는 일을 구분해 주세요. 요청을 확인하면 4번 문항에서 현장 확인을 맡기세요.'
                : '추락 관련 대책 표현을 찾지 못했습니다. 2번과 4·5번 원문을 대조해 주세요. 대조 완료는 조치 완료와 별개입니다.'}</p>
            {!evidence.canReview ? <p>문항 누락·중복 또는 백지 여부를 원본에서 확인해 주세요.</p> :
                q !== evidence.target ? <button type="button" className={button+' bg-white'} onClick={()=>{
                    setSelected(rows.findIndex(x=>voiceQuestionNumber(x.questionNumber)===evidence.target));setNotice('');
                }}>{evidence.target}번 원문 보기</button> :
                <div className="flex flex-wrap gap-2">{evidence.options.map(k=>
                    <button key={k} type="button" className={button+' bg-white'} disabled={disabled || busy || evidence.decision===k}
                        onClick={()=>void decide(k)}>{verdicts[k]}</button>)}</div>}
        </div>}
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
