import React,{useEffect,useState,useRef} from 'react';
import {safetyScopeKey,readSafetyOutbox,sealSafetyRequest,openSafetyRequest,addSafetyOutbox,acknowledgeSafetyOutbox,type SafetyOutboxScope} from '../utils/enterpriseSafetyOutbox';
export function useSafetyOutbox<T>(scope:SafetyOutboxScope){
 const [key,setKey]=useState(''),[status,setStatus]=useState<'checking'|'empty'|'stored'|'error'>('checking'),[pass,setPass]=useState(''),[confirm,setConfirm]=useState('');
 const current=useRef(''),alive=useRef(false);
 const identity=JSON.stringify(scope);
 const refresh=async(k:string)=>{try{const row=await readSafetyOutbox(k);if(alive.current&&current.current===k)setStatus(row?'stored':'empty');return row;}catch(e){if(alive.current&&current.current===k)setStatus('error');throw e;}};
 useEffect(()=>{let active=true;alive.current=true;current.current='';setKey('');setStatus('checking');setPass('');setConfirm('');
 void (async()=>{try{const k=await safetyScopeKey(scope);if(!active)return;current.current=k;setKey(k);await refresh(k);}catch{if(active)setStatus('error');}})();
 return()=>{active=false;alive.current=false;current.current='';};},[identity]);
 const check=()=>{if(!key||!alive.current||current.current!==key)throw Error('확인된 저장 범위가 필요합니다.');return key;};
 const save=async(payload:T)=>{
  const k=check();if(status!=='empty'||pass.length<12||pass!==confirm)throw Error('미접수 보관함 및 복구 암호를 확인하세요.');
  const e=await sealSafetyRequest(k,payload,pass);if(check()!==k)throw Error('계정 또는 현장 변경');
  try{await addSafetyOutbox(e);}catch(e){await refresh(k).catch(()=>undefined);throw e;}
  if(alive.current&&current.current===k){setStatus('stored');setPass('');setConfirm('');}
  return e.slotId;
 };
 const restore=async()=>{const k=check(),e=await refresh(k);if(!e)throw Error('보관된 요청이 없습니다.');const payload=await openSafetyRequest<T>(k,e,pass);if(check()!==k)throw Error('계정 또는 현장 변경');setPass('');setConfirm('');return {payload,slotId:e.slotId};};
 const ack=async(slotId:string)=>{const k=check();await acknowledgeSafetyOutbox(k,slotId);await refresh(k);};
 return {status,pass,confirm,setPass,setConfirm,save,restore,ack,refresh:()=>key?refresh(key):Promise.reject(Error('저장 범위 확인 필요')),canSave:status==='empty'&&pass.length>=12&&pass===confirm,canRetry:status==='stored'&&pass.length>=12};
}
export function SafetyOutboxControls({box,busy,onRetry,allowNew=true}:{box:ReturnType<typeof useSafetyOutbox<any>>;busy:boolean;onRetry:()=>void;allowNew?:boolean}){
 const [error,setError]=useState('');
 return <section className="space-y-2 rounded border p-3 text-sm" aria-label="암호화 미접수 보관함">
 <b>암호화 미접수 보관함 / Encrypted outbox</b><p>{box.status==='stored'?'1 / 1건 · 서버 접수 미확인':box.status==='empty'?'0 / 1건 · 대기 없음':box.status==='error'?'기기 보관 상태 확인 실패':'기기 보관 상태 확인 중'}</p>
 <p className="text-xs">별도 복구 암호 12~256자. 분실 시 복구 불가. 서버 접수 확인 전 자동 삭제하지 않습니다. 브라우저 데이터 삭제·기기 분실 시 유실될 수 있습니다. / Use a separate recovery passphrase. Do not clear browser data.</p>
 {error&&<p role="alert" className="text-xs">{error}</p>}
 {(box.status==='stored'||(box.status==='empty'&&allowNew))&&<label className="block">{box.status==='stored'?'보관할 때 사용한 복구 암호 / Recovery passphrase':'새 복구 암호 / New recovery passphrase'}<input type="password" autoComplete="new-password" value={box.pass} disabled={busy} maxLength={256} onChange={e=>box.setPass(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label>}
 {box.status==='empty'&&allowNew&&<label className="block">복구 암호 확인 / Confirm passphrase<input type="password" autoComplete="new-password" value={box.confirm} disabled={busy} maxLength={256} onChange={e=>box.setConfirm(e.target.value)} className="block min-h-11 w-full rounded border p-2"/></label>}
 {box.status==='stored'&&<button type="button" disabled={busy||!box.canRetry} onClick={onRetry} className="min-h-12 w-full rounded border px-2 font-bold">보관된 동일 요청 전송 / Retry saved request</button>}
 <button type="button" disabled={busy||box.status==='checking'} onClick={()=>{setError('');void box.refresh().catch(e=>setError(e.message));}} className="min-h-11 underline">보관 상태 다시 확인 / Refresh outbox</button>
 </section>;
}
