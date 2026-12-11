import React, { useState, useRef, useCallback, useEffect } from 'react';
import TenantScopedAccountPanel from './TenantScopedAccountPanel';
import ScenarioLanguageQualificationPanel from './ScenarioLanguageQualificationPanel';
import ScenarioReviewerQualificationPanel from './ScenarioReviewerQualificationPanel';
import ScenarioReceiptCheckPanel from './ScenarioReceiptCheckPanel';
import ScenarioLocalizationReceiptCheckPanel from './ScenarioLocalizationReceiptCheckPanel';
import SafetyScenarioAdminPanel from './SafetyScenarioAdminPanel';
import ScenarioDeploymentCandidatePanel from './ScenarioDeploymentCandidatePanel';
import QuizComprehensionPanel from './QuizComprehensionPanel';
import QuizReceiptCheckPanel from './QuizReceiptCheckPanel';
import EducationQuizAdminPanel from './EducationQuizAdminPanel';
import {TranslationAdminPanel} from './EducationTranslationPanels';
import {ParticipationBindPanel} from './TenantParticipationPanels';
import TenantInvitePanel from './TenantInvitePanel';
import { TenantWorkspaceRequestError, type TenantWorkspaceRequestOptions } from '../utils/tenantWorkspaceRequest';
type Site = { id:string; name:string; active:boolean };
type Member = { user_id:string; role:string };
type Assignment = { site_id:string; user_id:string; work_role:string; active:boolean };
type Snapshot = { sites:Site[]; members:Member[]; assignments:Assignment[]; canReconcileDeployment?:boolean };
const labels:Record<string,string> = { field:'현장관리자', hq:'본사관리자', executive:'경영진', reviewer:'현장 계정', admin:'기업 관리자', viewer:'조회 계정', owner:'기업 책임자' };
const allowed:Record<string,string> = { reviewer:'field', admin:'hq', viewer:'executive' };
export default function TenantSiteAdminPanel({request,onAccessLost,accountId,tenantId,registerExitGuard}:{
 accountId:string;tenantId:string;registerExitGuard:(guard:()=>boolean)=>()=>void;
 key?:string;
 request:(options:TenantWorkspaceRequestOptions)=>Promise<any>;
 onAccessLost:(error:TenantWorkspaceRequestError)=>void;
}) {
 const quizGuard=useRef<(()=>boolean)|null>(null),auditGuard=useRef<(()=>boolean)|null>(null),scenarioGuard=useRef<(()=>boolean)|null>(null),scenarioAuditGuard=useRef<(()=>boolean)|null>(null),reviewerGuard=useRef<(()=>boolean)|null>(null),languageGuard=useRef<(()=>boolean)|null>(null),localizationAuditGuard=useRef<(()=>boolean)|null>(null);
 const registerQuizGuard=useCallback((guard:()=>boolean)=>{quizGuard.current=guard;return()=>{if(quizGuard.current===guard)quizGuard.current=null;};},[]);
 const registerAuditGuard=useCallback((guard:()=>boolean)=>{auditGuard.current=guard;return()=>{if(auditGuard.current===guard)auditGuard.current=null;};},[]);
 const registerScenarioGuard=useCallback((guard:()=>boolean)=>{scenarioGuard.current=guard;return()=>{if(scenarioGuard.current===guard)scenarioGuard.current=null;};},[]);
 const registerScenarioAuditGuard=useCallback((guard:()=>boolean)=>{scenarioAuditGuard.current=guard;return()=>{if(scenarioAuditGuard.current===guard)scenarioAuditGuard.current=null;};},[]);
 const registerReviewerGuard=useCallback((guard:()=>boolean)=>{reviewerGuard.current=guard;return()=>{if(reviewerGuard.current===guard)reviewerGuard.current=null;};},[]);
 const registerLanguageGuard=useCallback((guard:()=>boolean)=>{languageGuard.current=guard;return()=>{if(languageGuard.current===guard)languageGuard.current=null;};},[]);
 const registerLocalizationAuditGuard=useCallback((guard:()=>boolean)=>{localizationAuditGuard.current=guard;return()=>{if(localizationAuditGuard.current===guard)localizationAuditGuard.current=null;};},[]);
 const canLeave=()=> (!quizGuard.current||quizGuard.current())&&(!auditGuard.current||auditGuard.current())&&(!scenarioGuard.current||scenarioGuard.current())&&(!scenarioAuditGuard.current||scenarioAuditGuard.current())&&(!reviewerGuard.current||reviewerGuard.current())&&(!languageGuard.current||languageGuard.current())&&(!localizationAuditGuard.current||localizationAuditGuard.current());
 useEffect(()=>registerExitGuard(()=> (!quizGuard.current||quizGuard.current())&&(!auditGuard.current||auditGuard.current())&&(!scenarioGuard.current||scenarioGuard.current())&&(!scenarioAuditGuard.current||scenarioAuditGuard.current())&&(!reviewerGuard.current||reviewerGuard.current())&&(!languageGuard.current||languageGuard.current())&&(!localizationAuditGuard.current||localizationAuditGuard.current())),[registerExitGuard]);
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [name,setName]=useState('');
 const [siteId,setSiteId]=useState('');
 const [userId,setUserId]=useState('');
 const [reason,setReason]=useState('');
 const [createReason,setCreateReason]=useState('');
 const selectedMember=snapshot?.members.find(m=>m.user_id===userId);
 const workRole=selectedMember ? allowed[selectedMember.role] : undefined;
 const site=snapshot?.sites.find(s=>s.id===siteId);
 const existing=snapshot?.assignments.find(a=>a.site_id===siteId&&a.user_id===userId);
 const fail=(e:unknown)=>{
   setSnapshot(null);
   if(e instanceof TenantWorkspaceRequestError && e.status===401){onAccessLost(e);return;}
   if(e instanceof TenantWorkspaceRequestError && e.code==='REQUEST_CANCELLED')return;
   setError(e instanceof Error ? e.message : '요청 결과를 확인할 수 없습니다.');
 };
 const read=async()=>{
   const data=await request({resource:'site-admin'});
   setSnapshot(data.result);
 };
 const refresh=async()=>{
   if(busy||!canLeave())return; setBusy(true);setError('');setNotice('');setSnapshot(null);
   try{await read();}catch(e){fail(e);}finally{setBusy(false);}
 };
 const mutate=async(body:Record<string,unknown>)=>{
   if(busy||!snapshot||!canLeave())return;setBusy(true);setError('');setNotice('');
   try{
     await request({resource:'site-admin',method:'POST',body});
     setNotice('서버에서 변경을 확인했습니다. 최신 목록을 조회합니다.');
     setName('');setReason('');setCreateReason('');
     setSnapshot(null);await read();
   }catch(e){fail(e);}finally{setBusy(false);}
 };
 const submitAssign=(action:'assign'|'revoke')=>{
   if(!site?.active||!selectedMember||!reason.trim()||!siteId||!userId)return;
   if(action==='assign'&&(!workRole||(existing&&existing.work_role!==workRole)))return;
   if(action==='revoke'&&(!existing?.active||!window.confirm('이 계정의 해당 현장 접근권한을 회수하시겠습니까? 다른 현장과 원본 기록은 유지됩니다.')))return;
   void mutate({action,siteId,userId,reason,...(action==='assign'?{workRole}: {})});
 };
 return <section className="mt-6 space-y-4 rounded-xl border border-slate-300 p-4" aria-label="본사 현장 및 계정관리">
   <h2 className="text-lg font-bold">본사 현장·계정 관리센터</h2>
   <p className="text-sm text-slate-600">승인된 기업 운영자만 서버에 현장을 개설하고 기존 개인 기업 계정의 현장 소속을 배정·회수할 수 있습니다. 초대 수락은 별도의 격리 검증 및 접근권 승인 전까지 대기 상태로 유지됩니다.</p>
   <button type="button" onClick={()=>void refresh()} disabled={busy} className="min-h-11 rounded-lg bg-indigo-700 px-4 text-white disabled:opacity-50">{busy?'처리 중…':'서버 현장·계정 목록 확인'}</button>
   {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
   {notice&&<p role="status" className="text-sm text-emerald-800">{notice}</p>}
   {snapshot&&<>
     <div className="grid grid-cols-2 gap-2 text-sm"><p>활성 현장 <b>{snapshot.sites.filter(s=>s.active).length}</b>개</p><p>현장 권한 배정 <b>{snapshot.assignments.filter(a=>a.active).length}</b>건</p></div>
     <ul className="max-h-64 space-y-2 overflow-auto">{snapshot.sites.map(s=><li key={s.id} className="rounded-lg border p-2 text-sm"><b>{s.name}</b> · {s.active?'운영 중':'비활성'}<p className="break-all text-xs text-slate-600">현장 ID: {s.id}</p></li>)}</ul>
     <TenantInvitePanel request={request} sites={snapshot.sites.filter(s=>s.active)} onAccessLost={onAccessLost} />
     <TenantScopedAccountPanel request={request} sites={snapshot.sites} onAccessLost={onAccessLost} />
     <ParticipationBindPanel sites={snapshot.sites} request={request} onAccessLost={onAccessLost}/>
     <TranslationAdminPanel sites={snapshot.sites} request={request} onAccessLost={onAccessLost}/>
     <EducationQuizAdminPanel sites={snapshot.sites} request={request} onAccessLost={onAccessLost} userId={accountId} tenantId={tenantId} registerExitGuard={registerQuizGuard}/>
     <QuizReceiptCheckPanel sites={snapshot.sites} request={request} onAccessLost={onAccessLost} registerExitGuard={registerAuditGuard}/>
     <ScenarioLanguageQualificationPanel userId={accountId} tenantId={tenantId} sites={snapshot.sites} request={request} onAccessLost={onAccessLost} registerExitGuard={registerLanguageGuard}/>
     <ScenarioReviewerQualificationPanel userId={accountId} tenantId={tenantId} sites={snapshot.sites} request={request} onAccessLost={onAccessLost} registerExitGuard={registerReviewerGuard}/>
     <ScenarioReceiptCheckPanel sites={snapshot.sites} request={request} onAccessLost={onAccessLost} registerExitGuard={registerScenarioAuditGuard}/>
     <ScenarioLocalizationReceiptCheckPanel key={tenantId+':'+accountId} sites={snapshot.sites} request={request} onAccessLost={onAccessLost} registerExitGuard={registerLocalizationAuditGuard}/>
     <SafetyScenarioAdminPanel sites={snapshot.sites} request={request} onAccessLost={onAccessLost} userId={accountId} tenantId={tenantId} registerExitGuard={registerScenarioGuard}/>
     <ScenarioDeploymentCandidatePanel key={tenantId+':'+accountId} canReconcile={snapshot.canReconcileDeployment===true} userId={accountId} tenantId={tenantId} sites={snapshot.sites} request={request} onAccessLost={onAccessLost}/>
     <QuizComprehensionPanel sites={snapshot.sites} request={request} onAccessLost={onAccessLost}/>
     <form onSubmit={e=>{e.preventDefault();void mutate({action:'create_site',name,reason:createReason});}} className="space-y-2 rounded-lg border p-3">
       <h3 className="font-bold">신규 현장 개설</h3>
       <label className="block text-sm">현장명<input className="block min-h-11 w-full rounded border p-2" required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label>
       <label className="block text-sm">개설 사유<input className="block min-h-11 w-full rounded border p-2" required minLength={2} maxLength={500} value={createReason} onChange={e=>setCreateReason(e.target.value)}/></label>
       <button disabled={busy||name.trim().length<2||createReason.trim().length<2} className="min-h-11 rounded bg-indigo-700 px-4 text-white disabled:opacity-50">현장 개설</button>
     </form>
     <div className="space-y-2 rounded-lg border p-3">
       <h3 className="font-bold">기존 개인 계정 현장 배정·회수</h3>
       <label className="block text-sm">현장<select className="block min-h-11 w-full rounded border p-2" value={siteId} onChange={e=>setSiteId(e.target.value)}><option value="">현장 선택</option>{snapshot.sites.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
       <label className="block text-sm">기존 기업 계정 (사용자 ID 확인 필수)<select className="block min-h-11 w-full rounded border p-2" value={userId} onChange={e=>setUserId(e.target.value)}><option value="">계정 선택</option>{snapshot.members.map(m=><option key={m.user_id} value={m.user_id}>{labels[m.role]||m.role} · {m.user_id}</option>)}</select></label>
       <p className="break-all text-sm">배정 가능 역할: {workRole?labels[workRole]:'없음'} / 현재 배정: {existing?labels[existing.work_role]+' · '+(existing.active?'활성':'회수됨'):'없음'}</p>
       <label className="block text-sm">변경 사유<input className="block min-h-11 w-full rounded border p-2" maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
       <div className="flex flex-wrap gap-2"><button type="button" disabled={busy||!site?.active||!workRole||reason.trim().length<2||!!existing?.active||!!(existing&&existing.work_role!==workRole)} onClick={()=>submitAssign('assign')} className="min-h-11 rounded bg-indigo-700 px-4 text-white disabled:opacity-50">현장 권한 배정</button>
       <button type="button" disabled={busy||!site?.active||!selectedMember||!existing?.active||reason.trim().length<2} onClick={()=>submitAssign('revoke')} className="min-h-11 rounded border border-red-700 px-4 text-red-700 disabled:opacity-50">현장 권한 회수</button></div>
       <p className="text-xs text-slate-600">기존 기업 권한은 변경하지 않습니다. 회수는 해당 현장 소속 전체에 영향을 주며 이력과 원본은 삭제하지 않습니다.</p>
     </div>
   </>}
 </section>;
}
