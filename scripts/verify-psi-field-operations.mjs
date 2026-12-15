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
  const choose=async(index,method)=>{
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),slots.nth(index).getByRole('button',{name:new RegExp(method)}).click()]);
    assert.equal(await chooser.element().getAttribute('capture'),method==='촬영'?'environment':null);
    await chooser.setFiles(fixture);
    await slots.nth(index).locator('img').waitFor();
  };
  await choose(1,'촬영');
  await choose(1,'사진첩');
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
  assert.equal(await capture.locator('img').count(),2);
  await capture.locator('.psi-save').click();
  await root.locator('.psi-parts button').first().click();
  await root.locator('.psi-part-zoom').waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('psi_nexus_equipment_photo_reports_v1'))[0]);
  assert.equal(saved.primaryPart,'풍속계');
  assert.equal(saved.partPhotos[0].part,'인양 훅·샤클');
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
  await choose(0,'사진첩');
  await capture.locator('.psi-save').click();
  await capture.locator('[role=alert]').waitFor();
  await capture.getByText('모두 담기').click();
  await capture.getByText('선택 해제').click();
  assert.equal(await capture.locator('[aria-pressed=true]').count(),0);
  await capture.locator('.psi-checks button').last().click();
  await capture.locator('.psi-save').click();
  await root.getByText(/기기에 저장했습니다/).first().waitFor();
  await fits(capture);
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
