import React, { useMemo, useState } from 'react';
import type { WorkerRecord } from '../../types';
import { compute, exclusion, formOf, liveEvidence, metrics, readEvidence, RULE, type Evidence } from '../../utils/psiEvidence';
import { escapeSpreadsheetCsvCell } from '../../utils/spreadsheetCsv';

type Props = {records: WorkerRecord[]; onOpen: (record: WorkerRecord)=>void};
const axes = {site:'현장', month:'작성월', form:'양식', phase:'공정 단계', trade:'공종', language:'작성 언어',provenance:'위험 분류 출처',hazard:'위험 항목'};
type Axis = keyof typeof axes;
const axisKeys = Object.keys(axes) as Axis[];
const btn = 'min-h-11 rounded-xl border px-3 py-2 text-sm font-bold disabled:opacity-50';
const active = ' border-teal-900 bg-teal-900 text-white';
const plain = ' border-slate-300 bg-white text-slate-800';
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

export function PsiEvidencePanel(props: Props) {
    const [open,setOpen] = useState(false);
    return <section aria-label="참여 근거 분석" className="my-4 min-w-0 overflow-hidden rounded-2xl border border-teal-900/20 bg-white text-left text-slate-900 shadow-sm">
        <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}
            className="flex w-full items-center justify-between gap-3 bg-gradient-to-r from-slate-950 to-teal-900 p-4 text-left text-white sm:p-5">
            <span><span className="block text-xs font-bold tracking-widest text-teal-200">PSI　/　참여 근거 분석</span>
            <strong className="mt-1 block text-lg leading-tight sm:text-xl">기록에서 현장 조치까지</strong>
            <span className="mt-1 block text-sm text-slate-200">월별 기록 비교 · 개선요청 추적</span></span>
            <span className="shrink-0 rounded-full border border-teal-200/50 px-3 py-2 text-sm font-bold">{open?'접기 −':'열기 ＋'}</span>
        </button>
        {open && <Analysis {...props}/>}
    </section>;
}

function Analysis({records,onOpen}: Props) {
    const [archive,setArchive] = useState<Awaited<ReturnType<typeof readEvidence>>>();
    const [busy,setBusy] = useState('');
    const [error,setError] = useState('');
    const [filters,setFilters] = useState<Partial<Record<Axis,string>>>({});
    const [key,setKey] = useState(()=>records.some(r=>formOf(r)==='PSI-RA-02')?'request':'fall');
    const [queue,setQueue] = useState(key==='fall'?5:0);
    const [limit,setLimit] = useState(8);
    const offline = !!archive;
    const scope = useMemo(()=>archive || liveEvidence(records),[archive,records]);
    const byId = useMemo(()=>new Map(records.map(r=>[r.id,r])),[records]);
    const rows = useMemo(()=>scope.rows.filter(r=>axisKeys.every(k=>!filters[k] || (k==='hazard'?r.hazards.includes(filters[k]!):filters[k]===r[k]))),[filters,scope]);
    const reports = useMemo(()=>metrics.map(m=>({...compute(rows,m),m})),[rows]);
    const current = reports.find(v=>v.m.key===key)!;
    const choices = useMemo(()=>queues.map(([label,test],i)=>({label,i,items:rows.filter(test)})),[rows]);
    const items = queue>=0 ? choices[queue].items : rows.filter(x=>{
        const excluded = exclusion(x,current.m);
        return queue===-3 ? !!excluded : !excluded && (queue===-1 || current.m.value(x));
    });
    const reset = (file?: typeof archive) => {
        setArchive(file); setFilters({});setLimit(8);setError('');
        const old = (file || liveEvidence(records)).rows.every(x=>!x.third);
        setKey(old?'fall':'request');setQueue(old?5:0);
    };
    const load = async (files:File[]) => {
        if (!files.length || busy) return;
        setError('');
        try {
            reset(await readEvidence(files,n=>setBusy(n+' / '+files.length+' 파일 분석 중')));
        } catch (e) {setError((e as Error).message);}
        finally {setBusy('');}
    };
    const select = (i:number)=>{setQueue(i);setLimit(8);};
    const choose = (k:string)=>{setKey(k);select(-1);};
    const card = ({m,total,yes,rate,missing}:typeof current) =>
        <button key={m.key} type="button" aria-pressed={key===m.key} onClick={()=>choose(m.key)}
            className={'min-w-0 rounded-xl border p-3 text-left '+(key===m.key?active:plain)}>
            <span className="block text-sm font-bold">{m.label}</span>
            <strong className="my-1 block text-lg tabular-nums">{rate}</strong>
            <span className="block text-xs">{total ? yes+' / '+total+'건' : '분모 없음'}{missing>0 && total>0?' · 일부':''}</span>
        </button>;
    const third = rows.filter(r=>r.third).length;
    const legacy = rows.filter(r=>r.legacy).length;
    const listRef = React.useRef<HTMLHeadingElement>(null);
    const priority = (offline ? [5,8,9] : [6,1,0,2,3,4,5,7,8,9]).map(i=>choices[i]).find(c=>c.items.length);
    const selectedFilters = axisKeys.filter(k=>filters[k]).map(k=>axes[k]+' '+filters[k]).join(' · ');
    const jump = (i:number)=>{
        select(i);
        requestAnimationFrame(()=>listRef.current?.scrollIntoView({block:'start'}));
    };
    return <div className="space-y-4 p-3 text-sm leading-relaxed sm:p-5">
        {priority && <button type="button" aria-label={'우선 검토 목록 열기 · '+priority.label+' · '+priority.items.length+'건'} onClick={()=>jump(priority.i)}
            className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-left text-teal-950">
            <span><span className="block text-xs font-semibold text-teal-800">먼저 살펴볼 기록</span>
            <strong className="text-base">{priority.label}　{priority.items.length}건</strong></span>
            <span aria-hidden="true" className="text-xl">↓</span>
        </button>}
        <div className="flex flex-wrap items-center justify-between gap-2">
            <b>{offline?'월별 파일 · 읽기 전용':'PSI에 불러온 기록'}　{scope.rows.length.toLocaleString()}건</b>
            <div className="flex flex-wrap gap-2">
                {offline && <button type="button" disabled={!!busy} className={btn+plain} onClick={()=>reset()}>PSI 기록으로 복귀</button>}
                <label className={btn+active+' relative cursor-pointer focus-within:ring-2 focus-within:ring-teal-600'}>
                    월별 JSON 선택
                    <input type="file" className="absolute inset-0 w-full cursor-pointer opacity-0" multiple accept="application/json,.json" disabled={!!busy}
                        onChange={(e:React.ChangeEvent<HTMLInputElement>)=>{const files = Array.from<File>(e.target.files || []);e.target.value='';void load(files);}}/>
                </label>
            </div>
        </div>
        <p className="text-xs text-slate-600">월별 최종본 psi_import_ready.json을 한 번에 선택하세요. 이 기기에서만 분석하며 접으면 파일 분석이 해제됩니다.</p>
        {(scope.absent>0 || scope.held>0) && <p className="text-xs font-bold text-amber-900">전체에서 미제출 {scope.absent}건 제외 · ID 누락·중복 {scope.held}행 보류</p>}
        {busy && <p role="status">{busy}</p>}{error && <p role="alert" className="text-rose-800">{error}</p>}
        <details className="rounded-xl border border-slate-300 bg-white px-3">
        <summary className="min-h-11 cursor-pointer break-words py-3 font-bold">분석 조건　{selectedFilters || '전체'}</summary>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
            {axisKeys.map(k=><label className="min-w-0 text-xs font-bold text-slate-700" key={k}>{axes[k]}
                <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
                    value={filters[k]||''} onChange={e=>{
                        const value = e.target.value;
                        setFilters({...filters,[k]:value});setLimit(8);
                        if (k==='form' && value) {
                            const old = value==='FORM-1' || value==='PSI-RA-01';
                            setKey(old?'fall':value==='PSI-RA-02'?'request':'blank');
                            select(old?5:value==='PSI-RA-02'?0:9);
                        }
                    }}>
                    <option value="">전체</option>
                    {[...new Set(scope.rows.flatMap(x=>k==='hazard'?x.hazards:[x[k]]))].sort().map(v=><option value={v} key={v}>{v}</option>)}
                </select></label>)}
        </div>
        <p className="my-2 text-xs text-slate-600">위험 항목은 양식과 공통 코드가 일치하는 분류만 표시합니다. 3세대 선택이 비었거나 충돌하면 원문 확인 대상으로 남깁니다.</p>
        <button type="button" className={btn+plain+' mb-3'} onClick={()=>setFilters({})}>필터 초기화</button>
        </details>
        <p className="font-bold">제출 {rows.length}건　·　1·2세대 {legacy}　·　3세대 {third}　·　기타 {rows.length-legacy-third}</p>
        <h3 className="text-base font-black">3세대　개선요청과 결과</h3>
        {!third ? <p className="rounded-xl bg-slate-100 p-3">3세대 자료가 없어 요청률을 산출할 수 없습니다. 1·2세대에는 전용 요청란이 없습니다.</p> :
            <><div className="grid grid-cols-2 gap-2 md:grid-cols-4">{reports.slice(0,offline?3:8).map(card)}</div>
            <p className="text-xs text-slate-600">요청률은 판정분 기준입니다. 판정률과 함께 보세요. {offline?'조치 이력은 PSI 기록에서만 확인합니다.':'조치는 현재 불러온 범위에서 확인한 요청 기록 한 장을 한 건으로 셉니다. 여러 조치가 있으면 모두 확인해야 합니다.'}</p></>}
        <h3 className="text-base font-black">1·2세대　기록에 나타난 표현</h3>
        {legacy ? <><div className="grid grid-cols-2 gap-2 md:grid-cols-4">{reports.slice(8,12).map(card)}</div>
            <p className="text-xs text-slate-600">한국어 원문과 다른 언어의 한국어 번역문에서 표현을 찾습니다. 오역 의심도 포함합니다. 표현 유무로 개인의 역량이나 조치 효과를 판단할 수 없습니다.</p></> :
            <p>선택한 범위에 1·2세대가 없습니다.</p>}
        <details><summary className="cursor-pointer py-2 font-bold">제출 상태와 변환본 판독 지표 보기</summary>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3">{reports.slice(12).map(card)}</div>
        </details>
        <div className="space-y-3 rounded-xl bg-slate-100 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-base">{current.m.label}　{current.rate}</b><small>{RULE} · 검토용 기준</small>
            </div>
            <p>{current.m.definition}{current.missing>0?' · 미판정·값 누락을 제외한 결과입니다.':''}</p>
            <p className="text-xs text-slate-700">{current.reasons || (rows.length ? '제외 기록 없음' : '선택한 범위에 기록이 없습니다.')}</p>
            <div className="flex flex-wrap gap-2">
                {['분모 '+current.total,'분자 '+current.yes,'제외 '+(rows.length-current.total)].map((label,i)=>
                    <button key={i} type="button" onClick={()=>select(-1-i)} className={btn+(queue===-1-i?active:plain)}>{label}건</button>)}
            </div>
            <details>
                <summary className="cursor-pointer py-1 font-bold">작성월별 비교</summary>
                {monthly(rows).map(([month,group])=>{
                    const v = compute(group,current.m);
                    return <div key={month} className="my-2 flex flex-wrap items-center gap-2 text-xs tabular-nums">
                        <b>{month}</b><span className="min-w-12 flex-1 overflow-hidden rounded-full bg-slate-200">
                            <span className="block h-2 rounded-full bg-teal-700" style={{width:v.total?v.rate:'0%'}}/></span>
                        <span>{v.rate} {v.total ? '('+v.yes+'/'+v.total+')':''}{v.missing?' · 일부':''}</span>
                    </div>;
                })}
                <p className="text-xs">작성월별 참여자 구성과 양식이 달라질 수 있습니다. 월별 차이를 개인의 변화로 해석하지 마세요.</p>
            </details>
            <button type="button" className={btn+plain} disabled={!rows.length} onClick={()=>download(rows,offline,filters)}>월별 지표와 산식 CSV 저장</button>
        </div>
        <h3 className="scroll-mt-24 text-base font-black" ref={listRef}>확인할 기록</h3>
        <div className="flex flex-wrap gap-2">
            {choices.filter(c=>!offline || ![1,2,3,4].includes(c.i)).map(({label,i,items:list})=>
                <button key={i} type="button" className={btn+(queue===i?active:plain)} aria-pressed={queue===i} onClick={()=>select(i)}>{label} {list.length}</button>)}
        </div>
        <p aria-live="polite" className="font-bold text-teal-900">{queue>=0 ? choices[queue].label :
            current.m.label+' · '+['분모','분자','제외'][-queue-1]}　{items.length}건</p>
        {offline && <p className="text-xs">선택 순서와 records 배열의 첫 행을 1로 표시합니다. 원본 대조와 판정 저장은 PSI에 등록한 기록에서 진행하세요.</p>}
        <ul className="divide-y divide-slate-200">
            {items.slice(0,limit).map(x=><li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 break-words"><b>{x.day} · {x.form} · {x.language}</b>
                    <p className="text-xs text-slate-600">{x.source} {x.page && ' · pageIndex '+x.page}
                        {x.deferred && ' · 판정 보류'}{x.requestHint && x.third && ' · 요청란 텍스트 있음'}
                        {queue===-3 && ' · '+exclusion(x,current.m)}</p></div>
                {!offline && <div className="flex flex-wrap gap-1">
                    <button type="button" className={btn+plain} onClick={()=>onOpen(byId.get(x.id)!)}>기록 열기</button>
                    {[...new Set(x.owners)].map((id,i)=><button type="button" key={id} className={btn+plain}
                        onClick={()=>onOpen(byId.get(id)!)}>연결 조치 {i+1}</button>)}
                </div>}
            </li>)}
        </ul>
        {items.length>limit && <button type="button" className={btn+plain+' w-full'} onClick={()=>setLimit(limit+20)}>기록 더 보기</button>}
    </div>;
}
