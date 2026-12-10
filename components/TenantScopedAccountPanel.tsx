import React,{useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
type Account={id:string;site_id:string;email:string;work_role:string;state:'pending'|'active'|'revoked'|'blocked'};
const roles:Record<string,string>={field:'현장관리자',hq:'본사',executive:'경영진'};
const states:Record<string,string>={pending:'활성화 대기',active:'현장 소속 활성',revoked:'회수',blocked:'접근 차단'};
export default function TenantScopedAccountPanel({request,sites,onAccessLost}:{request:(options:TenantWorkspaceRequestOptions)=>Promise<any>;sites:{id:string;name:string}[];onAccessLost:(e:TenantWorkspaceRequestError)=>void}){
 const [rows,setRows]=useState<Account[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reasons,setReasons]=useState<Record<string,string>>({});
 const run=async(action?:'activate'|'revoke',id?:string)=>{
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   if(action&&id){await request({resource:'scoped-account-admin',method:'POST',body:{action,inviteId:id,reason:reasons[id]}});setNotice(action==='activate'?'현장 소속 목록 접근을 활성화했습니다. 업무 데이터 접근은 아직 연결되지 않았습니다.':'현장 소속 접근을 회수했습니다.');setReasons(prev=>({...prev,[id]:''}));}
   const data=await request({resource:'scoped-account-admin'});setRows(data.result.accounts);
  }catch(e){setRows(null);if(e instanceof TenantWorkspaceRequestError&&e.status===401)onAccessLost(e);else if(!(e instanceof TenantWorkspaceRequestError&&e.code==='REQUEST_CANCELLED'))setError(e instanceof Error?e.message:'소속 변경 결과를 확인하지 못했습니다.');}finally{setBusy(false);}
 };
 return <section className="space-y-3 rounded-lg border p-3" aria-label="현장 전용 소속 승인">
 <h3 className="font-bold">현장 전용 소속 승인·회수</h3>
 <p className="text-sm text-slate-600">기존 기업 전체 데이터 권한은 발급하지 않습니다. 이 단계는 배정 현장과 역할을 조회하는 권한만 활성화합니다.</p>
 <button type="button" disabled={busy} onClick={()=>void run()} className="min-h-11 rounded border px-3">수락된 계정 조회</button>
 {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}{notice&&<p role="status" className="text-emerald-800 text-sm">{notice}</p>}
 {rows&&<ul className="space-y-2">{rows.map(row=><li key={row.id} className="space-y-2 rounded border p-3 text-sm"><b className="break-all">{row.email}</b><p>{sites.find(s=>s.id===row.site_id)?.name||row.site_id} · {roles[row.work_role]||row.work_role} · {states[row.state]||'확인 필요'}</p>
 {(row.state==='pending'||row.state==='active'||row.state==='blocked')&&<><label className="block">변경 사유<input value={reasons[row.id]||''} onChange={e=>setReasons(prev=>({...prev,[row.id]:e.target.value}))} maxLength={500} className="block w-full min-h-11 rounded border p-2"/></label><button type="button" disabled={busy||(reasons[row.id]||'').trim().length<2} onClick={()=>{const action=row.state==='pending'?'activate':'revoke';if(window.confirm(action==='activate'?'이 계정의 지정 현장 소속 조회만 활성화합니까?':'이 계정의 지정 현장 접근을 회수합니까?'))void run(action,row.id);}} className="min-h-11 rounded bg-indigo-700 px-3 text-white disabled:opacity-50">{row.state==='pending'?'현장 소속 활성화':'현장 소속 회수'}</button></>}
 </li>)}</ul>}
 </section>;
}
