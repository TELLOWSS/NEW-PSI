import React,{useEffect,useRef,useState} from 'react';
import PsiMeasurementReadiness from './PsiMeasurementReadiness';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Site={tenant_id:string;site_id:string;tenant_name:string;site_name:string;review_state:'review_candidate'|'no_candidate'};
type Snapshot={asOf:string;rows:Site[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseReviewOverview(d:any,audience:'hq'|'executive',allowed:ReadonlySet<string>):Snapshot{
 const bad=()=>{throw Error('배정 현장 또는 집계 범위를 확인할 수 없습니다.');};
 if(d?.audience!==audience||d.definitionVersion!=='quiz-review-v1-pilot'||typeof d.asOf!=='string'||!Number.isFinite(Date.parse(d.asOf))||!Array.isArray(d.rows)||d.rows.length>200)return bad();
 const seen=new Set<string>();
 const rows=d.rows.map((r:any)=>{
  const k=r?.tenant_id+':'+r?.site_id;
  if(!uuid.test(r?.tenant_id)||!uuid.test(r?.site_id)||!allowed.has(k)||seen.has(k)||typeof r.tenant_name!=='string'||!r.tenant_name.trim()||r.tenant_name.length>200||typeof r.site_name!=='string'||!r.site_name.trim()||r.site_name.length>200||!['review_candidate','no_candidate'].includes(r.review_state))return bad();
  seen.add(k);return {tenant_id:r.tenant_id,site_id:r.site_id,tenant_name:r.tenant_name,site_name:r.site_name,review_state:r.review_state} as Site;
 });
 return {asOf:d.asOf,rows};
}
export default function QuizReviewOverview({audience,sites,request,onAccessLost}:{key?:string;audience:'hq'|'executive';sites:readonly {tenant_id:string;site_id:string}[];request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const ticket=useRef(0),ctrl=useRef<AbortController|null>(null);
 const scope=JSON.stringify([audience,...sites.map(s=>s.tenant_id+':'+s.site_id).sort()]);
 const clear=()=>{ticket.current++;ctrl.current?.abort();ctrl.current=null;setSnapshot(null);setBusy(false);setError('');};
 useEffect(()=>{clear();return()=>{ticket.current++;ctrl.current?.abort();};},[scope]);
 useEffect(()=>{const offline=()=>clear(),hidden=()=>{if(document.visibilityState!=='visible')clear();};window.addEventListener('offline',offline);document.addEventListener('visibilitychange',hidden);const timer=snapshot?window.setTimeout(clear,60000):undefined;return()=>{window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',hidden);if(timer!==undefined)window.clearTimeout(timer);};},[snapshot]);
 const load=async()=>{
  clear();if(!navigator.onLine){setError('오프라인 · 서버 확인 필요');return;}
  const n=++ticket.current,c=new AbortController();ctrl.current=c;setBusy(true);
  const timer=window.setTimeout(()=>c.abort(),20000);
  try{
   const r=await request({resource:'quiz-review-overview',method:'GET',query:{audience},signal:c.signal});
   if(n!==ticket.current)return;if(c.signal.aborted)throw Error('조회 시간 초과');
   if(!navigator.onLine||document.visibilityState!=='visible')return;
   setSnapshot(parseReviewOverview(r.result,audience,new Set(sites.map(s=>s.tenant_id+':'+s.site_id))));
  }catch(e){if(n===ticket.current){setSnapshot(null);setError(e instanceof Error?e.message:'서버 현황 미확인');if(e instanceof TenantWorkspaceRequestError&&e.status===401)onAccessLost(e);}}
  finally{window.clearTimeout(timer);if(n===ticket.current){setBusy(false);ctrl.current=null;}}
 };
 return <details className="space-y-3 rounded-lg border p-3" onToggle={e=>{if(!e.currentTarget.open)clear();}}>
  <summary className="cursor-pointer font-bold">교육이해도 · 다현장 검토 현황</summary>
  <p className="text-sm">배정 현장의 종료된 승인 평가 검토 대상 여부만 제공합니다. 이해도 점수, 응답률, 개인 자료, 현장 순위 및 전사 합산은 표시하지 않습니다.</p>
  <button type="button" className="min-h-12 w-full rounded border px-3 font-bold" disabled={busy} onClick={()=>void load()}>{busy?'서버 확인 중…':'교육평가 검토 현황 조회'}</button>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {snapshot&&<section aria-live="polite" data-testid="quiz-review-overview" className="space-y-2">
    <p className="text-xs">조회 기준: {new Date(snapshot.asOf).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST · 60초 후 다시 조회</p>
    {!snapshot.rows.length&&<p className="text-sm">현재 조회 가능한 배정 현장 없음</p>}
    {snapshot.rows.map(r=><article className="rounded border p-3" key={r.tenant_id+':'+r.site_id}><h3 className="break-words font-bold text-sm">{r.tenant_name} · {r.site_name}</h3><p className="mt-1 text-sm">{r.review_state==='review_candidate'?'종료된 승인 평가 검토 대상 있음':'현재 확인된 검토 대상 없음'}</p><p className="text-xs">교육이해도 수치: N/A · 별도 공개 승인 필요</p></article>)}
  </section>}
  <PsiMeasurementReadiness review={snapshot&&snapshot.rows.length>0?(snapshot.rows.some(r=>r.review_state==='review_candidate')?'review_candidate':'no_candidate'):null}/>
  {!snapshot&&!busy&&!error&&<p className="text-sm">현재 서버 현황 미확인</p>}
  <p className="text-xs">검토 대상 있음은 유효 응답이나 충분한 표본을 보증하지 않습니다. 미확인은 0점이나 교육 미실시를 뜻하지 않습니다.</p>
 </details>;
}
