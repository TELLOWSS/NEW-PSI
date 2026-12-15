import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

const origin = process.env.PSI_NEXUS_NAV_URL || "http://127.0.0.1:4193";
const server = await preview({ build: { outDir: process.env.PSI_NEXUS_NAV_DIST || 'dist' }, preview: { host: '127.0.0.1', port: Number(new URL(origin).port), strictPort: true } });
const captureDir = process.env.PSI_NEXUS_CAPTURE_DIR;
if (captureDir) await mkdir(captureDir, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.PSI_CHROMIUM_PATH });

try {
  for (const { role, width, isMobile } of [
    { role: 'hq', width: 1440, isMobile: false },
    { role: 'field', width: 390, isMobile: true },
  ]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile, hasTouch: isMobile, reducedMotion: 'reduce' });
    await context.addInitScript(role => {
      sessionStorage.setItem('isAdminAuthenticated', 'true');
      if (role === 'field') localStorage.setItem('psi_nexus_workspace_authority_v1', 'field');
      // Exercise the canvas fallback without depending on GPU support in CI.
      if (role === 'field') {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          return /^webgl/.test(kind) ? null : get.call(this, kind, ...args);
        };
      }
    }, role);
    const page = await context.newPage();
    page.setDefaultTimeout(14000);
    const errors = [];
    const writes = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/api/admin/auth') return route.fulfill({ json: { ok: true, authenticated: true } });
      if (url.pathname === '/api/admin/inspector') {
        const action = request.postDataJSON()?.op;
        if (!['list', 'usage', 'events', 'reports'].includes(action)) writes.push(action);
        return route.fulfill({ json: { ok: true, items: [], usage: { projectBytes: 100, uploadCeilingBytes: 900000000 } } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 403, json: { ok: false } });
      return route.continue();
    });
    const root = page.locator('.safety-nexus');
    const stage = root.locator('.nexus-stage');
    const click = control => isMobile ? control.tap() : control.click();
    const view = status => root.getByRole('tab', { name: status, exact: true });
    const selectLayer = n => root.locator('.nexus-layer-tabs').getByRole('button', { name: new RegExp('보기 ' + n) }).click();
    const returnToSphere = () => page.getByRole('button', { name: /구체로 돌아가기/ }).click();
    const workbench = root.locator('#nexus-closed-loop-workbench');
    const selectedTab = () => workbench.locator('[role="tab"][aria-selected="true"]').textContent({ timeout: 10000 });
    const node = name => stage.getByRole('button', { name, exact: true });
    const clickName = async control => {
      const label = control.locator('.nexus-orbit-name');
      if (isMobile) {
        await label.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      }
      await click(label);
    };
    const assertFocusedWorkbench = async () => {
      await workbench.waitFor();
      assert.equal(await workbench.evaluate(el => el === document.activeElement), true);
      const placement = await workbench.evaluate(el => el.getBoundingClientRect().top);
      assert.ok(placement >= -2 && placement < 300, 'workbench should be in view immediately, got ' + placement);
    };

    await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
    if (isMobile) {
      await page.getByTestId('psi-home-nexus-tab').click();
    }
    await stage.waitFor();
    assert.equal(await stage.locator('.nexus-core-entry').count(), 0, 'neither a central button nor its plate covers the crystal');
    const clearCenter = await stage.evaluate(el => {
      const r = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('button')).every(button => {
        const b = button.getBoundingClientRect();
        return Math.abs(b.x + b.width/2 - (r.x + r.width/2)) >= 46 ||
          Math.abs(b.y + b.height/2 - (r.y + r.height/2)) >= 35;
      });
    });
    assert.equal(clearCenter, true, 'labels leave an open crystal center');
    assert.equal(await root.getAttribute('data-workspace-role'), role, 'workspace role is preserved on entry');
    if (isMobile) {
      await stage.locator('canvas.nexus-core-canvas:not([data-renderer])').waitFor();
      assert.equal(await root.locator('.nexus-mobile-thumb-dock').evaluate(el => getComputedStyle(el).position), 'static', 'quick bar does not overlay the mobile globe');
    }
    if (isMobile) {
      await page.setViewportSize({ width: 320, height: 740 });
      for (const layer of ['01', '02', '03']) {
        await selectLayer(layer);
        const points = await stage.evaluate(el => {
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          return Array.from(el.querySelectorAll('.nexus-node')).map(button => {
            const r = button.getBoundingClientRect();
            const name = button.querySelector('.nexus-orbit-name');
            const textBox = name?.getBoundingClientRect();
            const hit = textBox && document.elementFromPoint(textBox.x + textBox.width / 2, textBox.y + textBox.height / 2);
            return {
              label: name?.textContent, width: r.width, height: r.height,
              reachable: !!name && /[가-힣]/.test(name.textContent || '') &&
                name.scrollWidth <= name.offsetWidth + 1 &&
                r.width >= 80 && r.height >= 43 && button.contains(hit),
            };
          });
        });
        assert.equal(points.length, { '01': 5, '02': 6, '03': 10 }[layer]);
        assert.ok(points.every(p => p.reachable), 'Touch targets obstructed at 320px: ' + JSON.stringify(points.filter(p => !p.reachable)));
      }
      await page.setViewportSize({ width, height: 844 });
      await selectLayer('01');
    }
    if (!isMobile) {
      await stage.scrollIntoViewIfNeeded();
      const box = await stage.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 13, box.y + box.height / 2, { steps: 4 });
      await page.mouse.up();
      assert.equal(await stage.isVisible(), true, 'drag from globe center does not navigate');
      assert.equal(await page.getByRole('button', { name: /구체로 돌아가기/ }).count(), 0);
    }
    if (captureDir) await stage.screenshot({path: captureDir + '/PSI-구체-' + width + '.png'});
    await clickName(node('01 위험작업 업무 열기'));
    await page.locator('[data-psi-screen="ocr-analysis"]').waitFor();
    await returnToSphere();
    await stage.waitFor();
    assert.equal(await root.getAttribute('data-workspace-role'), role);
    await clickName(node('05 실천약속 업무 열기'));
    await page.locator('[data-psi-screen="education-return"]').waitFor();
    assert.equal(await page.getByRole('tab', { name: '3. 환류 · 서명 현황', exact: true }).getAttribute('aria-selected'), 'true');
    await returnToSphere();
    assert.equal(await node('05 실천약속 업무 열기').getAttribute('aria-current'), 'true');

    await selectLayer('02');
    await clickName(node('01 행선지·현장점검 업무 열기'));
    await assertFocusedWorkbench();
    assert.match(await selectedTab(), /순회/);
    await returnToSphere();
    await clickName(node('02 사고사례 데이터 DB 업무 열기'));
    await page.locator('[data-psi-hub="unified-evidence"]').waitFor();
    await returnToSphere();
    assert.equal(await node('02 사고사례 데이터 DB 업무 열기').getAttribute('aria-current'), 'true');

    // The dock is a preview, not a replacement for clicking the labeled sphere point.
    await root.locator('.nexus-dock-chip').nth(2).click();
    await clickName(node('03 AI 사진점검 업무 열기'));
    const photoHub = page.locator('[data-psi-hub="unified-inspection"]');
    await photoHub.locator('.si-quick').waitFor();
    assert.equal(await photoHub.getByRole('tab', { name: /현장 사진점검/ }).getAttribute('aria-selected'), 'true');
    const note = photoHub.locator('#si-one-photo-note');
    const image = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      canvas.getContext('2d').fillRect(0, 0, 640, 480);
      return canvas.toDataURL('image/jpeg').split(',')[1];
    });
    await photoHub.getByLabel('현장사진 선택', { exact: true }).setInputFiles({ name: 'synthetic.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(image, 'base64') });
    await note.fill('합성 초안. 화면 이동 취소 후 그대로 보관되어야 합니다.');
    page.once('dialog', dialog => dialog.dismiss());
    await returnToSphere();
    assert.match(await note.inputValue(), /합성 초안/);
    page.once('dialog', dialog => dialog.accept());
    await returnToSphere();
    await stage.waitFor();
    assert.equal(await node('03 AI 사진점검 업무 열기').getAttribute('aria-current'), 'true');

    await selectLayer('03');
    if (captureDir) await stage.screenshot({path: captureDir + '/PSI-골조-' + width + '.png'});
    await clickName(node('01 지하 RC구조물 업무 열기'));
    await photoHub.locator('.si-quick').waitFor();
    await returnToSphere();
    assert.equal(await node('01 지하 RC구조물 업무 열기').getAttribute('aria-current'), 'true');
    await selectLayer('02');
    await root.getByRole('button', { name: '간결한 보기', exact: true }).click();
    await stage.locator('canvas').waitFor({ state: 'detached' });
    await click(node('04 대표이사 안전교육 업무 열기'));
    await assertFocusedWorkbench();
    assert.match(await selectedTab(), /대표이사.*교육/);
    if (isMobile) assert.equal(await view('수신·교육').getAttribute('aria-selected'), 'true');
    await returnToSphere();
    await click(node('05 AI 사고조사·원인분석 업무 열기'));
    assert.match(await selectedTab(), /사고/);
    await returnToSphere();

    await click(node('06 조치·재점검·인계 업무 열기'));
    await assertFocusedWorkbench();
    assert.match(await selectedTab(), /조치|사진점검/);
    if (isMobile) {
      assert.equal(await root.locator('.nexus-mobile-thumb-dock').evaluate(el => getComputedStyle(el).position), 'sticky', 'quick bar stays available while working');
      await root.getByRole('button', { name: /바로 사진보고/ }).click();
      await assertFocusedWorkbench();
      assert.match(await selectedTab(), /건설기계 사용전 사진/);
      await root.locator('.nexus-mobile-thumb-dock').getByRole('button', { name: /QR 서명/ }).tap();
      await assertFocusedWorkbench();
      assert.match(await selectedTab(), /교육/);
      await root.locator('.nexus-mobile-thumb-dock').getByRole('button', { name: /30초 점검/ }).tap();
      await workbench.getByRole('button', { name: /#01 지하RC/ }).tap();
      await workbench.getByRole('button', { name: /조치·재점검 등록/ }).tap();
      await workbench.getByRole('button', { name: /05 아차사고 원인조사 상신/ }).tap();
      await assertFocusedWorkbench();
      assert.match(await selectedTab(), /아차사고 상신/);
      const reveal = workbench.getByRole('button', { name: /사고 상세 보기/ }).first();
      await reveal.waitFor();
      const incident = workbench.getByText(/현장 에스컬레이션/);
      assert.equal(await incident.count(), 0, 'incident details start outside the DOM');
      await reveal.tap();
      await incident.first().waitFor();
      await workbench.getByRole('button', { name: /사고 상세 숨기기/ }).first().tap();
      await incident.first().waitFor({ state: 'detached' });
    }
    assert.deepEqual(writes, [], 'opening screens does not write inspection data');
    assert.deepEqual(errors, []);
    console.log('PASS: ' + role + ' / ' + width + 'px: globe, direct destinations, welcome back, correct workbench, no implicit writes');
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
