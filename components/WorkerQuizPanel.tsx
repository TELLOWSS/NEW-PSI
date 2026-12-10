import React,{useEffect,useRef,useState} from 'react';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
import {workerQuizUi,validQuizPayload,exactQuizReceipt,quizVersionKey,type QuizPayload,type QuizOpen,type QuizReceipt} from '../utils/workerQuizUi';
type Request=(o:TenantWorkspaceRequestOptions)=>Promise<any>;
type Props={key?:string;userId:string;link:{releaseId:string;workerId:string};language:string;sourceText:string;request:Request;registerExitGuard:(guard:()=>boolean)=>()=>void};
const sha=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('');
export default function WorkerQuizPanel({userId,link,language,sourceText,request,registerExitGuard}:Props){
 const ui=workerQuizUi(language),box=useSafetyOutbox<QuizPayload>({kind:'worker-quiz',userId,role:'worker',releaseId:link.releaseId,workerId:link.workerId});
 const [data,setData]=useState<QuizOpen|QuizReceipt|null>(null),[answers,setAnswers]=useState<number[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[checkedAt,setCheckedAt]=useState(0),[off,setOff]=useState(false);
 const alive=useRef(false),lock=useRef(false),controller=useRef<AbortController|null>(null),latest=useRef(request),draftVersion=useRef(''),context=useRef(0),lang=useRef(language),source=useRef(sourceText);
 latest.current=request;lang.current=language;source.current=sourceText;
 const call=(language:string,o:TenantWorkspaceRequestOptions)=>latest.current({...o,resource:'worker-quiz',query:{...link,language},signal:controller.current?.signal});
 const run=async(fn:(ticket:number)=>Promise<void>)=>{
  if(lock.current||!alive.current)return;lock.current=true;const ticket=context.current;setBusy(true);setError('');const ctrl=new AbortController();controller.current=ctrl;
  const timer=window.setTimeout(()=>ctrl.abort(),20000);
  try{await fn(ticket);}catch(e){if(alive.current&&ticket===context.current){setData(null);setCheckedAt(0);if(e instanceof TenantWorkspaceRequestError&&e.code==='QUIZ_NOT_READY'){setOff(true);return;}setError(e instanceof Error?e.message:'Server receipt unconfirmed / 서버 접수 미확인');}}
  finally{window.clearTimeout(timer);lock.current=false;if(alive.current){setBusy(false);}}
 };
 const current=(ticket:number)=>alive.current&&ticket===context.current&&!controller.current?.signal.aborted;
 const read=()=>run(async ticket=>{
  const language=lang.current,expected=await sha(source.current);
  if(!navigator.onLine)throw Error('Offline · 승인 평가 재확인 필요');
  const r=await call(language,{});if(!current(ticket))return;const d=r.result;setOff(false);
  if(d?.state==='open'){
   if(d.language!==language||d.sourceHash!==expected||!quizVersionKey(d))throw Error('Quiz version mismatch / 평가 버전 불일치');
   const version=quizVersionKey(d);
   if(draftVersion.current!==version){draftVersion.current=version;setAnswers(Array(d.questions.length).fill(-1));}
   setData(d);setCheckedAt(Date.now());return;
  }
  if(d?.state==='received'&&exactQuizReceipt(d)){setData(d);setAnswers([]);draftVersion.current='';setCheckedAt(Date.now());return;}
  if(d?.state!=='unavailable')throw Error('Quiz state unconfirmed');
  setData(null);setAnswers([]);draftVersion.current='';setCheckedAt(0);
 });
 useEffect(()=>{
  alive.current=true;context.current++;setData(null);setAnswers([]);setCheckedAt(0);draftVersion.current='';
  void read();
  const tick=()=>{if(document.visibilityState==='visible')void read();};
  const offline=()=>{controller.current?.abort();setData(null);setCheckedAt(0);setError('Offline · 승인 평가 재확인 필요');};
  const timer=window.setInterval(tick,30000),expiry=window.setInterval(()=>setCheckedAt(v=>v&&Date.now()-v>45000?0:v),1000);
  window.addEventListener('offline',offline);window.addEventListener('online',tick);document.addEventListener('visibilitychange',tick);
  return()=>{alive.current=false;context.current++;controller.current?.abort();window.clearInterval(timer);window.clearInterval(expiry);window.removeEventListener('offline',offline);window.removeEventListener('online',tick);document.removeEventListener('visibilitychange',tick);};
 },[language,link.releaseId,link.workerId,sourceText]);
 const hasDraft=answers.some(a=>a>=0);
 useEffect(()=>registerExitGuard(()=>!lock.current&&(!hasDraft||box.status==='stored'||window.confirm('작성 중인 평가 응답은 저장되지 않습니다. 이동하시겠습니까? / Unsubmitted answers may be lost. Continue?'))),[registerExitGuard,hasDraft,box.status]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(lock.current||(hasDraft&&box.status!=='stored')){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[hasDraft,box.status]);
 const transmit=async(p:QuizPayload,slotId:string,ticket:number)=>{
  if(!validQuizPayload(p))throw Error('Saved request invalid / 보관 요청 확인 필요');
  if(!navigator.onLine)throw Error('Saved on device, not received / 기기 암호화 보관·서버 미접수');
  const {language,...body}=p;
  const r=await call(language,{method:'POST',body});
  if(!current(ticket))return;
  if(!exactQuizReceipt(r.result,p))throw Error('Receipt unconfirmed / 접수 미확인');
  await box.ack(slotId);if(!current(ticket))return;
  setData(r.result);setAnswers([]);draftVersion.current='';setCheckedAt(Date.now());
 };
 const visible=data?.state==='open'&&data.language===language&&checkedAt>0&&Date.now()-checkedAt<45000;
 const valid=visible&&answers.length===data.questions.length&&answers.every((a,i)=>Number.isInteger(a)&&a>=0&&a<data.questions[i].choices.length);
 const submit=()=>{if(!valid||!data||data.state!=='open'||!box.canSave)return;const p:QuizPayload={quizId:data.quizId,localizationId:data.localizationId,language,requestId:crypto.randomUUID(),answers:[...answers]};void run(async ticket=>{const slot=await box.save(p);if(current(ticket))await transmit(p,slot,ticket);});};
 const retry=()=>void run(async ticket=>{const saved=await box.restore();if(current(ticket))await transmit(saved.payload,saved.slotId,ticket);});
 if(off&&box.status==='empty')return null;
 return <section className="mt-6 space-y-3 rounded-lg border p-3" aria-label="교육이해도 확인 / Knowledge check">
  <h2 className="text-xl font-bold">{ui.title}</h2>
  <p className="text-sm">{ui.guide}</p><p lang="ko" className="text-xs">교육 참여 및 법정 이수와 별개의 이해도 확인입니다. 개인 점수·순위를 공개하지 않습니다. / Not a training certificate or work authorization.</p>
  {error&&<p role="alert" className="break-words text-sm text-red-700">{error}</p>}
  {data?.state==='received'&&checkedAt>0?<div role="status" className="rounded border p-3 text-sm"><b>{ui.received}</b><p>{new Date(data.receivedAt).toLocaleString(language,{timeZone:'Asia/Seoul'})}</p><p className="break-all">Receipt: {data.requestId}</p></div>:visible&&box.status==='empty'?<>
   <p role="status" className="text-sm font-semibold">{ui.progress} {answers.filter(a=>a>=0).length}/{data.questions.length}</p>
   {data.questions.map((q,i)=><fieldset key={i} className="min-w-0 space-y-2 rounded-lg border p-3" disabled={busy}><legend className="max-w-full break-words font-semibold">{i+1}. {q.prompt}</legend>{q.choices.map((choice,j)=><label key={j} className={'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3 '+(answers[i]===j?'border-indigo-700 bg-indigo-50':'')}><input type="radio" name={'quiz-'+i} checked={answers[i]===j} onChange={()=>setAnswers(prev=>prev.map((x,k)=>k===i?j:x))}/><span className="min-w-0 break-words">{choice}</span></label>)}</fieldset>)}
  </>:<p role="status" className="text-sm">{busy?ui.checking:ui.unavailable}</p>}
  <SafetyOutboxControls box={box} busy={busy} onRetry={retry} allowNew={!!visible}/>
  {visible&&box.status==='empty'&&<button type="button" disabled={busy||!valid||!box.canSave} onClick={submit} className="min-h-12 w-full rounded-lg bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">{ui.submit}</button>}
  <button type="button" disabled={busy} onClick={()=>void read()} className="min-h-12 w-full rounded border px-3">{ui.reload}</button>
 </section>;
}
