import React, { useMemo, useState } from 'react';
import './PsiEvidencePanel.css';
import type { WorkerRecord } from '../../types';
import { compute, exclusion, liveEvidence, metrics, readEvidence, RULE, type Evidence } from '../../utils/psiEvidence';
import { escapeSpreadsheetCsvCell } from '../../utils/spreadsheetCsv';

type Props = {records: WorkerRecord[]; onOpen: (record: WorkerRecord)=>void};
const axes = {site:'현장', month:'작성월', form:'양식', phase:'공정 단계', trade:'공종', language:'작성 언어',provenance:'위험 분류 출처',hazard:'위험 항목'};
type Axis = keyof typeof axes;
const axisKeys = Object.keys(axes) as Axis[];
const queues: [string,(x:Evidence)=>boolean][] = [
    ['요청 판정 전', x=>x.third && !x.blank && x.request === undefined],
    ['조치 연결 전',x=>x.request && x.tracked===false],
    ['증빙 대기',x=>x.request && x.tracked && !x.done],
    ['회신 확인 전',x=>x.request && x.done && !x.heard],
    ['재점검 확인 전',x=>x.request && x.done && !x.rechecked],
    ['추락 원문 대조',x=>x.candidate && !x.blank],
    ['현장 확인 필요',x=>x.third && !x.blank && x.checkNeeded],
    ['위험 선택 검토',x=>x.q2Conflict && !x.blank],
    ['오역 의심',x=>x.suspect],
    ['양식 확인',x=>!x.third && !x.legacy],
];
function monthly(rows: Evidence[]) {
    const groups = new Map<string,Evidence[]>();
    for (const r of rows) {
        if (!groups.has(r.month)) groups.set(r.month,[]);
        groups.get(r.month)!.push(r);
    }
    return [...groups].sort(([a],[b])=>b.localeCompare(a));
}
function download(rows:Evidence[], offline:boolean, filters:Partial<Record<Axis,string>>) {
    const lines: unknown[][] = [['규칙','분석 대상','작성월','현장','양식','공정 단계','공종','작성 언어','위험 분류 출처','위험 항목','제출','지표','정의','분자','분모','비율','범위','제외 사유']];
    for (const [month, group] of monthly(rows)) {
        for (const metric of metrics) {
            if (offline && metric.base==='confirmed') continue;
            const v = compute(group,metric);
            lines.push([RULE,offline?'파일':'불러온 기록',month,...(['site','form','phase','trade','language','provenance','hazard'] as Axis[]).map(k=>filters[k] || '전체'),
                group.length, metric.label,metric.definition,v.total?v.yes:'',v.total,v.rate,v.missing?'판독·판정분 한정':'대상 내',v.reasons]);
        }
    }
    const csv = lines.map(line=>line.map(escapeSpreadsheetCsvCell).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
    link.download = 'PSI-E1-monthly.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}


const paths = {
    expand:'M6 9l6 6 6-6', right:'M9 6l6 6-6 6', back:'M20 12H4m7-7-7 7 7 7',
    filter:'M3 7h10m4 0h4M3 17h4m4 0h10 M13 5h4v4h-4zM7 15h4v4H7z',
    upload:'M12 15V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
    save:'M12 3v12m-5-5 5 5 5-5M4 16v3q0 2 2 2h12q2 0 2-2v-3',
    task:'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 14l2 2 4-5',
    graph:'M4 19V9m8 10V4m8 15v-7', close:'M6 6l12 12M6 18L18 6',
    sheets:'M6 3h13v15H6zM3 6v15h13M10 8h5m-5 4h3', arrow:'M4 12h16M14 6l6 6-6 6',
    check:'M4 12l5 5L20 6',
};
function Icon({name}:{name:keyof typeof paths}) {
    return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}

function Signal() {
    return <svg viewBox="0 0 370 110" preserveAspectRatio="none" className="pe-signal" aria-hidden="true">
        {Array.from({length:22},(_,i)=><path key={i} fill="none" stroke={i===8?'#f4c773':'#6df4d7'}
            strokeOpacity={i===8?1:0.18+i*.014} strokeWidth={i===8?1.5:.8}
            d={'M0 '+(48+i*4)+' C100 '+(110-i*5)+' 124 '+(2+i*6)+' 200 '+(18+i*3)+' S300 '+(140-i*7)+' 370 '+(40+i*2)}/>)}
        <circle cx="200" cy="42" r="10" fill="#f5c777" opacity=".19"/><circle cx="200" cy="42" r="4" fill="#ffe198"/>
    </svg>;
}

export function PsiEvidencePanel(props:Props) {
    const [open,setOpen] = useState(false);
    const header = React.useRef<HTMLButtonElement>(null);
    const id = React.useId();
    return <section className="psi-evidence" aria-label="참여 근거 분석">
        <button type="button" ref={header} className="pe-banner" aria-expanded={open} aria-controls={id} onClick={()=>{
            setOpen(!open);
            if (!open) requestAnimationFrame(()=>header.current?.scrollIntoView({block:'start'}));
        }}>
            <Signal/>
            <span><small>PSI　/　참여 근거 분석</small><strong>기록에서 현장 조치까지</strong>
            {!open && <span>검토할 기록 찾기 · 월별 변화와 근거 보기</span>}</span>
            <b>{open?'접기':'열기'} <Icon name="expand"/></b>
        </button>
        <div id={id}>{open && <Analysis {...props}/>}</div>
    </section>;
}

const priorityOrder = [6,1,0,2,3,4,5,7,8,9];
const hints = [
    '4번 원문에서 개인 약속과 현장 요청을 구분하세요.',
    '4번 문항에서 현장 확인을 맡기세요.',
    '연결한 조치의 확인자와 완료 증빙을 확인하세요.',
    '근로자가 결과를 확인했는지 기록하세요.',
    '완료 후 재점검 결과와 증빙을 확인하세요.',
    '2번 위험 표현과 4·5번의 대책을 대조하세요.',
    '3번 문항에 현장 확인이 필요하다고 표시했습니다.',
    '2번 문항이 비었거나 선택이 충돌하는지 확인하세요.',
    '원문과 번역을 함께 확인하세요.',
    '양식 코드와 문항 구성을 확인하세요.',
];
const rateGroups = [
    {name:'3세대 · 요청과 확인',keys:['request','review','check']},
    {name:'3세대 · 조치 결과',keys:['tracked','done','heard','rechecked','loop']},
    {name:'1·2세대 · 기록 표현',keys:['fall','loc','cause','action']},
    {name:'제출과 판독',keys:['blank','av','cp','al','sp','high']},
];
const segments = ['분모','분자','제외'] as const;
type Segment = typeof segments[number];
type Filters = Partial<Record<Axis,string>>;

function Analysis({records,onOpen}:Props) {
    const [archive,setArchive] = useState<Awaited<ReturnType<typeof readEvidence>>>();
    const [busy,setBusy] = useState('');
    const [error,setError] = useState('');
    const [filters,setFilters] = useState<Filters>({});
    const [key,setKey] = useState('');
    const [queue,setQueue] = useState<number>();
    const [limit,setLimit] = useState(8);
    const [mode,setMode] = useState<'work'|'stats'>('work');
    const [month,setMonth] = useState('');
    const [segment,setSegment] = useState<Segment>();
    const offline = !!archive;
    const scope = useMemo(()=>archive || liveEvidence(records),[archive,records]);
    const byId = useMemo(()=>new Map(records.map(r=>[r.id,r])),[records]);
    const rows = useMemo(()=>scope.rows.filter(r=>axisKeys.every(k=>!filters[k] || (k==='hazard'?r.hazards.includes(filters[k]!):filters[k]===r[k]))),[filters,scope]);
    const third = rows.filter(r=>r.third).length;
    const legacy = rows.filter(r=>r.legacy).length;
    const fallback = third?'request':legacy?'fall':'blank';
    const groups = rateGroups.filter(g=>!offline || !g.keys.includes('loop'));
    const metric = (code:string)=>metrics.find(m=>m.key===code)!;
    const activeMetric = metric(key || fallback);
    const series = useMemo(()=>monthly(rows).map(([label,group])=>({label,group,v:compute(group,activeMetric)})),[rows,activeMetric]);
    const selected = series.find(p=>p.label===month);
    const sample = selected?.group || rows;
    const result = selected?.v || compute(rows,activeMetric);
    const queueList = useMemo(()=>priorityOrder.filter(i=>!offline || [5,8,9].includes(i)).map(i=>({
        i,label:queues[i][0],items:rows.filter(queues[i][1]),
    })).filter(c=>c.items.length),[rows,offline]);
    const priority = queueList[0];
    const choice = queueList.find(c=>c.i===queue) || priority;
    const items = mode==='work' ? choice?.items || [] : segment ? sample.filter(x=>{
        const excluded = exclusion(x,activeMetric);
        return segment==='제외' ? !!excluded : !excluded && (segment==='분모' || activeMetric.value(x));
    }) : [];
    const listRef=React.useRef<HTMLHeadingElement>(null);
    const navRef=React.useRef<HTMLDivElement>(null);
    const statsRef=React.useRef<HTMLDivElement>(null);
    const bodyRef=React.useRef<HTMLDivElement>(null);
    React.useEffect(()=>{
        const body=bodyRef.current;
        if (!body || typeof IntersectionObserver==='undefined') return;
        const observer=new IntersectionObserver(([entry])=>{
            body.toggleAttribute('data-review-visible',entry.isIntersecting);
        },{root:body.closest('main'),rootMargin:'0px 0px -80px 0px'});
        observer.observe(body);
        return ()=>observer.disconnect();
    },[]);
    const moveTo = (ref:React.RefObject<HTMLElement|null>)=>requestAnimationFrame(()=>{
        ref.current?.focus({preventScroll:true});
        ref.current?.scrollIntoView({block:'start'});
    });
    const clearDetail = ()=>{setSegment(undefined);setMonth('');setLimit(8);};
    const filter = (next:Filters)=>{setFilters(next);setQueue(undefined);setKey('');clearDetail();};
    const reset = (file?:typeof archive)=>{
        setArchive(file);filter({});setError('');setMode(file?'stats':'work');
    };
    const load = async (files:File[]) => {
        if (!files.length || busy) return;
        setError('');
        try {
            reset(await readEvidence(files,n=>setBusy(n+' / '+files.length+' 파일 분석 중')));
        } catch (e) {setError((e as Error).message);}
        finally {setBusy('');}
    };
    const selectQueue = (i:number)=>{
        setMode('work');setQueue(i);setLimit(8);moveTo(listRef);
    };
    const choose = (k:string)=>{
        setKey(k);clearDetail();setMode('stats');moveTo(statsRef);
    };
    const selectedFilters = axisKeys.filter(k=>filters[k]);
    const share = result.total?result.yes/result.total:0;
    const summaryCodes = third ? ['request',offline || !rows.some(x=>x.request)?'review':'loop'] : legacy?['fall','action']:['blank'];
    const dataEmpty = !scope.rows.length;
    const recordList = <div className="pe-records">
        <h4 ref={listRef} tabIndex={-1}>{mode==='work'?choice?.label:
            (selected?selected.label+' · ':'')+activeMetric.label+' · '+segment}
            <span aria-live="polite">{items.length.toLocaleString()}건</span></h4>
        {offline ? <p>선택한 파일 순서와 첫 기록을 1로 표시합니다. 판정은 PSI에 등록한 원본에서 저장하세요.</p> :
            mode==='work' && choice && <p>{hints[choice.i]}</p>}
        {!items.length && <p>해당하는 기록이 없습니다.</p>}
        <ol>{items.slice(0,limit).map((x,i)=><li key={x.id}>
            <div className="pe-line">
                <span className="pe-index">{String(i+1).padStart(2,'0')}</span>
                <div><strong>{x.trade} · {x.language}</strong>
                    <small>{x.day}　{ x.form }</small>
                    {offline && <small>{x.source}{x.page && ' · 페이지 인덱스 '+x.page}</small>}
                    {x.deferred && <em>판정 보류</em>}
                    {x.requestHint && x.third && <em>요청란에 내용 있음</em>}
                    {mode==='stats' && segment==='제외' && <em>{exclusion(x,activeMetric)}</em>}
                </div>
                {!offline && <button className="pe-open" type="button" onClick={()=>onOpen(byId.get(x.id)!)}>
                    기록 열기<Icon name="right"/></button>}
            </div>
            {!offline && [...new Set(x.owners)].map((id,j)=><button type="button" key={id} className="pe-tool"
                onClick={()=>onOpen(byId.get(id)!)}>연결 조치 {j+1}<Icon name="right"/></button>)}
        </li>)}</ol>
        {items.length>limit && <button type="button" className="pe-tool pe-more" onClick={()=>setLimit(limit+20)}>기록 더 보기 · {items.length-limit}건 남음</button>}
    </div>;
    return <div className="pe-body" ref={bodyRef}>
        <div className="pe-toolbar">
            <strong><Icon name="sheets"/>{offline?'월별 파일 · 읽기 전용':'PSI 기록'} <span>{scope.rows.length.toLocaleString()}건</span></strong>
            <div>
                {offline && <button type="button" className="pe-tool" disabled={!!busy} onClick={()=>reset()}><Icon name="back"/> PSI 기록으로 복귀</button>}
                <label className="pe-tool pe-file"><Icon name="upload"/>월별 JSON 선택
                    <input type="file" multiple accept="application/json,.json" disabled={!!busy}
                        onChange={(e:React.ChangeEvent<HTMLInputElement>)=>{const files = Array.from<File>(e.target.files || []);e.target.value='';void load(files);}}/>
                </label>
            </div>
        </div>
        {busy && <p role="status">{busy}</p>}{error && <p role="alert">{error}</p>}
        {(scope.absent>0 || scope.held>0) && <p className="pe-note">미제출 {scope.absent}건 제외 · ID 누락·중복 {scope.held}행 보류</p>}
        {offline && <p className="pe-note">선택한 파일만 기기에서 분석합니다. 화면을 접거나 PSI 기록으로 복귀하면 파일 분석이 해제됩니다.</p>}
        <details className="pe-filter">
            <summary><Icon name="filter"/>분석 조건 <span>{selectedFilters.length?selectedFilters.length+'개 적용':'전체'}</span><Icon name="expand"/></summary>
            <div className="pe-fields">{axisKeys.map(k=><label key={k}>{axes[k]}
                <select value={filters[k]||''} onChange={e=>filter({...filters,[k]:e.target.value})}>
                    <option value="">전체</option>
                    {[...new Set(scope.rows.flatMap(x=>k==='hazard'?x.hazards:[x[k]]))].sort().map(v=><option value={v} key={v}>{v}</option>)}
                </select></label>)}</div>
            <p>공통 코드에 맞는 위험 항목만 표시합니다. 3세대 선택이 비거나 충돌하면 원문 검토 대상으로 남깁니다.</p>
            <button type="button" className="pe-tool" onClick={()=>filter({})}>필터 초기화</button>
        </details>
        {selectedFilters.length>0 && <div className="pe-tags">{selectedFilters.map(k=>
            <button key={k} type="button" aria-label={axes[k]+' '+filters[k]+' 해제'} onClick={()=>filter({...filters,[k]:''})}>
                {axes[k]} · {filters[k]}<Icon name="close"/></button>)}</div>}
        {!rows.length ? <div className="pe-empty"><Icon name={dataEmpty?'sheets':'filter'}/>
            <h3>{dataEmpty?'분석할 기록을 불러오세요':'선택한 조건에 맞는 기록이 없습니다'}</h3>
            {dataEmpty?<p>월별 JSON 선택에서 최종본 psi_import_ready.json을 여러 개 선택할 수 있습니다. 기기에서만 분석하며 PSI 기록에는 저장하지 않습니다.</p> :
            <button type="button" className="pe-tool" onClick={()=>filter({})}>전체 기록 보기</button>}
        </div>:<>
        <div className="pe-overview">
            <div className="pe-count"><small>분석 대상</small><strong>{rows.length.toLocaleString()}<span>건</span></strong></div>
            {summaryCodes.map(code=>{
                const m=metric(code),v=compute(rows,m);
                return <button type="button" key={code} onClick={()=>choose(code)}><small>{m.label}<Icon name="right"/></small>
                    <strong>{v.total?v.rate:'—'}</strong>
                    <small>{v.total? v.yes+' / '+v.total+'건'+(v.missing?' · 일부':''):v.missing?'판정 대기':'산출 보류'}</small></button>;
            })}
        </div>
        <div className="pe-generations">
            <span>1·2세대 <b>{legacy}</b></span><span>3세대 <b>{third}</b></span>
            {rows.length-legacy-third>0 && <span>기타 <b>{rows.length-legacy-third}</b></span>}
        </div>
        <div className="pe-nav" ref={navRef} role="group" aria-label="분석 화면" tabIndex={-1}>
            <button type="button" aria-pressed={mode==='work'} onClick={()=>{setMode('work');setLimit(8);}}>
                <Icon name="task"/>{offline?'대조할 기록':'현장 검토'}</button>
            <button type="button" aria-pressed={mode==='stats'} onClick={()=>{setMode('stats');setLimit(8);}}>
                <Icon name="graph"/>월별 분석</button>
        </div>
        {mode==='work' ? priority ? <>
            <button className="pe-next" type="button" aria-label={'우선 검토 목록 열기 · '+priority.label+' · '+priority.items.length+'건'}
                onClick={()=>selectQueue(priority.i)}>
                <span><small>먼저 살펴볼 기록</small><strong>{priority.label} <b>{priority.items.length}건</b></strong></span>
                <Icon name="arrow"/>
            </button>
            <div className="pe-work">
                <div className="pe-queues">
                    <h4>검토 항목</h4>
                    {queueList.map(c=><button type="button" key={c.i} aria-pressed={choice===c} onClick={()=>selectQueue(c.i)}>
                        {c.label} <span>{c.items.length}</span></button>)}
                    <p>한 기록이 여러 항목에 포함될 수 있습니다.</p>
                </div>
                {recordList}
            </div>
        </> : <div className="pe-empty"><Icon name="check"/><h3>지금 표시할 검토 항목이 없습니다</h3>
            <p>{offline?'판정과 조치 이력은 PSI 기록에서 확인하세요.':'선택한 범위와 현재 판독값을 기준으로 표시합니다.'}</p>
            <button type="button" className="pe-tool" onClick={()=>choose(fallback)}>월별 분석 보기<Icon name="arrow"/></button>
        </div> :
        <div ref={statsRef} className="pe-stats" tabIndex={-1}>
            <div className="pe-statbar">
                <label>비교 지표<select value={activeMetric.key} onChange={e=>{setKey(e.target.value);clearDetail();}}>
                    {groups.map(g=><optgroup key={g.name} label={g.name}>
                        {g.keys.map(k=><option key={k} value={k}>{metric(k).label}</option>)}
                    </optgroup>)}
                </select></label>
                <button type="button" className="pe-tool" onClick={()=>download(rows,offline,filters)}><Icon name="save"/>월별 CSV 저장</button>
            </div>
            <div className="pe-grid">
                <div className="pe-summary">
                    <div className="pe-kicker">{selected?.label || '선택 범위 전체'}　·　{RULE}</div>
                    <div className="pe-measure">
                        <svg viewBox="0 0 100 100" aria-hidden="true">
                            <circle cx="50" cy="50" r="43"/>
                            {result.total>0 && <circle cx="50" cy="50" r="43" pathLength="100" strokeDasharray={(share*100)+' 100'} transform="rotate(-90 50 50)"/>}
                        </svg>
                        <div><h4>{activeMetric.label}</h4><strong>{result.rate}</strong>
                            {result.total>0 && <small>{result.yes} / {result.total}건{result.missing?' · 판독·판정분 한정':''}</small>}</div>
                    </div>
                    <p>{activeMetric.definition}</p>
                    {!third && ['third','confirmed'].includes(activeMetric.base) && <p>3세대 자료가 없어 산출할 수 없습니다.</p>}
                    {activeMetric.key==='request' && <p>요청 여부 판정률 {compute(sample,metric('review')).rate} · 미판정 {result.missing}건</p>}
                    <div className="pe-segments">{segments.map((s,i)=><button type="button" key={s} aria-pressed={segment===s}
                        onClick={()=>{setSegment(s);setLimit(8);moveTo(listRef);}}>
                        {s}<b>{[result.total,result.yes,sample.length-result.total][i]}건</b></button>)}</div>
                    <p>{result.reasons || '제외 기록 없음'}</p>
                </div>
                <div className="pe-trend">
                    <h4>작성월별 비교
                        {selected && <button type="button" className="pe-tool" onClick={clearDetail}>전체 기간<Icon name="close"/></button>}</h4>
                    <p>월을 선택하면 해당 월의 산식과 기록을 확인할 수 있습니다.</p>
                    <div className="pe-bars">
                        {series.map(({label,v})=><button type="button" key={label} aria-pressed={selected?.label===label}
                            onClick={()=>{setMonth(selected?.label===label?'':label);setLimit(8);setSegment(undefined);moveTo(statsRef);}}>
                            <b>{label}</b>
                            <span><i style={{width:v.total?v.rate:'0%'}}/></span>
                            <strong>{v.total?v.rate:'산출 보류'}{v.total>0 && <small>{v.yes}/{v.total}건{v.missing?' · 일부':''}</small>}</strong>
                        </button>)}
                    </div>
                    <p>양식과 참여자 구성이 달라질 수 있어 월별 차이만으로 개인의 변화를 판단할 수 없습니다.</p>
                </div>
            </div>
            {segment && recordList}
        </div>}
        </>}
        <div className="pe-footer">
            <button type="button" className="pe-tool pe-inline-top"
                onClick={()=>bodyRef.current?.closest('main')?.scrollTo({top:0,behavior:'instant'})}>맨 위로</button>
            {segment && mode==='stats' && <button className="pe-tool" type="button" onClick={()=>moveTo(statsRef)}><Icon name="back"/>산식으로</button>}
            {!!rows.length && <button type="button" className="pe-tool" onClick={()=>moveTo(navRef)}><Icon name="back"/>화면 선택</button>}
        </div>
        <details className="pe-guide"><summary>파일과 집계 기준　{RULE}</summary>
            <p>월별 최종본 psi_import_ready.json을 한 번에 선택하세요. 선택 파일은 이 기기에서만 분석하며 새 파일을 선택하면 이전 분석을 대체합니다.</p>
            <p>1·2세대는 한국어 원문과 다른 언어의 한국어 번역에서 표현을 찾습니다. 표현 지표에는 오역 의심도 포함합니다. 원문을 대조해 주세요.</p>
            <p>3세대 요청률은 판정분 기준입니다. 후속 지표는 확인된 요청 기록 한 장을 한 건으로 셉니다. 연결된 조치가 여러 건이면 모두 확인해야 합니다.</p>
            <p>CSV에는 현재 분석 조건의 모든 월과 지표를 저장합니다. 소수 집단을 포함할 수 있으므로 내부 검토에 사용하세요.</p>
        </details>
    </div>;
}
