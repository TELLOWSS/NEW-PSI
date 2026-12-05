import { preview } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PSI_RIDGE_PATH } from '../lib/brand/ridgeline.mjs';

const config=JSON.parse(await readFile('vercel.json','utf8'));
const headers=Object.fromEntries(config.headers.find(row=>row.source==='/(.*)').headers.map(row=>[row.key,row.value]));
const local=process.env.PSI_BRAND_BASE ? null : await preview({preview:{host:'127.0.0.1',port:3097,strictPort:true,headers}});
const base=process.env.PSI_BRAND_BASE || 'http://127.0.0.1:3097';
const origin=new URL(base).origin;
const browser=await chromium.launch({headless:true,executablePath:process.env.PSI_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
 for(const width of [320,390,1440]){
    const page=await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
    const faults=[],requestedApi=[];
    page.on('pageerror',e=>faults.push(e.message));
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!==origin)return r.abort();
      if(u.pathname.startsWith('/api/')){requestedApi.push(u.pathname);return r.abort();}
      return r.continue();
    });
    const start=await page.goto(origin+'/psi');
    assert.equal(start.status(),200);
    await page.getByRole('heading',{name:/한 줄에서,.*현장 전체로/}).waitFor();
    await page.getByRole('link',{name:'한 현장의 한 달 체험하기'}).click();
    for (const name of ['이 기록을 관리자에게 넘겨보기','확인하고 조치 단계로','조치 기록을 교육으로 연결','다음 점검으로 넘겨보기']){
      await page.getByRole('button',{name,exact:true}).click();
    }
    await page.getByRole('button',{name:'같은 위험 반복 예시'}).click();
    assert.match(await page.locator('#ledgerStatus').innerText(),/반복 확인/);
    await page.getByRole('button',{name:'제거 확인 예시'}).click();
    assert.match(await page.locator('#ledgerStatus').innerText(),/제거 확인/);
    await page.getByRole('button',{name:'처음부터 다시 보기'}).click();
    assert.match(await page.locator('#ledgerStatus').innerText(),/기록 전/);
    assert.equal(await page.locator('video').getAttribute('autoplay'),null);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    assert.deepEqual(requestedApi,[]);
    assert.deepEqual(faults,[]);
    await page.close();
    console.log('[PSI brand] PASS walkthrough '+width+'px');
 }
 const page=await browser.newPage({viewport:{width:390,height:850}});
 await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin)return r.abort();
   if(u.pathname==='/api/admin/auth')return r.fulfill({json:{ok:true,authenticated:false}});
   if(u.pathname.startsWith('/api/'))return r.fulfill({status:401,json:{ok:false}});
   return r.continue();
 });
 for (const [pathname,target] of [['/','a[href="/psi"]'],['/product','.ip-brand-symbol'],['/camera','.field-camera-brand-mark'],['/field-local/','.psi-field-entry-mark']]){
   await page.goto(origin+pathname,{waitUntil:'domcontentloaded'});
   await page.locator(target).first().waitFor({state:'visible',timeout:30000});
   const expected=page.locator(`svg path[d="${PSI_RIDGE_PATH}"]`);
   assert.ok(await expected.count()>0,pathname+' is missing approved logo');
 }
 for (const [file,type] of [['/brand/favicon.svg',/image\/svg/],['/brand/manifest.webmanifest',/json/],['/brand/icon-192.png',/image\/png/],['/brand/intro.mp4',/video\/mp4/],['/brand/report-cover-a4.pdf',/application\/pdf/]]){
   const response=await page.request.get(origin+file);
   assert.equal(response.status(),200,file);
   assert.match(response.headers()['content-type'],type,file);
 }
 console.log('[PSI brand] PASS entry points, icon manifest and motion files');
}finally{
 await browser.close();
 if(local)await new Promise(r=>local.httpServer.close(r));
}
