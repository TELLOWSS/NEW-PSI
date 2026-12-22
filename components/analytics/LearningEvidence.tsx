import React, { useMemo, useState } from 'react';
import { day, dimensions, dimensionNames, answers, phases } from '../../utils/learningCycle';
import { languageLabel, promptsGuide } from '../../utils/fieldQuestions';
import { evidenceStats, nextStep, observedLater, repeatAssessments, steps, type Step } from '../../utils/learningEvidence';
import type { LearningRow, LearningSummary } from '../../utils/learningSummary';
import './LearningEvidence.css';

const number=(n:number)=>n.toLocaleString('ko-KR');
const ratio=(n:number,base:number)=>base?number(n)+' / '+number(base)+'건 · '+(100*n/base).toFixed(1)+'%':'비교 대기';
const breakdown={sites:'현장별',languages:'답변 언어별',months:'작성월별'};
const changes=['직후부터 유지','직후에만 설명','다음 작업에서 처음 설명','계속 단서 필요'];

export function AnswerHistory({row}:{row:LearningRow}){
    const c=row.cycle;
    if(!c?.accepted.length) return null;
    const field=observedLater(row);
    return <details open className="le-history">
        <summary>이 기록의 변화 · {steps[nextStep(row)]}</summary>
        {(['before','after','transfer'] as const).map(stage=>{
            const a=c[stage];
            return <div key={stage}><b>{phases[stage]}</b>
                {a?<><span>{day(a.timestamp)} · {languageLabel(a.language)}{a.interpreter?' · 통역':''}</span>
                <p>{dimensions.map(d=>dimensionNames[d]+' '+answers[a[d]]).join(' / ')}</p>
                <q>{a.evidence}</q></>:<span>확인 대기</span>}</div>;
        })}
        <div><b>다음 작업 확인 후 관찰</b>
            {field?<><span>{day(field.timestamp)} · 문항 {field.questionNumber} · {field.result==='observed_safe'?'행동 확인':field.result==='correction_required'?'개선 필요':'관찰 보류'}</span>
                <p>{field.evidenceNote}</p></>:<p>해당 시점 이후 연결된 관찰을 확인해 주세요.</p>}</div>
        {c.lesson && <p>교육 문항 {c.lesson.questionNumber} · {c.lesson.sessionReference} · 관찰 등록 시 같은 문항을 선택하고 연결을 표시하세요.</p>}
        {c.transfer && nextStep(row)==='explain' && <p>단서가 필요했던 항목을 다시 설명한 뒤 다음 평가 기록에서 교육 전 답변을 확인하세요.</p>}
    </details>;
}

const writingKeys={cause:'위험 원인',plan:'예방대책의 행동',pledge:'다짐의 행동',both:'원인과 다짐 모두'};
export function MonthlyWriting({summary}:{summary:LearningSummary}){
    const [form,setForm]=useState('');
    const [key,metric]=useState<keyof typeof writingKeys>('cause');
    const [point,choose]=useState('');
    const series=summary.writingSeries.filter(g=>g.months.length);
    const selected=series.find(g=>g.form===form) || [...series].reverse().find(g=>g.months.some(m=>m.n)) || series[0];
    if(!selected) return <section><h4>월별 작성 변화</h4><p>작성월과 1·2차 양식이 확인된 제출 기록이 없습니다. 3차 선택형 응답은 별도 집계합니다.</p></section>;
    const months=selected.months;
    const chosen=months.find(m=>m.month===point)||[...months].reverse().find(m=>m.n)||months.at(-1)!;
    const previous=months[months.indexOf(chosen)-1];
    const delta=previous?.n && chosen.n?100*(chosen[key]/chosen.n-previous[key]/previous.n):null;
    return <section data-learning-months="">
        <h4>수기 기록에 어떤 표현이 늘었나요?</h4>
        <div className="le-choice">{series.map(g=><button type="button" key={g.form} aria-pressed={selected.form===g.form}
            onClick={()=>{setForm(g.form);choose('')}}>{g.form==='FORM-1'?'1차':'2차'} 양식 · {g.months.length}개월</button>)}</div>
        <div className="le-choice">{(Object.keys(writingKeys) as Array<keyof typeof writingKeys>).map(k=>
            <button type="button" key={k} aria-pressed={key===k} onClick={()=>metric(k)}>{writingKeys[k]}</button>)}</div>
        <p>월을 선택하면 직전 기록월과 비교합니다. 원인·예방대책·다짐을 모두 읽을 수 있는 기록만 포함합니다.</p>
        <div className="le-month-grid">{months.map(m=><button type="button" key={m.month} aria-pressed={m===chosen}
            onClick={()=>choose(m.month)} aria-label={m.month+' '+writingKeys[key]+' '+ratio(m[key],m.n)}>
            <span>{m.month.slice(2).replace('-','.')}</span><b>{m.n?Math.round(100*m[key]/m.n)+'%':'—'}</b>
            <div className="le-track"><i style={{width:(m.n?100*m[key]/m.n:0)+'%'}}/></div>
        </button>)}</div>
        <div className="lr-note" role="status">
            <b>{chosen.month} · {writingKeys[key]}　{ratio(chosen[key],chosen.n)}</b>
            <p>제출 {chosen.total}건 중 세 문항 비교 제외 {chosen.total-chosen.n}건</p>
            {delta!==null?<p>{previous.month}의 {ratio(previous[key],previous.n)} 대비 {delta>0?'+':''}{delta.toFixed(1)}%p</p>:
                <p>비교할 직전 기록월이 없거나 판독 자료가 부족합니다.</p>}
        </div>
        <p>원문 또는 한국어 번역에서 표현을 찾습니다. 공종·참여자·판독 상태에 따라 달라지며 개인의 이해도와 실제 행동을 뜻하지 않습니다. 문항 구성이 다른 3차는 제외합니다.</p>
    </section>;
}

export function PersonalHistory({row,rows}:{row:LearningRow;rows:LearningRow[]}){
    if(!row.key) return <p>현장과 단일 개인 ID를 모두 확인해야 다른 평가 기록을 연결할 수 있습니다.</p>;
    const matches=rows.filter(r=>r.key===row.key && r.cycle?.accepted.length).sort((a,b)=>String(a.record.date||'').localeCompare(String(b.record.date||'')));
    if(matches.length<2) return null;
    return <details className="le-history"><summary>이 근로자의 확인 이력 · {matches.length}건</summary>
        <p>현재 필터 안에서 같은 현장과 개인 ID로 연결했습니다. 조건이 다른 작업은 개별 근거로 읽어 주세요.</p>
        {matches.map(m=><div key={m.record.id}>
            <b>{m.record.date} · {m.trade} · {steps[nextStep(m)]}</b>
            <p>{m.form} · {m.phase||'공사 단계 미확인'} · {languageLabel(m.lang)}</p>
            {dimensions.map(d=><p key={d}>{dimensionNames[d]}　{(['before','after','transfer'] as const).map(t=>{
                const check=m.cycle?.[t];return check?answers[check[d]]:'미확인';
            }).join(' → ')}</p>)}
            <details><summary>답변과 관찰 근거</summary><AnswerHistory row={m}/></details>
        </div>)}
    </details>;
}

type Props={rows:LearningRow[];summary:LearningSummary;field:boolean;open?:(step:Step)=>void;writing:()=>void};
export function LearningEvidence({rows,summary:s,field,open,writing}:Props){
    const [metric,choose]=useState(0);
    const [split,select]=useState<keyof typeof breakdown>(field?'languages':'sites');
    const [expanded,expand]=useState(false);
    const stats=useMemo(()=>evidenceStats(rows),[rows]);
    const repeat=useMemo(()=>repeatAssessments(rows),[rows]);
    const item=stats.items[metric];
    const parts=[item.gained,item.lost,item.late,item.guided];
    const written=Object.values(s.patterns).reduce((n,x)=>n+x,0);
    const table=stats[split];
    const attention=[...stats.items].sort((a,b)=>(b.guided+b.lost+b.slipped)-(a.guided+a.lost+a.slipped))[0];
    const need=attention.guided+attention.lost+attention.slipped;
    return <>
        {field && open && <section data-learning-queue="">
            <h4>다음에 확인할 일</h4>
            <p>제출 기록마다 다음 한 단계를 표시합니다. 건수를 누르면 해당 기록을 찾을 수 있습니다.</p>
            <div className="le-queue">{(Object.keys(steps) as Step[]).map(step=>{
                const n=stats.queue.find(q=>q.name===step)?.total;
                return n?<button type="button" key={step} onClick={()=>open(step)}>{steps[step]} <b>{number(n)}건 →</b></button>:null;
            })}</div>
            {!rows.length && <p>조건에 맞는 제출 기록이 없습니다. 현장과 상단 필터를 확인하세요.</p>}
            <p>읽기 전용 기록은 PSI에 등록한 뒤 답변을 추가할 수 있습니다.</p>
        </section>}
        <section data-learning-chain="">
            <h4>교육 후 스스로 설명하고 현장에서 실천했나요?</h4>
            <p>같은 평가 기록에서 세 항목을 모두 스스로 설명하고, 다른 작업에서 설명을 유지한 뒤 해당 행동까지 관찰한 사례입니다.</p>
            <div className="le-chain">{([
                ['세 단계 완료',stats.complete],['처음 단서 필요',stats.prompted],
                ['직후·다음 스스로 설명',stats.gained],['이후 행동 확인',stats.positive]
            ] as const).map(([title,n],i)=><div key={title}><span>{title}</span>
                <b>{i && !stats.complete?'—':number(n)+'건'}</b>
                <div><i style={{width:(stats.complete?100*n/stats.complete:0)+'%'}}/></div></div>)}</div>
            <p>시작 {stats.started}건 중 미완료 {stats.started-stats.complete}건 · 이력 오류 {s.invalid}건 별도</p>
            {stats.prompted?<p className="lr-note">처음 단서가 필요했던 완료 사례 중 실천까지 확인 <b>{ratio(stats.positive,stats.prompted)}</b><br/>
                설명 개선·유지 {stats.gained}건 중 행동 보완 {stats.correction}건 · 후속 관찰 미확인 {stats.pending}건</p>
                :<p className="lr-note">{stats.complete?'처음부터 세 항목을 스스로 설명한 사례는 유지 여부를 별도로 봅니다.':'교육 전·직후·다음 작업을 모두 확인한 기록이 없어 변화율을 보류합니다.'}</p>}
            <details><summary>집계 기준과 해석</summary>
                <p>교육 전 한 항목 이상 단서가 필요했고, 교육 직후와 다음 날 이후 다른 작업에서 세 항목 모두 독립적으로 설명한 경우를 셉니다. 이후 같은 문항에 연결된 최신 현장 관찰에 증빙이 있어야 행동 확인에 포함됩니다.</p>
                <p>건수는 평가 기록 기준으로 같은 사람이 여러 번 포함될 수 있습니다. 원문 작성, 자기 설명, 행동 관찰은 별도 근거입니다. 교육의 인과 효과나 사고 감소를 확정할 수 없습니다.</p>
            </details>
        </section>
        {!stats.complete && <MonthlyWriting summary={s}/>}
        {!stats.complete && <section>
            <h4>현재 수기 기록으로 확인할 수 있는 변화</h4>
            <p>제출 {number(s.total)}건 중 예방대책과 다짐의 표현을 함께 읽을 수 있는 1·2차 기록 {number(s.usable)}건 · 원문 확인 {number(s.review)}건</p>
            <div className="lr-line"><span>다짐에서 행동 표현 탐지</span><b>{ratio(s.pledge,s.usable)}</b>
                <div><i style={{width:(s.usable?100*s.pledge/s.usable:0)+'%'}}/></div></div>
            <p>동일 조건 3개월 연속 비교 {written}사례{written?' · 둘째 달 등장 후 셋째 달 유지 '+(s.patterns['011']||0)+'건':''} · 3차 현장 요청 {s.requests}건</p>
            <button className="le-action" type="button" onClick={writing}>기록과 언어별 근거 보기 →</button>
        </section>}
        <div className="lr-grid">
            <section>
                <h4>무엇을 스스로 설명하게 됐나요?</h4>
                <div className="le-choice">{dimensions.map((d,i)=><button key={d} type="button" aria-pressed={metric===i} onClick={()=>choose(i)}>{dimensionNames[d]}</button>)}</div>
                <p>{promptsGuide[metric]}</p>
                <div aria-live="polite">
                    <p>세 단계 완료 중 처음에 이 항목의 단서가 필요했던 {item.base}건</p>
                    {item.base ? <><div className="le-stripe" aria-hidden="true">{parts.map((n,i)=><i key={i} style={{width:100*n/item.base+'%'}}/>)}</div>
                        {parts.map((n,i)=><div key={i} className="le-result"><span><i data-part={i}/>{changes[i]}</span><b>{ratio(n,item.base)}</b></div>)}</>:<p className="lr-note">이 항목의 전후 비교 자료를 기다리고 있습니다.</p>}
                    <p>처음엔 스스로 설명했지만 다음 작업에서 단서가 필요했던 사례 {item.slipped}건</p>
                </div>
                {need>0 && <p className="lr-note">다음 작업에서 단서가 가장 많이 필요했던 항목은 <b>{dimensionNames[attention.dimension]} · {need}건</b>입니다.</p>}
            </section>
            <section>
                <h4>다음 평가에서도 스스로 설명했나요?</h4>
                <p>동일인 첫 평가와 최근 평가의 <b>교육 전</b> 답변을 비교합니다. 세 항목 모두 스스로 설명했는지가 기준입니다.</p>
                {repeat.pairs.length?<div className="le-repeat">{[
                    ['단서 필요 → 스스로',repeat.up],['스스로 설명 유지',repeat.kept],['스스로 → 단서 필요',repeat.down],['계속 단서 필요',repeat.guided]
                ].map(([label,n])=><div key={label}>{label}<b>{n}명</b></div>)}</div>:<p className="lr-note">비교 가능한 두 번째 평가가 없습니다. 상단에서 전체 월을 선택하고 동일인 연결과 교육 전 답변을 확인하세요.</p>}
                <p>비교 {repeat.pairs.length}명 · 반복 완료 중 조건 불일치 {repeat.excluded}명 · 현장·개인 ID 연결 불가 {s.total-s.linked}건</p>
                <details><summary>비교 조건</summary><p>같은 현장·확정 ID의 완료 사례만 비교합니다. 공종, 공사 단계, 작성·첫 답변 언어, 양식, 교육 문항이 같고 이전 확인이 끝난 다음 날 이후 새 평가를 시작해야 합니다. 이름으로 추정하지 않습니다.</p></details>
            </section>
        </div>
        <section>
            <h4>{field?'후속 확인이 남은 시기와 답변 언어':'어디에 후속 확인이 더 필요한가요?'}</h4>
            <div className="le-choice">{(Object.keys(breakdown) as Array<keyof typeof breakdown>).filter(k=>!field||k!=='sites').map(k=>
                <button type="button" key={k} aria-pressed={split===k} onClick={()=>{select(k);expand(false)}}>{breakdown[k]}</button>)}</div>
            <p>시작한 기록 중 답변·설명 보완 또는 실천 확인이 남은 건수입니다. {split==='languages'?'첫 답변 언어 기준이며 국적과 다를 수 있습니다.':'작성일 기준입니다.'}</p>
            {table.slice(0,expanded?undefined:6).map(g=><div key={g.name} className="le-break">
                <div><b>{split==='languages'?languageLabel(g.name):g.name}</b><strong>후속 {g.followup}건</strong></div>
                <div className="le-track"><i style={{width:(g.started?100*g.followup/g.started:0)+'%'}}/></div>
                <p>{split!=='languages' && '제출 '+g.total+' · '}시작 {g.started} · 세 단계 완료 {g.complete} · 설명 개선 후 실천 확인 {g.positive}건</p>
            </div>)}
            {!table.length && <p>이 범위에서 집계할 기록이 없습니다.</p>}
            {table.length>6 && <button type="button" className="le-action" onClick={()=>expand(!expanded)}>{expanded?'접기':'전체 '+table.length+'개 보기'}</button>}
        </section>
    </>;
}
