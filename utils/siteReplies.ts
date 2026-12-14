import type {TenantWorkspaceRequestOptions} from './tenantWorkspaceRequest';
import {buildReplyEvidenceZip} from './educationA4BatchExport';

export type Role='field'|'hq'|'executive';
export type Site={id:string;name:string;role:Role};
export type Request=(options:TenantWorkspaceRequestOptions)=>Promise<any>;
export type ReplyEvent={action:string;note:string;at:string};
export type HistoryItem={revision:number;recorded_at:string;action:string;state:string;note:string;media:string|null};
export type Reply={
 site_id:string;name:string;role:Role;id?:string;campaign:string;prompt?:string;origin?:string;source_id?:string;
 issued_at:string;due_on:string;version?:number;state:string;revision:number;reported_at?:string;events?:ReplyEvent[];
};
export const stateLabels:Record<string,string>={
 pending:'미회신',submitted:'본사 검토',returned:'보완 요청',confirmed:'현장 재확인 대기',
 recheck_pending:'재점검 검토',rechecked:'재확인 완료',requested:'제외 심사',excluded:'대상 제외',
};
export const labels:Record<string,string>={
 issue:'현장에 확인 요청',remind:'회신 다시 요청',request_exclusion:'대상 제외 요청',exclude:'제외 승인',reinstate:'제외 반려',
 submit:'현장 회신 제출',resubmit:'보완 자료 제출',confirm:'검토 확인 · 재점검 요청',return:'보완 요청',
 submit_recheck:'재점검 증빙 제출',confirm_recheck:'재점검 확인',report:'경영진에 결과 반영',
};
export const stamp=(value:string)=>new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false});
export const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});
export const groupKey=(r:Reply)=>r.campaign+':'+r.role;
export const taskKey=(r:Reply)=>groupKey(r)+':'+r.site_id;
export const overdue=(r:Reply)=>r.role!=='executive'&&r.due_on<today()&&!['excluded','rechecked'].includes(r.state);
export function available(r:Reply){
 if(r.role==='executive')return [];
 const menu:Record<string,string[]>=r.role==='field'
   ?{pending:['submit','request_exclusion'],returned:['resubmit'],confirmed:['submit_recheck']}
   :{pending:['remind'],requested:['exclude','reinstate'],submitted:['confirm','return'],
     recheck_pending:['confirm_recheck','return']};
 const actions=menu[r.state]||[];
 return r.role==='hq'&&r.revision>0?[...actions,'report']:actions;
}
export function totals(rows:Reply[]){
 const active=rows.filter(r=>r.state!=='excluded');
 const done=active.filter(r=>r.state==='rechecked').length;
 return {done,total:active.length,left:active.length-done,excluded:rows.length-active.length,late:active.filter(overdue).length};
}
export function priority(r:Reply){
 const active=available(r).some(a=>a!=='report');
 return (overdue(r)?0:4)+(active?0:2)+(r.state==='returned'?0:1);
}
export const original=async(request:Request,site:string,id:string,revision:number)=>{
 const {result}=await request({resource:'role-handoff',query:{site,id,revision:String(revision)}});
 if(!['image/png','image/jpeg','application/pdf'].includes(result.media)||!result.base64)throw Error('원본 응답을 확인하세요.');
 return new Blob([Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0))],{type:result.media});
};
export const historyFor=async(request:Request,site:string,id:string):Promise<HistoryItem[]>=>{
 const {result}=await request({resource:'role-handoff',query:{site,id}});
 if(!Array.isArray(result?.history))throw Error('이력을 불러오지 못했습니다.');
 return result.history;
};
export function download(file:Blob,name:string){
 const url=URL.createObjectURL(file);
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),15000);
}

export async function evidencePack(request:Request,rows:Reply[]){
 const first=rows[0];
 if(!first?.source_id||!first.origin||rows.some(r=>r.role!=='hq'||!r.id||groupKey(r)!==groupKey(first)))throw Error('최초 보고와 대상 현장 모두에 본사 권한이 필요합니다.');
 const files:{name:string;content:Blob}[]=[];
 let bytes=0;
 const record=async(site:string,id:string,revision?:number)=>{
   const history=await historyFor(request,site,id);
   if(revision!==undefined && (history[0]?.revision??0)!==revision)throw Error('그 사이 회신이 변경됐습니다. 새로고침 후 다시 저장하세요.');
   if(history.length!==(history[0]?.revision||0))throw Error('이력 일부가 잘렸습니다. 전체 보관을 관리자에게 요청하세요.');
   const list=[];
   for(const entry of history){
     if(!entry.media){list.push(entry);continue}
     const file=await original(request,site,id,entry.revision);
     const name=id+'-v'+entry.revision+'.'+(file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':'jpg');
     bytes+=file.size;
     if(bytes>95*1024*1024||files.length>=198)throw Error('원본이 많습니다. 현장별로 나누어 보관하세요.');
     const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
     list.push({...entry,file:name,sha256:Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')});
     files.push({name,content:file});
   }
   return list;
 };
 const source=await record(first.origin,first.source_id);
 const targets=[];
 for(const row of rows)targets.push({...row,history:await record(row.site_id,row.id!,row.revision)});
 const receipt=await request({resource:'site-replies'});
 const current:Reply[]=receipt.result.rows;
 if(current.length>500||rows.some(r=>!current.some(v=>taskKey(v)===taskKey(r)&&v.version===r.version&&v.revision===r.revision&&v.source_id===first.source_id)))
   throw Error('권한이나 자료가 바뀌었습니다. 목록을 다시 확인하세요.');
 const summary=rows.map(r=>[r.name,stateLabels[r.state],r.due_on].join(' · ')).join('\n');
 files.push({name:'summary.txt',content:new Blob(['\ufeff본사 내부 보관용 · 선택한 현장 기준\n'+first.prompt+'\n'+summary])},
   {name:'history.json',content:new Blob([JSON.stringify({scope:'선택한 현장',at:receipt.result.at,source,targets},null,2)])});
 return buildReplyEvidenceZip(files);
}

// Personal-device opt-in only. No credentials are stored and no automatic replay occurs.
export type Draft={file:File;note:string;revision:number;action:string};
export async function draft(key:string,value?:Draft|null):Promise<Draft|undefined>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
   const op=indexedDB.open('psi-site-reply-drafts',1);
   op.onupgradeneeded=()=>op.result.createObjectStore('drafts');
   op.onsuccess=()=>resolve(op.result);
   op.onerror=()=>reject(op.error);
 });
 try{
   return await new Promise((resolve,reject)=>{
     const tx=db.transaction('drafts',value===undefined?'readonly':'readwrite'),store=tx.objectStore('drafts');
     const op=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key);
     tx.oncomplete=()=>resolve(value===undefined?op.result:undefined);
     tx.onabort=()=>reject(tx.error);
   });
 }finally{db.close()}
}
