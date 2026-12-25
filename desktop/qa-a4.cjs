const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const {PDFDocument}=require('pdf-lib');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const report=[];
 await fs.mkdir('qa-output',{recursive:true});
 try{
 for(const mode of ['monthly','incident'])
 for(const density of ['normal','dense'])
 for(const layout of ['balanced','accidents','highRisks','focus'])
 for(const lang of ['ko','ru','mn','my','vi','uz','id','zh','km','th']){
 if(mode==='incident'&&layout!=='balanced')continue;
 const key=mode+'-'+density+'-'+layout+'-'+lang;
 const page=await browser.newPage({viewport:{width:1200,height:1400}});
 try{
 await page.goto('http://127.0.0.1:5173/?qa=1&lang='+lang+'&layout='+layout+'&density='+density+'&incident='+(mode==='incident'?'1':'0'));
 await page.waitForSelector('[data-master-template]');
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.allSettled(Array.from(document.images).map(i=>i.decode()));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 const errors=await page.evaluate(()=>window.psiQaInspect());
 await page.locator('[data-master-template]').screenshot({path:'qa-output/'+key+'.png'});
 const pdfBytes=await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true,margin:{top:0,bottom:0,left:0,right:0}});
 await fs.writeFile('qa-output/'+key+'.pdf',pdfBytes);
 const pdf=await PDFDocument.load(pdfBytes);
 const count=pdf.getPageCount();
 if(count!==1)errors.push('PDF page count: '+count);
 const {width,height}=pdf.getPage(0).getSize();
 if(Math.abs(width-595.2756)>2||Math.abs(height-841.8898)>2)errors.push('PDF A4 size mismatch: '+width+'x'+height);
 report.push({mode,density,layout,lang,errors,pdfPages:count,pdfWidth:width,pdfHeight:height});
 }catch(e){report.push({mode,density,layout,lang,errors:[String(e)]});}finally{await page.close();}
 }
 }finally{await browser.close();await fs.writeFile('qa-output/report.json',JSON.stringify(report,null,2));}
 const combined=await PDFDocument.create();
 for(const item of report){
   if(item.mode!=='monthly'||item.density!=='normal'||item.layout!=='balanced'||item.pdfPages!==1)continue;
   const source=await PDFDocument.load(await fs.readFile('qa-output/'+item.mode+'-'+item.density+'-'+item.layout+'-'+item.lang+'.pdf'));
   const [page]=await combined.copyPages(source,[0]);combined.addPage(page);
 }
 if(combined.getPageCount()===10){
   await fs.writeFile('qa-output/combined-10-languages.pdf',await combined.save());
   const verified=await PDFDocument.load(await fs.readFile('qa-output/combined-10-languages.pdf'));
   if(verified.getPageCount()!==10)throw Error('Combined PDF page count mismatch');
   console.log('Combined PDF: 10 A4 pages (technical fixture only)');
 }else{console.error('Combined PDF incomplete');process.exitCode=1;}
 console.log(JSON.stringify(report,null,2));
 if(report.length!==100||report.some(r=>r.errors.length))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
