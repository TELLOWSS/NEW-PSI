import React,{useEffect,useRef,useState} from 'react';
import {PsiOrb} from './shared/PsiOrb';
import {PsiBrandMark} from './shared/BrandPhilosophyLogo';
import PsiEvidenceOriginalField from './PsiEvidenceOriginalField';
import {TenantWorkspaceRequestError} from '../utils/tenantWorkspaceRequest';
import {type Request,type Reply,type Site,type HistoryItem,available,download,draft,evidencePack,groupKey,historyFor,labels,original,overdue,priority,stamp,stateLabels,taskKey,today,totals} from '../utils/siteReplies';
import './TenantSiteReplies.css';

type Props={request:Request;account:string;onAccessLost:(e:TenantWorkspaceRequestError)=>void;
 registerExitGuard:(guard:()=>boolean)=>()=>void;openInbox:()=>void};
type Source={id:string;revision:number;title:string;state:string};
const uploadActions=['submit','resubmit','submit_recheck'];
const taskActions=['remind','request_exclusion','reinstate','exclude'];
const roleNames={field:'현장',hq:'본사',executive:'경영진'};
const tone=(r:Reply)=>r.state==='rechecked'?'done':overdue(r)||['returned','pending','requested'].includes(r.state)?'need':'wait';
const hint:Record<string,string>={
 pending:'우리 현장에도 같은 작업이 있는지 확인하고 근거를 첨부해 주세요.',
 submitted:'회신이 접수됐습니다. 본사에서 원본과 요청 내용을 대조합니다.',
 confirmed:'현장 재확인과 새 증빙이 필요합니다.',returned:'본사 의견을 읽고 보완 자료를 제출하세요.',
 requested:'본사가 제외 사유를 확인할 때까지 대상에 포함됩니다.',excluded:'본사가 제외 사유를 승인했습니다.',
 recheck_pending:'본사의 재점검 근거 확인이 남아 있습니다.',rechecked:'재점검 근거까지 확인했습니다. 작업 재개 결정은 별도입니다.',
};
const toBase64=(file:File)=>new Promise<string>((resolve,reject)=>{
 const reader=new FileReader();
 reader.onload=()=>resolve(String(reader.result).split(',')[1]);
 reader.onerror=()=>reject(Error('원본을 읽지 못했습니다.'));
 reader.readAsDataURL(file);
});

function Orbit({rows,current,select}:{rows:Reply[];current:Reply;select:(r:Reply)=>void}){
 const page=Math.floor(rows.indexOf(current)/6);
 const slice=rows.slice(page*6,page*6+6);
 return <div className="sr-orbit">
   <PsiOrb/>
   <svg className="sr-links" viewBox="0 0 100 100" aria-hidden="true">
     {slice.map((r,i)=>{
       const angle=(i+.5)*Math.PI*2/slice.length;
       return <path key={r.site_id} fill="none" stroke={current===r?'#ffc578':'#b3e5ed'} strokeWidth={current===r?.5:.25}
         strokeDasharray="1 1" d={'M50 50 Q47 36 '+(50+38*Math.sin(angle))+' '+(50-37*Math.cos(angle))}/>;
     })}
   </svg>
   <span>{current.campaign.slice(0,6).toUpperCase()}</span>
   {slice.map((r,i)=>{
     const angle=(i+.5)*Math.PI*2/slice.length;
     return <button key={r.site_id} type="button" data-tone={tone(r)} aria-pressed={r===current}
       style={{left:50+38*Math.sin(angle)+'%',top:50-37*Math.cos(angle)+'%'}} onClick={()=>select(r)}>
       <b>{String(page*6+i+1).padStart(2,'0')}</b><span>{r.name}</span></button>;
   })}
 </div>
}

function Evidence({file,version}:{file:Blob;version:number}){
 const [url,setUrl]=useState('');
 useEffect(()=>{const link=URL.createObjectURL(file);setUrl(link);return ()=>URL.revokeObjectURL(link)},[file]);
 return <a className="sr-image" href={url} target="_blank" rel="noopener noreferrer">
  {file.type!=='application/pdf'&&<img src={url} alt={'증빙 v'+version}/>}v{version} · {file.type==='application/pdf'?'PDF':'사진'} 원본 열기 ↗
 </a>
}

const TenantSiteReplies:React.FC<Props>=({account,request,registerExitGuard,onAccessLost,openInbox})=>{
 const [rows,setRows]=useState<Reply[]>([]);
 const [sites,setSites]=useState<Site[]>([]);
 const [key,setKey]=useState('');
 const [stampAt,setStampAt]=useState('');
 const [mode,setMode]=useState<'home'|'issue'|'work'>('home');
 const [note,setNote]=useState('');
 const [due,setDue]=useState('');
 const [origin,setOrigin]=useState('');
 const [targets,setTargets]=useState<string[]>([]);
 const [sources,setSources]=useState<Source[]>([]);
 const [source,setSource]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [history,setHistory]=useState<HistoryItem[]>([]);
 const [proof,setProof]=useState<{file:Blob;version:number}[]>([]);
 const [message,setMessage]=useState('');
 const [error,setError]=useState('');
 const [offline,setOffline]=useState(!navigator.onLine);
 const [busy,setBusy]=useState(false);
 const [uncertain,setUncertain]=useState(false);
 const [loaded,setLoaded]=useState(false);
 const [stale,setStale]=useState(false);
 const [cut,setCut]=useState(false);
 const serial=useRef(0);
 const lock=useRef(false);
 const issueId=useRef('');
 const gate=useRef(()=>true);
 useEffect(()=>{
  if(error||uncertain||message)document.querySelector('.sr-app .sr-feedback')?.scrollIntoView({block:'nearest'});
 },[error,uncertain,message]);
 const current=rows.find(r=>taskKey(r)===key)??rows[0];
 const group=current?rows.filter(r=>groupKey(r)===groupKey(current)):[];
 const firsts=rows.filter((r,i)=>rows.findIndex(x=>groupKey(x)===groupKey(r))===i);
 const stats=totals(group);
 const hq=sites.filter(s=>s.role==='hq');
 const actions=current?available(current):[];
 const upload=actions.find(a=>uploadActions.includes(a));
 const localKey=account+':'+current?.site_id+':'+current?.id;
 const dirty=!!(file||note||targets.length||uncertain);
 const ticket=useRef(request);ticket.current=request;
 const call:Request=o=>ticket.current(o);
 const relay=async(body?:unknown)=>(await call({resource:'site-replies',method:body?'POST':'GET',body})).result;
 gate.current=()=>!lock.current&&(!dirty||window.confirm('저장하지 않은 입력이 사라집니다. 이동할까요?'));
 useEffect(()=>registerExitGuard(()=>gate.current()),[registerExitGuard]);
 useEffect(()=>{
   const sync=()=>setOffline(!navigator.onLine);
   const protect=(e:BeforeUnloadEvent)=>{if(dirty||lock.current){e.preventDefault();e.returnValue=''}};
   window.addEventListener('beforeunload',protect);
   window.addEventListener('offline',sync);window.addEventListener('online',sync);
   return ()=>{window.removeEventListener('beforeunload',protect);window.removeEventListener('offline',sync);window.removeEventListener('online',sync)};
 },[dirty]);
 function clear(){
   setNote('');setFile(null);setProof([]);setHistory([]);setLoaded(false);setMessage('');setError('');
   setDue('');setOrigin('');setSource('');setSources([]);setTargets([]);setUncertain(false);issueId.current='';
 }
 async function run(job:(active:()=>boolean)=>Promise<void>){
   if(lock.current)return;
   const n=++serial.current;
   const active=()=>n===serial.current;
   lock.current=true;setBusy(true);setError('');setMessage('');
   try{await job(active)}
   catch(e){
     if(!active())return;
     if(e instanceof TenantWorkspaceRequestError&&[401,403].includes(e.status)){onAccessLost(e);return}
     setError(e instanceof Error?e.message:'요청하지 못했습니다. 다시 확인하세요.');
   }finally{if(active()){lock.current=false;setBusy(false)}}
 }
 async function fetchRows(active:()=>boolean,preferred='',campaign=''){
   setStale(true);
   const data=await relay();
   if(!Array.isArray(data?.rows)||!data.at||data.rows.some((x:Reply)=>!stateLabels[x.state]||!x.campaign||!x.site_id))throw Error('현장 회신 목록을 확인할 수 없습니다.');
   if(!active())return;
   const next:Reply[]=data.rows.slice(0,500);
   next.sort((a,b)=>priority(a)-priority(b)||a.due_on.localeCompare(b.due_on));
   setCut(data.rows.length>500);setRows(next);setStampAt(data.at);setStale(false);
   const found=next.find(r=>taskKey(r)===preferred)||next.find(r=>r.campaign===campaign)||next[0];
   setKey(found?taskKey(found):'');
 }
 const reload=()=>run(async active=>{
   setStale(true);
   const {result}=await call({resource:'role-handoff'});
   if(!active())return;
   setSites(result.sites);await fetchRows(active,key);
 });
 useEffect(()=>{void reload();return ()=>{serial.current++;lock.current=false}},[]);
 const top=()=>document.querySelector('.sr-app')?.scrollIntoView({block:'start'});
 function go(next:typeof mode,r=current){
   if(!gate.current())return;
   clear();setMode(next);if(r)setKey(taskKey(r));top();
   if(next==='work'&&r?.id)void run(async active=>{
     const items=await historyFor(call,r.site_id,r.id!);
     if(!active())return;
     if((items[0]?.revision??0)!==r.revision){setStale(true);throw Error('최신 이력과 다릅니다. 새로고침 후 다시 열어 주세요.')}
     setHistory(items);
     const picks=items.filter(e=>e.media).slice(0,2);
     const images=await Promise.all(picks.map(async e=>({version:e.revision,file:await original(call,r.site_id,r.id!,e.revision)})));
     if(active()){setProof(images.reverse());setLoaded(true)}
   });
 }
 const changeOrigin=(value:string)=>{
   setOrigin(value);setSource('');setSources([]);setTargets([]);
   if(value)void run(async active=>{
     const {result}=await call({resource:'role-handoff',query:{site:value}});
     if(active())setSources(result.cases.filter((s:Source)=>['confirmed','recheck_pending','rechecked'].includes(s.state)).slice(0,100));
   });
 };
 const issue=()=>run(async active=>{
    const picked=sources.find(s=>s.id===source);
    if(!picked||!targets.length||note.trim().length<2||!due||due<today())throw Error('검토한 사례, 요청 내용, 확인 기한과 대상 현장을 선택하세요.');
    if(!window.confirm('다른 현장에 공개할 문구와 대상 '+targets.length+'곳을 확인했나요? 최초 사진과 메모는 전달되지 않습니다.'))return;
    issueId.current||=crypto.randomUUID();
    const id=issueId.current;
    await relay({action:'issue',id,site:origin,source,version:picked.revision,note,due,sites:targets});
    if(!active())return;
    clear();setMode('home');setMessage('대상 현장의 회신함에 요청을 등록했습니다.');
    await fetchRows(active,'',id);top();
 });
 const submit=(action:string)=>run(async active=>{
   if(!current.id||!actions.includes(action)||!loaded||stale||uncertain)return;
   if(note.trim().length<2)throw Error('요청 사유나 확인한 근거를 두 글자 이상 적어 주세요.');
   const {id,site_id:site,revision}=current;
   const attachment=uploadActions.includes(action);
   if(attachment&&!file)throw Error('현장에서 확인한 사진 또는 PDF를 첨부하세요.');
   if(!attachment&&file)throw Error('첨부가 필요한 작업을 선택하거나 파일을 지워 주세요.');
   if(!window.confirm(current.name+' · '+labels[action]+'\n이 내용으로 저장할까요?'))return;
   const base64=attachment?await toBase64(file!):null;
   if(!active())return;
   try{
    const saved=taskActions.includes(action)
      ?await relay({site,id,action,version:current.version,note})
      :(await call({resource:'role-handoff',method:'POST',body:{site,id,action,revision,note,
          ...(attachment?{media:file!.type,base64}:{}),
          ...(action==='submit'?{title:current.prompt,priority:'normal',category:'action',dueOn:current.due_on}:{})}})).result;
    if(saved?.id!==id||(!taskActions.includes(action)&&saved.revision!==revision+1))throw Error('접수 결과를 다시 확인하세요.');
   }catch(e){
     if(!(e instanceof TenantWorkspaceRequestError)||![400,401,403,413].includes(e.status)){
       setUncertain(true);throw Error('결과를 확인하지 못했습니다. 다시 제출하기 전에 같은 번호를 조회하세요.');
     }
     throw e;
   }
   if(!active())return;
   clear();setMode('home');setMessage(current.name+' · '+labels[action]+' 기록이 서버에 저장됐습니다.');
   if(attachment)await draft(localKey,null).catch(()=>setMessage('접수 완료 · 이 기기의 임시 파일은 따로 삭제하세요.'));
   await fetchRows(active,key);top();
 });
 const verify=()=>run(async active=>{
   const data=await relay();
   const row:Reply|undefined=data.rows.find((r:Reply)=>taskKey(r)===key);
   if(!row)throw Error('해당 번호를 찾지 못했습니다. 현장 배정을 확인하세요.');
   if(!active())return;
   if(row.version===current.version&&row.revision===current.revision){
     setUncertain(false);setMessage('새 기록이 없습니다. 입력을 확인한 뒤 다시 제출할 수 있습니다.');return;
   }
   setMessage('서버 기록이 변경됐습니다. 아래 이력에서 본인의 제출 내용을 대조하세요. 입력은 유지됩니다.');
   setStale(true);setProof([]);
   const updates=await historyFor(call,current.site_id,current.id!);
   if(active())setHistory(updates);
 });
 const local=(op:'save'|'load'|'delete')=>run(async active=>{
   if(op==='save'){
     if(!file||!upload||note.trim().length<2)throw Error('근거와 원본 파일을 먼저 추가하세요.');
     if(!window.confirm('개인 기기에서만 사용하세요. 로그아웃 후에도 이 브라우저에 파일과 메모가 남습니다. 기존 초안을 교체할까요?'))return;
     await draft(localKey,{file,note,revision:current.revision,action:upload});
     setMessage('이 기기에만 저장했습니다. 아직 본사에 접수되지 않았습니다.');
   }else if(op==='delete'){await draft(localKey,null);setMessage('이 기기의 초안을 지웠습니다.')}
   else{
     const v=await draft(localKey);
     if(!v)throw Error('이 기기에 저장한 초안이 없습니다.');
     if(v.revision!==current.revision||v.action!==upload)throw Error('이전 버전의 초안입니다. 현재 요청과 대조 후 새 파일을 선택하세요.');
     if(active()){setNote(v.note);setFile(v.file);setMessage('기기 초안을 불러왔습니다. 접수 전입니다.')}
   }
 });

 const exportPack=(all:boolean)=>run(async active=>{
   if(!window.confirm('본사용 원본과 검토 메모가 포함됩니다. 승인된 기기에서만 보관하세요. 저장할까요?'))return;
   const archive=await evidencePack(call,all?group:[current]);
   if(active())download(archive,'PSI-'+current.campaign+'.zip');
 });
 const summary=()=>{
   download(new Blob(['\ufeff현장 확인 요약 · 외부 제출 전 검토용\n'+
    '사례 '+current.campaign.slice(0,8)+'\n조회 시각 '+stamp(stampAt)+' KST\n현장 '+current.name+
    '\n기한 '+current.due_on+'\n상태 '+stateLabels[current.state]+'\n원본·담당자·검토 의견 제외\n작업 재개 승인이 아닙니다.']),
   'PSI-summary-'+current.campaign.slice(0,8)+'.txt');
 };
 const first=group[0];
 const executive=current?.role==='executive';
 const hqView=current?.role==='hq';
 const activeTask=actions.find(a=>a!=='report');
 const activity=current?[...(current.events||[]),...history.map(e=>({action:e.action,note:e.note,at:e.recorded_at}))]
   .sort((a,b)=>b.at.localeCompare(a.at)):[];
 const selectedName=sites.find(s=>s.id===first?.origin)?.name;
 const publishable=!!(hqView&&first.origin&&!stale&&!cut);
 return <section aria-label="현장 회신함" className="sr-app">
   <div className="sr-head">
    <div><PsiBrandMark lockup variant="reverse" className="sr-logo"/><b id="tenant-access-title">현장 회신함</b></div>
    <div>
     <button disabled={busy} onClick={openInbox}>증빙 업무함</button>
     {mode!=='home'&&<button onClick={()=>go('home')} disabled={busy}>← 회신 목록</button>}
     {mode==='home'&&<button disabled={busy||offline} onClick={()=>void reload()}>새로고침</button>}
     {hq.length>1&&mode==='home'&&<button className="sr-main" disabled={busy||offline||!stampAt||stale} onClick={()=>go('issue')}>+ 확인 요청</button>}
    </div>
   </div>
   {error&&<p className="sr-feedback" role="alert">{error}</p>}
   {message&&<p role="status" className="sr-feedback sr-ok">{message}</p>}
   {offline&&<p className="sr-feedback">오프라인 · 전송하지 않습니다. 연결 후 접수 상태를 확인하세요.</p>}
   {stale&&stampAt&&<p className="sr-feedback">기존 조회 자료입니다. 회신 목록에서 새로고침하세요.</p>}
   {cut&&<p className="sr-feedback">최근 500개 회신만 불러왔습니다. 일부 자료로 전체 결과를 계산할 수 없습니다.</p>}
   {busy&&<p role="status" className="sr-feedback">서버와 확인 중…</p>}
   <fieldset disabled={busy}>
   {mode==='issue'?<div className="sr-form">
    <small>본사　/　새 확인 요청</small>
    <h2>어떤 현장에 확인을 요청할까요?</h2>
    <p>증빙 업무함에서 확인한 사례를 선택하세요. 최초 보고 현장은 대상에서 빠집니다.</p>
    <label>최초 보고 현장<select value={origin} onChange={e=>changeOrigin(e.target.value)}>
     <option value="">현장 선택</option>{hq.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <label>검토한 사례 · 최근 100건 중 선택<select value={source} onChange={e=>setSource(e.target.value)}>
     <option value="">{origin&&!sources.length?'본사 검토를 마친 사례가 없습니다':'사례 선택'}</option>
     {sources.map(s=><option key={s.id} value={s.id}>{s.title} · v{s.revision}</option>)}
    </select></label>
    <label>공유할 확인 사항<textarea placeholder="개인정보를 제외하고 확인할 위치와 필요한 근거를 적어 주세요." maxLength={150} value={note} onChange={e=>setNote(e.target.value)}/></label>
    <label>회신 기한 · 한국 날짜<input type="date" min={today()} max="2100-12-31" value={due} onChange={e=>setDue(e.target.value)}/></label>
    {origin&&<div className="sr-targets"><b>대상 현장 {targets.length}곳 · 최대 48곳</b>
     {hq.filter(s=>s.id!==origin).map(s=><label key={s.id}><input type="checkbox" checked={targets.includes(s.id)} onChange={e=>setTargets(e.target.checked?[...targets,s.id]:targets.filter(x=>x!==s.id))}/>{s.name}</label>)}
    </div>}
    <button className="sr-primary" disabled={offline||targets.length>48} onClick={issue}>현장에 확인 요청</button>
   </div>:!current?<div className="sr-empty">
     <PsiOrb/><div><h2>{!stampAt?'현장 배정 확인':sites.length?'회신 요청이 없습니다':'배정된 현장이 없습니다'}</h2>
     <p>{stampAt&&hq.length>1?'증빙 업무함의 본사 검토가 끝난 사례로 시작하세요.':'기업 계정에 배정된 현장의 자료만 표시합니다.'}</p></div>
   </div>:mode==='home'?<>
    <div className="sr-scope">
     {firsts.length>1?<select aria-label="확인 사례" value={groupKey(current)} onChange={e=>go('home',firsts.find(r=>groupKey(r)===e.target.value))}>
      {firsts.map(r=><option key={groupKey(r)} value={groupKey(r)}>{roleNames[r.role]} · {r.prompt||'보고 사본'} · {r.campaign.slice(0,8)}</option>)}
     </select>:<small>{roleNames[current.role]}　/　{current.campaign.slice(0,8).toUpperCase()}</small>}
     <small>서버 조회　{stamp(stampAt)} KST</small>
    </div>
    <div className={'sr-board '+(current.role==='field'?'sr-field':'')}>
     <div className="sr-stats">
      <small>{executive?'경영 브리핑 · 보고 시점':hqView?'본사 · 현장별 회신':'오늘 확인할 일'}</small>
      <h2>{current.prompt||'보고된 현장의 재확인 결과'}</h2>
      {selectedName&&<p>최초 보고　{selectedName}</p>}
      {current.role!=='field'&&<>
       {cut?<b>집계 보류</b>:<div className="sr-count"><strong>{stats.total?stats.done:'—'}</strong> / {stats.total||'—'} <b>{stats.total?'재확인 완료':'산정 전'}</b></div>}
       <p>{executive?'배정 범위에서 본사가 보고한 사본만 집계합니다. 미보고 현장은 보이지 않습니다.':'배정된 대상만 집계 · 제외 '+stats.excluded+'곳'}</p>
       {!cut&&!executive&&<div className="sr-pair"><b>남은 현장 {stats.left}곳</b><span>기한 경과 {stats.late}곳</span></div>}
      </>}
     </div>
     <Orbit rows={group} current={current} select={r=>setKey(taskKey(r))}/>
     <article className="sr-card">
      <div className="sr-pair"><b>{current.name}</b><span data-tone={tone(current)}>{stateLabels[current.state]}</span></div>
      <h3>{executive?'보고 당시 상태':activeTask?labels[activeTask]:'처리 결과 확인'}</h3>
      <p>{executive?stamp(current.reported_at!)+' KST':hint[current.state]}</p>
      {!executive&&current.revision===0&&current.events?.[0]&&<p className="sr-last">{labels[current.events[0].action]} · {current.events[0].note}</p>}
      <div className="sr-pair"><small>회신 기한</small><b>{overdue(current)?'기한 경과 · ':''}{current.due_on}</b></div>
      {!executive&&<button className="sr-main" disabled={offline||stale} onClick={()=>go('work')}>{activeTask?'요청과 자료 열기':'증빙 기록 열기'} <span aria-hidden="true">→</span></button>}
      {executive&&<button onClick={summary}>보고 요약 저장</button>}
      {group.some(r=>r.state==='pending')&&current.state!=='pending'&&<button onClick={()=>setKey(taskKey(group.find(r=>r.state==='pending')!))}>미회신 현장 보기</button>}
     </article>
    </div>
    {current.role==='field'&&group.length===1?null:<div className="sr-sites">{group.map((r,i)=><button key={r.site_id} aria-pressed={r===current} onClick={()=>setKey(taskKey(r))}>
     <b>{String(i+1).padStart(2,'0')}　{r.name}</b><span data-tone={tone(r)}>{stateLabels[r.state]}{overdue(r)?' · 기한 경과':''}</span>
    </button>)}</div>}
    <small>{group.length>6?'구체에는 선택한 현장과 같은 묶음의 최대 6곳이 표시됩니다. ':''}요청 {stamp(current.issued_at)} · {current.campaign.slice(0,8)}　/　재확인은 작업 재개 결정과 별개입니다.</small>
   </>:<div className="sr-work">
    <article className="sr-info">
     <small>{current.name}　/　{stateLabels[current.state]}</small><h2>{current.prompt}</h2>
     <p>기한 {current.due_on}　·　회신 번호 {current.id?.slice(0,8)}　·　v{current.revision}</p>
     {proof.length>0&&<div className="sr-compare">{proof.map(p=><Evidence key={p.version} {...p}/>)}</div>}
     <h3>요청과 처리 이력</h3>
     {activity.map((e,i)=><div key={i} className="sr-event"><small>{stamp(e.at)} · {labels[e.action]}</small><p>{e.note}</p></div>)}
     <div className="sr-event"><small>{stamp(current.issued_at)} · 본사 확인 요청</small><p>{current.prompt}</p></div>
    </article>
    <div className="sr-form">
     <small>{roleNames[current.role]}　/　{stateLabels[current.state]}</small>
     <h3>{activeTask?labels[activeTask]:'결과 확인'}</h3>
     <p>{hint[current.state]}</p>
     {current.state==='returned'&&<p className="sr-return">본사 요청 · {history.find(e=>e.action==='return')?.note}</p>}
     {actions.length>0&&loaded&&<>
      {upload&&<PsiEvidenceOriginalField file={file} inputClass="sr-input" onSelect={(v,err)=>{setFile(v);setError(err||'')}}/>}
      <label>내용 또는 확인 근거<textarea maxLength={150} placeholder="위치, 확인 결과 또는 보완 사유를 입력하세요." value={note} onChange={e=>setNote(e.target.value)}/></label>
      {uncertain?<button className="sr-primary" disabled={offline} onClick={verify}>같은 번호로 접수 확인</button>:
       actions.map((a,i)=><button key={a} disabled={offline||stale} className={!i?'sr-primary':''} onClick={()=>submit(a)}>{labels[a]}</button>)}
      {upload&&<div className="sr-draft"><b>이 기기의 초안</b><p>개인 기기에서만 이용하세요. 본사에 자동으로 전송되지 않습니다.</p>
       <button onClick={()=>local('save')}>기기 저장</button><button onClick={()=>local('load')}>불러오기</button>
       <button onClick={()=>local('delete')}>삭제</button>
      </div>}
     </>}
     {!loaded&&!busy&&<button onClick={()=>go('work')} disabled={offline}>최신 기록 다시 열기</button>}
     {loaded&&hqView&&<details><summary>사례 자료 내보내기</summary>
       <p>요약에는 이 현장의 이름과 상태, 기한만 담습니다. 본사 보관본에는 최초 보고와 원본이 포함됩니다.</p>
       <button disabled={offline||stale} onClick={summary}>이 현장 제출용 요약 저장</button>
       {publishable&&<><button disabled={offline} onClick={()=>exportPack(false)}>이 현장 본사용 ZIP</button>
        <button disabled={offline} onClick={()=>exportPack(true)}>배정된 대상 {group.length}곳 본사용 ZIP</button></>}
     </details>}
     <button onClick={()=>go('home')}>회신 목록으로</button>
    </div>
   </div>}
   </fieldset>
 </section>
}

export default TenantSiteReplies;
