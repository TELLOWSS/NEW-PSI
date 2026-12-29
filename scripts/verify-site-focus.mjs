import {preview} from 'vite';
import {chromium} from 'playwright';
import {strict as assert} from 'node:assert';
import {mkdir} from 'node:fs/promises';

const out='artifacts/audit/browser/site-focus/';
await mkdir(out,{recursive:true});
const url=process.env.PSI_UI_URL||'http://127.0.0.1:4267/';
const server=process.env.PSI_UI_URL?null:await preview({preview:{host:'127.0.0.1',port:4267,strictPort:true}});
const browser=await chromium.launch();
const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
const errors=[];
page.on('pageerror',err=>{errors.push(err.message);console.log(err.message)});
page.setDefaultTimeout(12500);
const shot=async name=>{await page.waitForTimeout(360);await page.screenshot({path:out+name+'.png'})};
const button=(root,name)=>root.getByRole('button',{name,exact:true});
const sheet=page.locator('.sf-dialog[open]');
try{
  await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.pathname==='/api/admin/auth')return r.fulfill({json:{ok:true,authenticated:true}});
    return u.origin===new URL(url).origin&&!u.pathname.startsWith('/api/')&&r.request().method()==='GET'?r.continue():r.abort();
  });
  await page.addInitScript(()=>{
    sessionStorage.setItem('isAdminAuthenticated','true');
    if(localStorage.getItem('psi_nexus_workspace_authority_v1'))return;
    localStorage.setItem('psi_nexus_workspace_authority_v1','field');
    const createdAt='2026-10-01T10:00:00Z';
    localStorage.setItem('psi_nexus_structural_pipeline_v1',JSON.stringify([0,1,2].map(i=>({
      caseId:'C'+i,siteId:i===2?'SITE-02-GANGFORM':'SITE-01-SUBRC',locationLabel:'합성 위치',observationNote:'합성 내용',
      actionTitle:'합성 조치',matchedCaseCode:i===2?'OUTSIDE':'점검 0'+(i+1),assignee:'합성 담당자',matchedCaseTitle:'가상',
      stopWorkFlag:i===0,status:i===1?'recheck_pending':'action_required',createdAt,updatedAt:createdAt,
      zoneAxis:'substructure_rc',processAxis:'gangform',hazardEquipmentAxis:i?'opening_edge':'tower_crane_rigging',
      structuralNodeIndex:'03',cycleNodeIndex:'01',moduleNodeIndex:'01',dueDate:i===1?'2099-01-01':'2026-01-01'
    }))));
  });
  await page.goto(url);
  const daily=page.locator('.psi-daily');
  await button(daily,'집중항목 설정').click();
  const items=sheet.locator('.sf-edit button');
  for (const i of [0,1,2]) await items.nth(i).click();
  assert(await items.nth(3).isDisabled());
  const order=sheet.locator('.sf-order button');
  await order.nth(1).click();
  assert.match(await order.first().innerText(),/개구부/);
  await order.nth(1).click();
  await shot('settings');
  await sheet.locator('footer button').click();
  await daily.locator('.sf-pins').waitFor();
  await page.reload();
  await daily.locator('.sf-pins').waitFor();
  assert(!/OUTSIDE|합성 담당자/.test(await daily.innerHTML()));
  assert.match(await daily.locator('.sf-warn').innerText(),/작업중지 1 · 기한 초과 1/);
  for (const [width,height] of [[320,568],[390,844]]) {
    await page.setViewportSize({width,height});
    await shot(width===390?'today':'today-small');
    const tools=daily.locator('.shift-tools > button');
    assert.equal(await tools.count(),3);
    assert(await tools.evaluateAll(buttons=>buttons.every(b=>{
      const r=b.getBoundingClientRect();
      return r.left>=0&&r.right<=innerWidth&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    })),width+' quick actions covered');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await daily.locator('[data-topic=opening]').click();
  assert.equal(await sheet.locator('.sf-row').count(),1);
  assert.match(await sheet.innerText(),/점검 02/);
  assert(!/합성 담당자/.test(await sheet.innerHTML()));
  await shot('queue');
  await sheet.locator('.sf-row>button').click();
  await page.locator('li[tabindex="-1"][data-status="recheck_pending"]').waitFor();
  await button(page,'← 오늘 업무로').click();
  await daily.locator('[data-topic=opening][aria-current=true]').waitFor();
  await daily.locator('.sf-warn').click();
  assert.equal(await sheet.locator('.sf-row').count(),1);
  await page.keyboard.press('Escape');
  await sheet.waitFor({state:'detached'});
  const nav=page.getByRole('navigation',{name:'모바일 하단 탐색'});
  await button(nav,'기록').click();
  await button(page.getByRole('dialog'),'월간 위험성평가 · 원본 검증').waitFor();
  await page.keyboard.press('Escape');
  await page.getByTestId('psi-home-nexus-tab').click();
  await page.locator('.nexus-stage .sf-pins').waitFor();
  await shot('sphere');
  await page.locator('.nexus-show-tools summary').click();
  await page.locator('[data-nexus-pure-orb-trigger]').click();
  const pure=page.locator('.sf-pure');
  await pure.locator('.sf-pins').waitFor();
  for(const [width,height] of [[390,844],[320,568],[1440,900]]){
    await page.setViewportSize({width,height});
    await shot('orb-'+width);
    const blocked=await pure.locator('button').evaluateAll(buttons=>buttons.filter(b=>{
      const r=b.getBoundingClientRect();
      return r.left<0||r.right>innerWidth||!b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }).map(b=>b.innerText));
    assert.deepEqual(blocked,[],String(width)+' covered buttons '+blocked.join());
  }
  await pure.locator('[data-topic=gangform]').click();
  assert.equal(await sheet.locator('.sf-row').count(),2);
  await shot('jobs');
  for(const index of [1,2]){
    await sheet.locator('.sf-filter button').nth(index).click();
    assert.equal(await sheet.locator('.sf-row').count(),1);
    assert.match(await sheet.locator('.sf-row').innerText(),/점검 01/);
  }
  await page.keyboard.press('Escape');
  await sheet.waitFor({state:'detached'});
  await pure.locator('[data-topic=gangform][aria-current=true]').waitFor();
  await pure.locator('[data-topic=opening]').click();
  await sheet.locator('.sf-row>button').click();
  await page.locator('li[tabindex="-1"][data-status="recheck_pending"]').waitFor();
  await button(page,'← 구체로 돌아가기').click();
  await pure.locator('[data-topic=opening][aria-current=true]').waitFor();
  await page.evaluate(()=>localStorage.setItem('psi_nexus_workspace_authority_v1','hq'));
  await page.reload();
  await page.locator('.sf-command').getByText('현장 비교 ›').click();
  await shot('hq');
  assert.match(await sheet.innerText(),/갱폼 작업 · 개구부·단부 · 장비 점검/);
  await sheet.locator('[data-filter=unset]').click();
  assert.equal(await sheet.locator('.sf-row').count(),2);
  await sheet.locator('[data-filter=alert]').click();
  assert.equal(await sheet.locator('.sf-row').count(),2);
  await sheet.getByRole('searchbox').fill('갱폼 작업');
  assert.equal(await sheet.locator('.sf-row').count(),1);
  await page.setViewportSize({width:390,height:844});
  await shot('hq-mobile');
  assert.equal(await sheet.getByRole('searchbox').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
  assert(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await sheet.locator('.sf-row').first().click();
  await page.locator('.nexus-stage .sf-pins').waitFor();
  assert.equal(await button(page,'집중항목 설정').count(),0);
  assert.deepEqual(errors,[]);
  console.log('site focus PASS');
} catch(e){await shot('failure');throw e}
finally{await browser.close();await server?.httpServer.close()}
