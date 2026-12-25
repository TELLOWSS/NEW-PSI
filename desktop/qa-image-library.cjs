const {chromium}=require('playwright');
const fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const context=await browser.newContext();
 const report=[];
 try{
 const page=await context.newPage();await page.goto('http://127.0.0.1:5173/');
 const migration=await page.evaluate(async()=>{
 const dbName='psi-design-image-library-v1';
 await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(dbName);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('QA DB blocked'));});
 const original=[{id:'z',name:'first',url:'data:image/jpeg;base64,AAAA',generated:false,trade:'형틀'},{id:'a',name:'second',url:'data:image/jpeg;base64,BBBB',generated:true,method:'갱폼'}];
 await new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);r.onupgradeneeded=()=>r.result.createObjectStore('companies');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;const tx=db.transaction('companies','readwrite');tx.objectStore('companies').put(original,'qa-migration');tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};};});
 const {loadImageLibraries,saveCompanyImages}=await import('/imageLibrary.ts');
 const migrated=(await loadImageLibraries())['qa-migration'];
 if(JSON.stringify(migrated)!==JSON.stringify(original))throw Error('V1 migration mismatch');
 await saveCompanyImages('qa-migration',[{...original[1],name:'edited'}]);
 const edited=(await loadImageLibraries())['qa-migration'];if(edited.length!==1||edited[0].id!=='a'||edited[0].name!=='edited'||!edited[0].generated)throw Error('V2 update/delete mismatch');
 await saveCompanyImages('qa-migration',[]);if((await loadImageLibraries())['qa-migration'].length!==0)throw Error('empty company mismatch');
 return {migration:true,orderPreserved:true,metadataPreserved:true,updateDelete:true,emptyCompany:true};
 });report.push(migration);
 for(const count of [100,300,1000]){
 const result=await page.evaluate(async count=>{
 const {saveCompanyImages,loadImageLibraries,parseImageBackup,mergeImageBackup}=await import('/imageLibrary.ts');
 const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=1024;
 const ctx=canvas.getContext('2d');
 const items=Array.from({length:count},(_,i)=>{ctx.fillStyle='#'+((i*7919)%16777216).toString(16).padStart(6,'0');ctx.fillRect(0,0,1536,1024);ctx.fillStyle='white';ctx.font='48px sans-serif';ctx.fillText('QA ONLY '+i,40,80);return {id:'qa-'+i,name:'QA '+i,url:canvas.toDataURL('image/jpeg',.9),generated:false,trade:'QA'};});
 const start=performance.now();await saveCompanyImages('qa-test',items);const writeMs=performance.now()-start;
 const readStart=performance.now();const loaded=(await loadImageLibraries())['qa-test'];const readMs=performance.now()-readStart;
 if(JSON.stringify(loaded)!==JSON.stringify(items))throw Error('DB roundtrip mismatch');
 const raw=JSON.stringify({format:'psi-image-library',version:1,companyId:'qa-test',images:loaded});
 const restored=parseImageBackup(raw,'qa-test');if(mergeImageBackup(loaded,restored).length!==count)throw Error('duplicate merge mismatch');
 const partial=mergeImageBackup(loaded.slice(0,Math.floor(count/2)),restored);if(JSON.stringify(partial)!==JSON.stringify(items))throw Error('partial restore mismatch');
 let collision=false;try{mergeImageBackup(loaded,[{...loaded[0],url:'data:image/jpeg;base64,AAAA'}]);}catch{collision=true;}if(!collision)throw Error('ID collision accepted');
 let rejected=false;try{parseImageBackup(raw,'other-company');}catch{rejected=true;}if(!rejected)throw Error('cross-company restore accepted');
 return {count,writeMs,readMs,backupBytes:new Blob([raw]).size,partialRestore:true,duplicateMerge:true,idCollisionRejected:true,crossCompanyRejected:true};
 },count);
 await page.reload();const persisted=await page.evaluate(async()=>{const {loadImageLibraries}=await import('/imageLibrary.ts');return (await loadImageLibraries())['qa-test']?.length;});
 if(persisted!==count)throw Error('reload persistence mismatch');report.push({...result,persisted});
 }
 const thumbnails=await page.evaluate(async()=>{
 const {saveCompanyImages,loadCompanyImage,listCompanyImageMetadata,getLibraryThumbnail,pruneOrphanThumbnails}=await import('/imageLibrary.ts');
 const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=800;const ctx=canvas.getContext('2d');
 ctx.fillStyle='red';ctx.fillRect(0,0,1600,800);const red=canvas.toDataURL('image/jpeg');ctx.fillStyle='blue';ctx.fillRect(0,0,1600,800);const blue=canvas.toDataURL('image/jpeg');
 const item={id:'same',name:'QA thumbnail',url:red,generated:false};
 await saveCompanyImages('qa-thumb',[item]);await saveCompanyImages('qa-other',[{...item,url:blue}]);
 const first=await getLibraryThumbnail('qa-thumb','same',red);const again=await getLibraryThumbnail('qa-thumb','same',red);
 const img=new Image();img.src=first;await img.decode();if(img.naturalWidth!==320||img.naturalHeight!==160||first!==again)throw Error('Thumbnail size/cache mismatch');
 const meta=await listCompanyImageMetadata('qa-thumb');if(meta.length!==1||'url' in meta[0])throw Error('Metadata projection mismatch');
 await saveCompanyImages('qa-thumb',[{...item,url:blue}]);const changed=await getLibraryThumbnail('qa-thumb','same',blue);if(changed===first)throw Error('Thumbnail stale');
 await saveCompanyImages('qa-thumb',[]);await getLibraryThumbnail('qa-thumb','same',red);
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('psi-design-image-library-v1',3);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 const cached=await new Promise((resolve,reject)=>{const r=db.transaction('thumbnails').objectStore('thumbnails').get(['qa-thumb','same']);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});if(cached)throw Error('Deleted image cache resurrected');
 await new Promise((resolve,reject)=>{const tx=db.transaction('thumbnails','readwrite');tx.objectStore('thumbnails').put({companyId:'qa-thumb',id:'orphan',thumbnail:first,fingerprint:'qa'});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();
 if(await pruneOrphanThumbnails()!==1)throw Error('Orphan pruning mismatch');
 if((await loadCompanyImage('qa-other','same'))?.url!==blue)throw Error('Other company original changed');
 return {thumbnailDimensions:true,cacheReuse:true,metadataProjection:true,replacement:true,deletedCacheNotResurrected:true,orphanPruning:true,companyIsolation:true};
 });report.push({thumbnails});
 const heavy=await page.evaluate(async()=>{
 const {saveCompanyImages,loadImageLibraries}=await import('/imageLibrary.ts');
 const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1536;
 const ctx=canvas.getContext('2d');const pixels=ctx.createImageData(canvas.width,canvas.height);
 const items=[];let bytes=0;const target=512*1024*1024;
 while(bytes<target){const noise=new Uint8Array(pixels.data.length);for(let offset=0;offset<noise.length;offset+=65536)crypto.getRandomValues(noise.subarray(offset,Math.min(offset+65536,noise.length)));pixels.data.set(noise);for(let i=3;i<pixels.data.length;i+=4)pixels.data[i]=255;ctx.putImageData(pixels,0,0);const url=canvas.toDataURL('image/jpeg',.92);items.push({id:'heavy-'+items.length,name:'Synthetic stress fixture',url,generated:false});bytes+=url.length;}
 const start=performance.now();await saveCompanyImages('qa-heavy',items);const writeMs=performance.now()-start;const readStart=performance.now();const loaded=(await loadImageLibraries())['qa-heavy'];const readMs=performance.now()-readStart;
 if(loaded.length!==items.length||loaded.some((x,i)=>x.url!==items[i].url||x.id!==items[i].id))throw Error('Heavy DB integrity mismatch');
 return {count:items.length,encodedBytes:bytes,writeMs,readMs};
 });report.push({heavy});console.log('Heavy storage result',JSON.stringify(heavy));
 }finally{await browser.close();await fs.mkdir('qa-output',{recursive:true});await fs.writeFile('qa-output/image-library-report.json',JSON.stringify(report,null,2));}
 console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
