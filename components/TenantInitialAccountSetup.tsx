import React,{useEffect,useRef,useState} from 'react';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {requestTenantWorkspace} from '../utils/tenantWorkspaceRequest';
function readInviteHash(){const p=new URLSearchParams(typeof location==='undefined'?'':location.hash.slice(1)),v=p.getAll('token_hash');return v.length===1&&/^[A-Za-z0-9_-]{32,256}$/.test(v[0])&&p.get('type')==='invite'?v[0]:'';}
export default function TenantInitialAccountSetup(){
 const client=useRef<SupabaseClient|null>(null),generation=useRef(0),locked=useRef(false),identity=useRef(''),hash=useRef(readInviteHash());
 const [ready,setReady]=useState(false),[stage,setStage]=useState<'verify'|'password'|'code'|'done'>('verify'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  // Fragment is not sent to the server. Remove it from browser history before interactive work.
  if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  const url=import.meta.env.VITE_SUPABASE_URL||import.meta.env.NEXT_PUBLIC_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY||import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key||!hash.current){setError('올바른 신규 인증 메일 링크를 다시 열어 주세요. 기존 계정은 일반 로그인으로 이용하세요.');return;}
  const c=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});client.current=c;setReady(true);
  return()=>{generation.current++;identity.current='';c.auth.stopAutoRefresh();client.current=null;};
 },[]);
 const run=async(fn:(ticket:number,c:SupabaseClient)=>Promise<void>)=>{
  if(locked.current||!client.current)return;locked.current=true;const ticket=generation.current;setBusy(true);setError('');
  try{await fn(ticket,client.current);}catch{if(generation.current===ticket)setError('처리 결과를 확인하지 못했습니다. 입력을 확인하거나 본사 담당자에게 문의하세요.');}finally{locked.current=false;if(generation.current===ticket)setBusy(false);}
 };
 const verify=()=>void run(async(ticket,c)=>{
  if(!hash.current)return;
  const {data,error}=await c.auth.verifyOtp({token_hash:hash.current,type:'invite'});
  if(ticket!==generation.current)return;
  if(error||!data.user?.email||!data.session){setError('초대 인증 링크가 유효하지 않습니다. 새 메일 또는 기존 로그인 경로를 확인하세요.');return;}
  hash.current='';identity.current=data.user.id;setEmail(data.user.email);setStage('password');
 });
 const setInitialPassword=(e:React.FormEvent)=>{e.preventDefault();void run(async(ticket,c)=>{
  if(password.length<12||password!==confirm)return;
  const current=await c.auth.getUser();
  if(ticket!==generation.current)return;
  if(current.error||current.data.user?.id!==identity.current)throw Error('Identity changed');
  const r=await c.auth.updateUser({password});
  if(ticket!==generation.current)return;
  if(r.error||r.data.user?.id!==identity.current){setError('비밀번호 설정을 확인하지 못했습니다. 비밀번호 정책을 확인하세요.');return;}
  setPassword('');setConfirm('');setStage('code');
 });};
 const accept=(e:React.FormEvent)=>{e.preventDefault();void run(async(ticket,c)=>{
  if(!/^[A-Za-z0-9_-]{43}$/.test(code.trim()))return;
  const r=await requestTenantWorkspace(async()=>{const {data}=await c.auth.getSession();return data.session?.user.id===identity.current?data.session.access_token:null;},()=>generation.current,undefined,{resource:'account-invite-accept',method:'POST',body:{token:code.trim()}});
  if(ticket!==generation.current)return;
  if(r.result?.state!=='verified_pending_scope')throw Error('Unconfirmed');
  setCode('');setStage('done');identity.current='';await c.auth.signOut({scope:'local'}).catch(()=>undefined);
 });};
 return <main className="min-h-screen bg-slate-100 p-3 text-slate-900 sm:p-8"><section className="mx-auto max-w-lg space-y-4 rounded-xl bg-white p-4 shadow-sm"><h1 className="text-xl font-bold">PSI 신규 개인계정 설정</h1><p className="text-sm">1. 이메일 인증 → 2. 본인 비밀번호 설정 → 3. 본사 초대 코드 수락 → 4. 본사 권한 활성화</p>
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 {stage==='verify'&&<button type="button" disabled={!ready||busy} onClick={verify} className="min-h-12 w-full rounded bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">신규 인증 메일 확인</button>}
 {stage==='password'&&<form onSubmit={setInitialPassword} className="space-y-3"><p className="break-all text-sm">확인된 이메일: {email}</p><label className="block text-sm">본인 비밀번호 (12자 이상)<input required type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy} className="block min-h-12 w-full rounded border p-2"/></label><label className="block text-sm">비밀번호 확인<input required type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} disabled={busy} className="block min-h-12 w-full rounded border p-2"/></label><p className="text-xs">본사는 이 비밀번호를 알 수 없습니다. 다른 서비스와 공유하지 마세요.</p><button disabled={busy||password.length<12||password!==confirm} className="min-h-12 w-full rounded bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">내 비밀번호 설정</button></form>}
 {stage==='code'&&<form onSubmit={accept} className="space-y-3"><p className="text-sm">비밀번호 설정 완료. 본사에서 별도로 전달받은 코드를 입력하세요.</p><label className="block text-sm">일회용 현장 초대 코드<input required type="password" autoComplete="off" maxLength={43} value={code} onChange={e=>setCode(e.target.value)} disabled={busy} className="block min-h-12 w-full rounded border p-2"/></label><button disabled={busy||!/^[A-Za-z0-9_-]{43}$/.test(code.trim())} className="min-h-12 w-full rounded bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">초대 수락</button></form>}
 {stage==='done'&&<p role="status" className="rounded border p-3 font-bold">초대 수락 완료 · 본사 권한 활성화 대기. 아직 현장 자료에 접근할 수 없습니다.</p>}
 <a href="/saas/access?workspace=invite" className="block min-h-11 underline">기존 계정 로그인 및 초대 수락</a><a href="/saas/access?workspace=scoped" className="block min-h-11 underline">개인계정 업무환경</a>
 </section></main>;
}
