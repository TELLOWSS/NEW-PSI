import React,{useEffect,useRef,useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Item={id:string;equipment:string;state:string;revision:number;created_at:string};
type EventRow={revision:number;action:string;state:string;note:string;media:string|null;sha256:string|null;received_at:string};
type Receipt={id:string;requestId:string;revision:number;state:string;receivedAt:string;sha256:string|null};
type Payload={id:string;requestId:string;expected:number;action:'submit'|'resubmit'|'return'|'review';equipment?:string;note:string;media?:string;base64?:string};
const status:Record<string,string>={submitted:'서버 접수 · 본사 검토 대기',returned:'본사 보완 요청',reviewed:'본사 검토 완료'};
const actions:Record<string,string>={submit:'최초 접수',resubmit:'보완 접수',return:'보완 요청',review:'본사 검토'};
const fileToBase64=(file:File):Promise<string>=>new Promise((resolve,reject)=>{
 const r=new FileReader();r.onerror=()=>reject(new Error('원본 사진 읽기 실패'));r.onabort=r.onerror;r.onload=()=>{if(typeof r.result!=='string'||!r.result.includes(','))reject(new Error('사진 파일 확인 필요'));else resolve(r.result.slice(r.result.indexOf(',')+1));};r.readAsDataURL(file);
});
export default function TenantEquipmentReceiptPanel({siteId,workRole,request,onAccessLost,registerExitGuard}:{key?:string;siteId:string;workRole:string;request:(options:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void;registerExitGuard:(guard:()=>boolean)=>()=>void}){
 const [items,setItems]=useState<Item[]|null>(null),[summary,setSummary]=useState<{submitted:number;returned:number;reviewed:number}|null>(null);
 const [selected,setSelected]=useState<Item|null>(null),[history,setHistory]=useState<EventRow[]>([]);
 const [equipment,setEquipment]=useState(''),[note,setNote]=useState(''),[file,setFile]=useState<File|null>(null),[fileKey,setFileKey]=useState(0);
 const [pending,setPending]=useState<Payload|null>(null),[receipt,setReceipt]=useState<Receipt|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const alive=useRef(true),controller=useRef<AbortController|null>(null),locked=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;controller.current?.abort();};},[]);
 useEffect(()=>registerExitGuard(()=>!(locked.current||pending||file||note.trim()||equipment.trim())||window.confirm('미접수 요청 또는 입력 내용은 이 화면을 벗어나면 사라질 수 있습니다. 원본 파일을 별도 보존하셨습니까?')), [registerExitGuard,pending,file,note,equipment]);
 const call=async(options:TenantWorkspaceRequestOptions)=>request({...options,resource:'equipment-receipts',query:{site:siteId,...options.query},signal:controller.current?.signal});
 const fail=(e:unknown)=>{
  if(!alive.current)return;
  if(e instanceof TenantWorkspaceRequestError&&(e.status===401||e.status===403)){setItems(null);setSummary(null);setSelected(null);setHistory([]);onAccessLost(e);return;}
  if(!(e instanceof TenantWorkspaceRequestError&&e.code==='REQUEST_CANCELLED'))setError(e instanceof Error?e.message:'서버 접수 여부를 확인하지 못했습니다.');
 };
 const run=async(task:()=>Promise<void>)=>{
  if(locked.current)return;locked.current=true;setBusy(true);setError('');controller.current=new AbortController();
  try{await task();}catch(e){fail(e);}finally{locked.current=false;if(alive.current)setBusy(false);}
 };
 const refresh=async()=>{const data=await call({method:'GET'});if(!alive.current)return;if(data.result.role!==workRole)throw new Error('서버에서 역할이 변경되었습니다. 소속을 다시 확인하세요.');setItems(data.result.items||null);setSummary(data.result.summary||null);setSelected(null);setHistory([]);};
 const inspect=async(row:Item)=>{const data=await call({method:'GET',query:{id:row.id}});if(!alive.current)return;if(data.result.role!==workRole)throw new Error('역할 변경을 확인하세요.');setSelected(row);setHistory(data.result.history);};
 const deliver=async(p:Payload)=>{
  const data=await call({method:'POST',body:p});
  if(!alive.current)return;
  if(data.result.id!==p.id||data.result.requestId!==p.requestId||data.result.revision!==p.expected+1)throw new Error('서버 접수번호를 확인하지 못했습니다.');
  setReceipt(data.result);setPending(null);setFile(null);setFileKey(v=>v+1);setNote('');setEquipment('');
  // Receipt has already been confirmed. A failed list refresh is not a failed write.
  try{await refresh();}catch(e){fail(e);}
 };
 const prepare=(action:Payload['action'])=>void run(async()=>{
  if(pending)throw new Error('먼저 미접수 요청을 재확인하거나 명시적으로 폐기하세요.');
  if(note.trim().length<2)throw new Error('점검 또는 검토 내용을 입력하세요.');
  if(action==='submit'&&equipment.trim().length<2)throw new Error('장비명과 식별번호를 입력하세요.');
  if(action!=='submit'&&!selected)throw new Error('서버 기록을 선택하세요.');
  const withFile=action==='submit'||action==='resubmit';
  const p:Payload={id:action==='submit'?crypto.randomUUID():selected!.id,requestId:crypto.randomUUID(),expected:action==='submit'?0:selected!.revision,action,note:note.trim(),...(action==='submit'?{equipment:equipment.trim()}:{})};
  if(withFile){
   if(!file||!['image/jpeg','image/png'].includes(file.type)||file.size<8||file.size>2097152)throw new Error('JPEG 또는 PNG 원본 사진 2MiB 이하만 등록할 수 있습니다. 큰 원본은 삭제하지 말고 별도 보존하세요.');
   p.media=file.type;p.base64=await fileToBase64(file);
  }
  if(!alive.current)return;
  setReceipt(null);setPending(p);await deliver(p);
 });
 const download=(row:EventRow)=>void run(async()=>{
  if(!selected||!row.media||!row.sha256)return;
  const data=await call({method:'GET',query:{id:selected.id,revision:String(row.revision)}});
  if(!alive.current)return;
  const r=data.result;if(r.role!==workRole||r.sha256!==row.sha256||r.media!==row.media)throw new Error('원본과 이력의 해시가 일치하지 않습니다.');
  const bytes=Uint8Array.from(atob(r.base64),(c)=>c.charCodeAt(0));
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  if(hash!==row.sha256)throw new Error('다운로드 원본의 무결성을 확인할 수 없습니다.');
  if(!alive.current)return;
  const url=URL.createObjectURL(new Blob([bytes],{type:r.media}));const a=document.createElement('a');a.href=url;a.download='PSI-'+selected.id+'-r'+row.revision+(r.media==='image/png'?'.png':'.jpg');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 const discardDraft=()=>{if((file||note.trim()||equipment.trim())&&!window.confirm('현재 작성 중인 내용을 지우시겠습니까? 원본 사진은 기기에 별도로 보존해 주세요.'))return false;setFile(null);setFileKey(v=>v+1);setNote('');setEquipment('');return true;};
 const upload=workRole==='field'&&(!selected||selected.state==='returned');
 return <section className="mt-4 space-y-3 rounded-xl border p-4" aria-label="장비 사용전 점검 서버 업무함">
  <h2 className="font-bold">장비 사용전 점검 · 서버 업무함</h2>
  <p className="text-xs text-slate-600">시험 기능 · 원본 JPEG/PNG 2MiB 이하. 접수번호를 확인해야 서버 접수입니다. 화면 이탈 전 원본을 기기에 보존하세요. 본사 검토는 장비의 실제 사용 승인이나 법정 점검을 대체하지 않습니다.</p>
  <button type="button" disabled={busy||!!pending} onClick={()=>{if(discardDraft())void run(refresh);}} className="min-h-11 rounded border px-3">서버 최신 기록 조회</button>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {receipt&&<div role="status" className="space-y-1 rounded border p-3 text-sm"><b>서버 접수 확인 · {status[receipt.state]}</b><p className="break-all">접수번호 {receipt.requestId}</p><p>서버 시각 {receipt.receivedAt} · 이력 {receipt.revision}</p>{receipt.sha256&&<p className="break-all text-xs">원본 SHA-256: {receipt.sha256}</p>}</div>}
  {pending&&<div className="space-y-2 rounded border p-3"><p role="status" className="text-sm font-bold">서버 미확인 · 같은 요청으로 재확인하세요</p><p className="break-all text-xs">{pending.requestId}</p><button type="button" disabled={busy} onClick={()=>void run(()=>deliver(pending))} className="min-h-11 rounded bg-indigo-700 px-3 text-white">동일 요청 재시도</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm('서버에 이미 접수되었을 수 있습니다. 원본 파일을 보존하고 서버 목록에서 확인한 뒤 미접수 요청을 폐기하시겠습니까?'))setPending(null);}} className="ml-2 min-h-11 underline">요청 폐기</button></div>}
  {summary&&<div className="grid grid-cols-3 gap-2 text-sm"><p>본사 검토 대기 <b>{summary.submitted}</b></p><p>보완 요청 <b>{summary.returned}</b></p><p>검토 완료 <b>{summary.reviewed}</b></p></div>}
  {items&&<ul className="max-h-80 space-y-2 overflow-auto">{items.map(row=><li key={row.id}><button type="button" disabled={busy||!!pending} onClick={()=>{if(discardDraft())void run(()=>inspect(row));}} className="w-full rounded-lg border p-3 text-left text-sm"><b>{row.equipment}</b><p>{status[row.state]} · 이력 {row.revision}</p></button></li>)}</ul>}
  {selected&&<div className="space-y-2 rounded border p-3"><h3 className="font-bold">{selected.equipment} · {status[selected.state]}</h3><button type="button" disabled={busy||!!pending} onClick={()=>{if(discardDraft()){setSelected(null);setHistory([]);}}} className="min-h-11 underline">기록 닫기</button>{history.map(row=><div key={row.revision} className="space-y-1 border-t pt-2 text-sm"><b>{row.revision} · {actions[row.action]}</b><p>{row.note}</p><p className="text-xs">{row.received_at}</p>{row.media&&<button type="button" disabled={busy||!!pending} onClick={()=>download(row)} className="min-h-11 underline">원본 사진 다운로드</button>}</div>)}</div>}
  {(upload||(workRole==='hq'&&selected?.state==='submitted'))&&<div className="space-y-2 rounded-lg border p-3">
   {workRole==='field'&&!selected&&<label className="block text-sm">장비명·식별번호<input disabled={busy||!!pending} value={equipment} onChange={e=>setEquipment(e.target.value)} maxLength={160} className="block w-full min-h-11 rounded border p-2"/></label>}
   <label className="block text-sm">{workRole==='hq'?'검토·보완 사유':'사용전 점검 내용'}<textarea disabled={busy||!!pending} value={note} onChange={e=>setNote(e.target.value)} maxLength={1500} className="block w-full rounded border p-2"/></label>
   {upload&&<label className="block text-sm">원본 점검 사진<input key={fileKey} type="file" disabled={busy||!!pending} accept="image/jpeg,image/png" onChange={e=>setFile(e.target.files?.[0]||null)} className="block w-full min-h-11"/></label>}
   {upload?<button type="button" disabled={busy||!!pending||!file||note.trim().length<2||(!selected&&equipment.trim().length<2)} onClick={()=>prepare(selected?'resubmit':'submit')} className="min-h-11 rounded bg-indigo-700 px-3 text-white disabled:opacity-50">{selected?'보완 원본 서버 전송':'점검 원본 서버 전송'}</button>:<div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!!pending||note.trim().length<2} onClick={()=>prepare('review')} className="min-h-11 rounded bg-indigo-700 px-3 text-white disabled:opacity-50">검토 기록</button><button type="button" disabled={busy||!!pending||note.trim().length<2} onClick={()=>prepare('return')} className="min-h-11 rounded border px-3 disabled:opacity-50">보완 요청</button></div>}
  </div>}
 </section>;
}
