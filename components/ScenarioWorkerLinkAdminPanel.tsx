import React,{useEffect,useRef,useState} from 'react';
import {QRCodeSVG} from 'qrcode.react';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
import {workerAccessUrl} from '../utils/workerScenarioCandidate';
import {deploymentDimensions} from '../utils/scenarioDeploymentCandidate';
import type {ReviewRow} from '../utils/scenarioDeploymentReview';
import {parseLinkPage,validLinkPending,validLinkAck,linkReceipt,linkBody,type LinkPage,type LinkPending,type LinkTarget} from '../utils/scenarioWorkerLinkAdmin';
const btn='min-h-11 w-full rounded-lg border px-3 py-2 text-sm font-bold disabled:opacity-50';
const fmt=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
type Props={key?:string;site:string;releaseId:string;tenantId:string;userId:string;rows:ReviewRow[];request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void};
export default function ScenarioWorkerLinkAdminPanel({site,releaseId,tenantId,userId,rows,request,onAccessLost}:Props){
 const box=useSafetyOutbox<LinkPending>({kind:'scenario-worker-link',role:'hq',userId,tenantId,siteId:site,releaseId});
 const [candidateId,setCandidateId]=useState(''),[page,setPage]=useState<LinkPage|null>(null),[cursor,setCursor]=useState<string|null>(null),[qr,setQr]=useState<{workerId:string;id:string;url:string;expiresAt:string}|null>(null),[busy,setBusy]=useState(false),[denied,setDenied]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const alive=useRef(false),lock=useRef(false),generation=useRef(0),abort=useRef<AbortController|null>(null);
 const clear=()=>{setPage(null);setQr(null);setCursor(null);};
 const invalidate=()=>{generation.current++;abort.current?.abort();clear();};
 useEffect(()=>{alive.current=true;const hidden=()=>{if(document.visibilityState!=='visible')invalidate();};window.addEventListener('offline',invalidate);document.addEventListener('visibilitychange',hidden);return()=>{alive.current=false;generation.current++;abort.current?.abort();window.removeEventListener('offline',invalidate);document.removeEventListener('visibilitychange',hidden);};},[]);
 useEffect(()=>{if(candidateId&&!rows.some(r=>r.id===candidateId)){invalidate();setCandidateId('');}},[rows,candidateId]);
 useEffect(()=>{if(!page)return;const until=Math.min(Date.parse(page.checkedAt)+60000,page.canIssue?Date.parse(page.startsAt):Infinity,...page.rows.filter(r=>r.link).map(r=>Date.parse(r.link!.expiresAt)));const timer=window.setTimeout(invalidate,Math.max(0,until-Date.now()));return()=>window.clearTimeout(timer);},[page]);
 const guard=(signal:AbortSignal,ticket:number)=>{if(!alive.current||ticket!==generation.current||signal.aborted||!navigator.onLine||document.visibilityState!=='visible')throw Error('서버 확인 미완료 · 암호화 기록 보존');};
 const run=async(fn:(signal:AbortSignal,ticket:number)=>Promise<void>)=>{
  if(!alive.current||lock.current||denied)return;lock.current=true;setBusy(true);setError('');setNotice('');setQr(null);
  const ticket=++generation.current,c=new AbortController();abort.current=c;const timer=window.setTimeout(()=>c.abort(),20000);
  try{guard(c.signal,ticket);await fn(c.signal,ticket);}
  catch(e){if(alive.current&&ticket===generation.current){clear();setError(e instanceof Error?e.message:'서버 확인 실패');if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){setDenied(true);setError('QR 관리 권한 재확인 필요 · 암호화 기록 보존');if(e.status===401)onAccessLost(e);}}}
  finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}
 };
 const call=async(o:TenantWorkspaceRequestOptions,signal:AbortSignal,ticket:number)=>{guard(signal,ticket);const r=await request({...o,resource:'scenario-worker-link-admin',signal});guard(signal,ticket);return r.result;};
 const read=async(id:string,after:string|null,signal:AbortSignal,ticket:number)=>{
  const raw=await call({method:'GET',query:{site,releaseId,candidateId:id,...(after===null?{}:{after})}},signal,ticket);
  const p=parseLinkPage(raw,{site,releaseId,candidateId:id},after);
  if(!p)throw Error('QR 대상 목록 범위 또는 유효기간 불일치');
  return p;
 };
 const load=(after:string|null=null)=>{if(!rows.some(r=>r.id===candidateId))return;clear();void run(async(signal,ticket)=>{const p=await read(candidateId,after,signal,ticket);setCursor(after);setPage(p);});};
 const fresh=!!page&&page.candidateId===candidateId&&Date.parse(page.checkedAt)+60000>Date.now();
 const eligible=fresh&&!!page?.canIssue&&Date.parse(page.startsAt)>Date.now();
 const transmit=async(p:LinkPending,slot:string,receiptOnly:boolean,signal:AbortSignal,ticket:number)=>{
  if(!validLinkPending(p,site,releaseId))throw Error('보관 요청 범위 불일치 · 보존');
  const query={site,releaseId,candidateId:p.candidateId};
  if(!receiptOnly){const a=await call({method:'POST',query,body:linkBody(p)},signal,ticket);if(!validLinkAck(a,p))throw Error('발급·회수 접수 응답 불일치 · 보존');}
  const r=linkReceipt(await call({method:'POST',query,body:linkBody(p,true)},signal,ticket),p);
  if(r!=='received'){setNotice('과거 동일 요청 미확인 · 암호화 기록 보존');return;}
  if(receiptOnly&&!window.confirm('과거 동일 요청 접수 확인 완료. 기기 암호화 요청만 삭제하시겠습니까?')){setNotice('접수 확인 · 기기 보관 유지');return;}
  guard(signal,ticket);await box.ack(slot);guard(signal,ticket);clear();setNotice('서버 접수 확인 완료 · QR 대상 목록을 다시 조회하세요.');
 };
 const send=(r:LinkTarget,action:'issue'|'revoke')=>{
  if(!fresh||!page||busy||lock.current||!box.canSave||!navigator.onLine)return;
  let p:LinkPending;
  const base={site,releaseId,candidateId,requestId:crypto.randomUUID(),workerId:r.workerId};
  if(action==='issue'){
   if(!eligible||r.link)return;
   const expiresAt=new Date(Math.min(Date.now()+3600000,Date.parse(page.startsAt))).toISOString();
   if(Date.parse(expiresAt)<=Date.now()+5000)return;
   p={...base,action,id:crypto.randomUUID(),expiresAt};
  }else{if(!r.link)return;p={...base,action,id:r.link.id};}
  if(!window.confirm(r.name+' ('+r.workerCode+') · '+(action==='issue'?'QR 발급 · 최대 1시간':'QR 회수')+' 요청을 암호화 보관 후 전송하시겠습니까? 실제 평가는 시작되지 않습니다.'))return;
  clear();void run(async(signal,ticket)=>{const slot=await box.save(p);guard(signal,ticket);await transmit(p,slot,false,signal,ticket);});
 };
 const retry=(receipt=false)=>{clear();void run(async(signal,ticket)=>{const {payload,slotId}=await box.restore();guard(signal,ticket);await transmit(payload,slotId,receipt,signal,ticket);});};
 const show=(r:LinkTarget)=>{if(!eligible||!r.link||box.status!=='empty'||Date.parse(r.link.expiresAt)<=Date.now())return;const expected=r.link,after=cursor;clear();void run(async(signal,ticket)=>{
  const p=await read(candidateId,after,signal,ticket);const found=p.rows.find(x=>x.workerId===r.workerId);
  if(!p.canIssue||!found?.link||found.link.id!==expected.id||found.link.expiresAt!==expected.expiresAt||Date.parse(found.link.expiresAt)<=Date.now())throw Error('QR 현재 유효성 미확인 · 목록을 다시 조회하세요.');
  const url=workerAccessUrl(window.location.origin,found.link.id);if(!url)throw Error('QR 접근 주소 확인 실패');
  setPage(p);setCursor(after);setQr({workerId:found.workerId,id:found.link.id,url,expiresAt:found.link.expiresAt});
 });};
 return <section aria-label="개인별 QR 발급 관리" className="min-w-0 space-y-3 rounded-lg border p-3">
  <h3 className="font-bold">개인별 QR 발급 관리</h3><p className="text-xs">기업 책임자 전용 · 언어 선택 확인용 · 실제 평가 비활성. QR은 본인 인증을 대체하지 않습니다.</p>
  {error&&<p role="alert" className="break-words text-sm text-red-700">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
  {!denied&&<>
   <SafetyOutboxControls box={box} busy={busy} onRetry={()=>retry()} allowNew={fresh}/>
   {box.status==='stored'&&<button type="button" className={btn} disabled={busy||!box.canRetry} onClick={()=>retry(true)}>QR 과거 동일 요청 접수 확인</button>}
   <label className="block min-w-0 text-sm">배포 후보<select aria-label="QR 배포 후보" className="block min-h-11 w-full min-w-0 rounded border p-2 text-sm" disabled={busy} value={candidateId} onChange={e=>{invalidate();setCandidateId(e.target.value);}}><option value="">후보 선택</option>{rows.map(r=><option key={r.id} value={r.id}>{deploymentDimensions[r.dimension]} · {r.state==='approve'?'승인 이력':r.state==='revoke'?'회수 이력':'승인 대기'} · {r.id}</option>)}</select></label>
   <button type="button" className={btn} disabled={busy||!candidateId} onClick={()=>load()}>QR 대상 목록 조회</button>
   {page&&<div className="space-y-2 min-w-0">
    <p className="text-sm font-bold">{page.canIssue?'현재 발급 검토 적격':'현재 발급 불가 · 이력 조회 및 회수만 가능'}</p><p className="text-xs">검증 {fmt(page.checkedAt)} KST · 최대 60초 표시 · 발급 유효기간 최대 1시간, 예정 시작 전까지</p>
    {page.rows.map(r=><div key={r.workerId} className="min-w-0 space-y-2 rounded border p-2"><p className="break-words font-bold">{r.name}</p><p className="break-all text-xs">{r.workerCode}</p><p className="text-sm">{r.link?'미회수·미만료 발급 기록 · '+fmt(r.link.expiresAt)+' KST':'발급 가능한 접근 기록 없음'}</p>
    {r.link?<><button type="button" className={btn} disabled={!eligible||busy||box.status!=='empty'} onClick={()=>show(r)}>QR 재검증 및 표시</button><button type="button" className={btn} disabled={!fresh||busy||!box.canSave} onClick={()=>send(r,'revoke')}>QR 회수 요청</button></>:<button type="button" className={btn} disabled={!eligible||busy||!box.canSave} onClick={()=>send(r,'issue')}>개인 QR 발급 요청</button>}
    {qr?.workerId===r.workerId&&qr.id===r.link?.id&&<div data-testid="worker-access-qr" className="space-y-2 rounded border p-2 text-center"><p className="text-sm font-bold">개인 접근 QR · 본인 로그인 필요</p><div className="mx-auto w-fit max-w-full bg-white p-2"><QRCodeSVG value={qr.url} size={180} level="M" marginSize={4} role="img" aria-label="개인 교육 접근 QR 코드 · 본인 로그인 필요" style={{maxWidth:'100%',height:'auto'}}/></div><p className="text-xs">만료: {fmt(qr.expiresAt)} KST</p><p className="text-xs">선택한 근로자에게만 보여주세요. 스캔이 어려우면 QR 링크 복사를 이용하세요.</p><button type="button" className={btn} onClick={()=>void run(async(signal,ticket)=>{const verified=await read(candidateId,cursor,signal,ticket);const l=verified.rows.find(x=>x.workerId===r.workerId)?.link;if(!verified.canIssue||l?.id!==qr.id||l.expiresAt!==qr.expiresAt||Date.parse(l.expiresAt)<=Date.now())throw Error('QR 현재 유효성 미확인');guard(signal,ticket);await navigator.clipboard.writeText(qr.url);guard(signal,ticket);setNotice('링크 복사 완료 · 전달 대상자를 다시 확인하세요.');setPage(verified);})}>QR 링크 복사</button><button type="button" className={btn} onClick={()=>setQr(null)}>QR 닫기</button></div>}
    </div>)}
    {page.nextAfter&&<button type="button" className={btn} disabled={busy} onClick={()=>load(page.nextAfter)}>다음 대상 100명 조회</button>}
    {cursor!==null&&<button type="button" className={btn} disabled={busy} onClick={()=>load()}>첫 페이지</button>}
   </div>}
  </>}
 </section>;
}
