import React,{useEffect,useRef,useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const purposes=[['ack_lost','접수 응답 유실'],['release_expired','교육 배포 만료'],['access_revoked','계정 접근권한 회수'],['version_withdrawn','평가·번역 승인 회수']];
type Query={site:string;releaseId:string;requestId:string;purpose:string;auditId:string};
type Receipt={auditId:string;requestId:string;state:'received'|'not_found';receivedAt:string|null;checkedAt:string};
export default function QuizReceiptCheckPanel({sites,request,onAccessLost,registerExitGuard}:{registerExitGuard?:(guard:()=>boolean)=>()=>void;sites:{id:string;name:string;active:boolean}[];request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void}){
 const [site,setSite]=useState(''),[release,setRelease]=useState(''),[requestId,setRequestId]=useState(''),[purpose,setPurpose]=useState('ack_lost'),[pending,setPending]=useState<Query|null>(null),[receipt,setReceipt]=useState<Receipt|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false),alive=useRef(false),ctrl=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;ctrl.current?.abort();};},[]);
 useEffect(()=>registerExitGuard?.(()=>!lock.current&&(!pending||window.confirm('접수 확인 결과 미확인 상태입니다. 감사번호를 기록한 후 이동하시겠습니까?'))),[registerExitGuard,pending]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(lock.current||pending){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[pending]);
 const valid=sites.some(s=>s.id===site&&s.active)&&uuid.test(release.trim())&&uuid.test(requestId.trim());
 const clear=()=>{setReceipt(null);setError('');setPending(null);};
 const run=async(p:Query)=>{if(lock.current||!alive.current)return;lock.current=true;setBusy(true);setPending(p);setReceipt(null);setError('');const c=new AbortController();ctrl.current=c;const timer=window.setTimeout(()=>c.abort(),20000);
  try{const r=await request({resource:'quiz-receipt-check',method:'POST',query:{site:p.site,releaseId:p.releaseId},body:{auditId:p.auditId,requestId:p.requestId,purpose:p.purpose},signal:c.signal});
   if(!alive.current||c.signal.aborted)return;const d=r.result;if(d?.auditId!==p.auditId||d.requestId!==p.requestId||!['received','not_found'].includes(d.state)||!Number.isFinite(Date.parse(d.checkedAt))||(d.state==='received'?!Number.isFinite(Date.parse(d.receivedAt)):d.receivedAt!==null))throw Error('감사 결과를 확인할 수 없습니다. 동일 요청으로 재확인하세요.');
   setReceipt(d);setPending(null);
  }catch(e){if(alive.current){if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){setPending(null);setReceipt(null);setRelease('');setRequestId('');if(e.status===401)onAccessLost(e);}setError(e instanceof Error?e.message:'접수 확인 결과 미확인');}}
  finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}
 };
 const start=()=>{if(!valid||pending||!window.confirm('권한이 있는 업무상 접수 확인이며 조회 결과와 사유가 감사기록에 남습니다. 진행하시겠습니까?'))return;void run({site,releaseId:release.trim().toLowerCase(),requestId:requestId.trim().toLowerCase(),purpose,auditId:crypto.randomUUID()});};
 const disabled=busy||!!pending,style='mt-1 block min-h-11 w-full rounded border p-2',button='min-h-11 rounded border px-3 disabled:opacity-50';
 const kst=(v:string)=>new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
 return <details className="space-y-3 rounded-lg border p-3"><summary className="cursor-pointer font-bold">본사 접수 사실 확인 · 감사기록</summary>
 <p className="text-xs">지정된 본사 운영자만 기존 서버 접수 사실을 확인합니다. 근로자 이름·답안·점수·정답·복구 암호를 조회하지 않으며, 회수된 계정을 복구하거나 새 응답을 등록하지 않습니다.</p>
 <label className="block text-sm">현장<select aria-label="접수 확인 현장" className={style} disabled={disabled} value={site} onChange={e=>{clear();setSite(e.target.value);}}><option value="">현장 선택</option>{sites.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label className="block text-sm">교육 배포 UUID<input className={style} maxLength={36} disabled={disabled} value={release} onChange={e=>{clear();setRelease(e.target.value);}}/></label>
 <label className="block text-sm">기존 응답 요청 UUID<input className={style} maxLength={36} disabled={disabled} value={requestId} onChange={e=>{clear();setRequestId(e.target.value);}}/></label>
 <label className="block text-sm">확인 사유<select aria-label="접수 확인 사유" className={style} value={purpose} disabled={disabled} onChange={e=>{clear();setPurpose(e.target.value);}}>{purposes.map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label>
 <button type="button" className={button} disabled={disabled||!valid} onClick={start}>접수 사실 확인 및 감사 기록</button>
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 {pending&&<div className="space-y-2 rounded border p-2 text-sm"><p>조회 결과 미확인 · 동일 감사번호로 재시도하세요.</p><p className="break-all">감사번호: {pending.auditId}</p><button type="button" disabled={busy} className={button} onClick={()=>void run(pending)}>동일 감사 요청 재확인</button><button type="button" disabled={busy} className={button} onClick={()=>{if(window.confirm('조회 결과 미확인 상태입니다. 감사번호를 기록한 뒤 화면을 초기화하시겠습니까?'))clear();}}>화면 초기화</button></div>}
 {receipt&&<div role="status" className="space-y-1 rounded border p-3 text-sm"><b>{receipt.state==='received'?'서버 원본 접수 확인':'확인 시점의 서버 접수 기록 없음'}</b><p>확인 시각: {kst(receipt.checkedAt)} KST</p>{receipt.receivedAt&&<p>접수 시각: {kst(receipt.receivedAt)} KST</p>}<p className="break-all">감사번호: {receipt.auditId}</p><p className="break-all">응답 요청번호: {receipt.requestId}</p><p className="text-xs">접수 확인은 법정 교육 이수나 평가 점수 인정과 별개입니다. 접수 기록 없음은 확인 시점 기준이며 기기 원본을 자동 삭제하지 않습니다.</p></div>}
 </details>;
}
