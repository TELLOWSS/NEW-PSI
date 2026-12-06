import React,{useEffect,useRef,useState} from 'react';
import {TenantWorkspaceRequestError,type TenantWorkspaceRequestOptions} from '../utils/tenantWorkspaceRequest';

type Site={id:string;name:string;role:'field'|'hq'|'executive'};
type Entry={id:string;title:string;category:string;priority:string;state:string;due_on:string;revision:number};
type Event={revision:number;action:string;state:string;note:string;recorded_at:string;media:string|null};
type Report=Omit<Entry,'id'|'title'|'revision'>&{reported_at:string};
type Props={request:(options:TenantWorkspaceRequestOptions)=>Promise<any>;onAccessLost:(cause:TenantWorkspaceRequestError)=>void};
const roles={field:'현장 관리자',hq:'본사 관리자',executive:'경영진'};
const states:Record<string,string>={submitted:'본사 확인 대기',returned:'보완 요청',confirmed:'본사 확인 · 재점검 대기',recheck_pending:'재점검 확인 대기',rechecked:'재점검 확인'};
const categories:Record<string,string>={risk:'위험성평가',action:'개선 조치',education:'교육',periodic:'정기 점검'};
const actions:Record<string,string>={submit:'본사에 제출',return:'보완 요청',resubmit:'보완본 제출',confirm:'증빙 확인',submit_recheck:'재점검 증빙 제출',confirm_recheck:'재점검 확인',report:'경영진 결과에 반영'};
const control='block w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2';
const button='min-h-11 rounded-xl bg-teal-800 px-3 py-2 font-bold text-white disabled:opacity-50';
const allowed=['image/jpeg','image/png','application/pdf'];
const extensions: Record<string,string> = {'image/jpeg':'.jpg','image/png':'.png','application/pdf':'.pdf'};
const followups=(role:Site['role'],state:string)=>role==='field' ? (
 state==='returned'?['resubmit']:state==='confirmed'?['submit_recheck']:[]
):role==='hq' ? [
 ...(state==='submitted'?['return','confirm']:state==='recheck_pending'?['return','confirm_recheck']:[]),'report'
]:[];
function getBase64(file:File):Promise<string> {
 return new Promise((resolve,reject)=>{
   const r=new FileReader();r.onerror=()=>reject(new Error('파일을 읽을 수 없습니다.'));
   r.onload=()=>resolve(String(r.result).split(',')[1]||'');
   r.readAsDataURL(file);
 });
}

const TenantRoleHandoffPanel: React.FC<Props> = ({request,onAccessLost}) => {
 const [sites,setSites]=useState<Site[]>([]);
 const [site,setSite]=useState<Site|null>(null);
 const [entries,setEntries]=useState<Entry[]>([]);
 const [reports,setReports]=useState<Report[]>([]);
 const [detail,setDetail]=useState<Entry|null>(null);
 const [history,setHistory]=useState<Event[]>([]);
 const [fresh,setFresh]=useState(false);
 const [note,setNote]=useState('');
 const [title,setTitle]=useState('');
 const [category,setCategory]=useState('risk');
 const [priority,setPriority]=useState('normal');
 const [dueOn,setDueOn]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [action,setAction]=useState('');
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const nonce=useRef('');
 const requestRef=useRef(request);requestRef.current=request;
 const accessRef=useRef(onAccessLost);accessRef.current=onAccessLost;
 const alive=useRef(true);
 const call=async (query?:Record<string,string>,body?:unknown,signal?:AbortSignal) =>
   (await requestRef.current({resource:'role-handoff',query,body,method:body?'POST':'GET',signal})).result;
 const reportError=(e:unknown)=>{
   if(e instanceof TenantWorkspaceRequestError){
     if(e.code==='REQUEST_CANCELLED')return;
     if(e.status===401||e.code==='TENANT_FORBIDDEN'){accessRef.current(e);return;}
     if(e.code==='HANDOFF_FORBIDDEN'){setSite(null);setDetail(null);setHistory([]);setEntries([]);setReports([]);setFile(null);setNote('');}
   }
   if(alive.current)setError(e instanceof Error?e.message:'요청하지 못했습니다.');
 };
 useEffect(()=>{
   alive.current=true;
   const c=new AbortController();
   setBusy(true);
   void call(undefined,undefined,c.signal).then(data=>{if(!c.signal.aborted)setSites(data.sites||[]);})
     .catch(e=>{if(!c.signal.aborted)reportError(e);}).finally(()=>{if(!c.signal.aborted)setBusy(false);});
   return ()=>{alive.current=false;c.abort();};
 },[]);
 const resetForm=()=>{setFresh(false);setDetail(null);setHistory([]);setAction('');setNote('');setTitle('');setFile(null);nonce.current='';setDueOn('');setCategory('risk');setPriority('normal');};
 const allowLeave=()=>!(note.trim()||file||title.trim())||window.confirm('아직 제출하지 않은 입력이 있습니다. 이 화면을 나갈까요?');
 const load=async(s:Site)=>{
   const d=await call({site:s.id});
   if(!alive.current)return;
   if(d.role!==s.role) {setSites((await call()).sites||[]);throw new TenantWorkspaceRequestError('역할이 변경됐습니다. 현장을 다시 선택하세요.',403,'HANDOFF_FORBIDDEN');}
   setEntries(d.cases||[]);setReports(d.reports||[]);setSite(s);
 };
 const openSite=async(s:Site)=>{
   if(busy||!allowLeave())return;
   resetForm();setMessage('');setError('');setSite(null);setEntries([]);setReports([]);setBusy(true);
   try{await load(s);}catch(e){reportError(e);}finally{if(alive.current)setBusy(false);}
 };
 const openEntry=async(entry:Entry)=>{
   if(!site||busy||!allowLeave())return;
   resetForm();setMessage('');setError('');setBusy(true);
   try{
     const data=await call({site:site.id,id:entry.id});
     if(alive.current){setDetail(entry);setHistory(data.history||[]);}
   }catch(e){reportError(e);}finally{if(alive.current)setBusy(false);}
 };
 const save=async(e:React.FormEvent)=>{
   e.preventDefault();if(!site||busy||!action||(!fresh&&!detail))return;
   const withFile=['submit','resubmit','submit_recheck'].includes(action);
   if(withFile&&(!file||file.size>2097152||!allowed.includes(file.type))){setError('JPG·PNG·PDF 원본 1개(2MB 이하)를 선택하세요.');return;}
   if(action==='report'&&!window.confirm('이 시점의 상태를 경영진 결과표에 반영할까요? 이메일은 전송하지 않습니다.'))return;
   setBusy(true);setError('');setMessage('');
   try{
     if(fresh&&!nonce.current)nonce.current=crypto.randomUUID();
     const body={site:site.id,id:detail?.id||nonce.current,revision:detail?.revision||0,action,note,
       ...(fresh?{title,category,priority,dueOn}:{}),...(withFile&&file?{media:file.type,base64:await getBase64(file)}:{})};
     if(!alive.current)return;
     await call(undefined,body);
     if(!alive.current)return;
     resetForm();
     setMessage('서버 저장을 확인했습니다.');
     await load(site);
   }catch(cause){reportError(cause);}finally{if(alive.current)setBusy(false);}
 };
 const download=async(revision:number)=>{
   if(!site||!detail||busy)return;
   setBusy(true);setError('');
   try{
     const d=await call({site:site.id,id:detail.id,revision:String(revision)});
     if(!alive.current||!allowed.includes(d.media)||typeof d.base64!=='string')return;
     const bytes=Uint8Array.from(atob(d.base64),x=>x.charCodeAt(0));
     const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
     const a=document.createElement('a');a.href=url;a.download='PSI-원본-'+revision+(extensions[d.media]||'');a.click();
     window.setTimeout(()=>URL.revokeObjectURL(url),2000);
   }catch(e){reportError(e);}finally{if(alive.current)setBusy(false);}
 };

 return <section className="mt-6 space-y-4 rounded-2xl border border-teal-200 bg-white p-4" aria-label="역할별 증빙 업무함">
   <div><p className="text-xs font-black tracking-wider text-teal-800">PSI 능선 · 기업 계정 · 역할별 기록</p><h2 className="text-xl font-bold">역할별 증빙 업무함</h2><p className="mt-1 text-sm">현장 제출부터 본사 확인과 경영진 결과까지 같은 기록으로 이어집니다.</p></div>
   <fieldset disabled={busy} className="flex flex-wrap gap-2"><legend className="mb-1 text-sm font-bold">배정된 현장</legend>{sites.map(s=><button key={s.id} type="button" className="min-h-11 rounded-xl border px-3" aria-pressed={site?.id===s.id} onClick={()=>void openSite(s)}>{s.name} · {roles[s.role]}</button>)}</fieldset>
   {busy&&<p role="status">서버 확인 중…</p>}{!sites.length&&!error&&!busy&&<p>배정된 현장과 역할이 없습니다. 운영 관리자에게 현장과 역할 배정을 요청하세요.</p>}
   {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-rose-800">{error}</p>}{message&&<p role="status" className="text-teal-800">{message}</p>}
   {site&&<h3 className="font-bold">{site.name} · {roles[site.role]}</h3>}
   {site?.role==='executive'&&<div><p className="text-sm">본사가 반영한 항목의 최근 결과만 표시합니다. 현장 전체 이행률이 아닙니다.</p>
     {reports.length>0&&<div className="mt-2 flex flex-wrap gap-2 text-sm">
       <span className="rounded-lg bg-slate-100 px-3 py-2">반영 항목 {Math.min(100,reports.length)}건</span>
       <span className="rounded-lg bg-amber-50 px-3 py-2">고위험 미확인 {reports.slice(0,100).filter(r=>r.priority==='high'&&r.state!=='rechecked').length}건</span>
       <span className="rounded-lg bg-emerald-50 px-3 py-2">재점검 확인 {reports.slice(0,100).filter(r=>r.state==='rechecked').length}건</span>
     </div>}
     {!reports.length?<p className="mt-2">보고에 반영된 결과가 없습니다.</p>:<ul className="mt-2 divide-y">{reports.slice(0,100).map((r,index)=><li key={r.reported_at+index} className="py-3 text-sm"><b>{categories[r.category]} · {states[r.state]}</b><p>{r.priority==='high'?'고위험 · ':''}기한 {r.due_on} · 반영 {new Date(r.reported_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p></li>)}</ul>}
     {reports.length>100&&<p>최근 100건만 표시합니다.</p>}</div>}
   {site&&site.role!=='executive'&&<>
    <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>void openSite(site)} className="min-h-11 rounded-xl border px-3">목록 새로 읽기</button>
      {site.role==='field'&&<button type="button" disabled={busy} className={button} onClick={()=>{if(allowLeave()){resetForm();setFresh(true);setAction('submit');}}}>새 증빙 제출</button>}</div>
    {!entries.length&&<p>아직 접수된 증빙이 없습니다.</p>}
    <ul className="divide-y">{entries.slice(0,100).map(item=><li key={item.id}><button type="button" disabled={busy} onClick={()=>void openEntry(item)} className="min-h-12 w-full py-3 text-left"><b>{item.title}</b><span className="block text-sm">{categories[item.category]} · {states[item.state]} · 기한 {item.due_on}</span></button></li>)}</ul>
    {entries.length>100&&<p>최근 100건만 표시합니다.</p>}
    {detail&&<div className="space-y-2 rounded-xl border p-3"><h4 className="font-bold">{detail.title} · {states[detail.state]}</h4>
     <ol className="divide-y">{history.map(item=><li key={item.revision} className="break-words py-2 text-sm"><p><b>{actions[item.action]}</b> · {new Date(item.recorded_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p><p className="whitespace-pre-wrap">{item.note}</p>{item.media&&<button type="button" disabled={busy} className="min-h-11 text-teal-800 underline" onClick={()=>void download(item.revision)}>원본 {item.revision} 내려받기</button>}</li>)}</ol>
     <div className="flex flex-wrap gap-2">{followups(site.role,detail.state).map(a=><button key={a} type="button" disabled={busy} aria-pressed={action===a} className="min-h-11 rounded-xl border px-3" onClick={()=>{if(action!==a&&allowLeave()){setAction(a);setNote('');setFile(null);}}}>{actions[a]}</button>)}</div></div>}
    {action&&(fresh||detail)&&<form onSubmit={save} className="space-y-3 rounded-xl border border-teal-300 p-3">
      <fieldset disabled={busy} className="space-y-3">
      <legend className="font-bold">{actions[action]}</legend>
      {fresh&&<><label className="block">업무 제목<input required minLength={2} maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} className={control}/></label>
      <label className="block">업무 종류<select value={category} onChange={e=>setCategory(e.target.value)} className={control}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label className="block">우선도<select value={priority} onChange={e=>setPriority(e.target.value)} className={control}><option value="normal">일반</option><option value="high">고위험</option></select></label>
      <label className="block">조치 기한<input type="date" required min="2000-01-01" max="2100-12-31" value={dueOn} onChange={e=>setDueOn(e.target.value)} className={control}/></label></>}
      <label className="block">내용 또는 확인 근거<textarea required minLength={2} maxLength={1500} value={note} onChange={e=>setNote(e.target.value)} className={control}/></label>
      {['submit','resubmit','submit_recheck'].includes(action)&&<label className="block">사진·파일 원본 (JPG·PNG·PDF, 2MB 이하)<input type="file" required accept={allowed.join(',')} onChange={e=>setFile(e.target.files?.[0]||null)} className={control}/></label>}
      <button className={button} disabled={busy}>{actions[action]} 저장</button>
      </fieldset>
    </form>}
   </>}
   <p className="text-xs text-slate-600">첨부나 본사 확인만으로 법정 의무·현장 안전 여부를 확정하지 않습니다. 원본을 내려받을 땐 회사 보안 절차를 따라 주세요.</p>
 </section>;
};

export default TenantRoleHandoffPanel;
