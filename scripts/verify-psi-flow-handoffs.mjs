import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {preview} from 'vite';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:4191';
const server=await preview({preview:{host:'127.0.0.1',port:4191,strictPort:true}});
const browser=await chromium.launch({headless:true,executablePath:process.env.PSI_CHROMIUM_PATH});
try {
 for (const width of [390,1440]) {
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
  const page=await context.newPage();
  const faults=[], ops=[];
  const fixtureNote='합성 통로의 적치 자재로 이동이 어려운 상태';
  let item, photo, bytes;
  page.setDefaultTimeout(18000);
  page.on('pageerror',error=>faults.push(error.message));
  await page.route('**/*',async route=>{
   const request=route.request(), url=new URL(request.url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/api/admin/auth')return route.fulfill({json:{ok:true,authenticated:true}});
   if(url.pathname==='/__flow-photo')return route.fulfill({body:bytes,contentType:'image/jpeg'});
   if(url.pathname==='/api/admin/inspector'){
    const b=request.postDataJSON(), result={ok:true};
    ops.push(b.op);
    if(b.op==='create'){
     item={id:b.id,revision:1,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),
      document:{title:'사진 현장점검',siteName:'',location:'',workType:'',eventAt:new Date().toISOString(),notes:'',photoNotes:{},urgent:false,apiEnabled:false,photoIds:[],analyses:{},reviews:{},actions:[],ocrResults:{}}};
     result.item=item;
    } else if(b.op==='upload'){
     bytes=Buffer.from(b.base64,'base64');photo={id:b.photoId,inspection_id:item.id,sha256:createHash('sha256').update(bytes).digest('hex'),
      mime_type:'image/jpeg',byte_size:bytes.length,created_at:new Date().toISOString(),optimization_receipt:b.optimizationReceipt};result.photo=photo;
    } else if(b.op==='save'){
     assert.equal(b.expectedRevision,item.revision);item={...item,revision:item.revision+1,document:structuredClone(b.document)};result.item=item;
    } else if(b.op==='detail'){assert.equal(b.id,item.id,'open exactly the linked source inspection');Object.assign(result,{item,evidence:[photo],control:{state:'active'}});}
    else if(b.op==='photo')result.url=origin+'/__flow-photo';
    else if(['list','events','reports'].includes(b.op))result.items=[];
    else if(b.op==='usage')result.usage={projectBytes:100,uploadCeilingBytes:900000000};
    else throw Error('Unexpected inspector operation: '+b.op);
    return route.fulfill({json:result});
   }
   if(url.pathname.startsWith('/api/'))return route.fulfill({status:403,json:{ok:false}});
   return route.continue();
  });
  const goHome=async()=>{
   await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
   await page.getByRole('tab',{name:'오늘 확인할 일',exact:true}).click();
   await page.getByRole('region',{name:'오늘 현장 업무, 여기서 시작하세요'}).waitFor();
  };
  const rail=page.getByRole('region',{name:'오늘 현장 업무, 여기서 시작하세요'});
  const open=label=>rail.getByRole('button',{name:label+' 화면으로 이동',exact:true}).click();

  await goHome();
  await rail.getByText('한 줄에서, 현장 전체로.',{exact:true}).waitFor();
  assert.equal(await rail.locator('.psi-ridge-flow-symbol').count(),1);
  assert.equal(await rail.locator('.psi-ops-route-action').count(),5);
  await open('위험성평가 원문 확인');
  await page.locator('[data-psi-screen="ocr-analysis"]').waitFor();

  await goHome();await open('교육 환류');
  await page.locator('[data-psi-screen="education-return"]').waitFor();
  assert.equal(await page.getByRole('tab',{name:'3. 환류 · 서명 현황',exact:true}).getAttribute('aria-selected'),'true');

  await goHome();await open('조치·개선대장');
  await page.getByRole('heading',{name:'통합 지적 · 개선조치 대장'}).waitFor();
  assert.equal(await page.getByRole('tab',{name:/통합 지적 · 개선관제/}).getAttribute('aria-selected'),'true');

  await goHome();await open('재확인 대기');
  const priority=page.getByRole('region',{name:'우선 확인할 후속조치'});
  await priority.getByRole('heading',{name:/^재확인 대기 \d+건$/}).waitFor();
  assert.equal(await priority.getByRole('button',{name:/재확인 대기/}).getAttribute('aria-pressed'),'true');

  await goHome();await open('현장 사진점검');
  const hub=page.locator('[data-psi-hub="unified-inspection"]');
  await hub.locator('.si-quick').waitFor();
  assert.equal(await hub.getByRole('tab',{name:/현장 사진점검/}).getAttribute('aria-selected'),'true');
  const source=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=640;c.height=480;c.getContext('2d').fillRect(0,0,640,480);return c.toDataURL('image/jpeg').split(',')[1];}),'base64');
  await hub.getByLabel('현장사진 선택',{exact:true}).setInputFiles({name:'synthetic.jpg',mimeType:'image/jpeg',buffer:source});
  const note=hub.locator('#si-one-photo-note');
  await note.fill(fixtureNote);
  let warned=false;
  page.once('dialog',async dialog=>{warned=/저장하지 않은/.test(dialog.message());await dialog.dismiss();});
  await hub.getByRole('tab',{name:/통합 지적 · 개선관제/}).click();
  assert.equal(warned,true,'nested hub tab must preserve unsaved input if moving is cancelled');
  assert.equal(await note.inputValue(),fixtureNote);
  assert.equal(ops.length,0,'changing tabs must not silently upload the photo');

  await hub.locator('.si-quick-consent input').check();
  await hub.locator('.si-quick-start').click();
  const publish=hub.getByRole('button',{name:'통합 지적·개선 대장으로 발행',exact:true});
  await publish.waitFor();
  assert.equal(await publish.isDisabled(),true,'manager grade is not guessed');
  await hub.getByLabel('관리자가 확인한 위험등급',{exact:true}).selectOption('Medium');
  await publish.click();
  await hub.getByRole('heading',{name:'통합 지적 · 개선조치 대장'}).waitFor();
  const ledger=await page.evaluate(()=>JSON.parse(localStorage.getItem('psi_site_issues')||'[]'));
  assert.equal(ledger.length,1);
  assert.equal(ledger[0].riskLevel,'Medium');
  assert.equal(ledger[0].status,'검토 필요');
  assert.equal(ledger[0].linkedInspectionId,item.id);
  assert.equal(ledger[0].description,fixtureNote);
  assert.ok(ledger[0].image);
  assert.equal(ops.filter(op=>op==='upload').length,1);
  assert.equal(ops.includes('analyze-photo'),false);
  const detailCount=ops.filter(op=>op==='detail').length;
  const writesBeforeReturn=ops.filter(op=>['create','upload','save','analyze-photo'].includes(op));
  await hub.getByRole('button',{name:'연결된 원본 사진점검 열기 ↗',exact:true}).click();
  await page.waitForFunction(()=>!!document.querySelector('.si-quick'));
  await hub.getByRole('region',{name:'현재 저장 점검'}).getByText(/사진 1장/).waitFor();
  assert.equal(ops.filter(op=>op==='detail').length,detailCount+1);
  assert.deepEqual(ops.filter(op=>['create','upload','save','analyze-photo'].includes(op)),writesBeforeReturn);
  assert.deepEqual(faults,[]);
  console.log('PASS '+width+'px: five field routes, protected draft, explicit grade, and linked photo issue');
  await context.close();
 }
} finally {
 await browser.close();await new Promise(resolve=>server.httpServer.close(resolve));
}
