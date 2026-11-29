import React, { useState } from 'react';
import type { WorkerRecord, WorkerVoiceChange, WorkerVoiceEvent, WorkerVoiceIncidentContext, WorkerVoiceOpinion, WorkerVoiceReplyState } from '../../types';
import { type WorkerRiskFollowupCase } from '../../utils/workerRiskFollowup';
import { getVoiceCase, sameVoiceOpinion, voiceOpinionKey } from '../../utils/workerVoiceFollowup';
import { voiceQuestionNumber } from '../../utils/workerVoiceReview';

const inputClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900';
const secondary = 'min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800 disabled:opacity-40';
const replyLabels: Record<WorkerVoiceReplyState, string> = {
    draft: '답변 초안', delivered: '전달 완료', confirmed: '근로자가 뜻을 확인함', disputed: '다른 뜻·위치로 재확인 요청', unreachable: '회신 경로 없음',
};
const contextLabels: Record<keyof WorkerVoiceIncidentContext, string> = { site: '현장', location: '구역·위치', trade: '공종', hazard: '위험유형' };

type Props = {
    record: WorkerRecord; allRecords: readonly WorkerRecord[]; item: WorkerRiskFollowupCase;
    disabled: boolean; onSave: (change: WorkerVoiceChange, actor: string) => Promise<boolean>;
};

function ReplyEditor({ opinion, prior, initialLanguage, busy, submit }: {
    opinion: WorkerVoiceOpinion; prior?: Extract<WorkerVoiceEvent, { kind: 'reply' }>; initialLanguage: string; busy: boolean;
    submit: (change: WorkerVoiceChange) => Promise<boolean>;
}) {
    const [language, setLanguage] = useState(prior?.language || initialLanguage);
    const [message, setMessage] = useState(prior?.message || '');
    const [response, setResponse] = useState('');
    const communicated = prior?.state === 'delivered' && prior.language === language.trim() && prior.message === message.trim();
    const save = (state: WorkerVoiceReplyState) => submit({kind:'reply', opinion, state, language, message, response});
    return <div className="space-y-2">
        <p className="text-sm">현재 회신 상태　<b>{prior ? replyLabels[prior.state] : '회신 대기'}</b></p>
        <label className="block text-sm">근로자가 선택한 회신 언어<input value={language} maxLength={80} placeholder="예: 베트남어" className={inputClass} onChange={e=>setLanguage(e.target.value)}/></label>
        <label className="block text-sm">그 언어로 쓴 회사 답변<textarea value={message} maxLength={1800} rows={2} className={inputClass} onChange={e=>setMessage(e.target.value)} placeholder="확인한 장소, 바뀐 점 또는 다음 확인 날짜를 적어 주세요."/></label>
        <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={busy || !message.trim() || !language.trim()} onClick={()=>void save('draft')}>답변 초안 저장</button>
            <button type="button" className={secondary} disabled={busy || !message.trim() || !language.trim() || communicated} onClick={()=>void save('delivered')}>실제 전달 완료 기록</button>
        </div>
        <label className="block text-sm">근로자 반응 또는 회신 경로가 없는 사유<input value={response} maxLength={500} className={inputClass} onChange={e=>setResponse(e.target.value)}/></label>
        <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={busy || !communicated} onClick={()=>void save('confirmed')}>제가 말한 곳이 맞아요</button>
            <button type="button" className={secondary} disabled={busy || !communicated || !response.trim()} onClick={()=>void save('disputed')}>다른 곳이에요 · 재확인</button>
            <button type="button" className={secondary} disabled={busy || !response.trim()} onClick={()=>void save('unreachable')}>회신 경로 없음 기록</button>
        </div>
    </div>;
}

export function WorkerVoiceCasePanel({ record, allRecords, item, disabled, onSave }: Props) {
    const view = getVoiceCase(record, item);
    const [actor, setActor] = useState('');
    const [context, setContext] = useState<WorkerVoiceIncidentContext>(view.context || { site:'', location:'', trade:record.jobField || '', hazard:'' });
    const [search, setSearch] = useState('');
    const [source, setSource] = useState('');
    const [recipientKey, setRecipientKey] = useState(voiceOpinionKey(view.original));
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState('');
    const recipient = view.opinions.find(o=>voiceOpinionKey(o) === recipientKey) || view.original;
    const languageOf = (o: WorkerVoiceOpinion) => (o.recordId === record.id ? record : allRecords.find(r=>r.id === o.recordId))?.language || '';
    const canWrite = !disabled && !busy && Boolean(actor.trim());
    const sourceOptions: {opinion: WorkerVoiceOpinion; label: string}[] = [];
    if (search.trim()) {
        const needle = search.trim().toLowerCase();
        for (const r of allRecords) {
            if (![r.name,r.date,r.jobField,r.id].some(s=>s?.toLowerCase().includes(needle))) continue;
            for (const a of r.handwrittenAnswers || []) {
                const question = voiceQuestionNumber(a.questionNumber);
                if (!question || !a.answerText?.trim()) continue;
                const opinion = { recordId:r.id, questionNumber:question };
                if (view.opinions.some(o=>sameVoiceOpinion(opinion,o)) || sourceOptions.some(o=>sameVoiceOpinion(opinion,o.opinion))) continue;
                sourceOptions.push({ opinion, label: [r.date, r.name, 'Q' + question, a.answerText.slice(0,70)].join(' · ') });
                if (sourceOptions.length === 30) break;
            }
            if (sourceOptions.length === 30) break;
        }
    }
    const submit = async (change: WorkerVoiceChange) => {
        if (!canWrite) return false;
        setBusy(true); setFeedback('');
        try {
            const saved = await onSave(change,actor);
            setFeedback(saved ? '이 기기에 저장했습니다.' : '저장하지 못했습니다. 입력을 확인하고 다시 시도해 주세요.');
            return saved;
        } catch (error) {
            setFeedback(error instanceof Error ? error.message : '저장하지 못했습니다.');
            return false;
        } finally { setBusy(false); }
    };
    const label = (opinion: WorkerVoiceOpinion) => {
        const r = opinion.recordId === record.id ? record : allRecords.find(row=>row.id === opinion.recordId);
        return (r ? r.date + ' · ' + r.name : '이 기기에 없는 원본') + ' · Q' + opinion.questionNumber;
    };
    return <div className="mt-4 space-y-3 rounded-xl border border-teal-200 bg-teal-50 p-4 text-slate-900" data-worker-voice-case>
        <h4 className="font-bold">근로자에게 결과 돌려주기</h4>
        <label className="block text-sm">회신·연결 기록자<input maxLength={80} value={actor} onChange={e=>setActor(e.target.value)} className={inputClass}/></label>
        {view.opinions.length > 1 && <label className="block text-sm">답변을 받을 의견<select className={inputClass} value={voiceOpinionKey(recipient)} onChange={e=>setRecipientKey(e.target.value)}>{view.opinions.map(o=><option key={voiceOpinionKey(o)} value={voiceOpinionKey(o)}>{label(o)}</option>)}</select></label>}
        <React.Fragment key={JSON.stringify([item.latest.id,voiceOpinionKey(recipient),view.replies.get(voiceOpinionKey(recipient))?.id])}>
            <ReplyEditor opinion={recipient} prior={view.replies.get(voiceOpinionKey(recipient))} initialLanguage={languageOf(recipient)} busy={!canWrite} submit={submit}/>
        </React.Fragment>
        <details className="rounded-lg border bg-white p-3"><summary className="cursor-pointer text-sm font-bold">사건 분류와 관련 의견 {view.opinions.length}건</summary>
            <div className="my-3 grid gap-2 sm:grid-cols-2">{(Object.keys(contextLabels) as (keyof WorkerVoiceIncidentContext)[]).map(key=><label className="text-sm" key={key}>{contextLabels[key]}<input value={context[key]} maxLength={80} onChange={e=>setContext({...context,[key]:e.target.value})} className={inputClass}/></label>)}</div>
            <button type="button" disabled={!canWrite} className={secondary} onClick={()=>void submit({kind:'context',context})}>확인한 사건 분류 저장</button>
            <ul className="my-2 space-y-1 text-sm">{view.opinions.map(o=><li key={voiceOpinionKey(o)}>{label(o)}　{!sameVoiceOpinion(o,view.original) && <button type="button" disabled={!canWrite} className={secondary} onClick={()=>void submit({kind:'unlink',opinion:o})}>의견 분리</button>}</li>)}</ul>
            {view.context && <><label className="block text-sm">같은 현장 사건에 연결할 의견 검색<input value={search} onChange={e=>{setSearch(e.target.value);setSource('');}} className={inputClass} placeholder="기록 날짜·이름·공종"/></label>
                {search.trim() && <><select aria-label="같은 사건의 문항 원문 선택" value={source} onChange={e=>setSource(e.target.value)} className={inputClass}><option value="">{sourceOptions.length ? '원문을 확인하고 선택' : '일치하는 원문 없음'}</option>{sourceOptions.map(s=><option key={voiceOpinionKey(s.opinion)} value={voiceOpinionKey(s.opinion)}>{s.label}</option>)}</select>
                    <button type="button" className={secondary} disabled={!canWrite || !source} onClick={async()=>{const target=sourceOptions.find(s=>voiceOpinionKey(s.opinion)===source);if(target && await submit({kind:'link',opinion:target.opinion}))setSource('');}}>같은 사건으로 확인하여 연결</button></>}
            </>}
        </details>
        {view.history.length > 0 && <details className="rounded-lg border bg-white p-3"><summary className="cursor-pointer text-sm font-bold">회신·연결 이력 {view.history.length}건</summary><ul className="mt-2 divide-y text-sm">
            {view.history.slice().reverse().map(e=><li key={e.id} className="py-2"><b>{e.kind==='reply'? replyLabels[e.state] : e.kind==='context' ? '사건 분류 확인' : e.kind==='link' ? '관련 의견 연결' : '관련 의견 분리'}</b> · {new Date(e.timestamp).toLocaleString('ko-KR')} · {e.actor}
                {e.kind==='reply' && <p>{label(e.opinion)} · {e.language}　{e.message} {e.response && ' · ' + e.response}</p>}
            </li>)}</ul></details>}
        <p aria-live="polite" className="text-sm">{feedback}</p>
    </div>;
}

