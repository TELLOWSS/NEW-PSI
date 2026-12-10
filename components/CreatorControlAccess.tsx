import React,{useEffect,useRef,useState} from 'react';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {requestTenantWorkspace} from '../utils/tenantWorkspaceRequest';
const labels:Record<string,string>={maintenance_enable:'통합관제 유지보수 모드 요청',maintenance_disable:'통합관제 유지보수 해제 요청',feature_pause:'통합관제 기능 중지 요청',feature_resume:'통합관제 기능 재개 요청',account_suspend:'계정 정지 요청',account_restore:'계정 복원 요청',tenant_diagnose:'기업 상태 진단',backup_verify:'백업 검증 요청',restore_request:'복구 요청',rollback_request:'배포 롤백 요청'};
const system=['maintenance_enable','maintenance_disable','feature_pause','feature_resume','rollback_request'];
type Scope={kind:'system'|'tenant';tenant_id:string|null};
type Row={id:string;actor_id:string;kind:string;tenant_id:string|null;action:string;incident:string;reason:string;state:string;expires_at:string|null};
type Snapshot={role:'creator'|'approver';scopes:Scope[];requests:Row[];commandPauses:{mode:'maintenance'|'feature';requestId:string;until:string}[]};
const executable=['maintenance_enable','maintenance_disable','feature_pause','feature_resume'];
export default function CreatorControlAccess(){
 const client=useRef<SupabaseClient|null>(null),generation=useRef(0),locked=useRef(false),mfaUntil=useRef(0);
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[user,setUser]=useState(''),[factor,setFactor]=useState(''),[factors,setFactors]=useState<{id:string;friendly_name?:string}[]>([]),[code,setCode]=useState(''),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[scopeKey,setScopeKey]=useState(''),[action,setAction]=useState(''),[incident,setIncident]=useState(''),[reason,setReason]=useState(''),[requestId,setRequestId]=useState(''),[diagnostic,setDiagnostic]=useState<{activeSites:number;equipmentChecks:number;pendingReview:number}|null>(null);
 useEffect(()=>{
  const url=import.meta.env.VITE_SUPABASE_URL||import.meta.env.NEXT_PUBLIC_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY||import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key){setError('인증 서비스 설정 확인 필요');return;}
  const c=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});client.current=c;setReady(true);
  return()=>{generation.current++;c.auth.stopAutoRefresh();client.current=null;};
 },[]);
 const run=async(fn:(ticket:number)=>Promise<void>)=>{
  if(locked.current)return;locked.current=true;const ticket=generation.current;setBusy(true);setError('');setNotice('');setDiagnostic(null);
  try{await fn(ticket);}catch(e){if(generation.current===ticket){setSnapshot(null);setError(e instanceof Error?e.message:'서버 통제권한 확인 실패');}}finally{locked.current=false;if(generation.current===ticket)setBusy(false);}
 };
 useEffect(()=>{const timer=window.setInterval(()=>{if(mfaUntil.current&&Date.now()>=mfaUntil.current){mfaUntil.current=0;setSnapshot(null);setDiagnostic(null);setNotice('MFA 유효시간이 경과했습니다. 인증 앱 재인증이 필요합니다.');}},1000);return()=>window.clearInterval(timer);},[]);
 const token=async()=>{const c=client.current;if(!c)return null;const {data}=await c.auth.getSession();return data.session?.user.id===user?data.session.access_token:null;};
 const call=(body?:unknown)=>requestTenantWorkspace(token,()=>generation.current,undefined,{resource:'creator-control',method:body?'POST':'GET',body});
 const load=async()=>{const r=await call();if(Date.now()>=mfaUntil.current)throw new Error('MFA 유효시간이 경과했습니다. 재인증하세요.');setSnapshot(r.result);};
 const login=(e:React.FormEvent)=>{e.preventDefault();void run(async(ticket)=>{
  const c=client.current;if(!c)return;
  const result=await c.auth.signInWithPassword({email:email.trim(),password});setPassword('');
  if(result.error||!result.data.user)throw new Error('로그인 정보를 확인하세요.');
  if(generation.current!==ticket)return;
  const list=await c.auth.mfa.listFactors();
  if(list.error||!list.data?.totp.length){await c.auth.signOut({scope:'local'});throw new Error('등록된 인증 앱이 필요합니다. 별도 운영자 등록 절차를 이용하세요.');}
  if(generation.current!==ticket)return;setUser(result.data.user.id);setFactors(list.data.totp);setFactor(list.data.totp[0].id);
 });};
 const verify=(e:React.FormEvent)=>{e.preventDefault();void run(async(ticket)=>{
  const c=client.current;if(!c)return;setSnapshot(null);
  const result=await c.auth.mfa.challengeAndVerify({factorId:factor,code});setCode('');
  if(result.error)throw new Error('인증 앱 코드를 다시 확인하세요.');
  if(generation.current===ticket){mfaUntil.current=Date.now()+295000;await load();}
 });};
 const logout=async()=>{generation.current++;mfaUntil.current=0;setUser('');setPassword('');setCode('');setSnapshot(null);setDiagnostic(null);setReason('');setIncident('');setRequestId('');setScopeKey('');setAction('');setFactors([]);setFactor('');setBusy(false);setError('');setNotice('');await client.current?.auth.signOut({scope:'local'}).catch(()=>undefined);};
 const selected=snapshot?.scopes.find(s=>(s.kind+':'+(s.tenant_id||''))===scopeKey);
 const submit=(e:React.FormEvent)=>{e.preventDefault();if(!selected)return;const id=requestId||crypto.randomUUID();setRequestId(id);void run(async()=>{
  await call({operation:'request',id,kind:selected.kind,...(selected.kind==='tenant'?{tenantId:selected.tenant_id}:{}),action,incident,reason});
  setRequestId('');setIncident('');setReason('');setNotice('요청 기록 완료 · 독립 승인 대기 · 실제 운영 변경 없음');await load();
 });};
 const operate=(op:'approve'|'revoke'|'diagnose'|'execute',row:Row)=>{if(!window.confirm(op==='approve'?'이 사건·범위·행위에 대한 최대 60분 권한을 승인합니까? 실제 운영 변경은 실행되지 않습니다.':op==='revoke'?'비상권한 요청을 회수합니까?' :op==='execute'?'승인된 통합관제 중지 또는 복원을 실행합니까? 원본 접수·현장별 검토는 계속 가능합니다.':'승인된 기업의 읽기 전용 상태 진단을 실행합니까?'))return;void run(async()=>{const r=await call({operation:op,id:row.id});setNotice(op==='approve'?'독립 승인 기록 완료 · 운영 변경 미실행':op==='revoke'?'회수 기록 완료':op==='execute'?'통제 실행 이력 확인 · 현재 상태는 아래 서버 조회 결과를 확인하세요.':'서버 진단 완료 · 감사기록 저장');await load();if(op==='diagnose'&&Date.now()<mfaUntil.current)setDiagnostic(r.result.diagnostic);});};
 const state:Record<string,string>={pending:'독립 승인 대기',approved:'승인됨 · 운영 변경 미실행',executed:'실행 이력 기록됨',expired:'만료',request_expired:'요청 만료',revoked:'회수'};
 return <main className="min-h-screen bg-slate-100 px-4 py-8 text-slate-900"><section className="mx-auto max-w-3xl space-y-4 rounded-2xl bg-white p-5 shadow">
 <p className="text-xs font-bold text-indigo-700">PSI SOVEREIGN CONTROL · 제한 시험판</p><h1 className="text-2xl font-bold">제작자 비상통제센터</h1><p className="text-sm">일반 업무 계정과 별도 운영 권한. 독립 승인 및 최근 5분 이내 인증 앱 재인증 필수. 권한 요청·승인·회수, 읽기 진단 및 통합관제 한정 유지보수·기능 중지/복원을 지원합니다. 현장별 원본 접수·검토는 유지합니다. 계정 정지·복구·롤백은 아직 실행하지 않습니다.</p>
 {error&&<p role="alert" className="rounded border p-3 text-sm text-red-700">{error}</p>}{notice&&<p role="status" className="text-sm text-emerald-800">{notice}</p>}
 {!user?<form onSubmit={login} className="space-y-3"><label className="block text-sm">운영자 이메일<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy} className="block w-full rounded border p-3"/></label><label className="block text-sm">비밀번호<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy} className="block w-full rounded border p-3"/></label><button disabled={!ready||busy} className="min-h-11 rounded bg-indigo-700 px-4 text-white">운영자 로그인</button></form>:<>
 <form onSubmit={verify} className="space-y-2 rounded border p-3"><label className="block text-sm">등록 인증 앱<select value={factor} onChange={e=>setFactor(e.target.value)} disabled={busy} className="block min-h-11 w-full rounded border">{factors.map(f=><option key={f.id} value={f.id}>{f.friendly_name||'등록 인증 앱'}</option>)}</select></label><label className="block text-sm">6자리 인증코드<input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)} disabled={busy} className="block w-full rounded border p-3"/></label><button disabled={busy||!factor||!/^\d{6}$/.test(code)} className="min-h-11 rounded bg-indigo-700 px-4 text-white">MFA 재인증 및 서버 권한 확인</button></form>
 <button disabled={busy} onClick={()=>void logout()} className="min-h-11 underline">로그아웃</button>
 {snapshot&&<><p className="font-bold">{snapshot.role==='creator'?'제작자':'독립 승인자'} · 승인된 범위 {snapshot.scopes.length}개</p><button disabled={busy} onClick={()=>void run(load)} className="min-h-11 rounded border px-3">서버 최신 권한 조회</button>
 {snapshot.scopes.some(s=>s.kind==='system')&&<section className="rounded border p-3 text-sm"><h2 className="font-bold">통합관제 서버 통제 상태</h2>{snapshot.commandPauses.length===0?<p>활성 중지 정책 없음 (최종 서버 조회 기준)</p>:snapshot.commandPauses.map(p=><p key={p.mode}>{p.mode==='maintenance'?'유지보수':'기능 중지'} · {new Date(p.until).toLocaleString('ko-KR')}까지 · 회수 또는 만료 시 자동 해제</p>)}<p className="text-xs text-slate-600">두 정책 모두 해제되어야 통합관제가 재개됩니다. 안전증빙 등록·조회·현장별 검토는 중지 대상이 아닙니다.</p></section>}
 {snapshot.role==='creator'&&<form onSubmit={submit} className="space-y-2 rounded border p-3"><h2 className="font-bold">긴급 권한 요청</h2><label className="block text-sm">허용 범위<select required disabled={busy||!!requestId} value={scopeKey} onChange={e=>{setScopeKey(e.target.value);setAction('');}} className="block min-h-11 w-full rounded border"><option value="">범위 선택</option>{snapshot.scopes.map(s=><option key={s.kind+':'+(s.tenant_id||'')} value={s.kind+':'+(s.tenant_id||'')}>{s.kind==='system'?'시스템':s.tenant_id}</option>)}</select></label><label className="block text-sm">행위<select required disabled={busy||!!requestId} value={action} onChange={e=>setAction(e.target.value)} className="block min-h-11 w-full rounded border"><option value="">행위 선택</option>{selected&&Object.entries(labels).filter(([k])=>system.includes(k)===(selected.kind==='system')).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="block text-sm">사건번호<input required minLength={3} maxLength={100} value={incident} onChange={e=>setIncident(e.target.value)} disabled={busy||!!requestId} className="block w-full rounded border p-2"/></label><label className="block text-sm">요청 사유<textarea required minLength={10} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy||!!requestId} className="block w-full rounded border p-2"/></label><button disabled={busy||!selected||!action||incident.trim().length<3||reason.trim().length<10} className="min-h-11 rounded bg-indigo-700 px-3 text-white">{requestId?'동일 요청 재확인':'독립 승인 요청'}</button>{requestId&&<p className="text-xs break-all">접수 미확인: {requestId} · 같은 요청을 재확인하세요.</p>}</form>}
 <h2 className="font-bold">비상권한 요청 및 승인 이력</h2>{snapshot.requests.map(row=><article key={row.id} className="space-y-1 rounded border p-3 text-sm"><b>{labels[row.action]||row.action} · {state[row.state]||'확인 필요'}</b><p className="break-all">{row.kind==='system'?'시스템':row.tenant_id} · {row.incident}</p><p className="break-words">{row.reason}</p>{row.expires_at&&<p>권한 만료: {new Date(row.expires_at).toLocaleString('ko-KR')}</p>}<div className="flex flex-wrap gap-2">{snapshot.role==='approver'&&row.state==='pending'&&<button disabled={busy} onClick={()=>operate('approve',row)} className="min-h-11 rounded border px-3">독립 승인</button>}{['pending','approved','executed'].includes(row.state)&&<button disabled={busy} onClick={()=>operate('revoke',row)} className="min-h-11 rounded border px-3">회수</button>}{snapshot.role==='creator'&&row.state==='approved'&&row.action==='tenant_diagnose'&&<button disabled={busy} onClick={()=>operate('diagnose',row)} className="min-h-11 rounded bg-indigo-700 px-3 text-white">기업 상태 진단</button>}{snapshot.role==='creator'&&row.state==='approved'&&executable.includes(row.action)&&<button disabled={busy} onClick={()=>operate('execute',row)} className="min-h-11 rounded bg-indigo-700 px-3 text-white">{row.action==='maintenance_disable'||row.action==='feature_resume'?'승인된 복원 실행':'승인된 통합관제 중지 실행'}</button>}</div></article>)}
 {diagnostic&&<div role="status" className="rounded border p-3 text-sm">활성 현장 {diagnostic.activeSites} · 장비점검 {diagnostic.equipmentChecks} · 검토대기 {diagnostic.pendingReview}</div>}</>}
 </>}</section></main>;
}
