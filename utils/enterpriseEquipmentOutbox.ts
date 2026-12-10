// Encrypted FIFO outbox per authenticated user/company/site/role.
// Deliberately no silent eviction, plaintext fallback, or automatic logout deletion.
export type EquipmentPendingPayload={id:string;requestId:string;expected:number;action:'submit'|'resubmit'|'return'|'review';equipment?:string;note:string;media?:string;base64?:string};
export type EquipmentQueueScope={userId:string;tenantId:string;siteId:string;role:string};
export type EquipmentQueueEnvelope={scopeKey:string;version:1;slotId:string;salt:Uint8Array<ArrayBuffer>;iv:Uint8Array<ArrayBuffer>;ciphertext:ArrayBuffer};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder=new TextEncoder();
const dbName='psi-enterprise-equipment-outbox-v1', storeName='pending', queueStore='pending_v2';
export const EQUIPMENT_OUTBOX_LIMIT=20;
const checkPass=(pass:string)=>{if(pass.length<12||pass.length>256)throw new Error('별도 복구 암호는 12~256자여야 합니다.');};
export async function equipmentQueueScopeKey(scope:EquipmentQueueScope):Promise<string>{
 if(![scope.userId,scope.tenantId,scope.siteId].every(v=>uuid.test(v))||!['field','hq'].includes(scope.role))throw new Error('확인된 현장 계정이 필요합니다.');
 const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(['psi-equipment-outbox-v1',scope.userId.toLowerCase(),scope.tenantId.toLowerCase(),scope.siteId.toLowerCase(),scope.role])));
 return Array.from(new Uint8Array(bytes)).map(x=>x.toString(16).padStart(2,'0')).join('');
}
function validate(p:unknown):EquipmentPendingPayload{
 const v=p as EquipmentPendingPayload;
 if(!v||!uuid.test(v.id)||!uuid.test(v.requestId)||!Number.isInteger(v.expected)||v.expected<0||v.expected>=2147483647||!['submit','resubmit','return','review'].includes(v.action)||typeof v.note!=='string'||v.note.trim().length<2||v.note.length>1500)throw new Error('복구 요청 형식이 올바르지 않습니다.');
 const upload=v.action==='submit'||v.action==='resubmit';
 if(v.action==='submit'?(v.expected!==0||typeof v.equipment!=='string'||v.equipment.trim().length<2||v.equipment.length>160):(v.expected===0||v.equipment!==undefined))throw new Error('복구 요청의 이력을 확인하세요.');
 if(upload?(!['image/jpeg','image/png'].includes(v.media||'')||typeof v.base64!=='string'||v.base64.length>27962028||!/^[A-Za-z0-9+/]+={0,2}$/.test(v.base64)):(v.media!==undefined||v.base64!==undefined))throw new Error('복구 사진 형식을 확인하세요.');
 return v;
}
const aad=(scopeKey:string,slotId:string)=>encoder.encode(JSON.stringify(['psi-equipment-outbox-v1',scopeKey,slotId]));
async function derive(pass:string,salt:Uint8Array<ArrayBuffer>):Promise<CryptoKey>{
 checkPass(pass);
 const material=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealEquipmentRequest(scopeKey:string,payload:EquipmentPendingPayload,pass:string):Promise<EquipmentQueueEnvelope>{
 validate(payload);const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),slotId=crypto.randomUUID();
 const key=await derive(pass,salt);
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(scopeKey,slotId)},key,encoder.encode(JSON.stringify(payload)));
 return {scopeKey,version:1,slotId,salt,iv,ciphertext};
}
export async function openEquipmentRequest(scopeKey:string,envelope:EquipmentQueueEnvelope,pass:string):Promise<EquipmentPendingPayload>{
 if(envelope.scopeKey!==scopeKey||envelope.version!==1||!uuid.test(envelope.slotId)||envelope.salt.length!==16||envelope.iv.length!==12||envelope.ciphertext.byteLength>28000000)throw new Error('저장된 요청의 범위를 확인할 수 없습니다.');
 try{
  const key=await derive(pass,envelope.salt);
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:envelope.iv,additionalData:aad(scopeKey,envelope.slotId)},key,envelope.ciphertext);
  return validate(JSON.parse(new TextDecoder().decode(plain)));
 }catch{throw new Error('복구 암호가 다르거나 저장된 요청이 손상되었습니다. 기존 기록은 보존됩니다.');}
}
async function db():Promise<IDBDatabase>{
 if(typeof indexedDB==='undefined'||!crypto.subtle)throw new Error('이 브라우저는 암호화 영속 저장을 지원하지 않습니다.');
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(dbName,2);let blocked=false;
  req.onupgradeneeded=()=>{
   const conn=req.result,tx=req.transaction!;
   const old=conn.objectStoreNames.contains(storeName)?tx.objectStore(storeName):null;
   const queue=conn.createObjectStore(queueStore,{keyPath:'sequence',autoIncrement:true});
   queue.createIndex('scopeKey','scopeKey');queue.createIndex('slotId','slotId',{unique:true});
   if(old){const cursor=old.openCursor();cursor.onsuccess=()=>{const row=cursor.result;if(row){queue.add(row.value);row.delete();row.continue();}};}
  };
  req.onsuccess=()=>{if(blocked){req.result.close();return;}req.result.onversionchange=()=>req.result.close();resolve(req.result);};
  req.onerror=()=>reject(new Error('기기 저장소에 접근할 수 없습니다.'));
  req.onblocked=()=>{blocked=true;reject(new Error('다른 탭을 닫고 저장소를 다시 확인하세요.'));};
 });
}
export async function getEquipmentOutboxState(scopeKey:string):Promise<{head:EquipmentQueueEnvelope|null;count:number}>{
 const conn=await db();
 try{return await new Promise((resolve,reject)=>{
  const tx=conn.transaction(queueStore,'readonly'),index=tx.objectStore(queueStore).index('scopeKey');
  const count=index.count(scopeKey),head=index.get(scopeKey);
  tx.oncomplete=()=>resolve({head:head.result||null,count:count.result});
  tx.onerror=tx.onabort=()=>reject(new Error('기기 저장 기록을 확인할 수 없습니다.'));
 });}finally{conn.close();}
}
export async function readEquipmentOutbox(scopeKey:string):Promise<EquipmentQueueEnvelope|null>{
 return (await getEquipmentOutboxState(scopeKey)).head;
}
export async function addEquipmentOutbox(envelope:EquipmentQueueEnvelope):Promise<void>{
 const conn=await db();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=conn.transaction(queueStore,'readwrite'),store=tx.objectStore(queueStore);
  const count=store.index('scopeKey').count(envelope.scopeKey);
  count.onsuccess=()=>{if(count.result>=EQUIPMENT_OUTBOX_LIMIT)tx.abort();else store.add({scopeKey:envelope.scopeKey,version:envelope.version,slotId:envelope.slotId,salt:envelope.salt,iv:envelope.iv,ciphertext:envelope.ciphertext});};
  tx.oncomplete=()=>resolve();
  tx.onerror=tx.onabort=()=>reject(new Error('영속 저장 실패: 미접수 보관 20건 한도, 중복 또는 저장공간을 확인하세요. 기존 기록은 보존됩니다.'));
 });}finally{conn.close();}
}
// Remove only the exact oldest envelope; an unrelated or newer record is never deleted.
export async function acknowledgeEquipmentOutbox(scopeKey:string,slotId:string):Promise<void>{
 const conn=await db();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=conn.transaction(queueStore,'readwrite'),store=tx.objectStore(queueStore),get=store.index('scopeKey').openCursor(IDBKeyRange.only(scopeKey));
  get.onsuccess=()=>{const row=get.result;if(row?.value.slotId===slotId)row.delete();else if(row)tx.abort();};
  tx.oncomplete=()=>resolve();
  tx.onerror=tx.onabort=()=>reject(new Error('서버 접수는 확인되었으나 기기 대기열 정리가 실패했습니다. 동일 요청으로 재확인하세요.'));
 });}finally{conn.close();}
}
export async function matchesEquipmentReceipt(payload:EquipmentPendingPayload,receipt:unknown):Promise<boolean>{
 const r=receipt as {id?:unknown;requestId?:unknown;revision?:unknown;state?:unknown;receivedAt?:unknown;sha256?:unknown}|null;
 if(!r||r.id!==payload.id||r.requestId!==payload.requestId||r.revision!==payload.expected+1||r.state!==(payload.action==='return'?'returned':payload.action==='review'?'reviewed':'submitted')||typeof r.receivedAt!=='string'||!Number.isFinite(Date.parse(r.receivedAt)))return false;
 if(!payload.base64)return r.sha256===null;
 try{
  const bytes=Uint8Array.from(atob(payload.base64),c=>c.charCodeAt(0));
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  return r.sha256===digest;
 }catch{return false;}
}
