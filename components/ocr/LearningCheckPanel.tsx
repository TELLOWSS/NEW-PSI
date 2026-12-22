import React, { useState } from 'react';
import type { WorkerLearningCheck, WorkerRecord, LearningAnswer } from '../../types';
import { answers, availableEducation, channels, day, dimensionNames, dimensions, held, phases, readCycle, recordCheck } from '../../utils/learningCycle';
import { fieldQuestions, languageLabel, promptsGuide } from '../../utils/fieldQuestions';
import './LearningPanel.css';

type Props = {key?:string; record:WorkerRecord; disabled:boolean; onPersist:(record:WorkerRecord)=>Promise<boolean>};
export function QuestionSheet({language}:{language:string}) {
    const pack=fieldQuestions[language] || fieldQuestions.KO;
    return <div className="lr-questions">
        <p>{language==='OTHER'?'통역과 함께 한국어 질문의 뜻을 옮겨 주세요.':language!=='KO'?'번역 초안입니다. 현장 통역과 의미를 확인하세요.':'작업 장면을 보여 주고 먼저 근로자의 설명을 들어 주세요.'}</p>
        {dimensions.map((d,i)=><div key={d}><b>0{i+1}</b><div><strong lang={pack===fieldQuestions.KO?'ko':language.toLowerCase()}>{pack[i+1]}</strong>
            {pack!==fieldQuestions.KO && <small>{fieldQuestions.KO[i+1]}</small>}</div></div>)}
    </div>;
}

export function LearningCheckPanel({record,disabled,onPersist}:Props) {
    const cycle=readCycle(record);
    const [language,setLanguage]=useState('');
    const [channel,setChannel]=useState('');
    const [interpreter,setInterpreter]=useState(false);
    const [actor,setActor]=useState('');
    const [evidence,setEvidence]=useState('');
    const [confirmed,setConfirmed]=useState(false);
    const [newTask,setNewTask]=useState(false);
    const [educationId,setEducation]=useState('');
    const [scores,setScores]=useState<Partial<Record<typeof dimensions[number],LearningAnswer>>>({});
    const [busy,setBusy]=useState(false);
    const [status,setStatus]=useState('');
    if(!cycle) return <p>미제출 또는 이력 오류로 이해 확인을 보류합니다. 원본을 먼저 확인해 주세요.</p>;
    const {next,before,after}=cycle;
    const today=day(new Date().toISOString());
    const lessons=before?availableEducation(record,before.timestamp).filter(e=>day(e.timestamp)===today):[];
    const waiting=next==='after' && !lessons.length;
    const later=next==='transfer' && after && day(after.timestamp)>=today;
    const save=async(e:React.FormEvent)=>{
        e.preventDefault();
        if(disabled || busy || !next)return;
        setBusy(true);
        try{
            const check:WorkerLearningCheck={
                id:crypto.randomUUID(),timestamp:new Date().toISOString(),phase:next,actor:actor.trim(),evidence:evidence.trim(),
                language,channel:channel as WorkerLearningCheck['channel'],interpreter,participantConfirmed:confirmed,newTask,
                purpose:scores.purpose!,hazard:scores.hazard!,action:scores.action!,
                ...(next==='after'?{educationId}:{}),
            };
            const update=recordCheck(record,check);
            if(!await onPersist(update)) {setStatus('저장하지 못했습니다. 기존 기록을 확인하고 다시 시도하세요.');return;}
            setStatus(held(check)?'보류로 저장했습니다. 지원 후 같은 단계에서 다시 확인하세요.':phases[next]+' 확인을 저장했습니다.');
            setScores({});setConfirmed(false);setNewTask(false);setEvidence('');setEducation('');
        }catch(err){setStatus(err instanceof Error?err.message:'저장 오류');}
        finally{setBusy(false);}
    };
    return <details className="lr-check">
        <summary>위험성평가 이해 확인　·　{next?phases[next]:'다음 작업 확인 완료'}</summary>
        <p>한 평가 기록에서 같은 근로자를 세 번 확인합니다. 교육 전 → 아래에서 교육 전달 등록 → 당일 직후 → 다음 날 이후 다른 장면 순서입니다.</p>
        {cycle.accepted.map(c=><details key={c.id}><summary>{day(c.timestamp)} · {phases[c.phase]} · {languageLabel(c.language)} · {channels[c.channel]}{c.interpreter?' · 통역':''}</summary>
            {dimensions.map(d=><p key={d}>{dimensionNames[d]}　{answers[c[d]]}</p>)}<p>{c.actor} · {c.evidence}</p></details>)}
        <p role="status">{status}</p>
        {waiting && <p>아래 ‘확인 단계’에서 실제 교육을 ‘교육 전달’로 저장한 후 오늘의 교육 이력을 선택하세요.</p>}
        {later && <p>다음 날 이후 다른 작업 장면으로 확인하세요. 오늘은 아래에서 현장 실천 관찰을 연결할 수 있습니다.</p>}
        {next && !waiting && !later && <form onSubmit={save}>
            <fieldset disabled={disabled||busy}>
                <legend>{phases[next]} · 실제 답변 기록</legend>
                {next==='after' && <label>오늘 진행한 교육<select required value={educationId} onChange={e=>setEducation(e.target.value)}>
                    <option value="">교육 선택</option>{lessons.map(l=><option key={l.id} value={l.id}>{l.sessionReference} · Q{l.questionNumber} · {new Date(l.timestamp).toLocaleTimeString('ko-KR')}</option>)}</select></label>}
                <label>실제 답변 언어<select required value={language} onChange={e=>setLanguage(e.target.value)}>
                    <option value="">언어 선택</option>{[...Object.keys(fieldQuestions),'OTHER'].map(k=><option key={k} value={k}>{languageLabel(k)}</option>)}</select></label>
                <QuestionSheet language={language||'KO'}/>
                <label>표현 방법<select required value={channel} onChange={e=>setChannel(e.target.value)}>
                    <option value="">방법 선택</option>{Object.entries(channels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
                <label><input type="checkbox" checked={interpreter} onChange={e=>setInterpreter(e.target.checked)}/> 통역을 이용했습니다</label>
                <p>뜻만 옮긴 통역이나 그림 사용은 단서로 세지 않습니다. 관리자가 답의 일부를 알려 준 경우에만 ‘단서 후 설명’을 고르세요. 답을 확인하지 못하면 보류합니다.</p>
                {dimensions.map((d,i)=><label key={d}>{promptsGuide[i]}
                    <select required value={scores[d]||''} aria-label={dimensionNames[d]} onChange={e=>setScores({...scores,[d]:e.target.value as LearningAnswer})}>
                    <option value="">판정 선택</option>{Object.entries(answers).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>)}
                <label>확인자<input required minLength={2} maxLength={80} value={actor} onChange={e=>setActor(e.target.value)}/></label>
                <label>제시한 장면과 답변 근거 또는 보류 사유<textarea required minLength={8} maxLength={500} value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="개인정보 없이 실제 표현과 관리자가 제공한 단서를 적으세요."/></label>
                <label><input required type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> 기록을 작성한 당사자와 확인했습니다</label>
                {next==='transfer' && <label><input required type="checkbox" checked={newTask} onChange={e=>setNewTask(e.target.checked)}/> 이전과 다른 작업 장면을 제시했습니다</label>}
                <button type="submit">{busy?'저장 중':phases[next]+' 답변 저장'}</button>
            </fieldset>
        </form>}
    </details>;
}
