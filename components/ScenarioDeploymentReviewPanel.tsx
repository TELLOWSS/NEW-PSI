import React,{useEffect,useRef,useState} from 'react';
import ScenarioWorkerLinkAdminPanel from './ScenarioWorkerLinkAdminPanel';
import {parseDeploymentLineage,type DeploymentLineage} from '../utils/scenarioDeploymentLineage';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
import {deploymentDimensions,deploymentLanguageNames,type DeploymentCandidate} from '../utils/scenarioDeploymentCandidate';
import {parseReviewList,parseReviewDetail,reviewSnapshot,reviewBody,validReviewPending,reviewHash,reviewStamp,sameReview,type ReviewRow,type ReviewDetail,type ReviewPending} from '../utils/scenarioDeploymentReview';
const btn='min-h-11 w-full rounded-lg border px-3 py-2 text-sm font-bold disabled:opacity-50';
const fmt=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
const holdLabels={canonical_withdrawn:'한국어 기준 회수',canonical_held:'한국어 기준 재검토 보류',localization_withdrawn:'언어별 평가자료 회수',localization_held:'언어별 평가자료 재검토 보류',snapshot_recheck_failed:'서버 재점검 불일치',worker_account_changed:'대상 근로자 계정 변경 이력 확인',education_release_revoked:'교육 배포 회수 이력 확인'};
const states={pending:'독립 승인 대기',approve:'승인 이력',revoke:'회수 이력'},eligibility={review_ready:'현재 검토 적격',recheck_required:'재검토 필요',window_started:'예정기간 시작',window_ended:'예정기간 종료',withdrawn:'회수 완료'};
type Props={key?:string;site:string;releaseId:string;userId:string;tenantId:string;candidate:DeploymentCandidate|null;canReconcile?:boolean;onInvalidateCandidate?:()=>void;request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void};
export default function ScenarioDeploymentReviewPanel({site,releaseId,userId,tenantId,candidate,request,onAccessLost,canReconcile=false,onInvalidateCandidate}:Props){
 const box=useSafetyOutbox<ReviewPending>({kind:'scenario-deployment-review',role:'hq',userId,tenantId,siteId:site,releaseId});
 const [rows,setRows]=useState<ReviewRow[]|null>(null),[detail,setDetail]=useState<ReviewDetail|null>(null),[busy,setBusy]=useState(false),[denied,setDenied]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [lineage,setLineage]=useState<DeploymentLineage|null>(null),[qrOpen,setQrOpen]=useState(false);
 const alive=useRef(false),lock=useRef(false),controller=useRef<AbortController|null>(null),generation=useRef(0);
 const clearView=()=>{setRows(null);setDetail(null);setLineage(null);setNotice('');setQrOpen(false);};
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++;controller.current?.abort();};},[]);
 useEffect(()=>{
  const clear=()=>{generation.current++;controller.current?.abort();clearView();};const hidden=()=>{if(document.visibilityState!=='visible')clear();};
  window.addEventListener('offline',clear);document.addEventListener('visibilitychange',hidden);
  return()=>{window.removeEventListener('offline',clear);document.removeEventListener('visibilitychange',hidden);};
 },[]);
 useEffect(()=>{if(!detail)return;const until=Math.min(Date.parse(detail.checkedAt)+60000,detail.eligibility==='review_ready'||detail.eligibility==='recheck_required'?Date.parse(detail.startsAt):Infinity);const t=window.setTimeout(()=>setDetail(null),Math.max(0,Math.min(60000,until-Date.now())));return()=>window.clearTimeout(t);},[detail]);
 const run=async(fn:(signal:AbortSignal,ticket:number)=>Promise<void>)=>{
  if(!alive.current||lock.current||denied)return;lock.current=true;setBusy(true);setError('');setNotice('');
  const ticket=++generation.current,c=new AbortController();controller.current=c;const timer=window.setTimeout(()=>c.abort(),20000);
  try{await fn(c.signal,ticket);}
  catch(e){if(alive.current&&ticket===generation.current){setDetail(null);setLineage(null);setError(e instanceof Error?e.message:'서버 접수 미확인 · 보관 유지');if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){clearView();setDenied(true);setError('배포 후보 접근권한 재확인 필요 · 암호화 기록 보존');if(e.status===401)onAccessLost(e);}}}
  finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}
 };
 const guard=(signal:AbortSignal,ticket:number)=>{if(!alive.current||ticket!==generation.current||signal.aborted||!navigator.onLine||document.visibilityState!=='visible')throw Error('서버 확인 미완료 · 암호화 기록 보존');};
 const call=async(o:TenantWorkspaceRequestOptions,signal:AbortSignal,ticket:number)=>{guard(signal,ticket);const r=await request({...o,resource:'scenario-deployment-review',signal});guard(signal,ticket);return r.result;};
 const read=async(id:string,signal:AbortSignal,ticket:number)=>{const d=parseReviewDetail(await call({method:'GET',query:{site,releaseId,id}},signal,ticket),site,releaseId,id);if(!d)throw Error('저장 후보 원본 또는 범위 불일치');return d;};
 const load=()=>void run(async(signal,ticket)=>{clearView();const r=parseReviewList(await call({method:'GET',query:{site,releaseId}},signal,ticket),site,releaseId);if(!r)throw Error('배포 후보 목록 미확인');setRows(r);});
 const open=(r:ReviewRow)=>void run(async(signal,ticket)=>{setDetail(null);setLineage(null);const d=await read(r.id,signal,ticket);if(d.snapshotHash!==r.snapshotHash)throw Error('후보 원본 해시 불일치');const now=Date.now();if(Date.parse(d.checkedAt)<now-60000||Date.parse(d.checkedAt)>now+5000)throw Error('현재 적격성 확인 시각 불일치');setDetail(d);});
 const openLineage=(r:ReviewRow)=>void run(async(signal,ticket)=>{
  setDetail(null);setLineage(null);
  const raw=await call({method:'GET',query:{site,releaseId,id:r.id,view:'lineage'}},signal,ticket);
  const checked=parseDeploymentLineage(raw,{siteId:site,releaseId,id:r.id,dimension:r.dimension});
  if(!checked)throw Error('배포 후보 계보 범위 또는 연결 검증 실패');
  setLineage(checked);
 });
 const transmit=async(p:ReviewPending,slot:string,receipt:boolean,signal:AbortSignal,ticket:number)=>{
  if(!validReviewPending(p,site,releaseId))throw Error('보관된 후보 요청 범위 불일치 · 보존');
  const a=await call({method:'POST',query:{site,releaseId},body:reviewBody(p,receipt)},signal,ticket);
  if(a?.id!==p.id||a.assessmentEnabled!==false)throw Error('접수 범위 불일치 · 보존');
  if(receipt){
   if(a.action!==p.action||a.verification!=='self_exact'||!reviewStamp(a.checkedAt))throw Error('과거 접수 응답 불일치 · 보존');
   if(a.state==='not_confirmed'&&a.snapshotHash===null&&a.receivedAt===null){setNotice('과거 동일 요청 미확인 · 암호화 기록 보존');return;}
   if(a.state!=='received'||!reviewStamp(a.receivedAt)||Date.parse(a.receivedAt)>Date.parse(a.checkedAt))throw Error('과거 접수 증거 불일치 · 보존');
  }else if(a.state!==(p.action==='submit'?'submitted':p.action)||!reviewStamp(a.receivedAt))throw Error('서버 접수 미확인 · 보존');
  if(!reviewHash(a.snapshotHash)||(p.action!=='submit'&&p.snapshotHash!==a.snapshotHash))throw Error('접수 해시 불일치 · 보존');
  const proof=await read(p.id,signal,ticket);
  if(proof.snapshotHash!==a.snapshotHash||(p.action==='submit'&&!sameReview(proof.snapshot,p.snapshot))||(p.action==='approve'&&!['approve','revoke'].includes(proof.state))||(p.action==='revoke'&&proof.state!=='revoke'))throw Error('저장 원본 확인 불일치 · 보존');
  if(receipt&&!window.confirm('동일 요청의 과거 접수 및 저장 원본 확인 완료. 기기 암호화 요청만 삭제하시겠습니까?')){setNotice('과거 접수 확인 · 기기 보관 유지');return;}
  guard(signal,ticket);await box.ack(slot);if(alive.current&&ticket===generation.current){clearView();setNotice('서버 접수 및 원본 확인 완료 · 현재 상태는 목록을 다시 조회하세요.');}
 };
 const fresh=!!candidate&&candidate.site===site&&candidate.releaseId===releaseId&&Date.parse(candidate.checkedAt)+60000>Date.now()&&Date.parse(candidate.startsAt)>Date.now();
 const freshDetail=!!detail&&Date.parse(detail.checkedAt)+60000>Date.now();
 const send=(action:ReviewPending['action'])=>{
  if(!box.canSave||busy||lock.current||denied)return;
  let p:ReviewPending;
  if(action==='submit'){if(!fresh||!candidate)return;p={requestId:crypto.randomUUID(),site,releaseId,id:crypto.randomUUID(),action,snapshot:reviewSnapshot(candidate)};}
  else{if(!freshDetail||!detail||detail.state==='revoke'||(action==='approve'&&(detail.ownSubmission||detail.state!=='pending'||detail.eligibility!=='review_ready'||Date.parse(detail.startsAt)<=Date.now())))return;p={requestId:crypto.randomUUID(),site,releaseId,id:detail.id,action,snapshotHash:detail.snapshotHash,reasonCode:action==='approve'?'deployment_evidence_verified':'candidate_withdrawn'};}
  if(!window.confirm('배포 후보 '+(action==='submit'?'제출':action==='approve'?'독립 승인':'회수')+' 요청을 암호화 보관 후 전송합니다. 실제 근로자 평가 배포는 하지 않습니다. 계속하시겠습니까?'))return;
  void run(async(signal,ticket)=>{const slot=await box.save(p);guard(signal,ticket);await transmit(p,slot,false,signal,ticket);});
 };
 const reconcile=()=>{
  if(!canReconcile||busy||lock.current||denied||box.status!=='empty'||!navigator.onLine)return;
  if(!window.confirm('선택한 현장·교육 배포의 기존 승인 후보를 재검증합니다. 불일치하면 최초 보류가 영속 기록되며 자동 해제되지 않습니다. 실제 배포는 하지 않습니다. 진행하시겠습니까?'))return;
  clearView();onInvalidateCandidate?.();
  void run(async(signal,ticket)=>{
   const pending=await box.refresh();guard(signal,ticket);if(pending)throw Error('미접수 요청을 먼저 확인하세요. 기존 기록은 보존됩니다.');
   const r=await call({method:'POST',query:{site,releaseId},body:{action:'hold-recheck'}},signal,ticket);
   if(r?.siteId!==site||r.releaseId!==releaseId||r.state!=='held'||r.assessmentEnabled!==false||!Number.isInteger(r.heldCount)||r.heldCount<0||r.heldCount>200)throw Error('재점검 접수 미확인 · 목록을 다시 확인하세요.');
   setNotice('서버 재점검 확인 · 미회수 보류 '+r.heldCount+'건 · 목록을 다시 조회하세요.');
  });
 };
 const retry=(receipt=false)=>void run(async(signal,ticket)=>{const {payload,slotId}=await box.restore();guard(signal,ticket);await transmit(payload,slotId,receipt,signal,ticket);});
 return <section className="min-w-0 space-y-3 rounded-lg border p-3" aria-label="영속 평가 배포 후보 관리">
  <h3 className="font-bold">영속 평가 배포 후보 관리</h3><p className="text-xs">독립 승인 후보만 기록합니다. 승인 이력은 실제 근로자 배포 또는 현재 적격성을 의미하지 않습니다.</p>
  {error&&<p role="alert" className="break-words text-sm text-red-700">{error}</p>}{notice&&<p role="status" className="break-words text-sm">{notice}</p>}
  {denied?<p className="text-sm">현장·계정 목록을 다시 확인하세요. 기존 암호화 기록은 삭제하지 않습니다.</p>:<>
   <SafetyOutboxControls box={box} busy={busy} onRetry={()=>retry()} allowNew={fresh||!!detail}/>
   {box.status==='stored'&&<button type="button" className={btn} disabled={busy||!box.canRetry} onClick={()=>retry(true)}>배포 후보 과거 동일 요청 접수 확인</button>}
   {fresh&&<button type="button" className={btn} disabled={busy||!box.canSave} onClick={()=>send('submit')}>검증된 배포 후보 저장 요청</button>}
   {canReconcile&&<div className="space-y-1 rounded border p-2"><p className="text-xs">기업 책임자 전용 · 선택 교육 배포의 미회수 승인 후보 재검증. 보류 해제나 실제 배포는 하지 않습니다.</p><button type="button" className={btn} disabled={busy||box.status!=='empty'} onClick={reconcile}>승인 후보 영속 재점검 기록</button></div>}
   <button type="button" className={btn} disabled={busy} onClick={load}>영속 배포 후보 목록 조회</button>
   {rows&&<div className="space-y-2"><p className="text-xs">과거 결정 이력 · {rows.length}건 · 상세에서 현재 적격성 확인</p>{rows.map(r=><div key={r.id} className="space-y-1 min-w-0"><button type="button" className={btn+' text-left break-all'} disabled={busy} onClick={()=>open(r)}>{deploymentDimensions[r.dimension]} · {states[r.state]} · {r.id}</button><button type="button" className={btn} disabled={busy} aria-label={'배포 후보 계보 조회 '+r.id} onClick={()=>openLineage(r)}>배포 후보 계보 조회</button></div>)}</div>}
   {canReconcile&&rows&&<details className="min-w-0 rounded border p-2" open={qrOpen} onToggle={e=>setQrOpen(e.currentTarget.open)}><summary className="cursor-pointer font-bold text-sm">개인별 QR 발급 · 기업 책임자</summary>{qrOpen&&!busy&&<ScenarioWorkerLinkAdminPanel key={tenantId+':'+userId+':'+site+':'+releaseId} site={site} releaseId={releaseId} tenantId={tenantId} userId={userId} rows={rows} request={request} onAccessLost={onAccessLost}/>}</details>}
   {lineage&&<section data-testid="scenario-deployment-lineage" className="min-w-0 space-y-2 rounded-lg border p-3"><h4 className="font-bold">배포 후보 교체 계보</h4><p className="text-xs">동일 교육 배포 · {deploymentDimensions[lineage.dimension]} · {lineage.rows.length}개 버전. 과거 메타데이터이며 현재 적격성 또는 실제 배포를 보증하지 않습니다.</p>{lineage.rows.map((r,i)=><div key={r.id} className="min-w-0 space-y-1 rounded border p-2"><p className="font-bold text-sm">버전 {i+1} · {states[r.state]}{r.id===lineage.id?' · 선택 후보':''}</p><p className="break-all text-xs">후보 UUID: {r.id}</p><p className="break-all text-xs">기준 UUID: {r.scenarioId}</p><p className="break-all text-xs">선행 후보: {r.previousCandidateId||'최초 후보'}</p><p className="text-xs">제출: {fmt(r.createdAt)} KST</p>{r.approvedAt&&<p className="text-xs">승인: {fmt(r.approvedAt)} KST</p>}{r.heldAt&&<p className="text-xs">보류: {holdLabels[r.holdReason as keyof typeof holdLabels]} · {fmt(r.heldAt)} KST</p>}{r.withdrawnAt&&<p className="text-xs">회수: {fmt(r.withdrawnAt)} KST</p>}</div>)}<button type="button" className={btn} onClick={()=>setLineage(null)}>배포 후보 계보 닫기</button></section>}
   {detail&&<section data-testid="scenario-deployment-review-detail" className="min-w-0 space-y-2 rounded border p-3">
    <p className="font-bold">{states[detail.state]}</p><p className="font-bold">{eligibility[detail.eligibility]}</p>{detail.holdReason&&detail.heldAt&&<div className="rounded border p-2 text-sm"><b>{detail.state==='revoke'?'과거 보류 기록':'영속 재검토 보류'}</b><p>{holdLabels[detail.holdReason]} · {fmt(detail.heldAt)} KST</p><p className="text-xs">기존 승인 기록을 보존합니다. 새 후보가 필요하면 기존 후보를 회수하고 다시 제출·독립 승인하세요.</p></div>}<p className="text-xs">{detail.ownSubmission?'본인 작성 후보 · 자기 승인 불가':'다른 관리자 작성 후보'}</p><p className="text-sm">{detail.targetCount}명 · {detail.snapshot.languages.length}종 · {fmt(detail.startsAt)} ~ {fmt(detail.endsAt)} KST</p><p className="text-xs">재검증 시각: {fmt(detail.checkedAt)} KST · 최대 60초</p>
    <details className="min-w-0 rounded border p-2"><summary className="cursor-pointer text-sm font-bold">저장 원본 및 언어 버전</summary><p className="break-all text-xs">후보 UUID: {detail.id}</p><p className="break-all text-xs">선행 후보 UUID: {detail.previousCandidateId||'최초 후보'}</p><p className="break-all text-xs">후보 SHA-256: {detail.snapshotHash}</p><p className="break-all text-xs">교육 SHA-256: {detail.snapshot.sourceHash}</p><p className="break-all text-xs">기준 UUID: {detail.snapshot.scenarioId}</p><p className="break-all text-xs">기준 SHA-256: {detail.snapshot.rubricHash}</p><p className="break-all text-xs">대상 SHA-256: {detail.snapshot.cohortHash}</p>{detail.snapshot.languages.map(p=><div className="break-all text-xs" key={p.language}><b>{deploymentLanguageNames[p.language]}</b>{p.localizationId&&<><p>평가 번역: {p.localizationId} / {p.localizedHash}</p><p>교육 번역: {p.translationId} / {p.translationHash}</p></>}</div>)}</details>
    {detail.state==='pending'&&!detail.ownSubmission&&detail.eligibility==='review_ready'&&<button type="button" className={btn} disabled={busy||!box.canSave} onClick={()=>send('approve')}>배포 후보 독립 승인</button>}
    {detail.state!=='revoke'&&<button type="button" className={btn} disabled={busy||!box.canSave} onClick={()=>send('revoke')}>배포 후보 회수</button>}
   </section>}
  </>}
 </section>;
}
