import React,{useEffect,useRef,useState} from 'react';
import ScenarioDeploymentReviewPanel from './ScenarioDeploymentReviewPanel';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
import {deploymentId,deploymentDimensions,deploymentLanguages,deploymentLanguageNames,parseKstInput,parseDeploymentList,parseDeploymentCandidate,type DeploymentCandidate,type DeploymentList,type DeploymentLanguage,type DeploymentScope,type DeploymentInput} from '../utils/scenarioDeploymentCandidate';
import type {ScenarioDimension} from '../utils/safetyScenarioRubric';
const field='mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-slate-400 p-2';
const button='min-h-11 w-full rounded-lg border px-3 py-2 text-sm font-bold disabled:opacity-50';
const fmt=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
type Props={key?:string;canReconcile?:boolean;userId?:string;tenantId?:string;sites:{id:string;name:string;active:boolean}[];request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void};
export default function ScenarioDeploymentCandidatePanel({sites,request,onAccessLost,userId,tenantId,canReconcile=false}:Props){
 const [site,setSite]=useState(''),[release,setRelease]=useState(''),[list,setList]=useState<DeploymentList|null>(null),[dimension,setDimension]=useState<ScenarioDimension>('hazard-awareness'),[scenario,setScenario]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[languages,setLanguages]=useState<DeploymentLanguage[]>(['ko']),[result,setResult]=useState<DeploymentCandidate|null>(null),[busy,setBusy]=useState<'list'|'check'|null>(null),[error,setError]=useState('');
 const [expanded,setExpanded]=useState(false);
 const generation=useRef(0),controller=useRef<AbortController|null>(null),panel=useRef<HTMLDetailsElement|null>(null);
 const valid=sites.some(x=>x.active&&x.id===site)&&deploymentId(release.trim()),releaseId=release.trim().toLowerCase();
 const clear=(all=false)=>{generation.current++;controller.current?.abort();controller.current=null;setResult(null);setBusy(null);setError('');if(all){setList(null);setScenario('');}};
 useEffect(()=>()=>{generation.current++;controller.current?.abort();},[]);
 // Scope invalidation must not erase the explicit access-denied message.
 useEffect(()=>{if(!valid){generation.current++;controller.current?.abort();controller.current=null;setResult(null);setList(null);setScenario('');setBusy(null);}},[valid]);
 useEffect(()=>{
  const offline=()=>clear(true),hidden=()=>{if(document.visibilityState!=='visible')clear(true);};
  window.addEventListener('offline',offline);document.addEventListener('visibilitychange',hidden);
  const timer=result?window.setTimeout(()=>clear(true),Math.max(0,Math.min(60000,Date.parse(result.checkedAt)+60000-Date.now(),Date.parse(result.startsAt)-Date.now()))):undefined;
  return()=>{window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',hidden);if(timer!==undefined)window.clearTimeout(timer);};
 },[result]);
 const row=list?.rows.find(x=>x.id===scenario&&x.dimension===dimension);
 const startsAt=parseKstInput(start),endsAt=parseKstInput(end),windowOk=!!(list&&startsAt&&endsAt&&Date.parse(startsAt)>Date.now()&&Date.parse(endsAt)>Date.parse(startsAt)&&Date.parse(endsAt)-Date.parse(startsAt)<=7*86400000&&Date.parse(endsAt)<=Date.parse(list.expiresAt));
 const canCheck=valid&&!!row&&windowOk&&!busy;
 const run=async(kind:'list'|'check',fn:(signal:AbortSignal,ticket:number)=>Promise<void>)=>{
  if(!valid||busy||controller.current)return;clear(kind==='list');
  if(!navigator.onLine||document.visibilityState!=='visible'){setError('오프라인 또는 화면 비활성 · 다시 조회하세요.');return;}
  const ticket=++generation.current,c=new AbortController();controller.current=c;setBusy(kind);
  const timer=window.setTimeout(()=>c.abort(),20000);
  try{await fn(c.signal,ticket);}
  catch(e){if(ticket===generation.current){setResult(null);setError(c.signal.aborted?'조회 시간 초과 · 다시 확인하세요.':e instanceof Error?e.message:'서버 검증 미확인');if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){clear(true);setSite('');setRelease('');setStart('');setEnd('');setLanguages(['ko']);setError('접근권한을 다시 확인하세요.');if(e.status===401)onAccessLost(e);}}}
  finally{window.clearTimeout(timer);if(ticket===generation.current){controller.current=null;setBusy(null);}}
 };
 const usable=(ticket:number,signal:AbortSignal)=>{if(ticket!==generation.current||!panel.current?.open||!navigator.onLine||document.visibilityState!=='visible')return false;if(signal.aborted)throw Error('조회 시간 초과');return true;};
 const load=()=>void run('list',async(signal,ticket)=>{
  const r=await request({resource:'safety-scenarios',method:'GET',query:{site,releaseId},signal});
  if(!usable(ticket,signal))return;
  const d=parseDeploymentList(r.result,site,releaseId);
  if(!d)throw Error('교육 배포 또는 승인 기준 목록 미확인');
  setList(d);
 });
 const check=()=>{if(!canCheck||!list||!row||!startsAt||!endsAt)return;const scope:DeploymentScope={site,releaseId,scenarioId:row.id,dimension,sourceHash:list.sourceHash,rubricHash:row.rubricHash},body:DeploymentInput={startsAt,endsAt,languages:deploymentLanguages.filter(x=>languages.includes(x))};void run('check',async(signal,ticket)=>{
  const r=await request({resource:'scenario-deployment-candidate',method:'POST',query:scope,body,signal});
  if(!usable(ticket,signal))return;
  const d=parseDeploymentCandidate(r.result,scope,body);
  const receivedAt=Date.now();
  if(!d||Date.parse(d.startsAt)<=receivedAt||Date.parse(d.checkedAt)<receivedAt-60000||Date.parse(d.checkedAt)>receivedAt+5000)throw Error('배포 후보 범위·기간·버전 확인 불일치');
  setResult(d);
 });};
 return <details ref={panel} className="min-w-0 space-y-3 rounded-lg border p-3" onToggle={e=>{setExpanded(e.currentTarget.open);if(!e.currentTarget.open)clear(true);}}>
  <summary className="cursor-pointer font-bold">다국어 평가 배포 사전점검</summary>
  <div className="space-y-1 rounded-lg border p-3"><p className="font-bold">사전점검 전용 · 실제 배포 비활성</p><p className="text-xs">기존 교육 대상 전체 및 독립 검수된 기준·언어 버전을 확인합니다. 배포 기록 생성, 근로자 알림, 응답 및 점수 산정은 하지 않습니다.</p></div>
  <div className="grid min-w-0 gap-2 sm:grid-cols-2">
   <label className="block min-w-0 text-sm">현장<select aria-label="평가 배포 현장" className={field} value={site} onChange={e=>{clear(true);setSite(e.target.value);}}><option value="">현장 선택</option>{sites.filter(x=>x.active).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label className="block min-w-0 text-sm">교육 배포 UUID<input aria-label="평가 배포 교육 UUID" className={field} value={release} maxLength={36} onChange={e=>{clear(true);setRelease(e.target.value);}}/></label>
  </div>
  <button type="button" className={button} disabled={!valid||!!busy} onClick={load}>{busy==='list'?'승인 기준 조회 중…':'배포 후보 승인 기준 조회'}</button>
  {list&&<>
   <p className="text-xs">교육 유효기간: {fmt(list.expiresAt)} KST · 현재 조회된 승인 후보만 선택 가능</p>
   <div className="grid min-w-0 gap-2 sm:grid-cols-2">
    <label className="block min-w-0 text-sm">평가 지표<select aria-label="평가 배포 지표" className={field} value={dimension} onChange={e=>{clear();setDimension(e.target.value as ScenarioDimension);setScenario('');}}>{Object.entries(deploymentDimensions).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label className="block min-w-0 text-sm">승인 평가 기준<select aria-label="평가 배포 승인 기준" className={field} value={scenario} onChange={e=>{clear();setScenario(e.target.value);}}><option value="">승인 기준 선택</option>{list.rows.filter(x=>x.dimension===dimension).map(x=><option key={x.id} value={x.id}>{x.id}</option>)}</select></label>
   </div>
   {!list.rows.some(x=>x.dimension===dimension)&&<p className="text-sm">해당 지표의 현재 승인 기준 없음 · 배포 후보 검증 불가</p>}
   {row&&<p className="break-all text-xs">선택 기준 SHA-256: {row.rubricHash}</p>}
   <fieldset className="min-w-0 rounded-lg border p-3"><legend className="px-1 text-sm font-bold">예정 평가기간 (한국 표준시 KST)</legend>
    <div className="grid min-w-0 gap-2 sm:grid-cols-2">
     <label className="block min-w-0 text-sm">시작<input type="datetime-local" aria-label="평가 배포 시작 KST" className={field} value={start} onChange={e=>{clear();setStart(e.target.value);}}/></label>
     <label className="block min-w-0 text-sm">종료<input type="datetime-local" aria-label="평가 배포 종료 KST" className={field} value={end} onChange={e=>{clear();setEnd(e.target.value);}}/></label>
    </div><p className="mt-2 text-xs">미래 시작 · 최대 7일 · 기존 교육 만료일 및 검수 자격 유효기간 이내</p>
    {(start||end)&&!windowOk&&<p className="mt-1 text-xs font-bold">예정 기간을 확인하세요.</p>}
   </fieldset>
   <fieldset className="min-w-0 rounded-lg border p-3"><legend className="px-1 text-sm font-bold">필요 언어 · {languages.length}종</legend>
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">{deploymentLanguages.map(x=><label key={x} className="flex min-h-11 min-w-0 items-center gap-2 text-sm"><input type="checkbox" aria-label={'평가 배포 언어 '+deploymentLanguageNames[x]} checked={languages.includes(x)} disabled={x==='ko'} onChange={e=>{clear();setLanguages(old=>e.target.checked?[...old,x]:old.filter(v=>v!==x));}}/>{deploymentLanguageNames[x]}{x==='ko'?' (필수)':''}</label>)}</div>
    <p className="mt-2 text-xs">근로자의 실제 이해 가능 언어를 확인해 선택하세요. 국적 추론이나 전체 모국어 충족을 보증하지 않습니다.</p>
   </fieldset>
   <button type="button" className="min-h-12 w-full rounded-lg bg-indigo-700 p-3 font-bold text-white disabled:opacity-50" disabled={!canCheck} onClick={check}>{busy==='check'?'서버 사전점검 중…':'평가 배포 사전점검 실행'}</button>
  </>}
  {error&&<p role="alert" className="break-words text-sm text-red-700">{error}</p>}
  {result&&<section data-testid="scenario-deployment-candidate-result" className="min-w-0 space-y-3 rounded-lg border p-3" aria-live="polite">
   <p className="font-bold">사전점검 통과 · 실제 배포 미실시</p>
   <div className="grid grid-cols-2 gap-2"><div className="rounded border p-2"><p className="text-xs">검증 대상</p><p className="text-2xl font-bold tabular-nums">{result.targetCount.toLocaleString('ko-KR')}명</p></div><div className="rounded border p-2"><p className="text-xs">검증 언어</p><p className="text-2xl font-bold tabular-nums">{result.pins.length}종</p></div></div>
   <p className="text-sm">{fmt(result.startsAt)} ~ {fmt(result.endsAt)} KST</p><p className="text-xs">검증 시각: {fmt(result.checkedAt)} KST · 최대 60초 표시 · 실제 승인 아님</p>
   <div className="space-y-2">{result.pins.map(pin=><details key={pin.language} className="min-w-0 rounded border p-2"><summary className="min-h-11 cursor-pointer text-sm font-bold">{deploymentLanguageNames[pin.language]} · 검증된 버전</summary>{pin.language==='ko'?<p className="break-all text-xs">평가 기준 UUID: {result.scenarioId}</p>:<><p className="break-all text-xs">평가 번역 UUID: {pin.localizationId}</p><p className="break-all text-xs">평가 번역 SHA-256: {pin.localizedHash}</p><p className="break-all text-xs">교육 번역 UUID: {pin.translationId}</p><p className="break-all text-xs">교육 번역 SHA-256: {pin.translationHash}</p></>}</details>)}</div>
   <details className="min-w-0 rounded border p-2"><summary className="min-h-11 cursor-pointer text-sm font-bold">검증 범위 및 원본 고정 정보</summary><p className="break-all text-xs">현장: {result.site}</p><p className="break-all text-xs">교육 배포: {result.releaseId}</p><p className="break-all text-xs">교육 원문 SHA-256: {result.sourceHash}</p><p className="break-all text-xs">평가 기준 SHA-256: {result.rubricHash}</p><p className="break-all text-xs">대상자 집합 SHA-256: {result.cohortHash}</p></details>
   <p className="text-xs">조회 시점의 검증 결과이며 영속 저장하지 않습니다. 이후 실제 배포 전 독립 승인과 재검증이 필요합니다.</p>
  </section>}
  {expanded&&valid&&userId&&tenantId&&<ScenarioDeploymentReviewPanel key={tenantId+':'+userId+':'+site+':'+releaseId} site={site} releaseId={releaseId} tenantId={tenantId} userId={userId} candidate={result} canReconcile={canReconcile} onInvalidateCandidate={()=>clear(true)} request={request} onAccessLost={onAccessLost}/>}
 </details>;
}
