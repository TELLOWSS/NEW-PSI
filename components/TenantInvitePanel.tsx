import React,{useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Invite={id:string;site_id:string;email:string;work_role:string;expires_at:string;accepted_at:string|null;revoked_at:string|null};
const labels:Record<string,string>={field:'현장관리자',hq:'본사관리자',executive:'경영진'};
export default function TenantInvitePanel({request,sites,onAccessLost}:{request:(options:TenantWorkspaceRequestOptions)=>Promise<any>;sites:{id:string;name:string}[];onAccessLost:(error:TenantWorkspaceRequestError)=>void}){
 const [delivery,setDelivery]=useState<Record<string,string>>({}),[deliveryReady,setDeliveryReady]=useState(false),[deliveryError,setDeliveryError]=useState('');
 const [items,setItems]=useState<Invite[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [siteId,setSiteId]=useState(''),[email,setEmail]=useState(''),[workRole,setWorkRole]=useState('field'),[reason,setReason]=useState(''),[token,setToken]=useState('');
 const refresh=async()=>{const data=await request({resource:'account-invites'});setItems(data.result.invites);try{const d=await request({resource:'account-invite-delivery'});setDelivery(Object.fromEntries(d.result.deliveries.map((row:any)=>[row.invite_id,row.state])));setDeliveryReady(true);setDeliveryError('');}catch(e){setDeliveryReady(false);setDelivery({});setDeliveryError('신규 인증 메일 발급 상태 미확인 또는 기능 비활성');if(e instanceof TenantWorkspaceRequestError&&e.status===401)onAccessLost(e);}};
 const run=async(action?:Record<string,unknown>)=>{
  if(busy)return;setBusy(true);setError('');setNotice('');setToken('');
  try{
   if(action){const data=await request({resource:'account-invites',method:'POST',body:action});if(action.action==='issue'){setToken(data.result.token);setNotice('초대가 생성되었습니다. 코드만 대상자에게 별도 안전한 경로로 전달하세요. 메일은 발송되지 않았습니다.');setEmail('');setReason('');}else setNotice('초대를 회수했습니다.');}
   await refresh();
  }catch(e){setItems(null);if(e instanceof TenantWorkspaceRequestError&&e.status===401)onAccessLost(e);else if(!(e instanceof TenantWorkspaceRequestError&&e.code==='REQUEST_CANCELLED'))setError(e instanceof Error?e.message:'처리 결과를 확인할 수 없습니다.');}finally{setBusy(false);}
 };
 const issueAuth=async(inviteId:string)=>{if(busy||!deliveryReady||delivery[inviteId]||!window.confirm('지정된 대상 이메일에 신규 인증계정 발급 메일을 요청하시겠습니까? 기존 계정 비밀번호는 변경하지 않습니다.'))return;setBusy(true);setError('');setNotice('');try{const r=await request({resource:'account-invite-delivery',method:'POST',body:{inviteId}});if(r.result?.inviteId!==inviteId||r.result?.state!=='provider_accepted')throw new Error('발급 응답 확인 필요');setNotice('인증 서비스가 신규 초대 요청을 수락했습니다. 메일 도착과 사용자 확인은 별도입니다.');}catch(e){if(e instanceof TenantWorkspaceRequestError&&e.status===401)onAccessLost(e);else setError(e instanceof Error?e.message:'발급 결과 미확인 · 임의 재발급 금지');}finally{try{await refresh();}catch{setDeliveryReady(false);setDeliveryError('발급 상태를 다시 조회하세요.');}setBusy(false);}};
 const deliveryLabels:Record<string,string>={claimed:'발급 시도 기록 · 결과 확인 필요',provider_accepted:'인증 서비스 수락 · 메일 도착 미확인',unconfirmed:'발급 결과 미확인 · 운영자 확인 필요'};
 return <section className="space-y-3 rounded-lg border p-3" aria-label="신규 개인계정 초대">
  <h3 className="font-bold">개인계정 초대 · 이메일 확인</h3>
  <p className="text-xs text-slate-600">24시간 유효한 일회용 초대. 먼저 현장·역할 초대를 생성하고, 신규 계정인 경우에만 인증 메일을 요청하세요. 비밀번호는 본인이 설정하며 본사는 알 수 없습니다. 기존 계정은 기존 로그인으로 코드만 수락합니다.</p>
  <button type="button" disabled={busy} onClick={()=>void run()} className="min-h-11 rounded border px-3">초대 목록 조회</button>
  {deliveryError&&<p className="text-xs text-slate-600">{deliveryError}</p>}
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
  {notice&&<p role="status" className="text-sm text-emerald-800">{notice}</p>}
  {token&&<div className="space-y-2 rounded border p-2"><p className="text-sm font-bold">일회용 초대 코드 (이 화면에서만 표시)</p><input readOnly value={token} aria-label="일회용 초대 코드" className="w-full break-all rounded border p-2"/><p className="text-xs">대상자에게 별도 안전한 경로로 코드를 전달하세요. 신규 계정은 인증 메일에서 비밀번호 설정 후 코드 수락, 기존 계정은 /saas/access?workspace=invite 에서 코드 수락.</p><button type="button" onClick={()=>setToken('')} className="min-h-11 rounded border px-3">코드 숨기기</button></div>}
  {items&&<>
   <form className="space-y-2" onSubmit={e=>{e.preventDefault();void run({action:'issue',siteId,email,workRole,reason});}}>
    <label className="block text-sm">배정 예정 현장<select required value={siteId} onChange={e=>setSiteId(e.target.value)} className="block min-h-11 w-full rounded border p-2"><option value="">선택</option>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label className="block text-sm">대상 이메일<input type="email" required maxLength={320} value={email} onChange={e=>setEmail(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label>
    <label className="block text-sm">배정 예정 역할<select value={workRole} onChange={e=>setWorkRole(e.target.value)} className="block min-h-11 w-full rounded border p-2">{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label className="block text-sm">초대 사유<input required minLength={2} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label>
    <button disabled={busy||!siteId||!email||reason.trim().length<2} className="min-h-11 rounded bg-indigo-700 px-4 text-white disabled:opacity-50">일회용 초대 생성</button>
   </form>
   <ul className="max-h-72 space-y-2 overflow-auto">{items.map(i=><li key={i.id} className="rounded border p-2 text-sm"><b className="break-all">{i.email}</b><p>{sites.find(s=>s.id===i.site_id)?.name||i.site_id} · {labels[i.work_role]||i.work_role}</p><p>{i.revoked_at?'회수됨':i.accepted_at?'이메일 확인 · 권한 승인 대기':Date.parse(i.expires_at)<=Date.now()?'만료':'수락 대기'}</p>{delivery[i.id]&&<p className="text-xs">{deliveryLabels[delivery[i.id]]}</p>}{deliveryReady&&!delivery[i.id]&&!i.revoked_at&&!i.accepted_at&&Date.parse(i.expires_at)>Date.now()&&<button type="button" disabled={busy} onClick={()=>void issueAuth(i.id)} className="mr-2 min-h-11 rounded border px-2 text-indigo-700">신규 인증계정 메일 요청</button>}{!i.revoked_at&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('이 초대를 회수하시겠습니까?'))void run({action:'revoke',inviteId:i.id});}} className="min-h-11 text-red-700 underline">초대 회수</button>}</li>)}</ul>
  </>}
 </section>;
}
