import React,{useEffect,useRef,useState} from 'react';
import {useSafetyOutbox,SafetyOutboxControls} from './SafetyOutboxControls';
import {scenarioDimension} from '../utils/safetyScenarioRubric';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,ref=/^[A-Za-z][A-Za-z0-9_-]{4,79}$/;
const languages:Record<string,string>={vi:'베트남어',zh:'중국어',th:'태국어',km:'캄보디아어',uz:'우즈베크어',id:'인도네시아어',mn:'몽골어',ru:'러시아어',my:'미얀마어',kk:'카자흐어',bn:'벵골어'};
const types:Record<string,string>={language_credential:'언어 자격 증빙',documented_language_competency:'문서화된 언어 역량 증빙'};
const states:Record<string,string>={pending:'검수 대기',approve:'승인',reject:'반려',revoke:'회수'};
const own=(o:object,k:unknown)=>typeof k==='string'&&Object.prototype.hasOwnProperty.call(o,k);
const id=(x:unknown):x is string=>typeof x==='string'&&uuid.test(x);
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x));
type Row={id:string;qualification_id:string;reviewer_id:string;dimension:string;language:string;evidence_ref:string;evidence_type:string;expires_at:string;created_at:string;own_submission:boolean;state:string;current:boolean};
type Parent={id:string;dimension:string;expires_at:string};
type Pending={requestId:string;site:string;body:Record<string,string>};
export function validLanguageRequest(p:any,site:string):p is Pending{
 if(!p||Object.keys(p).sort().join(',')!=='body,requestId,site'||p.site!==site||!id(p.requestId)||!p.body||!id(p.body.id))return false;
 const b=p.body,ks=Object.keys(b).sort().join(',');
 return b.action==='submit'?ks==='action,evidenceReference,evidenceType,expiresAt,id,language,qualificationId'&&id(b.qualificationId)&&own(languages,b.language)&&typeof b.evidenceReference==='string'&&ref.test(b.evidenceReference)&&own(types,b.evidenceType)&&stamp(b.expiresAt):ks==='action,id,reasonCode'&&((b.action==='approve'&&b.reasonCode==='evidence_verified')||(b.action==='reject'&&b.reasonCode==='evidence_insufficient')||(b.action==='revoke'&&['qualification_withdrawn','scope_changed'].includes(b.reasonCode)));
}
export function parseLanguageList(d:any,site:string,userId:string):{rows:Row[];canDecide:boolean}{
 if(d?.siteId!==site||d.definitionVersion!=='scenario-language-v1-pilot'||typeof d.canDecide!=='boolean'||!Array.isArray(d.rows)||d.rows.length>1000)throw Error('언어 자격 목록 미확인');
 const seen=new Set<string>();
 const rows=d.rows.map((x:any)=>{
  if(!id(x?.id)||seen.has(x.id)||!id(x.qualification_id)||!id(x.reviewer_id)||!scenarioDimension(x.dimension)||!own(languages,x.language)||typeof x.evidence_ref!=='string'||!ref.test(x.evidence_ref)||!own(types,x.evidence_type)||!stamp(x.expires_at)||!stamp(x.created_at)||typeof x.own_submission!=='boolean'||x.own_submission!==(x.reviewer_id===userId)||(!d.canDecide&&!x.own_submission)||!own(states,x.state)||typeof x.current!=='boolean'||(x.current&&x.state!=='approve'))throw Error('언어 자격 범위 또는 상태 미확인');
  seen.add(x.id);
  return {id:x.id,qualification_id:x.qualification_id,reviewer_id:x.reviewer_id,dimension:x.dimension,language:x.language,evidence_ref:x.evidence_ref,evidence_type:x.evidence_type,expires_at:x.expires_at,created_at:x.created_at,own_submission:x.own_submission,state:x.state,current:x.current};
 });
 return {rows,canDecide:d.canDecide};
}
export default function ScenarioLanguageQualificationPanel({sites,userId,tenantId,request,onAccessLost,registerExitGuard}:{sites:{id:string;name:string;active:boolean}[];userId:string;tenantId:string;request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void;registerExitGuard:(g:()=>boolean)=>()=>void}){
 const [site,setSite]=useState(''),[parents,setParents]=useState<Parent[]>([]),[rows,setRows]=useState<Row[]|null>(null),[canDecide,setCanDecide]=useState(false),[parent,setParent]=useState(''),[language,setLanguage]=useState('vi'),[reference,setReference]=useState(''),[type,setType]=useState('language_credential'),[expiry,setExpiry]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const box=useSafetyOutbox<Pending>({kind:'scenario-language-qualification',role:'hq',userId,tenantId,siteId:site});
 const lock=useRef(false),alive=useRef(false),ctrl=useRef<AbortController|null>(null);
 const dirty=!!parent||!!reference||!!expiry,active=sites.some(s=>s.active&&s.id===site);
 const leave=()=>!lock.current&&(!dirty||window.confirm('미제출 언어 자격 편집 내용은 저장되지 않습니다. 이동하시겠습니까?'));
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;ctrl.current?.abort();};},[]);
 useEffect(()=>registerExitGuard(leave),[dirty,registerExitGuard]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(lock.current||dirty){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const clear=()=>{setParents([]);setRows(null);setCanDecide(false);setParent('');setReference('');setExpiry('');};
 useEffect(()=>{if(!active)clear();},[active]);
 const run=async(p?:Pending,retry=false,sweep=false)=>{
  if(lock.current||!alive.current||!active||(sweep&&(!canDecide||!rows||box.status!=='empty')))return;
  lock.current=true;setBusy(true);setError('');setNotice('');setRows(null);setCanDecide(false);
  const c=new AbortController();ctrl.current=c;const timer=window.setTimeout(()=>c.abort(),20000);
  try{
   if(sweep){
    const r=await request({resource:'scenario-language-qualifications',method:'POST',query:{site},body:{action:'hold-localization-recheck'},signal:c.signal});
    const d=r.result;if(!alive.current||c.signal.aborted||d?.siteId!==site||d.state!=='held'||!Number.isInteger(d.heldCount)||d.heldCount<0||d.heldCount>1000000)throw Error('재검토 보류 결과 미확인 · 목록 조회 후 다시 확인하세요.');
    clear();setNotice('다국어 재검토 보류 확인 · 현재 미회수 자료 '+d.heldCount+'건');return;
   }
   let slot:string|undefined;
   if(retry){const saved=await box.restore();p=saved.payload;slot=saved.slotId;}
   if(p){
    if(!validLanguageRequest(p,site))throw Error('보관된 언어 자격 요청 범위 또는 내용 불일치');
    if(!slot)slot=await box.save(p);
    if(!navigator.onLine||c.signal.aborted||!alive.current)throw Error('전송 미확인 · 암호화 요청 보존');
    const r=await request({resource:'scenario-language-qualifications',method:'POST',query:{site},body:p.body,signal:c.signal});
    if(!alive.current||c.signal.aborted||r.result?.id!==p.body.id||r.result.state!==(p.body.action==='submit'?'submitted':p.body.action))throw Error('서버 접수 미확인 · 암호화 요청 보존');
    await box.ack(slot);clear();setNotice('언어 자격 서버 처리 확인 · 목록을 다시 조회하세요.');return;
   }
   const pRes=await request({resource:'scenario-reviewer-qualifications',method:'GET',query:{site},signal:c.signal});
   const d=pRes.result;
   if(d?.siteId!==site||d.definitionVersion!=='scenario-reviewer-v1-pilot'||!Array.isArray(d.rows)||d.rows.length>500)throw Error('상위 안전 자격 목록 미확인');
   const eligible=d.rows.filter((r:any)=>r?.own_submission===true&&r.reviewer_id===userId&&r.state==='approve'&&id(r.id)&&scenarioDimension(r.dimension)&&stamp(r.expires_at)&&Date.parse(r.expires_at)>Date.now()).map((r:any)=>({id:r.id,dimension:r.dimension,expires_at:r.expires_at}));
   const r=await request({resource:'scenario-language-qualifications',method:'GET',query:{site},signal:c.signal});
   if(!alive.current||c.signal.aborted)throw Error('목록 조회 미확인');
   const list=parseLanguageList(r.result,site,userId);setParents(eligible);setRows(list.rows);setCanDecide(list.canDecide);if(!eligible.some((x:Parent)=>x.id===parent))setParent('');
  }catch(e){if(alive.current){setError(e instanceof Error?e.message:'서버 처리 미확인');setParents([]);if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){clear();if(e.status===401)onAccessLost(e);}}}
  finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}
 };
 const p=parents.find(x=>x.id===parent),expiryMs=Date.parse(expiry+'T00:00:00+09:00');
 const valid=!!rows&&!!p&&ref.test(reference)&&Number.isFinite(expiryMs)&&expiryMs>Date.now()&&expiryMs<=Math.min(Date.parse(p.expires_at),Date.now()+365*86400000);
 const disabled=busy||box.status!=='empty',style='mt-1 block min-h-11 w-full min-w-0 rounded border p-2',btn='min-h-11 rounded border px-3 py-2 disabled:opacity-50';
 const send=(body:Record<string,string>)=>{if(!box.canSave||disabled||!window.confirm('증빙 원본을 별도 승인된 보관소에서 확인하고 개인정보 없는 내부 참조만 등록합니다. 요청하시겠습니까?'))return;void run({requestId:crypto.randomUUID(),site,body});};
 const dim=(d:string)=>d==='hazard-awareness'?'위험인지도':'작업중지 감수성';
 return <details className="space-y-3 rounded-lg border p-3"><summary className="cursor-pointer font-bold">다국어 시나리오 검수 자격 관리</summary>
 <p className="text-xs">안전 자격과 해당 언어 자격을 함께 검증합니다. 별도 기업 소유자 승인 필요. 증빙 진위 또는 언어 능력 자동 인증은 아닙니다.</p>
 <label className="block text-sm">현장<select aria-label="언어 자격 현장" className={style} disabled={busy} value={site} onChange={e=>{if(leave()){clear();setSite(e.target.value);setError('');setNotice('');}}}><option value="">현장 선택</option>{sites.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <button type="button" className={btn} disabled={busy||!active} onClick={()=>void run()}>언어 자격 목록 조회</button>
 {error&&<p role="alert" className="text-sm text-red-700 break-words">{error}</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
 {active&&<SafetyOutboxControls box={box} busy={busy} onRetry={()=>void run(undefined,true)} allowNew={!!rows}/>}
 {rows&&<><p className="text-xs">{canDecide?'기업 소유자 승인 권한':'본인 자격 조회·등록만 가능'} · 조회 시점 기준</p>{canDecide&&<section className="space-y-2 rounded border p-3"><b>다국어 평가자료 재검토 보류</b><p className="text-xs">선택 현장의 미회수 승인 자료를 재점검합니다. 자격·교육 원본·배포 상태가 유효하지 않으면 보류 기록을 남깁니다. 기존 승인 이력은 유지되며 보류는 자동 해제되지 않습니다.</p><button type="button" className={btn+' w-full'} disabled={disabled} onClick={()=>{if(!dirty&&window.confirm('선택 현장 승인 자료의 현재 적격성을 재점검하고 영속 보류를 기록하시겠습니까?'))void run(undefined,false,true);else if(dirty)setError('미제출 언어 자격 입력을 먼저 정리하세요.');}}>다국어 평가자료 재검토 기록</button></section>}{rows.map(r=><article key={r.id} className="rounded border p-2 space-y-1 break-words text-sm"><b>{languages[r.language]} · {dim(r.dimension)} · {states[r.state]}{r.own_submission?' · 본인':''}</b><p>{r.current?'현재 유효':'현재 검수 자격 미충족'}</p><p>{types[r.evidence_type]} · {r.evidence_ref}</p><p>종료: {new Date(r.expires_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})} KST</p><details><summary className="cursor-pointer text-xs">자격 식별정보</summary><p className="break-all text-xs">계정: {r.reviewer_id}</p><p className="break-all text-xs">안전 자격: {r.qualification_id}</p><p className="break-all text-xs">언어 자격: {r.id}</p></details>{canDecide&&!r.own_submission&&r.state==='pending'&&<div className="flex flex-wrap gap-2"><button type="button" className={btn} disabled={disabled||!box.canSave} onClick={()=>send({action:'approve',id:r.id,reasonCode:'evidence_verified'})}>언어 자격 승인</button><button type="button" className={btn} disabled={disabled||!box.canSave} onClick={()=>send({action:'reject',id:r.id,reasonCode:'evidence_insufficient'})}>언어 자격 반려</button></div>}{r.state==='approve'&&(r.own_submission||canDecide)&&<button type="button" className={btn} disabled={disabled||!box.canSave} onClick={()=>send({action:'revoke',id:r.id,reasonCode:'qualification_withdrawn'})}>언어 자격 회수</button>}</article>)}
 <section className="space-y-2 rounded border p-3"><b>본인 언어 검수 자격 등록</b>{!parents.length&&<p className="text-xs">승인된 본인 안전 자격이 먼저 필요합니다.</p>}
 <label className="block text-sm">상위 안전 자격<select aria-label="언어 상위 안전 자격" className={style} value={parent} disabled={disabled} onChange={e=>setParent(e.target.value)}><option value="">안전 자격 선택</option>{parents.map(x=><option key={x.id} value={x.id}>{dim(x.dimension)} · {x.id}</option>)}</select></label>
 <label className="block text-sm">언어<select aria-label="검수 자격 언어" className={style} value={language} disabled={disabled} onChange={e=>setLanguage(e.target.value)}>{Object.entries(languages).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="block text-sm">증빙 종류<select className={style} value={type} disabled={disabled} onChange={e=>setType(e.target.value)}>{Object.entries(types).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="block text-sm">내부 증빙 참조<input aria-label="언어 자격 증빙 참조" className={style} maxLength={80} disabled={disabled} value={reference} onChange={e=>setReference(e.target.value)}/></label><p className="text-xs">영문 시작 5~80자. 자격증 번호·주민번호·연락처·증빙 이미지 입력 금지.</p>
 <label className="block text-sm">유효 종료일 (00:00 KST)<input aria-label="언어 자격 종료일" type="date" className={style} value={expiry} disabled={disabled} onChange={e=>setExpiry(e.target.value)}/></label>
 <p className="text-xs">최대 365일 및 상위 안전 자격 종료일 이내.</p>
 <button type="button" className={btn+' w-full'} disabled={disabled||!valid||!box.canSave} onClick={()=>send({action:'submit',id:crypto.randomUUID(),qualificationId:parent,language,evidenceReference:reference,evidenceType:type,expiresAt:new Date(expiryMs).toISOString()})}>본인 언어 자격 등록 요청</button></section></>}
 </details>;
}
