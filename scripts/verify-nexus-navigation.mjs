import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const origin = process.env.PSI_NEXUS_NAV_URL || "http://127.0.0.1:4193";
const server = await preview({ build: { outDir: process.env.PSI_NEXUS_NAV_DIST || 'dist' }, preview: { host: '127.0.0.1', port: Number(new URL(origin).port), strictPort: true } });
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
    const core = stage.locator('.nexus-core-entry');
    const click = control => isMobile ? control.tap() : control.click();
    const view = status => root.getByRole('tab', { name: status, exact: true });
    const selectLayer = n => root.locator('.nexus-layer-tabs').getByRole('button', { name: new RegExp('보기 ' + n) }).click();
    const returnToSphere = () => page.getByRole('button', { name: /구체로 돌아가기/ }).click();
    const workbench = root.locator('#nexus-closed-loop-workbench');
    const selectedTab = () => workbench.locator('[role="tab"][aria-selected="true"]').textContent({ timeout: 10000 });
    const node = name => stage.getByRole('button', { name, exact: true });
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
    console.log('Globe ready: ' + role);
    assert.equal(await root.getAttribute('data-workspace-role'), role, 'workspace role is preserved on entry');
    if (isMobile) await stage.locator('canvas.nexus-core-canvas:not([data-renderer])').waitFor();
    if (isMobile) {
      await page.setViewportSize({ width: 320, height: 740 });
      for (const layer of ['01', '02', '03']) {
        await selectLayer(layer);
        const points = await stage.evaluate(el => {
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
          return Array.from(el.querySelectorAll('.nexus-node')).map(button => {
            const r = button.getBoundingClientRect();
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            return {
              label: button.getAttribute('aria-label'), width: r.width, height: r.height,
              top: r.top, hit: hit?.closest('button')?.className || hit?.tagName,
              reachable: r.width >= 43 && r.height >= 43 && button.contains(hit),
            };
          });
        });
        assert.ok(points.every(p => p.reachable), 'Touch targets obstructed at 320px: ' + JSON.stringify(points.filter(p => !p.reachable)));
      }
      await page.setViewportSize({ width, height: 844 });
      await selectLayer('01');
    }
    if (!isMobile) {
      await core.scrollIntoViewIfNeeded();
      const box = await core.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 13, box.y + box.height / 2, { steps: 4 });
      await page.mouse.up();
      assert.equal(await stage.isVisible(), true, 'drag from globe center does not navigate');
      assert.equal(await page.getByRole('button', { name: /구체로 돌아가기/ }).count(), 0);
    }
    await click(core);
    console.log('Center activated: ' + role);
    await page.locator('[data-psi-screen="ocr-analysis"]').waitFor();
    await returnToSphere();
    await stage.waitFor();
    assert.equal(await root.getAttribute('data-workspace-role'), role);
    await click(node('05 실천약속 업무 열기'));
    await page.locator('[data-psi-screen="education-return"]').waitFor();
    assert.equal(await page.getByRole('tab', { name: '3. 환류 · 서명 현황', exact: true }).getAttribute('aria-selected'), 'true');
    await returnToSphere();
    assert.equal(await node('05 실천약속 업무 열기').getAttribute('aria-current'), 'true');

    await selectLayer('02');
    await click(node('01 행선지·현장점검 업무 열기'));
    await assertFocusedWorkbench();
    assert.match(await selectedTab(), /순회/);
    await returnToSphere();
    await click(node('02 사고사례 데이터 DB 업무 열기'));
    await page.locator('[data-psi-hub="unified-evidence"]').waitFor();
    await returnToSphere();
    assert.equal(await node('02 사고사례 데이터 DB 업무 열기').getAttribute('aria-current'), 'true');

    // Keep the preview dock as a nonnavigating alternative, then open via the central target.
    await root.locator('.nexus-dock-chip').nth(2).click();
    await click(core);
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
      await root.getByRole('button', { name: /바로 사진보고/ }).click();
      await assertFocusedWorkbench();
      assert.match(await selectedTab(), /건설기계 사용전 사진/);
      await root.locator('.nexus-mobile-thumb-dock').getByRole('button', { name: /QR 서명/ }).tap();
      await assertFocusedWorkbench();
      assert.match(await selectedTab(), /교육/);
      await root.locator('.nexus-mobile-thumb-dock').getByRole('button', { name: /30초 점검/ }).tap();
      await workbench.getByRole('button', { name: /#01 지하RC/ }).tap();
      await workbench.getByRole('button', { name: /30초 조치·재점검·인계 등록 및 구체 환류/ }).tap();
      await workbench.getByRole('button', { name: /05 아차사고 원인조사 상신/ }).tap();
      await assertFocusedWorkbench();
      assert.match(await selectedTab(), /아차사고 상신/);
      await workbench.getByText(/현장 에스컬레이션/).first().waitFor();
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
