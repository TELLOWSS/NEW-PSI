import { PsiOrb } from './shared/PsiOrb';
import React,{useEffect,useLayoutEffect,useId,useRef,useState} from 'react';
import PsiEvidenceOriginalField,{evidenceMedia,isEvidenceOriginal} from './PsiEvidenceOriginalField';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';

type Site={id:string;name:string;role:'field'|'hq'|'executive'};
type Entry={id:string;title:string;category:string;priority:string;state:string;due_on:string;revision:number};
type Event={revision:number;action:string;state:string;note:string;recorded_at:string;media:string|null};
type Report=Omit<Entry,'id'|'title'|'revision'>&{reported_at:string};
type Props={companyRole:string;registerExitGuard:(guard:()=>boolean)=>()=>void;request:(options:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(cause:TenantWorkspaceRequestError)=>void};
const roles={field:'현장 관리자',hq:'본사 관리자',executive:'경영진'};
const states:Record<string,string>={submitted:'본사 확인 대기',returned:'보완 요청',confirmed:'본사 확인 · 재점검 대기',recheck_pending:'재점검 확인 대기',rechecked:'재점검 확인'};
const categories:Record<string,string>={risk:'위험성평가',action:'개선 조치',education:'교육',periodic:'정기 점검'};
const actions:Record<string,string>={submit:'본사에 제출',return:'보완 요청',resubmit:'보완본 제출',confirm:'증빙 확인',submit_recheck:'재점검 증빙 제출',confirm_recheck:'재점검 확인',report:'경영진 결과에 반영'};
const noteGuides:Record<string,string>={
 submit:'어떤 위험이나 조치를 확인했는지, 위치와 함께 적어 주세요.',
 return:'현장에서 다시 확인할 위치와 필요한 조치·사진을 구체적으로 적어 주세요.',
 resubmit:'보완 요청에 따라 무엇을 확인하거나 바꿨는지 적어 주세요.',
 confirm:'어떤 원본을 보고 무엇을 확인했는지 적어 주세요.',
 submit_recheck:'재점검에서 확인한 내용과 남은 위험이 있다면 함께 적어 주세요.',
 confirm_recheck:'재점검 원본에서 확인한 내용과 아직 남은 조치를 적어 주세요.',
 report:'이번 보고에 반영하는 상태의 확인 근거를 적어 주세요. 이 메모는 경영진 화면에 표시되지 않습니다.',
};
const control='block w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2';
const button='min-h-11 rounded-xl bg-teal-800 px-3 py-2 font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-50';
const secondary='min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-50';
const themes:Record<string,string>={returned:'bg-amber-100 text-amber-950',rechecked:'bg-emerald-100 text-emerald-950',submitted:'bg-sky-100 text-sky-950',recheck_pending:'bg-sky-100 text-sky-950',confirmed:'bg-teal-100 text-teal-950'};
const lead={field:'보완 요청과 재점검을 먼저 확인하세요.',hq:'제출된 증빙과 재점검 결과를 검토하세요.',executive:'본사 보고 당시의 결과와 재점검 미확인 고위험을 확인하세요.'};
const statusLabel=(state:string)=>states[state]||'상태 확인 필요';
const categoryLabel=(category:string)=>categories[category]||'기타';
const seoulTime=(date:string)=>new Date(date).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
const seoulDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
type BrowserConnection='offline'|'back'|'online';
const reportsOffline=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
type HistoryFilter='all'|'files'|'corrections';
const historyFilters:{id:HistoryFilter;label:string}[]=[
 {id:'all',label:'전체 이력'},{id:'files',label:'첨부 이력'},{id:'corrections',label:'보완 이력'},
];
const nextStep:Record<string,{role:'field'|'hq'|null;label:string;description:string}>={
 submitted:{role:'hq',label:'제출된 증빙 검토',description:'최근 첨부를 검토하고 증빙을 확인하거나 보완을 요청합니다.'},
 returned:{role:'field',label:'보완본 제출',description:'본사 요청을 확인하고 같은 기록에 보완 설명과 새 원본을 제출합니다.'},
 confirmed:{role:'field',label:'재점검 증빙 제출',description:'조치 후 다시 확인한 결과를 같은 기록에 첨부합니다.'},
 recheck_pending:{role:'hq',label:'재점검 증빙 검토',description:'재점검 원본을 확인하고, 필요하면 다시 보완을 요청합니다.'},
 rechecked:{role:null,label:'재점검 확인 기록됨',description:'현재 이 기록은 추가 증빙을 받는 단계가 아닙니다. 경영진 보고 반영은 별도로 관리됩니다.'},
};
const historyMatches=(event:Event,mode:HistoryFilter)=>mode==='all'||(mode==='files'&&Boolean(event.media))||
 (mode==='corrections'&&['return','resubmit'].includes(event.action));
type OverviewMode='hq'|'executive';
type OverviewOrigin={mode:OverviewMode;key:string;y:number};
const overviewMetricKey=(siteId:string,filter:Filter)=>siteId+':'+filter;
type SummaryMetric={filter:Filter;label:string;count:number};
type SiteQueue={site:Site;metrics:SummaryMetric[]|null;sort:[number,number];truncated:boolean;lastReported?:string};
const SITE_OVERVIEW_LIMIT=20;
const overviewTitles={hq:'본사 현장별 업무 요약',executive:'경영진 현장별 보고 요약'};
type ListPreferences={role:Site['role'];filter:Filter;query:string};
const flatSearch=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
type SaveReceipt={siteId:string;role:Site['role'];action:string;entry:Entry};
type Recovery={kind:'conflict'|'uncertain';previous:number;latest?:number};
const shiftCalendarDay=(day:string,offset:number)=>new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
const hqReviewStages=[
 {id:'initialReview',label:'최초 증빙 검토',state:'submitted'},
 {id:'recheckReview',label:'재점검 확인 대기',state:'recheck_pending'},
] as const;
type Filter='all'|'todo'|'high'|'done'|'overdue'|'dueSoon'|typeof hqReviewStages[number]['id'];
const needsAttention=(role:Site['role'],state:string)=>role==='field' ? ['returned','confirmed'].includes(state) :
 role==='hq'&&hqReviewStages.some(stage=>stage.state===state);
const allowed=evidenceMedia;
const extensions: Record<string,string> = {'image/jpeg':'.jpg','image/png':'.png','application/pdf':'.pdf'};
const followups=(role:Site['role'],state:string)=>role==='field' ? (
 state==='returned'?['resubmit']:state==='confirmed'?['submit_recheck']:[]
):role==='hq' ? [
 ...(state==='submitted'?['return','confirm']:state==='recheck_pending'?['return','confirm_recheck']:[]),'report'
]:[];
function getBase64(file:File):Promise<string> {
 return new Promise((resolve,reject)=>{
   const r=new FileReader();r.onerror=()=>reject(new Error('파일을 읽을 수 없습니다.'));
   r.onload=()=>resolve(String(r.result).split(',')[1]||'');
   r.readAsDataURL(file);
 });
}

const TenantRoleHandoffPanel: React.FC<Props> = ({companyRole,registerExitGuard,request,onAccessLost}) => {
 const reviewContextHeadingId=useId();
 const reportStatusHeadingId=useId();
 const [sites,setSites]=useState<Site[]>([]);
 const [site,setSite]=useState<Site|null>(null);
 const [entries,setEntries]=useState<Entry[]>([]);
 const [reports,setReports]=useState<Report[]>([]);
 const [detail,setDetail]=useState<Entry|null>(null);
 const [history,setHistory]=useState<Event[]>([]);
 const [historyFilter,setHistoryFilter]=useState<HistoryFilter>('all');
 const [fresh,setFresh]=useState(false);
 const [note,setNote]=useState('');
 const [title,setTitle]=useState('');
 const [category,setCategory]=useState('risk');
 const [priority,setPriority]=useState('normal');
 const [dueOn,setDueOn]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [action,setAction]=useState('');
 const [message,setMessage]=useState('');
 const [receipt,setReceipt]=useState<SaveReceipt|null>(null);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [connection,setConnection]=useState<BrowserConnection>(()=>reportsOffline()?'offline':'online');
 const offline=connection==='offline';
 useEffect(()=>{
   const reportOffline=()=>setConnection('offline');
   const reportOnline=()=>setConnection(previous=>previous==='offline'?'back':previous);
   window.addEventListener('offline',reportOffline);
   window.addEventListener('online',reportOnline);
   if(reportsOffline())reportOffline();
   return ()=>{window.removeEventListener('offline',reportOffline);window.removeEventListener('online',reportOnline);};
 },[]);
 const [filter,setFilter]=useState<Filter>('all');
 const [siteQuery,setSiteQuery]=useState('');
 const [siteLimit,setSiteLimit]=useState(8);
 const [overviewMode,setOverviewMode]=useState<OverviewMode|null>(null);
 const overviewOpen=overviewMode!==null;
 const [overviewLoading,setOverviewLoading]=useState(false);
 const [overviewRows,setOverviewRows]=useState<SiteQueue[]>([]);
 const [overviewStamp,setOverviewStamp]=useState('');
 const [overviewOrigin,setOverviewOrigin]=useState<OverviewOrigin|null>(null);
 const overviewReturnFocus=useRef<OverviewOrigin|null>(null);
 const overviewButtons=useRef(new Map<string,HTMLButtonElement>());

 const overviewController=useRef<AbortController|null>(null);
 const overviewHeading=useRef<HTMLHeadingElement>(null);
 const hqOverviewTrigger=useRef<HTMLButtonElement>(null);
 const executiveOverviewTrigger=useRef<HTMLButtonElement>(null);
 const restoreOverviewFocus=useRef<OverviewMode|null>(null);
 useLayoutEffect(()=>{
   if(overviewMode){
     const origin=overviewReturnFocus.current;
     overviewReturnFocus.current=null;
     const target=origin&&overviewButtons.current.get(origin.key);
     if(target?.isConnected&&!target.disabled){
       target.focus({preventScroll:true});
       window.scrollTo({top:origin.y,behavior:'instant'});
     }else overviewHeading.current?.focus();
   }
   else if(restoreOverviewFocus.current){
     const previous=restoreOverviewFocus.current;
     restoreOverviewFocus.current=null;
     (previous==='hq'?hqOverviewTrigger:executiveOverviewTrigger).current?.focus();
   }
 },[overviewMode]);
 const preferencesBySite=useRef(new Map<string,ListPreferences>());
 const [query,setQuery]=useState('');
 const [unavailable,setUnavailable]=useState(false);
 const [sitesFailed,setSitesFailed]=useState(false);
 const [siteReadFailure,setSiteReadFailure]=useState<{site:Site;afterSave:boolean}|null>(null);
 const [siteReadPending,setSiteReadPending]=useState(false);
 const siteRetryButton=useRef<HTMLButtonElement>(null);
 const focusRecoveredList=useRef(false);

 const [assignmentsRead,setAssignmentsRead]=useState(false);
 const canSeeSetup=companyRole==='owner'||companyRole==='admin';
 const [retry,setRetry]=useState(0);
 const [today,setToday]=useState(seoulDay);
 useEffect(()=>{
   const refreshDay=()=>setToday(seoulDay());
   const timer=window.setInterval(refreshDay,30_000);
   window.addEventListener('focus',refreshDay);
   return ()=>{window.clearInterval(timer);window.removeEventListener('focus',refreshDay);};
 },[]);
 const [recovery,setRecovery]=useState<Recovery|null>(null);
 const noteGuideId=useId();
 const returnReasonId=useId();
 const [reportReview,setReportReview]=useState<string|null>(null);
 const reportVersion=site?.role==='hq'&&detail?`${site.id}:${detail.id}:${detail.revision}`:null;
 const reportReviewed=Boolean(reportVersion&&reportVersion===reportReview);
 const [retryNew,setRetryNew]=useState(false);
 const [saving,setSaving]=useState(false);
 const confirming=useRef(false);
 const writeController=useRef<AbortController|null>(null);
 const focusDetail=useRef(false);
 const viewHeading=useRef<HTMLHeadingElement>(null);
 const formHeading=useRef<HTMLLegendElement>(null);
 const listHeading=useRef<HTMLHeadingElement>(null);
 const listOrigin=useRef<{key:string;y:number}|null>(null);
 const listButtons=useRef(new Map<string,HTMLButtonElement>());
 const trackButton=(key:string)=>(button:HTMLButtonElement|null)=>{if(button)listButtons.current.set(key,button);else listButtons.current.delete(key);};
 const needsRestore=useRef(false);
 const needsReceiptFocus=useRef(false);
 const nonce=useRef('');
 const requestRef=useRef(request);requestRef.current=request;
 const accessRef=useRef(onAccessLost);accessRef.current=onAccessLost;
 const alive=useRef(true);
 const call=async (query?:Record<string,string>,body?:unknown,signal?:AbortSignal) =>
   (await requestRef.current({resource:'role-handoff',query,body,method:body?'POST':'GET',signal})).result;
 const closeOverview=()=>{
   overviewController.current?.abort();overviewController.current=null;
   setOverviewOrigin(null);overviewReturnFocus.current=null;
   setOverviewMode(null);setOverviewLoading(false);setOverviewRows([]);setOverviewStamp('');
 };
 const reportError=(e:unknown)=>{
   if(e instanceof TenantWorkspaceRequestError){
     if(e.code==='REQUEST_CANCELLED')return;
     if(e.status===401||e.status===403||['HANDOFF_NOT_READY','TENANT_FORBIDDEN','HANDOFF_FORBIDDEN'].includes(e.code)){
       setSiteReadFailure(null);focusRecoveredList.current=false;
     }

     if(e.code==='HANDOFF_NOT_READY'){closeOverview();preferencesBySite.current.clear();setSiteQuery('');setSiteLimit(8);setReceipt(null);setAssignmentsRead(false);setUnavailable(true);setSites([]);setSite(null);setDetail(null);setHistory([]);setEntries([]);setReports([]);resetForm();return;}
     if(e.status===401||e.code==='TENANT_FORBIDDEN'){closeOverview();accessRef.current(e);return;}
     if(e.code==='HANDOFF_FORBIDDEN'||e.status===403){closeOverview();preferencesBySite.current.clear();setSiteQuery('');setSiteLimit(8);setReceipt(null);setAssignmentsRead(false);setSites([]);setSitesFailed(true);setSite(null);setDetail(null);setHistory([]);setEntries([]);setReports([]);resetForm();}
   }
   if(alive.current)setError(e instanceof Error?e.message:'요청하지 못했습니다.');
 };
 useEffect(()=>{
   alive.current=true;
   const c=new AbortController();
   closeOverview();setSiteReadFailure(null);setSiteReadPending(false);focusRecoveredList.current=false;
   setBusy(true);setUnavailable(false);setSitesFailed(false);setAssignmentsRead(false);setSites([]);setError('');
   void call(undefined,undefined,c.signal).then(data=>{
       if(c.signal.aborted)return;
       if(!Array.isArray(data?.sites)||data.sites.some((item:unknown)=>{
         if(!item||typeof item!=='object')return true;
         const value=item as Partial<Site>;
         return typeof value.id!=='string'||typeof value.name!=='string'||!value.role||!Object.prototype.hasOwnProperty.call(roles,value.role);
       }))throw new Error('현장 배정 응답을 확인하지 못했습니다. 다시 확인해 주세요.');
       setSites(data.sites);setAssignmentsRead(true);
     })
     .catch(e=>{if(!c.signal.aborted){setSitesFailed(true);reportError(e);}}).finally(()=>{if(!c.signal.aborted)setBusy(false);});
   return ()=>{alive.current=false;c.abort();writeController.current?.abort();overviewController.current?.abort();};
 },[retry]);
 const resetForm=()=>{setHistoryFilter('all');setReportReview(null);setRecovery(null);setRetryNew(false);setFresh(false);setDetail(null);setHistory([]);setAction('');setNote('');setTitle('');setFile(null);nonce.current='';setDueOn('');setCategory('risk');setPriority('normal');};
 const dirty=Boolean(note.trim()||file||title.trim()||(fresh&&(dueOn||category!=='risk'||priority!=='normal')));
 useEffect(()=>{
   if(!dirty)return;
   const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
   window.addEventListener('beforeunload',warn);
   return ()=>window.removeEventListener('beforeunload',warn);
 },[dirty]);
 const uncertainWrite=retryNew||recovery?.kind==='uncertain';
 const allowLeave=()=>!dirty||window.confirm(uncertainWrite
   ?'저장 결과가 확인되지 않았습니다. 나가면 화면에 남은 입력이 지워집니다. 나갈까요?'
   :'아직 제출하지 않은 입력이 있습니다. 이 화면을 나갈까요?');
 useLayoutEffect(()=>registerExitGuard(()=>{
   if(saving||uncertainWrite)return window.confirm('서버 저장 여부를 아직 확인하지 못했습니다. 나가면 이 화면의 작성 내용과 첨부를 복원할 수 없습니다. 그래도 나갈까요?');
   return !dirty||window.confirm('아직 제출하지 않은 작성 내용과 첨부가 있습니다. 나가면 복원할 수 없습니다. 그래도 나갈까요?');
 }),[registerExitGuard,dirty,saving,uncertainWrite]);
 const rememberList=(key:string)=>{listOrigin.current={key,y:window.scrollY};};
 const returnToList=()=>{if(!busy&&allowLeave()){needsRestore.current=true;resetForm();setError('');}};
 useLayoutEffect(()=>{
   if(!busy&&siteReadFailure){
     siteRetryButton.current?.focus();
   }
   else if(!busy&&focusRecoveredList.current){
     focusRecoveredList.current=false;
     if(!needsReceiptFocus.current)listHeading.current?.focus();
   }
   if((detail||fresh)&&!busy&&focusDetail.current){focusDetail.current=false;viewHeading.current?.focus();}
   else if(!detail&&!fresh&&!busy&&!siteReadFailure&&needsReceiptFocus.current){
     needsReceiptFocus.current=false;
     needsRestore.current=false;
     listOrigin.current=null;
     if(receipt)listButtons.current.get('receipt:'+receipt.entry.id)?.focus();
   }
   else if(!detail&&!fresh&&!busy&&needsRestore.current){
     needsRestore.current=false;
     const origin=listOrigin.current;
     const target=origin&&listButtons.current.get(origin.key);
     if(target?.isConnected&&!target.disabled)target.focus({preventScroll:true});
     else listHeading.current?.focus({preventScroll:true});
     if(origin&&target)window.scrollTo({top:origin.y,behavior:'instant'});
     else listHeading.current?.scrollIntoView({block:'nearest'});
     listOrigin.current=null;
   }
 },[detail?.id,fresh,busy,receipt,siteReadFailure]);
 useEffect(()=>{if(action&&!fresh)formHeading.current?.focus();},[action,fresh]);
 const load=async(s:Site)=>{
   const d=await call({site:s.id});
   if(!alive.current)return;
   if(d.role!==s.role) {throw new TenantWorkspaceRequestError('역할이 변경됐습니다. 현장을 다시 선택하세요.',403,'HANDOFF_FORBIDDEN');}
   if(!Array.isArray(s.role==='executive'?d.reports:d.cases))throw new Error('현장 목록 응답을 확인하지 못했습니다.');
   setEntries(s.role==='executive'?[]:d.cases);setReports(s.role==='executive'?d.reports:[]);setSite(s);
 };
 const siteListError=(cause:unknown,s:Site,afterSave=false)=>{
   if(!alive.current)return;
   if(cause instanceof TenantWorkspaceRequestError&&
     ([401,403].includes(cause.status)||['HANDOFF_NOT_READY','HANDOFF_FORBIDDEN','TENANT_FORBIDDEN'].includes(cause.code))){
     reportError(cause);return;
   }
   setSiteReadFailure({site:s,afterSave});
 };
 const readSiteList=async(s:Site,afterSave=false)=>{
   setBusy(true);setSiteReadPending(true);setSiteReadFailure(null);setError('');
   try{await load(s);}catch(e){siteListError(e,s,afterSave);}
   finally{if(alive.current){setSiteReadPending(false);setBusy(false);}}
 };
 const retrySiteList=()=>{
   if(!siteReadFailure||busy||offline||reportsOffline()||!assignmentsRead)return;
   const {site:failed,afterSave}=siteReadFailure;
   if(!sites.some(assigned=>assigned.id===failed.id&&assigned.role===failed.role))return;
   focusRecoveredList.current=true;
   void readSiteList(failed,afterSave);

 };
 const openSite=async(s:Site,jump?:Filter)=>{
   if(busy||offline||reportsOffline()||!allowLeave())return;
   if(overviewMode&&jump&&overviewStamp&&s.role===overviewMode){
     setOverviewOrigin({mode:overviewMode,key:overviewMetricKey(s.id,jump),y:window.scrollY});
     setOverviewMode(null); // Keep just this same-company summary in memory for the return path.
   }else closeOverview();
   if(s.id!==site?.id||s.role!==site?.role){
     if(site)preferencesBySite.current.set(site.id,{role:site.role,filter,query});
     const previous=preferencesBySite.current.get(s.id);
     const saved=previous?.role===s.role?previous:null;
     setReceipt(null);setFilter(saved?.filter||'all');setQuery(saved?.query||'');listOrigin.current=null;setSite(null);setEntries([]);setReports([]);
   }
   if(jump){setFilter(jump);setQuery('');}
   resetForm();setMessage('');focusRecoveredList.current=false;
   await readSiteList(s);
 };
 const openEntry=async(entry:Entry,originKey=entry.id)=>{
   if(!site||busy||offline||reportsOffline()||!allowLeave())return;
   rememberList(originKey);resetForm();setMessage('');setError('');setBusy(true);
   try{
     const data=await call({site:site.id,id:entry.id});
     if(!alive.current)return;
     if(data.role!==site.role)throw new TenantWorkspaceRequestError('역할이 변경됐습니다. 현장을 다시 선택하세요.',403,'HANDOFF_FORBIDDEN');
     const events:Event[]=data.history||[];
     if(!events.length)throw new Error('기록을 찾을 수 없습니다. 목록을 새로고침해 주세요.');
     const latest=events[0];
     focusDetail.current=true;
     setDetail({...entry,state:latest.state,revision:latest.revision});setHistory(events);
   }catch(e){reportError(e);}finally{if(alive.current)setBusy(false);}
 };
 const refreshDetail=async()=>{
   if(!site||!detail||!recovery||busy||offline||reportsOffline())return;
   setBusy(true);setError('');
   try{
     const data=await call({site:site.id,id:detail.id});
     if(!alive.current)return;
     if(data.role!==site.role)throw new TenantWorkspaceRequestError('역할이 변경됐습니다. 현장을 다시 선택하세요.',403,'HANDOFF_FORBIDDEN');
     const events:Event[]=data.history||[];
     if(!events.length)throw new Error('최신 이력을 읽지 못했습니다. 잠시 뒤 다시 확인해 주세요.');
     const latest=events[0];
     setHistory(events);setHistoryFilter('all');
     setDetail({...detail,state:latest.state,revision:latest.revision});
     setRecovery({...recovery,latest:latest.revision});
   }catch(e){if(alive.current)reportError(e);}finally{if(alive.current)setBusy(false);}
 };
 const save=async(e:React.FormEvent)=>{
   e.preventDefault();
   if(!site||busy||confirming.current||recovery||!action||(!fresh&&!detail))return;
   if(reportsOffline()){setConnection('offline');return;}
   if(detail&&!followups(site.role,detail.state).includes(action))return;
   if(note.trim().length<2||(fresh&&title.trim().length<2)){
     setError('제목과 내용은 공백을 제외하고 두 글자 이상 입력해 주세요.');return;
   }
   const withFile=['submit','resubmit','submit_recheck'].includes(action);
   if(withFile&&(!file||!isEvidenceOriginal(file))){setError('JPG·PNG·PDF 원본 1개(2MB 이하)를 선택하세요.');return;}
   if(action==='report'&&!reportReviewed){setError('경영진 공개 범위를 먼저 확인해 주세요.');return;}
   if(action==='report')setReportReview(null);
   confirming.current=true;
   setConnection('online');
   setBusy(true);setSaving(true);setError('');setMessage('');setReceipt(null);
   let sent=false;
   let timer:number|undefined;
   try{
     if(fresh&&!nonce.current)nonce.current=crypto.randomUUID();
     const body={site:site.id,id:detail?.id||nonce.current,revision:detail?.revision||0,action,note,
       ...(fresh?{title,category,priority,dueOn}:{}),...(withFile&&file?{media:file.type,base64:await getBase64(file)}:{})};
     if(!alive.current)return;
     // A photo may have been read after the device dropped its connection. Nothing has been sent yet.
     if(reportsOffline()){setConnection('offline');return;}
     const controller=new AbortController();
     writeController.current=controller;
     timer=window.setTimeout(()=>controller.abort(),25000);
     sent=true;
     const saved=await call(undefined,body,controller.signal);
     window.clearTimeout(timer);
     if(!alive.current)return;
     if(saved?.id!==body.id||!Number.isInteger(saved.revision)||saved.revision<=body.revision||
       typeof saved.state!=='string'||!Object.prototype.hasOwnProperty.call(states,saved.state)){
       throw new Error('저장 응답을 확인할 수 없습니다.');
     }
     const entry:Entry={
       id:saved.id,revision:saved.revision,state:saved.state,
       title:detail?.title||title.trim(),category:detail?.category||category,
       priority:detail?.priority||priority,due_on:detail?.due_on||dueOn,
     };
     setSaving(false);
     setReceipt({siteId:site.id,role:site.role,action,entry});
     needsReceiptFocus.current=true;
     resetForm();
     try{await load(site);}catch(cause){siteListError(cause,site,true);}
   }catch(cause){
     if(!alive.current)return;
     const typed=cause instanceof TenantWorkspaceRequestError?cause:null;
     if(typed&&(typed.code==='TENANT_FORBIDDEN'||typed.code==='HANDOFF_FORBIDDEN'||typed.code==='HANDOFF_NOT_READY'||typed.status===401)){
       reportError(typed);
     }else if(sent&&detail&&typed?.code==='HANDOFF_CONFLICT'){
       setRecovery({kind:'conflict',previous:detail.revision});
     }else if(sent&&(!typed||typed.status===0||typed.status>=500||typed.status===408)){
       if(fresh)setRetryNew(true);
       else if(detail)setRecovery({kind:'uncertain',previous:detail.revision});
     }else if(fresh&&typed?.code==='HANDOFF_CONFLICT'){
       if(!retryNew)nonce.current='';
       setError(retryNew?'같은 요청을 확인할 수 없습니다. 새로 제출하기 전에 업무 목록에서 접수 여부를 확인해 주세요.':typed.message);
     }else{
       reportError(cause);
     }
   }finally{
     if(timer!==undefined)window.clearTimeout(timer);
     writeController.current=null;
     confirming.current=false;
     if(alive.current){setSaving(false);setBusy(false);}
   }
 };
 const download=async(revision:number)=>{
   if(!site||!detail||busy||offline||reportsOffline())return;
   setBusy(true);setError('');
   try{
     const d=await call({site:site.id,id:detail.id,revision:String(revision)});
     if(!alive.current)return;
     if(d.role!==site.role)throw new TenantWorkspaceRequestError('역할이 변경됐습니다. 현장을 다시 선택하세요.',403,'HANDOFF_FORBIDDEN');
     if(!allowed.includes(d.media)||typeof d.base64!=='string')throw new Error('첨부 원본을 찾을 수 없습니다.');
     const bytes=Uint8Array.from(atob(d.base64),x=>x.charCodeAt(0));
     const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
     const a=document.createElement('a');a.href=url;a.download='PSI-원본-'+revision+(extensions[d.media]||'');a.click();
     window.setTimeout(()=>URL.revokeObjectURL(url),2000);
     setMessage('원본 다운로드를 요청했습니다.');
   }catch(e){reportError(e);}finally{if(alive.current)setBusy(false);}
 };


 const returnToOverview=()=>{
   if(!overviewOrigin||busy||!assignmentsRead||detail||fresh||!allowLeave())return;
   overviewReturnFocus.current=overviewOrigin;
   setOverviewMode(overviewOrigin.mode);setOverviewOrigin(null);focusRecoveredList.current=false;setError('');setMessage('');
 };
 const hqSites=sites.filter(s=>s.role==='hq');
 const executiveSites=sites.filter(s=>s.role==='executive');
 const overviewSites=overviewMode==='hq'?hqSites:executiveSites;
 const showOverview=async(mode:OverviewMode)=>{
   const assigned=mode==='hq'?hqSites:executiveSites;
   if(busy||offline||reportsOffline()||overviewController.current||!assignmentsRead||assigned.length<2)return;
   const controller=new AbortController();
   overviewController.current=controller;
   setOverviewOrigin(null);overviewReturnFocus.current=null;
   setError('');setMessage('');setOverviewMode(mode);setOverviewLoading(true);setOverviewRows([]);setOverviewStamp('');
   const candidates=assigned.slice(0,SITE_OVERVIEW_LIMIT);
   const day=seoulDay();
   const metric=(filter:Filter,label:string,count:number):SummaryMetric=>({filter,label,count});
   const rows:SiteQueue[]=[];
   try{
     for(let i=0;i<candidates.length&&!controller.signal.aborted;i+=4){
       const group=await Promise.all(candidates.slice(i,i+4).map(async(s):Promise<SiteQueue>=>{
         try{
           const data=await call({site:s.id},undefined,controller.signal);
           if(data?.role!==mode){
             if(typeof data?.role==='string')throw new TenantWorkspaceRequestError('배정이 달라졌습니다. 현장을 다시 불러와 주세요.',403,'HANDOFF_FORBIDDEN');
             throw new Error('현장 조회 응답을 확인하지 못했습니다.');
           }
           const source:unknown=mode==='hq'?data.cases:data.reports;
           if(!Array.isArray(source))throw new Error('현장 목록을 확인하지 못했습니다.');
           const recent:(Pick<Entry,'state'|'due_on'|'priority'>&{reported_at?:string})[]=source.slice(0,100);
           if(recent.some(row=>!row||!Object.prototype.hasOwnProperty.call(states,row.state)||
             !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(row.due_on)||!['normal','high'].includes(row.priority)||
             (mode==='executive'&&(typeof row.reported_at!=='string'||!Number.isFinite(Date.parse(row.reported_at))))))
             throw new Error('현장 집계를 확인하지 못했습니다.');
           const high=recent.filter(row=>row.state!=='rechecked'&&row.priority==='high').length;
           if(mode==='executive'){
             const done=recent.filter(row=>row.state==='rechecked').length;
             const lastReported=recent.reduce<string|undefined>((newest,row)=>{
               const value=row.reported_at!;
               return !newest||Date.parse(value)>Date.parse(newest)?value:newest;
             },undefined);
             return {site:s,truncated:source.length>100,sort:[high,recent.length],lastReported,
               metrics:[metric('all','보고된 결과',recent.length),metric('high','고위험 미확인',high),metric('done','재점검 확인',done)]};
           }
           const stages=hqReviewStages.map(({id,label,state})=>metric(id,label,recent.filter(row=>row.state===state).length));
           const todo=stages.reduce((total,stage)=>total+stage.count,0);
           const overdue=recent.filter(row=>row.state!=='rechecked'&&row.due_on<day).length;
           return {site:s,truncated:source.length>100,sort:[overdue,todo],
             metrics:[metric('todo','본사 검토 대기',todo),...stages,metric('overdue','기한 지남',overdue),metric('high','고위험 미확인',high)]};
         }catch(e){
           if(!controller.signal.aborted&&alive.current&&e instanceof TenantWorkspaceRequestError&&
             (e.status===401||['TENANT_FORBIDDEN','HANDOFF_FORBIDDEN','HANDOFF_NOT_READY'].includes(e.code)))reportError(e);
           return {site:s,metrics:null,truncated:false,sort:[0,0]};
         }
       }));
       if(!controller.signal.aborted)rows.push(...group);
     }
     if(!controller.signal.aborted&&alive.current){setOverviewRows(rows);setOverviewStamp(new Date().toISOString());}
   }finally{
     if(overviewController.current===controller){
       overviewController.current=null;
       if(alive.current)setOverviewLoading(false);
     }
   }
 };
 const role=site?.role;
 const editing=Boolean(detail||fresh);
 const listReceipt=!editing&&receipt&&site?.id===receipt.siteId&&site.role===receipt.role?receipt:null;
 const receiptNext=listReceipt?nextStep[listReceipt.entry.state]:undefined;
 const canResume=Boolean(recovery?.latest!==undefined&&detail&&site&&followups(site.role,detail.state).includes(action)&&
   (recovery.kind==='conflict'?recovery.latest>recovery.previous:recovery.latest===recovery.previous));
 const canChangeAction=!recovery||Boolean(recovery.kind==='conflict'&&recovery.latest!==undefined);
 const requestedFix=role==='field'&&detail?.state==='returned'?history.find(event=>event.action==='return'):undefined;
 const previousStep=requestedFix?history.find(event=>event.revision<requestedFix.revision&&event.action!=='report'):undefined;
 const newestEvidence=role==='hq'&&detail?history.find(event=>event.media&&allowed.includes(event.media)):undefined;
 // Match the current resubmission to its own return, not a report or a prior correction cycle.
 const recheckResubmission=role==='hq'&&detail?.state==='recheck_pending'&&newestEvidence?.action==='resubmit'?
   newestEvidence:undefined;
 const recheckReturn=recheckResubmission?
   history.find(event=>event.revision<recheckResubmission.revision&&event.action!=='report'):undefined;
 const recheckCorrection=recheckReturn?.action==='return'&&
   history.find(event=>event.revision<recheckReturn.revision&&event.action!=='report')?.state==='recheck_pending'?
   recheckReturn:undefined;
 const handoffNext=detail?nextStep[detail.state]:undefined;
 const visibleHistory=history.filter(event=>historyMatches(event,historyFilter));
 const latestPublished=role==='hq'&&detail?history.find(event=>event.action==='report'):undefined;
 const completeReportHistory=Boolean(detail&&history.length===detail.revision&&history.at(-1)?.revision===1);
 const reportResult=latestPublished?(latestPublished.state===detail?.state?'same':'changed'):
   completeReportHistory?'unpublished':'unknown';
 const reportStatus={
   same:'현재 상태와 일치',
   changed:'현재 상태가 마지막 보고와 다릅니다',
   unpublished:'아직 보고에 반영되지 않았습니다',
   unknown:'최근 이력만으로 마지막 보고를 확인할 수 없습니다',
 }[reportResult];
 const reviewActions=role&&detail?followups(role,detail.state).filter(a=>a!=='report'):[];

 const selectAction=(next:string)=>{
   if(next===action){formHeading.current?.focus();return;}
   if(allowLeave()){setReportReview(null);setRecovery(null);setAction(next);setNote('');setFile(null);setError('');}
 };
 const readiness=assignmentsRead?'활성화 확인':unavailable?'활성화 전':sitesFailed?'확인 실패':'확인 중';
 const visibleEntries=entries.slice(0,100);
 const visibleReports=reports.slice(0,100);
 const buckets=role==='executive'?visibleReports:visibleEntries;
 const weekEnd=shiftCalendarDay(today,6);
 const deadline=(row:{state:string;due_on:string})=>row.state==='rechecked'?'done':
   row.due_on<today?'overdue':row.due_on<=weekEnd?'dueSoon':'later';
 const isMatch=(row:{priority:string;state:string;due_on:string},mode:Filter)=>mode==='all'||
   (mode==='high'&&row.priority==='high'&&row.state!=='rechecked')||
   (mode==='done'&&row.state==='rechecked')||
   (mode==='todo'&&Boolean(role&&role!=='executive'&&needsAttention(role,row.state)))||
   (role==='hq'&&hqReviewStages.some(stage=>stage.id===mode&&stage.state===row.state))||
   (role!=='executive'&&(mode==='overdue'||mode==='dueSoon')&&deadline(row)===mode);
 const filters:{id:Filter;label:string}[]=role==='executive'?
   [{id:'all',label:'보고된 결과'},{id:'high',label:'고위험 미확인'},{id:'done',label:'재점검 확인'}]:
   [{id:'all',label:'전체'},{id:'todo',label:role==='field'?'현장 처리 대기':'본사 검토 대기'},
    ...(role==='hq'?hqReviewStages.map(({id,label})=>({id,label})):[]),
    {id:'overdue',label:'기한 지남'},{id:'dueSoon',label:'7일 내 기한'},
    {id:'high',label:'고위험 미확인'},{id:'done',label:'재점검 확인'}];
 const matchingSites=sites.filter(s=>flatSearch(s.name).includes(flatSearch(siteQuery)));
 const matches=visibleEntries.filter(row=>isMatch(row,filter)&&flatSearch(row.title+' '+categoryLabel(row.category)).includes(flatSearch(query)));
 const rank=(row:Entry)=>Number(Boolean(role&&role!=='executive'&&needsAttention(role,row.state)))*4+
   Number(row.state!=='rechecked')*2+Number(row.priority==='high');
 const ranked=matches.slice().sort((a,b)=>rank(b)-rank(a)||a.due_on.localeCompare(b.due_on));
 const filteredReports=visibleReports.filter(row=>isMatch(row,filter));
 const chips=(row:{priority:string;state:string;due_on:string})=><span className="flex flex-wrap gap-1.5 text-xs font-bold">
   <span className={'rounded-lg px-2.5 py-1.5 '+(themes[row.state]||'bg-slate-100 text-slate-800')}>{statusLabel(row.state)}</span>
   {row.priority==='high'&&<span className="rounded-lg bg-rose-100 px-2.5 py-1.5 text-rose-950">고위험</span>}
   {role!=='executive'&&deadline(row)==='overdue'&&<span className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-amber-950">기한 지남</span>}
   {role!=='executive'&&row.due_on===today&&deadline(row)==='dueSoon'&&<span className="rounded-lg bg-teal-100 px-2.5 py-1.5 text-teal-950">오늘 기한</span>}
 </span>;
 const startFresh=()=>{
   if(!busy&&allowLeave()){rememberList('fresh');resetForm();setError('');setMessage('');focusDetail.current=true;setFresh(true);setAction('submit');}
 };
 const showFilters=<div role="group" aria-label="업무 목록 필터" className={'grid grid-cols-2 gap-2 '+(role==='executive'?'sm:grid-cols-3':role==='hq'?'sm:grid-cols-4':'sm:grid-cols-3 lg:grid-cols-6')}>
   {filters.map(({id,label})=><button key={id} type="button" aria-pressed={filter===id} disabled={busy} onClick={()=>setFilter(id)}
     className={secondary+' text-left '+(filter===id?'border-teal-700 bg-teal-50 text-teal-950 ring-1 ring-inset ring-teal-700':'')}>
     <span className="block break-keep">{label}</span>{' '}<strong className="block text-lg tabular-nums">{buckets.filter(row=>isMatch(row,id)).length}건</strong>
   </button>)}
 </div>;

 return <section className="mt-6 min-w-0 overflow-hidden rounded-3xl border border-teal-200 bg-slate-50 text-slate-900" aria-label="현장별 증빙" aria-busy={busy}>
   <div className="bg-gradient-to-br from-slate-950 via-teal-950 to-teal-900 px-4 py-5 text-white sm:px-6">
     <p className="text-xs font-bold tracking-widest text-amber-200">PSI 능선 · 기업 계정</p>
     <h2 className="mt-1 text-2xl font-bold">역할별 증빙 업무함</h2>
     <p className="mt-2 text-sm leading-relaxed text-teal-100">현장 제출부터 본사 확인과 경영진 결과까지, 하나의 기록으로 이어집니다.</p>
   </div>
   <div className="min-w-0 space-y-4 p-3 sm:p-5">
   {offline&&<div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
     <p className="font-bold">기기가 오프라인입니다</p>
     <p>새 조회와 제출은 연결 후 가능합니다. 작성 중인 내용과 첨부는 이 화면에 남으며 자동으로 전송되지 않습니다.</p>
   </div>}
   {connection==='back'&&(dirty||recovery)&&<p role="status" className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-950">
     기기 연결이 돌아왔습니다. 연결 복구만으로 새 제출을 시작하지 않습니다. 작성 내용과 저장 상태를 확인한 뒤 직접 진행하세요.
   </p>}
   {canSeeSetup&&!editing&&<details className="rounded-2xl border border-teal-200 bg-white px-4 py-2">
     <summary className="cursor-pointer py-2 text-sm font-bold text-teal-950">운영 시작 전 확인</summary>
     <div className="space-y-3 pb-2 text-sm">
       <dl aria-label="내 계정으로 확인된 운영 상태" className="grid gap-2 sm:grid-cols-2">
         <div className="rounded-xl bg-slate-100 p-3">
           <dt className="font-semibold">업무함 활성화</dt><dd>{readiness}</dd>
         </div>
         <div className="rounded-xl bg-slate-100 p-3">
           <dt className="font-semibold">내 계정 현장 배정</dt><dd>{assignmentsRead?(sites.length?`${sites.length}개 현장 조회됨`:'배정된 현장 없음'):'확인되지 않음'}</dd>
         </div>
       </dl>
       <p className="text-slate-700">위 결과는 로그인한 내 계정으로 확인한 상태입니다. 다른 계정의 배정이나 현장 전체 준비가 끝났다는 뜻은 아닙니다.</p>
       <ol className="list-decimal space-y-2 pl-5">
         <li>Vercel 프로젝트 관리자가 운영 환경에 <code className="break-all">PSI_ROLE_HANDOFF_ENABLED=true</code>를 설정하고 재배포합니다.</li>
         <li>첫 적용 현장을 정하고, 승인된 개인 계정에 현장·본사·경영진 역할을 각각 배정합니다. 기업 관리자 권한만으로 역할이 자동 배정되지는 않습니다.</li>
         <li>세 계정에서 본인에게 배정된 현장만 보이는지, 시험용 증빙으로 제출·보완·재점검·보고가 이어지는지 확인한 뒤 실제 기록을 받습니다.</li>
       </ol>
       <p className="text-xs text-slate-700">이 화면에서 운영 설정이나 계정 권한을 변경하지 않습니다.</p>
     </div>
   </details>}
   {unavailable?<div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
     <h3 className="font-bold text-amber-950">운영 업무함 준비 중</h3>
     <p className="text-sm text-amber-950">현재 운영판에서는 역할별 증빙을 조회하거나 제출할 수 없습니다. 운영 관리자에게 활성화 여부를 확인해 주세요.</p>
     <button type="button" className={secondary} disabled={busy||offline} onClick={()=>setRetry(n=>n+1)}>다시 확인</button>
   </div>:<>
   {!editing&&!overviewOpen&&(hqSites.length>1||executiveSites.length>1)&&<div className="flex flex-wrap gap-2">
     {hqSites.length>1&&<button ref={hqOverviewTrigger} type="button" className={button} disabled={busy||offline}
       onClick={()=>void showOverview('hq')}>본사 현장별 요약 보기</button>}
     {executiveSites.length>1&&<button ref={executiveOverviewTrigger} type="button" className={button} disabled={busy||offline}
       onClick={()=>void showOverview('executive')}>경영진 현장별 요약 보기</button>}
   </div>}
   {!editing&&!overviewOpen&&sites.length>0&&<fieldset disabled={busy||offline} className="min-w-0 space-y-2"><legend className="mb-2 text-sm font-bold">배정된 현장</legend>
     {sites.length>1&&<div className="flex flex-wrap items-end gap-2">
       <label className="min-w-0 flex-1 text-sm font-semibold">현장 찾기
         <input type="search" value={siteQuery} onChange={e=>{setSiteQuery(e.target.value);setSiteLimit(8);}}
           placeholder="배정된 현장 이름" className={control+' mt-1 font-normal'} />
       </label>
       {siteQuery&&<button type="button" className={secondary} onClick={()=>{setSiteQuery('');setSiteLimit(8);}}>현장 검색 지우기</button>}
     </div>}
     {Boolean(siteQuery)&&<p role="status" className="text-sm text-slate-700">
       검색 결과 {matchingSites.length}개 현장{site&&!matchingSites.some(s=>s.id===site.id)?' · 현재 현장은 변경되지 않았습니다.':''}
     </p>}
     <div className="flex min-w-0 flex-wrap gap-2">
       {matchingSites.slice(0,siteLimit).map(s=><button key={s.id} type="button" className={secondary+' max-w-full break-words '+(site?.id===s.id?'border-teal-700 bg-teal-50 ring-1 ring-inset ring-teal-700':'')}
         aria-pressed={site?.id===s.id} onClick={()=>void openSite(s)}>{s.name} · {roles[s.role]}</button>)}
     </div>
     {matchingSites.length===0&&<p className="rounded-xl bg-white p-3 text-sm">배정된 현장 중 검색어와 일치하는 곳이 없습니다.</p>}
     {matchingSites.length>siteLimit&&<button type="button" className={secondary} onClick={()=>setSiteLimit(n=>n+8)}>
       현장 더 보기 ({siteLimit}/{matchingSites.length})
     </button>}
   </fieldset>}
   {busy&&<p role="status" className="text-sm text-slate-700">{saving?'서버에 저장하는 중…':'서버 확인 중…'}</p>}
   {assignmentsRead&&!sites.length&&!error&&!busy&&<div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
     <h3 className="font-bold">운영 업무함은 열렸지만 내 배정이 없습니다</h3>
     <p>운영 관리자에게 이 계정의 현장과 역할 배정을 요청하세요.</p>
     <button type="button" className={secondary} disabled={offline} onClick={()=>setRetry(n=>n+1)}>배정 다시 확인</button>
   </div>}
   {sites.length>0&&!overviewOpen&&!site&&!siteReadFailure&&!error&&!busy&&<p className="text-sm text-slate-700">업무를 확인할 현장을 선택하세요.</p>}
   {error&&!action&&<div className="space-y-2"><p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-950">{error}</p>
     {sitesFailed&&!site&&<button type="button" disabled={busy} className={secondary} onClick={()=>setRetry(n=>n+1)}>현장 다시 불러오기</button>}</div>}
   {message&&<p role="status" className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm font-bold text-teal-950">{message}</p>}
   {overviewMode&&<section aria-label={overviewTitles[overviewMode]} className="space-y-3 rounded-2xl border border-teal-200 bg-white p-3 sm:p-4">
     <div className="flex flex-wrap items-start justify-between gap-2">
       <h3 tabIndex={-1} ref={overviewHeading} className="font-bold text-teal-950">{overviewTitles[overviewMode]}</h3>
       <button type="button" className={secondary} onClick={()=>{restoreOverviewFocus.current=overviewMode;closeOverview();}}>← 현장 선택으로</button>
     </div>
     <p className="text-sm text-slate-700">{overviewMode==='hq'
       ?'본사 관리자 역할로 배정받은 현장을 확인합니다. 집계는 현장별 최근 100건, 한국시간 기준이며 전체 이행률이 아닙니다.'
       :'경영진 역할로 배정받은 현장에서 본사가 반영한 최근 100건의 보고 당시 상태만 집계합니다. 현재 현장 상태나 전체 이행률은 아닙니다.'}</p>
     {overviewSites.length>SITE_OVERVIEW_LIMIT&&<p className="text-sm text-slate-700">목록 앞 {SITE_OVERVIEW_LIMIT}곳만 요약합니다. 나머지는 현장별로 열어 확인해 주세요.</p>}
     {overviewLoading?<p role="status">현장별 목록을 확인하는 중…</p>:<>
       {overviewStamp&&<p className="text-xs text-slate-700">조회 완료 {seoulTime(overviewStamp)} · 다시 조회하기 전까지 새 상태는 반영되지 않습니다.</p>}
       <button type="button" className={secondary} disabled={offline} onClick={()=>void showOverview(overviewMode)}>요약 다시 조회</button>
       <ul className="grid gap-3 sm:grid-cols-2">
         {overviewRows.slice().sort((a,b)=>Number(Boolean(b.metrics))-Number(Boolean(a.metrics))||
           b.sort[0]-a.sort[0]||b.sort[1]-a.sort[1]).map(row=><li key={row.site.id}
           className="min-w-0 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
           <section aria-label={row.site.name+(overviewMode==='hq'?' 업무 요약':' 보고 요약')}>
             <h4 className="mb-2 break-words font-bold">{row.site.name}</h4>
             {row.metrics?<div className="flex flex-wrap gap-2">
               {overviewMode==='executive'&&<p className="w-full text-sm text-slate-700">
                 {row.lastReported?'최근 보고 반영 '+seoulTime(row.lastReported):'반영된 보고 없음'}
               </p>}
               {row.metrics.map(({filter,label,count})=>{
                 const key=overviewMetricKey(row.site.id,filter);
                 return <button key={filter} type="button" className={secondary} disabled={offline}
                   ref={node=>{if(node)overviewButtons.current.set(key,node);else overviewButtons.current.delete(key);}}
                   onClick={()=>void openSite(row.site,filter)}>{label} {count}건</button>;
               })}
               {row.truncated&&<p className="w-full text-xs text-slate-700">이 현장은 최근 100건만 집계했습니다.</p>}
             </div>:<p className="text-sm font-semibold text-amber-950">조회 실패 · 건수를 확인하지 못했습니다.</p>}
           </section>
         </li>)}
       </ul>
     </>}
   </section>}
   {overviewOrigin&&assignmentsRead&&!overviewOpen&&!editing&&<button type="button" className={secondary}
     disabled={busy} onClick={returnToOverview}>← 이전 현장별 요약으로</button>}
   {siteReadFailure&&!overviewOpen&&<section aria-label="현장 업무 목록 조회 실패" className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
     <p role="alert" className="text-sm text-amber-950">
       <strong>{siteReadFailure.site.name} · </strong>
       {siteReadFailure.afterSave?'저장은 완료됐지만 업무 목록을 새로 불러오지 못했습니다.':'현장 업무 목록을 불러오지 못했습니다.'}
     </p>
     <p className="text-sm text-amber-950">다시 불러오면 같은 현장과 목록 조건을 유지합니다.</p>
     <button type="button" ref={siteRetryButton} className={secondary} disabled={busy||offline}
       onClick={retrySiteList}>같은 목록 다시 불러오기</button>
   </section>}
   {site&&!overviewOpen&&!siteReadFailure&&!siteReadPending&&<section aria-label="현장 업무" className="min-w-0 space-y-4">
     {editing&&<button type="button" className={secondary} disabled={busy} onClick={returnToList}>← 업무 목록으로</button>}
     <div>
       <h3 tabIndex={-1} ref={listHeading} className="break-words text-sm font-bold text-teal-900">{site.name} · {roles[site.role]}</h3>
       {!editing&&<p className="mt-1 text-sm text-slate-700">{lead[site.role]}</p>}
     </div>
     {!editing&&<div className="space-y-3">
       {!listReceipt && site.role!=='executive' && ranked[0] && needsAttention(site.role,ranked[0].state) &&
         <section aria-label="우선 확인" className="relative isolate overflow-hidden rounded-2xl bg-[#062635] p-5 text-white">
           <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-4 -z-10 w-48 opacity-60"><PsiOrb/></div>
           <p className="text-sm font-bold text-[#ffce90]">{statusLabel(ranked[0].state)}　/　{ranked[0].due_on}까지</p>
           <h4 className="my-3 max-w-[70%] break-words text-xl font-bold">{ranked[0].title}</h4>
           <button type="button" className="min-h-12 rounded-xl bg-[#70f5ce] px-5 font-bold text-[#092f3b]"
             disabled={busy||offline} onClick={()=>void openEntry(ranked[0])}>먼저 확인하기 →</button>
         </section>}
       {listReceipt&&<section aria-label="최근 증빙 저장 확인" className="space-y-2 rounded-2xl border border-teal-300 bg-teal-50 p-3 text-sm text-teal-950 sm:p-4">
         <div role="status">
           <p className="font-bold">서버 저장을 확인했습니다.</p>
           <p className="mt-1 break-words [overflow-wrap:anywhere]">{actions[listReceipt.action]} · {listReceipt.entry.title}</p>
           <p className="mt-1">저장 확인 시점: {statusLabel(listReceipt.entry.state)}
             {receiptNext?.role&&<> · 다음 담당 {roles[receiptNext.role]}</>}
           </p>
         </div>
         <button type="button" className={secondary} disabled={busy||offline} ref={trackButton('receipt:'+listReceipt.entry.id)}
           onClick={()=>void openEntry(listReceipt.entry,'receipt:'+listReceipt.entry.id)}>방금 저장한 기록 다시 열기</button>
       </section>}
       <div className="flex flex-wrap gap-2">
         {role==='field'&&<button type="button" disabled={busy} className={button+' flex-1 sm:flex-none'} ref={trackButton('fresh')} onClick={startFresh}>새 증빙 제출</button>}
         <button type="button" disabled={busy||offline} onClick={()=>void openSite(site)} className={secondary}>목록 새로고침</button>
       </div>
       {role==='executive'&&<p className="text-sm text-slate-700">본사가 보고에 반영한 항목의 보고 당시 상태입니다. 현재 현장 상태나 전체 이행률을 뜻하지 않습니다.</p>}
       {(reports.length>100||entries.length>100)&&<p className="text-sm text-slate-700">최근 100건 기준으로 검색하고 집계합니다.</p>}
       {showFilters}
       {role!=='executive'&&<p className="text-xs leading-relaxed text-slate-700">기한 집계는 한국시간 기준입니다. ‘7일 내 기한’은 오늘을 포함하며, 재점검 확인 건은 기한 집계에서 제외합니다.</p>}
       {role==='executive'?(!visibleReports.length?<p className="rounded-xl bg-white p-4 text-sm">보고에 반영된 결과가 없습니다.</p>:
         !filteredReports.length?<p className="rounded-xl bg-white p-4 text-sm">선택한 조건에 맞는 보고가 없습니다.</p>:
         <ul className="grid gap-2 sm:grid-cols-2">{filteredReports.map((r,index)=><li key={r.reported_at+index} className="min-w-0 space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
           <p className="font-bold">{categoryLabel(r.category)}</p>{chips(r)}
           <p className="text-slate-700">기한 {r.due_on} · 반영 {seoulTime(r.reported_at)}</p>
         </li>)}</ul>):<>
         {visibleEntries.length>0&&<div className="space-y-2">
           <label className="block text-sm font-semibold">업무 찾기
             <input className={control+' mt-1 font-normal'} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="제목 또는 업무 종류" />
           </label>
           <div className="flex flex-wrap items-center justify-between gap-2">
             <p role="status" className="text-sm text-slate-700">조건에 맞는 업무 {ranked.length}건</p>
             {(query||filter!=='all')&&<button type="button" disabled={busy} className={secondary} onClick={()=>{setQuery('');setFilter('all');}}>검색·필터 초기화</button>}
           </div>
         </div>}
         {!visibleEntries.length?<p className="rounded-xl bg-white p-4 text-sm">아직 접수된 증빙이 없습니다.</p>:ranked.length===0?
           <p className="rounded-xl bg-white p-4 text-sm">조건에 맞는 업무가 없습니다. 검색어나 필터를 바꿔 보세요.</p>:
           <ul className="grid gap-2 sm:grid-cols-2" aria-label="증빙 업무 목록">{ranked.map(item=><li key={item.id} className="min-w-0">
             <button type="button" disabled={busy||offline} ref={trackButton(item.id)} onClick={()=>void openEntry(item)} className="flex h-full min-h-12 w-full items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 disabled:opacity-60 sm:p-4">
               <span className="min-w-0 space-y-2"><span className="block break-words font-bold [overflow-wrap:anywhere]">{item.title}</span>
               {chips(item)}<span className="block text-sm text-slate-700">{categoryLabel(item.category)} · 기한 {item.due_on}</span></span>
               <span aria-hidden="true" className="text-lg font-bold text-teal-800">›</span>
             </button>
           </li>)}</ul>}
       </>}
     </div>}
     {editing&&<h4 tabIndex={-1} ref={viewHeading} className="break-words text-xl font-bold [overflow-wrap:anywhere]">{fresh?'새 증빙 제출':detail?.title}</h4>}
     {detail&&<div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
       {chips(detail)}
       <p className="text-sm text-slate-700">{categoryLabel(detail.category)} · 조치 기한 {detail.due_on}</p>
       {handoffNext&&<section aria-label="처리 현황과 다음 담당" className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
         <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
           <span>{handoffNext.role?'다음 처리 · '+roles[handoffNext.role]:'재점검 결과'}</span>
           {handoffNext.role===role&&<span className="rounded-md bg-teal-100 px-2 py-1 text-teal-950">내 역할에서 처리</span>}
         </p>
         <h5 className="font-bold text-slate-900">{handoffNext.label}</h5>
         <p className="leading-relaxed text-slate-700">{handoffNext.description}</p>
       </section>}
       {requestedFix&&<section aria-label="본사 보완 요청" className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-amber-950 sm:p-4">
         <h5 className="font-bold">본사가 요청한 보완사항</h5>
         <p className="text-xs">요청 {seoulTime(requestedFix.recorded_at)}</p>
         <button type="button" disabled={busy||!canChangeAction} aria-pressed={action==='resubmit'} aria-describedby={returnReasonId}
           className={button+' w-full sm:w-auto'} onClick={()=>selectAction('resubmit')}>보완본 제출</button>
         <p id={returnReasonId} className="whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere]">{requestedFix.note}</p>
         {previousStep?.state==='recheck_pending'&&<p className="text-sm">보완본을 올리면 본사 재점검 확인 단계로 돌아갑니다.</p>}
       </section>}
       {recheckCorrection&&recheckResubmission&&<section aria-labelledby={reviewContextHeadingId} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:p-4">
         <h5 id={reviewContextHeadingId} className="text-sm font-bold text-amber-950">재점검 보완 내용 비교</h5>
         <dl className="grid gap-2 sm:grid-cols-2">
           {([{label:'본사가 요청한 내용',event:recheckCorrection},{label:'현장이 제출한 답변',event:recheckResubmission}]).map(({label,event})=>
             <div key={label} className="min-w-0 rounded-lg border border-amber-100 bg-white p-3">
               <dt className="text-xs font-bold text-slate-700">{label} · {seoulTime(event.recorded_at)}</dt>
               <dd className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-900 [overflow-wrap:anywhere]">{event.note}</dd>
             </div>)}
         </dl>
       </section>}
       {newestEvidence&&<section aria-label="본사 검토용 최근 원본" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3 text-sm text-teal-950">
         <div className="min-w-0"><h5 className="font-bold">가장 최근에 제출된 원본</h5>
           <p>{actions[newestEvidence.action]} · {seoulTime(newestEvidence.recorded_at)}</p></div>
         <button type="button" disabled={busy||offline} className={secondary} onClick={()=>void download(newestEvidence.revision)}>최근 첨부 원본 내려받기</button>
       </section>}
       {reviewActions.length>0&&!requestedFix&&<div className="flex flex-wrap gap-2" role="group" aria-label="이 기록에서 할 수 있는 일">
         {reviewActions.map(a=><button key={a} type="button" disabled={busy||!canChangeAction} aria-pressed={action===a}
           className={secondary+(action===a?' border-teal-700 bg-teal-50 ring-1 ring-inset ring-teal-700':'')}
           onClick={()=>selectAction(a)}>{actions[a]}</button>)}
       </div>}
       {role==='field'&&!requestedFix&&reviewActions.length===0&&
         <p className="text-sm text-slate-700">현재 현장 관리자가 추가로 제출할 항목은 없습니다.</p>}
       {role==='hq'&&<section aria-labelledby={reportStatusHeadingId} className={'space-y-3 rounded-xl border p-3 sm:p-4 '+(reportResult==='changed'?'border-amber-300 bg-amber-50':'border-slate-200 bg-slate-50')}>
         <div className="flex flex-wrap items-center justify-between gap-2">
           <h5 id={reportStatusHeadingId} className="font-bold text-slate-900">최근 경영진 보고</h5>
           <span className={'rounded-md px-2 py-1 text-xs font-semibold '+(reportResult==='changed'?'bg-amber-200 text-amber-950':'bg-white text-slate-800')}>{reportStatus}</span>
         </div>
         <dl className="grid gap-2 text-sm sm:grid-cols-2">
           <div className="rounded-lg bg-white p-3"><dt className="text-slate-700">현재 업무 상태</dt>
             <dd className="mt-1 font-semibold text-slate-900">{statusLabel(detail.state)}</dd></div>
           <div className="rounded-lg bg-white p-3"><dt className="text-slate-700">마지막 보고 상태</dt>
             <dd className="mt-1 font-semibold text-slate-900">{latestPublished?statusLabel(latestPublished.state):reportResult==='unpublished'?'보고 없음':'확인 불가'}</dd>
             {latestPublished&&<dd className="mt-1 text-xs text-slate-600">{seoulTime(latestPublished.recorded_at)}</dd>}</div>
         </dl>
         {reportResult==='changed'&&<p className="text-sm text-amber-950">현재 상태를 반영하기 전까지 경영진 결과에는 마지막 보고 상태가 표시됩니다.</p>}
         <button type="button" disabled={busy||!canChangeAction} aria-pressed={action==='report'}
           className={secondary+(action==='report'?' border-teal-700 bg-teal-50 ring-1 ring-inset ring-teal-700':'')}
           onClick={()=>selectAction('report')}>{actions.report}</button>
       </section>}
     </div>}
    {recovery&&<div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      <div role="status">
        <p className="font-bold">{recovery.kind==='conflict'?'기록이 변경됐습니다':'저장 결과를 확인하지 못했습니다'}</p>
        <p className="mt-1">작성한 내용과 첨부는 이 화면에 남아 있습니다. {recovery.latest===undefined?'다시 저장하기 전에 최신 이력을 확인하세요.':'아래 처리 이력에서 최신 기록을 확인하세요.'}</p>
        {recovery.latest!==undefined&&!canResume&&<p className="mt-1 font-semibold">
          {recovery.kind==='uncertain'?'다른 변경이 있어 같은 요청을 다시 보내지 않습니다. 최신 이력에서 반영 여부를 확인하세요.':'기존 작업을 그대로 저장할 수 없습니다. 현재 상태에서 가능한 작업을 선택하세요.'}
        </p>}
      </div>
      <button type="button" disabled={busy||offline} className={secondary} onClick={()=>void refreshDetail()}>최신 이력 확인</button>
      {canResume&&<button type="button" disabled={busy} className={secondary+' ml-2'} onClick={()=>{setRecovery(null);setError('');}}>확인했고 작성 이어가기</button>}
    </div>}
    {retryNew&&<p role="status" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
      새 증빙의 저장 응답을 받지 못했습니다. 같은 내용으로 다시 확인하면 이미 접수된 건은 중복 등록하지 않습니다.
    </p>}
    {action&&(fresh||detail)&&<form onSubmit={save} className="space-y-3 rounded-2xl border border-teal-300 bg-teal-50/50 p-3 sm:p-4">
      <fieldset disabled={busy||retryNew||Boolean(recovery)} className="space-y-3">
      <legend tabIndex={-1} ref={formHeading} className="font-bold">{actions[action]}</legend>
      {action==='report'&&detail&&site.role==='hq'&&<section aria-label="경영진 공개 미리보기" className="space-y-3 rounded-2xl border border-teal-200 bg-white p-3 sm:p-4">
        <h5 className="font-bold text-teal-950">경영진 공개 미리보기</h5>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div><dt className="text-slate-600">업무 종류</dt><dd className="font-semibold">{categoryLabel(detail.category)}</dd></div>
          <div><dt className="text-slate-600">보고 당시 상태</dt><dd className="font-semibold">{statusLabel(detail.state)}</dd></div>
          <div><dt className="text-slate-600">우선도</dt><dd className="font-semibold">{detail.priority==='high'?'고위험':'일반'}</dd></div>
          <div><dt className="text-slate-600">조치 기한</dt><dd className="font-semibold">{detail.due_on}</dd></div>
        </dl>
        <p className="text-sm text-slate-700">위 항목과 반영 시각만 경영진 결과표에 표시됩니다. 제목, 사진·파일, 작성자, 내부 메모는 표시되지 않으며 이메일을 보내지 않습니다.</p>
        {latestPublished?.state===detail.state&&<p className="text-sm text-amber-950">이전 보고와 상태가 같습니다. 다시 반영하면 보고 시각이 갱신됩니다.</p>}
        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-teal-300 bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-950">
          <input type="checkbox" required checked={reportReviewed} onChange={e=>setReportReview(e.target.checked?reportVersion:null)} className="h-5 w-5 shrink-0 accent-teal-800" />
          이 내용이 경영진에게 표시되는 것을 확인했습니다
        </label>
      </section>}
      {fresh&&<><label className="block">업무 제목<input required minLength={2} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} className={control}/></label>
      <label className="block">업무 종류<select value={category} onChange={e=>setCategory(e.target.value)} className={control}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label className="block">우선도<select value={priority} onChange={e=>setPriority(e.target.value)} className={control}><option value="normal">일반</option><option value="high">고위험</option></select></label>
      <label className="block">조치 기한<input type="date" required min="2000-01-01" max="2100-12-31" value={dueOn} onChange={e=>setDueOn(e.target.value)} className={control}/></label></>}
      {action==='resubmit'&&requestedFix&&<p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-950">보완본과 새 설명을 추가합니다. 최초 제출 원본은 이력에 보존됩니다.</p>}
      <label className="block">내용 또는 확인 근거<textarea aria-describedby={noteGuideId} required minLength={2} maxLength={1500} value={note} onChange={e=>setNote(e.target.value)} className={control}/></label>
      <p id={noteGuideId} className="text-sm text-slate-700">{noteGuides[action]}</p>
      {['submit','resubmit','submit_recheck'].includes(action)&&<PsiEvidenceOriginalField key={action} file={file} inputClass={control}
        onSelect={(next,errorMessage)=>{setFile(next);setError(errorMessage||'');}}/>}
      </fieldset>
      {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-950">{error}</p>}
      <button className={button+' w-full sm:w-auto'} disabled={busy||offline||Boolean(recovery)||(action==='report'&&!reportReviewed)}>{saving?'저장 확인 중…':retryNew?'같은 증빙으로 다시 확인':action==='report'?'보고 반영 확정':actions[action]+' 저장'}</button>
      {dirty&&<p className="text-xs text-slate-600">저장 전 입력은 이 화면에만 남습니다. 새로고침이나 로그아웃 후에는 복원되지 않습니다.</p>}
    </form>}

     {detail&&<section aria-label="처리 이력" className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
       <h5 className="font-bold">처리 이력 <span className="text-sm font-normal text-slate-600">최근 순</span></h5>
       {detail.revision>history.length&&<p className="mt-1 text-xs text-slate-700">이 화면에 불러온 최근 이력 {history.length}건에서 찾습니다.</p>}
       <div role="group" aria-label="이력 유형 선택" className="mt-2 flex flex-wrap gap-2">
         {historyFilters.map(({id,label})=><button key={id} type="button" disabled={busy} aria-pressed={historyFilter===id}
           className={secondary+(historyFilter===id?' border-teal-700 bg-teal-50 ring-1 ring-inset ring-teal-700':'')}
           onClick={()=>setHistoryFilter(id)}>{label} {history.filter(item=>historyMatches(item,id)).length}건</button>)}
       </div>
       {visibleHistory.length===0?<p className="mt-3 text-sm text-slate-700">이 유형의 이력이 아직 없습니다.</p>:<ol className="mt-2 divide-y">{visibleHistory.map(item=><li key={item.revision} className="break-words py-3 text-sm">
         <p><b>{actions[item.action]}</b> · {seoulTime(item.recorded_at)}</p>
         <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.note}</p>
         {item.media&&<button type="button" disabled={busy||offline} className="min-h-11 font-semibold text-teal-900 underline" onClick={()=>void download(item.revision)}>원본 {item.revision} 내려받기</button>}
       </li>)}</ol>}
     </section>}
   </section>}
   </>}
   <p className="text-xs leading-relaxed text-slate-600">증빙 첨부나 본사 확인만으로 법정 의무 이행 또는 현장 안전 여부를 확정하지 않습니다. 원본은 회사 보안 절차에 따라 내려받아 주세요.</p>
   </div>
 </section>;
};

export default TenantRoleHandoffPanel;
