import React,{useEffect,useRef,useState} from 'react';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
const labels:Record<string,string>={risk:'위험성평가',tbm:'TBM',education:'안전교육',submitted:'본사 검토대기',returned:'보완 요청',reviewed:'본사 검토 완료',submit:'최초 접수',resubmit:'보완 재상신',return:'보완 요청',review:'검토 완료'};
const categories=['risk','tbm','education'] as const;
type Category=typeof categories[number];
type Row={id:string;category:Category;work_date:string;title:string;state:string;revision:number;created_at:string};
type Event={revision:number;action:string;state:string;note:string;received_at:string};
type Payload={id:string;requestId:string;expected:number;action:string;note:string;category?:Category;workDate?:string;title?:string};
type Request=(o:TenantWorkspaceRequestOptions)=>Promise<any>;
const today=()=>new Date(Date.now()+9*60*60*1000).toISOString().slice(0,10);
const stamp=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
export default function TenantSafetyWorkPanel({userId,tenantId,siteId,workRole,request,onAccessLost,registerExitGuard}:{key?:string;userId:string;tenantId:string;siteId:string;workRole:'field'|'hq';request:Request;onAccessLost:(e:TenantWorkspaceRequestError)=>void;registerExitGuard:(guard:()=>boolean)=>()=>void}){
 const [rows,setRows]=useState<Row[]|null>(null),[selected,setSelected]=useState<Row|null>(null),[history,setHistory]=useState<Event[]>([]),[category,setCategory]=useState<Category>('risk'),[date,setDate]=useState(today),[title,setTitle]=useState(''),[note,setNote]=useState(''),[pending,setPending]=useState<Payload|null>(null),[receipt,setReceipt]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[filter,setFilter]=useState('all');
 const box=useSafetyOutbox<Payload>({userId,tenantId,siteId,kind:'safety-work',role:workRole});
 const alive=useRef(true),locked=useRef(false),controller=useRef<AbortController|null>(null),latest=useRef({request,onAccessLost});latest.current={request,onAccessLost};
 const guard=useRef<()=>boolean>(()=>true);
 guard.current=()=>!locked.current&&(!pending&&!title.trim()&&!note.trim()||window.confirm('아직 접수가 확인되지 않은 작성 내용 또는 요청이 있습니다. 화면을 나가면 이 기기에서 잃을 수 있습니다. 이동하시겠습니까?'));
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort();};},[]);
 useEffect(()=>registerExitGuard(()=>guard.current()),[registerExitGuard]);
 useEffect(()=>{const f=(e:BeforeUnloadEvent)=>{if(locked.current||pending||title.trim()||note.trim()){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',f);return()=>window.removeEventListener('beforeunload',f);},[pending,title,note]);
 const call=(o:TenantWorkspaceRequestOptions)=>latest.current.request({...o,resource:'safety-work',query:{site:siteId,...o.query},signal:controller.current?.signal});
 const run=async(fn:()=>Promise<void>)=>{
  if(locked.current||!alive.current)return;locked.current=true;setBusy(true);setError('');controller.current=new AbortController();
  const timer=window.setTimeout(()=>controller.current?.abort(),20000);
  try{await fn();}catch(e){if(alive.current){if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){setRows(null);setSelected(null);setHistory([]);if(e.status===401)latest.current.onAccessLost(e);}setError(e instanceof Error?e.message:'서버 응답을 확인하지 못했습니다.');}}
  finally{window.clearTimeout(timer);locked.current=false;if(alive.current)setBusy(false);}
 };
 const load=async()=>{const r=await call({});if(!alive.current)return;if(r.result?.role!==workRole||!Array.isArray(r.result.records)){setRows(null);throw Error('서버 역할 또는 기록 확인 필요');}setRows(r.result.records);};
 useEffect(()=>{void run(load);},[]);
 const inspect=(row:Row)=>{if(pending||busy||((note.trim()||title.trim())&&!window.confirm('작성 중인 내용을 지우고 선택한 기록을 열겠습니까?')))return;void run(async()=>{const r=await call({query:{id:row.id}});if(!alive.current)return;const h:Event[]=r.result?.history;if(r.result?.role!==workRole||!Array.isArray(h)||h.at(-1)?.revision!==row.revision||h.at(-1)?.state!==row.state){setRows(null);setSelected(null);setHistory([]);throw Error('기록이 변경되었습니다. 다시 조회하세요.');}setSelected(row);setHistory(h);setTitle('');setNote('');});};
 const transmit=async(p:Payload,slotId:string)=>{setPending(p);if(!navigator.onLine)throw Error('기기 암호화 보관 완료 · 서버 미접수');const r=await call({method:'POST',body:p});if(!alive.current)return;
  const state=p.action==='review'?'reviewed':p.action==='return'?'returned':'submitted';
  if(r.result?.id!==p.id||r.result?.requestId!==p.requestId||r.result?.revision!==p.expected+1||r.result?.state!==state||!Number.isFinite(Date.parse(r.result?.receivedAt)))throw Error('서버 접수 확인 실패 · 동일 요청으로 재확인하세요.');
  await box.ack(slotId);if(!alive.current)return;
  setReceipt('서버 기록 확정 · '+labels[state]+' · '+stamp(r.result.receivedAt)+' · 접수번호 '+p.requestId);setPending(null);setNote('');setTitle('');setSelected(null);setHistory([]);await load();
 };
 const send=(p:Payload)=>void run(async()=>{const slot=await box.save(p);if(alive.current)await transmit(p,slot);});
 const retry=()=>void run(async()=>{const saved=await box.restore();if(alive.current)await transmit(saved.payload,saved.slotId);});
 const submit=(action:string)=>{if(busy||pending||!box.canSave||note.trim().length<2)return;
  if(action==='submit'){if(title.trim().length<2||!date)return;send({id:crypto.randomUUID(),requestId:crypto.randomUUID(),expected:0,action,note:note.trim(),category,workDate:date,title:title.trim()});}
  else if(selected&&((workRole==='field'&&action==='resubmit'&&selected.state==='returned')||(workRole==='hq'&&['review','return'].includes(action)&&selected.state==='submitted'))&&window.confirm('선택한 기록에 '+labels[action]+'을 서버에 기록하시겠습니까?'))send({id:selected.id,requestId:crypto.randomUUID(),expected:selected.revision,action,note:note.trim()});
 };
 const canWrite=workRole==='field'?(!selected||selected.state==='returned'):selected?.state==='submitted';
 return <section className="min-w-0 space-y-3 rounded-xl border p-3" aria-label="현장 안전업무 서버 기록">
 <h2 className="font-bold">위험성평가 · TBM · 안전교육</h2><p className="text-xs text-slate-600">현장관리자 작성 내용을 서버에 접수하고 본사가 검토합니다. 이 기록은 법정 위험성평가 원본, 교육 이수·서명, 근로자 직접 참여를 대체하지 않습니다. 기존 기기 자료는 자동 이관하지 않습니다.</p>
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 {receipt&&<p role="status" className="break-all rounded border p-2 text-xs">{receipt}</p>}
 <SafetyOutboxControls box={box} busy={busy} onRetry={retry}/>
 {pending&&<p className="break-all text-xs">암호화 보관된 요청 · {pending.requestId}</p>}
 {selected&&<div className="space-y-2 rounded border p-3 text-sm"><b className="break-words">{labels[selected.category]} · {selected.title}</b><p>{selected.work_date} · {labels[selected.state]}</p>{history.map(h=><div key={h.revision} className="border-t pt-2"><p className="text-xs">{h.revision}차 · {labels[h.action]} · {stamp(h.received_at)}</p><p className="whitespace-pre-wrap break-words">{h.note}</p></div>)}<button type="button" disabled={busy||!!pending} onClick={()=>{if(note.trim()&&!window.confirm('작성 중인 검토 또는 보완 내용을 지울까요?'))return;setSelected(null);setHistory([]);setNote('');}} className="min-h-11 underline">기록 닫기</button></div>}
 {canWrite&&!pending&&box.status==='empty'&&<div className="space-y-2 rounded border p-3">
 {!selected&&<><label className="block text-sm font-semibold">업무 유형<select value={category} disabled={busy} onChange={e=>setCategory(e.target.value as Category)} className="block min-h-11 w-full rounded border p-2">{categories.map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label><label className="block text-sm">작업·교육 일자<input type="date" value={date} min="2000-01-01" max="2100-12-31" disabled={busy} onChange={e=>setDate(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label><label className="block text-sm">업무 제목<input value={title} maxLength={160} disabled={busy} onChange={e=>setTitle(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label></>}
 <label className="block text-sm">{workRole==='hq'?'본사 검토·보완 의견':selected?'보완 내용':'작업 위험요인·감소대책 또는 교육 실시사항'}<textarea rows={5} value={note} maxLength={4000} disabled={busy} onChange={e=>setNote(e.target.value)} className="block w-full rounded border p-2" placeholder="근로자의 성명·연락처 등 개인정보는 입력하지 마세요."/></label>
 {workRole==='field'?<button type="button" disabled={busy||!box.canSave||note.trim().length<2||(!selected&&(!date||title.trim().length<2))} onClick={()=>submit(selected?'resubmit':'submit')} className="min-h-12 w-full rounded bg-indigo-700 p-2 font-bold text-white disabled:opacity-50">{selected?'보완 기록 재상신':'서버 업무기록 접수'}</button>:<div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!box.canSave||note.trim().length<2} onClick={()=>submit('return')} className="min-h-11 rounded border px-3">보완 요청</button><button type="button" disabled={busy||!box.canSave||note.trim().length<2} onClick={()=>submit('review')} className="min-h-11 rounded bg-indigo-700 px-3 text-white">검토 완료</button></div>}
 </div>}
 <button type="button" disabled={busy||!!pending} onClick={()=>{if((title.trim()||note.trim())&&!window.confirm('작성 중인 내용을 지우고 다시 조회하시겠습니까?'))return;void run(async()=>{setSelected(null);setHistory([]);setTitle('');setNote('');setRows(null);await load();});}} className="min-h-11 rounded border px-3">서버 기록 다시 조회</button>
 <label className="block text-sm">기록 유형<select value={filter} onChange={e=>setFilter(e.target.value)} className="block min-h-11 w-full rounded border p-2"><option value="all">전체</option>{categories.map(k=><option value={k} key={k}>{labels[k]}</option>)}</select></label>
 {rows===null?<p className="text-xs">서버 기록 미확인</p>:<ul className="space-y-2">{rows.filter(r=>filter==='all'||r.category===filter).map(r=><li key={r.id}><button type="button" disabled={busy||!!pending} onClick={()=>inspect(r)} className="min-h-12 w-full rounded border p-2 text-left text-sm"><b className="break-words">{labels[r.category]} · {r.title}</b><p>{r.work_date} · {labels[r.state]} · {r.revision}차</p></button></li>)}{!rows.some(r=>filter==='all'||r.category===filter)&&<li className="text-xs">해당 기록 없음</li>}</ul>}
 </section>;
}
type OverviewRow={tenant_id:string;site_id:string;tenant_name:string;site_name:string;work_role:'hq'|'executive';category:Category;submitted:number;returned:number;reviewed:number};
type Overview={asOf:string;restrictedSites:number;rows:OverviewRow[]};
export function TenantSafetyWorkOverview({audience,request,onOpenSite,onAccessLost}:{key?:string;audience:'hq'|'executive';request:Request;onOpenSite:(key:string)=>void;onAccessLost:(e:TenantWorkspaceRequestError)=>void}){
 const [snapshot,setSnapshot]=useState<Overview|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[company,setCompany]=useState(''),[now,setNow]=useState(Date.now());
 const active=useRef(true),locked=useRef(false),controller=useRef<AbortController|null>(null),latest=useRef({request,onAccessLost});latest.current={request,onAccessLost};
 const load=async()=>{if(locked.current||!active.current)return;locked.current=true;setBusy(true);setError('');controller.current=new AbortController();const timer=window.setTimeout(()=>controller.current?.abort(),20000);
 try{if(!navigator.onLine)throw Error('오프라인 · 서버 미확인');const r=await latest.current.request({resource:'safety-work-overview',signal:controller.current.signal});if(!active.current||controller.current?.signal.aborted)return;const d:Overview=r.result;if(!d||!Array.isArray(d.rows)||!Number.isFinite(Date.parse(d.asOf)))throw Error('서버 집계 미확인');setSnapshot({...d,rows:d.rows.filter(x=>x.work_role===audience)});setNow(Date.now());}
 catch(e){if(active.current){setSnapshot(null);setError(e instanceof Error?e.message:'서버 집계 미확인');if(e instanceof TenantWorkspaceRequestError&&e.status===401)latest.current.onAccessLost(e);}}finally{window.clearTimeout(timer);locked.current=false;if(active.current)setBusy(false);}};
 useEffect(()=>{active.current=true;void load();const refresh=()=>{if(document.visibilityState==='visible')void load();};const offline=()=>{controller.current?.abort();setSnapshot(null);setError('오프라인 · 서버 미확인');};const timer=window.setInterval(refresh,30000),clock=window.setInterval(()=>setNow(Date.now()),5000);window.addEventListener('offline',offline);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);return()=>{active.current=false;controller.current?.abort();window.clearInterval(timer);window.clearInterval(clock);window.removeEventListener('offline',offline);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};},[]);
 const fresh=!!snapshot&&Math.abs(now-Date.parse(snapshot.asOf))<=90000;
 const rows=fresh?snapshot!.rows.filter(r=>!company||r.tenant_id===company):[];
 const companies=fresh?Array.from(new Map(snapshot!.rows.map(r=>[r.tenant_id,r.tenant_name])).entries()):[];
 const sites=Array.from(new Map<string,OverviewRow>(rows.map(r=>[r.tenant_id+':'+r.site_id,r] as [string,OverviewRow])).entries());
 return <section className="space-y-3 rounded-xl border p-3" aria-label="안전업무 통합 현황"><h2 className="font-bold">위험성평가 · TBM · 교육 서버 현황</h2><p className="text-xs">승인된 범위에 접수된 업무기록 건수입니다. 근로자 참여율·교육 이수율·법정 의무 이행률이 아닙니다.</p><button type="button" disabled={busy} onClick={()=>void load()} className="min-h-11 rounded border px-3">서버 현황 다시 조회</button>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<p className="text-xs" role="status">{fresh?'서버 조회 '+stamp(snapshot!.asOf):'현재 집계 미확인'}</p>
 {fresh&&<>{snapshot!.restrictedSites>0&&<p role="alert" className="text-sm text-amber-800">전체 배정 업무 중 {snapshot!.restrictedSites}개 현장이 제한되었습니다. 조회 가능한 자료만 집계합니다.</p>}
 <label className="block text-sm">기업 범위<select value={company} onChange={e=>setCompany(e.target.value)} className="block min-h-11 w-full rounded border p-2"><option value="">배정된 전체 기업</option>{companies.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
 <div className="grid gap-2 sm:grid-cols-3">{categories.map(k=>{const t=rows.filter(r=>r.category===k).reduce((a,r)=>({submitted:a.submitted+r.submitted,returned:a.returned+r.returned,reviewed:a.reviewed+r.reviewed}),{submitted:0,returned:0,reviewed:0});return <div key={k} className="rounded border p-3 text-sm"><b>{labels[k]}</b><p>검토대기 {t.submitted} · 보완 {t.returned} · 검토 {t.reviewed}</p></div>;})}</div>
 <p className="text-sm font-semibold">조회 현장 {sites.length}개</p>{sites.map(([key,r])=><div key={key} className="rounded border p-2 text-sm"><b>{r.tenant_name} · {r.site_name}</b>{rows.filter(x=>x.tenant_id+':'+x.site_id===key).map(x=><p key={x.category}>{labels[x.category]}: 대기 {x.submitted} / 보완 {x.returned} / 완료 {x.reviewed}</p>)}{audience==='hq'&&<button type="button" onClick={()=>onOpenSite(key)} className="min-h-11 underline">현장 안전업무 검토</button>}</div>)}</>}
 </section>;
}
