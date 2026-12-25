export type LibraryImage={id:string;name:string;url:string;generated:boolean;trade?:string;method?:string;site?:string;tags?:string};
const DB='psi-design-image-library-v1';
function openDb():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open(DB,3);
  r.onupgradeneeded=(event)=>{
   const db=r.result;const tx=r.transaction!;
   if(!db.objectStoreNames.contains('thumbnails'))db.createObjectStore('thumbnails',{keyPath:['companyId','id']});
   if(event.oldVersion>=2)return;
   const legacy=db.objectStoreNames.contains('companies')?tx.objectStore('companies'):db.createObjectStore('companies');
   const images=db.createObjectStore('images',{keyPath:['companyId','id']});images.createIndex('companyId','companyId');
   const companies=db.createObjectStore('companyIds');
   const cursor=legacy.openCursor();
   cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;if(typeof c.key==='string'&&Array.isArray(c.value)){companies.put(true,c.key);c.value.forEach((item:LibraryImage,order:number)=>images.put({...item,companyId:c.key,order}));}c.continue();};
  };
  r.onsuccess=()=>{r.result.onversionchange=()=>r.result.close();resolve(r.result);};r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('이미지 DB 열기 차단'));
 });
}
export async function loadImageLibraries():Promise<Record<string,LibraryImage[]>>{
 const db=await openDb();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(['images','companyIds'],'readonly');const out:Record<string,LibraryImage[]>=Object.create(null);
  const keys=tx.objectStore('companyIds').openKeyCursor();keys.onsuccess=()=>{const c=keys.result;if(c){out[String(c.key)]??=[];c.continue();}};
  const r=tx.objectStore('images').openCursor();r.onsuccess=()=>{const c=r.result;if(c){const {companyId,order,...item}=c.value;(out[companyId]??=[]).push({...item,__order:order});c.continue();}};
  tx.oncomplete=()=>{for(const id of Object.keys(out))out[id]=out[id].sort((a:any,b:any)=>(a.__order??0)-(b.__order??0)).map(({__order,...item}:any)=>item);resolve(out);};tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
export async function saveCompanyImages(id:string,items:LibraryImage[]):Promise<void>{
 if(!/^[a-z0-9_-]{1,64}$/.test(id)||new Set(items.map(x=>x.id)).size!==items.length)throw Error('기업 또는 이미지 ID 오류');
 const db=await openDb();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(['images','companyIds','thumbnails'],'readwrite');const store=tx.objectStore('images');const incoming=new Map(items.map((x,order)=>[x.id,{...x,companyId:id,order}]));
  tx.objectStore('companyIds').put(true,id);
  const r=store.index('companyId').openCursor(IDBKeyRange.only(id));
  r.onsuccess=()=>{const c=r.result;if(c){const next=incoming.get(c.value.id);if(!next){c.delete();tx.objectStore('thumbnails').delete([id,c.value.id]);}else{if(c.value.url!==next.url)tx.objectStore('thumbnails').delete([id,c.value.id]);if(JSON.stringify(c.value)!==JSON.stringify(next))c.update(next);incoming.delete(c.value.id);}c.continue();}else for(const item of incoming.values())store.put(item);};
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}

export function parseImageBackup(raw:string,companyId:string):LibraryImage[]{
 const b=JSON.parse(raw);
 if(!b||b.format!=='psi-image-library'||b.version!==1||b.companyId!==companyId||!Array.isArray(b.images))throw Error('백업 형식 또는 기업 ID 불일치');
 const ids=new Set<string>();
 for(const x of b.images){if(!x||typeof x.id!=='string'||!x.id||ids.has(x.id)||typeof x.name!=='string'||typeof x.generated!=='boolean'||typeof x.url!=='string'||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x.url))throw Error('백업 이미지 데이터 오류');ids.add(x.id);for(const k of ['trade','method','site','tags'])if(x[k]!==undefined&&typeof x[k]!=='string')throw Error('분류정보 오류');}
 return b.images;
}
export function mergeImageBackup(current:LibraryImage[],incoming:LibraryImage[]):LibraryImage[]{
 const result=[...current];const ids=new Set(current.map(x=>x.id));const urls=new Set(current.map(x=>x.url));
 for(const x of incoming){if(urls.has(x.url))continue;if(ids.has(x.id))throw Error('이미지 ID 충돌: '+x.name);result.push(x);ids.add(x.id);urls.add(x.url);}
 return result;
}

export async function loadCompanyImage(id:string,imageId:string):Promise<LibraryImage|undefined>{
 const db=await openDb();
 try{return await new Promise((resolve,reject)=>{
 const tx=db.transaction('images','readonly');const r=tx.objectStore('images').get([id,imageId]);
 r.onsuccess=()=>{if(!r.result){resolve(undefined);return;}const {companyId,order,...item}=r.result;resolve(item);};r.onerror=()=>reject(r.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
export async function listCompanyImageMetadata(id:string):Promise<Omit<LibraryImage,'url'>[]>{
 const db=await openDb();
 try{return await new Promise((resolve,reject)=>{
 const tx=db.transaction('images','readonly');const r=tx.objectStore('images').index('companyId').openCursor(IDBKeyRange.only(id));const out:any[]=[];
 r.onsuccess=()=>{const c=r.result;if(c){const {url,companyId,...metadata}=c.value;out.push(metadata);c.continue();}};
 tx.oncomplete=()=>resolve(out.sort((a,b)=>a.order-b.order).map(({order,...item})=>item));tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}

export async function makeLibraryThumbnail(url:string,maxEdge=320):Promise<string>{
 const image=new Image();image.src=url;await image.decode();
 const ratio=Math.min(1,maxEdge/Math.max(image.naturalWidth,image.naturalHeight));
 const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('썸네일 생성 실패');
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
 return canvas.toDataURL('image/jpeg',.78);
}

export async function getLibraryThumbnail(companyId:string,id:string,url:string):Promise<string>{
 const db=await openDb();
 try{
 const cached=await new Promise<any>((resolve,reject)=>{const r=db.transaction('thumbnails','readonly').objectStore('thumbnails').get([companyId,id]);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));const fingerprint=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
 if(cached?.fingerprint===fingerprint)return cached.thumbnail;
 const thumbnail=await makeLibraryThumbnail(url);
 await new Promise<void>((resolve,reject)=>{const tx=db.transaction(['images','thumbnails'],'readwrite');const current=tx.objectStore('images').get([companyId,id]);current.onsuccess=()=>{if(current.result?.url===url)tx.objectStore('thumbnails').put({companyId,id,fingerprint,thumbnail});};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});
 return thumbnail;
 }finally{db.close();}
}

export async function pruneOrphanThumbnails():Promise<number>{
 const db=await openDb();
 try{return await new Promise((resolve,reject)=>{
 const tx=db.transaction(['images','thumbnails'],'readwrite');const images=tx.objectStore('images');const cursor=tx.objectStore('thumbnails').openCursor();let removed=0;
 cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;const r=images.getKey(c.primaryKey);r.onsuccess=()=>{if(r.result===undefined){c.delete();removed++;}c.continue();};};
 tx.oncomplete=()=>resolve(removed);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
