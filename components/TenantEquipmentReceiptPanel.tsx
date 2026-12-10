import React,{useEffect,useRef,useState} from 'react';
import {equipmentQueueScopeKey,sealEquipmentRequest,openEquipmentRequest,getEquipmentOutboxState,addEquipmentOutbox,acknowledgeEquipmentOutbox,matchesEquipmentReceipt,type EquipmentPendingPayload,type EquipmentQueueEnvelope} from '../utils/enterpriseEquipmentOutbox';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Item={id:string;equipment:string;state:string;revision:number;created_at:string};
type EventRow={revision:number;action:string;state:string;note:string;media:string|null;sha256:string|null;received_at:string};
type Receipt={id:string;requestId:string;revision:number;state:string;receivedAt:string;sha256:string|null};
type Payload=EquipmentPendingPayload;
const status:Record<string,string>={submitted:'서버 접수 · 본사 검토 대기',returned:'본사 보완 요청',reviewed:'본사 검토 완료'};
const actions:Record<string,string>={submit:'최초 접수',resubmit:'보완 접수',return:'보완 요청',review:'본사 검토'};
const fileToBase64=(file:File):Promise<string>=>new Promise((resolve,reject)=>{
 const r=new FileReader();r.onerror=()=>reject(new Error('원본 사진 읽기 실패'));r.onabort=r.onerror;r.onload=()=>{if(typeof r.result!=='string'||!r.result.includes(','))reject(new Error('사진 파일 확인 필요'));else resolve(r.result.slice(r.result.indexOf(',')+1));};r.readAsDataURL(file);
});
export default function TenantEquipmentReceiptPanel({siteId,tenantId,userId,workRole,request,transferOriginal,onAccessLost,registerExitGuard}:{key?:string;siteId:string;tenantId:string;userId:string;workRole:string;request:(options:TenantWorkspaceRequestOptions)=>Promise<any>;transferOriginal:(operation:'upload'|'download',path:string,blob?:Blob)=>Promise<Blob|null>;onAccessLost:(e:TenantWorkspaceRequestError)=>void;registerExitGuard:(guard:()=>boolean)=>()=>void}){
 const [view,setView]=useState<'entry'|'queue'|'records'>(workRole==='field'?'entry':'records'),[preview,setPreview]=useState(''),[connected,setConnected]=useState(typeof navigator==='undefined'||navigator.onLine);
 const [items,setItems]=useState<Item[]|null>(null),[summary,setSummary]=useState<{submitted:number;returned:number;reviewed:number}|null>(null);
 const [selected,setSelected]=useState<Item|null>(null),[history,setHistory]=useState<EventRow[]>([]);
 const [equipment,setEquipment]=useState(''),[note,setNote]=useState(''),[file,setFile]=useState<File|null>(null),[fileKey,setFileKey]=useState(0);
 const [pending,setPending]=useState<Payload|null>(null),[receipt,setReceipt]=useState<Receipt|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [outbox,setOutbox]=useState<EquipmentQueueEnvelope|null>(null),[queuedCount,setQueuedCount]=useState(0),[scopeKey,setScopeKey]=useState(''),[outboxReady,setOutboxReady]=useState(false),[pass,setPass]=useState(''),[confirmPass,setConfirmPass]=useState(''),[autoRetry,setAutoRetry]=useState(false),[outboxNotice,setOutboxNotice]=useState('');
 const currentSlot=useRef<EquipmentQueueEnvelope|null>(null),retryAllowed=useRef(false);
 const alive=useRef(true),controller=useRef<AbortController|null>(null),locked=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort();};},[]);
 useEffect(()=>{if(!file){setPreview('');return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url);},[file]);
 useEffect(()=>{const sync=()=>setConnected(navigator.onLine);window.addEventListener('online',sync);window.addEventListener('offline',sync);return()=>{window.removeEventListener('online',sync);window.removeEventListener('offline',sync);};},[]);
 useEffect(()=>{
  if(workRole==='executive'){setOutboxReady(true);return;}
  let valid=true;setOutboxReady(false);
  void (async()=>{try{const k=await equipmentQueueScopeKey({userId,tenantId,siteId,role:workRole});const q=await getEquipmentOutboxState(k);if(valid){setScopeKey(k);setOutbox(q.head);setQueuedCount(q.count);currentSlot.current=null;setOutboxReady(true);}}catch(e){if(valid)setError(e instanceof Error?e.message:'암호화 저장소 확인 실패');}})();
  return()=>{valid=false;};
 },[userId,tenantId,siteId,workRole]);
 useEffect(()=>registerExitGuard(()=>!locked.current&&(!(file||note.trim()||equipment.trim())||window.confirm('저장하지 않은 입력은 사라집니다. 원본 사진을 별도 보존하셨습니까?'))),[registerExitGuard,file,note,equipment]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(locked.current||(file||note.trim()||equipment.trim())){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[file,note,equipment]);
 const call=async(options:TenantWorkspaceRequestOptions)=>request({...options,resource:options.resource||'equipment-receipts',query:{site:siteId,...options.query},signal:controller.current?.signal});
 const fail=(e:unknown)=>{
  if(!alive.current)return;
  retryAllowed.current=!(e instanceof TenantWorkspaceRequestError)||e.status===503||e.status===502||e.status===504;
  if(e instanceof TenantWorkspaceRequestError&&(e.status===401||e.status===403)){setItems(null);setSummary(null);setSelected(null);setHistory([]);onAccessLost(e);return;}
  if(!(e instanceof TenantWorkspaceRequestError&&e.code==='REQUEST_CANCELLED'))setError(e instanceof Error?e.message:'서버 접수 여부를 확인하지 못했습니다.');
 };
 const run=async(task:()=>Promise<void>)=>{
  if(locked.current)return;locked.current=true;setBusy(true);setError('');controller.current=new AbortController();
  try{await task();}catch(e){fail(e);}finally{locked.current=false;if(alive.current)setBusy(false);}
 };
 const refresh=async()=>{const data=await call({method:'GET'});if(!alive.current)return;if(data.result.role!==workRole)throw new Error('서버에서 역할이 변경되었습니다. 소속을 다시 확인하세요.');setItems(data.result.items||null);setSummary(data.result.summary||null);setSelected(null);setHistory([]);};
 const inspect=async(row:Item)=>{const data=await call({method:'GET',query:{id:row.id}});if(!alive.current)return;if(data.result.role!==workRole)throw new Error('역할 변경을 확인하세요.');setSelected(row);setHistory(data.result.history);if(workRole==='field'&&row.state==='returned'&&queuedCount===0)setView('entry');};
 const syncQueue=async()=>{const q=await getEquipmentOutboxState(scopeKey);if(alive.current){setOutbox(q.head);setQueuedCount(q.count);}return q;};
 const deliver=async(p:Payload)=>{
  const slot=currentSlot.current;
  if(!slot||!scopeKey)throw new Error('암호화 기기 저장을 먼저 완료해야 합니다.');
  const latest=await syncQueue();if(latest.head?.slotId!==slot.slotId)throw new Error('대기열 순서가 변경되었습니다. 보관함을 다시 확인하세요.');
  if(navigator.onLine===false){retryAllowed.current=true;setOutboxNotice('기기 암호화 보관 완료 · 오프라인 상태로 서버 미접수');return;}
  let data:any;
  const raw=p.base64?Uint8Array.from(atob(p.base64),c=>c.charCodeAt(0)):null;
  if(raw&&raw.length>2097152){
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw))).map(x=>x.toString(16).padStart(2,'0')).join('');
   const {base64,...meta}=p;
   const body={...meta,bytes:raw.length,sha256:hash};
   const reservation=await call({method:'POST',resource:'equipment-storage',body:{...body,operation:'reserve'}});
   const path=tenantId.toLowerCase()+'/'+siteId.toLowerCase()+'/'+userId.toLowerCase()+'/'+p.requestId.toLowerCase()+'/original';
   if(reservation.result.bucket!=='psi-enterprise-equipment-originals'||reservation.result.path!==path||reservation.result.requestId!==p.requestId||reservation.result.state!=='reserved_not_received')throw new Error('원본 저장 예약을 확인하지 못했습니다.');
   if(!alive.current)return;
   setOutboxNotice('대용량 원본 업로드 · 아직 서버 접수 전');
   // If upload response is lost or the immutable path already exists, finalization verifies actual bytes.
   try{await transferOriginal('upload',path,new Blob([raw],{type:p.media}));}catch{if(!alive.current)return;setOutboxNotice('업로드 결과 미확인 · 서버 원본 확인 중');}
   if(!alive.current)return;
   data=await call({method:'POST',resource:'equipment-storage',body:{...body,operation:'finalize'}});
  }else data=await call({method:'POST',body:p});
  if(!alive.current)return;
  if(!await matchesEquipmentReceipt(p,data.result))throw new Error('서버 접수번호 또는 원본 해시를 확인하지 못했습니다.');
  if(!alive.current)return;
  setReceipt(data.result);retryAllowed.current=false;
  try{await acknowledgeEquipmentOutbox(scopeKey,slot.slotId);}catch(e){setOutboxNotice('서버 접수는 확인됐지만 기기 보관 정리에 실패했습니다. 동일 요청 재확인으로 정리하세요.');throw e;}
  if(!alive.current)return;
  currentSlot.current=null;setPending(null);setOutboxNotice('');await syncQueue();
  // Receipt has already been confirmed. A failed list refresh is not a failed write.
  try{await refresh();}catch(e){fail(e);}
 };
 const prepare=(action:Payload['action'])=>void run(async()=>{
  if(pending||currentSlot.current||!outboxReady||!scopeKey||queuedCount>=20)throw new Error('진행 중인 요청 또는 보관 한도(20건)를 확인하세요.');
  if(action!=='submit'&&queuedCount>0)throw new Error('보완·검토는 기존 대기열을 먼저 처리하세요.');
  if(pass.length<12||pass!==confirmPass)throw new Error('개인 전용 기기에서 별도 복구 암호 12자 이상을 입력하고 확인하세요.');
  if(note.trim().length<2)throw new Error('점검 또는 검토 내용을 입력하세요.');
  if(action==='submit'&&equipment.trim().length<2)throw new Error('장비명과 식별번호를 입력하세요.');
  if(action!=='submit'&&!selected)throw new Error('서버 기록을 선택하세요.');
  const withFile=action==='submit'||action==='resubmit';
  const p:Payload={id:action==='submit'?crypto.randomUUID():selected!.id,requestId:crypto.randomUUID(),expected:action==='submit'?0:selected!.revision,action,note:note.trim(),...(action==='submit'?{equipment:equipment.trim()}:{})};
  if(withFile){
   if(!file||!['image/jpeg','image/png'].includes(file.type)||file.size<8||file.size>20971520)throw new Error('JPEG 또는 PNG 원본 사진 20MiB 이하만 등록할 수 있습니다. 큰 원본은 삭제하지 말고 별도 보존하세요.');
   p.media=file.type;p.base64=await fileToBase64(file);
  }
  if(!alive.current)return;
  const envelope=await sealEquipmentRequest(scopeKey,p,pass);
  if(!alive.current)return;
  try{await addEquipmentOutbox(envelope);}catch(e){
   await syncQueue();throw e;
  }
  if(!alive.current)return;
  setPass('');setConfirmPass('');setReceipt(null);setFile(null);setFileKey(v=>v+1);setNote('');setEquipment('');setOutboxNotice('기기 암호화 보관 완료 · 서버 접수 확인 전');setView('queue');
  const q=await syncQueue();if(!alive.current)return;
  if(q.head?.slotId===envelope.slotId){currentSlot.current=envelope;setPending(p);await deliver(p);}else{setOutboxNotice('추가 보관 완료 · 앞선 요청부터 전송하세요.');}
 });
 const recover=()=>void run(async()=>{
  if(!scopeKey||!outbox||pending)return;
  if(file||note.trim()||equipment.trim())throw new Error('작성 중인 점검을 먼저 저장하거나 정리하세요.');
  const latest=(await syncQueue()).head;
  if(!latest||latest.slotId!==outbox.slotId)throw new Error('다른 탭에서 대기열이 변경되었습니다. 다시 접속하여 확인하세요.');
  const p=await openEquipmentRequest(scopeKey,latest,pass);
  if(!alive.current)return;
  if(workRole==='field'?!['submit','resubmit'].includes(p.action):!['return','review'].includes(p.action))throw new Error('현재 계정 역할과 저장된 요청이 다릅니다.');
  currentSlot.current=latest;setReceipt(null);setPending(p);setPass('');setConfirmPass('');setOutboxNotice('동일 요청 복구 완료 · 서버 미확인');retryAllowed.current=true;
 });
 useEffect(()=>{
  if(!autoRetry||!pending)return;
  const online=()=>{if(retryAllowed.current&&!locked.current)void run(()=>deliver(pending));};
  window.addEventListener('online',online);return()=>window.removeEventListener('online',online);
 },[autoRetry,pending,scopeKey,siteId,userId]);
 const sendBatch=()=>void run(async()=>{
  if(!scopeKey||pending||pass.length<12||!outboxReady)return;
  if(file||note.trim()||equipment.trim())throw new Error('작성 중인 점검을 먼저 저장하거나 정리하세요.');
  if(navigator.onLine===false)throw new Error('통신 연결 후 순차 전송을 실행하세요.');
  const recoveryPass=pass;setPass('');setConfirmPass('');
  for(let n=0;n<20&&alive.current&&navigator.onLine;n++){
   const q=await syncQueue();if(!q.head||!alive.current)break;
   const p=await openEquipmentRequest(scopeKey,q.head,recoveryPass);
   if(!alive.current)return;
   if(workRole==='field'?!['submit','resubmit'].includes(p.action):!['return','review'].includes(p.action))throw new Error('저장 요청의 역할이 현재 계정과 다릅니다.');
   currentSlot.current=q.head;setReceipt(null);setPending(p);retryAllowed.current=true;await deliver(p);
   if(currentSlot.current||!alive.current)break;
  }
 });
 const park=()=>{if(!currentSlot.current||locked.current)return;currentSlot.current=null;setPending(null);retryAllowed.current=false;setOutboxNotice('암호화 보관 유지 · 다음 신규 점검을 등록할 수 있습니다.');};
 const download=(row:EventRow)=>void run(async()=>{
  if(!selected||!row.media||!row.sha256)return;
  const data=await call({method:'GET',query:{id:selected.id,revision:String(row.revision)}});
  if(!alive.current)return;
  const r=data.result;if(r.role!==workRole||r.sha256!==row.sha256||r.media!==row.media)throw new Error('원본과 이력의 해시가 일치하지 않습니다.');
  let bytes:Uint8Array<ArrayBuffer>;
  if(r.bucket==='psi-enterprise-equipment-originals'){
   if(typeof r.path!=='string'||!r.path.startsWith(tenantId.toLowerCase()+'/'+siteId.toLowerCase()+'/')||!Number.isInteger(r.bytes)||r.bytes<=2097152||r.bytes>20971520)throw new Error('원본 저장 경로를 확인하지 못했습니다.');
   const blob=await transferOriginal('download',r.path);
   if(!blob||blob.size!==r.bytes)throw new Error('원본 크기를 확인하지 못했습니다.');
   bytes=new Uint8Array(await blob.arrayBuffer());
  }else bytes=Uint8Array.from(atob(r.base64),(c)=>c.charCodeAt(0));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==row.sha256)throw new Error('다운로드 원본의 무결성을 확인할 수 없습니다.');
  if(!alive.current)return;
  const url=URL.createObjectURL(new Blob([bytes],{type:r.media}));const a=document.createElement('a');a.href=url;a.download='PSI-'+selected.id+'-r'+row.revision+(r.media==='image/png'?'.png':'.jpg');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 const discardDraft=()=>{if((file||note.trim()||equipment.trim())&&!window.confirm('현재 작성 중인 내용을 지우시겠습니까? 원본 사진은 기기에 별도로 보존해 주세요.'))return false;setFile(null);setFileKey(v=>v+1);setNote('');setEquipment('');return true;};
 const switchView=(next:'entry'|'queue'|'records')=>{if(busy||next===view)return;setPass('');setConfirmPass('');setView(next);};
 const choosePhoto=(candidate:File|null)=>{if(!candidate)return;if(!['image/jpeg','image/png'].includes(candidate.type)||candidate.size<8||candidate.size>20971520){setError('JPEG 또는 PNG 사진 20MiB 이하만 선택하세요. 기존 사진과 원본 파일은 보존됩니다.');setFileKey(v=>v+1);return;}setError('');setFile(candidate);};
 const draft=!!(file||note.trim()||equipment.trim());
 const upload=workRole==='field'&&(!selected||(selected.state==='returned'&&queuedCount===0));
 return <section className="mt-3 min-w-0 space-y-3 rounded-xl border p-2 sm:p-4" aria-label="장비 사용전 점검 서버 업무함">
  <h2 className="font-bold">{workRole==='field'?'장비 사용전 점검':workRole==='hq'?'현장별 점검 검토':'현장 점검 현황'} · 서버 업무함</h2>
  <p className="text-xs text-slate-600">서버 접수번호 확인 전에는 본사 접수로 인정되지 않습니다.</p><details className="rounded border p-2 text-xs text-slate-600"><summary className="cursor-pointer py-2 font-semibold">원본 보존 및 이용 안내</summary><p>시험 기능 · JPEG/PNG 최대 20MiB(대용량 별도 승인) · 범위별 최대 20건 순차 보관. 개인 전용 기기와 별도 복구 암호를 사용하세요. 저장소 삭제·분실에 대비해 원본 파일을 별도 보존하세요. 본사 검토는 장비 사용 승인이나 법정 점검을 대체하지 않습니다.</p></details>
  <div className="flex flex-wrap justify-between gap-2 text-xs"><span className="font-semibold">{connected?'통신 연결 · 서버 접수 별도 확인':'오프라인 · 기기 보관만 가능'}</span>{draft&&<span>미저장 작성 내용 있음</span>}</div>
  {workRole!=='executive'&&<nav aria-label="장비점검 업무 선택" className="grid grid-cols-3 gap-1 sm:gap-2">{(workRole==='field'?[['entry','사진 등록'],['queue','보관함 '+queuedCount],['records','내 기록']]:[['records','검토 기록'],['entry','검토 입력'],['queue','보관함 '+queuedCount]]).map(([key,label])=><button key={key} type="button" disabled={busy} aria-pressed={view===key} onClick={()=>switchView(key as 'entry'|'queue'|'records')} className={'min-h-12 min-w-0 rounded-lg border px-1 text-sm font-bold '+(view===key?'bg-indigo-700 text-white':'bg-white')}>{label}</button>)}</nav>}
  {view==='records'&&<button type="button" disabled={busy||!!pending} onClick={()=>{if(discardDraft())void run(refresh);}} className="min-h-11 w-full rounded border px-3 sm:w-auto">서버 최신 기록 조회</button>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {receipt&&<div role="status" className="space-y-1 rounded border p-3 text-sm"><b>서버 접수 확인 · {status[receipt.state]}</b><p className="break-all">접수번호 {receipt.requestId}</p><p>서버 시각 {receipt.receivedAt} · 이력 {receipt.revision}</p>{receipt.sha256&&<details className="text-xs"><summary className="cursor-pointer py-2">원본 무결성 상세</summary><p className="break-all">SHA-256: {receipt.sha256}</p></details>}</div>}
  {workRole!=='executive'&&view==='queue'&&<div className="space-y-2 rounded border p-3">
   <h3 className="font-bold text-sm">암호화 미접수 보관함</h3>
   <p className="text-xs">{!outboxReady?'기기 저장소 확인 필요':'미접수 또는 접수 확인 대기 '+queuedCount+' / 20건'} · 계정·기업·현장·역할별 분리 · 자동삭제 없음</p>
   {outboxNotice&&<p role="status" className="text-sm">{outboxNotice}</p>}
   {outboxReady&&!!outbox&&!pending&&<label className="block text-sm">보관할 때 사용한 복구 암호 (12자 이상)<input type="password" autoComplete="new-password" disabled={busy} value={pass} maxLength={256} onChange={e=>setPass(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label>}

   {outbox&&!pending&&<button type="button" disabled={busy||pass.length<12} onClick={recover} className="min-h-11 rounded bg-indigo-700 px-3 text-white disabled:opacity-50">암호화 요청 복구</button>}
   {outbox&&!pending&&<button type="button" disabled={busy||pass.length<12} onClick={sendBatch} className="ml-2 min-h-11 rounded border px-3">대기 건 순차 전송</button>}
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={autoRetry} onChange={e=>setAutoRetry(e.target.checked)}/>현재 복구한 요청의 통신 재연결 시 자동 재시도</label>
   {pending&&<><p role="status" className="text-sm font-bold">{receipt?.requestId===pending.requestId?'서버 접수 확인 · 기기 정리 재시도':'기기 보관 · 서버 미확인'}</p><p className="break-all text-xs">{pending.requestId}</p><button type="button" disabled={busy} onClick={()=>void run(()=>deliver(pending))} className="min-h-11 rounded bg-indigo-700 px-3 text-white">동일 요청 서버 재확인</button><button type="button" disabled={busy} onClick={park} className="ml-2 min-h-11 rounded border px-3">보관 후 다음 등록</button></>}
   <p className="text-xs text-slate-600">복구 암호는 저장되지 않습니다. 분실 시 복구 불가하므로 원본을 별도 보존하세요.</p><details className="text-xs text-slate-600"><summary className="cursor-pointer py-2">보관함 이용 안내</summary><p>먼저 저장한 요청부터 복구합니다. 순차 전송은 같은 복구 암호의 자료만 가능하고 실패한 건에서 중단합니다. 서버 접수 확인 전에는 보관 요청을 삭제할 수 없습니다.</p></details>
  </div>}
  {view==='entry'&&workRole!=='executive'&&pending&&<p role="status" className="rounded border p-3 text-sm">진행 중인 보관 요청을 먼저 처리하세요. <button type="button" onClick={()=>switchView('queue')} className="min-h-11 underline">보관함 열기</button></p>}
  {view==='entry'&&workRole==='field'&&selected&&selected.state!=='returned'&&<button type="button" disabled={busy||!!pending} onClick={()=>{if(discardDraft()){setSelected(null);setHistory([]);}}} className="min-h-11 w-full rounded border px-3">신규 점검 등록</button>}
  {view==='entry'&&workRole!=='executive'&&selected&&queuedCount>0&&<p className="rounded border p-3 text-sm">보완 또는 검토를 진행하기 전에 기존 미접수 요청을 처리하세요. <button type="button" onClick={()=>switchView('queue')} className="min-h-11 underline">보관함 열기</button></p>}
  {view==='entry'&&workRole==='hq'&&!selected&&<p className="rounded border p-3 text-sm">검토할 서버 기록을 먼저 선택하세요. <button type="button" onClick={()=>switchView('records')} className="min-h-11 underline">검토 기록 열기</button></p>}
  {view==='entry'&&!pending&&(upload||(workRole==='hq'&&selected?.state==='submitted'&&queuedCount===0))&&<div className="space-y-3 rounded-lg border p-3">
   {workRole==='field'&&!selected&&<label className="block text-sm">장비명·식별번호<input disabled={busy||!!pending} value={equipment} onChange={e=>setEquipment(e.target.value)} maxLength={160} className="block w-full min-h-11 rounded border p-2"/></label>}
   <label className="block text-sm">{workRole==='hq'?'검토·보완 사유':'사용전 점검 내용'}<textarea disabled={busy||!!pending} value={note} onChange={e=>setNote(e.target.value)} maxLength={1500} className="block w-full rounded border p-2"/></label>
   {upload&&<div className="space-y-2"><p className="text-sm font-semibold">원본 점검 사진</p><div className="grid grid-cols-2 gap-2"><label className="flex min-h-12 cursor-pointer items-center justify-center rounded-lg border bg-slate-50 p-2 text-sm font-bold focus-within:ring-2 focus-within:ring-indigo-600">사진 촬영<input aria-label="사진 촬영" key={'camera-'+fileKey} type="file" disabled={busy} accept="image/jpeg,image/png" capture="environment" onChange={e=>choosePhoto(e.target.files?.[0]||null)} className="sr-only"/></label><label className="flex min-h-12 cursor-pointer items-center justify-center rounded-lg border bg-slate-50 p-2 text-sm font-bold focus-within:ring-2 focus-within:ring-indigo-600">사진 선택<input aria-label="사진 선택" key={'gallery-'+fileKey} type="file" disabled={busy} accept="image/jpeg,image/png" onChange={e=>choosePhoto(e.target.files?.[0]||null)} className="sr-only"/></label></div>{file&&<div className="space-y-1 rounded border p-2"><p className="break-all text-xs">{file.name} · {(file.size/1048576).toFixed(2)} MiB · 원본 유지</p>{preview&&<img src={preview} alt="선택한 원본 점검 사진 미리보기" className="max-h-48 w-full object-contain"/>}<button type="button" disabled={busy} onClick={()=>{setFile(null);setFileKey(v=>v+1);}} className="min-h-11 text-sm underline">선택 사진 제거</button></div>}</div>}
   <div className="space-y-2 border-t pt-3"><p className="text-xs text-slate-600">기기 암호화 보관을 위해 로그인과 다른 복구 암호를 입력하세요. 분실 시 복구할 수 없습니다.</p><label className="block text-sm">별도 복구 암호 (12자 이상)<input type="password" autoComplete="new-password" disabled={busy} value={pass} maxLength={256} onChange={e=>setPass(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label><label className="block text-sm">복구 암호 확인<input type="password" autoComplete="new-password" disabled={busy} value={confirmPass} maxLength={256} onChange={e=>setConfirmPass(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label></div>
   {upload?<button type="button" disabled={busy||!!pending||!outboxReady||queuedCount>=20||pass.length<12||pass!==confirmPass||!file||note.trim().length<2||(!selected&&equipment.trim().length<2)} onClick={()=>prepare(selected?'resubmit':'submit')} className="min-h-12 w-full rounded bg-indigo-700 px-3 font-bold text-white disabled:opacity-50">{busy?'보관·전송 확인 중…':selected?'보완 원본 보관 및 전송':'점검 원본 보관 및 전송'}</button>:<div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!!pending||!outboxReady||pass.length<12||pass!==confirmPass||note.trim().length<2} onClick={()=>prepare('review')} className="min-h-11 rounded bg-indigo-700 px-3 text-white disabled:opacity-50">검토 기록</button><button type="button" disabled={busy||!!pending||!outboxReady||pass.length<12||pass!==confirmPass||note.trim().length<2} onClick={()=>prepare('return')} className="min-h-11 rounded border px-3 disabled:opacity-50">보완 요청</button></div>}
  </div>}
  {(view==='records'||workRole==='executive')&&summary&&<div className="grid grid-cols-3 gap-2 text-sm"><p>본사 검토 대기 <b>{summary.submitted}</b></p><p>보완 요청 <b>{summary.returned}</b></p><p>검토 완료 <b>{summary.reviewed}</b></p></div>}
  {view==='records'&&items&&<details open={workRole==='hq'||!!selected?true:undefined} className="rounded border p-2"><summary className="cursor-pointer py-2 text-sm font-bold">{workRole==='field'?'내 점검기록 및 보완 요청':'검토 대상 기록'} · {items.length}건</summary><ul className="max-h-80 space-y-2 overflow-auto">{items.map(row=><li key={row.id}><button type="button" disabled={busy||!!pending} onClick={()=>{if(discardDraft())void run(async()=>{await inspect(row);if(workRole==='hq'&&row.state==='submitted'&&queuedCount===0)setView('entry');});}} className="w-full rounded-lg border p-3 text-left text-sm"><b>{row.equipment}</b><p>{status[row.state]} · 이력 {row.revision}</p></button></li>)}</ul></details>}
  {selected&&view!=='queue'&&<div className="space-y-2 rounded border p-3"><h3 className="font-bold">{selected.equipment} · {status[selected.state]}</h3><button type="button" disabled={busy||!!pending} onClick={()=>{if(discardDraft()){setSelected(null);setHistory([]);setView(workRole==='field'?'entry':'records');}}} className="min-h-11 underline">기록 닫기</button>{history.map(row=><div key={row.revision} className="space-y-1 border-t pt-2 text-sm"><b>{row.revision} · {actions[row.action]}</b><p>{row.note}</p><p className="text-xs">{row.received_at}</p>{row.media&&<button type="button" disabled={busy||!!pending} onClick={()=>download(row)} className="min-h-11 underline">원본 사진 다운로드</button>}</div>)}</div>}

 </section>;
}
