import React,{useMemo} from 'react';
import type {WorkerRecord} from '../../types';
import {previewEvidence, type Evidence} from '../../utils/psiEvidence';
import {instantAnalysis,splitInstantRows} from '../../utils/instantAnalysis';
import type {Decisions,Verdict} from '../../utils/psiPaperReview';
import type {Plan} from '../../utils/assessmentRounds';
import './InstantAnalysis.css';

const StatisticsStory=React.lazy(()=>import('./StatisticsStory'));

type Source = { rows:Evidence[]; held?:number; absent?:number };
type Props = {
    source:Source;
    comparison?:{source:Source;plan:Plan;onlyOk:boolean;apply:(plan:Plan,checked:boolean)=>void;onDismiss?:()=>void;openAtMonths?:boolean};
    storyRecords?:WorkerRecord[];
    title:string;
    decisions?:Decisions;
    paperDecisions?:Record<string,Verdict>;
    paperKeyByRecordId?:Record<string,string>;
    openPaper?:(row:Evidence)=>void;
    onMetric?:(key:string,form:string)=>void;
};
const number=(n:number)=>n.toLocaleString('ko-KR');
const ratio=(v:{yes:number;total:number;rate:string})=>v.total
    ? number(v.yes)+' / '+number(v.total)+'건 · '+v.rate : '판독분 없음';

export function RecordPreview({records,...props}:Omit<Props,'source'>&{records:WorkerRecord[]}) {
    const source=useMemo(()=>previewEvidence(records),[records]);
    return <InstantAnalysis {...props} source={source} storyRecords={records}/>;
}

export function InstantAnalysis({source,comparison,title,decisions,paperDecisions,paperKeyByRecordId,onMetric,storyRecords,openPaper}:Props) {
    const [open,setOpen]=React.useState(false);
    const {rows,held=0,absent=0}=source;
    const memory=React.useRef<{rows:Evidence[];plan:Plan}>(undefined);
    const verdict=React.useCallback((row:Evidence)=>{
        if(row.paper) return decisions?.get(row.paper.key);
        const key=paperKeyByRecordId?.[row.id];
        return key ? paperDecisions?.[key] : undefined;
    },[decisions,paperDecisions,paperKeyByRecordId]);
    const s=useMemo(()=>instantAnalysis(rows,verdict),[rows,verdict]);
    const input=comparison?.source??source;
    const scope=useMemo(()=>open?splitInstantRows(input.rows,verdict):null,[open,input.rows,verdict]);
    React.useEffect(()=>{if(comparison?.openAtMonths)setOpen(true)},[comparison?.openAtMonths]);
    if (!input.rows.length&&!input.held&&!input.absent) return null;
    const notes=[absent && '미제출 '+number(absent)+'건',held && 'ID 중복·누락 '+number(held)+'행',
        s.failed && '분석 실패 '+number(s.failed)+'건',s.flagged && '수정 필요·보류·반려 '+number(s.flagged)+'건'].filter(Boolean);
    return <section className="psi-instant" data-instant-analysis="" aria-label={title}>
        <header><h3>{title}</h3><span>{s.pending?'미대조 포함 · 잠정':s.size?'대조·승인분':'집계 대기'}</span></header>
        <button type="button" className="pi-story" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
            <b>통계 분석 열기</b><span>월 선택·회차 · 그래프·교차분석　↗</span>
        </button>
        {scope&&<React.Suspense fallback={<span role="status">통계를 준비하고 있습니다…</span>}>
            <StatisticsStory startAtMonths={comparison?.openAtMonths} apply={comparison?.apply} onlyOk={comparison?.onlyOk}
                currentPlan={comparison?.plan??(memory.current?.rows===rows?memory.current.plan:undefined)} rememberPlan={plan=>{memory.current={rows,plan}}} openPaper={openPaper} ready={scope.ready} checked={scope.checked} records={storyRecords} absent={input.absent}
                held={input.held} title={title} excluded={scope.failed+scope.flagged} close={()=>{setOpen(false);comparison?.onDismiss?.()}}/>
        </React.Suspense>}
        <div className="pi-scope" role="status">
            <b>집계 {number(s.size)}건</b><span>대조 전 {number(s.pending)}건</span><span>대조·승인 {number(s.checked)}건</span>
        </div>
        {!!s.size && <div className="pi-bar" aria-hidden="true"><i style={{width:(100*s.checked/s.size)+'%'}}/></div>}
        {!!notes.length && <p>이 요약에서 제외　{notes.join(' · ')}</p>}
        {!!s.quality && <p>인식 품질 확인 필요 {number(s.quality)}건 포함</p>}
        {!!s.other && <p>양식 미확인·기타 {number(s.other)}건은 양식별 지표에서 제외했습니다.</p>}
        {!!s.hazards.length && <div className="pi-hazards"><b>자주 나온 위험</b>{s.hazards.map(([h,n])=>
            <span key={h}>{h}　{number(n)}건</span>)}</div>}
        <div className="pi-forms">{s.forms.map(f=><div className="pi-form" key={f.form}>
            <h4>{f.label} 양식　{number(f.size)}건</h4>
            {f.items.map(m=><div className="pi-metric" key={m.key}>
                {onMetric?<button type="button" onClick={()=>onMetric(m.key,f.form)}>{m.label} ↗</button>:<span>{m.label}</span>}
                <b>{ratio(m.all)}</b>
            </div>)}
        </div>)}</div>
        {s.forms.some(f=>f.label==='3차') && <p>개선란 기재 중 요청 판정 대기 {s.pendingRequests}건 · 관리자 요청 확인 {s.confirmedRequests}건 · 위험 선택 검토 {s.uncheckedHazards}건 · 개선·행동란 재확인 {s.unresolvedQ4}건</p>}
        {!!s.forms.length && <>
            <p>문항별로 판독이 완료된 기록을 전체 기준으로 계산합니다. 기재 내용만으로 실천이나 개선 완료를 판단할 수 없습니다.</p>
            <details><summary>대조 상태별 비율과 제외 건수</summary>
                {s.forms.map(f=>f.items.map(m=><div className="pi-compare" key={f.form+m.key}>
                    <b>{f.label} · {m.label}</b>
                    <span>대조 전　{ratio(m.pending)}</span><span>대조·승인　{ratio(m.checked)}</span>
                    <span>지표 제외 {f.size-m.all.total}건{m.all.reasons?' · '+m.all.reasons:''}</span>
                </div>))}
                <p>대조 전과 대조·승인은 서로 다른 기록입니다. 비율 차이는 같은 기록의 수정 전후 변화가 아닙니다.</p>
            </details>
        </>}
    </section>;
}
