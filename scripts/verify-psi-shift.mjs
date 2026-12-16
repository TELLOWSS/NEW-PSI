import { preview } from 'vite';
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const out='artifacts/audit/browser/shift';
const base=process.env.PSI_UI_URL || 'http://127.0.0.1:4263/';
const server=process.env.PSI_UI_URL?null:await preview({preview:{port:4263,strictPort:true,host:'127.0.0.1'}});
const browser=await chromium.launch();
const errors=[];
try {
  await mkdir(out,{recursive:true});
  for(const role of ['field','hq']){
    const field=role==='field';
    const page=await browser.newPage({viewport:field?{width:390,height:844}:{width:1440,height:960},reducedMotion:'reduce',serviceWorkers:'block'});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(18000);
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.pathname==='/api/admin/auth')return route.fulfill({json:{ok:true,authenticated:true}});
      return url.origin===new URL(base).origin&&!url.pathname.startsWith('/api/')&&route.request().method()==='GET'?route.continue():route.abort();
    });
    await page.addInitScript(role=>{
      sessionStorage.setItem('isAdminAuthenticated','true');
      localStorage.setItem('psi_nexus_workspace_authority_v1',role);
      if(role==='hq'){
        const createdAt=new Date().toISOString();
        localStorage.setItem('psi_nexus_structural_pipeline_v1',JSON.stringify(Array.from({length:9},(_,i)=>({
          siteId:i===8?'SITE-02-GANGFORM':'SITE-01-SUBRC',caseId:'CASE'+i,locationLabel:'PRIVATE-LOCATION',
          observationNote:'PRIVATE-NOTE',assignee:'PRIVATE-PERSON',actionTitle:'PRIVATE-ACTION',auditTrail:[],
          status:i<6?'closed':'action_required',stopWorkFlag:i===8,createdAt,updatedAt:createdAt,dueDate:'2026-01-01',
          structuralNodeIndex:'09',matchedCaseCode:'QA-'+i,matchedCaseTitle:'QA'
        }))));
      }
      const svg='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="250"><rect width="600" height="250" fill="#cedfe0"/><path fill="#47767f" d="M0 200h600v50H0zM100 0h12v250h-12zM400 0h12v250h-12zM0 70h600v12H0z"/><rect x="38" y="40" width="130" height="80" rx="4" fill="#12565a"/><text x="103" y="90" font-size="24" fill="white" text-anchor="middle">A  /  2F</text></svg>';
      localStorage.setItem('psi_nexus_equipment_photo_reports_v1',JSON.stringify(['SITE-01-SUBRC','SITE-02-GANGFORM'].map((siteId,i)=>({
        siteId,siteName:i?'가상 서관':'가상 동관',submissionId:'P'+i,createdAt:'2026-12-14T00:00:00Z',updatedAt:'2026-12-14T01:00:00Z',
        equipmentLabel:i?'서관 장비':'동관 2층',equipmentType:'tower_crane',photoDataUrl:'data:image/svg+xml,'+encodeURIComponent(svg),uploadedBy:'합성 사용자',
        hqReviewNote:'위치 표지와 점검 부위를 한 장에 담아 주세요.',workActivity:'위치 표지 확인',inspectionPointSummary:'합성 사진',
        status:role==='field'?'revision_requested_hq':'submitted_to_hq',structuralNodeIndex:'09'
      }))));
    },role);
    const shot=async name=>{await page.waitForTimeout(350);await page.screenshot({path:out+'/'+name+'.png'})};
    try{
      await page.goto(base,{waitUntil:'domcontentloaded'});
      if(!field) await page.getByTestId('psi-home-ops-tab').click();
      const daily=page.locator('.psi-daily');
      await daily.waitFor();
      const button=(el,name)=>el.getByRole('button',{name,exact:true});
      const root=page.locator('.safety-nexus');
      const fits=async el=>assert.ok(await el.evaluate(node=>node.scrollWidth<=node.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth));
      if(field){
        for(const [width,height] of [[320,568],[667,375],[844,390],[390,844]]){
          await page.setViewportSize({width,height});
          await page.waitForTimeout(200);
          const tool=await button(daily,'빠른 기록').boundingBox();
          const rail=await page.getByRole('navigation',{name:'모바일 하단 탐색'}).boundingBox();
          assert.ok(tool && rail && tool.y+tool.height<=rail.y,'quick actions visible '+width);
          await fits(daily);
        }
        await shot('field');
        await button(daily,'빠른 기록').click();
        const sheet=page.getByRole('dialog',{name:'현장 빠른 기록'});
        await sheet.getByPlaceholder('동·층·구간 입력').fill('A동 2층');
        await button(sheet,'개구부 확인').click();
        await shot('capture');
        const [chooser]=await Promise.all([page.waitForEvent('filechooser'),sheet.getByRole('button',{name:/사진첩/}).click()]);
        assert.equal(chooser.isMultiple(),true);
        const fixture=await page.screenshot();
        await chooser.setFiles([1,2,3].map(i=>({name:'qa-'+i+'.png',mimeType:'image/png',buffer:fixture})));
        await sheet.getByAltText('첨부 사진 미리보기').waitFor();
        await sheet.getByRole('button',{name:'2번 사진 삭제'}).click();
        assert.equal(await sheet.locator('.shift-film img').count(),2);
        await shot('capture-multi');
        await button(sheet,'임시저장').click();
        await page.reload({waitUntil:'domcontentloaded'});
        await button(daily,'이어서 작성').waitFor();
        const nav=page.getByRole('navigation',{name:'모바일 하단 탐색'});
        await button(nav,'기록').click();
        await button(nav,'현장 빠른 기록').click();
        assert.equal(await sheet.getByPlaceholder('동·층·구간 입력').inputValue(),'A동 2층');
        await sheet.getByAltText('첨부 사진 미리보기').waitFor();
        assert.equal(await sheet.locator('.shift-film img').count(),2);
        await page.context().setOffline(true);
        await button(sheet,'미결 조치 등록').click();
        await daily.locator('.shift-receipt').waitFor();
        const records=await page.evaluate(()=>JSON.parse(localStorage.getItem('psi_nexus_structural_pipeline_v1')));
        assert.equal(records.length,1);
        assert.equal(records[0].siteId,'SITE-01-SUBRC');
        assert.equal(records[0].status,'action_required');
        assert.match(records[0].beforePhotoDataUrl,/^data:image\/jpeg/);
        assert.equal(records[0].observationPhotos.length,1);
        assert.match(records[0].observationPhotos[0].imageKey,/^eq-/);
        assert.equal(await page.evaluate(()=>sessionStorage.getItem('psi_observation_draft_v1:SITE-01-SUBRC')),null);
        await button(daily,'교대 인계').click();
        const summary=page.getByRole('dialog',{name:'업무 요약'});
        assert.doesNotMatch(await summary.innerText(),/A동|개구부|PRIVATE/);
        await shot('report');
        await button(summary,'닫기').click();
        await page.context().setOffline(false);
        await button(daily,'장비 점검').click();
        await root.locator('.psi-evidence').waitFor();
        await shot('equipment');
        await button(root,'← 오늘 업무로').click();
        await button(daily,'미결 조치 열기').click();
        await root.locator('li[tabindex="-1"][data-status="action_required"]').first().waitFor();
        const task=root.locator('li[tabindex="-1"][data-status="action_required"]').first();
        assert.doesNotMatch(await task.innerHTML(),/A동|data:image/);
        await task.getByRole('button',{name:/조치 상세 보기/}).click();
        await task.getByText('추가 사진 2번',{exact:true}).click();
        const detail=task.getByAltText('조치 전 사진 2번');
        await detail.waitFor();
        assert.equal(await detail.getAttribute('src'),records[0].beforePhotoDataUrl);
        await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
        await task.locator('.psi-private-body').waitFor({state:'detached'});
        assert.doesNotMatch(await task.innerHTML(),/A동|data:image/);
      }else{
        await shot('hq');
        assert.doesNotMatch(await daily.innerHTML(),/PRIVATE/);
        await daily.locator('.shift-filters').getByRole('button',{name:/기한 초과 2/}).click();
        assert.equal(await daily.locator('.shift-row').count(),2);
        await button(daily,'전체').click();
        await button(daily,'미결 조치 열기').click();
        const task=root.locator('li.is-stopwork-item[tabindex="-1"]');
        await task.waitFor();
        assert.match(await task.innerText(),/QA-8/);
        await button(root,'← 오늘 업무로').click();
        await daily.getByLabel('업무 현장 선택').selectOption('SITE-01-SUBRC');
        assert.doesNotMatch(await daily.innerText(),/QA-8|서관/);
        await button(daily,'현장 비교').click();
        const stats=root.locator('.psi-compare');
        await stats.waitFor();
        assert.equal(await stats.locator('summary').count(),1);
        await button(root,'← 오늘 업무로').click();
        await daily.getByLabel('업무 현장 선택').selectOption('');
        await button(daily,'사진 검토').click();
        const review=root.locator('.psi-review-desk');
        await button(review,'위치 표지 포함').click();
        const note=review.getByRole('textbox',{name:/본사 사진 검토 의견/});
        assert.equal(await note.inputValue(),'위치 표지 포함');
        await button(review,'보완 요청').click();
        await button(root,'다음 검토 사진 →').click();
        assert.equal(await note.inputValue(),'');
        await page.setViewportSize({width:390,height:844});
        await button(root,'← 오늘 업무로').click();
        await daily.waitFor();
        await fits(daily);
        await shot('hq-mobile');
      }
      console.log('Shift workflow PASS',role);
    }catch(e){console.error(errors,e.message);await shot(role+'-failure');throw e;}
    finally{await page.close();}
  }
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();
  if(server)await new Promise(r=>server.httpServer.close(r));
}
