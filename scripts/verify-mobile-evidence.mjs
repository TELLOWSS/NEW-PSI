import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root='http://127.0.0.1:4197';
const server=await preview({configFile:false,build:{outDir:process.env.PSI_QA_DIST||'dist'},preview:{host:'127.0.0.1',port:4197,strictPort:true}});
const browser=await chromium.launch();
const prefix=process.env.PSI_LAYOUT_DIR;
if(prefix)fs.mkdirSync(prefix,{recursive:true});
const widths=(process.env.PSI_LAYOUT_WIDTHS||'390,320,360,412,600,768,1024,1280,1440').split(',').map(Number);
const errors=[];
const fails=[];
// Synthetic records in an isolated browser profile. No external requests or identity writes.
const trades=['알폼','용역','형틀','배관','할석미장','단열','조경','철근','갱폼','콘크리트','스마트시스템동바리설치및해체'];
const rows=Array.from({length:154},(_,i)=>{
 const t=i%trades.length, worker=i%22;
 const m=Math.floor(i/22)+1;
 return {id:'synthetic-qa-'+i,name:worker===1?'SYNTHETICLONGWORKERNAME123456789':'합성검증'+worker, date:'2026-0'+m+'-02',
 siteName:worker%2?'합성현장 A':'합성현장 긴 명칭 공구 부속동 1234567890123456789',jobField:trades[t],teamLeader:'검증팀',nationality:worker%2?'한국':'베트남',
 language:'ko',safetyScore:Math.min(100,[33,44,65,65,66,74,77,82,89,94,100][t]+((i*7)%31)-15),
 safetyLevel:'중급',ocrStatus:'SUCCESS',reviewStatus:'PENDING',fullText:'합성 화면 점검',handwrittenAnswers:[{questionNumber:'2',answerText:'합성 검증'}],
 strengths:[],weakAreas:[],suggestions:[],aiInsights:'합성 검증',psiBigDataMeta:{formCode:'FORM-1',submissionCompleteness:'full',languageCode:'KO'}};
});
try{
 const context=await browser.newContext({viewport:{width:widths[0],height:810},serviceWorkers:'block',reducedMotion:'reduce',hasTouch:true});
 const page=await context.newPage();
 page.setDefaultTimeout(45000); page.setDefaultNavigationTimeout(65000);
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==root)return route.abort();
    if(url.pathname==='/api/admin/auth')return route.fulfill({json:{ok:true,authenticated:true}});
    if(url.pathname.startsWith('/api/'))return route.fulfill({status:503,body:'MOCK_OFFLINE'});
    return route.continue();
 });
 await page.goto(root,{waitUntil:'networkidle'});
 const ready=()=>page.waitForFunction(()=>document.documentElement.dataset.psiMounted==='1');
 await ready();
 await page.waitForFunction(async()=> (await indexedDB.databases()).some(db=>db.name==='PSI_Enterprise_V4'&&db.version>=2));
 await page.evaluate(data=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('PSI_Enterprise_V4');
    req.onsuccess=()=>{const db=req.result;const tx=db.transaction('worker_records','readwrite');
      for(const row of data)tx.objectStore('worker_records').add(row);
      tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error)};
    req.onerror=()=>reject(req.error);
 }),rows);
 await page.reload({waitUntil:'networkidle'}); await ready();
 const nav=async id=>{
   const w=page.viewportSize().width;
   if(w<1024){
     const bar=page.getByRole('navigation',{name:'모바일 하단 탐색'});

     if(id==='accident-bigdata')return bar.getByRole('button',{name:/증빙/}).click();
     await bar.getByRole('button',{name:'더보기'}).click();
     await page.getByRole('dialog',{name:'전체 메뉴'}).getByTestId('psi-nav-'+id).click();
   }else await page.locator('.psi-sidebar nav').getByTestId('psi-nav-'+id).click();
 };
 await nav('accident-bigdata');
 const hub=page.locator('[data-psi-hub="unified-evidence"]');
 const studio=page.locator('[data-psi-intelligence-studio]');
 const tab=n=>hub.locator('header .psi-glass-tab').nth(n).click();
 if(widths[0]<1024)await hub.locator('[role="tab"][aria-selected="true"]').filter({hasText:/제출용 증빙/}).first().waitFor();
 await tab(3);
 await studio.getByText(/4분면 매트릭스/).first().waitFor();
 const snap=async(loc,tag)=>{
   if(!prefix)return;
   await loc.first().evaluate(el=>el.scrollIntoView({block:'center'}));
   await page.waitForTimeout(250);
   await page.screenshot({path:prefix+'/'+tag+'.png'});
 };
 const audit=async(locator,label)=>{
   const flags=await locator.first().evaluate(scope=>{
     const seen=new Set();
     for(const el of scope.querySelectorAll('*')){
       if(!(el instanceof HTMLElement || el.tagName==='svg')||el.closest('[aria-hidden=true],.sr-only,svg *'))continue;
       const r=el.getBoundingClientRect(),cs=getComputedStyle(el);
       if(!r.width||!r.height||cs.position==='fixed'||cs.position==='absolute'||cs.visibility==='hidden')continue;
       // Dedicated scrollers retain wide tabular data. Their containers must still fit.
       const scroller=el.closest('[aria-label="공종별 월간 점수"],[aria-label="리포트 목록"],[aria-label="등록 근로자 명부"],[data-ocr-record-view="month-tabs"]');
       if(scroller && scroller!==el)continue;
       const bad=r.right>innerWidth+2||r.left< -2;
       const local=!scroller && !el.querySelector(':scope > [data-mobile-overflow-allow]') && el.clientWidth>0&&el.scrollWidth>el.clientWidth+3&&cs.display!=='inline';
       if(bad||local){
         const tag=el.tagName+'.'+el.getAttribute('class')?.slice(0,30);
         seen.add([bad?'out':'',tag,el.clientWidth,el.scrollWidth,cs.overflowX,el.textContent.trim().slice(0,13)].join(' '));
       }
     }return [...seen]
   });
   if(flags.length)fails.push([label,flags.slice(0,4)]);
   console.log(label,flags.length,flags.slice(0,5));
   return flags;
 };
const scope=studio.getByRole('tablist',{name:'통계 분석 축 선택'});
 const plot=studio.locator('.psi-matrix');
 const selector=plot.getByLabel('비교 공종 선택');
 const candidate=studio.getByRole('button',{name:/후보 검수/});
 const readout=plot.locator('.psi-matrix-readout');
 const setSize=async width=>{
    await page.setViewportSize({width,height:812});
    await page.waitForTimeout(360);
 };
 for(const width of widths){
    await setSize(width);
    await candidate.waitFor();
    await audit(hub,'statistics '+width);
    for(const chart of await studio.locator('.psi-fit-plot').all()){
        assert.ok(await chart.evaluate(svg=>{
            const box=svg.viewBox.baseVal;
            const text=Array.from(svg.querySelectorAll('text')).map(t=>t.getBBox());
            return text.every(t=>t.x>=-1 && t.y>=-1 && t.x+t.width<=box.width+1 && t.y+t.height<=box.height+1) &&
                !text.some((a,i)=>text.slice(i+1).some(b=>a.x+1<b.x+b.width && b.x+1<a.x+a.width && a.y+1<b.y+b.height && b.y+1<a.y+a.height));
        }),'SVG labels clipped or overlapping at '+width);
    }
    if(width===390||width===320||width===1440){
        await snap(candidate,'candidate'+width);
        await snap(plot.locator('svg'),'chart'+width);
        await snap(readout,'info'+width);
        await snap(studio.locator('.psi-distributions>div'),'card'+width);
        await snap(studio.locator('.psi-month-trend'),'month'+width);
    }
 }
 await setSize(360);
 await candidate.click();
 await studio.getByRole('region',{name:/다월 추적 후보/}).waitFor();
 for(const width of [320,360,390,768]){await setSize(width);await audit(studio,'identity review '+width)}
 await setSize(360);
 await studio.getByRole('button',{name:'검수 패널 닫기'}).click();
 const month=studio.getByLabel('분석 월 선택',{exact:true});
 await month.selectOption('0');
 await studio.getByLabel('다음 분석 월').click();
 assert.equal(await month.inputValue(),'1');
 await scope.getByRole('tab',{name:/공종별 편차/}).click();
 await selector.selectOption('0');
 await plot.locator('svg').evaluate(el=>el.scrollIntoView({block:'center'}));
 const target=plot.locator('g.cursor-pointer').first();
 const nextTitle=await target.locator('title').textContent();
 await target.locator('circle').first().dispatchEvent('click');
 if(nextTitle)assert.ok(nextTitle.startsWith(await readout.locator('strong').innerText()));
 await selector.selectOption('0');
 await plot.getByLabel('다음 비교 공종').tap();
 assert.equal(await selector.inputValue(),'1');
 await selector.selectOption({index:(await selector.locator('option').allTextContents()).findIndex(s=>s.startsWith('스마트'))});
 await audit(plot,'long trade name');
 await selector.selectOption({index:10});
 assert.ok(await readout.locator('strong').innerText());
 await plot.getByLabel('이전 비교 공종').press('Enter');
 assert.equal(await selector.inputValue(),'9');
 const more=studio.locator('.psi-trade-more');
 await more.click();
 assert.equal(await studio.locator('.psi-distributions>div:visible').count(),trades.length);
 await audit(studio,'all trades');
 await more.click();
 await page.evaluate(()=>document.documentElement.classList.add('dark'));
 await snap(plot.locator('svg'),'dark360');
 await audit(studio,'dark');
 await page.evaluate(()=>document.documentElement.classList.remove('dark'));
 const name=await readout.locator('strong').innerText();
 await readout.getByRole('button').tap();
 assert.equal(await studio.getByLabel('공종 필터',{exact:true}).inputValue(),name);
 await studio.getByText(/4. 근로자별 궤적/).waitFor();
 await audit(studio,'worker drilldown');
 await studio.getByRole('button',{name:'필터 초기화'}).click();
 for(const name of [/국적별 격차/,/현장별 종합/,/근로자별 궤적/,/전체 통합 보기/]){
    await scope.getByRole('tab',{name}).click();
    await audit(studio,'tab '+name);
 }
 await setSize(320);
 await studio.getByLabel('현장 필터',{exact:true}).selectOption({index:2});
 await audit(studio,'site filter');
 await studio.getByRole('button',{name:'필터 초기화'}).click();
 for(const [index,label] of [[1,'guidance'],[2,'reports'],[0,'cases']]){
    await tab(index);
    await hub.locator('header .psi-glass-tab[aria-selected=true]').waitFor();
    await page.waitForTimeout(900);
    for(const width of widths){await setSize(width);await audit(hub,label+' '+width)}
 }
 await setSize(360);
 await nav('accident-bigdata');
 await hub.locator('header .psi-glass-tab[aria-selected=true]').filter({hasText:/리포트/}).waitFor();
 for (const id of ['ocr-analysis','education-return','worker-management']){
    await nav(id);
    await page.waitForTimeout(1200);
    for(const width of [320,390]){await setSize(width);await audit(page.locator('main'),id+' '+width)}
    if(id==='ocr-analysis'){
        const select=page.getByLabel('기록 월 바로 선택');
        if(!await select.isVisible())await page.locator('summary').filter({hasText:'전체 기록·상세 관리'}).click();
        await select.selectOption({index:2});
        await audit(select.locator('..'),'active month');
        assert.equal(await page.locator('[data-ocr-record-view="month-tabs"] [aria-pressed="true"]').getAttribute('data-ocr-record-view'),'month-'+await select.inputValue());
    }
 }
 assert.deepEqual(fails,[]);
 console.log('PASS responsive evidence, monthly trends, matrix controls, drilldown, adjacent workspaces');
 assert.deepEqual(errors,[]);
}finally{await browser.close();server.httpServer.closeAllConnections();server.httpServer.close()}
