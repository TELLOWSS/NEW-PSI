import React,{useEffect,useRef,useState} from 'react';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {blankScenarioLocalization,validScenarioLocalization,scenarioLanguage,type ScenarioLocalization} from '../utils/safetyScenarioLocalization';
import {validLocalizationDraft,localizationDraftMatchesScope,localizationDraftFingerprint,type LocalizationDraft,type LocalizationDraftContext} from '../utils/scenarioLocalizationDraft';
import {type ScenarioRubric,type ScenarioDimension} from '../utils/safetyScenarioRubric';
import {parseLocalizationLineage,type LocalizationLineage} from '../utils/scenarioLocalizationLineage';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
const languages:Record<string,string>={vi:'베트남어',zh:'중국어',th:'태국어',km:'캄보디아어',uz:'우즈베크어',id:'인도네시아어',mn:'몽골어',ru:'러시아어',my:'미얀마어',kk:'카자흐어',bn:'벵골어'};
const labels:Record<string,string>={pending:'검수 대기',approve:'승인',reject:'반려',revoke:'회수'};
const holdLabels:Record<string,string>={language_revoked:'언어 자격 회수',safety_revoked:'안전 자격 회수',canonical_withdrawn:'한국어 기준 회수',canonical_held:'한국어 기준 보류',translation_withdrawn:'교육 번역 회수',language_not_current:'언어 검수 자격 미충족',canonical_not_current:'한국어 평가 기준 미충족',translation_not_current:'교육 번역 유효성 미충족',release_not_current:'교육 배포 유효성 미충족'};
const validHold=(r:unknown,t:unknown,s:unknown)=>r===null?t===null:typeof r==='string'&&Object.prototype.hasOwnProperty.call(holdLabels,r)&&stamp(t)&&(s==='approve'||s==='revoke');
const id=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const hash=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const ref=(x:unknown):x is string=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_-]{4,79}$/.test(x);
const stamp=(x:unknown)=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const state=(x:unknown)=>typeof x==='string'&&Object.prototype.hasOwnProperty.call(labels,x);
const stable=(x:any):any=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const same=(a:any,b:any)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
type Scope={site:string;releaseId:string;scenarioId:string;dimension:ScenarioDimension;sourceHash:string;rubricHash:string};
type Row={id:string;language:string;translation_id:string;translation_hash:string;localized_hash:string;created_at:string;own_submission:boolean;state:string;hold_reason:string|null;held_at:string|null};
type Translation={id:string;language:string;body_hash:string;body:string};
type Qualification={id:string;language:string;evidence_ref:string;expires_at:string};
type Detail={id:string;language:string;translationId:string;translationHash:string;localizedHash:string;localized:ScenarioLocalization;state:string;ownSubmission:boolean;reviewEligible:boolean;holdReason:string|null;heldAt:string|null};
type Pending={requestId:string;scope:Scope;body:Record<string,any>;translationHash:string;expectedHash?:string};
function validPending(p:any,scope:Scope,rubric:ScenarioRubric):p is Pending{
 if(!p||!['body,requestId,scope,translationHash','body,expectedHash,requestId,scope,translationHash'].includes(Object.keys(p).sort().join(','))||!id(p.requestId)||!same(p.scope,scope)||!hash(p.translationHash)||!p.body||!id(p.body.id))return false;
 const b=p.body,keys=Object.keys(b).sort().join(',');
 if(b.action==='submit')return keys==='action,id,language,localized,translationId'&&scenarioLanguage(b.language)&&id(b.translationId)&&validScenarioLocalization(b.localized,rubric)&&p.expectedHash===undefined;
 return hash(p.expectedHash)&&(b.action==='revoke'?keys==='action,id,reasonCode'&&b.reasonCode==='version_withdrawn':keys==='action,id,languageEvidenceReference,reasonCode'&&ref(b.languageEvidenceReference)&&((b.action==='approve'&&b.reasonCode==='equivalence_verified')||(b.action==='reject'&&b.reasonCode==='equivalence_insufficient')));
}
export default function ScenarioLocalizationPanel({scope,rubric,userId,tenantId,request,onAccessLost,registerExitGuard}:{scope:Scope;rubric:ScenarioRubric;userId:string;tenantId:string;request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void;registerExitGuard:(g:()=>boolean)=>()=>void}){
 const {site,releaseId,scenarioId,dimension,sourceHash,rubricHash}=scope;
 const [rows,setRows]=useState<Row[]|null>(null),[translations,setTranslations]=useState<Translation[]>([]),[qualifications,setQualifications]=useState<Qualification[]>([]),[current,setCurrent]=useState(false),[detail,setDetail]=useState<Detail|null>(null),[language,setLanguage]=useState('vi'),[translationId,setTranslationId]=useState(''),[localized,setLocalized]=useState<ScenarioLocalization>(()=>blankScenarioLocalization(rubric)),[qualificationId,setQualificationId]=useState(''),[attest,setAttest]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const box=useSafetyOutbox<Pending>({kind:'scenario-localization',role:'hq',userId,tenantId,siteId:site,releaseId});
 const draftBox=useSafetyOutbox<LocalizationDraft>({kind:'scenario-localization-draft',role:'hq',userId,tenantId,siteId:site,releaseId});
 const [lineage,setLineage]=useState<LocalizationLineage|null>(null);
 const [checkpoint,setCheckpoint]=useState<{slotId:string;fingerprint:string}|null>(null);
 const alive=useRef(false),lock=useRef(false),ctrl=useRef<AbortController|null>(null);
 const selected=translations.find(t=>t.id===translationId&&t.language===language);
 const draftContext:LocalizationDraftContext|null=selected&&scenarioLanguage(language)?{scope,language,translationId,translationHash:selected.body_hash}:null;
 const fingerprint=draftContext?localizationDraftFingerprint(draftContext,localized):'';
 const checkpointCurrent=!!checkpoint&&draftBox.status==='stored'&&!!fingerprint&&checkpoint.fingerprint===fingerprint;
 const dirty=((!!translationId||!same(localized,blankScenarioLocalization(rubric)))&&!checkpointCurrent)||attest||!!qualificationId;
 const canLeave=()=>!lock.current&&(!dirty||window.confirm('미제출 번역 편집 내용은 보존되지 않습니다. 이동하시겠습니까?'));
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;ctrl.current?.abort();};},[]);
 useEffect(()=>registerExitGuard(canLeave),[dirty,registerExitGuard]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(lock.current||dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const resetForm=()=>{setLineage(null);setCheckpoint(null);setDetail(null);setTranslationId('');setLocalized(blankScenarioLocalization(rubric));setQualificationId('');setAttest(false);};
 const clear=()=>{setRows(null);setCurrent(false);setTranslations([]);setQualifications([]);resetForm();};
 const call=async(o:TenantWorkspaceRequestOptions,signal:AbortSignal)=>{if(!navigator.onLine||signal.aborted||!alive.current)throw Error('조회 또는 접수 미확인 · 기기 기록 보존');const r=await request({...o,signal});if(!alive.current||signal.aborted)throw Error('조회 또는 접수 미확인');return r.result;};
 const run=async(fn:(s:AbortSignal)=>Promise<void>)=>{if(lock.current||!alive.current)return;lock.current=true;setBusy(true);setError('');setNotice('');const c=new AbortController();ctrl.current=c;const t=window.setTimeout(()=>c.abort(),20000);try{await fn(c.signal);}catch(e){if(alive.current){setError(e instanceof Error?e.message:'서버 확인 실패');if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){clear();if(e.status===401)onAccessLost(e);}}}finally{window.clearTimeout(t);lock.current=false;if(alive.current)setBusy(false);}};
 const read=async(locId:string,signal:AbortSignal):Promise<Detail>=>{
  const d=await call({resource:'scenario-localizations',method:'GET',query:{...scope,id:locId}},signal);
  if(d?.id!==locId||d.scenarioId!==scenarioId||d.sourceHash!==sourceHash||d.rubricHash!==rubricHash||!scenarioLanguage(d.language)||!id(d.translationId)||!hash(d.translationHash)||!hash(d.localizedHash)||!validScenarioLocalization(d.localized,rubric)||!state(d.state)||typeof d.ownSubmission!=='boolean'||typeof d.reviewEligible!=='boolean'||(d.reviewEligible&&(d.state!=='approve'||d.holdReason!==null))||!validHold(d.holdReason,d.heldAt,d.state)||d.assessmentEnabled!==false)throw Error('번역 상세 원본 불일치');
  return {id:d.id,language:d.language,translationId:d.translationId,translationHash:d.translationHash,localizedHash:d.localizedHash,localized:d.localized,state:d.state,ownSubmission:d.ownSubmission,reviewEligible:d.reviewEligible,holdReason:d.holdReason,heldAt:d.heldAt};
 };
 const evidence=async(signal:AbortSignal)=>{
  const d=await call({resource:'scenario-localizations',method:'GET',query:scope},signal);
  if(d?.scenarioId!==scenarioId||d.rubricHash!==rubricHash||d.assessmentEnabled!==false||typeof d.canonicalCurrent!=='boolean'||!Array.isArray(d.rows)||d.rows.length>200)throw Error('번역 목록 원본 미확인');
  const seen=new Set<string>();const list:Row[]=d.rows.map((x:any)=>{if(!id(x?.id)||seen.has(x.id)||!scenarioLanguage(x.language)||!id(x.translation_id)||!hash(x.translation_hash)||!hash(x.localized_hash)||!stamp(x.created_at)||typeof x.own_submission!=='boolean'||!state(x.state)||!validHold(x.hold_reason,x.held_at,x.state))throw Error('번역 목록 불일치');seen.add(x.id);return {id:x.id,language:x.language,translation_id:x.translation_id,translation_hash:x.translation_hash,localized_hash:x.localized_hash,created_at:x.created_at,own_submission:x.own_submission,state:x.state,hold_reason:x.hold_reason,held_at:x.held_at};});
  const tr=await call({resource:'education-translations',method:'GET',query:{site,releaseId}},signal);
  if(tr?.sourceHash!==sourceHash||!Array.isArray(tr.rows)||tr.rows.length>201)throw Error('승인 교육 번역 미확인');
  const trs:Translation[]=tr.rows.filter((x:any)=>x.state==='approve'&&scenarioLanguage(x.language)&&id(x.id)&&hash(x.body_hash)&&typeof x.body==='string').map((x:any)=>({id:x.id,language:x.language,body_hash:x.body_hash,body:x.body}));
  const q=await call({resource:'scenario-language-qualifications',method:'GET',query:{site}},signal);
  if(q?.siteId!==site||q.definitionVersion!=='scenario-language-v1-pilot'||!Array.isArray(q.rows)||q.rows.length>1000)throw Error('언어 검수 자격 미확인');
  const qs:Qualification[]=q.rows.filter((x:any)=>x.own_submission===true&&x.reviewer_id===userId&&x.dimension===dimension&&x.state==='approve'&&x.current===true&&scenarioLanguage(x.language)&&id(x.id)&&ref(x.evidence_ref)&&stamp(x.expires_at)&&Date.parse(x.expires_at)>Date.now()).map((x:any)=>({id:x.id,language:x.language,evidence_ref:x.evidence_ref,expires_at:x.expires_at}));
  return {list,trs,qs,current:d.canonicalCurrent};
 };
 const saveDraft=()=>void run(async()=>{
  if(detail||!current||!draftContext||!draftBox.canSave||box.status!=='empty')throw Error('현재 번역 초안 저장 범위를 확인하세요.');
  const payload:LocalizationDraft={...draftContext,requestId:crypto.randomUUID(),savedAt:new Date().toISOString(),localized:structuredClone(localized)};
  if(!validLocalizationDraft(payload,rubric))throw Error('번역 초안 구조 또는 크기를 확인하세요.');
  const slotId=await draftBox.save(payload);
  if(alive.current){setCheckpoint({slotId,fingerprint:localizationDraftFingerprint(payload,payload.localized)});setNotice('번역 초안 기기 암호화 저장 완료 · 서버 미제출');}
 });
 const restoreDraft=(discard=false)=>void run(async signal=>{
  if(box.status!=='empty')throw Error('미접수 제출 요청을 먼저 확인하세요.');
  const {payload,slotId}=await draftBox.restore();
  if(!validLocalizationDraft(payload)||!localizationDraftMatchesScope(payload,scope))throw Error('다른 시나리오 또는 원본 버전의 초안 · 보관 유지');
  if(discard){
   if(!window.confirm('해당 기기의 암호화 미제출 초안 1건을 삭제합니까? 서버 원본은 변경하지 않습니다.'))return;
   await draftBox.ack(slotId);setCheckpoint(null);setNotice('보관 번역 초안 삭제 완료');return;
  }
  if(!validLocalizationDraft(payload,rubric))throw Error('한국어 기준 문항 구조 불일치 · 초안 보관 유지');
  const e=await evidence(signal);
  if(!e.current||!e.trs.some(t=>t.id===payload.translationId&&t.language===payload.language&&t.body_hash===payload.translationHash))throw Error('한국어 기준 또는 승인 교육 번역 변경 · 초안 보관 유지');
  if(dirty&&!window.confirm('현재 편집 내용을 보관된 초안으로 대체하시겠습니까?'))return;
  resetForm();setRows(e.list);setTranslations(e.trs);setQualifications(e.qs);setCurrent(e.current);setLanguage(payload.language);setTranslationId(payload.translationId);setLocalized(payload.localized);
  setCheckpoint({slotId,fingerprint:localizationDraftFingerprint(payload,payload.localized)});setNotice('번역 초안 복원 완료 · 아직 서버 미제출');
 });
 const load=()=>{if(!canLeave())return;void run(async signal=>{clear();const e=await evidence(signal);setRows(e.list);setTranslations(e.trs);setQualifications(e.qs);setCurrent(e.current);});};
 const open=(r:Row)=>{if(!canLeave())return;void run(async signal=>{resetForm();const d=await read(r.id,signal);if(d.localizedHash!==r.localized_hash||d.translationId!==r.translation_id||d.translationHash!==r.translation_hash||d.language!==r.language)throw Error('목록과 상세 원본 불일치');setDetail(d);});};
 const openLineage=(r:Row)=>{if(!canLeave()||!['approve','revoke'].includes(r.state))return;void run(async signal=>{
  resetForm();const d=await call({resource:'scenario-localizations',method:'GET',query:{...scope,id:r.id,view:'lineage'}},signal);
  const history=parseLocalizationLineage(d,{site,releaseId,scenarioId,dimension,localizationId:r.id,language:r.language});if(!history)throw Error('버전 계보 범위 또는 순서 미확인');
  setLineage(history);
 });};
 const transmit=async(p:Pending,slot:string,signal:AbortSignal)=>{
  if(!validPending(p,scope,rubric))throw Error('암호화 요청 범위 또는 원본 불일치');
  const b=p.body,e=await evidence(signal);
  if(b.action==='submit'){if(!e.current||!e.trs.some(t=>t.id===b.translationId&&t.language===b.language&&t.body_hash===p.translationHash))throw Error('한국어 기준 또는 승인 교육 번역 변경 · 요청 보존');}
  else{
   const fresh=await read(b.id,signal);
   if(fresh.localizedHash!==p.expectedHash||fresh.translationHash!==p.translationHash)throw Error('검수 원본 변경 · 요청 보존');
   if(b.action==='approve'||b.action==='reject'){
    if(fresh.ownSubmission||!e.qs.some(q=>q.language===fresh.language&&q.evidence_ref===b.languageEvidenceReference))throw Error('독립 언어 검수 자격 미확인 · 요청 보존');
    if(b.action==='approve'&&(!e.current||!e.trs.some(t=>t.id===fresh.translationId&&t.body_hash===fresh.translationHash&&t.language===fresh.language)))throw Error('승인 원본 변경 · 요청 보존');
   }
  }
  const ack=await call({resource:'scenario-localizations',method:'POST',query:scope,body:b},signal);
  if(ack?.id!==b.id||ack.state!==(b.action==='submit'?'submitted':b.action)||!hash(ack.localizedHash)||(p.expectedHash&&p.expectedHash!==ack.localizedHash))throw Error('접수 응답 불일치 · 요청 보존');
  const after=await read(b.id,signal);
  if(after.localizedHash!==ack.localizedHash||after.translationHash!==p.translationHash||(b.action==='submit'?after.state!=='pending'||!after.ownSubmission||after.language!==b.language||after.translationId!==b.translationId||!same(after.localized,b.localized):after.state!==b.action))throw Error('서버 원본 또는 현재 처리 상태 불일치 · 요청 보존');
  await box.ack(slot);clear();setNotice('다국어 평가자료 서버 원본 확인 완료 · 목록을 다시 조회하세요.');
 };
 const q=qualifications.find(x=>x.id===qualificationId&&x.language===detail?.language&&Date.parse(x.expires_at)>Date.now());
 const send=(action:string)=>{if(!box.canSave||busy||!rows)return;let p:Pending;
  if(action==='submit'){if(!current||!selected||!validScenarioLocalization(localized,rubric)||!(draftBox.status==='empty'||checkpointCurrent))return;p={requestId:crypto.randomUUID(),scope,translationHash:selected.body_hash,body:{action,id:crypto.randomUUID(),language,translationId,localized}};}
  else{if(!detail||!attest||(action!=='revoke'&&(!q||detail.ownSubmission||detail.state!=='pending'))||(action==='revoke'&&detail.state!=='approve'))return;p={requestId:crypto.randomUUID(),scope,translationHash:detail.translationHash,expectedHash:detail.localizedHash,body:{action,id:detail.id,reasonCode:action==='approve'?'equivalence_verified':action==='reject'?'equivalence_insufficient':'version_withdrawn',...(action==='revoke'?{}:{languageEvidenceReference:q!.evidence_ref})}};}
  if(!window.confirm('원본·번역 및 검수 근거를 확인했습니다. 암호화 보관 후 전송하시겠습니까?'))return;
  void run(async signal=>{const slot=await box.save(p);
   // Only the exact restored/saved draft may be removed, and only after the submission is durably encrypted.
   if(action==='submit'&&checkpointCurrent&&checkpoint){await draftBox.ack(checkpoint.slotId);setCheckpoint(null);}
   await transmit(p,slot,signal);});
 };
 const retry=()=>void run(async signal=>{const {payload,slotId}=await box.restore();await transmit(payload,slotId,signal);});
 const checkReceipt=()=>void run(async signal=>{
  const {payload,slotId}=await box.restore();
  if(!validPending(payload,scope,rubric))throw Error('암호화 요청 범위 또는 원본 불일치 · 요청 보존');
  const b=payload.body;
  const receipt=await call({resource:'scenario-localizations',method:'POST',query:scope,body:{...b,action:'receipt-'+b.action,translationHash:payload.translationHash,...(payload.expectedHash?{localizedHash:payload.expectedHash}:{})}},signal);
  if(receipt?.id!==b.id||receipt.action!==b.action||receipt.verification!=='self_exact'||!stamp(receipt.checkedAt)||!['received','not_confirmed'].includes(receipt.state)||(receipt.state==='received'?(!stamp(receipt.receivedAt)||Date.parse(receipt.receivedAt)>Date.parse(receipt.checkedAt)):receipt.receivedAt!==null))throw Error('과거 접수 응답 불일치 · 요청 보존');
  if(receipt.state!=='received'){setNotice('과거 동일 요청 접수 미확인 · 암호화 요청 보존 · 재전송하지 않았습니다.');return;}
  await box.ack(slotId);clear();setNotice('과거 동일 요청 서버 접수 확인 · 현재 승인 또는 사용 가능 상태를 의미하지 않습니다. 목록을 다시 조회하세요.');
 });
 const disabled=busy||box.status!=='empty',input='mt-1 block min-h-11 w-full min-w-0 rounded border p-2',btn='min-h-11 rounded border px-3 py-2 disabled:opacity-50';
 const edit=(k:'task'|'zone'|'scenario',v:string)=>setLocalized(x=>({...x,[k]:v}));
 const editQuestion=(i:number,v:string)=>setLocalized(x=>({...x,opportunities:x.opportunities.map((o,j)=>j===i?{...o,prompt:v}:o)}));
 const editChoice=(i:number,j:number,v:string)=>setLocalized(x=>({...x,opportunities:x.opportunities.map((o,k)=>k===i?{...o,choices:o.choices.map((c,n)=>n===j?{...c,text:v}:c)}:o)}));
 const comparison=(label:string,ko:string,translated:string,editValue?:(v:string)=>void,max=300)=><div className="grid gap-2 md:grid-cols-2"><div className="min-w-0 rounded border p-2 text-sm break-words"><b className="text-xs">한국어 · {label}</b><p className="whitespace-pre-wrap">{ko}</p></div><div className="min-w-0 rounded border p-2 text-sm break-words"><b className="text-xs">{label} · {languages[detail?.language||language]}</b>{editValue?<textarea aria-label={'번역 '+label} className={input} maxLength={max} value={translated} disabled={disabled} onChange={e=>editValue(e.target.value)}/>:<p lang={detail?.language||language} className="whitespace-pre-wrap">{translated}</p>}</div></div>;
 return <section className="space-y-3 rounded border p-3"><b>다국어 평가자료 작성·비교 검수</b><p className="text-xs">한국어 문항 코드·선택지 위치 고정. 의미와 난이도는 독립 검수자가 직접 확인합니다. 근로자 배포·점수 비활성.</p>
 <button type="button" className={btn} disabled={busy} onClick={load}>다국어 평가자료 목록 조회</button>
 {error&&<p role="alert" className="text-sm text-red-700 break-words">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
 <SafetyOutboxControls box={box} busy={busy} onRetry={retry} allowNew={!!rows}/>
 {box.status==='stored'&&<div className="space-y-1 rounded border p-2"><p className="text-xs">재전송 없이 본인의 과거 동일 서버 행위만 확인합니다. 원본 및 현재 승인 상태를 변경하지 않습니다.</p><button type="button" className="min-h-11 w-full rounded border px-3 py-2 disabled:opacity-50" disabled={busy||!box.canRetry} onClick={checkReceipt}>과거 동일 요청 접수 확인</button></div>}
 <details className="space-y-2 rounded border p-3"><summary className="cursor-pointer font-bold text-sm">미제출 번역 초안 암호화 보관</summary><p className="text-xs">배포 범위별 초안 1건 수동 저장 · 제출 요청과 별도 · 암호 분실 또는 브라우저 데이터 삭제 시 복구 불가.</p><p className="text-sm">{draftBox.status==='stored'?'보관된 번역 초안 1건 · 서버 미제출':draftBox.status==='empty'?'보관된 번역 초안 없음':'초안 보관 상태 확인 필요'}</p>{draftBox.status==='stored'&&!checkpointCurrent&&<p className="text-xs">보관 초안과 현재 편집 내용이 다릅니다. 기존 초안 복원 또는 명시 삭제 후 새로 저장하세요.</p>}{(draftBox.status==='stored'||(draftBox.status==='empty'&&!!draftContext&&!detail))&&<label className="block text-sm">번역 초안 복구 암호<input aria-label="번역 초안 복구 암호" type="password" autoComplete="new-password" maxLength={256} className={input} value={draftBox.pass} disabled={busy} onChange={e=>draftBox.setPass(e.target.value)}/></label>}{draftBox.status==='empty'&&!!draftContext&&!detail&&<><label className="block text-sm">번역 초안 복구 암호 확인<input aria-label="번역 초안 복구 암호 확인" type="password" autoComplete="new-password" maxLength={256} className={input} value={draftBox.confirm} disabled={busy} onChange={e=>draftBox.setConfirm(e.target.value)}/></label><button type="button" className={btn} disabled={busy||!current||!draftBox.canSave||box.status!=='empty'||!dirty} onClick={saveDraft}>미제출 번역 초안 저장</button></>}{draftBox.status==='stored'&&<><button type="button" className={btn} disabled={busy||!draftBox.canRetry||box.status!=='empty'} onClick={()=>restoreDraft()}>번역 초안 복원</button><button type="button" className={btn} disabled={busy||!draftBox.canRetry||box.status!=='empty'} onClick={()=>restoreDraft(true)}>보관 번역 초안 삭제</button></>}<button type="button" className={btn} disabled={busy||draftBox.status==='checking'} onClick={()=>void draftBox.refresh().catch(e=>setError(e.message))}>번역 초안 상태 확인</button></details>
 {rows&&<><p className="text-xs">{current?'현재 한국어 기준 검토 후보':'한국어 기준 사용 보류 · 신규 등록/승인 불가'}</p>{rows.map(r=><div key={r.id} className="rounded border p-2 space-y-1 min-w-0"><button className={btn+' w-full text-left break-all'} type="button" disabled={busy} onClick={()=>open(r)}>{languages[r.language]} · {labels[r.state]}{r.hold_reason?' · '+(r.state==='revoke'?'과거 보류':'재검토 보류')+' · '+holdLabels[r.hold_reason]:''} · {r.id}</button>{['approve','revoke'].includes(r.state)&&<button type="button" className={btn+' w-full'} disabled={busy} onClick={()=>openLineage(r)}>버전 계보 조회</button>}</div>)}
 {lineage?<section className="space-y-3 rounded border p-3 text-sm min-w-0" aria-label="다국어 평가자료 버전 계보"><b>다국어 평가자료 버전 계보 · {languages[lineage.language]}</b><p className="text-xs">동일 현장·교육 배포·평가 지표·언어의 승인 이력입니다. 과거 기록만 표시하며 현재 유효성 또는 근로자 배포 승인을 의미하지 않습니다. 원문·정답·검수자 신원은 조회하지 않습니다.</p><ol className="space-y-2">{lineage.rows.map((v,i)=><li key={v.scenarioId+':'+v.localizationId} className="border-l-2 pl-3 space-y-1 min-w-0"><b>버전 {i+1} · {v.withdrawnAt?'회수 완료':v.holdReason?'보류 기록 있음':'승인 기록 있음'}</b>{v.scenarioId===lineage.scenarioId&&v.localizationId===lineage.localizationId&&<p className="text-xs font-bold">선택한 버전</p>}<p className="text-xs break-all">기준 UUID: {v.scenarioId}</p><p className="text-xs break-all">평가자료 UUID: {v.localizationId}</p><p>승인: {new Date(v.approvedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST</p>{v.holdReason&&v.heldAt&&<p>보류: {holdLabels[v.holdReason]} · {new Date(v.heldAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST</p>}{v.withdrawnAt&&<p>회수: {new Date(v.withdrawnAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST</p>}{v.previousLocalizationId&&<p className="text-xs break-all">선행 평가자료: {v.previousLocalizationId}</p>}</li>)}</ol><button className={btn+' w-full'} type="button" disabled={busy} onClick={()=>setLineage(null)}>버전 계보 닫기</button></section>:<>
 {detail?<><p className="text-sm">{languages[detail.language]} · {labels[detail.state]} · {detail.reviewEligible?'현재 검토 후보':'현재 검토 적격성 미확인'}</p>{detail.holdReason&&<section className="rounded border p-3 space-y-1 text-sm"><b>{detail.state==='revoke'?'과거 재검토 보류 기록':'재검토 보류 · 사용 후보 제외'}</b><p>{holdLabels[detail.holdReason]}</p>{detail.heldAt&&<p className="text-xs">보류 기록: {new Date(detail.heldAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST</p>}<p className="text-xs">보류는 자동 해제되지 않습니다. 기존 자료를 회수한 후 유효한 한국어 기준 및 교육 번역에 따라 새 버전을 작성하고 독립 검수하세요. 과거 승인 이력은 보존됩니다.</p></section>}<p className="text-xs break-all">교육 번역 UUID: {detail.translationId}</p><p className="text-xs break-all">번역 원본 SHA-256: {detail.localizedHash}</p><button type="button" className={btn} disabled={busy} onClick={()=>{if(canLeave())resetForm();}}>신규 번역 작성</button></>:current&&<><label className="block text-sm">언어<select aria-label="시나리오 번역 언어" className={input} value={language} disabled={disabled} onChange={e=>{if(canLeave()){resetForm();setLanguage(e.target.value);}}}>{Object.entries(languages).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="block text-sm">승인 교육 번역<select aria-label="시나리오 승인 교육 번역" className={input} value={translationId} disabled={disabled} onChange={e=>{if(canLeave()){setCheckpoint(null);setLocalized(blankScenarioLocalization(rubric));setTranslationId(e.target.value);}}}><option value="">승인본 선택</option>{translations.filter(t=>t.language===language).map(t=><option key={t.id} value={t.id}>{t.id}</option>)}</select></label>{selected&&<details><summary className="cursor-pointer text-xs">승인 교육 번역 원문</summary><p lang={language} className="whitespace-pre-wrap break-words text-sm">{selected.body}</p></details>}</>}
 {(detail||current)&&<>{(['task','zone','scenario'] as const).map((k,i)=><div key={k}>{comparison(['작업·공종','작업구간','평가 상황'][i],rubric[k],(detail?.localized||localized)[k],detail?undefined:v=>edit(k,v),k==='scenario'?2000:300)}</div>)}
 {rubric.opportunities.map((o,i)=><fieldset key={o.code} className="space-y-2 min-w-0 rounded border p-2"><legend className="text-sm font-bold">{o.code} · 판단 기회 {i+1}</legend>{comparison('문항 '+(i+1),o.prompt,(detail?.localized||localized).opportunities[i].prompt,detail?undefined:v=>editQuestion(i,v),500)}{o.choices.map((v,j)=><div key={j}>{comparison('문항 '+(i+1)+' 선택지 '+(j+1),v+(j===o.correctIndex?' · 한국어 기준 정답':''),(detail?.localized||localized).opportunities[i].choices[j].text,detail?undefined:x=>editChoice(i,j,x))}</div>)}</fieldset>)}</>}
 {!detail&&current&&<button type="button" className={btn+' w-full font-bold'} disabled={disabled||!box.canSave||!selected||!(draftBox.status==='empty'||checkpointCurrent)||!validScenarioLocalization(localized,rubric)} onClick={()=>send('submit')}>다국어 독립 검수 요청</button>}
 {detail&&((detail.state==='pending'&&!detail.ownSubmission)||detail.state==='approve')&&<>{detail.state==='pending'&&<label className="block text-sm">유효 언어 검수 자격<select aria-label="다국어 검수 자격" className={input} disabled={disabled} value={qualificationId} onChange={e=>setQualificationId(e.target.value)}><option value="">자격 선택</option>{qualifications.filter(x=>x.language===detail.language).map(x=><option key={x.id} value={x.id}>{x.evidence_ref}</option>)}</select></label>}<label className="flex gap-2 items-start text-sm"><input type="checkbox" aria-label="다국어 독립 검수 확인" checked={attest} disabled={disabled} onChange={e=>setAttest(e.target.checked)}/>한국어 기준과 번역 의미·위험판단·선택지 위치를 대조했습니다. 회수 시 기존 승인 사용 중단을 확인했습니다.</label>{(detail.state==='approve'?['revoke']:['approve','reject']).map(a=><button key={a} type="button" className={btn} disabled={disabled||!box.canSave||!attest||(a!=='revoke'&&!q)||(a==='approve'&&!current)} onClick={()=>send(a)}>다국어 {labels[a]}</button>)}</>}
 </>}
 </>}
 </section>;
}
