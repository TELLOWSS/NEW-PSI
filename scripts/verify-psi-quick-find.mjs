import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:4246';
const server = await preview({preview: {host:'127.0.0.1', port:4246, strictPort:true}});
const browser = await chromium.launch({headless:true});
try {
  for (const width of [320,390,1440]) {
    const mobile = width < 600;
    const page = await browser.newPage({viewport:{width,height:760}, isMobile:mobile, hasTouch:mobile, reducedMotion:'reduce'});
    const errors = [], calls = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(14000);
    await page.addInitScript(() => sessionStorage.setItem('isAdminAuthenticated','true'));
    await page.route('**/*', async route => {
      const request=route.request(), url=new URL(request.url());
      if(url.origin!==origin) return route.abort();
      if(url.pathname==='/api/admin/auth') return route.fulfill({json:{ok:true,authenticated:true}});
      if(url.pathname==='/api/admin/inspector') {
        const op=request.postDataJSON()?.op;
        calls.push(op);
        return route.fulfill({json:{ok:true,items:[],rows:[],inspectionCount:0,usage:{projectBytes:0,uploadCeilingBytes:900000000}}});
      }
      if(url.pathname.startsWith('/api/'))return route.fulfill({status:403,json:{ok:false}});
      return route.continue();
    });

    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const trigger=page.getByRole('button',{name:'빠른 찾기 열기'});
    const dialog=page.getByRole('dialog',{name:'빠른 찾기',exact:true});
    const input=dialog.getByRole('searchbox');
    const find=name=>dialog.getByRole('option',{name});
    const active=()=>page.evaluate(()=>document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim());
    const selected=async name=>assert.equal(await page.getByRole('tab',{name}).getAttribute('aria-selected'),'true');
    const open=async()=>{await trigger.click();await dialog.waitFor();};
    await open();
    assert.equal(await find(/현장 사진점검/).count(),1);
    assert.equal(await dialog.getByRole('option').count(),6);
    if(mobile) assert.equal(await active(),'닫기');
    else assert.equal(await active(),'빠른 찾기 검색어 입력');
    assert.equal(await dialog.evaluate(el=>el.getBoundingClientRect().right<=innerWidth),true);
    assert.ok((await find(/현장 사진점검/).boundingBox()).height>=44);
    await input.fill('원문');
    assert.match(await dialog.getByRole('option').first().innerText(),/기록지 원본 대조/);
    await input.fill('오프라인');
    await dialog.getByRole('option').first().click();
    await page.locator('#si-local-inspection[open]').getByRole('heading',{name:'사진과 점검 내용을 이 기기에 보관'}).waitFor();
    await page.locator('#si-local-inspection > summary').click();
    await open();
    await input.fill('없는 검색어 12345');
    await dialog.getByText(/찾는 업무가 없어요/).waitFor();
    await dialog.getByRole('button',{name:'검색어 지우기'}).click();
    assert.equal(await input.inputValue(),'');
    await input.fill('사 진 점 검');
    if (!mobile) {
      await input.press('ArrowDown');
      assert.equal(await find(/현장 사진점검/).getAttribute('aria-selected'),'true');
      await input.press('Enter');
    } else await find(/현장 사진점검/).tap();
    await dialog.waitFor({state:'hidden'});
    const hub=page.locator('[data-psi-hub="unified-inspection"]');
    await hub.locator('.si-quick').waitFor();
    const note=hub.locator('#si-one-photo-note');
    const photo=await page.evaluate(()=>{
      const c=document.createElement('canvas'); c.width=640;c.height=480;
      c.getContext('2d').fillRect(0,0,640,480);return c.toDataURL('image/jpeg').split(',')[1];
    });
    await hub.getByLabel('현장사진 선택',{exact:true}).setInputFiles({name:'synthetic.jpg',mimeType:'image/jpeg',buffer:Buffer.from(photo,'base64')});
    await note.fill('합성 초안');
    await open();
    await input.fill('조치 대장');
    page.once('dialog',d=>d.dismiss());
    await find(/조치·개선대장/).click();
    await dialog.getByText(/이동하지 않았어요/).waitFor();
    assert.equal(await note.inputValue(),'합성 초안');
    page.once('dialog',d=>d.accept());
    await find(/조치·개선대장/).click();
    await dialog.waitFor({state:'hidden'});
    await selected(/통합 지적 · 개선관제/);
    await page.getByRole('button',{name:/이전 탭으로 돌아가기/}).click();
    await hub.locator('.si-quick').waitFor();

    await open();
    await input.fill('ＱＲ');
    await find(/QR 전파교육/).first().click();
    await selected(/QR · 다국어 전파/);
    await open();
    await input.fill('서명 확인');
    await find(/교육 서명 확인/).first().click();
    await selected(/환류 · 서명 현황/);
    await page.getByRole('button',{name:/이전 탭으로 돌아가기/}).click();
    await selected(/QR · 다국어 전파/);

    await open();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    const focused = await active();
    assert.equal(focused,'빠른 찾기 열기');
    assert.ok(calls.every(op=>['list','usage','events','reports','global-action-register'].includes(op)),JSON.stringify(calls));
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: task finder, touch/keys, exact tabs, draft cancel and return`);
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve=>server.httpServer.close(resolve));
}
