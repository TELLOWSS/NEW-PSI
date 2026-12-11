import React,{useEffect,useRef,useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
import {scenarioDimension,type ScenarioDimension} from '../utils/safetyScenarioRubric';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,sha=/^[0-9a-f]{64}$/;
const actions=[['submit','제출'],['approve','승인'],['reject','반려'],['revoke','회수']];
const purposes=[['ack_lost','접수 응답 유실'],['access_revoked','계정 권한 상실'],['release_expired','배포 만료'],['version_withdrawn','승인 회수']];
type Query={site:string;releaseId:string;auditId:string;scenarioId:string;dimension:ScenarioDimension;action:string;rubricHash:string;purpose:string};
type Receipt={auditId:string;scenarioId:string;action:string;state:'received'|'not_confirmed';receivedAt:string|null;checkedAt:string;verification:'metadata_only'};
export default function ScenarioReceiptCheckPanel({sites,request,onAccessLost,registerExitGuard}:{sites:{id:string;name:string;active:boolean}[];request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void;registerExitGuard:(g:()=>boolean)=>()=>void}){
 const [site,setSite]=useState(''),[release,setRelease]=useState(''),[scenarioId,setScenarioId]=useState(''),[rubricHash,setHash]=useState(''),[dimension,setDimension]=useState<ScenarioDimension>('hazard-awareness'),[action,setAction]=useState('submit'),[purpose,setPurpose]=useState('access_revoked'),[pending,setPending]=useState<Query|null>(null),[result,setResult]=useState<Receipt|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false),alive=useRef(false),ctrl=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;ctrl.current?.abort();};},[]);
 useEffect(()=>registerExitGuard(()=>!lock.current&&(!pending||window.confirm('미확인 감사번호를 기록한 뒤 이동하시겠습니까?'))),[pending,registerExitGuard]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(lock.current||pending){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[pending]);
 const clear=()=>{setResult(null);setError('');setPending(null);};
 const valid=sites.some(s=>s.active&&s.id===site)&&uuid.test(release.trim())&&uuid.test(scenarioId.trim())&&sha.test(rubricHash.trim());
 const run=async(p:Query)=>{
  if(lock.current||!alive.current||!sites.some(s=>s.active&&s.id===p.site))return;
  lock.current=true;setBusy(true);setPending(p);setResult(null);setError('');
  const c=new AbortController();ctrl.current=c;const timer=window.setTimeout(()=>c.abort(),20000);
  try{
   const r=await request({resource:'scenario-receipt-check',method:'POST',query:{site:p.site,releaseId:p.releaseId},body:{auditId:p.auditId,scenarioId:p.scenarioId,dimension:p.dimension,action:p.action,rubricHash:p.rubricHash,purpose:p.purpose},signal:c.signal});
   if(!alive.current)return;if(c.signal.aborted)throw Error('감사 결과 미확인');
   const d=r.result;if(d?.auditId!==p.auditId||d.scenarioId!==p.scenarioId||d.action!==p.action||d.verification!=='metadata_only'||!['received','not_confirmed'].includes(d.state)||!Number.isFinite(Date.parse(d.checkedAt))||(d.state==='received'?!Number.isFinite(Date.parse(d.receivedAt)):d.receivedAt!==null))throw Error('감사 결과 불일치 · 동일 감사번호로 재확인');
   setResult(d);setPending(null);
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'감사 결과 미확인');if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){setPending(null);setResult(null);setRelease('');setScenarioId('');setHash('');if(e.status===401)onAccessLost(e);}}}
  finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}
 };
 const start=()=>{if(valid&&!pending&&window.confirm('업무상 과거 행위의 메타데이터만 확인하며 조회 이력이 보존됩니다. 계속하시겠습니까?'))void run({site,releaseId:release.trim().toLowerCase(),auditId:crypto.randomUUID(),scenarioId:scenarioId.trim().toLowerCase(),dimension,action,rubricHash:rubricHash.trim(),purpose});};
 const disabled=busy||!!pending,style='mt-1 block min-h-11 w-full min-w-0 rounded border p-2',button='min-h-11 rounded border px-3 disabled:opacity-50',kst=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
 return <details className="space-y-3 rounded-lg border p-3"><summary className="cursor-pointer font-bold">시나리오 접수 감사 · 지정 관리자 확인</summary>
 <p className="text-xs">기존 행위의 자료 UUID·원본 해시·행위 유형을 확인합니다. 타인의 동일 요청·자격·현재 승인 상태를 보증하지 않으며 원본·답안·작성자·검수 사유·복구 암호를 요청하거나 반환하지 않습니다.</p>
 <label className="block text-sm">현장<select aria-label="시나리오 감사 현장" className={style} disabled={disabled} value={site} onChange={e=>{clear();setSite(e.target.value);}}><option value="">현장 선택</option>{sites.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label className="block text-sm">교육 배포 UUID<input aria-label="시나리오 감사 배포 UUID" className={style} disabled={disabled} value={release} maxLength={36} onChange={e=>{clear();setRelease(e.target.value);}}/></label>
 <label className="block text-sm">시나리오 UUID<input aria-label="감사 시나리오 UUID" className={style} disabled={disabled} value={scenarioId} maxLength={36} onChange={e=>{clear();setScenarioId(e.target.value);}}/></label>
 <label className="block text-sm">서버 원본 해시<input aria-label="감사 시나리오 원본 해시" className={style} disabled={disabled} value={rubricHash} maxLength={64} onChange={e=>{clear();setHash(e.target.value);}}/></label>
 <label className="block text-sm">지표<select aria-label="시나리오 감사 지표" className={style} disabled={disabled} value={dimension} onChange={e=>{if(scenarioDimension(e.target.value)){clear();setDimension(e.target.value);}}}><option value="hazard-awareness">위험인지도</option><option value="stop-work-sensitivity">작업중지 감수성</option></select></label>
 <label className="block text-sm">기존 행위<select aria-label="시나리오 감사 행위" className={style} disabled={disabled} value={action} onChange={e=>{clear();setAction(e.target.value);}}>{actions.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="block text-sm">확인 사유<select aria-label="시나리오 감사 사유" className={style} disabled={disabled} value={purpose} onChange={e=>{clear();setPurpose(e.target.value);}}>{purposes.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <button type="button" className={button} disabled={disabled||!valid} onClick={start}>시나리오 접수 감사 확인</button>
 {error&&<p role="alert" className="text-sm break-words text-red-700">{error}</p>}
 {pending&&<div className="rounded border p-2 space-y-2 text-sm"><p className="break-all">미확인 감사번호: {pending.auditId}</p><button type="button" className={button} disabled={busy} onClick={()=>void run(pending)}>동일 시나리오 감사 재확인</button><button type="button" className={button} disabled={busy} onClick={()=>{if(window.confirm('감사번호를 기록한 후 초기화하시겠습니까?'))clear();}}>감사 화면 초기화</button></div>}
 {result&&<div role="status" className="rounded border p-3 space-y-1 text-sm"><b>{result.state==='received'?'과거 서버 행위 기록 확인 · 메타데이터 한정':'확인 시점의 일치 기록 미확인'}</b><p className="break-all">감사번호: {result.auditId}</p><p>확인 시각: {kst(result.checkedAt)} KST</p>{result.receivedAt&&<p>기록 시각: {kst(result.receivedAt)} KST</p>}<p className="text-xs">권한을 복구하거나 기기 보관 자료를 삭제하지 않습니다. 본인의 동일 요청 확인과 별개입니다.</p></div>}
 </details>;
}
