const {chromium}=require('playwright');
const fs=require('node:fs/promises');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const context=await browser.newContext();
 const report=[];
 try{
 const page=await context.newPage();await page.goto('http://127.0.0.1:5173/');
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
 }finally{await browser.close();await fs.mkdir('qa-output',{recursive:true});await fs.writeFile('qa-output/image-library-report.json',JSON.stringify(report,null,2));}
 console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
