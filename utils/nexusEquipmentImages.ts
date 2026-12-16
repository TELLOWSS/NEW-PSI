import type {PartPhoto} from './nexusEquipmentParts';

// Keep the existing report ledger and small thumbnails synchronous. Larger detail
// images live in one transaction, with compensation if the ledger write fails.
const storeName='photos';
const openDb=()=>new Promise<IDBDatabase>((resolve,reject)=>{
  const request=indexedDB.open('psi-equipment-images',1);
  request.onupgradeneeded=()=>request.result.createObjectStore(storeName);
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});

async function transaction(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>void){
  const db=await openDb();
  try{
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(storeName,mode);
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error);
      try{run(tx.objectStore(storeName));}catch(error){tx.abort();reject(error);}
    });
  }finally{db.close();}
}
const newKey=()=> 'eq-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');

export async function readEquipmentImage(photo:{url:string;imageKey?:string},siteId:string):Promise<string>{
  if(!photo.imageKey)return photo.url;
  let result='';
  await transaction('readonly',store=>{
    const request=store.get(photo.imageKey!);
    request.onsuccess=()=>{if(request.result?.siteId===siteId)result=request.result.url;};
  });
  if(!result.startsWith('data:image/jpeg;base64,'))throw new Error('이 기기에서 추가 사진을 찾지 못했습니다.');
  return result;
}

export async function removeEquipmentImages(keys:string[]){
  if(keys.length)await transaction('readwrite',store=>keys.forEach(key=>store.delete(key)));
}

export async function stageEquipmentImages(siteId:string,photos:readonly (PartPhoto & {thumbnail?:string})[]){
  const pending=new Map<string,string>();
  const compact=photos.map(({thumbnail,...photo})=>{
    if(!thumbnail || thumbnail.length>=photo.url.length || !siteId || typeof indexedDB==='undefined')return photo;
    const imageKey=newKey();
    pending.set(imageKey,photo.url);
    return {...photo,url:thumbnail,imageKey};
  });
  const rollback=()=>removeEquipmentImages([...pending.keys()]).catch(()=>{});
  try{
    if(pending.size)await transaction('readwrite',store=>pending.forEach((url,id)=>store.add({siteId,url},id)));
    return {photos:compact,rollback};
  }catch{
    // Restricted browsers can still store a small report directly, as before.
    return {photos:photos.map(({thumbnail,...photo})=>photo),rollback:async()=>{}};
  }
}
