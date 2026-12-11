import React,{useEffect,useRef,useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
import {parseQuizMetric,metricReasons,type QuizMetric} from '../utils/quizComprehensionMetric';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fmt=(v:string)=>new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
const number=(v:number)=>v.toLocaleString('ko-KR');
const percent=(v:number)=>v.toFixed(1)+'%';
const input='mt-1 block min-h-11 w-full min-w-0 rounded border p-2';
export default function QuizComprehensionPanel({sites,request,onAccessLost}:{sites:{id:string;name:string;active:boolean}[];request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void}){
 const [site,setSite]=useState(''),[release,setRelease]=useState(''),[metric,setMetric]=useState<QuizMetric|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0),ctrl=useRef<AbortController|null>(null);
 const valid=sites.some(s=>s.active&&s.id===site)&&uuid.test(release.trim());
 const invalidate=()=>{generation.current++;ctrl.current?.abort();ctrl.current=null;setMetric(null);setBusy(false);setError('');};
 useEffect(()=>()=>{generation.current++;ctrl.current?.abort();},[]);
 useEffect(()=>{if(!valid){generation.current++;ctrl.current?.abort();ctrl.current=null;setMetric(null);setBusy(false);}},[valid]);
 // Read-only snapshot; hide on offline, page background, or expiration. No cached score or automatic polling.
 useEffect(()=>{
  const clear=()=>invalidate();const hidden=()=>{if(document.visibilityState!=='visible')clear();};
  window.addEventListener('offline',clear);document.addEventListener('visibilitychange',hidden);
  const timer=metric?window.setTimeout(clear,60000):undefined;
  return()=>{window.removeEventListener('offline',clear);document.removeEventListener('visibilitychange',hidden);if(timer!==undefined)window.clearTimeout(timer);};
 },[metric]);
 const load=async()=>{
  if(!valid||busy)return;invalidate();if(!navigator.onLine){setError('오프라인 · 서버 자료를 다시 확인하세요.');return;}
  const ticket=++generation.current,c=new AbortController();ctrl.current=c;setBusy(true);const timer=window.setTimeout(()=>c.abort(),20000);
  const releaseId=release.trim().toLowerCase();
  try{
   const r=await request({resource:'quiz-comprehension',method:'GET',query:{site,releaseId},signal:c.signal});
   if(ticket!==generation.current)return;if(c.signal.aborted)throw Error('조회 시간이 초과되었습니다.');
   if(!navigator.onLine||document.visibilityState!=='visible')return;
   setMetric(parseQuizMetric(r.result,site,releaseId));
  }catch(e){if(ticket===generation.current){setMetric(null);setError(e instanceof Error?e.message:'서버 집계 미확인');if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){setSite('');setRelease('');if(e.status===401)onAccessLost(e);}}}
  finally{window.clearTimeout(timer);if(ticket===generation.current){setBusy(false);ctrl.current=null;}}
 };
 return <details className="space-y-3 rounded-lg border p-3" onToggle={e=>{if(!e.currentTarget.open)invalidate();}}><summary className="cursor-pointer font-bold">교육이해도 · 본사 증거 기반 집계</summary>
  <p className="text-sm">종료된 교육 배포의 집계만 확인합니다. 교육이수율, 현장 안전 수준 또는 개인 능력을 의미하지 않습니다.</p>
  <div className="grid gap-2 sm:grid-cols-2">
   <label className="block min-w-0 text-sm">현장<select aria-label="교육이해도 현장" className={input} value={site} onChange={e=>{invalidate();setSite(e.target.value);}}><option value="">현장 선택</option>{sites.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <label className="block min-w-0 text-sm">교육 배포 UUID<input aria-label="교육이해도 배포 UUID" className={input} value={release} maxLength={36} onChange={e=>{invalidate();setRelease(e.target.value);}}/></label>
  </div>
  <button type="button" disabled={!valid||busy} className="min-h-12 w-full rounded bg-indigo-700 p-3 text-white font-bold disabled:opacity-50" onClick={()=>void load()}>{busy?'서버 집계 확인 중…':'교육이해도 조회'}</button>
  {error&&<p role="alert" className="break-words text-sm text-red-700">{error}</p>}
  {metric&&<section data-testid="quiz-metric-result" className="space-y-3 rounded border p-3" aria-live="polite">
   {metric.state==='available'?<>
    <div className="grid gap-2 sm:grid-cols-2">
     <div className="rounded border p-3"><p className="text-sm font-bold">교육이해도</p><p data-testid="quiz-comprehension-percent" className="text-3xl font-bold tabular-nums">{percent(metric.comprehensionPercent)}</p><p className="text-xs">정답 {number(metric.correctCount)} / 유효 문항 {number(metric.questionCount)}개</p><meter aria-label="교육이해도" className="mt-2 w-full" min={0} max={100} value={metric.comprehensionPercent}/></div>
     <div className="rounded border p-3"><p className="text-sm font-bold">평가 응답률</p><p data-testid="quiz-coverage-percent" className="text-3xl font-bold tabular-nums">{percent(metric.coveragePercent)}</p><p className="text-xs">응답 {number(metric.responseCount)} / 확정 대상 {number(metric.targetCount)}명</p><meter aria-label="평가 응답률" className="mt-2 w-full" min={0} max={100} value={metric.coveragePercent}/></div>
    </div>
    <div className="rounded border p-3"><p className="text-sm font-bold">유효 응답 결측</p><p className="text-xl font-bold tabular-nums">{number(metric.missingCount)}명</p><p className="text-xs">미응답 또는 해당 승인 버전의 유효 응답 없음. 0점으로 처리하지 않습니다.</p></div>
    <details><summary className="min-h-11 cursor-pointer text-sm">산정 근거 및 버전</summary><p className="break-all text-xs">문항 버전: {metric.quizId}</p><p className="break-all text-xs">원문 SHA-256: {metric.sourceHash}</p></details>
   </>:<div className="rounded border p-3"><p className="text-xl font-bold">N/A · 산정 불가</p><p className="mt-1 text-sm">{metricReasons[metric.state]}</p><p className="mt-1 text-xs">개인정보 보호와 자료 검증을 위해 분자·분모 및 점수를 표시하지 않습니다. 0점이 아닙니다.</p></div>}
   <div className="space-y-1 text-xs"><p>교육 종료: {fmt(metric.closedAt)} KST</p><p>조회 기준: {fmt(metric.asOf)} KST · 60초 후 다시 조회</p><p>정의: {metric.definitionVersion} · 개발 후보</p></div>
  </section>}
  {!metric&&!busy&&!error&&<p className="text-sm">현장과 교육 배포를 선택하고 조회하세요.</p>}
  <p className="text-xs">개인 점수·순위·공종 및 언어별 세분화는 제공하지 않습니다. 다른 배포와 단순 합산하거나 인사평가에 활용하지 않습니다.</p>
 </details>;
}
