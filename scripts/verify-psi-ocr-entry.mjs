import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:4248';
const server = await preview({preview:{host:'127.0.0.1',port:4248,strictPort:true}});
const browser = await chromium.launch({headless:true});
try {
  for (const width of [390,1440]) {
    const mobile=width<600;
    const page=await browser.newPage({viewport:{width,height:820},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
    const errors=[], writes=[];
    page.setDefaultTimeout(18000);
    await page.addInitScript(() => sessionStorage.setItem('isAdminAuthenticated','true'));
    page.on('pageerror', error=>errors.push(error.message));
    await page.route('**/*',route=>{
      const request=route.request(), path=new URL(request.url());
      if(path.origin!==origin) return route.abort();
      if(path.pathname==='/qa-seed')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local synthetic fixture</title>'});
      if(path.pathname==='/api/admin/auth')return route.fulfill({json:{ok:true,authenticated:true}});
      if(path.pathname.startsWith('/api/')){
        if (/ocr|storage|gemini|openai|sms|publish/i.test(path.pathname) && request.method()!=='GET') writes.push(path.pathname);
        return route.fulfill({status:403,json:{ok:false}});
      }
      return route.continue();
    });
    await page.goto(origin+'/qa-seed');
    await page.evaluate(async()=>{
      const date=(days)=>new Date(Date.now()-days*86_400_000).toISOString().slice(0,10);
      await new Promise((resolve,reject)=>{
        const open=indexedDB.open('PSI_Enterprise_V4',2);
        open.onerror=()=>reject(open.error);
        open.onupgradeneeded=()=>{
          open.result.createObjectStore('worker_records',{keyPath:'id'});
          open.result.createObjectStore('safety_checks',{keyPath:'id'});
        };
        open.onsuccess=()=>{
          const db=open.result,tx=db.transaction('worker_records','readwrite'),store=tx.objectStore('worker_records');
          tx.oncomplete=()=>{db.close();resolve();};
          tx.onerror=()=>reject(tx.error);
          const rows=[
            ['now','합성 최근 철근','철근',date(1),{reviewStatus:'PENDING'}],
            ['old','합성 이전 철근','철근',date(24),{reviewStatus:'PENDING'}],
            ['other','합성 최근 다른공종','형틀',date(2),{reviewStatus:'PENDING'}],
            ['critical','합성 우선 철근','철근',date(1),{reviewStatus:'PENDING',selfAssessedRiskLevel:'상'}],
            ['done','합성 완료 철근','철근',date(3),{reviewStatus:'APPROVED'}],
          ];
          for(const [id,name,jobField,date,metadata] of rows)store.put({id:'SYNTH-ENTRY-'+id,name,jobField,date,filename:'synthetic-entry.png',nationality:'대한민국',safetyScore:87,safetyLevel:'고급',handwrittenAnswers:[],...metadata});
        };
      });
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const ops=page.getByTestId('psi-home-ops-tab');
    await ops.click();
    const board=page.locator('.psi-ops-dashboard');
    const job=board.getByRole('combobox',{name:/^공종/}),period=board.getByRole('combobox',{name:/^기간/});
    await job.locator('option[value="철근"]').waitFor({state:'attached'});
    await job.selectOption('철근');
    await period.selectOption('7');
    const review=board.locator('.psi-ops-quick-grid').getByRole('button',{name:/관리자 확인/});
    assert.match(await review.innerText(),/1건 대기/);
    const shortcut=board.getByRole('button',{name:'검토 대기 1건',exact:true});
    assert.ok((await shortcut.boundingBox()).height>=44);
    await shortcut.click();
    const queue=page.locator('#ocr-board-review');
    await queue.getByRole('heading',{name:'관리자 검토 대기 1건'}).waitFor();
    assert.match(await queue.innerText(),/최근 7일 · 철근/);
    assert.match(await queue.innerText(),/합성 최근 철근/);
    assert.doesNotMatch(await queue.innerText(),/합성 이전 철근|합성 최근 다른공종|합성 우선 철근|합성 완료 철근/);
    await queue.getByRole('button',{name:/합성 최근 철근/}).click();
    const detail=page.getByRole('dialog',{name:/근로자 보호 판단/});
    await detail.waitFor({state:'visible'});
    await detail.getByRole('button',{name:'상세창 닫기',exact:true}).click();
    await detail.waitFor({state:'hidden'});
    const back=page.getByRole('button',{name:/돌아가기 · 위험관리 홈/});
    await back.click();
    assert.equal(await job.inputValue(),'철근');
    assert.equal(await period.inputValue(),'7');
    const newRecord=board.locator('.psi-ops-primary-action');
    let chooserOpened=false;
    page.once('filechooser',()=>{chooserOpened=true;});
    await newRecord.click();
    const capture=page.locator('#new-ocr-capture-section');
    await capture.getByRole('heading',{name:'신규 기록 분석'}).waitFor();
    assert.equal(chooserOpened,false);
    const jpeg=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=640;c.height=480;
      c.getContext('2d').fillRect(0,0,640,480);return c.toDataURL('image/jpeg').split(',')[1];
    });
    await capture.locator('input[type="file"]').first().setInputFiles({name:'synthetic-entry.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')});
    const filename=capture.getByText('synthetic-entry.jpg',{exact:true});
    await filename.waitFor();
    page.once('dialog',d=>d.dismiss());
    await back.click();
    await filename.waitFor();
    page.once('dialog',d=>d.accept());
    await back.click();
    await board.waitFor();
    assert.equal(await period.inputValue(),'7');
    assert.deepEqual(writes,[]);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(`PASS ${width}px: exact filtered queue, scoped return, capture entry without file chooser, cancel keeps draft`);
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.httpServer.close(resolve));
}
