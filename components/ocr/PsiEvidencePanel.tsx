import {initialPlan,type Plan} from '../../utils/assessmentRounds';
import {paperSelection,registrationReview} from '../../utils/paperSelection';
import React, { useMemo, useState } from 'react';
import './PsiEvidencePanel.css';
import './PaperWorkflow.css';
import {PaperDesk} from './PaperDesk';
import {PaperReport} from './PaperReport';
import {NonSubmissionGuidancePanel} from './NonSubmissionGuidancePanel';
import {WorkerSuggestionIntakePanel} from './WorkerSuggestionIntakePanel';
import {requestPsiConfirm} from '../../utils/psiConfirm';
import {getPaperWorkspaceSession, updatePaperWorkspaceSession} from '../../utils/paperWorkspaceSession';
import {
    allFinalExports,
    applyPaperCorrection,
    computePaperReviewPriority,
    downloadText,
    encodeReviewBundle,
    finalExports,
    mergeReviewBundle,
    rosterMatchStatusLabel,
    verdictLabels,
    type Decisions,
    type PaperCorrections,
    type Verdict,
} from '../../utils/psiPaperReview';
import type { WorkerRecord } from '../../types';
import { MobileReviewHandoff } from './MobileReviewHandoff';
import { isAdminAuthenticated } from '../../utils/adminGuard';
import { InstantAnalysis } from '../analytics/InstantAnalysis';
import { correctedEvidence, compute, exclusion, liveEvidence, metrics, readEvidence, readWorkspaceEvidence, RULE, type Evidence } from '../../utils/psiEvidence';
import {
    parseSignatureBankFiles,
    parseSignaturePackJson,
    type SignatureBankIndex,
} from '../../utils/signatureReferenceBank';
import { escapeSpreadsheetCsvCell } from '../../utils/spreadsheetCsv';

export type PaperWorkspaceSyncPayload = {
    records: WorkerRecord[];
    decisions: Record<string, Verdict>;
    paperKeyByRecordId: Record<string, string>;
    sourceLabel: string;
};
type Props = {
    initialTask?:import('../../config/psiFieldFlow').PaperTask;
    batch?:WorkerRecord[];
    records: WorkerRecord[];
    onOpen: (record: WorkerRecord)=>void;
    onOpenSurvey?: () => void;
    onWorkspaceSync?: (payload: PaperWorkspaceSyncPayload) => void;
    onImportRecords?: (records: WorkerRecord[]) => void | WorkerRecord[] | Promise<void | WorkerRecord[]>;
};
const axes = {site:'현장',  form:'양식', phase:'공정 단계', trade:'공종', language:'작성 언어',provenance:'위험 분류 출처',hazard:'위험 항목'};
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
    ['현장 요청란 대조',x=>x.third && !x.blank && x.requestHint],
];
function monthly(rows: Evidence[]) {
    const groups = new Map<string,Evidence[]>();
    for (const r of rows) {
        if (!groups.has(r.month)) groups.set(r.month,[]);
        groups.get(r.month)!.push(r);
    }
    return [...groups].sort(([a],[b])=>b.localeCompare(a));
}
function download(rows:Evidence[], offline:boolean, filters:Partial<Record<Axis,string>>,onlyOk=false) {
    const lines: unknown[][] = [['규칙','분석 대상','분석월','현장','양식','공정 단계','공종','작성 언어','위험 분류 출처','위험 항목','제출','지표','정의','해당 건수','전체 대상','비율','범위','제외 사유']];
    for (const [month, group] of monthly(rows)) {
        for (const metric of metrics) {
            if (offline && metric.base==='confirmed') continue;
            const v = compute(group,metric);
            lines.push([RULE,offline?(onlyOk?'파일 · 대조 일치만':'파일 · 미대조 포함 잠정'):(onlyOk?'저장 기록 · 승인분':'저장 기록 · 미대조 포함 가능'),month,...(['site','form','phase','trade','language','provenance','hazard'] as Axis[]).map(k=>filters[k] || '전체'),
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

export const steps=[
    ['import','자료 가져오기','가져오기','M12 16V3m-5 5 5-5 5 5M3 14v5q0 2 2 2h14q2 0 2-2v-5'],
    ['check','원본 검증','원본 검증','M13 21H5V3h10l4 4v5M9 9h6m-6 4h3m3 5 2 2 5-6'],
    ['stats','위험인지 분석','인지 분석','M3 4v17h18M7 15l5-6 4 3 5-7'],
    ['work','현장 개선','현장 개선','M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6'],
    ['report','성과 보고','성과 보고','M3 3h18v14H3zM12 17v4m-5 0h10M7 13v-3m5 3V6m5 7V8'],
] as const;
export type Step=typeof steps[number][0];
function StepBar({mode,go,offline}:{mode?:Step;go:(step:Step)=>void;offline?:boolean}){
    return <nav className="pw-steps" aria-label="위험성평가 다섯 단계">
        {steps.map(([step,label,short,path],i)=><button type="button" key={step} aria-pressed={mode===step}
            aria-label={label+(step==='stats'?' · 월별 분석':step==='work'&&offline?' · 대조할 기록':'')} onClick={()=>go(step)}>
            <span><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
                strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path}/></svg></span>
            <div><small>0{i+1}</small><b>{label}</b><strong>{short}</strong></div>
        </button>)}
    </nav>;
}

export function PsiEvidencePanel(props:Props) {
    const initialSession = React.useMemo(() => getPaperWorkspaceSession(), []);
    const [transfer,setTransfer]=useState(false);
    const [step,setStep] = useState<Step | undefined>(props.initialTask==='paper-check'?'check':props.initialTask==='paper-stats'||props.initialTask==='paper-trade'?'stats':initialSession.step);
    const [dirty,setDirty]=useState(initialSession.dirty);
    const header = React.useRef<HTMLButtonElement>(null);
    const id = React.useId();
    React.useEffect(() => {
        updatePaperWorkspaceSession({ step, dirty });
    }, [step, dirty]);
    function toggle(){
        if(step){
            setStep(undefined);
            return;
        }
        const session = getPaperWorkspaceSession();
        setStep(session.archive ? 'check' : (props.records.length ? 'work' : 'import'));
    }
    return <section id="psi-papers" tabIndex={-1} className="psi-evidence" aria-label="참여 근거 분석">
        <button type="button" ref={header} className="pe-banner" aria-expanded={!!step} aria-controls={id} onClick={toggle}>
            <Signal/>
            <span><small>PSI　/　근로자 참여형 위험성평가</small><strong>기록에서 현장 조치까지</strong>
            {!step && <span>수기 원본을 보고, 현장의 변화를 확인하세요.</span>}</span>
            <b>{step?'접기':'열기'} <Icon name="expand"/></b>
        </button>
        {isAdminAuthenticated() && <button type="button" className="pe-tool" aria-expanded={transfer && step==='import'}
            onClick={()=>{setTransfer(!(transfer && step==='import'));setStep('import')}}>휴대폰 ↔ PC · 촬영분과 서명 대조</button>}
        <div id={id}>{step?<Analysis {...props} transfer={transfer} mode={step} setMode={setStep} dirty={dirty} setDirty={setDirty}/>:
            <StepBar go={setStep}/>}</div>
    </section>;
}

const priorityOrder = [6,1,0,2,3,4,5,7,8,9,10];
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
    '원본의 요청란을 대조한 후 담당자에게 전달하세요.',
];
const rateGroups = [
    {name:'3세대 · 요청과 확인',keys:['requestHint','personalHint','check','request','review']},
    {name:'3세대 · 조치 결과',keys:['tracked','done','heard','rechecked','loop']},
    {name:'1·2세대 · 기록 표현',keys:['causeAction','pledgeAction','fall','loc','cause','action']},
    {name:'제출과 판독',keys:['blank','av','cp','al','sp','high']},
];
const segments = ['분모','분자','제외'] as const;
type Segment = typeof segments[number];
const segmentLabels: Record<Segment, { label: string; ariaLabel: string }> = {
    '분모': { label: '전체 대상', ariaLabel: '전체 대상 (분모)' },
    '분자': { label: '해당 건수', ariaLabel: '해당 건수 (분자)' },
    '제외': { label: '집계 제외', ariaLabel: '집계 제외' },
};
type Filters = Partial<Record<Axis,string>>;

function Analysis({initialTask,records,batch=[],transfer,onOpen,onOpenSurvey,onWorkspaceSync,onImportRecords,mode,setMode,dirty,setDirty}: Props & {
    transfer:boolean;mode:Step;setMode:(mode:Step)=>void;dirty:boolean;setDirty:(dirty:boolean)=>void;
}) {
    const savedSession = React.useMemo(() => getPaperWorkspaceSession(), []);
    const [files,setFiles]=useState<File[]>(savedSession.files);
    const mobile=files.length===1 && files[0].name==='psi_mobile_review.json';
    const [decisions,setDecisions]=useState<Decisions>(() => new Map(savedSession.decisions));
    const [corrections,setCorrections]=useState<PaperCorrections>(() => new Map(savedSession.corrections));
    const [smartSort,setSmartSort]=useState(savedSession.smartSort);
    const [signatureBank,setSignatureBank]=useState<SignatureBankIndex|undefined>(savedSession.signatureBank);
    const [workspaceRecords,setWorkspaceRecords]=useState<WorkerRecord[]>(savedSession.workspaceRecords);
    const [paperKeyByRecordId,setPaperKeyByRecordId]=useState<Record<string,string>>(savedSession.paperKeyByRecordId);
    const [importingToPsi,setImportingToPsi]=useState(false);
    const [desk,setDesk]=useState<{rows:Evidence[];start:number}>();
    const [reviewFilter,setReviewFilter]=useState(savedSession.reviewFilter);
    const [onlyOk,setOnlyOk]=useState(savedSession.onlyOk);
    const [notice,setNotice]=useState('');
    const [restoring,setRestoring]=useState(false);
    const emitWorkspaceSync = React.useCallback((nextRecords: WorkerRecord[], nextDecisions: Decisions, nextKeyMap: Record<string,string>, label: string, nextCorrections?: PaperCorrections, isolated=mobile) => {
        if (!onWorkspaceSync) return;
        // Review copies never supply approvals or overwrite a saved record with the same ID.
        if (isolated) {
            onWorkspaceSync({records:[],decisions:{},paperKeyByRecordId:{},sourceLabel:''});
            return;
        }
        const effectiveRecords = nextCorrections && nextCorrections.size > 0
            ? nextRecords.map((rec) => {
                const pk = nextKeyMap[rec.id];
                const corr = pk ? nextCorrections.get(pk) : undefined;
                return corr ? applyPaperCorrection(rec, corr) : rec;
            })
            : nextRecords;
        onWorkspaceSync({
            records: effectiveRecords,
            decisions: Object.fromEntries(nextDecisions.entries()),
            paperKeyByRecordId: nextKeyMap,
            sourceLabel: label,
        });
    }, [onWorkspaceSync,mobile]);
    const safeToReplace=async()=>{
        if(!dirty)return true;
        return requestPsiConfirm({
            title: '미저장 판정 교체 확인',
            message: '내려받지 않은 판정·보정이 있습니다. 지금 선택한 자료와 판정을 지우고 새로 불러올까요?',
            confirmLabel: '교체 진행',
            cancelLabel: '취소',
            tone: 'warning',
        });
    };
    React.useEffect(()=>{
        if(!dirty)return;
        const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};
        window.addEventListener('beforeunload',warn);
        return ()=>window.removeEventListener('beforeunload',warn);
    },[dirty]);
    const change=(d:Decisions)=>{
        setDecisions(d);
        setDirty(true);
        setNotice('');
        emitWorkspaceSync(workspaceRecords, d, paperKeyByRecordId, files.length ? `${files.length}개 월별 파일 연동` : '', corrections);
    };
    const changeCorrections=(nextCorr:PaperCorrections)=>{
        setCorrections(nextCorr);
        setDirty(true);
        setNotice('');
        emitWorkspaceSync(workspaceRecords, decisions, paperKeyByRecordId, files.length ? `${files.length}개 월별 파일 연동` : '', nextCorr);
    };
    function save():void|false{
        if(mobile && corrections.size && !window.confirm('보정한 성명과 답변이 암호화되지 않은 판정 파일에 포함될 수 있습니다. 내부 업무 기기에 저장하시겠습니까?')) return false;
        downloadText(encodeReviewBundle(decisions, corrections),'PSI-review-'+Date.now()+'.json','application/json');
        setDirty(false);setNotice('판정·보정 파일을 내려받았습니다. 다음에 이어서 볼 때 이 파일을 불러오세요.');
    }
    async function restore(file?:File){
        if(!file||restoring)return;
        setRestoring(true);setError('');setNotice('');
        try{
            if(file.size>10*1024*1024)throw Error();
            const valid=new Set<string>(scope.rows.flatMap(x=>x.paper?[x.paper.key]:[]));
            const {next,skipped,conflicts,nextCorrections,correctionCount}=mergeReviewBundle(await file.text(),decisions,corrections,valid);
            setDecisions(next);
            setCorrections(nextCorrections);
            emitWorkspaceSync(workspaceRecords, next, paperKeyByRecordId, files.length ? `${files.length}개 월별 파일 연동` : '', nextCorrections);
            setNotice('판정 '+(next.size-decisions.size)+'건 · 보정 '+correctionCount+'건 추가 · 원본 불일치 또는 다른 자료 '+skipped+'건 제외 · 기존 판정과 다른 '+conflicts+'건은 기존 선택 유지');
        }catch{setError('PSI에서 저장한 판정 파일을 선택해 주세요.');}
        finally{setRestoring(false);}
    }
    async function persistWorkspaceToPsi(){
        if (!onImportRecords || !workspaceRecords.length || importingToPsi) return;
        const toSave=preview.fresh;
        if (!toSave.length) return;
        if(!await requestPsiConfirm({
            title:'검토한 신규 기록 등록',
            message:scopeText+' · 대조 일치 신규 '+toSave.length+'건을 PSI에 등록합니다. 기존 ID와 미대조 자료는 변경하지 않습니다.',
            confirmLabel:'신규 기록 등록',cancelLabel:'취소',tone:'warning'
        }))return;
        setImportingToPsi(true);
        setError('');
        try {
            const saved=await onImportRecords(toSave);
            const returned=new Set((saved||[]).map(r=>r.id));
            const count=toSave.filter(r=>returned.has(r.id)).length;
            setNotice(saved?'등록 확인 '+count+'건 · 미확인 '+(toSave.length-count)+'건. 기존 ID는 다시 등록하지 않습니다.':'등록 요청 후 저장 목록에서 결과를 확인하세요.');
        } catch {
            setError('PSI 기록에 저장하지 못했습니다. 저장 공간과 파일 형식을 확인해 주세요.');
        } finally {
            setImportingToPsi(false);
        }
    }

    const [archive,setArchive] = useState<Awaited<ReturnType<typeof readEvidence>>>(savedSession.archive);
    React.useEffect(() => {
        updatePaperWorkspaceSession({
            files,
            archive,
            decisions,
            corrections,
            workspaceRecords,
            paperKeyByRecordId,
            reviewFilter,
            smartSort,
            onlyOk,
            signatureBank,
        });
    }, [files, archive, decisions, corrections, workspaceRecords, paperKeyByRecordId, reviewFilter, smartSort, onlyOk, signatureBank]);
    const [busy,setBusy] = useState('');
    const [error,setError] = useState('');
    const [plan,setPlan]=useState<Plan>(()=>initialTask==='paper-trade'?{...(savedSession.plan??initialPlan),trade:'알폼'}:savedSession.plan??initialPlan);
    const [atMonths,setAtMonths]=useState(initialTask==='paper-stats'||initialTask==='paper-trade');
    const [extra,setExtra]=useState<Filters>(savedSession.extraFilters??{});
    React.useEffect(()=>{updatePaperWorkspaceSession({plan,extraFilters:extra})},[plan,extra]);
    const filters:Filters={...extra,form:plan.form,site:plan.site,trade:plan.trade,language:plan.language};
    const [key,setKey] = useState('');
    const [queue,setQueue] = useState<number>();
    const [limit,setLimit] = useState(8);

    const [month,setMonth] = useState('');
    const [segment,setSegment] = useState<Segment>();
    const offline = !!archive;
    const scope = useMemo(()=>{
        if (!archive) return liveEvidence(records);
        if (!corrections.size) return archive;
        const originals=new Map<string,WorkerRecord>(workspaceRecords.map(r=>[r.id,r] as const));
        return {...archive,rows:archive.rows.map(row=>{
            const correction=row.paper && corrections.get(row.paper.key);
            const original=originals.get(row.id);
            return correction && original ? correctedEvidence(applyPaperCorrection(original,correction),row) : row;
        })};
    },[archive,records,corrections,workspaceRecords]);
    const byId = useMemo(()=>new Map(records.map(r=>[r.id,r])),[records]);
    const input=useMemo(()=>scope.rows.filter(r=>(!extra.phase||extra.phase===r.phase) &&
        (!extra.provenance||extra.provenance===r.provenance) && (!extra.hazard||r.hazards.includes(extra.hazard))),[scope,extra]);
    const selection=useMemo(()=>paperSelection(input,decisions,plan,onlyOk),[input,decisions,plan,onlyOk]);
    const inScope=selection.originals;
    const rows=['stats','report'].includes(mode)?selection.rows:inScope;
    const effectiveRecords=useMemo(()=>offline?workspaceRecords.map(rec=>{
        const correction=corrections.get(paperKeyByRecordId[rec.id]);
        return correction?applyPaperCorrection(rec,correction):rec;
    }):records,[records,workspaceRecords,offline,paperKeyByRecordId,corrections]);
    const reportRecords=useMemo(()=>effectiveRecords.filter(r=>selection.included.has(r.id)),[effectiveRecords,selection]);
    const preview=useMemo(()=>registrationReview(offline?reportRecords:[],offline?records:[],selection.rows,decisions),[reportRecords,records,selection,decisions,offline]);
    const third = rows.filter(r=>r.third).length;
    const legacy = rows.filter(r=>r.legacy).length;
    const hasRequestDecision=rows.some(x=>x.third && x.request!==undefined);
    const fallback = third ? (hasRequestDecision?'request':'requestHint')
        : legacy ? (rows.some(x=>x.causeAndAction!==undefined)?'causeAction':'fall') : 'blank';
    const groups = rateGroups.filter(g=>!offline || !g.keys.includes('loop'));
    const metric = (code:string)=>metrics.find(m=>m.key===code)!;
    const activeMetric = metric(key || fallback);
    const series = useMemo(()=>monthly(rows).map(([label,group])=>({label,group,v:compute(group,activeMetric)})),[rows,activeMetric]);
    const selected = series.find(p=>p.label===month);
    const sample = selected?.group || rows;
    const result = selected?.v || compute(rows,activeMetric);
    const queueList = useMemo(()=>priorityOrder.filter(i=>offline?[5,6,7,8,9,10].includes(i):i!==10).map(i=>({
        i,label:queues[i][0],items:rows.filter(queues[i][1]),
    })).filter(c=>c.items.length),[rows,offline]);
    const priority = offline ? queueList.find(c=>c.i===6) || queueList.find(c=>c.i===10) || queueList[0] : queueList[0];
    const choice = queueList.find(c=>c.i===queue) || priority;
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
    const filter = (next:Filters)=>{
        const {site='',form='',language='',trade='',...rest}=next;
        setExtra(rest);setPlan({...(!Object.keys(next).length?initialPlan:plan),session:Object.keys(next).length&&site===plan.site?plan.session:undefined,site,form,language,trade});setQueue(undefined);setKey('');clearDetail();};
    const reset = (file?:typeof archive,source:File[]=[],next:Step='work',wsRecords:WorkerRecord[]=[],wsKeys:Record<string,string>={})=>{
        if (!file && source.length === 0) {
            updatePaperWorkspaceSession({
                files: [],
                archive: undefined,
                decisions: new Map(),
                corrections: new Map(),
                workspaceRecords: [],
                paperKeyByRecordId: {},
                reviewFilter: 'all',
                onlyOk: false,
                dirty: false,
            });
        }
        setFiles(source);setDecisions(new Map());setCorrections(new Map());setDirty(false);setNotice('');setOnlyOk(false);
        setWorkspaceRecords(wsRecords);setPaperKeyByRecordId(wsKeys);
        emitWorkspaceSync(wsRecords, new Map(), wsKeys, source.length ? `${source.length}개 월별 파일 연동` : '', new Map(), source.length===1 && source[0].name==='psi_mobile_review.json');
        setReviewFilter('all');setArchive(file);filter({});setError('');setMode(next);
    };
    const load = async (input:File[],folder=false) => {
        if (!input.length || busy || restoring) return;
        const allMatched=folder?allFinalExports(input):input;
        const source=folder?finalExports(input):input;
        const skippedOlder=Math.max(0,allMatched.length-source.length);
        if(!source.length){setError('월별 최종본을 찾지 못했습니다. psi_converted_output 폴더 또는 월별 JSON을 선택하세요.');return;}
        if(!(await safeToReplace()))return;
        setError('');
        try {
            const {scope:parsed,records:wsRecords,paperKeyByRecordId:wsKeys}=
                await readWorkspaceEvidence(source,n=>setBusy(n+' / '+source.length+' 파일 읽는 중'));
            reset(parsed,source,folder||mode==='import'||mode==='check'?'check':'stats',wsRecords,wsKeys);
            if(skippedOlder>0){
                setNotice(`최신 보강본 ${source.length}개 파일만 선택했습니다. (같은 상위 폴더의 이전 복사본 ${skippedOlder}개 제외)`);
            }
        } catch (e) {setError((e as Error).message);}
        finally {setBusy('');}
    };
    async function reviewCapture(file:File) {
        if(busy||restoring||importingToPsi) throw Error('다른 작업이 끝난 뒤 다시 시도하세요.');
        const next=await readWorkspaceEvidence([file],()=>{});
        if(!next.scope.rows.length||next.scope.held||next.scope.absent) throw Error('인계 대상과 중복 여부를 확인하세요.');
        if(files.length && next.scope.rows.some(row=>paperKeyByRecordId[row.id])) {
            throw Error('현재 대조 중인 기록이 포함되어 있습니다. 기존 판정을 유지했습니다. 원본 대조에서 이어서 확인하세요.');
        }
        if (files.length && (decisions.size || corrections.size)) throw Error('기존 판정을 저장하고 PSI 기록으로 복귀한 뒤 인계 파일을 여세요.');
        if(!await safeToReplace() || !isAdminAuthenticated())return;
        reset(next.scope,[file],'check',next.records,next.paperKeyByRecordId);
        setNotice('촬영분 '+next.records.length+'건 · 대조 전입니다. 서명 기준을 확인하고 대조를 시작하세요.');
    }
    React.useEffect(()=>{moveTo(navRef);},[mode]);
    const go=(step:Step)=>{setMode(step);setSegment(undefined);setLimit(8);};
    const picker=(folder:boolean)=><label className={'pe-tool pe-file'+(folder?' pw-folder':'')}>
        <Icon name="upload"/>{folder?'분석 폴더 열기':'월별 JSON 선택'}
        <input type="file" multiple {...(folder?{webkitdirectory:''}:{accept:'application/json,.json'})}
            data-paper-input={folder?'folder':'json'} disabled={!!busy||restoring} onChange={e=>{
                const batch=Array.from<File>(e.currentTarget.files||[]);e.currentTarget.value='';void load(batch,folder);
            }}/>
    </label>;
    const reviewed=rows.filter(x=>x.paper&&decisions.has(x.paper.key)).length;
    const matched=rows.filter(x=>x.paper&&decisions.get(x.paper.key)==='ok').length;
    const reviewRows=useMemo(()=>{
        const filtered=rows.filter(r=>reviewFilter==='all'||(r.paper&&(
            reviewFilter==='pending'?!decisions.has(r.paper.key):reviewFilter==='human'?r.paper.review:
            decisions.get(r.paper.key)===reviewFilter)));
        if(!smartSort)return filtered;
        return [...filtered].sort((a,b)=>computePaperReviewPriority(b).score-computePaperReviewPriority(a).score);
    },[rows,reviewFilter,decisions,smartSort]);
    const combinedGuidanceRecords=effectiveRecords;
    const {notSubmittedNames,notSubmittedTradesByName}=useMemo(()=>{
        const names=new Set<string>();
        const trades:Record<string,string>={};
        for(const r of combinedGuidanceRecords){
            if(r.psiBigDataMeta?.rosterMatchStatus==='not_submitted'&&r.name){
                names.add(r.name);
                trades[r.name]=r.jobField||'';
            }
        }
        return {notSubmittedNames:names,notSubmittedTradesByName:trades};
    },[combinedGuidanceRecords]);
    const loadSignatureFolder=(input:File[])=>{
        if(!input.length)return;
        setError('');
        const next=parseSignatureBankFiles(input,'로컬 서명 기준 폴더');
        if(!next.totalWorkers){
            setError('서명 기준 이미지({실명}_1.png / _2.png)를 찾지 못했습니다.');
            return;
        }
        setSignatureBank(next);
        setNotice(`서명 기준 DB ${next.totalWorkers.toLocaleString()}명(짝 완료 ${next.pairCompleteCount.toLocaleString()}명)을 연결했습니다. 기기 내부에서만 대조합니다.`);
    };
    const loadSignaturePack=async(file?:File)=>{
        if(!file)return;
        setError('');
        try{
            const next=parseSignaturePackJson(await file.text(),file.name);
            setSignatureBank(next);
            setNotice(`서명 팩 ${next.totalWorkers.toLocaleString()}명을 불러왔습니다. 기기 내부에서만 대조합니다.`);
        }catch(e){
            setError((e as Error).message||'서명 팩 JSON을 읽지 못했습니다.');
        }
    };
    const reviewControls=offline&&<div className="pw-transfers">
        <label className="pe-tool pe-file">판정 불러오기<input type="file" accept=".json" data-paper-input="decisions" disabled={!!busy||restoring}
            onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void restore(f);}}/></label>
        <button type="button" className="pe-tool" disabled={!decisions.size&&!corrections.size||restoring} onClick={save}>판정 저장 {decisions.size}건{corrections.size?` · 보정 ${corrections.size}`:''}</button>
        <label className="pe-tool pe-file">서명 기준 폴더 선택<input type="file" multiple {...({webkitdirectory:''} as Record<string,string>)} data-paper-input="signature-folder" disabled={!!busy||restoring}
            onChange={e=>{const batch=Array.from<File>(e.currentTarget.files||[]);e.currentTarget.value='';loadSignatureFolder(batch);}}/></label>
        <label className="pe-tool pe-file">서명 팩 JSON<input type="file" accept="application/json,.json" data-paper-input="signature-pack" disabled={!!busy||restoring}
            onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';void loadSignaturePack(f);}}/></label>
        {signatureBank&&<button type="button" className="pe-tool" onClick={()=>{setSignatureBank(undefined);setNotice('서명 기준 DB 연결을 해제했습니다.');}}>
            서명 DB 해제 ({signatureBank.totalWorkers.toLocaleString()}명)
        </button>}
    </div>;
    const items = mode==='check'?reviewRows:mode==='work' ? choice?.items || [] : segment ? sample.filter(x=>{
        const excluded = exclusion(x,activeMetric);
        return segment==='제외' ? !!excluded : !excluded && (segment==='분모' || activeMetric.value(x));
    }) : [];
    const selectQueue = (i:number)=>{
        setMode('work');setQueue(i);setLimit(8);moveTo(listRef);
    };
    const choose = (k:string)=>{
        setKey(k);clearDetail();setMode('stats');moveTo(statsRef);
    };
    const selectedFilters = axisKeys.filter(k=>filters[k]);
    const scopeText=[plan.months.length?[...plan.months].sort().join(' · '):'전체 월',
        plan.session?'등록 회차 지정':'',...selectedFilters.map(k=>axes[k]+' '+filters[k]),plan.unit==='day'?'작성일별':'월별',
        plan.links.length?'보충 연결 '+plan.links.length+'건':'',onlyOk?'대조·승인만':'미대조 포함'].filter(Boolean).join(' / ');
    const share = result.total?result.yes/result.total:0;
    const summaryCodes = third ? [hasRequestDecision?'request':'requestHint',
        !hasRequestDecision?'check':offline || !rows.some(x=>x.request)?'review':'loop']
        : legacy ? [fallback,'action']:['blank'];
    const dataEmpty = !scope.rows.length;
    const recordList = <div className="pe-records">
        <h4 ref={listRef} tabIndex={-1}>{mode==='check'?'검토할 기록':mode==='work'?choice?.label:
            (selected?selected.label+' · ':'')+activeMetric.label+' · '+(segment?segmentLabels[segment].label:'')}
            <span aria-live="polite">{items.length.toLocaleString()}건</span></h4>
        {offline ? <p>선택한 파일 순서와 첫 기록을 1로 표시합니다. 쪽 번호가 같으면 파일과 행 번호를 함께 보세요.</p> :
            mode==='work' && choice && <p>{hints[choice.i]}</p>}
        {!items.length && <p>해당하는 기록이 없습니다.</p>}
        <ol>{items.slice(0,limit).map((x,i)=><li key={x.id}>
            <div className="pe-line">
                <span className="pe-index">{String(i+1).padStart(2,'0')}</span>
                <div><strong>{(() => {
                    const corr = x.paper ? corrections.get(x.paper.key) : undefined;
                    const nm = corr?.name !== undefined ? corr.name : x.workerName;
                    const tr = corr?.jobField !== undefined ? corr.jobField : x.trade;
                    const nat = corr?.nationality !== undefined ? corr.nationality : (x.nationality || x.language);
                    const prio = computePaperReviewPriority(x);
                    return <>
                        {(!offline || mode==='check') && (nm || '성명 미확인')+' · '}{tr} · {nat}
                        {x.rosterMatchStatus && <span className={`pe-roster-tag is-${x.rosterMatchStatus}`}>{rosterMatchStatusLabel(x.rosterMatchStatus)}{(!offline || mode==='check') && x.rosterNo?` #${x.rosterNo}`:''}</span>}
                        {prio.level !== 'normal' && <span className={`pe-priority-tag is-${prio.level}`}>{prio.level==='urgent'?'우선검토':'주의'}</span>}
                        {corr && <span className="pe-roster-tag is-exact">보정됨</span>}
                    </>;
                })()}</strong>
                    <small>{x.day}　{x.form}{x.rosterRawRole && x.rosterRawRole !== x.trade ? ` · 출력부: ${x.rosterRawRole}` : ''}</small>
                    {offline && <small>{x.source}{x.page && ' · 페이지 인덱스 '+x.page}{mode==='check' && x.rawName && x.rawName !== x.workerName ? ` · 원판독: ${x.rawName}` : ''}</small>}
                    {x.reviewReasons && x.reviewReasons.length > 0 && <small>검토 사유: {x.reviewReasons.join(' · ')}</small>}
                    {x.deferred && <em>판정 보류</em>}
                    {x.requestHint && x.third && <em>요청란에 내용 있음</em>}
                    {mode==='stats' && segment==='제외' && <em>{exclusion(x,activeMetric)}</em>}
                </div>
                {offline && x.paper && <button type="button" className="pe-open" disabled={!!busy||restoring}
                    onClick={()=>setDesk({rows:items,start:i})}>{verdictLabels[decisions.get(x.paper.key)!]||'원본 대조'}<Icon name="right"/></button>}
                {!offline && <button className="pe-open" type="button" onClick={()=>onOpen(byId.get(x.id)!)}>
                    기록 열기<Icon name="right"/></button>}
            </div>
            {!offline && [...new Set(x.owners)].map((id,j)=><button type="button" key={id} className="pe-tool"
                onClick={()=>onOpen(byId.get(id)!)}>연결 조치 {j+1}<Icon name="right"/></button>)}
        </li>)}</ol>
        {items.length>limit && <button type="button" className="pe-tool pe-more" onClick={()=>setLimit(limit+20)}>기록 더 보기 · {items.length-limit}건 남음</button>}
    </div>;
    return <div className="pe-body" ref={bodyRef}>
        <div ref={navRef} tabIndex={-1} className="pw-nav"><StepBar mode={mode} go={go} offline={offline}/></div>
        {mode==='import' && transfer && isAdminAuthenticated() && <MobileReviewHandoff records={records} batch={batch}
            bank={signatureBank} onBank={setSignatureBank} onReview={reviewCapture}/>}
        {mode==='import'?<div className="pw-import">
            <div className="pw-art" aria-hidden="true">
                <div className="pw-paper"><strong>PSI</strong><span/><i/><i/><i/><svg viewBox="0 0 150 38" fill="none" stroke="#257b81" strokeWidth="2">
                    <path d="M2 26Q25 12 28 5T18 29Q26 20 33 21T40 25Q60 4 51 23Q79 19 84 15T81 26Q90 18 110 21T145 24"/></svg>
                <b><Icon name="check"/></b></div>
            </div>
            <div><small>01　/　자료 가져오기</small><h3>어떤 기록을 확인할까요?</h3>
                <p>여러 달을 한 번에 보려면 <b>psi_converted_output</b> 폴더를 선택하세요. 월별 최종본만 골라 읽습니다.</p>
                <div className="pw-transfers">{picker(true)}{picker(false)}</div>
                <p>한 달만 볼 때는 psi_import_ready.json을 선택하세요. 선택한 파일은 이 기기에서만 열립니다.</p>
                <button type="button" className="pw-link" onClick={async()=>{if(!offline||(await safeToReplace()))reset(undefined,[],'check');}}
                    disabled={!!busy||restoring}>PSI에 저장된 기록 보기 · {records.length}건 <Icon name="arrow"/></button>
            </div>
        </div>:<div className="pe-toolbar">
            <strong><Icon name="sheets"/>{offline?(mobile?'촬영분 · 대조용 사본':'월별 파일 · 읽기 전용'):'PSI 기록'} <span>{scope.rows.length.toLocaleString()}건</span></strong>
            <div>
                {offline && <button type="button" className="pe-tool" disabled={!!busy||restoring} onClick={async()=>{if(await safeToReplace())reset();}}><Icon name="back"/> PSI 기록으로 복귀</button>}
                {picker(false)}
            </div>
        </div>}
        {notice && <p role="status">{notice}</p>}
        {dirty && <div className="pw-dirty"><p>이 화면을 떠나기 전에 판정 파일을 저장하세요.</p>
            <button type="button" className="pe-tool" onClick={save}>지금 저장</button></div>}
        {desk && <PaperDesk rows={desk.rows} start={desk.start} files={files} decisions={decisions} corrections={corrections} onCorrectionChange={changeCorrections} signatureBank={signatureBank} notSubmittedNames={notSubmittedNames} notSubmittedTradesByName={notSubmittedTradesByName} onChange={change} onSave={save} onClose={()=>setDesk(undefined)}/>}
        {busy && <p role="status">{busy}</p>}{error && <p role="alert">{error}</p>}
        {(scope.absent>0 || scope.held>0) && <p className="pe-note">미제출 {scope.absent}건 제외 · ID 누락·중복 {scope.held}행 보류</p>}
        {offline && scope.held>0 && scope.held>=scope.rows.length && <p role="alert" className="pe-note">같은 기록 ID가 여러 폴더에서 중복으로 읽혀 집계가 보류되었습니다. 상위 폴더 대신 최신 월별 폴더(예: stage3_opinion_enriched_17months)만 선택해 주세요.</p>}
        {offline && <div className="pe-workspace-banner" role="status">
            {mobile?<span>이 사본은 원본 대조와 통계 확인에만 사용합니다. 저장된 기록과 승인은 바뀌지 않습니다. 판정·보정 파일은 암호화되지 않으므로 내부 업무 기기에만 보관하세요.</span>:<div className="pe-workspace-copy">
                <span>원본 파일 유지 · 의견 검토 연동 {workspaceRecords.length.toLocaleString()}행 (미대조 포함) · 제출 {scope.rows.length.toLocaleString()}건<br/>선택 중 신규 {preview.fresh.length}건 · 기존 일치 {preview.same}건 · ID 충돌 {preview.conflict}건 · 대조 대기 {preview.held}건</span>
                <small>새로고침·탭 닫기 시 연동이 해제됩니다. 계속 유지하려면 대조 일치 신규 기록을 등록해 주세요.</small>
            </div>}
            {!mobile && workspaceRecords.length > 0 && (onOpenSurvey || onImportRecords) && (
                <div className="pe-workspace-actions">
                    {onOpenSurvey && (
                        <button type="button" className="pe-tool is-survey-link" onClick={onOpenSurvey}>
                            근로자 의견 분석 바로 열기 →
                        </button>
                    )}
                    {onImportRecords && (
                        <button type="button" className="pe-tool" disabled={!preview.fresh.length || importingToPsi || !!busy || restoring} onClick={() => void persistWorkspaceToPsi()}>
                            {importingToPsi ? '저장 중…' : '대조 일치 신규 '+preview.fresh.length+'건 등록'}
                        </button>
                    )}
                </div>
            )}
        </div>}
        {offline && <p className="pe-note">선택한 파일만 기기에서 분석합니다. 판정과 보정은 원본 파일을 바꾸지 않습니다. 수정 필요·보류는 통계에서 제외합니다.</p>}
        {mode!=='import'&&<>
        {['stats','report'].includes(mode)&&<label className="pw-verified">
            <input type="checkbox" checked={onlyOk} onChange={e=>{setOnlyOk(e.target.checked);clearDetail();}}/>{offline?'대조 일치 기록만 집계':'승인 기록만 집계'}
        </label>}
        {atMonths && !input.length && <p className="pe-note" role="status">월별 비교를 위해 기록을 선택하세요. 자료가 없으면 월별 JSON을 불러오세요.</p>}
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
        {['check','stats','report'].includes(mode) && <InstantAnalysis
            title={offline?(mobile?'촬영분 · AI 분석 요약':'월별 파일 · AI 분석 요약'):'저장 기록 · AI 분석 요약'}
            openPaper={offline && !busy && !restoring ? row=>setDesk({rows:[row],start:0}) : undefined}
            storyRecords={effectiveRecords}
            comparison={{openAtMonths:atMonths,onDismiss:()=>setAtMonths(false),source:{rows:input,...(!extra.hazard&&!extra.provenance&&!extra.phase?{absent:scope.absent,held:scope.held}:{})},
                plan,onlyOk,apply:(next,checked)=>{
                    setPlan(next);setOnlyOk(checked);clearDetail();setQueue(undefined);setKey('');
                    if(mode==='check')setMode('stats');
                }}}
            source={{rows:onlyOk?selection.rows:inScope,
                ...(!plan.session && !selectedFilters.length && !plan.months.length && !onlyOk?{absent:scope.absent,held:scope.held}:{})}} decisions={decisions}
            onMetric={(code,form)=>{

                filter({...filters,form});
                choose(code);
            }}/>}
        <div className="pe-save-scope" aria-live="polite">
            <div><b>저장 범위　{selection.rows.length}건</b> · 선택 내 제외 {selection.excluded}건<br/>{scopeText}</div>
            <button type="button" className="pe-tool" onClick={()=>{filter({});setOnlyOk(false)}}>전체 범위로 변경</button>
        </div>
        {!rows.length ? <div className="pe-empty"><Icon name={dataEmpty?'sheets':'filter'}/>
            <h3>{dataEmpty?'분석할 기록을 불러오세요':'선택한 조건에 맞는 기록이 없습니다'}</h3>
            {dataEmpty?<p>월별 JSON 선택에서 최종본 psi_import_ready.json을 여러 개 선택할 수 있습니다. 기기에서만 분석하며 PSI 기록에는 저장하지 않습니다.</p> :
            <button type="button" className="pe-tool" onClick={()=>{setOnlyOk(false);filter({});}}>전체 기록 보기</button>}
        </div>:<>
        {mode==='check' && <div className="pw-verification">
            <div className="pw-section"><div><small>02　/　원본 검증</small><h3>{offline?'글씨와 판독문을 한 장씩 맞춰 보세요':'저장한 기록에서 원문을 확인하세요'}</h3></div>
                {reviewControls}</div>
            {offline && <>
                <p>이름과 서명이 보일 수 있습니다. 개인 화면에서 확인하세요. 판정 파일에는 대조용 식별값과 선택만 담깁니다.</p>
                {signatureBank&&<p className="pe-sig-chip" role="status">서명 기준 DB: <b>{signatureBank.totalWorkers.toLocaleString()}명</b> 연동 (짝 완료 {signatureBank.pairCompleteCount.toLocaleString()}명 · 기기 내 로컬 대조)</p>}
                <div className="pw-progress">
                    <div><strong>{reviewed.toLocaleString()} / {rows.length.toLocaleString()}건</strong><span>일치 {matched} · 수정 필요 {rows.filter(r=>decisions.get(r.paper!.key)==='flag').length} · 보류 {rows.filter(r=>decisions.get(r.paper!.key)==='hold').length}</span></div>
                    <progress max={rows.length} value={reviewed} aria-label="판정 진행률"/>
                </div>
                <div className="pw-section">
                    <div className="pw-transfers">
                        <select aria-label="원본 검토 상태" value={reviewFilter} onChange={e=>{setReviewFilter(e.target.value);setLimit(8);}}>
                            <option value="all">전체 제출</option><option value="pending">대조 전</option><option value="human">판독기 검토 표시</option>
                            <option value="flag">수정 필요</option><option value="hold">보류</option><option value="ok">대조 일치</option>
                        </select>
                        <label className="pw-verified"><input type="checkbox" checked={smartSort} onChange={e=>setSmartSort(e.target.checked)}/>스마트 우선 정렬</label>
                    </div>
                <button type="button" className="pw-primary" disabled={!reviewRows.length||!!busy||restoring}
                    onClick={()=>setDesk({rows:reviewRows,start:Math.max(0,reviewRows.findIndex(r=>!decisions.has(r.paper!.key)))})}>
                    {reviewed?'이어서 대조':'대조 시작'}<Icon name="arrow"/></button></div>
            </>}
            {recordList}
            <NonSubmissionGuidancePanel records={combinedGuidanceRecords}/>
            <WorkerSuggestionIntakePanel records={combinedGuidanceRecords}/>
            <button type="button" className="pw-primary" onClick={()=>go('stats')}>위험인지 분석 보기 <Icon name="arrow"/></button>
        </div>}
        {mode==='report' && <PaperReport rows={rows} offline={offline} decisions={decisions} correctionCount={rows.filter(r=>r.paper && corrections.has(r.paper.key)).length} onlyOk={onlyOk}
            filterText={scopeText+' · 선택 내 집계 제외 '+selection.excluded+'건'}
            exportCsv={()=>download(rows,offline,filters,onlyOk)}
            sourceRecords={reportRecords}
            paperKeyByRecordId={paperKeyByRecordId}/>}
        {(mode==='work'||mode==='stats')&&<>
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
        {mode==='work' && offline && <p className="pe-note">파일에서는 원본을 대조할 수 있습니다. 담당자 배정과 조치 결과는 PSI 기록으로 복귀한 후 해당 기록에서 관리하세요.</p>}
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
            <NonSubmissionGuidancePanel records={combinedGuidanceRecords}/>
            <WorkerSuggestionIntakePanel records={combinedGuidanceRecords}/>
        </> : <div className="pe-empty"><Icon name="check"/><h3>지금 표시할 검토 항목이 없습니다</h3>
            <p>{offline?'판정과 조치 이력은 PSI 기록에서 확인하세요.':'선택한 범위와 현재 판독값을 기준으로 표시합니다.'}</p>
            <button type="button" className="pe-tool" onClick={()=>choose(fallback)}>월별 분석 보기<Icon name="arrow"/></button>
        </div> :
        <div ref={statsRef} className="pe-stats" tabIndex={-1}>
            <div className="pe-save-scope">월별 CSV · {scopeText} · 제출 {rows.length}건{month?' (아래 상세 월과 무관)':''}</div>
            <div className="pe-statbar">
                <label>비교 지표<select value={activeMetric.key} onChange={e=>{setKey(e.target.value);clearDetail();}}>
                    {groups.map(g=><optgroup key={g.name} label={g.name}>
                        {g.keys.map(k=><option key={k} value={k}>{metric(k).label}</option>)}
                    </optgroup>)}
                </select></label>
                <button type="button" className="pe-tool" onClick={()=>download(rows,offline,filters,onlyOk)}><Icon name="save"/>월별 CSV 저장</button>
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
                            {result.total>0
                                ? <small>{result.yes} / {result.total}건{result.missing?' · 판독·판정분 한정':''}</small>
                                : <small>집계 대상이 아직 없어 계산 대기 중</small>}</div>
                    </div>
                    <p>{activeMetric.definition}</p>
                    {!third && ['third','confirmed'].includes(activeMetric.base) && <p>3세대 자료가 없어 산출할 수 없습니다.</p>}
                    {activeMetric.key==='request' && <p>요청 여부 판정률 {compute(sample,metric('review')).rate} · 미판정 {result.missing}건</p>}
                    <div className="pe-segments">{segments.map((s,i)=>{
                        const count=[result.total,result.yes,sample.length-result.total][i];
                        return <button type="button" key={s} aria-pressed={segment===s}
                            aria-label={`${segmentLabels[s].ariaLabel} ${count}건`}
                            onClick={()=>{setSegment(s);setLimit(8);moveTo(listRef);}}>
                            {segmentLabels[s].label}<b>{count}건</b></button>;
                    })}</div>
                    <p>{result.reasons || '제외 기록 없음'}</p>
                </div>
                <div className="pe-trend">
                    <h4>작성월별 비교
                        {selected && <button type="button" className="pe-tool" onClick={clearDetail}>전체 기간<Icon name="close"/></button>}</h4>
                    <p>월을 선택하면 해당 월의 집계 기준과 기록을 확인할 수 있습니다.</p>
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
        </>}</>}
        <div className="pe-footer">
            <button type="button" className="pe-tool pe-inline-top"
                onClick={()=>bodyRef.current?.closest('main')?.scrollTo({top:0,behavior:'instant'})}>맨 위로</button>
            {segment && mode==='stats' && <button className="pe-tool" type="button" onClick={()=>moveTo(statsRef)}><Icon name="back"/>집계 요약으로</button>}
            {mode!=='import' && <button type="button" className="pe-tool" onClick={()=>moveTo(navRef)}><Icon name="back"/>화면 선택</button>}
        </div>
        <details className="pe-guide"><summary>파일과 집계 기준　{RULE}</summary>
            <p>월별 최종본 psi_import_ready.json을 한 번에 선택하세요. 선택 파일은 이 기기에서만 분석하며 새 파일을 선택하면 이전 분석을 대체합니다.</p>
            <p>1·2세대는 한국어 원문과 다른 언어의 한국어 번역에서 표현을 찾습니다. 표현 지표에는 오역 의심도 포함합니다. 원문을 대조해 주세요.</p>
            <p>3세대 요청률은 판정분 기준입니다. 후속 지표는 확인된 요청 기록 한 장을 한 건으로 셉니다. 연결된 조치가 여러 건이면 모두 확인해야 합니다.</p>
            <p>CSV에는 현재 분석 조건의 모든 월과 지표를 저장합니다. 소수 집단을 포함할 수 있으므로 내부 검토에 사용하세요.</p>
        </details>
    </div>;
}
