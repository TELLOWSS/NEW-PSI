import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:960}});
  await page.addInitScript(()=>sessionStorage.setItem('isAdminAuthenticated','true'));
  await page.route('**/api/admin/auth',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,authenticated:true})}));
  await page.goto(process.env.PSI_UI_URL || 'http://127.0.0.1:4187/',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'안전지능 연결 보기 · 시제품'}).waitFor();
  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('PSI_Enterprise_V4');
    request.onsuccess=()=>{
      const db=request.result;
      const transaction=db.transaction('worker_records','readwrite');
      transaction.objectStore('worker_records').put({id:'synthetic-trade',name:'가상 작업자',date:'2020-01-01',jobField:'가상 공종',nationality:'한국',handwrittenAnswers:[],safetyScore:50});
      transaction.oncomplete=()=>{db.close();resolve();};
      transaction.onerror=()=>reject(transaction.error);
    };
    request.onerror=()=>reject(request.error);
  }));
  await page.reload({waitUntil:'domcontentloaded'});
  const trade=page.locator('.psi-ops-toolbar .psi-ops-filter select').nth(1);
  await trade.locator('option',{hasText:'가상 공종'}).waitFor({state:'attached'});
  await trade.selectOption({label:'가상 공종'});
  await page.locator('.psi-ops-toolbar .psi-ops-filter select').first().selectOption('all');
  const entry=page.getByRole('button',{name:'안전지능 연결 보기 · 시제품'});
  await page.waitForFunction(()=>{const el=document.getElementById('psi-main-content');return el.scrollHeight-el.clientHeight>200;});
  await page.locator('#psi-main-content').evaluate(el=>el.scrollTo({top:180,behavior:'instant'}));
  await page.waitForFunction(()=>document.getElementById('psi-main-content').scrollTop>0);
  await entry.evaluate(button=>button.addEventListener('click',()=>{window.__savedDashboardScroll=document.getElementById('psi-main-content').scrollTop;},{capture:true,once:true}));
  await entry.click();
  await page.getByRole('main',{name:'PSI 안전지능 네트워크'}).waitFor();
  assert.equal(await page.getByRole('region',{name:'우선 확인할 후속조치'}).count(),1);
  assert.equal(await page.getByRole('combobox',{name:'공종 선택'}).inputValue(),'가상 공종');
  assert.equal(await page.getByRole('combobox',{name:'작성 월 선택'}).inputValue(),'');
  await page.getByRole('combobox',{name:'작성 월 선택'}).selectOption('2020-01');
  await page.getByRole('button',{name:'간결한 보기',exact:true}).click();
  await page.getByRole('region',{name:'교육·현장 확인 근거'}).getByRole('button',{name:'교육 전달 기록 0회'}).click();
  await page.getByRole('button',{name:'관제센터 ↗',exact:true}).click();
  assert.equal(await page.locator('.psi-ops-toolbar .psi-ops-filter select').nth(1).inputValue(),'가상 공종');
  assert.equal(await page.locator('.psi-ops-toolbar .psi-ops-filter select').first().inputValue(),'all');
  console.log('Scroll evidence',await page.evaluate(()=>({actual:document.getElementById('psi-main-content').scrollTop,expected:window.__savedDashboardScroll})));
  await page.waitForFunction(()=>Math.abs(document.getElementById('psi-main-content').scrollTop-window.__savedDashboardScroll)<2);
  await page.getByRole('button',{name:'안전지능 연결 보기 · 시제품'}).click();
  assert.equal(await page.getByRole('combobox',{name:'작성 월 선택'}).inputValue(),'2020-01');
  assert.equal(await page.getByRole('button',{name:'입체 보기',exact:true}).count(),1);
  assert.equal(await page.getByRole('region',{name:'교육·현장 확인 근거'}).getByRole('button',{name:'교육 전달 기록 0회'}).getAttribute('aria-pressed'),'true');
  console.log('PASS: 현황판 공종·기간 복귀 및 Nexus 작성월·2D 선택 복원');
} finally { await browser.close(); }
