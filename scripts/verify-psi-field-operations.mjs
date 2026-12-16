import { preview } from 'vite';
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const out='artifacts/audit/browser/field-operations';
const base=process.env.PSI_UI_URL || 'http://127.0.0.1:4398/';
const server=process.env.PSI_UI_URL?null:await preview({preview:{port:4398,strictPort:true,host:'127.0.0.1'}});
const browser=await chromium.launch();
const errors=[];
let page;
try {
  await mkdir(out,{recursive:true});
  page=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce',serviceWorkers:'block'});
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/admin/auth')return route.fulfill({json:{ok:true,authenticated:true}});
    return url.origin===new URL(base).origin&&!url.pathname.startsWith('/api/')&&route.request().method()==='GET'?route.continue():route.abort();
  });
  await page.addInitScript(()=>{
    sessionStorage.setItem('isAdminAuthenticated','true');
    localStorage.setItem('psi_nexus_workspace_authority_v1',sessionStorage.getItem('qaField')?'field':'hq');
    localStorage.setItem('psi_nexus_ai_investigations_v1',JSON.stringify([{
      investigationId:'fake1',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),siteId:'SITE-01-SUBRC',siteName:'합성 현장',
      incidentTitle:'PRIVATE-QA',authorLabel:'PRIVATE-AUTHOR',rawSummary:'PRIVATE-TEXT',status:'ai_draft_pending_hq',matchedReferenceCode:'QA-01',
      structuralNodeIndex:'09',timeline:[],sixW:{},processAxis:'test',preventiveMeasureDraft:'PRIVATE-MEMO'
    }]));
  });
  const shot=async name=>{await page.waitForTimeout(250);await page.screenshot({path:out+'/'+name+'.png'});};
  await page.goto(base);
  await page.getByTestId('psi-home-nexus-tab').first().click();
  const root=page.locator('.safety-nexus');
  const tab=name=>root.getByRole('tab',{name}).first().click();
  await tab('3D 구체');
  const voice=root.locator('.psi-voice-fold>button');
  assert.equal(await voice.getAttribute('aria-expanded'),'false');
  await voice.click();
  assert.equal(await voice.getAttribute('aria-expanded'),'true');
  await tab('경영 BI');
  const stats=root.locator('.psi-compare');
  await stats.getByLabel('통계 기간').selectOption('0');
  for (const button of await stats.locator('button').all()) await button.click();
  await stats.locator('summary').first().click();
  const fits=async el=>assert.ok(await el.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1 && el.getBoundingClientRect().left>=-1),'horizontal overflow');
  const sizes=[[320,568],[740,360],[390,844]];
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await stats.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    await shot('stats-'+width);
    await fits(stats);
  }
  await tab('3D 구체');
  assert.equal(await voice.getAttribute('aria-expanded'),'false');
  await tab(/결재·순회/);
  await tab(/사고조사 승인/);
  const gate=root.locator('.psi-sensitive').first();
  await gate.waitFor();
  const hidden=async()=>assert.doesNotMatch(await root.innerHTML(),/PRIVATE-/);
  await hidden();
  await gate.locator('button').first().click();
  assert.match(await gate.innerText(),/PRIVATE-QA/);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await gate.locator('.psi-private-body').waitFor({state:'detached'});
  await hidden();
  await tab(/건설기계 사진 검토/);
  await root.getByText('현장 점검 사진 등록',{exact:true}).click();
  await root.getByLabel('건설기계 종류 선택').selectOption('tower_crane');
  const capture=root.locator('.psi-evidence');
  await capture.locator('.psi-checks button').first().click();
  await capture.locator('textarea').fill('합성 메모');
  const fixture={name:'qa.png',mimeType:'image/png',buffer:await page.screenshot()};
  const slots=capture.locator('.psi-part');
  const choose=async(index,method,count=1)=>{
    const before=await slots.nth(index).locator('img').count();
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),slots.nth(index).getByRole('button',{name:new RegExp(method)}).click()]);
    assert.equal(await chooser.element().getAttribute('capture'),method==='촬영'?'environment':null);
    assert.equal(chooser.isMultiple(),method==='사진첩');
    await chooser.setFiles(Array.from({length:count},(_,i)=>({...fixture,name:'qa-'+i+'.png'})));
    await slots.nth(index).locator('img').nth(before+count-1).waitFor();
  };
  await choose(1,'촬영');
  await choose(1,'사진첩',2);
  await slots.nth(1).getByRole('button',{name:'풍속계 2번 사진 삭제'}).click();
  await choose(2,'사진첩');
  for(const [width,height] of sizes){
    await page.setViewportSize({width,height});
    await capture.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    await shot('capture-'+width);
    await fits(capture);
  }
  await slots.nth(1).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
  await shot('parts');
  await page.evaluate(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k==='psi_nexus_equipment_photo_reports_v1'){
        Storage.prototype.setItem=write;
        throw new DOMException('Synthetic limit','QuotaExceededError');
      }
      return write.call(this,k,v);
    };
  });
  await capture.locator('.psi-save').click();
  await capture.locator('[role=alert]').waitFor();
  assert.equal(await capture.locator('img').count(),3);
  await capture.locator('.psi-save').click();
  await root.locator('.psi-parts button').first().click();
  await root.locator('.psi-part-zoom').waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('psi_nexus_equipment_photo_reports_v1'))[0]);
  assert.equal(saved.primaryPart,'풍속계');
  assert.equal(saved.partPhotos[0].part,'풍속계');
  assert.equal(saved.partPhotos[1].part,'인양 훅·샤클');
  assert.match(saved.partPhotos[0].imageKey,/^eq-/);
  assert.ok((await root.locator('.psi-part-zoom').getAttribute('src')).length>saved.partPhotos[0].url.length);
  assert.match(saved.partPhotos[0].url,/^data:image\/jpeg/);
  assert.equal(saved.inspectionPointSummary,'풍속계 기준 준수 · 합성 메모');
  await page.evaluate(()=>sessionStorage.setItem('qaField','true'));
  await page.reload();
  await page.getByTestId('psi-home-nexus-tab').first().click();
  await tab('3D 구체');
  assert.equal(await root.getAttribute('data-workspace-role'),'field');
  assert.equal(await voice.count(),0);
  assert.equal(await root.getByRole('tab',{name:'경영 BI'}).count(),0);
  await tab(/즉시 실행/);
  await tab(/건설기계 사용전 사진/);
  await capture.waitFor();
  assert.equal(await root.getByLabel('건설기계 점검 현장 선택').count(),0);
  await root.getByLabel('건설기계 종류 선택').selectOption('concrete_pump_car');
  await page.setViewportSize({width:360,height:800});
  const legs=slots.nth(1);
  await choose(1,'사진첩',4);
  const positions=['앞 왼쪽','앞 오른쪽','뒤 왼쪽','뒤 오른쪽'];
  await legs.getByText('0 / 4곳 · 4장',{exact:true}).waitFor();
  for(let i=0;i<4;i++)await legs.locator('select').nth(i).selectOption(positions[i%3]);
  await legs.getByText('3 / 4곳 · 4장',{exact:true}).waitFor();
  await legs.getByRole('button',{name:/4번 확대/}).click();
  const viewer=capture.getByRole('dialog',{name:'저장 전 사진 확인'});
  await viewer.getByLabel('확대 사진 위치').selectOption(positions[3]);
  await viewer.getByRole('button',{name:'닫기'}).click();
  const last=legs.getByRole('button',{name:/뒤 오른쪽/});
  await last.click();
  await choose(1,'촬영');
  await last.click();
  await legs.getByText('4 / 4곳 · 5장',{exact:true}).waitFor();
  await legs.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
  await shot('outriggers');
  const footer=await legs.locator('.psi-part-actions').boundingBox();
  const film=await legs.locator('.psi-film').boundingBox();
  assert.ok(footer&&film&&footer.y>=film.y+film.height-1,'Camera controls must not cover a photo');
  await legs.getByRole('button',{name:/5번 확대/}).click();
  await viewer.getByRole('button',{name:'닫기'}).click();
  await fits(capture);
  await capture.locator('.psi-save').click();
  await capture.locator('[role=alert]').waitFor();
  await capture.getByText('모두 담기').click();
  await capture.getByText('선택 해제').click();
  assert.equal(await capture.locator('[aria-pressed=true]').count(),0);
  await capture.locator('.psi-checks button').last().click();
  await capture.locator('.psi-save').click();
  await root.getByText(/기기에 저장했습니다/).first().waitFor();
  await fits(capture);
  const pump=await page.evaluate(()=>JSON.parse(localStorage.getItem('psi_nexus_equipment_photo_reports_v1'))[0]);
  assert.deepEqual([pump.primaryPosition,...pump.partPhotos.map(p=>p.position)],[...positions,positions[3]]);
  await page.evaluate(()=>sessionStorage.removeItem('qaField'));
  await page.reload();
  await page.getByTestId('psi-home-nexus-tab').first().click();
  await tab(/결재·순회/);
  await tab(/건설기계 사진 검토/);
  const gallery=root.locator('.psi-parts').filter({hasText:'아웃트리거 위치 기록'});
  await gallery.getByRole('button',{name:/05 .*뒤 오른쪽/}).click();
  await gallery.locator('.psi-part-zoom').waitFor();
  assert.equal(await gallery.locator('button[aria-pressed=true]').count(),1);
  await fits(gallery);
  await root.getByRole('textbox',{name:/본사 사진 검토 의견/}).fill('근접 사진 추가');
  await root.getByRole('button',{name:'보완 요청',exact:true}).click();
  await root.getByText(/보완 요청을 이 기기에 저장했습니다/).first().waitFor();
  await page.evaluate(()=>sessionStorage.setItem('qaField','true'));
  await page.reload();
  await page.getByTestId('psi-home-nexus-tab').first().click();
  await tab(/즉시 실행/);
  await tab(/건설기계 사용전 사진/);
  const update=root.locator('.nexus-equip-field-resubmit');
  await update.getByRole('textbox').fill('앞 왼쪽 근접 사진을 추가했습니다.');
  await update.getByRole('button',{name:'사진 추가',exact:true}).click();
  const extra=update.locator('.psi-part').nth(1);
  await extra.getByRole('button',{name:/앞 왼쪽/}).click();
  await extra.locator('input[type=file]').setInputFiles([fixture,fixture]);
  await extra.getByText('1 / 4곳 · 2장',{exact:true}).waitFor();
  await update.getByRole('button',{name:'기존 사진 교체'}).click();
  await update.getByRole('button',{name:'사진 추가',exact:true}).click();
  await fits(update);
  await update.locator('.psi-save').click();
  await root.getByText(/보완 사진을 이 기기에 저장했습니다/).first().waitFor();
  const revised=await page.evaluate(()=>JSON.parse(localStorage.getItem('psi_nexus_equipment_photo_reports_v1'))[0]);
  assert.equal(revised.photoDataUrl,pump.photoDataUrl);
  assert.deepEqual(revised.partPhotos.slice(0,4),pump.partPhotos);
  assert.deepEqual(revised.partPhotos.slice(4).map(p=>p.position),[positions[0],positions[0]]);
  assert.deepEqual(errors,[]);
  console.log('Field operations PASS');
}catch(e){
  console.log(errors);
  await page?.screenshot({path:out+'/failure.png'});
  throw e;
}finally{
  await browser.close();
  if(server)await new Promise(r=>server.httpServer.close(r));
}
