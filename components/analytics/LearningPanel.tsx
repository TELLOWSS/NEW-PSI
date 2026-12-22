import React, { useMemo, useState } from 'react';
import type { WorkerRecord } from '../../types';
import { learningRows, learningSummary, type LearningSummary, type LearningRow } from '../../utils/learningSummary';
import { dimensions, dimensionNames, phases, held } from '../../utils/learningCycle';
import { fieldQuestions, languageLabel, promptsGuide } from '../../utils/fieldQuestions';
import { QuestionSheet } from '../ocr/LearningCheckPanel';
import { WorkerPracticeVerificationPanel } from '../ocr/WorkerPracticeVerificationPanel';
import '../ocr/LearningPanel.css';

const f=(n:number)=>n.toLocaleString('ko-KR');
const pct=(n:number,d:number)=>d?(100*n/d).toFixed(1)+'%':'산출 보류';
const groups={all:'전체',KO:'한국어',other:'한국어 외',UNKNOWN:'언어 미확인'};
type Group=keyof typeof groups;
type Snapshot=Record<Group,LearningSummary> & {absent:number;blocked:number};
const groupName=(s:string)=>s==='other'?'한국어 외':languageLabel(s);
const pctLabel=(n:number,d:number)=>d?f(n)+' / '+f(d)+'건 · '+pct(n,d):'비교 자료 없음';

function Writing({s}:{s:LearningSummary}) {
    const [month,choose]=useState('');
    const point=s.months.find(m=>m.month===month);
    const tracks=Object.values(s.patterns).reduce((n,v)=>n+v,0);
    const max=Math.max(1,...s.months.map(m=>m.total));
    return <>
        <div className="lr-grid">
            <section>
                <h4>어떤 답을 다시 읽어야 할까요?</h4>
                <p>1·2차 양식에서 두 답을 대조할 수 있는 기록 <b>{f(s.usable)}건</b></p>
                {([['예방대책에만 행동 표현',s.planOnly],['두 문항에 모두 표현',s.both],['다짐에만 행동 표현',s.pledge-s.both],
                    ['두 문항 모두 미탐지',s.usable-s.planOnly-s.pledge]] as const).map(([label,n])=>
                    <div key={label} className="lr-line"><span>{label}</span><b>{f(n)}건</b>
                    <div><i style={{width:(s.usable?100*n/s.usable:0)+'%'}}/></div></div>)}
                <p className="lr-note">다짐에 표현이 없어도 대책에 적었을 수 있습니다. “오늘 직접 할 일과 도움이 필요한 일은 각각 무엇인가요?”</p>
                <p>3차 현장 요청 기재 {f(s.requests)}건 · 3차의 선택형 응답은 위 비교에서 제외합니다.</p>
            </section>
            <section>
                <h4>어느 언어의 기록을 더 확인해야 할까요?</h4>
                <p>언어는 작성 기준입니다. 재확인 건수는 번역·판독·답변 상태를 살피는 데 씁니다.</p>
                <div className="lr-wrap"><table><thead><tr><th>작성 언어</th><th>제출</th><th>확인 필요</th><th>비중</th></tr></thead>
                <tbody>{s.languageGroups.filter(g=>g.total).map(g=><tr key={g.code}><th>{groupName(g.code)}</th>
                <td>{f(g.total)}</td><td>{g.review}</td><td>{pct(g.review,g.total)}</td></tr>)}</tbody></table></div>
                <p className="lr-note">{s.reasons.map(r=>r.reason+' '+f(r.n)+'건').join(' · ')||'확인 대기 없음'}</p>
                <details><summary>언어별 확인 대상 보기</summary>{s.byLanguage.map(g=><p key={g.code}>{languageLabel(g.code)}　{f(g.total)}건 중 {f(g.review)}건 확인 필요</p>)}</details>
            </section>
        </div>
        <section><h4>월별 제출과 원문 확인</h4>
            <p>막대를 눌러 해당 월을 살펴보세요. 짙은 청록색은 분류된 기록, 주황색은 원문 확인 대상입니다.</p>
            <div className="lr-months">{s.months.map(m=><button type="button" key={m.month} aria-pressed={m.month===point?.month}
                aria-label={m.month+' 제출 '+m.total+'건, 확인 필요 '+m.review+'건'} onClick={()=>choose(m.month===point?.month?'':m.month)}>
                <b>{m.total}</b><div style={{height:94*m.total/max+'px'}}><i style={{height:(100*m.review/m.total)+'%'}}/></div><span>{m.month==='월 미확인'?'미상':m.month.slice(2).replace('-','.')}</span></button>)}</div>
            <p role="status"><b>{point?.month||'전체 기간'}</b>　제출 {f((point||s).total)}건 · 확인 필요 {f((point||s).review)}건 · 1·2차 두 답 모두 행동 표현 {pctLabel((point||s).both,(point||s).usable)}</p>
        </section>
        <section><h4>같은 근로자의 다짐은 어떻게 달라졌나요?</h4>
            <p>현장과 단일 식별 ID가 있는 제출 {f(s.linked)}건 · 3개월 연속 비교 {tracks}사례</p>
            {tracks ? <div className="lr-patterns">{['011','111','001','101','010','110','100','000'].map((k,i)=>
                <div key={k}><b>{[...k].map(a=>a==='1'?'●':'○').join(' ')}</b> {['등장 후 유지','계속 등장','최근 등장','재등장','일시 등장','최근 미탐지','연속 미탐지 전환','계속 미탐지'][i]} <strong>{s.patterns[k]||0}건</strong></div>)}</div>
                : <p className="lr-note">비교를 보류합니다. 저장 기록의 ‘현장·공종·근로자 통계’에서 명부와 동일인 후보를 확인하세요. 이름으로 자동 연결하지 않습니다.</p>}
            <p>● 다짐에 행동 표현 탐지　○ 미탐지. 같은 현장·ID의 첫 연속 3개월을 사용합니다. 공종·공사 단계·언어·양식이 같고 월별 1건인 1·2차 자료만 포함합니다. 작성 표현만으로 이해도를 판정하지 않습니다.</p>
        </section>
    </>;
}

function Outcomes({s}:{s:LearningSummary}) {
    return <>
        <section>
            <h4>다른 작업에서도 스스로 설명했나요?</h4>
            <p>기록 1건에서 같은 근로자를 확인한 세 단계가 한 사례입니다. 필터는 평가 기록 작성일을 기준으로 합니다.</p>
            <div className="lr-flow">{[['시작',s.assigned],['교육 전 확인',s.base],['직후 확인',s.lessons],['다음 작업 확인',s.complete]].map(([label,n])=>
                <div key={label}><span>{label}</span><strong>{f(Number(n))}건</strong></div>)}</div>
            <p>미완료 {s.assigned-s.complete}건 중 답변 확인 보류 {s.waiting}건 · 이력 오류 별도 {s.invalid}건 · 통역 이용 {s.interpreted}건</p>
            {!s.complete && <p className="lr-note">세 단계가 끝난 사례가 없어 개선율을 산출하지 않습니다. 교육 전 답변을 먼저 기록하고 교육 직후와 다음 작업에서 같은 질문으로 확인하세요.</p>}
            <div className="lr-wrap"><table><thead><tr><th>완료 사례 중<br/>스스로 설명</th><th>교육 전</th><th>직후</th><th>다음 작업</th></tr></thead>
            <tbody>{[...s.items.map(t=>({name:dimensionNames[t.dimension],values:t.values})),{name:'세 항목 모두',values:[s.selfBefore,s.selfAfter,s.selfLater]}].map(row=>
                <tr key={row.name}><th>{row.name}</th>{row.values.map((v,i)=><td key={i}>{s.complete?v+' / '+s.complete:'—'}</td>)}</tr>)}</tbody></table></div>
        </section>
        <div className="lr-grid">
            <section><h4>처음 단서가 필요했던 사례</h4>
                <p>직후와 다음 작업에서 세 항목 모두 스스로 설명</p><strong>{pctLabel(s.improved,s.guidedTotal)}</strong>
                <p>교육 전 {s.initiallyGuided}건 중 미완료 {s.initiallyGuided-s.guidedTotal}건</p></section>
            <section><h4>처음부터 스스로 설명한 사례</h4>
                <p>직후와 다음 작업에서도 세 항목 모두 유지</p><strong>{pctLabel(s.retained,s.stableTotal)}</strong>
                <p>교육 전 {s.initiallyIndependent}건 중 미완료 {s.initiallyIndependent-s.stableTotal}건</p></section>
        </div>
        <section><h4>설명한 행동을 현장에서도 관찰했나요?</h4>
            <p>직후 확인 {s.lessons}건 중 현장 관찰 {s.observed}건 · 관찰 불가 {s.unobserved}건 · 관찰 미연결 {s.lessons-s.observed-s.unobserved}건</p>
            <p>해당 행동 관찰 {s.positive}건 · 개선 필요 {s.observed-s.positive}건. 같은 교육과 문항에 직접 연결된 최근 결과만 사용합니다.</p>
            <p className="lr-note">직후와 다음 작업에서 스스로 설명했고 현장 관찰도 긍정적인 사례　{pctLabel(s.linkedPositive,s.complete)}</p>
            <h4>답변 언어별 후속 확인</h4>
            {s.responseLanguages.length?s.responseLanguages.map(l=><p key={l.code}>{languageLabel(l.code)}　시작 {l.started}건 · 세 단계 완료 {l.complete}건 · 후속 확인 {l.started-l.complete}건</p>):<p>교육 전 답변 언어가 기록되면 표시합니다.</p>}
            <p>완료 사례와 미완료 수를 함께 보세요. 소수 표본, 작업 조건, 참여자 변화가 결과에 영향을 줍니다. 교육의 인과 효과나 사고 감소를 확정할 수 없습니다.</p>
        </section>
    </>;
}

function FieldGuide(){
    const [lang,set]=useState('KO');
    return <section><h4>현장에서 함께 읽는 세 가지 질문</h4>
        <p>먼저 작업 장면을 보여 주고 자기 말이나 그림으로 설명하게 해 주세요. 답을 유도하지 않고 통역으로 뜻을 전달할 수 있습니다.</p>
        <label>질문 언어 <select value={lang} onChange={e=>set(e.target.value)}>{Object.keys(fieldQuestions).map(k=><option value={k} key={k}>{languageLabel(k)}</option>)}</select></label>
        <QuestionSheet language={lang}/>
        <details><summary>관리자용 확인 기준과 교육 순서</summary>
            {dimensions.map((d,i)=><p key={d}><b>{dimensionNames[d]}</b>　{promptsGuide[i]}</p>)}
            <p>① 교육 전에는 답을 알려주지 않습니다. 스스로 설명, 단서 후 설명, 보류 중 하나를 고릅니다.</p>
            <p>② 첫 답변을 저장한 뒤 교육합니다. “작업 전에 어떤 일이 생길지 함께 찾고, 내가 할 일과 현장이 바꿀 일을 정하기 위해 적습니다.”</p>
            <p>③ 교육 전달 이력을 남기고 같은 날 다시 물어봅니다. 다음 날 이후 비슷한 난도의 다른 장면으로 확인합니다.</p>
            <p>④ 현장 관찰은 실제로 본 경우만 연결하고, 개선 요청은 현장 조치에서 별도로 처리합니다.</p>
        </details></section>;
}

type Props={records?:WorkerRecord[]; saved?:WorkerRecord[]; save?:(r:WorkerRecord,previous:WorkerRecord)=>Promise<boolean>; snapshot?:Snapshot; scope?:string};
const empty:WorkerRecord[]=[];
function Entry({rows,saved,save}:{rows:LearningRow[];saved:WorkerRecord[];save:(r:WorkerRecord,previous:WorkerRecord)=>Promise<boolean>}) {
    const [id,set]=useState(''),[query,search]=useState('');
    const [queue,filter]=useState('all');
    const byId=new Map(rows.map(r=>[r.record.id,r] as const));
    const stage=(id:string)=>{
        const cycle=byId.get(id)?.cycle;
        if(!cycle)return '이력 확인';
        if(!cycle.next)return '세 단계 완료';
        const last=cycle.accepted.at(-1);
        return phases[cycle.next]+(last && held(last)?' 재확인':' 대기');
    };
    const matches=(id:string)=>{
        const row=byId.get(id);
        if(!row)return false;
        if(queue==='open')return !!row.cycle?.accepted.length && !!row.cycle.next;
        if(queue==='review')return !!row.reason;
        if(queue==='observe')return !!row.cycle?.after && (!row.cycle.field || row.cycle.field.result!=='observed_safe');
        return true;
    };
    const inScope=(r:WorkerRecord)=>{
        const current=byId.get(r.id)?.record;
        return !!current && current.date===r.date && current.name===r.name;
    };
    const options=saved.filter(r=>inScope(r) && (matches(r.id)||r.id===id) &&
        [r.name,r.jobField,r.date].some(x=>String(x||'').includes(query.trim())));
    const selected=options.find(r=>r.id===id);
    return <section><h4>저장된 평가 기록에서 확인 시작하기</h4>
        <p>같은 기록을 다시 열어 후속 답변을 입력하세요. 수기 작업대의 읽기 전용 자료는 원본 대조 후 PSI에 정식 등록해야 합니다.</p>
        <div className="lr-tools"><input aria-label="저장 기록 검색" placeholder="성명·공종·작성일 검색" value={query} onChange={e=>{search(e.target.value);set('')}}/>
        <select aria-label="확인할 기록" value={queue} onChange={e=>{filter(e.target.value);set('')}}>
            <option value="all">전체 기록</option><option value="open">시작 후 미완료</option>
            <option value="review">원문 확인 필요</option><option value="observe">현장 관찰·재확인 필요</option>
        </select></div>
        <label>평가 기록 {f(options.length)}건<select value={selected?.id||''} onChange={e=>set(e.target.value)}>
            <option value="">본인과 작업일을 확인하고 선택하세요</option>
            {options.map(r=><option key={r.id} value={r.id}>{r.date} · {r.jobField} · {r.name} · {languageLabel(byId.get(r.id)!.lang)} · {stage(r.id)}</option>)}
        </select></label>
        {selected && <p className="lr-note">{stage(selected.id)}　{byId.get(selected.id)?.reason}　본인과 실제 답변 언어를 대조하고 시작하세요.</p>}
        {selected && <WorkerPracticeVerificationPanel key={selected.id} record={selected} onPersist={(next:WorkerRecord)=>save(next,selected)}/>}
    </section>;
}
export function LearningPanel({records=empty,saved=empty,save,snapshot,scope}:Props){
    const [tab,show]=useState(0);
    const [group,select]=useState<Group>('all');
    const data=useMemo(()=>learningRows(records),[records]);
    const chosen=useMemo(()=>data.rows.filter(r=>group==='all'||(group==='other'?!['KO','UNKNOWN'].includes(r.lang):r.lang===group)),[group,data]);
    const s=useMemo(()=>snapshot?.[group]||learningSummary(chosen),[snapshot,group,chosen]);
    return <div className="lr-panel" data-psi-learning="true">
        <div className="lr-title"><small>PSI　 /　위험인지 성장과 계도 효과</small>
            <h2>교육이 끝난 뒤에도 스스로 설명할 수 있을까요?</h2>
            <p>{scope}　·　작성 언어 {groups[group]}　·　제출 {f(s.total)}건　·　원문 확인 {f(s.review)}건</p>
            {(data.blocked>0||snapshot) && <p>전체 자료 중 ID 중복·누락 보류 {snapshot?.blocked??data.blocked}건 · 미제출 {snapshot?.absent??data.absent}건 별도</p>}
        </div>
        <div className="lr-tools">{['기록과 언어','교육 전후와 실천','현장 질문',...(save?['확인 등록']:[])].map((label,i)=>
            <button key={label} type="button" aria-pressed={tab===i} onClick={()=>show(i)}>{label}</button>)}
            {tab!==2 && <select aria-label="작성 언어 범위" value={group} onChange={e=>select(e.target.value as Group)}>
            {Object.entries(groups).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}
        </div>
        <div className="lr-content">
        {tab===0 && <Writing s={s}/>}
        {tab===1 && <Outcomes s={s}/>}
        {tab===2 && <FieldGuide/>}
        {tab===3 && save && <Entry rows={chosen} saved={saved} save={save}/>}
        </div>
    </div>;
}
