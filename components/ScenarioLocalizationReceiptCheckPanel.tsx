import React,{useEffect,useRef,useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';
import {scenarioDimension,type ScenarioDimension} from '../utils/safetyScenarioRubric';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,sha=/^[0-9a-f]{64}$/;
const actions=[['submit','제출'],['approve','승인'],['reject','반려'],['revoke','회수']];
const purposes=[['access_revoked','계정 권한 상실'],['ack_lost','접수 응답 유실'],['qualification_changed','검수 자격 변경'],['release_expired','배포 만료'],['version_withdrawn','승인 회수']];
const hashes=[['sourceHash','한국어 교육 원본 해시'],['rubricHash','평가 기준 원본 해시'],['translationHash','승인 교육 번역 해시'],['localizedHash','다국어 평가 원본 해시']] as const;
type Hashes=Record<(typeof hashes)[number][0],string>;
const emptyHashes:Hashes={sourceHash:'',rubricHash:'',translationHash:'',localizedHash:''};
type Query=Hashes&{site:string;releaseId:string;auditId:string;scenarioId:string;localizationId:string;dimension:ScenarioDimension;action:string;purpose:string};
type Receipt={auditId:string;scenarioId:string;localizationId:string;action:string;state:'received'|'not_confirmed';receivedAt:string|null;checkedAt:string;verification:'metadata_only'};
const stamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x));
export default function ScenarioLocalizationReceiptCheckPanel({sites,request,onAccessLost,registerExitGuard}:{key?:string;sites:{id:string;name:string;active:boolean}[];request:(o:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(e:TenantWorkspaceRequestError)=>void;registerExitGuard:(g:()=>boolean)=>()=>void}){
 const [site,setSite]=useState(''),[releaseId,setRelease]=useState(''),[scenarioId,setScenario]=useState(''),[localizationId,setLocalization]=useState(''),[auditId,setAuditId]=useState(''),[digests,setDigests]=useState<Hashes>(emptyHashes),[dimension,setDimension]=useState<ScenarioDimension>('hazard-awareness'),[action,setAction]=useState('submit'),[purpose,setPurpose]=useState('access_revoked'),[pending,setPending]=useState<Query|null>(null),[result,setResult]=useState<Receipt|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[denied,setDenied]=useState(false);
 const alive=useRef(false),lock=useRef(false),ctrl=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;ctrl.current?.abort();};},[]);
 const canLeave=()=>!lock.current&&(!pending||window.confirm('미확인 감사번호와 동일 조회 조건을 별도 안전한 업무 기록에 남긴 후 이동하시겠습니까?'));
 useEffect(()=>registerExitGuard(canLeave),[pending,registerExitGuard]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(lock.current||pending){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[pending]);
 const reset=()=>{setPending(null);setResult(null);setError('');setAuditId('');setRelease('');setScenario('');setLocalization('');setDigests(emptyHashes);setAction('submit');setPurpose('access_revoked');setDimension('hazard-awareness');};
 const edited=()=>{setResult(null);setError('');};
 const active=(id:string)=>sites.some(s=>s.active&&s.id===id);
 const valid=active(site)&&[releaseId,scenarioId,localizationId].every(x=>uuid.test(x.trim()))&&hashes.every(([k])=>sha.test(digests[k].trim()))&&(!auditId.trim()||uuid.test(auditId.trim()));
 const run=async(p:Query)=>{
  if(lock.current||!alive.current||denied||!active(p.site))return;
  lock.current=true;setBusy(true);setPending(p);setResult(null);setError('');
  const c=new AbortController();ctrl.current=c;const timer=window.setTimeout(()=>c.abort(),20000);
  try{
   if(!navigator.onLine)throw Error('offline');
   const {site,releaseId,...body}=p;
   const r=await request({resource:'scenario-localization-receipt-check',method:'POST',query:{site,releaseId},body,signal:c.signal});
   if(!alive.current)return;if(c.signal.aborted)throw Error('timeout');
   const d=r.result;
   if(d?.auditId!==p.auditId||d.scenarioId!==p.scenarioId||d.localizationId!==p.localizationId||d.action!==p.action||d.verification!=='metadata_only'||!['received','not_confirmed'].includes(d.state)||!stamp(d.checkedAt)||(d.state==='received'?(!stamp(d.receivedAt)||Date.parse(d.receivedAt)>Date.parse(d.checkedAt)):d.receivedAt!==null)){setError('감사 결과 불일치 · 동일 감사번호로 재확인');return;}
   setResult({auditId:p.auditId,scenarioId:p.scenarioId,localizationId:p.localizationId,action:p.action,verification:'metadata_only',state:d.state,receivedAt:d.receivedAt,checkedAt:d.checkedAt});setPending(null);
  }catch(e){
   if(alive.current){
    if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){
     reset();setSite('');setDenied(true);setError('감사 권한을 확인할 수 없습니다. 조회 정보 제거 · 권한 있는 관리자가 관리센터를 다시 조회하세요.');if(e.status===401)onAccessLost(e);
    }else if(e instanceof TenantWorkspaceRequestError&&e.status===409)setError('감사번호 또는 조회 조건 충돌 · 기존 감사 기록 변경 없음');
    else setError('감사 결과 미확인 · 동일 감사번호로 재확인');
   }
  }finally{window.clearTimeout(timer);lock.current=false;if(alive.current)setBusy(false);}
 };
 const start=()=>{
  if(!valid||pending||denied||!window.confirm('업무상 과거 행위의 최소 메타데이터만 조회하며 감사 기록이 보존됩니다. 계속하시겠습니까?'))return;
  const id=auditId.trim().toLowerCase()||crypto.randomUUID();setAuditId(id);
  void run({site,releaseId:releaseId.trim().toLowerCase(),scenarioId:scenarioId.trim().toLowerCase(),localizationId:localizationId.trim().toLowerCase(),auditId:id,dimension,action,purpose,sourceHash:digests.sourceHash.trim(),rubricHash:digests.rubricHash.trim(),translationHash:digests.translationHash.trim(),localizedHash:digests.localizedHash.trim()});
 };
 const disabled=busy||!!pending||denied,style='mt-1 block min-h-11 w-full min-w-0 rounded border p-2 text-sm',btn='min-h-11 w-full rounded border px-3 py-2 disabled:opacity-50',kst=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
 const field=(label:string,value:string,set:(v:string)=>void,maxLength=36)=><label className="block min-w-0 text-sm">{label}<input aria-label={label} className={style} disabled={disabled} autoComplete="off" spellCheck={false} maxLength={maxLength} value={value} onChange={e=>{edited();set(e.target.value);}}/></label>;
 return <details className="space-y-3 rounded-lg border p-3"><summary className="min-h-11 cursor-pointer font-bold">다국어 평가자료 접수 감사 · 지정 관리자</summary>
 <p className="text-xs break-words">권한 있는 관리자의 과거 서버 행위 확인입니다. 타인의 동일 요청이나 현재 승인·자격을 보증하지 않으며 원문, 정답, 신원, 복구 암호를 입력하거나 반환하지 않습니다. 기기의 보관 요청을 삭제하지 않습니다.</p>
 <p className="text-xs">서버에서 확인된 4개 원본 해시가 모두 필요합니다. 최초 제출 응답 유실로 다국어 원본 해시를 모르면 이 경로에서 확인할 수 없습니다.</p>
 <div className="grid gap-2 md:grid-cols-2">
 <label className="block min-w-0 text-sm">감사 현장<select aria-label="다국어 감사 현장" className={style} disabled={disabled} value={site} onChange={e=>{edited();setSite(e.target.value);}}><option value="">현장 선택</option>{sites.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 {field('다국어 감사 배포 UUID',releaseId,setRelease)}
 {field('다국어 감사 시나리오 UUID',scenarioId,setScenario)}
 {field('다국어 감사 번역 UUID',localizationId,setLocalization)}
 {hashes.map(([k,label])=><React.Fragment key={k}>{field(label,digests[k],v=>setDigests(x=>({...x,[k]:v})),64)}</React.Fragment>)}
 <label className="block text-sm">평가 지표<select aria-label="다국어 감사 지표" className={style} disabled={disabled} value={dimension} onChange={e=>{if(scenarioDimension(e.target.value)){edited();setDimension(e.target.value);}}}><option value="hazard-awareness">위험인지도</option><option value="stop-work-sensitivity">작업중지 감수성</option></select></label>
 <label className="block text-sm">과거 행위<select aria-label="다국어 감사 행위" className={style} disabled={disabled} value={action} onChange={e=>{edited();setAction(e.target.value);}}>{actions.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label className="block text-sm">조회 사유<select aria-label="다국어 감사 사유" className={style} disabled={disabled} value={purpose} onChange={e=>{edited();setPurpose(e.target.value);}}>{purposes.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 {field('기존 다국어 감사번호 (선택)',auditId,setAuditId)}
 </div>
 <p className="text-xs">새 감사는 번호를 비워두세요. 새로고침 후에는 같은 관리자가 기존 감사번호와 모든 동일 조건을 직접 입력해 재확인할 수 있습니다. 기기에 감사 정보를 자동 저장하지 않습니다.</p>
 <button type="button" className={btn+' font-bold'} disabled={disabled||!valid} onClick={start}>다국어 접수 감사 확인</button>
 {error&&<p role="alert" className="text-sm break-words text-red-700">{error}</p>}
 {pending&&<div className="space-y-2 rounded border p-2 text-sm"><p className="break-all">미확인 다국어 감사번호: {pending.auditId}</p><button type="button" className={btn} disabled={busy||!active(pending.site)} onClick={()=>void run(pending)}>동일 다국어 감사 재확인</button><button type="button" className={btn} disabled={busy} onClick={()=>{if(window.confirm('감사번호와 동일 조회 조건을 안전한 업무 기록에 남겼습니까?'))reset();}}>다국어 감사 화면 초기화</button></div>}
 {result&&<div role="status" className="space-y-1 rounded border p-3 text-sm"><b>{result.state==='received'?'다국어 과거 행위 확인 · 메타데이터 한정':'감사 시점의 일치 기록 미확인'}</b><p className="break-all">감사번호: {result.auditId}</p><p>확인 시각: {kst(result.checkedAt)} KST</p>{result.receivedAt&&<p>기록 시각: {kst(result.receivedAt)} KST</p>}<p className="text-xs">과거 기록만 확인한 결과입니다. 현재 승인, 사용 가능 상태 및 권한 복구를 의미하지 않습니다.</p><button type="button" className={btn} onClick={reset}>새 다국어 감사 시작</button></div>}
 </details>;
}
