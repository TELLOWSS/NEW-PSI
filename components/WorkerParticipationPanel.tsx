import React,{useEffect,useRef,useState} from 'react';
import {workerParticipationUi} from '../utils/workerParticipationUi';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Request=(options:TenantWorkspaceRequestOptions)=>Promise<any>;
type Answer={task:string;hazard:string;grade:string;measure:string;commitment:string};
type Pending=Answer&{requestId:string};
type State={state:'open'|'not_enabled'|'received';requestId?:string;receivedAt?:string};
const initial:Answer={task:'',hazard:'',grade:'',measure:'',commitment:''};
const fields=[['task','1. 내가 하는 작업 / My task',500],['hazard','2. 위험요인 / Hazard',1000],['grade','3. 위험등급 / Risk level',0],['measure','4. 감소대책 / Control measure',1000],['commitment','5. 실천할 사항 / My safety action',1000]] as const;
export default function WorkerParticipationPanel({userId,link,language,request,registerExitGuard}:{key?:string;userId:string;language:string;link:{releaseId:string;workerId:string};request:Request;registerExitGuard:(guard:()=>boolean)=>()=>void}){
 const ui=workerParticipationUi(language);
 const [data,setData]=useState<State|null>(null),[form,setForm]=useState<Answer>(initial),[pending,setPending]=useState<Pending|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const box=useSafetyOutbox<Pending>({userId,kind:'worker-participation',role:'worker',releaseId:link.releaseId,workerId:link.workerId});
 const alive=useRef(true),lock=useRef(false),controller=useRef<AbortController|null>(null),latest=useRef(request);latest.current=request;
 const run=async(fn:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');controller.current=new AbortController();const timer=window.setTimeout(()=>controller.current?.abort(),20000);try{await fn();}catch(e){if(alive.current){if(e instanceof TenantWorkspaceRequestError&&e.code==='PARTICIPATION_NOT_READY'){setData({state:'not_enabled'});return;}if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){setData(null);setPending(null);setForm(initial);}setError(e instanceof Error?e.message:'서버 응답 미확인 / Server receipt unconfirmed');}}finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}};
 const call=(options:TenantWorkspaceRequestOptions)=>latest.current({...options,resource:'worker-participation',query:link,signal:controller.current?.signal});
 const read=()=>run(async()=>{const r=await call({});if(!alive.current)return;const d=r.result;if(!d||!['open','not_enabled','received'].includes(d.state))throw Error('참여 상태 미확인');setData(d);if(d.state==='received'){setPending(null);setForm(initial);}});
 useEffect(()=>{alive.current=true;void read();return()=>{alive.current=false;controller.current?.abort();};},[]);
 useEffect(()=>registerExitGuard(()=>!lock.current&&(!pending&&!Object.values(form).some(Boolean)||window.confirm('미접수 작성 내용이 유실될 수 있습니다. 이동하시겠습니까? / Unsubmitted draft may be lost. Continue?'))),[registerExitGuard,pending,form]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(pending||Object.values(form).some(Boolean)){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[pending,form]);
 const valid=fields.every(([key,,max])=>key==='grade'?['high','medium','low'].includes(form.grade):form[key].trim().length>=2&&form[key].length<=max);
 const transmit=async(p:Pending,slotId:string)=>{setPending(p);if(!navigator.onLine)throw Error('기기 암호화 보관 완료 · 서버 미접수 / Saved on device, not received by server');const r=await call({method:'POST',body:p});if(!alive.current)return;if(r.result?.state!=='received'||r.result?.requestId!==p.requestId||!Number.isFinite(Date.parse(r.result?.receivedAt)))throw Error('서버 접수 미확인 / Receipt unconfirmed');await box.ack(slotId);if(!alive.current)return;setData(r.result);setPending(null);setForm(initial);};
 const send=(p:Pending)=>void run(async()=>{const slot=await box.save(p);if(alive.current)await transmit(p,slot);});
 const retry=()=>void run(async()=>{const saved=await box.restore();if(alive.current)await transmit(saved.payload,saved.slotId);});
 if(data?.state==='not_enabled'&&!error&&box.status==='empty')return null;
 return <section className="mt-6 space-y-3 rounded-lg border p-3" aria-label="근로자 위험성평가 참여"><h2 className="text-xl font-bold">PSI 5단계 자기기입 / Worker participation</h2>
 <p className="text-sm">본인이 직접 작성하세요. 이 기록은 교육 이수·전자서명 또는 안전작업 승인에 해당하지 않습니다. / Self-report only, not training certification or work authorization.</p>
 <p className="text-sm font-bold">{ui.stop}<span lang="ko" className="block text-xs">급박한 위험 시 작업을 중지하고 현장 관리자에게 즉시 알리세요. / Stop unsafe work and report imminent danger immediately. Do not wait for this form.</span></p>
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 <SafetyOutboxControls box={box} busy={busy} onRetry={retry} allowNew={data?.state==='open'}/>
 {data?.state==='received'?<div role="status" className="rounded border p-3 text-sm"><b>참여 응답 서버 접수 완료 / Response received</b><p>{new Date(data.receivedAt!).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p><p className="break-all">접수번호 / Receipt: {data.requestId}</p></div>:data?.state==='open'&&box.status==='empty'?<>
 {language!=='ko'&&<p lang="ko" className="text-xs">다국어 질문은 화면 안내용 번역 초안입니다. 안전교육 승인 번역문과 별도이며, 이해가 어렵다면 관리자에게 확인하세요.</p>}
 {fields.map(([key,label,max],index)=><label className="block text-sm font-semibold" key={key}>{index+1}. {ui[key]}{language!=='ko'&&<span lang="ko" className="block text-xs font-normal">{label}</span>}{key==='grade'?<select disabled={busy||!!pending} value={form.grade} onChange={e=>setForm(v=>({...v,grade:e.target.value}))} className="mt-1 block min-h-12 w-full rounded border p-2"><option value="">{ui.select}</option><option value="high">{ui.high} / High</option><option value="medium">{ui.medium} / Medium</option><option value="low">{ui.low} / Low</option></select>:<textarea rows={2} maxLength={max} disabled={busy||!!pending} value={form[key]} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))} className="mt-1 block w-full rounded border p-2 text-base" placeholder={ui.privacy}/>}</label>)}
 <button type="button" disabled={busy||!valid||!box.canSave} onClick={()=>send({...form,requestId:crypto.randomUUID()})} className="min-h-12 w-full rounded bg-indigo-700 p-2 font-bold text-white disabled:opacity-50">{ui.submit}</button>
 </>:<button type="button" disabled={busy} onClick={()=>void read()} className="min-h-12 rounded border px-3">참여 상태 확인 / Check participation</button>}
 </section>;
}
