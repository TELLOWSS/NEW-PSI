import { preview } from 'vite';
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const out='artifacts/audit/browser/psi-day';
const base=process.env.PSI_UI_URL || 'http://127.0.0.1:4236/';
const server=process.env.PSI_UI_URL?null:await preview({preview:{port:4236,strictPort:true,host:'127.0.0.1'}});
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
      await page.goto(base);
      if(!field) await page.getByTestId('psi-home-ops-tab').click();
      const daily=page.locator('.psi-daily');
      await daily.waitFor();
      if(field){
        assert.doesNotMatch(await daily.innerText(),/서관/);
        assert.match(await daily.innerText(),/동관 2층/);
        await shot('today');
        const rail=page.getByRole('navigation',{name:'모바일 하단 탐색'});
        for (const [width,height] of [[320,568],[667,375],[844,390],[390,844]]) {
          await page.setViewportSize({width,height});
          await shot('today-'+width);
          const action=await daily.locator('.psi-day-focus button').boundingBox();
          const dock=await rail.boundingBox();
          assert.ok(action && dock && action.y>=0 && action.y+action.height<=dock.y, 'First action obscured at '+width);
          assert.ok(await daily.evaluate(el=>el.scrollWidth<=el.clientWidth && document.documentElement.scrollWidth<=innerWidth));
        }
        await rail.getByRole('button',{name:'기록',exact:true}).click();
        await page.getByRole('dialog').getByText('위험성평가 기록지 촬영').waitFor();
        await shot('record');
        await page.keyboard.press('Escape');
        await rail.getByRole('button',{name:'내 업무'}).click();
        await page.getByRole('dialog').getByRole('button',{name:'교육자료',exact:true}).waitFor();
        await page.keyboard.press('Escape');
      }
      await daily.locator('.psi-day-focus button').click();
      const review=page.locator('.psi-review-desk');
      await review.waitFor();
      assert.equal(await review.locator('.psi-review-queue button').count(),field?1:2);
      await review.locator('article').evaluate(el=>el.scrollIntoView({block:'center'}));
      await shot(role+'-review');
      if(!field) {
        await review.getByRole('button',{name:/서관 장비/}).first().click();
        assert.match(await review.locator('article').innerText(),/서관 장비/);
        await page.locator('.psi-review-site select').selectOption('SITE-02-GANGFORM');
        assert.equal(await review.locator('.psi-review-queue button').count(),1);
        await page.getByRole('button',{name:/대기 사진 일괄 적합 확인 .*1건/}).waitFor();
        await review.getByRole('button',{name:'보완 요청',exact:true}).click();
        await page.getByText(/보완할 위치와 필요한 사진 구도/).waitFor();
        await review.getByRole('textbox',{name:/본사 사진 검토 의견/}).fill('표지와 위치 확인');
        await review.getByRole('button',{name:'보완 요청',exact:true}).click();
        await page.getByText(/보완 요청을 이 기기에 저장했습니다/).waitFor();
        const statuses=await page.evaluate(()=>JSON.parse(localStorage.getItem('psi_nexus_equipment_photo_reports_v1')).map(x=>x.status));
        assert.deepEqual(statuses,['submitted_to_hq','revision_requested_hq']);
      }else{
        assert.doesNotMatch(await review.innerText(),/서관/);
        const form=review.locator('.nexus-equip-field-resubmit');
        await form.getByRole('textbox').fill('위치 표지와 점검 부위를 함께 촬영했습니다.');
        await form.locator('input[type=file]').setInputFiles({name:'new.png',mimeType:'image/png',buffer:await review.locator('article img').first().screenshot()});
        await form.getByAltText('보완 사진 미리보기').waitFor();
        await form.evaluate(el=>el.scrollIntoView({block:'center'}));
        await shot('supplement');
        await form.getByRole('button',{name:/보완 사진 저장/}).click();
        await page.getByText(/보완 사진을 이 기기에 저장했습니다/).waitFor();
        await review.locator('summary').click();
        await review.getByAltText('보완 전 사진').waitFor();
        await page.getByTestId('psi-home-ops-tab').click();
        await daily.getByText('퓨어오브 열기').click();
        await page.locator('.orb-brand svg path').first().waitFor({state:'attached'});
        await page.waitForTimeout(1400);
        await shot('orb');
      }
    } catch(e){ await shot(role+'-failure');throw e }
    finally {await page.close()}
  }
  assert.deepEqual(errors,[]);
  console.log('PASS daily scope, capture choices, review detail and Pure Orb launch');
}finally{await browser.close();if(server)await server.close()}
