import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { WorkerRecord } from '../../types';
import {
    buildRiskTopographyModel, signalMatrix, signalRows,
    type SignalRow, type SignalScope, type TopographyAxisMode, type TopographyCell,
} from '../../utils/riskTopographyMath';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { voiceQuestionNumber } from '../../utils/workerVoiceReview';
import { renderRiskTopographyCanvas, width, height, type Mark } from './signalCanvas';
import './signalLandscape.css';

export { renderRiskTopographyCanvas };
export function renderRiskTopographyPngDataUrl(records: readonly WorkerRecord[], mode: TopographyAxisMode = 'trade-hazard',
    options?: SignalScope & { isDark?: boolean }) {
    if (typeof document === 'undefined') return null;
    const model = buildRiskTopographyModel(records,mode,options);
    const canvas = document.createElement('canvas');
    renderRiskTopographyCanvas(canvas,model,!!options?.isDark);
    return {dataUrl: canvas.toDataURL('image/png'), model};
}

interface Props extends SignalScope {
    lens?: 'hazard'|'voice'|'overview';
    compact?: boolean;
    records: readonly WorkerRecord[];
    onOpenRecord?: (record: WorkerRecord) => void;
    aggregates?: SignalRow[];
}
const fmt = (n:number) => n.toLocaleString('ko-KR');
const cellKey = (c:TopographyCell) => JSON.stringify([c.xLabel,c.yLabel]);
const questions:Record<string,string> = {
    '대책에만':'적어 주신 대책 중 오늘 직접 할 일은 무엇인가요?',
    '다짐에만':'이 행동이 필요한 위치와 위험을 짚어 주시겠어요?',
    '두 답 모두':'작업 위치가 바뀌면 대책도 어떻게 달라질까요?',
    '둘 다 미탐지':'가장 걱정되는 순간을 말이나 그림으로 설명해 주시겠어요?',
    '원문 확인':'답변 누락과 번역 상태를 확인하고 원문을 함께 읽어 보세요.',
    '현장 요청 기재':'요청을 누가 언제까지 처리하고 결과를 어떻게 알려 줄까요?',
    '개인 행동 기재':'이 행동을 실천하려면 현장에서 무엇을 도와야 할까요?',
};

export function RiskTopographyBlueprint({records, paperDecisions, paperKeyByRecordId, scopeLabel, onOpenRecord,
    lens='overview', aggregates, compact}: Props) {
    const voice = lens==='voice';
    const [overview,setOverview] = useState<TopographyAxisMode>('trade-month');
    const mode = voice ? 'trade-voice' : lens==='hazard' ? 'trade-hazard' : overview;
    const [filter,setFilter] = useState('');
    const [high,setHigh] = useState(false);
    const [matrix,setMatrix] = useState(false);
    const [month,setMonth] = useState('');
    const [play,setPlay] = useState(false);
    const [choice,setChoice] = useState('');
    const [hover,setHover] = useState<Mark>();
    const [show,setShow] = useState(0);
    const ref=useRef<HTMLCanvasElement>(null), marks=useRef<Mark[]>([]);
    const dark = useResolvedTheme()==='dark';
    const source=useMemo(()=>aggregates || signalRows(records,mode,{paperDecisions,paperKeyByRecordId}).rows,
        [aggregates,records,mode,paperDecisions,paperKeyByRecordId]);
    const isRisk=mode==='trade-hazard';
    const categories=useMemo(()=>[...new Set(source.flatMap(row=>row.categories))],[source]);
    const category=categories.includes(filter)?filter:'';
    const months=useMemo(()=>[...new Set(source.map(r=>r.month))].sort(),[source]);
    const period=months.includes(month)?month:'';
    const base=useMemo(()=>{
        const rows=source.filter(r=> (!isRisk || !high || r.high) && (!category || r.categories.includes(category)));
        return signalMatrix(category ? rows.map(r=>({...r,categories:[category]})):rows,mode);
    },[source,mode,category,high,isRisk]);
    const model=useMemo(()=>{
        if (!period) return base;
        const rows=source.filter(r=>r.month===period && (!isRisk || !high || r.high) && (!category || r.categories.includes(category)));
        return signalMatrix(category ? rows.map(r=>({...r,categories:[category]})):rows,mode,0,base);
    },[source,period,base,category,mode,isRisk,high]);
    const focus=(choice && model.cells.find(c=>cellKey(c)===choice)) || model.peaks[0];
    const displayMonths = mode!=='trade-month' && months.length>1;
    const history=focus && base.cells[focus.xi*base.yLabels.length+focus.yi];
    const max=period ? Math.max(1,...base.cells.flatMap(c=>Array.from(c.byMonth.values()))) : base.peaks[0]?.count || 1;
    const series=months.map(m=>history?.byMonth.get(m) || 0);
    const tradeTotal=focus ? source.reduce((n,row)=>n+(
        row.trade===focus.xLabel && (!period || row.month===period) && (!isRisk || !high || row.high) ? row.count:0
    ),0) : 0;
    const idx=months.indexOf(period);
    const top=Math.max(1,...series);
    const prior=idx>0 ? months[idx-1] : '';
    const priorTotal=focus && prior ? source.reduce((n,row)=>n+(row.month===prior && row.trade===focus.xLabel && (!isRisk || !high || row.high) ? row.count : 0),0) : 0;
    const delta=tradeTotal && priorTotal && mode!=='trade-month' && period!=='월 미확인'
        ? 100*(series[idx]/tradeTotal-series[idx-1]/priorTotal) : null;
    const reset=()=>{setShow(0);setChoice('');setHover(undefined);setPlay(false)};
    const select=(cell:TopographyCell)=>{reset();setChoice(cellKey(cell))};
    const jump=(m:string)=>{setShow(0);setPlay(false);setMonth(m)};
    useEffect(()=>{setPlay(false);setShow(0);setHover(undefined);setChoice('');setMonth('');setFilter('');setHigh(false)},[source]);
    useEffect(()=>{
        if (!play) return;
        const timer=window.setTimeout(()=>{
            if(idx>=months.length-1) setPlay(false);
            else setMonth(months[idx+1]);
        },1750);
        return ()=>window.clearTimeout(timer);
    },[play,months,idx]);
    useEffect(()=>{
        setHover(undefined);
        const canvas=ref.current;
        if(!canvas || matrix) return;
        const draw=(rise:number)=>{marks.current=renderRiskTopographyCanvas(canvas,model,dark,focus,max,rise)};
        if(!play || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {draw(1);return}
        let frame=0;
        const start=performance.now();
        const animate=(time:number)=>{
            const t=Math.min(1,Math.max(0,(time-start)/350));
            draw(1-(1-t)**3);
            if(t<1)frame=requestAnimationFrame(animate);
        };
        frame=requestAnimationFrame(animate);
        return ()=>cancelAnimationFrame(frame);
    },[model,dark,matrix,focus,max,play]);
    const hit=(e: React.MouseEvent<HTMLCanvasElement>)=>{
        const box=e.currentTarget.getBoundingClientRect();
        const x=(e.clientX-box.left)*width/box.width, y=(e.clientY-box.top)*height/box.height;
        const distance=(m:Mark)=>Math.hypot(x-m.x,y-m.y);
        return marks.current.filter(m=>distance(m)<=Math.min(52,22*width/box.width)).sort((a,b)=>distance(a)-distance(b))[0];
    };
    const download=()=>{
        const canvas=document.createElement('canvas');
        renderRiskTopographyCanvas(canvas,model,dark,focus,max);
        const ctx=canvas.getContext('2d')!;
        ctx.textAlign='left';ctx.font='bold 16px sans-serif';
        ctx.fillText([period||'조회 기간',category,isRisk&&high?'자가평가 상':'',fmt(model.totalSubmitted)+'건'].filter(Boolean).join(' · '),28,65);
        const a=document.createElement('a');
        a.href=canvas.toDataURL('image/png');a.download='PSI_'+model.title+'_'+(period||'전체')+'.png';a.click();
    };
    const headline=voice?'근로자는 어떤 행동을 적었나요?':lens==='hazard'?'어떤 위험이 반복해서 언급됐나요?':model.title;
    const hint=voice ? '1·2차는 예방대책과 다짐에서 구체적 행동 표현을 찾습니다. 3차는 현장 요청을 우선해 별도로 분류합니다.'
        : isRisk ? '같은 제출에서 각 위험 코드를 한 번씩 셉니다. 복수 선택을 포함하며 사고 발생률을 뜻하지 않습니다.'
        : '한 장을 한 건으로 집계합니다. 같은 근로자의 여러 회차가 포함될 수 있습니다.';
    const guide=focus && (voice ? questions[focus.yLabel] :
        ['코드 미분류','선택 확인','모름 선택','없음 선택','기타 위험'].includes(focus.yLabel) ? '원문과 체크 항목을 대조해 위험 유형을 확인하세요.'
        : isRisk ? '같은 작업 조건에서 반복된 내용인지 원문과 현장 조치 이력을 함께 확인하세요.' : '제출량이 달라진 시점의 작업 규모와 참여 인원을 함께 확인하세요.');
    return <section className="psi-land" data-psi-risk-topography="true" data-lens={lens} aria-label={headline}>
        <header>
            <div><small>PSI　 /　{voice?'근로자 의견 분석':lens==='hazard'?'선행위험신호 분석':'제출 기록 통계'}</small>
            <h3>{headline}</h3><p>{scopeLabel}　·　선택 범위 제출 <b>{fmt(model.totalSubmitted)}건</b></p></div>
            <div className="sl-actions">
                <button type="button" aria-pressed={!matrix} onClick={()=>setMatrix(false)}>입체도</button>
                <button type="button" aria-pressed={matrix} onClick={()=>setMatrix(true)}>전체 수치표</button>
                <button type="button" onClick={download} disabled={!focus}>입체도 저장</button>
            </div>
        </header>
        <div className="sl-filters">
            {lens==='overview' && !aggregates && <select aria-label="통계 항목" value={mode} onChange={e=>setOverview(e.target.value as TopographyAxisMode)}>
                <option value="trade-month">월별 제출</option><option value="trade-hazard">위험 유형</option><option value="trade-nationality">국적 분포</option></select>}
            {mode!=='trade-month' && <select aria-label="분석 유형" value={category} onChange={e=>{reset();setFilter(e.target.value)}}>
                <option value="">{voice?'모든 응답 유형':isRisk?'모든 위험 유형':'전체 국적'}</option>
                {categories.map(y=><option key={y}>{y}</option>)}</select>}
            {isRisk && <button type="button" aria-pressed={high} onClick={()=>{reset();setHigh(!high)}}>자가평가 ‘상’만</button>}
            <select aria-label="분석 월" value={period} onChange={e=>jump(e.target.value)}>
                <option value="">기간 전체</option>{months.map(m=><option key={m}>{m}</option>)}</select>
            {displayMonths && <button type="button" aria-pressed={play} onClick={()=>{
                setShow(0); if(!play && (idx<0 || idx===months.length-1)) setMonth(months[0]); setPlay(!play)
            }}>{play?'Ⅱ 일시정지':'▶ 월별 재생'}</button>}
            {(category||period||high||choice) && <button type="button" onClick={()=>{reset();setMonth('');setHigh(false);setFilter('')}}>초기화</button>}
        </div>
        <div className="sl-insights" role="region" aria-label="현장 핵심 요약">
            <div className="sl-insight-card is-scope">
                <small>[ 시야의 확장 ]</small>
                <p>{model.narrative.scopeText}</p>
            </div>
            <div className="sl-insight-card is-volume">
                <small>[ 데이터 규모 ]</small>
                <p>
                    실제 제출 <b>{fmt(model.totalSubmitted)}건</b> · <b>{model.xLabels.length}개 공종</b>
                    {model.foreignCount>0
                        ? <> · 외국인 작성 {fmt(model.foreignCount)}건 ({model.foreignRate}%)</>
                        : model.notSubmittedCount>0
                            ? <> · 미제출 {fmt(model.notSubmittedCount)}건 별도</>
                            : null}
                </p>
            </div>
            <div className="sl-insight-card is-shadow">
                <small>[ 관리 사각지대 · 그림자 위험 ]</small>
                <p>
                    원문 대조 전 <b>{fmt(model.unverifiedCount)}건</b> · 예시 복사 의심 <b>{fmt(model.templateCopyCount)}건</b>
                    {' '}(중복 제외 <b>{fmt(model.shadowRiskCount)}건</b> 원문 확인 필요)
                </p>
            </div>
        </div>
        <div className="sl-body">
            <div className="sl-plot">
            {!matrix && <button type="button" className="sl-expand" onClick={e=>{const el=e.currentTarget.parentElement;if(document.fullscreenElement) void document.exitFullscreen();else if(el?.requestFullscreen) void el.requestFullscreen().catch(()=>setMatrix(true));else setMatrix(true)}}>화면 확대 / 복귀</button>}
            {matrix ? <div className="sl-table" tabIndex={0} role="region" aria-label="공종별 수치표">
                <table><thead><tr><th>공종 / 건</th>{model.yLabels.map(y=><th key={y}>{y}</th>)}</tr></thead>
                <tbody>{model.xLabels.map((x,i)=><tr key={x}><th>{x}</th>{model.cells.slice(i*model.yLabels.length,(i+1)*model.yLabels.length).map(c=>
                    <td key={c.yLabel}><button type="button" aria-label={x+' '+c.yLabel+' '+c.count+'건'} aria-pressed={focus===c}
                        style={focus===c?{}:{background:'rgba(49,145,189,'+(.32*Math.sqrt(c.count/max))+')'}} disabled={!c.count}
                        onClick={()=>select(c)}>{fmt(c.count)}</button></td>)}</tr>)}</tbody></table>
            </div> : <div className="sl-map">
                <canvas ref={ref} aria-label={model.title+' · 전체 수치표에서 모든 조합 선택 가능'}
                    onMouseMove={e=>setHover(hit(e))} onMouseLeave={()=>setHover(undefined)} onClick={e=>{const m=hit(e);if(m)select(m.cell)}}/>
                {hover && model.cells.includes(hover.cell) && <span className="sl-tip">{hover.cell.xLabel} · {hover.cell.yLabel}　{hover.cell.count}건</span>}
            </div>}
            <p className="sl-key">{matrix?'셀을 선택하면 아래에 해당 조합의 근거가 표시됩니다.':'높이와 색은 건수입니다. 축별 상위 6 × 5개 이내로 표시하며 선택한 조합을 포함합니다. 전체 수치표에서 모든 조합을 확인하세요.'} {hint}</p>
            </div>
            <div className="sl-info">
                <small>선택한 조합　 /　{period||'기간 전체'}</small>
                {focus ? <>
                <h4 aria-live={play?'off':'polite'}>{focus.xLabel} · {focus.yLabel} <strong>{fmt(focus.count)}건</strong></h4>
                {tradeTotal>0 && <p>해당 공종 {high && isRisk?'자가평가 상 ':''}제출 {fmt(tradeTotal)}건 중 <b>{(100*focus.count/tradeTotal).toFixed(1)}%</b></p>}
                {delta!==null && <p>{prior}의 {series[idx-1]} / {priorTotal}건 대비 {delta>0?'+':''}{delta.toFixed(1)}%p</p>}
                <p>{isRisk?'자가평가 상 '+fmt(focus.highRiskCount)+'건　·　':''}원문 대조 전 또는 예시 복사 의심 {fmt(focus.shadowCount)}건</p>
                <div className="sl-note">{guide}</div>
                {displayMonths && <>
                <b>기간 흐름　{series.filter(n=>n>0).length} / {months.length}개월에 등장</b>
                <div className="sl-series">{months.map((m,i)=><button key={m} type="button" onClick={()=>jump(m)}
                    title={m+' · '+series[i]+'건'} aria-label={m+' '+series[i]+'건'} aria-pressed={m===period}>
                    <i style={{height:(series[i]/top*100)+'%'}}/></button>)}</div>
                <div className="sl-dates"><span>{months[0]}</span><span>최대 {top}건</span><span>{months.at(-1)}</span></div></>}
                <b>가장 많이 기록된 조합</b>
                <div className="sl-list">{model.peaks.slice(0,compact?3:4).map((c,i)=><button key={cellKey(c)} type="button"
                    aria-pressed={c===focus} onClick={()=>select(c)}><em>{i+1}</em><span>{c.xLabel} · {c.yLabel}</span><b>{fmt(c.count)}건</b></button>)}</div>
                {focus.records.length>0 && <button type="button" className="sl-open" aria-expanded={show>0}
                    onClick={()=>{setPlay(false);setShow(show?0:10)}}>{show?'근거 닫기':'선택한 응답 확인　↘'}</button>}
                </> : <p role="status">{source.length?'선택 조건에 해당하는 기록이 없습니다.':'분석할 제출 기록이 없습니다. 기간과 대조 조건을 확인하세요.'}</p>}
            </div>
        </div>
        {show>0 && focus && <div className="sl-evidence">
            <b>{focus.xLabel} · {focus.yLabel}　{fmt(focus.count)}건 중 {Math.min(show,focus.records.length)}건</b>
            {focus.records.slice(0,show).map((r,i)=><article key={r.id+'-'+i}>
                <b>{r.date}　{r.jobField}</b>
                {(r.handwrittenAnswers||[]).filter(a=>(voice?[4,5]:[2]).includes(voiceQuestionNumber(a.questionNumber)||0))
                    .map((a,j)=><p key={j}>Q{voiceQuestionNumber(a.questionNumber)}　{a.answerText||'답변 없음'} {a.koreanTranslation && a.answerText!==a.koreanTranslation && ' / '+a.koreanTranslation}</p>)}
                {voice && r.ra02Metadata?.q4SiteRequest && <p>현장 요청　{r.ra02Metadata.q4SiteRequest}</p>}
                {onOpenRecord && <button type="button" onClick={()=>onOpenRecord(r)}>{r.originalImage?'원문 열기':'기록 상세 열기'}</button>}
            </article>)}
            {show<focus.records.length && <button type="button" onClick={()=>setShow(show+10)}>다음 10건 더 보기</button>}
        </div>}
    </section>;
}
