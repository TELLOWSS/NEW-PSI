import React,{useEffect,useRef,useState} from 'react';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {validQuizDraft,draftMatchesContext,draftFingerprint,type QuizDraft,type QuizDraftContext} from '../utils/quizAdminDraft';
import {workerUiLanguages} from '../utils/workerEducationUi';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Request=(o:TenantWorkspaceRequestOptions)=>Promise<any>;
type Question={prompt:string;choices:string[];correctIndex?:number;sourceReference?:string};
type Row={id:string;state:string;own_submission:boolean;question_count?:number;language?:string;translation_id?:string;translation_hash?:string};
type Snapshot={releaseId:string;sourceHash:string;sourceTextKo:string;expiresAt:string;revoked:boolean;rows:Row[]};
type Detail={id:string;state:string;ownSubmission:boolean;questions:Question[];canonicalQuestions?:Question[];reviewReason:string|null;language?:string;translationId?:string;translationHash?:string};
type Pending={requestId:string;resource:'education-quizzes'|'quiz-localizations';query:Record<string,string>;body:any;expected:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const labels:Record<string,string>={pending:'검수 대기',approve:'승인',reject:'반려',revoke:'회수'};
const blank=():Question=>({prompt:'',choices:['',''],correctIndex:0,sourceReference:''});
const btn='min-h-11 rounded border px-3 py-2 disabled:opacity-50',input='mt-1 block min-h-11 w-full rounded border p-2';
const isValid=(qs:Question[],localized:boolean)=>qs.length>=1&&qs.length<=20&&new Set(qs.map(q=>q.prompt.trim())).size===qs.length&&qs.every(q=>q.prompt.trim().length>=5&&q.choices.length>=2&&q.choices.length<=4&&q.choices.every(c=>c.trim())&&new Set(q.choices.map(c=>c.trim())).size===q.choices.length&&(localized||(Number.isInteger(q.correctIndex)&&q.correctIndex!>=0&&q.correctIndex!<q.choices.length&&(q.sourceReference||'').trim().length>=5)));
function QuestionPreview({questions,language='ko'}:{questions:Question[];language?:string}){return <ol lang={language} className="space-y-2">{questions.map((q,i)=><li key={i} className="rounded border p-2 break-words"><b>{i+1}. {q.prompt}</b><ol className="mt-1 space-y-1">{q.choices.map((c,j)=><li key={j}>{j+1}. {c}{q.correctIndex===j&&<b> · 정답</b>}</li>)}</ol>{q.sourceReference&&<p className="text-xs">근거: {q.sourceReference}</p>}</li>)}</ol>}
export default function EducationQuizAdminPanel({sites,request,onAccessLost,userId,tenantId,registerExitGuard}:{userId:string;tenantId:string;registerExitGuard:(guard:()=>boolean)=>()=>void;sites:{id:string;name:string;active:boolean}[];request:Request;onAccessLost:(e:TenantWorkspaceRequestError)=>void}){
 const [site,setSite]=useState(''),[release,setRelease]=useState(''),[snap,setSnap]=useState<Snapshot|null>(null),[detail,setDetail]=useState<Detail|null>(null),[locRows,setLocRows]=useState<Row[]>([]),[locDetail,setLocDetail]=useState<Detail|null>(null);
 const [mode,setMode]=useState<'canonical'|'localized'>('canonical'),[qs,setQs]=useState<Question[]>([blank()]),[language,setLanguage]=useState('vi'),[translationId,setTranslationId]=useState(''),[translations,setTranslations]=useState<{id:string;language:string;body:string;state:string;body_hash:string}[]>([]);
 const [reason,setReason]=useState(''),[pending,setPending]=useState<Pending|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const box=useSafetyOutbox<Pending>({kind:'quiz-admin',role:'hq',userId,tenantId,siteId:site,releaseId:release.trim().toLowerCase()});
 const draftBox=useSafetyOutbox<QuizDraft>({kind:'quiz-draft',role:'hq',userId,tenantId,siteId:site,releaseId:release.trim().toLowerCase()});
 const [checkpoint,setCheckpoint]=useState<{slotId:string;fingerprint:string}|null>(null);
 const draftContext=():QuizDraftContext|null=>{
  if(!snap||snap.revoked||Date.parse(snap.expiresAt)<=Date.now())return null;
  const base={site,releaseId:release.trim().toLowerCase(),sourceHash:snap.sourceHash};
  if(mode==='canonical')return {...base,mode,quizId:null,language:'ko',translationId:null,translationHash:null};
  const tr=translations.find(t=>t.id===translationId&&t.language===language&&t.state==='approve');
  return detail?.state==='approve'&&tr?{...base,mode,quizId:detail.id,language,translationId:tr.id,translationHash:tr.body_hash}:null;
 };
 const draftQuestions=()=>qs.map(q=>mode==='canonical'?{prompt:q.prompt,choices:[...q.choices],correctIndex:q.correctIndex,sourceReference:q.sourceReference||''}:{prompt:q.prompt,choices:[...q.choices]});
 const ctx=draftContext(),fingerprint=ctx?draftFingerprint(ctx,draftQuestions()):'';
 const checkpointCurrent=!!checkpoint&&draftBox.status==='stored'&&!!fingerprint&&checkpoint.fingerprint===fingerprint;
 const alive=useRef(true),lock=useRef(false),ctrl=useRef<AbortController|null>(null),latest=useRef(request);latest.current=request;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;ctrl.current?.abort();};},[]);
 const dirty=(qs.some(q=>q.prompt||q.choices.some(Boolean)||q.sourceReference)&&!checkpointCurrent)||reason.trim().length>0;
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty||pending||lock.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,pending]);
 useEffect(()=>registerExitGuard(()=>!lock.current&&(!dirty&&!pending||(!!pending&&box.status==='stored')||window.confirm('미저장 관리자 작성 내용은 유실될 수 있습니다. 이동하시겠습니까?'))),[registerExitGuard,dirty,pending,box.status]);
 const valid=sites.some(s=>s.active&&s.id===site)&&uuid.test(release.trim()),query={site,releaseId:release.trim().toLowerCase()};
 const call=(o:TenantWorkspaceRequestOptions)=>latest.current({...o,signal:ctrl.current?.signal});
 const run=async(fn:()=>Promise<void>)=>{if(lock.current||!valid)return;lock.current=true;setBusy(true);setError('');setNotice('');const c=new AbortController();ctrl.current=c;const timer=window.setTimeout(()=>c.abort(),20000);try{await fn();}catch(e){if(alive.current){if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){setSnap(null);setDetail(null);setLocDetail(null);setLocRows([]);setTranslations([]);setQs([blank()]);setReason('');setPending(null);setCheckpoint(null);if(e.status===401)onAccessLost(e);}setError(e instanceof Error?e.message:'서버 처리 결과 미확인');}}finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}};
 const clearDraft=()=>{setCheckpoint(null);setQs([blank()]);setReason('');setMode('canonical');setTranslationId('');setLocDetail(null);};
 const canChange=()=>!lock.current&&!pending&&(!dirty||window.confirm('현재 작성 중인 내용을 지우고 대상을 변경하시겠습니까?'));
 const reset=()=>{setSnap(null);setDetail(null);setLocRows([]);setTranslations([]);clearDraft();};
 const load=async()=>{const r=await call({resource:'education-quizzes',query});if(!alive.current)return;if(r.result?.releaseId!==query.releaseId||!Array.isArray(r.result.rows))throw Error('원문 조회 미확인');setSnap(r.result);setDetail(null);setLocRows([]);setLocDetail(null);};
 const loadDetail=async(id:string)=>{if(!snap)return;const r=await call({resource:'education-quizzes',query:{...query,id,sourceHash:snap.sourceHash}});if(!alive.current)return;if(r.result?.id!==id||!Array.isArray(r.result.questions))throw Error('문항 상세 미확인');setDetail(r.result);setLocDetail(null);setLocRows([]);setTranslations([]);};
 const locQuery=()=>{if(!snap||!detail)throw Error('기준 문항 선택 필요');return {...query,quizId:detail.id,sourceHash:snap.sourceHash};};
 const loadLoc=async()=>{const q=locQuery();const r=await call({resource:'quiz-localizations',query:q});if(!alive.current)return;if(r.result?.quizId!==q.quizId||r.result?.sourceHash!==q.sourceHash||!Array.isArray(r.result.rows))throw Error('번역 문항 목록 미확인');setLocRows(r.result.rows);};
 const loadTranslations=async()=>{const r=await call({resource:'education-translations',query});if(!alive.current)return;if(r.result?.sourceHash!==snap?.sourceHash||!Array.isArray(r.result.rows))throw Error('승인 교육 번역본 미확인');setTranslations(r.result.rows.filter((x:any)=>x.state==='approve'));};
 const transmit=async(p:Pending,slotId:string)=>{
  if(!p||!uuid.test(p.requestId)||!['education-quizzes','quiz-localizations'].includes(p.resource)||p.query?.site!==query.site||p.query?.releaseId!==query.releaseId||!uuid.test(p.body?.id)||!['submit','approve','reject','revoke'].includes(p.body?.action)||p.expected!==(p.body.action==='submit'?'submitted':p.body.action))throw Error('보관 요청 범위 또는 내용 확인 필요');
  if(!navigator.onLine)throw Error('기기 암호화 보관 · 서버 미접수');
  const r=await call({resource:p.resource,query:p.query,method:'POST',body:p.body});if(!alive.current)return;if(r.result?.id!==p.body.id||r.result?.state!==p.expected)throw Error('서버 기록 미확인 · 동일 요청으로 재시도하세요.');await box.ack(slotId);if(!alive.current)return;setPending(null);clearDraft();setNotice('서버 기록 확인 · 최신 목록을 다시 조회하세요.');setSnap(null);setDetail(null);setLocRows([]);setTranslations([]);};
 const send=(p:Omit<Pending,'requestId'>)=>{if(!box.canSave||lock.current)return;const saved={...p,requestId:crypto.randomUUID()};void run(async()=>{const slot=await box.save(saved);if(alive.current){setPending(saved);
  // A restored authoring checkpoint is removed only after the new immutable submission is durable.
  if(p.body.action==='submit'&&checkpoint&&draftBox.status==='stored'){await draftBox.ack(checkpoint.slotId);setCheckpoint(null);}
  await transmit(saved,slot);}});};
 const retry=()=>void run(async()=>{const saved=await box.restore();if(alive.current){setPending(saved.payload);await transmit(saved.payload,saved.slotId);}});
 const saveDraft=()=>void run(async()=>{
  const context=draftContext();if(!context||!draftBox.canSave||box.status!=='empty')throw Error('원문·승인 번역본 및 보관 범위를 확인하세요.');
  const d={...context,requestId:crypto.randomUUID(),questions:draftQuestions(),savedAt:new Date().toISOString()};
  if(!validQuizDraft(d))throw Error('초안 형식 확인 필요');const slot=await draftBox.save(d);
  if(alive.current){setCheckpoint({slotId:slot,fingerprint:draftFingerprint(context,d.questions)});setNotice('미제출 초안 기기 암호화 저장 완료 · 서버 미제출');}
 });
 const restoreDraft=(discard=false)=>void run(async()=>{
  const saved=await draftBox.restore();if(!alive.current)return;
  if(!validQuizDraft(saved.payload))throw Error('초안 형식 확인 필요');
  if(discard){if(!window.confirm('이 암호화 초안만 삭제하시겠습니까? 서버 제출 기록 및 미접수 요청은 변경되지 않습니다.'))return;await draftBox.ack(saved.slotId);if(alive.current){setCheckpoint(null);setNotice('초안 보관 기록 삭제 완료');}return;}
  const context=draftContext();if(!context||!draftMatchesContext(saved.payload,context)||box.status!=='empty')throw Error('초안의 원문·문항·언어·승인 번역 버전과 현재 조회 범위가 다릅니다. 원본 초안은 보존됩니다.');
  // Never restore answer-bearing plaintext solely from a cached authorization snapshot.
  const fresh=(await call({resource:'education-quizzes',query})).result;
  if(!alive.current||ctrl.current?.signal.aborted)return;
  if(fresh?.releaseId!==context.releaseId||fresh.sourceHash!==context.sourceHash||fresh.revoked!==false||!(Date.parse(fresh.expiresAt)>Date.now()))throw Error('교육 원문 또는 배포 상태 변경 · 초안 보존');
  if(context.mode==='localized'){
   const [base,tr]=await Promise.all([call({resource:'education-quizzes',query:{...query,id:context.quizId!,sourceHash:context.sourceHash}}),call({resource:'education-translations',query})]);
   if(!alive.current||ctrl.current?.signal.aborted)return;
   if(base.result?.id!==context.quizId||base.result.sourceHash!==context.sourceHash||base.result.state!=='approve'||!Array.isArray(base.result.questions)||saved.payload.questions.length!==base.result.questions.length||saved.payload.questions.some((q,i)=>q.choices.length!==base.result.questions[i].choices.length)||tr.result?.sourceHash!==context.sourceHash||!tr.result.rows?.some((t:any)=>t.id===context.translationId&&t.language===context.language&&t.state==='approve'&&t.body_hash===context.translationHash))throw Error('기준 문항 또는 승인 번역 변경 · 초안 보존');
  }
  if(dirty&&!window.confirm('현재 편집 내용을 보관된 초안으로 교체하시겠습니까?'))return;
  setQs(saved.payload.questions);setCheckpoint({slotId:saved.slotId,fingerprint:draftFingerprint(context,saved.payload.questions)});setNotice('초안 복원 완료 · 아직 서버 미제출');
 });
 const submit=()=>{if(!snap||!isValid(qs,mode==='localized')||pending||snap.revoked||Date.parse(snap.expiresAt)<=Date.now()||!(draftBox.status==='empty'||(draftBox.status==='stored'&&checkpoint)))return;if(!window.confirm('제출 후에는 원문·문항이 고정되며 독립 검수 전 공개되지 않습니다. 제출하시겠습니까?'))return;
  const id=crypto.randomUUID();if(mode==='localized'){if(!detail||detail.state!=='approve'||!translations.some(t=>t.id===translationId&&t.language===language))return;send({resource:'quiz-localizations',query:locQuery(),body:{id,action:'submit',language,translationId,questions:qs.map(q=>({prompt:q.prompt.trim(),choices:q.choices.map(c=>c.trim())}))},expected:'submitted'});}
  else send({resource:'education-quizzes',query,body:{id,action:'submit',sourceHash:snap.sourceHash,questions:qs.map(q=>({prompt:q.prompt.trim(),choices:q.choices.map(c=>c.trim()),correctIndex:q.correctIndex,sourceReference:q.sourceReference?.trim()}))},expected:'submitted'});
 };
 const review=(d:Detail,action:string,localized:boolean)=>{if(!snap||pending||reason.trim().length<10||!window.confirm(action==='approve'?'원문, 문항 및 정답을 직접 검수했으며, 번역 문항은 기준 선택지의 의미와 순서가 동등함을 확인했습니다. 승인하시겠습니까?':'검수 상태를 변경하시겠습니까?'))return;send({resource:localized?'quiz-localizations':'education-quizzes',query:localized?locQuery():query,body:{id:d.id,action,reason:reason.trim(),...(!localized?{sourceHash:snap.sourceHash}:{})},expected:action});};
 const startLocalized=()=>{if(!detail||detail.state!=='approve'||!canChange())return;setCheckpoint(null);setMode('localized');setLocDetail(null);setReason('');setQs(detail.questions.map(q=>({prompt:'',choices:q.choices.map(()=> '')})));setTranslationId('');void run(async()=>{await loadLoc();await loadTranslations();});};
 const patch=(i:number,p:Partial<Question>)=>setQs(prev=>prev.map((q,j)=>j===i?{...q,...p}:q));
 const active=snap&&!snap.revoked&&Date.parse(snap.expiresAt)>Date.now(),disabled=busy||!!pending;const mutationDisabled=disabled||!box.canSave;const draftBlocksSubmit=draftBox.status!=='empty'&&!(draftBox.status==='stored'&&checkpoint);
 const actions=(d:Detail,localized:boolean)=><div className="flex flex-wrap gap-2">{d.state==='pending'&&!d.ownSubmission&&['approve','reject'].map(a=><button type="button" key={a} disabled={mutationDisabled||reason.trim().length<10||(a==='approve'&&!active)} className={btn} onClick={()=>review(d,a,localized)}>{a==='approve'?'독립 검수 승인':'반려'}</button>)}{d.state==='approve'&&<button type="button" disabled={mutationDisabled||reason.trim().length<10} className={btn} onClick={()=>review(d,'revoke',localized)}>승인 회수</button>}</div>;
 return <details className="space-y-3 rounded-lg border p-3"><summary className="cursor-pointer font-bold">교육이해도 평가 · 문항 및 다국어 검수</summary>
  <p className="text-xs">교육 이수와 구분됩니다. 실제 교육 원문에 맞는 문항·정답을 작성하고 별도 검수자가 승인해야 합니다. 번역의 의미·선택지 순서는 자격 있는 검수자가 확인해야 합니다.</p>
  <label className="block text-sm">현장<select aria-label="현장" value={site} disabled={disabled} onChange={e=>{if(canChange()){reset();setSite(e.target.value);}}} className={input}><option value="">현장 선택</option>{sites.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
  <label className="block text-sm">교육 배포 UUID<input value={release} disabled={disabled} maxLength={36} onChange={e=>{if(canChange()){reset();setRelease(e.target.value);}}} className={input}/></label>
  <button type="button" disabled={disabled||!valid} className={btn} onClick={()=>{if(canChange()){clearDraft();void run(load);}}}>원문 및 평가 목록 조회</button>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{notice&&<p role="status" className="text-sm text-emerald-800">{notice}</p>}
  {valid&&<SafetyOutboxControls box={box} busy={busy} onRetry={retry} allowNew={!!snap}/>}
  {valid&&snap&&<details className="space-y-2 rounded border p-3 text-sm"><summary className="cursor-pointer font-bold">미제출 초안 암호화 보관</summary>
   <p>{draftBox.status==='stored'?'보관된 초안 1건 · 서버 미제출':draftBox.status==='empty'?'보관된 초안 없음':'초안 보관 상태 확인 필요'}</p>
   <p className="text-xs">작성 중 문항만 별도 암호로 저장합니다. 검수 사유는 제외됩니다. 복원하려면 동일 원문·언어·승인 번역본을 다시 조회하세요. 복원은 제출이 아닙니다. 저장 후 변경 내용은 별도로 저장되지 않습니다.</p>
   {draftBox.status==='stored'||draftBox.status==='empty'?<><label className="block">초안 복구 암호<input type="password" autoComplete="new-password" className={input} value={draftBox.pass} maxLength={256} disabled={disabled} onChange={e=>draftBox.setPass(e.target.value)}/></label>
   {draftBox.status==='empty'?<><label className="block">초안 복구 암호 확인<input type="password" autoComplete="new-password" className={input} value={draftBox.confirm} maxLength={256} disabled={disabled} onChange={e=>draftBox.setConfirm(e.target.value)}/></label><button type="button" className={btn} disabled={disabled||!ctx||!draftBox.canSave||box.status!=='empty'} onClick={saveDraft}>미제출 초안 저장</button></>:<div className="flex flex-wrap gap-2"><button type="button" className={btn} disabled={disabled||!ctx||!draftBox.canRetry||box.status!=='empty'} onClick={()=>restoreDraft()}>초안 복원</button><button type="button" className={btn} disabled={disabled||!draftBox.canRetry||box.status!=='empty'} onClick={()=>restoreDraft(true)}>보관 초안 삭제</button></div>}</>:null}
   {checkpointCurrent&&<p role="status">현재 문항과 저장된 초안 일치</p>}
   <button type="button" className={btn} disabled={disabled||draftBox.status==='checking'} onClick={()=>void draftBox.refresh().catch(e=>setError(e.message))}>초안 보관 상태 확인</button>
  </details>}
  {pending&&<div className="rounded border p-3 text-sm"><b>서버 처리 결과 미확인</b><p>암호화 보관된 동일 요청을 재전송하세요. 별도 저장한 초안 이외의 미제출 편집은 메모리에만 보존됩니다.</p></div>}
  {snap&&<><div className="rounded border p-3"><b>고정 한국어 원문</b><p className="break-all text-xs">SHA-256: {snap.sourceHash}</p><p className="whitespace-pre-wrap break-words text-sm">{snap.sourceTextKo}</p><p className="text-xs">{active?'유효 배포':'만료 또는 회수 · 신규 승인 불가'}</p></div>
   <div className="space-y-2"><h3 className="font-bold">기준 문항 목록 ({snap.rows.length})</h3>{snap.rows.map(r=><button type="button" key={r.id} disabled={disabled} className={btn+' block w-full text-left break-all'} onClick={()=>{if(canChange()){clearDraft();void run(()=>loadDetail(r.id));}}}>{labels[r.state]} · {r.question_count}문항{r.own_submission?' · 본인 제출':''}<span className="block text-xs">{r.id}</span></button>)}</div>
   {detail&&<div className="space-y-2 rounded border p-3"><h3 className="font-bold">기준 문항 상세 · {labels[detail.state]}</h3><QuestionPreview questions={detail.questions}/>{detail.reviewReason&&<p className="text-sm">검수 사유: {detail.reviewReason}</p>}{actions(detail,false)}{detail.state==='approve'&&<button type="button" disabled={disabled} className={btn} onClick={startLocalized}>다국어 문항 관리</button>}
    {locRows.map(r=><button type="button" key={r.id} disabled={disabled} className={btn+' block w-full text-left break-all'} onClick={()=>{if(canChange()){setCheckpoint(null);setReason('');setQs(detail.questions.map(q=>({prompt:'',choices:q.choices.map(()=> '')})));void run(async()=>{const a=await call({resource:'quiz-localizations',query:{...locQuery(),id:r.id}});if(alive.current&&a.result?.id===r.id)setLocDetail(a.result);});}}}>{r.language} · {labels[r.state]}{r.own_submission?' · 본인 제출':''}<span className="block text-xs">{r.id}</span></button>)}
    {locDetail&&<><b>번역 문항 · {locDetail.language} · {labels[locDetail.state]}</b><p className="break-all text-xs">교육 번역 ID: {locDetail.translationId} / SHA-256: {locDetail.translationHash}</p><div className="grid gap-2 md:grid-cols-2"><QuestionPreview questions={locDetail.canonicalQuestions||detail.questions}/><QuestionPreview questions={locDetail.questions} language={locDetail.language}/></div>{locDetail.reviewReason&&<p className="text-sm">{locDetail.reviewReason}</p>}{actions(locDetail,true)}</>}
   </div>}
   <label className="block text-sm">검수·반려·회수 근거 (10자 이상)<textarea value={reason} disabled={disabled} maxLength={1000} rows={2} onChange={e=>setReason(e.target.value)} className={input}/></label>
   {active&&<div className="space-y-3 rounded border p-3"><h3 className="font-bold">{mode==='canonical'?'기준 문항 작성':'다국어 문항 작성 · 선택지 순서 고정'}</h3>
    {mode==='localized'&&<><button type="button" disabled={disabled} className={btn} onClick={()=>{if(canChange())clearDraft();}}>기준 문항 작성으로 전환</button><label className="block text-sm">언어<select value={language} disabled={disabled} onChange={e=>{if(canChange()){setCheckpoint(null);setLanguage(e.target.value);setTranslationId('');setQs(detail!.questions.map(q=>({prompt:'',choices:q.choices.map(()=> '')})));}}} className={input}>{workerUiLanguages.filter(l=>l.code!=='ko').map(l=><option key={l.code} value={l.code}>{l.label}</option>)}</select></label><label className="block text-sm">승인 교육 번역본<select aria-label="승인 교육 번역본" value={translationId} disabled={disabled} onChange={e=>{if(canChange()){setCheckpoint(null);setTranslationId(e.target.value);}}} className={input}><option value="">승인본 선택</option>{translations.filter(t=>t.language===language).map(t=><option key={t.id} value={t.id}>{t.id}</option>)}</select></label><p lang={language} className="whitespace-pre-wrap break-words text-sm">{translations.find(t=>t.id===translationId)?.body}</p></>}
    {qs.map((q,i)=><fieldset key={i} disabled={disabled} className="space-y-2 rounded border p-2"><legend className="font-bold">문항 {i+1}</legend>{mode==='localized'&&detail&&<QuestionPreview questions={[detail.questions[i]]}/>}<label className="block text-sm">질문<textarea aria-label="질문" value={q.prompt} maxLength={500} rows={2} onChange={e=>patch(i,{prompt:e.target.value})} className={input}/></label>{q.choices.map((c,j)=><label key={j} className="block text-sm">선택지 {j+1}<input value={c} maxLength={300} onChange={e=>patch(i,{choices:q.choices.map((x,k)=>k===j?e.target.value:x)})} className={input}/></label>)}
     {mode==='canonical'&&<><div className="flex gap-2"><button type="button" disabled={q.choices.length>=4} className={btn} onClick={()=>patch(i,{choices:[...q.choices,'']})}>선택지 추가</button><button type="button" disabled={q.choices.length<=2} className={btn} onClick={()=>patch(i,{choices:q.choices.slice(0,-1),correctIndex:Math.min(q.correctIndex||0,q.choices.length-2)})}>마지막 선택지 삭제</button></div><label className="block text-sm">정답<select value={q.correctIndex} onChange={e=>patch(i,{correctIndex:Number(e.target.value)})} className={input}>{q.choices.map((_,j)=><option value={j} key={j}>{j+1}번</option>)}</select></label><label className="block text-sm">교육 원문 근거<input aria-label="교육 원문 근거" value={q.sourceReference||''} maxLength={500} onChange={e=>patch(i,{sourceReference:e.target.value})} className={input}/></label><button type="button" disabled={qs.length<=1} className={btn} onClick={()=>setQs(prev=>prev.filter((_,j)=>j!==i))}>문항 삭제</button></>}
    </fieldset>)}
    {mode==='canonical'&&<button type="button" disabled={disabled||qs.length>=20} className={btn} onClick={()=>setQs(p=>[...p,blank()])}>문항 추가 (최대 20)</button>}
    <button type="button" disabled={mutationDisabled||draftBlocksSubmit||!isValid(qs,mode==='localized')||(mode==='localized'&&!translationId)} onClick={submit} className="min-h-12 w-full rounded bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">독립 검수 요청</button>
   </div>}
  </>}
 </details>;
}
