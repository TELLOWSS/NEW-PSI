// Separate safety-data outbox. One unresolved request per authenticated scope.
// No plaintext fallback, automatic eviction, or cross-account replay.
export type SafetyOutboxScope={userId:string;kind:'safety-work'|'risk-action'|'worker-participation'|'worker-quiz'|'quiz-admin'|'quiz-draft'|'scenario-admin'|'scenario-draft'|'scenario-qualification'|'scenario-language-qualification'|'scenario-localization'|'scenario-localization-draft'|'scenario-deployment-review'|'scenario-worker-link'|'worker-language-selection'|'worker-assessment-response';candidateId?:string;accessId?:string;tenantId?:string;siteId?:string;releaseId?:string;workerId?:string;role:'field'|'hq'|'worker'};
export type SafetyEnvelope={scopeKey:string;version:1;slotId:string;salt:Uint8Array<ArrayBuffer>;iv:Uint8Array<ArrayBuffer>;ciphertext:ArrayBuffer};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder=new TextEncoder(),dbName='psi-safety-work-outbox-v1',storeName='pending';
const maxBytes=3_000_000;
const keyHex=/^[0-9a-f]{64}$/;
const validId=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const err=()=>new Error('기기 보관 내용을 확인할 수 없습니다. 기존 암호화 기록은 삭제하지 않습니다.');
export async function safetyScopeKey(s:SafetyOutboxScope){
 // Candidate rather than grant: a successor grant cannot hide an unresolved original.
 if(s.kind==='worker-assessment-response'){
  if(!validId(s.userId)||!validId(s.candidateId)||s.role!=='worker'||s.accessId!==undefined||s.tenantId!==undefined||s.siteId!==undefined||s.releaseId!==undefined||s.workerId!==undefined)throw err();
  const fields=['psi-safety-work-outbox-v1',s.kind,s.userId,s.role,s.candidateId].map(v=>v.toLowerCase());
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(fields))))).map(x=>x.toString(16).padStart(2,'0')).join('');
 }
 if(s.candidateId!==undefined)throw err();
 // Keep all pre-existing v1 scope keys unchanged. A QR-only worker scope is a new domain.
 if(s.kind==='worker-language-selection'){
  if(!validId(s.userId)||!validId(s.accessId)||s.role!=='worker'||s.tenantId!==undefined||s.siteId!==undefined||s.releaseId!==undefined||s.workerId!==undefined)throw err();
  const fields=['psi-safety-work-outbox-v1',s.kind,s.userId,s.role,s.accessId].map(v=>v.toLowerCase());
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(fields))))).map(x=>x.toString(16).padStart(2,'0')).join('');
 }
 if(s.accessId!==undefined)throw err();
 if(!validId(s.userId)||!['safety-work','risk-action','worker-participation','worker-quiz','quiz-admin','quiz-draft','scenario-admin','scenario-draft','scenario-qualification','scenario-language-qualification','scenario-localization','scenario-localization-draft','scenario-deployment-review','scenario-worker-link'].includes(s.kind))throw err();
 if((s.kind==='worker-participation'||s.kind==='worker-quiz')?(s.role!=='worker'||!validId(s.releaseId)||!validId(s.workerId)||!!s.tenantId||!!s.siteId):(!['field','hq'].includes(s.role)||!validId(s.tenantId)||!validId(s.siteId)||!!s.workerId||((s.kind==='risk-action'||s.kind==='quiz-admin'||s.kind==='quiz-draft'||s.kind==='scenario-admin'||s.kind==='scenario-draft'||s.kind==='scenario-localization'||s.kind==='scenario-localization-draft'||s.kind==='scenario-deployment-review'||s.kind==='scenario-worker-link')?!validId(s.releaseId):!!s.releaseId)))throw err();
 if((s.kind==='quiz-admin'||s.kind==='quiz-draft'||s.kind==='scenario-admin'||s.kind==='scenario-draft'||s.kind==='scenario-qualification'||s.kind==='scenario-language-qualification'||s.kind==='scenario-localization'||s.kind==='scenario-localization-draft'||s.kind==='scenario-deployment-review'||s.kind==='scenario-worker-link')&&s.role!=='hq')throw err();
 const fields=['psi-safety-work-outbox-v1',s.kind,s.userId,s.role,s.tenantId||'',s.siteId||'',s.releaseId||'',s.workerId||''].map(v=>v.toLowerCase());
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(fields))))).map(x=>x.toString(16).padStart(2,'0')).join('');
}
const aad=(scopeKey:string,slotId:string)=>encoder.encode(JSON.stringify(['psi-safety-work-outbox-v1',scopeKey,slotId]));
const validate=(p:unknown)=>{
 if(!p||typeof p!=='object'||Array.isArray(p)||!validId((p as {requestId?:unknown}).requestId))throw err();
 const bytes=encoder.encode(JSON.stringify(p));if(bytes.byteLength>maxBytes)throw err();return bytes;
};
async function derive(pass:string,salt:Uint8Array<ArrayBuffer>){
 if(typeof pass!=='string'||pass.length<12||pass.length>256)throw Error('별도 복구 암호는 12~256자여야 합니다.');
 const material=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function sealSafetyRequest(scopeKey:string,payload:unknown,pass:string):Promise<SafetyEnvelope>{
 if(!keyHex.test(scopeKey))throw err();const data=validate(payload),slotId=crypto.randomUUID(),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const key=await derive(pass,salt),ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(scopeKey,slotId)},key,data);
 return {scopeKey,version:1,slotId,salt,iv,ciphertext};
}
export async function openSafetyRequest<T>(scopeKey:string,e:SafetyEnvelope,pass:string):Promise<T>{
 if(!keyHex.test(scopeKey)||e.scopeKey!==scopeKey||e.version!==1||!validId(e.slotId)||e.salt?.length!==16||e.iv?.length!==12||!(e.ciphertext instanceof ArrayBuffer)||e.ciphertext.byteLength>maxBytes+16)throw err();
 try{const key=await derive(pass,e.salt),bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:e.iv,additionalData:aad(scopeKey,e.slotId)},key,e.ciphertext);const p=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));validate(p);return p as T;}
 catch{throw Error('복구 암호가 다르거나 암호화 기록이 손상되었습니다. 기록은 보존됩니다.');}
}
async function db():Promise<IDBDatabase>{
 if(typeof indexedDB==='undefined'||!crypto.subtle)throw err();
 return new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);let blocked=false;
 r.onupgradeneeded=()=>r.result.createObjectStore(storeName,{keyPath:'scopeKey'});
 r.onsuccess=()=>{if(blocked){r.result.close();return;}r.result.onversionchange=()=>r.result.close();resolve(r.result);};
 r.onerror=()=>reject(err());r.onblocked=()=>{blocked=true;reject(err());};});
}
export async function readSafetyOutbox(scopeKey:string):Promise<SafetyEnvelope|null>{
 const c=await db();try{return await new Promise((resolve,reject)=>{const t=c.transaction(storeName,'readonly'),r=t.objectStore(storeName).get(scopeKey);t.oncomplete=()=>resolve(r.result||null);t.onabort=t.onerror=()=>reject(err());});}finally{c.close();}
}
export async function addSafetyOutbox(e:SafetyEnvelope,guard:()=>void=()=>{}):Promise<void>{
 guard();const c=await db();try{guard();await new Promise<void>((resolve,reject)=>{const t=c.transaction(storeName,'readwrite');
 // add (never put): the unique key is a cross-tab compare-and-set boundary.
 t.objectStore(storeName).add({scopeKey:e.scopeKey,version:e.version,slotId:e.slotId,salt:e.salt,iv:e.iv,ciphertext:e.ciphertext});
 t.oncomplete=()=>resolve();t.onabort=t.onerror=()=>reject(Error('미접수 기록이 이미 있거나 기기 저장공간이 부족합니다. 기존 기록은 보존됩니다.'));});}finally{c.close();}
}
export async function acknowledgeSafetyOutbox(scopeKey:string,slotId:string,guard:()=>void=()=>{}):Promise<void>{
 guard();const c=await db();try{guard();await new Promise<void>((resolve,reject)=>{const t=c.transaction(storeName,'readwrite'),s=t.objectStore(storeName),r=s.get(scopeKey);
 r.onsuccess=()=>{try{guard();if(r.result?.slotId===slotId)s.delete(scopeKey);else if(r.result)t.abort();}catch{t.abort();}};
 t.oncomplete=()=>resolve();t.onabort=t.onerror=()=>reject(Error('접수 확인 후 기기 보관함 정리 실패. 동일 요청으로 재확인하세요.'));});}finally{c.close();}
}
