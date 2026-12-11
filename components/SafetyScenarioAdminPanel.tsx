import React,{useCallback,useEffect,useRef,useState} from 'react';
import ScenarioLocalizationPanel from './ScenarioLocalizationPanel';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {validScenarioRubric,scenarioDimension,expectedAction,type ScenarioDimension,type ScenarioRubric} from '../utils/safetyScenarioRubric';
import {validScenarioDraft,draftMatchesScope,scenarioDraftFingerprint,type ScenarioDraft} from '../utils/safetyScenarioDraft';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,sha=/^[0-9a-f]{64}$/;
type Row={id:string;dimension:ScenarioDimension;state:string;rubric_hash:string;opportunity_count:number;own_submission:boolean;review_status:'current'|'recheck_required'|'not_applicable';can_review:boolean};
type Snapshot={siteId:string;releaseId:string;sourceHash:string;sourceTextKo:string;expiresAt:string;revoked:boolean;rows:Row[]};
type Detail={id:string;dimension:ScenarioDimension;rubricHash:string;rubric:ScenarioRubric;state:string;ownSubmission:boolean;reviewReference:string|null;reviewReason:string|null;reviewStatus:Row['review_status'];canReview:boolean};
type Pending={requestId:string;site:string;releaseId:string;sourceHash:string;id:string;dimension:ScenarioDimension;action:'submit'|'approve'|'reject'|'revoke';rubric?:ScenarioRubric;reason?:string;reviewReference?:string;expectedHash?:string};
const names={'hazard-awareness':'위험인지도','stop-work-sensitivity':'작업중지 감수성'};
const states:Record<string,string>={pending:'검수 대기',approve:'승인',reject:'반려',revoke:'회수'};
const blank=(d:ScenarioDimension):ScenarioRubric=>({task:'',zone:'',sourceRef:'',scenario:'',opportunities:[{code:'',criterion:'',prompt:'',choices:['',''],correctIndex:-1,expectedAction:expectedAction(d)}]});
const input='mt-1 block min-h-11 w-full min-w-0 rounded border p-2',button='min-h-11 rounded border px-3 py-2 disabled:opacity-50';
const stable=(v:any):any=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const same=(a:any,b:any)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
export default function SafetyScenarioAdminPanel({sites,userId,tenantId,request,onAccessLost,registerExitGuard}:{sites:{id:string;name:string;active:boolean}[];userId:string;tenantId:string;request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void;registerExitGuard:(g:()=>boolean)=>()=>void}){
 const [site,setSite]=useState(''),[release,setRelease]=useState(''),[snap,setSnap]=useState<Snapshot|null>(null),[detail,setDetail]=useState<Detail|null>(null),[dimension,setDimension]=useState<ScenarioDimension>('hazard-awareness'),[rubric,setRubric]=useState<ScenarioRubric>(blank('hazard-awareness')),[reason,setReason]=useState(''),[reference,setReference]=useState(''),[attest,setAttest]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const box=useSafetyOutbox<Pending>({kind:'scenario-admin',role:'hq',userId,tenantId,siteId:site,releaseId:release.trim().toLowerCase()});
 const draftBox=useSafetyOutbox<ScenarioDraft>({kind:'scenario-draft',role:'hq',userId,tenantId,siteId:site,releaseId:release.trim().toLowerCase()});
 const [localizationOpen,setLocalizationOpen]=useState(false);
 const localizationGuard=useRef<(()=>boolean)|null>(null);
 const registerLocalizationGuard=useCallback((guard:()=>boolean)=>{localizationGuard.current=guard;return()=>{if(localizationGuard.current===guard)localizationGuard.current=null;};},[]);
 const [checkpoint,setCheckpoint]=useState<{slotId:string;fingerprint:string}|null>(null);
 const alive=useRef(false),lock=useRef(false),ctrl=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;ctrl.current?.abort();};},[]);
 const valid=sites.some(s=>s.active&&s.id===site)&&uuid.test(release.trim()),releaseId=release.trim().toLowerCase();
 const ctx=snap?{site,releaseId,sourceHash:snap.sourceHash,dimension}:null;
 const fingerprint=ctx?scenarioDraftFingerprint(ctx,rubric):'';
 const checkpointCurrent=!!checkpoint&&draftBox.status==='stored'&&checkpoint.fingerprint===fingerprint&&!!fingerprint;
 const dirty=(!same(rubric,blank(dimension))&&!checkpointCurrent)||!!reason||!!reference||attest;
 const canLeave=()=>!lock.current&&(!localizationGuard.current||localizationGuard.current())&&(!dirty||window.confirm('마지막 암호화 저장 이후 편집한 내용은 보존되지 않습니다. 이동하시겠습니까?'));
 useEffect(()=>registerExitGuard(canLeave),[dirty,registerExitGuard]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty||lock.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const reset=()=>{setLocalizationOpen(false);setCheckpoint(null);setSnap(null);setDetail(null);setRubric(blank(dimension));setReason('');setReference('');setAttest(false);setError('');setNotice('');};
 const run=async(fn:(signal:AbortSignal)=>Promise<void>)=>{if(lock.current||!alive.current)return;lock.current=true;setBusy(true);setError('');setNotice('');const c=new AbortController();ctrl.current=c;const timer=window.setTimeout(()=>c.abort(),20000);try{await fn(c.signal);}catch(e){if(alive.current){setError(e instanceof Error?e.message:'서버 기록 미확인');if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){reset();setError(e.message);if(e.status===401)onAccessLost(e);}}}finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}};
 const call=async(o:TenantWorkspaceRequestOptions,signal:AbortSignal)=>{if(!navigator.onLine)throw Error('오프라인 · 기기 보관 기록을 유지합니다.');const r=await request({...o,resource:'safety-scenarios',signal});if(!alive.current||signal.aborted)throw Error('조회 또는 접수 미확인');return r.result;};
 const load=()=>void run(async signal=>{if(!valid||!canLeaveForEdit())return;reset();const d=await call({method:'GET',query:{site,releaseId}},signal);if(d?.siteId!==site||d.releaseId!==releaseId||d.definitionVersion!=='safety-scenario-v1-pilot'||d.assessmentEnabled!==false||!sha.test(d.sourceHash)||typeof d.sourceTextKo!=='string'||!Number.isFinite(Date.parse(d.expiresAt))||typeof d.revoked!=='boolean'||!Array.isArray(d.rows)||d.rows.length>100||d.rows.some((r:any)=>!uuid.test(r.id)||!scenarioDimension(r.dimension)||!sha.test(r.rubric_hash)||!Object.prototype.hasOwnProperty.call(states,r.state)||typeof r.own_submission!=='boolean'||!Number.isInteger(r.opportunity_count)||r.opportunity_count<1||r.opportunity_count>20||typeof r.can_review!=='boolean'||(r.can_review&&(r.state!=='pending'||r.own_submission))||!(r.state==='approve'?['current','recheck_required']:['not_applicable']).includes(r.review_status)))throw Error('평가자료 목록 미확인');setSnap(d);});
 const saveDraft=()=>void run(async()=>{
  if(!ctx||!valid||detail||box.status!=='empty'||snap?.revoked||Date.parse(snap!.expiresAt)<=Date.now()||!draftBox.canSave)throw Error('현재 초안 저장 범위를 확인하세요.');
  const d:ScenarioDraft={...ctx,requestId:crypto.randomUUID(),savedAt:new Date().toISOString(),rubric:structuredClone(rubric)};
  if(!validScenarioDraft(d))throw Error('초안 내용 또는 크기를 확인하세요.');
  const slotId=await draftBox.save(d);
  if(alive.current){setCheckpoint({slotId,fingerprint:scenarioDraftFingerprint(d,d.rubric)});setNotice('시나리오 초안 암호화 저장 완료 · 서버 미제출');}
 });
 const restoreDraft=(discard=false)=>void run(async signal=>{
  if(!valid||box.status!=='empty')throw Error('미접수 요청을 먼저 확인하세요.');
  const {payload,slotId}=await draftBox.restore();
  if(!validScenarioDraft(payload)||payload.site!==site||payload.releaseId!==releaseId)throw Error('초안 범위 불일치 · 보관 유지');
  if(discard){if(!window.confirm('암호화된 미제출 초안 1건을 삭제하시겠습니까?'))return;await draftBox.ack(slotId);setCheckpoint(null);setNotice('보관 초안 삭제 완료');return;}
  if(!ctx||detail||!draftMatchesScope(payload,ctx))throw Error('교육 원문 또는 배포가 변경되었습니다. 초안 보관 유지');
  const d=await call({method:'GET',query:{site,releaseId}},signal);
  if(d?.siteId!==site||d.releaseId!==releaseId||d.definitionVersion!=='safety-scenario-v1-pilot'||d.assessmentEnabled!==false||d.sourceHash!==payload.sourceHash||d.revoked!==false||!Number.isFinite(Date.parse(d.expiresAt))||Date.parse(d.expiresAt)<=Date.now())throw Error('현재 승인 범위 또는 교육 원문이 변경되었습니다. 초안 보관 유지');
  if(!canLeaveForEdit())return;
  setDimension(payload.dimension);setRubric(structuredClone(payload.rubric));setCheckpoint({slotId,fingerprint:scenarioDraftFingerprint(payload,payload.rubric)});setNotice('시나리오 초안 복원 완료 · 서버 미제출');
 });
 const canLeaveForEdit=()=> (!localizationGuard.current||localizationGuard.current())&&(!dirty||window.confirm('미제출 편집 내용을 지우시겠습니까?'));
 const readDetail=async(p:{id:string;dimension:ScenarioDimension;sourceHash:string},signal:AbortSignal)=>{const d=await call({method:'GET',query:{site,releaseId,id:p.id,dimension:p.dimension,sourceHash:p.sourceHash}},signal);if(d?.id!==p.id||d.dimension!==p.dimension||d.sourceHash!==p.sourceHash||d.definitionVersion!=='safety-scenario-v1-pilot'||d.assessmentEnabled!==false||!sha.test(d.rubricHash)||!validScenarioRubric(p.dimension,d.rubric)||!Object.prototype.hasOwnProperty.call(states,d.state)||typeof d.ownSubmission!=='boolean'||d.opportunityCount!==d.rubric.opportunities.length||typeof d.canReview!=='boolean'||(d.canReview&&(d.state!=='pending'||d.ownSubmission))||!(d.state==='approve'?['current','recheck_required']:['not_applicable']).includes(d.reviewStatus))throw Error('평가 원본 미확인');return d as Detail;};
 const open=(r:Row)=>{if(!snap||!canLeaveForEdit())return;void run(async signal=>{setCheckpoint(null);setDetail(null);setReason('');setReference('');setAttest(false);setRubric(blank(dimension));const d=await readDetail({id:r.id,dimension:r.dimension,sourceHash:snap.sourceHash},signal);if(d.rubricHash!==r.rubric_hash)throw Error('원본 버전 불일치');setDetail(d);});};
 const validatePending=(p:Pending)=>{
  if(!valid||p.site!==site||p.releaseId!==releaseId||!uuid.test(p.requestId)||!uuid.test(p.id)||!sha.test(p.sourceHash)||!scenarioDimension(p.dimension)||!['submit','approve','reject','revoke'].includes(p.action)||(p.action==='submit'?!validScenarioRubric(p.dimension,p.rubric):(!sha.test(p.expectedHash||'')||typeof p.reason!=='string'||p.reason.trim().length<10||p.reason.length>1000||typeof p.reviewReference!=='string'||p.reviewReference.trim().length<5||p.reviewReference.length>300)))throw Error('저장된 요청 범위 또는 원본 불일치');
 };
 const transmit=async(p:Pending,slot:string,signal:AbortSignal)=>{
  validatePending(p);
  const {id,dimension,sourceHash,action}=p;
  const d=await call({method:'POST',query:{site,releaseId},body:{id,dimension,sourceHash,action,...(action==='submit'?{rubric:p.rubric}:{reason:p.reason,reviewReference:p.reviewReference})}},signal);
  if(d?.id!==id||d.state!==(action==='submit'?'submitted':action)||!sha.test(d.rubricHash)||(action!=='submit'&&d.rubricHash!==p.expectedHash))throw Error('서버 접수 미확인 · 원본 보존');
  const proof=await readDetail({id,dimension,sourceHash},signal);
  if(proof.rubricHash!==d.rubricHash||(action==='submit'?!same(proof.rubric,p.rubric):proof.state!==action||proof.reviewReason!==p.reason||proof.reviewReference!==p.reviewReference))throw Error('서버 원본 확인 불일치 · 보관함 유지');
  await box.ack(slot);if(alive.current){reset();setNotice('서버 원본 확인 완료 · 목록을 다시 조회하세요.');}
 };
 const send=(action:Pending['action'])=>{if(!snap||!box.canSave||!valid)return;const submit=action==='submit';if(submit&&!(draftBox.status==='empty'||(draftBox.status==='stored'&&checkpoint)))return;if(submit?!validScenarioRubric(dimension,rubric):!detail||(action!=='revoke'&&!detail.canReview)||!attest||reason.trim().length<10||reference.trim().length<5)return;if(!window.confirm('검수 기준 및 자료에 개인정보가 없음을 확인했습니다. 원본을 보관 후 전송하시겠습니까?'))return;
  const p:Pending={requestId:crypto.randomUUID(),site,releaseId,sourceHash:snap.sourceHash,id:submit?crypto.randomUUID():detail!.id,dimension:submit?dimension:detail!.dimension,action,...(submit?{rubric:structuredClone(rubric)}:{reason:reason.trim(),reviewReference:reference.trim(),expectedHash:detail!.rubricHash})};
  void run(async signal=>{const slot=await box.save(p);if(submit&&checkpoint&&draftBox.status==='stored'){await draftBox.ack(checkpoint.slotId);setCheckpoint(null);}await transmit(p,slot,signal);});
 };
 const retry=()=>void run(async signal=>{const {payload,slotId}=await box.restore();await transmit(payload,slotId,signal);});
 const checkReceipt=()=>void run(async signal=>{
  if(!window.confirm('보관된 동일 요청의 과거 서버 접수 사실만 확인합니다. 새 승인이나 제출은 하지 않습니다. 계속하시겠습니까?'))return;
  const {payload:p,slotId}=await box.restore();validatePending(p);
  const {id,dimension,sourceHash,action}=p;
  const d=await call({method:'POST',query:{site,releaseId},body:{id,dimension,sourceHash,action:'receipt-'+action,...(action==='submit'?{rubric:p.rubric}:{reason:p.reason,reviewReference:p.reviewReference})}},signal);
  if(d?.id!==id||d.action!==action)throw Error('접수 확인 범위 불일치 · 보관 유지');
  if(d.state==='not_confirmed')throw Error('동일 접수 기록 미확인 · 암호화 보관 유지');
  if(d.state!=='received'||!sha.test(d.rubricHash)||!Number.isFinite(Date.parse(d.receivedAt))||(action!=='submit'&&d.rubricHash!==p.expectedHash))throw Error('서버 접수 증거 불일치 · 보관 유지');
  if(!window.confirm('동일 요청의 과거 접수가 확인되었습니다. 서버 원본은 유지되며, 기기 미접수 요청만 삭제합니다. 삭제하시겠습니까?')){setNotice('과거 서버 접수 확인 · 기기 보관 유지');return;}
  await box.ack(slotId);if(alive.current){reset();setNotice('과거 서버 접수 확인 완료 · 현재 승인 상태는 목록에서 재확인하세요.');}
 });
 const edit=(patch:Partial<ScenarioRubric>)=>setRubric(r=>({...r,...patch}));
 const change=(i:number,patch:Partial<ScenarioRubric['opportunities'][number]>)=>setRubric(r=>({...r,opportunities:r.opportunities.map((x,j)=>i===j?{...x,...patch}:x)}));
 const live=!!snap&&!snap.revoked&&Date.parse(snap.expiresAt)>Date.now(),disabled=busy||box.status!=='empty';
 if(localizationOpen&&detail&&snap)return <details open className="space-y-3 rounded-lg border p-3"><summary className="cursor-pointer font-bold">위험인지도 · 작업중지 평가 기준 관리</summary><button type="button" className={button} onClick={()=>{if(!localizationGuard.current||localizationGuard.current())setLocalizationOpen(false);}}>한국어 기준 상세로 돌아가기</button><ScenarioLocalizationPanel scope={{site,releaseId,scenarioId:detail.id,dimension:detail.dimension,sourceHash:snap.sourceHash,rubricHash:detail.rubricHash}} rubric={detail.rubric} userId={userId} tenantId={tenantId} request={request} onAccessLost={onAccessLost} registerExitGuard={registerLocalizationGuard}/></details>;
 return <details className="space-y-3 rounded-lg border p-3"><summary className="cursor-pointer font-bold">위험인지도 · 작업중지 평가 기준 관리</summary>
  <p className="text-xs">한국어 평가 기준 작성·독립 검수 후보입니다. 실제 근로자 평가·점수·배포는 비활성화되어 있습니다. 신규 승인·반려에는 별도 자격 관리에서 승인된 동일 현장·지표의 유효한 검수 자격이 필요합니다. 기존 승인 회수는 안전조치를 위해 자격 만료와 별개로 허용합니다.</p>
  <label className="block text-sm">현장<select aria-label="시나리오 현장" className={input} disabled={busy} value={site} onChange={e=>{if(canLeave()){reset();setSite(e.target.value);}}}><option value="">현장 선택</option>{sites.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
  <label className="block text-sm">교육 배포 UUID<input aria-label="시나리오 배포 UUID" className={input} disabled={busy} maxLength={36} value={release} onChange={e=>{if(canLeave()){reset();setRelease(e.target.value);}}}/></label>
  <button type="button" className={button} disabled={!valid||busy} onClick={load}>평가 기준 목록 조회</button>
  {error&&<p role="alert" className="text-sm text-red-700 break-words">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
  {valid&&<><SafetyOutboxControls box={box} busy={busy} onRetry={retry} allowNew={!!snap}/>{box.status==='stored'&&<button type="button" className={button+' w-full'} disabled={busy||!box.canRetry} onClick={checkReceipt}>과거 동일 요청 접수 사실 확인</button>}</>}
  {valid&&<details className="space-y-2 rounded border p-3"><summary className="cursor-pointer font-bold text-sm">미제출 시나리오 초안 암호화 보관</summary><p className="text-xs">초안 1건 수동 저장 · 제출 요청과 분리 · 암호 분실 또는 브라우저 데이터 삭제 시 복구 불가</p><p className="text-sm">{draftBox.status==='stored'?'보관된 시나리오 초안 1건 · 서버 미제출':draftBox.status==='empty'?'보관된 시나리오 초안 없음':'초안 보관 상태 확인 필요'}</p>{(draftBox.status==='stored'||(draftBox.status==='empty'&&!!snap&&!detail))&&<label className="block text-sm">시나리오 초안 복구 암호<input aria-label="시나리오 초안 복구 암호" type="password" autoComplete="new-password" maxLength={256} className={input} value={draftBox.pass} disabled={busy} onChange={e=>draftBox.setPass(e.target.value)}/></label>}{draftBox.status==='empty'&&!!snap&&!detail&&<><label className="block text-sm">시나리오 초안 복구 암호 확인<input aria-label="시나리오 초안 복구 암호 확인" type="password" autoComplete="new-password" maxLength={256} className={input} value={draftBox.confirm} disabled={busy} onChange={e=>draftBox.setConfirm(e.target.value)}/></label><button type="button" className={button} disabled={busy||!draftBox.canSave||box.status!=='empty'||!live||!dirty} onClick={saveDraft}>미제출 시나리오 초안 저장</button></>}{draftBox.status==='stored'&&<><button type="button" className={button} disabled={busy||!draftBox.canRetry||box.status!=='empty'||!live||!!detail} onClick={()=>restoreDraft()}>시나리오 초안 복원</button><button type="button" className={button} disabled={busy||!draftBox.canRetry||box.status!=='empty'} onClick={()=>restoreDraft(true)}>보관 시나리오 초안 삭제</button></>}<button type="button" className={button} disabled={busy||draftBox.status==='checking'} onClick={()=>{void draftBox.refresh().catch(e=>setError(e.message));}}>시나리오 초안 상태 확인</button></details>}
  {snap&&<><details><summary className="cursor-pointer text-sm">교육 원문 및 승인 기준</summary><p className="whitespace-pre-wrap break-words text-sm">{snap.sourceTextKo}</p><p className="break-all text-xs">{snap.sourceHash}</p></details>
   <p className="text-xs">{live?'작성·검수 가능':'배포 종료 또는 회수 · 신규 작성 및 승인 불가'}</p>
   <div className="space-y-2">{snap.rows.map(r=><button type="button" key={r.id} className={button+' block w-full text-left break-all'} disabled={busy} onClick={()=>open(r)}>{names[r.dimension]} · {states[r.state]}{r.review_status==='recheck_required'?' · 재검토 필요':''} · {r.opportunity_count}기회 · {r.id}</button>)}</div>
   {detail?<div className="space-y-2 rounded border p-3"><b>{names[detail.dimension]} · {states[detail.state]}</b>{detail.reviewStatus==='recheck_required'&&<p role="status" className="rounded border border-amber-600 p-2 text-sm">검수 자격 변경·만료 또는 권한 상실로 재검토 필요 · 기존 승인은 이력으로 보존합니다. 해당 자료의 사용을 보류하고 기존 승인 회수 후 새 버전을 독립 검수하세요.</p>}{detail.state==='pending'&&!detail.ownSubmission&&!detail.canReview&&<p className="text-xs">현재 해당 지표의 유효한 검수 자격이 확인되지 않습니다.</p>}<p className="text-sm break-words">{detail.rubric.task} · {detail.rubric.zone}</p><p className="break-words text-sm">{detail.rubric.scenario}</p><p className="break-words text-xs">근거: {detail.rubric.sourceRef}</p>
   {detail.rubric.opportunities.map(o=><div key={o.code} className="rounded border p-2 break-words text-sm"><b>{o.code} · {o.criterion}</b><p>{o.prompt}</p>{o.choices.map((v,i)=><p key={i}>{i+1}. {v}{i===o.correctIndex?' · 정답':''}</p>)}</div>)}
   <details className="rounded border p-2"><summary className="cursor-pointer text-xs font-bold">접수 감사용 자료 식별정보</summary><p className="break-all text-xs">시나리오 UUID: {detail.id}</p><p className="break-all text-xs">원본 SHA-256: {detail.rubricHash}</p><p className="text-xs">지정 관리자에게 필요한 식별정보만 전달하세요. 복구 암호와 문항 원본은 전달하지 않습니다.</p></details>
   {detail.reviewReference&&<p className="text-xs break-words">기존 검수 근거: {detail.reviewReference} · {detail.reviewReason}</p>}
   <button type="button" className={button+' w-full'} disabled={busy||box.status!=='empty'} onClick={()=>{if(canLeaveForEdit()){setReason('');setReference('');setAttest(false);setLocalizationOpen(true);}}}>다국어 평가자료 관리 열기</button>
   <button type="button" className={button} disabled={busy} onClick={()=>{if(canLeaveForEdit()){setDetail(null);setReason('');setReference('');setAttest(false);}}}>신규 기준 작성</button>
   {((detail.state==='pending'&&!detail.ownSubmission&&detail.canReview&&live)||detail.state==='approve')&&<><label className="block text-sm">검수 근거·자격 확인 문서 참조<input className={input} maxLength={300} value={reference} disabled={disabled} onChange={e=>setReference(e.target.value)}/></label><label className="block text-sm">검수 사유<textarea className={input} maxLength={1000} value={reason} disabled={disabled} onChange={e=>setReason(e.target.value)}/></label><label className="flex gap-2 items-start text-sm"><input type="checkbox" checked={attest} disabled={disabled} onChange={e=>setAttest(e.target.checked)}/>검수자 자격과 기준문서를 직접 확인했습니다. 시스템 자동 자격 인증은 아닙니다.</label>
   { (detail.state==='pending'?['approve','reject']:['revoke']).map(a=><button key={a} type="button" className={button} disabled={disabled||!box.canSave||!attest||reason.trim().length<10||reference.trim().length<5} onClick={()=>send(a as Pending['action'])}>{states[a]}</button>)}</>}
   </div>:live&&<div className="space-y-2 rounded border p-3">
   <label className="block text-sm">지표<select aria-label="시나리오 지표" className={input} value={dimension} disabled={disabled} onChange={e=>{if(canLeaveForEdit()&&scenarioDimension(e.target.value)){setCheckpoint(null);setDimension(e.target.value);setRubric(blank(e.target.value));}}}>{Object.entries(names).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   {(['task','zone','sourceRef','scenario'] as const).map((k,i)=><label key={k} className="block text-sm">{['작업·공종','작업구간','기준문서 참조','평가 상황'][i]}<textarea aria-label={['작업·공종','작업구간','기준문서 참조','평가 상황'][i]} className={input} maxLength={k==='scenario'?2000:300} disabled={disabled} value={rubric[k]} onChange={e=>edit({[k]:e.target.value})}/></label>)}
   {rubric.opportunities.map((o,i)=><fieldset key={i} className="space-y-2 rounded border p-2" disabled={disabled}><legend className="font-bold text-sm">판단 기회 {i+1}</legend>{(['code','criterion','prompt'] as const).map((k,j)=><label key={k} className="block text-sm">{['기회 코드','판단 기준','질문'][j]}<input aria-label={['기회 코드','판단 기준','시나리오 질문'][j]+' '+(i+1)} className={input} maxLength={k==='code'?40:500} value={o[k]} onChange={e=>change(i,{[k]:e.target.value})}/></label>)}
   {o.choices.map((v,j)=><label key={j} className="block text-sm">선택지 {j+1}<input aria-label={'시나리오 '+(i+1)+' 선택지 '+(j+1)} className={input} value={v} maxLength={300} onChange={e=>change(i,{choices:o.choices.map((x,k)=>k===j?e.target.value:x)})}/></label>)}
   <button type="button" className={button} disabled={o.choices.length>=4} onClick={()=>change(i,{choices:[...o.choices,'']})}>선택지 추가</button><button type="button" className={button} disabled={o.choices.length<=2} onClick={()=>change(i,{choices:o.choices.slice(0,-1),correctIndex:-1})}>마지막 선택지 제거</button>
   <label className="block text-sm">정답 선택<select aria-label={'시나리오 정답 '+(i+1)} className={input} value={o.correctIndex} onChange={e=>change(i,{correctIndex:Number(e.target.value)})}><option value={-1}>직접 선택</option>{o.choices.map((_,j)=><option key={j} value={j}>{j+1}번</option>)}</select></label><button type="button" className={button} disabled={rubric.opportunities.length===1} onClick={()=>edit({opportunities:rubric.opportunities.filter((_,j)=>j!==i)})}>판단 기회 제거</button></fieldset>)}
   <button type="button" className={button} disabled={disabled||rubric.opportunities.length>=20} onClick={()=>edit({opportunities:[...rubric.opportunities,...blank(dimension).opportunities]})}>판단 기회 추가</button>
   <button type="button" className={button+' w-full font-bold'} disabled={disabled||!box.canSave||!(draftBox.status==='empty'||(draftBox.status==='stored'&&!!checkpoint))||!validScenarioRubric(dimension,rubric)} onClick={()=>send('submit')}>시나리오 독립 검수 요청</button>
   </div>}</>}
 </details>;
}
