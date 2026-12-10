import React,{useEffect,useRef,useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Site={tenant_id:string;site_id:string;tenant_name:string;site_name:string;work_role:'hq'|'executive';submitted:number;returned:number;reviewed:number;unread:number};
type Notice={tenant_id:string;site_id:string;check_id:string;request_id:string;revision:number;received_at:string};
type Snapshot={asOf:string;sites:Site[];notices:Notice[];unreadTotal:number;restrictedSites?:number};
const scope=(row:{tenant_id:string;site_id:string})=>row.tenant_id+':'+row.site_id;
const date=(value:string)=>new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
export default function TenantEquipmentCommandPanel({audience,request,onAccessLost,onOpenSite}:{key?:string;audience:'hq'|'executive';request:(options:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void;onOpenSite:(key:string)=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[filter,setFilter]=useState(''),[automatic,setAutomatic]=useState(true);
 const [announcement,setAnnouncement]=useState(''),[now,setNow]=useState(Date.now());const alive=useRef(true),locked=useRef(false),controller=useRef<AbortController|null>(null),previous=useRef<number|null>(null);
 const latest=useRef({request,onAccessLost});latest.current={request,onAccessLost};
 const fail=(e:unknown)=>{
  if(!alive.current)return;
  setSnapshot(null);previous.current=null;setAnnouncement('');
  if(e instanceof TenantWorkspaceRequestError&&e.status===401){latest.current.onAccessLost(e);return;}
  if(!(e instanceof TenantWorkspaceRequestError&&e.code==='REQUEST_CANCELLED'))setError(e instanceof Error?e.message:'현재 서버 수신 상태를 확인할 수 없습니다.');
 };
 const load=async()=>{
  if(navigator.onLine===false)throw new Error('오프라인 · 서버 현황 확인 불가');
  const response=await latest.current.request({resource:'equipment-command',signal:controller.current?.signal});
  if(!alive.current)return;
  const data:Snapshot=response.result;
  if(!data||!Array.isArray(data.sites)||!Array.isArray(data.notices)||!Number.isSafeInteger(data.unreadTotal))throw new Error('서버 현황 형식 확인 필요');
  const assigned=data.sites.filter(s=>s.work_role===audience),unread=assigned.reduce((n,s)=>n+s.unread,0);
  const visible:Snapshot={...data,sites:assigned,notices:audience==='hq'?data.notices.filter(n=>assigned.some(s=>scope(s)===scope(n))):[],unreadTotal:unread};
  if(audience==='hq'&&(previous.current===null||unread>previous.current))setAnnouncement(unread?'현재 미확인 접수 알림 '+unread+'건':'미확인 접수 알림 없음');
  previous.current=unread;setNow(Date.now());setSnapshot(visible);
 };
 const run=async(notice?:Notice)=>{
  if(locked.current||!alive.current)return;
  locked.current=true;setBusy(true);setError('');controller.current=new AbortController();
  const timeout=window.setTimeout(()=>controller.current?.abort(),20000);
  try{
   if(notice){const r=await latest.current.request({resource:'equipment-command',method:'POST',body:{tenantId:notice.tenant_id,siteId:notice.site_id,requestId:notice.request_id},signal:controller.current.signal});
    if(r.result?.requestId!==notice.request_id||r.result?.siteId!==notice.site_id||r.result?.tenantId!==notice.tenant_id)throw new Error('알림 확인 응답을 확인할 수 없습니다.');}
   await load();
  }catch(e){fail(e);}finally{window.clearTimeout(timeout);locked.current=false;if(alive.current)setBusy(false);}
 };
 useEffect(()=>{alive.current=true;void run();return()=>{alive.current=false;controller.current?.abort();};},[]);
 useEffect(()=>{
  const refresh=()=>{if(automatic&&document.visibilityState==='visible')void run();};
  const offline=()=>{controller.current?.abort();setSnapshot(null);previous.current=null;setAnnouncement('');setError('오프라인 · 서버 현황 확인 불가');};
  const timer=automatic?window.setInterval(refresh,30000):undefined;window.addEventListener('online',refresh);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',refresh);
  return()=>{if(timer!==undefined)window.clearInterval(timer);window.removeEventListener('online',refresh);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',refresh);};
 },[automatic]);
 // Even manual mode must never represent cached counts as a current live state.
 useEffect(()=>{const t=window.setInterval(()=>setNow(Date.now()),5000);return()=>window.clearInterval(t);},[]);
 const fresh=!!snapshot&&Number.isFinite(Date.parse(snapshot.asOf))&&Math.abs(now-Date.parse(snapshot.asOf))<=90000;
 const sites=fresh?snapshot!.sites.filter(s=>!filter||s.tenant_id===filter):[];
 const notices=fresh?snapshot!.notices.filter(n=>sites.some(s=>scope(s)===scope(n))):[];
 const companies=fresh?Array.from(new Map(snapshot!.sites.map(s=>[s.tenant_id,s.tenant_name])).entries()):[];
 const [siteFilter,setSiteFilter]=useState<'all'|'action'>('all');
 const total=sites.reduce((a,s)=>({submitted:a.submitted+s.submitted,returned:a.returned+s.returned,reviewed:a.reviewed+s.reviewed,unread:a.unread+s.unread}),{submitted:0,returned:0,reviewed:0,unread:0});
 const displayedSites=sites.filter(s=>siteFilter==='all'||s.submitted+s.returned>0).sort((a,b)=>b.submitted+b.returned-a.submitted-a.returned||a.site_name.localeCompare(b.site_name,'ko'));
 const knownTotal=total.submitted+total.returned+total.reviewed;
 return <section className="min-w-0 space-y-3 rounded-xl border border-slate-300 bg-white p-2 sm:p-4" aria-label="NEXUS 서버 접수 통합관제">
  <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">{audience==='hq'?'본사 · 장비점검 통합관제':'경영진 · 장비점검 검토현황'}</h2><span className="rounded border px-2 py-1 text-xs">서버 확정 자료만</span></div>
  <p className="text-xs text-slate-600">시연·기기 임시저장 자료 제외. 현재 선택한 서버 배정 업무의 현장만 표시됩니다. 30초 주기 조회이며 앱 외부 푸시가 아닙니다.</p>
  <div className="flex flex-wrap items-center gap-3"><button type="button" disabled={busy} onClick={()=>void run()} className="min-h-11 rounded border px-3">새로 조회</button><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={automatic} onChange={e=>setAutomatic(e.target.checked)}/>30초 자동 조회</label></div>
  <p role="status" aria-live="polite" className="text-xs text-slate-600">{fresh?'서버 확인 시각 '+date(snapshot!.asOf):busy?'서버 조회 중':'현재 서버 현황 미확인'} {fresh&&announcement}</p>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {!fresh&&snapshot&&<p className="text-sm text-amber-800">조회 시각 경과 · 현재 수치로 표시하지 않습니다. 다시 조회하세요.</p>}
  {fresh&&<>
   {!!snapshot!.restrictedSites&&<p role="alert" className="rounded border p-3 text-sm text-amber-800">전체 배정 업무 중 {snapshot!.restrictedSites}개 현장은 일시적으로 통합관제 접근이 제한되었습니다. 아래 집계는 조회 가능한 현장만 포함하며 전체 현황이 아닙니다. 현장별 증빙 업무함은 별도로 이용하세요.</p>}
   <label className="block text-sm">기업 범위<select value={filter} onChange={e=>setFilter(e.target.value)} className="block min-h-11 w-full rounded border p-2"><option value="">배정된 모든 기업</option>{companies.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
   <div className="grid grid-cols-2 gap-2 text-sm">
    {([['본사 검토 대기',total.submitted],['보완 요청',total.returned],['검토 완료',total.reviewed],...(sites.some(s=>s.work_role==='hq')?[['개인 미확인 알림',total.unread]]:[])] as [string,number][]).map(([label,n])=><div key={label} className="rounded border p-3"><p className="text-xs text-slate-600">{label}</p><b className="text-xl tabular-nums">{n}</b></div>)}
   </div>
   {sites.some(s=>s.work_role==='hq')&&<div className="space-y-2"><h3 className="font-bold text-sm">미확인 접수 알림</h3><p className="text-xs text-slate-600">최초 접수·재상신 이력 기준. 알림 확인은 본사 점검 검토 완료와 별개입니다. 전체 미확인 {total.unread}건 중 서버가 제공한 최대 50건 표시.</p>
   {notices.map(n=><div key={scope(n)+':'+n.request_id} className="space-y-1 rounded border p-3 text-sm"><b>{sites.find(s=>scope(s)===scope(n))?.site_name}</b><p>서버 접수 · 이력 {n.revision}</p><p className="text-xs">{date(n.received_at)}</p><p className="break-all text-xs">접수번호 {n.request_id}</p><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>onOpenSite(scope(n))} className="min-h-11 rounded border px-3">현장 업무함 열기</button><button type="button" disabled={busy} onClick={()=>void run(n)} className="min-h-11 rounded bg-indigo-700 px-3 text-white disabled:opacity-50">알림 확인</button></div></div>)}
   {!notices.length&&<p className="text-xs">{total.unread?'선택 기업 알림은 현재 50건 범위 밖에 있습니다. 앞선 알림을 확인하면 다음 알림이 표시됩니다.':'미확인 알림 없음'}</p>}</div>}
   {audience==='executive'&&<div className="rounded border p-3 text-sm"><b>장비점검 기록 검토완료율</b><p className="mt-1 text-xl font-bold">{knownTotal?Math.round(total.reviewed/knownTotal*100)+'%':'산정 대상 없음'}</p><p className="text-xs text-slate-600">검토 완료 {total.reviewed} / 조회된 장비점검 기록 {knownTotal}건. 현장 안전율이나 법정 점검 이행률이 아닙니다.</p></div>}
   <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">조회 현장 {sites.length}개</p><label className="text-xs">현장 보기<select aria-label="현장 보기" value={siteFilter} onChange={e=>setSiteFilter(e.target.value==='action'?'action':'all')} className="ml-1 min-h-11 max-w-full rounded border p-1"><option value="all">전체</option><option value="action">검토·보완 대기</option></select></label></div>
   {sites.length===0&&<p className="text-sm text-slate-600">통합관제 배정 현장이 없습니다.</p>}
   {sites.length>0&&displayedSites.length===0&&<p className="text-sm text-slate-600">선택한 조회 범위에 검토·보완 대기 현장이 없습니다.</p>}
   <ul className="grid gap-2 sm:grid-cols-2">{displayedSites.map(s=><li key={scope(s)} className="rounded border p-3 text-sm"><p className="text-xs text-slate-600">{s.tenant_name} · {s.work_role==='hq'?'본사':'경영진'}</p><b className="break-words">{s.site_name}</b><p>검토대기 {s.submitted} · 보완 {s.returned} · 완료 {s.reviewed}{s.work_role==='hq'?' · 알림 '+s.unread:''}</p>{audience==='hq'&&<button type="button" onClick={()=>onOpenSite(scope(s))} className="min-h-11 underline">현장 검토 업무함</button>}</li>)}</ul>

  </>}
 </section>;
}
