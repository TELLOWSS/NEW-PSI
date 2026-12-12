import '../styles.css';
import { PsiBrandMark } from '../components/shared/BrandPhilosophyLogo';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { requestTenantWorkspace, TenantWorkspaceRequestError } from '../utils/tenantWorkspaceRequest';
import type { WorkerEducation } from '../types/tenantEducation';
import { scheduleEducationExpiry } from '../utils/educationExpiry';
import {ApprovedWorkerTranslation} from '../components/EducationTranslationPanels';
import WorkerQuizPanel from '../components/WorkerQuizPanel';
import WorkerScenarioCandidatePanel from '../components/WorkerScenarioCandidatePanel';
import {workerCandidateLink,workerAccessLink} from '../utils/workerScenarioCandidate';
import WorkerParticipationPanel from '../components/WorkerParticipationPanel';
import {workerEducationUi,workerUiLanguages} from '../utils/workerEducationUi';
import WorkerAssessmentAccessPanel from '../components/WorkerAssessmentAccessPanel';
import {assessmentAccessLink} from '../utils/workerAssessmentAccess';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default function WorkerTenantEducation() {
 const [language,setLanguage]=useState('ko');const ui=workerEducationUi(language);
 const [link]=useState(()=>{
  const query=new URLSearchParams(typeof window==='undefined'?'':window.location.search);
  if(query.has('accessId')||query.has('assessmentAccessId'))return null; // invalid or mixed QR URLs never fall back to legacy education
  const release=query.getAll('releaseId'),worker=query.getAll('workerId');
  return release.length===1&&worker.length===1&&uuid.test(release[0])&&uuid.test(worker[0])?{releaseId:release[0],workerId:worker[0]}:null;
 });
 const [accessId]=useState(()=>workerAccessLink(typeof window==='undefined'?'':window.location.search));
 const [assessmentAccessId]=useState(()=>import.meta.env.VITE_PSI_ASSESSMENT_PILOT_ENTRY==='true'?assessmentAccessLink(typeof window==='undefined'?'':window.location.search):null);
 const [candidateId]=useState(()=>workerCandidateLink(typeof window==='undefined'?'':window.location.search));
 const client=useRef<SupabaseClient|null>(null),generation=useRef(0),abort=useRef<AbortController|null>(null),pending=useRef(false);
 const participationGuard=useRef<(()=>boolean)|null>(null),quizGuard=useRef<(()=>boolean)|null>(null);
 const registerParticipationGuard=useCallback((guard:()=>boolean)=>{participationGuard.current=guard;return()=>{if(participationGuard.current===guard)participationGuard.current=null;};},[]);
 const registerQuizGuard=useCallback((guard:()=>boolean)=>{quizGuard.current=guard;return()=>{if(quizGuard.current===guard)quizGuard.current=null;};},[]);
 const canLeave=()=> (!participationGuard.current||participationGuard.current())&&(!quizGuard.current||quizGuard.current());
 const [ready,setReady]=useState(false),[signedIn,setSignedIn]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [userId,setUserId]=useState('');
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[education,setEducation]=useState<WorkerEducation|null>(null);
 useEffect(()=>{
  if(!education)return;
  const ticket=generation.current;
  return scheduleEducationExpiry(education.expiresAt,()=>{
   if(ticket!==generation.current)return;
   setEducation(null);setError('교육 열람 기간이 종료됐습니다. 관리자에게 새로운 교육 배포를 요청해 주세요.');
  });
 },[education]);
 useEffect(()=>{
  if(!link&&!accessId&&!assessmentAccessId)return;
  const url=import.meta.env.VITE_SUPABASE_URL||import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=import.meta.env.VITE_SUPABASE_ANON_KEY||import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key){setError('교육 서비스를 준비 중입니다. 관리자에게 문의해 주세요.');return;}
  const instance=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
  client.current=instance;setReady(true);
  return()=>{generation.current++;abort.current?.abort();instance.auth.stopAutoRefresh();client.current=null;};
 },[link,accessId,assessmentAccessId]);
 async function signOut(){if(!canLeave())return;generation.current++;abort.current?.abort();pending.current=false;setBusy(false);setEducation(null);setUserId('');setPassword('');setSignedIn(false);setError('');await client.current?.auth.signOut({scope:'local'}).catch(()=>undefined);}
 async function load(signIn=false){
  if((!link&&!accessId&&!assessmentAccessId)||!client.current||pending.current||(!signIn&&!canLeave()))return;
  pending.current=true;const ticket=++generation.current,controller=new AbortController();abort.current=controller;
  setBusy(true);setError('');setEducation(null);if(accessId||assessmentAccessId)setUserId('');const instance=client.current;
  try{
   if(signIn){const result=await instance.auth.signInWithPassword({email:email.trim(),password});if(ticket!==generation.current)return;if(result.error)throw new Error('이메일과 비밀번호를 확인해 주세요.');setSignedIn(true);}
   const verified=await instance.auth.getUser();if(ticket!==generation.current)return;if(verified.error||!verified.data.user?.id)throw new TenantWorkspaceRequestError('다시 로그인해 주세요.',401,'SESSION_INVALID');const identity=verified.data.user.id;
   if(accessId||assessmentAccessId){if(ticket===generation.current)setUserId(identity);return;} // QR has no legacy education/quiz/participation mount
   if(!link)return;
   const result=await requestTenantWorkspace(async()=>{const {data}=await instance.auth.getSession();return data.session?.user.id===identity?data.session.access_token:null;},()=>generation.current,undefined,{resource:'worker-education',query:link,signal:controller.signal});
   if(ticket===generation.current){setUserId(identity);setEducation(result.education);}
  }catch(cause){if(ticket!==generation.current||controller.signal.aborted)return;
   if(cause instanceof TenantWorkspaceRequestError&&cause.status===401){setSignedIn(false);setUserId('');void instance.auth.signOut({scope:'local'}).catch(()=>undefined);}
   setError(cause instanceof Error?cause.message:'교육을 열람할 수 없습니다. 관리자에게 문의해 주세요.');
  }finally{if(ticket===generation.current){pending.current=false;abort.current=null;setPassword('');setBusy(false);}}
 }
 const sessionEpoch=generation.current;
 return <main lang={language} className="min-h-screen bg-slate-100 px-2 py-4 sm:px-4 sm:py-8"><div className="mx-auto max-w-3xl rounded-xl bg-white p-3 shadow-sm sm:p-6">
  <header className="flex items-center gap-3"><PsiBrandMark decorative className="h-9 w-9 shrink-0"/><h1 className="min-w-0 break-words text-2xl font-bold">{ui.title}</h1></header>
  <label className="mt-3 block text-sm font-semibold">언어 / Language<select aria-label="Language" value={language} onChange={e=>{if(!quizGuard.current||quizGuard.current())setLanguage(e.target.value);}} className="mt-1 block min-h-12 w-full rounded-lg border p-2 text-base">{workerUiLanguages.map(l=><option key={l.code} value={l.code} lang={l.code}>{l.label}</option>)}</select></label>
  {!link&&!accessId&&!assessmentAccessId?<p role="alert" className="mt-4">{ui.badLink}</p>:<>
   <p className="mt-3 leading-7 text-slate-600">{ui.intro}</p>
   {!signedIn?<form className="mt-6 space-y-4" onSubmit={event=>{event.preventDefault();void load(true);}}>
    <label className="block font-semibold">{ui.email}<input type="email" autoComplete="username" required maxLength={320} disabled={busy} value={email} onChange={event=>setEmail(event.target.value)} className="mt-2 block w-full rounded-lg border p-3 text-base"/></label>
    <label className="block font-semibold">{ui.password}<input type="password" autoComplete="current-password" required disabled={busy} value={password} onChange={event=>setPassword(event.target.value)} className="mt-2 block w-full rounded-lg border p-3 text-base"/></label>
    <button disabled={busy||!ready} className="min-h-12 w-full rounded-lg bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">{busy?ui.busy:ui.login}</button>
   </form>:<div className="mt-4 flex flex-wrap gap-3"><button disabled={busy} onClick={()=>void load()} className="min-h-12 rounded-lg border px-4 py-3 font-semibold">{ui.reload}</button><button onClick={()=>void signOut()} className="min-h-12 rounded-lg border px-4 py-3">{ui.logout}</button></div>}
   {education&&<article className="mt-6 border-t pt-6"><h2 className="text-xl font-bold">{education.title}</h2><p className="mt-3">{education.siteName} · {education.workerName}</p><p className="mt-2 text-sm text-slate-600">{ui.expires} {new Date(education.expiresAt).toLocaleString(language,{timeZone:'Asia/Seoul'})} (KST)</p><p className="mt-4 rounded border p-2 text-sm font-semibold">{ui.source}</p><div lang="ko" className="mt-3 whitespace-pre-wrap break-words text-lg leading-8">{education.sourceTextKo}</div><p className="mt-6 text-sm text-slate-600">{ui.readOnly}</p>{link&&<ApprovedWorkerTranslation key={link.releaseId+':'+language} link={link} language={language} sourceText={education.sourceTextKo} request={options=>requestTenantWorkspace(async()=>{const {data}=await client.current!.auth.getSession();return data.session?.user.id===userId?data.session.access_token:null;},()=>generation.current,undefined,options)}/>}</article>}
   {education&&link&&userId&&<WorkerParticipationPanel key={userId+':'+link.releaseId+':'+link.workerId} userId={userId} link={link} language={language} registerExitGuard={registerParticipationGuard} request={options=>requestTenantWorkspace(async()=>{const {data}=await client.current!.auth.getSession();return data.session?.user.id===userId?data.session.access_token:null;},()=>generation.current,undefined,options)}/>}
   {education&&link&&userId&&<WorkerQuizPanel key={userId+':'+link.releaseId+':'+link.workerId} userId={userId} link={link} language={language} sourceText={education.sourceTextKo} registerExitGuard={registerQuizGuard} request={options=>requestTenantWorkspace(async()=>{const {data}=await client.current!.auth.getSession();return data.session?.user.id===userId?data.session.access_token:null;},()=>generation.current,undefined,options)}/>}
   {education&&link&&userId&&candidateId&&<WorkerScenarioCandidatePanel key={userId+':'+link.releaseId+':'+link.workerId+':'+candidateId} userId={userId} link={link} candidateId={candidateId} language={language} request={options=>requestTenantWorkspace(async()=>{const {data}=await client.current!.auth.getSession();return data.session?.user.id===userId?data.session.access_token:null;},()=>generation.current,undefined,options)}/>}
   {accessId&&signedIn&&userId&&<WorkerScenarioCandidatePanel key={userId+':'+accessId} userId={userId} accessId={accessId} language={language} request={options=>requestTenantWorkspace(async()=>{const {data}=await client.current!.auth.getSession();return data.session?.user.id===userId?data.session.access_token:null;},()=>generation.current,undefined,options)}/>}
   {assessmentAccessId&&signedIn&&userId&&<WorkerAssessmentAccessPanel key={userId+':'+assessmentAccessId+':'+sessionEpoch} userId={userId} accessId={assessmentAccessId} language={language} sessionEpoch={sessionEpoch} isCurrent={()=>generation.current===sessionEpoch&&client.current!==null} request={options=>requestTenantWorkspace(async()=>{const instance=client.current;if(!instance)return null;const {data}=await instance.auth.getSession();return data.session?.user.id===userId&&generation.current===sessionEpoch?data.session.access_token:null;},()=>generation.current,undefined,options)}/>}
   {error&&<div role="alert" className="mt-4 leading-7 text-red-700">{language==='ko'?error:<>{ui.error}<details className="text-sm" lang="ko"><summary className="cursor-pointer">관리자 확인 · 한국어 상세</summary>{error}</details></>}</div>}
  </>}
 </div></main>;
}
