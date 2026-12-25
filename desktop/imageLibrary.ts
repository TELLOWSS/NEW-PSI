export type LibraryImage={id:string;name:string;url:string;generated:boolean;trade?:string;method?:string;site?:string;tags?:string};
const DB='psi-design-image-library-v1';
function openDb():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open(DB,1);
  r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('companies'))r.result.createObjectStore('companies');};
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('이미지 DB 열기 차단'));
 });
}
export async function loadImageLibraries():Promise<Record<string,LibraryImage[]>>{
 const db=await openDb();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('companies','readonly');const r=tx.objectStore('companies').openCursor();const out:Record<string,LibraryImage[]>=Object.create(null);
  r.onsuccess=()=>{const c=r.result;if(c){if(typeof c.key==='string'&&Array.isArray(c.value))out[c.key]=c.value;c.continue();}};
  tx.oncomplete=()=>resolve(out);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
export async function saveCompanyImages(id:string,items:LibraryImage[]):Promise<void>{
 if(!/^[a-z0-9_-]{1,64}$/.test(id))throw Error('기업 ID 오류');
 const db=await openDb();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction('companies','readwrite');tx.objectStore('companies').put(items,id);
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
