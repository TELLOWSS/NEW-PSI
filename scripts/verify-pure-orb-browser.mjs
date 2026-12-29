import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.PSI_UI_URL || 'http://127.0.0.1:4182/';
const out = 'artifacts/audit/browser/pure-orb';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const shot = async name => {
  await page.waitForTimeout(350);
  await page.screenshot({ path: out + '/' + name + '.png' });
};
try {
  await page.addInitScript(() => {
    sessionStorage.setItem('isAdminAuthenticated', 'true');
    const first = 'SITE-01-SUBRC', second = 'SITE-02-GANGFORM';
    const fixtures = [first, first, first, second].map((siteId, i) => ({
      siteId, siteName: siteId === first ? '합성 A' : '합성 B', submissionId: 'P' + i,
      equipmentLabel: '합성장비' + i, equipmentType: 'tower_crane', uploadedBy: '합성 담당',
      photoDataUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="#246"/></svg>'),
      status: 'submitted_to_hq', structuralNodeIndex: '09', workActivity: '합성 점검 ' + i,
      inspectionPointSummary: '합성 자료', createdAt: '2026-12-01T0' + i + ':00:00Z', updatedAt: '2026-12-01T06:00:00Z',
    }));
    localStorage.setItem('psi_nexus_equipment_photo_reports_v1', JSON.stringify(fixtures.reverse()));
    localStorage.setItem('psi_nexus_structural_pipeline_v1', JSON.stringify(Array.from({ length: 8 }, (_, i) => ({
      caseId: 'C' + i, siteId: first, locationLabel: '합성 위치 ' + i, observationNote: '합성 관찰',
      actionTitle: '합성 조치 ' + i, matchedCaseCode: 'TEST-' + i, matchedCaseTitle: '합성',
      stopWorkFlag: i < 5 || i === 7, status: i === 7 ? 'closed' : i === 6 ? 'recheck_pending' : 'action_required',
      createdAt: '2026-12-01T09:00:00Z', updatedAt: '2026-12-01T10:00:00Z',
      zoneAxis: 'substructure_rc', processAxis: 'formwork_general', hazardEquipmentAxis: 'opening_edge',
      structuralNodeIndex: '09', cycleNodeIndex: '01', moduleNodeIndex: '01', dueDate: '2026-12-01',
    }))));
  });
  let weatherOnline = false;
  await page.route('**/*', r => {
    const url = new URL(r.request().url());
    if (url.pathname === '/api/admin/auth') return r.fulfill({ json: { authenticated: true, ok: true } });
    if (weatherOnline && url.hostname === 'api.open-meteo.com') {
      return r.fulfill({ json: { current: { temperature_2m: 17, apparent_temperature: 16,
        weather_code: 0, wind_speed_10m: 4, wind_gusts_10m: 8, precipitation: 0, snowfall: 0 } } });
    }
    return url.origin === new URL(base).origin && !url.pathname.startsWith('/api/') ? r.continue() : r.abort();
  });
  await page.goto(base);
  await page.getByTestId('psi-home-nexus-tab').first().click();
  const open = async () => {
    const settings=page.locator('.nexus-show-tools:not([open]) summary');
    if(await settings.isVisible())await settings.click();
    await page.locator('[data-nexus-pure-orb-trigger]').click();
  };
  await open();
  const orb = page.locator('[data-pure-orb-sanctuary]');
  const portal = name => orb.locator('[data-pure-orb-btn=' + name + ']').click();
  const esc = () => page.keyboard.press('Escape');
  const priority = orb.locator('[data-orb-priority]');
  await priority.waitFor();
  assert.match(await priority.innerText(), /작업중지 5건/);
  const stage = orb.locator('.orb-viewport');
  const layers = orb.getByRole('button', { name: '업무 분류 선택' });
  const scene = id => orb.locator('[data-act-btn="' + id + '"]');
  const checkDock = async () => {
    // After a desktop-to-phone resize the dock can be aligned a frame before
    // Chromium has updated hit testing. Require all five button centres to be
    // actionable, then independently check every edge and centre below.
    await page.waitForFunction(({ width, height }) => {
      const dock = document.querySelector('.orb-dock');
      const buttons = dock?.querySelectorAll('[data-pure-orb-btn]');
      return innerWidth === width && innerHeight === height &&
        dock?.getBoundingClientRect().bottom === height && buttons?.length === 5 &&
        Array.from(buttons).every(button => {
          const r = button.getBoundingClientRect();
          return r.left >= 0 && r.top >= 0 && r.right <= width && r.bottom <= height &&
            button.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2));
        });
    }, page.viewportSize(), {timeout: 4000});
    const rects = await orb.locator('[data-pure-orb-btn]').evaluateAll(buttons => buttons.map(b => {
      const { x, y, width, height } = b.getBoundingClientRect();
      return x >= 0 && y >= 0 && x + width <= innerWidth && y + height <= innerHeight &&
        b.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }));
    assert.deepEqual(rects, Array(5).fill(true));
  };
  await checkDock();
  await shot('desktop');
  const cycle = orb.locator('[data-act-cycle-btn]');
  await cycle.click();
  assert.equal(await cycle.getAttribute('aria-pressed'), 'false', 'reduced motion must prevent automatic playback');
  await stage.press('4');
  assert.equal(await scene(3).getAttribute('aria-pressed'), 'true');
  await stage.press('ArrowRight');
  await stage.press('=');
  assert.match(await orb.locator('.orb-dock .orb-zoom').innerText(), /110%/);
  await stage.press('Home');
  assert.match(await orb.locator('.orb-dock .orb-zoom').innerText(), /100%/);
  await scene(0).click();
  assert.equal(await orb.getAttribute('data-aether-act'), '0');
  await page.setViewportSize({ width: 320, height: 640 });
  await checkDock();
  await layers.click();
  await orb.getByRole('group', { name: '업무 분류' }).waitFor();
  await esc();
  assert.equal(await layers.evaluate(b => b === document.activeElement), true);
  await orb.getByRole('button', { name: '화면 설정' }).click();
  await orb.locator('[data-aether-audio-toggle]').click({ trial: true });
  await orb.locator('.orb-options').getByRole('button', { name: '확대', exact: true }).click();
  await orb.locator('.orb-options').getByRole('button', { name: '원위치' }).click();
  await esc();
  const previousLayer = await layers.innerText();
  await page.mouse.move(95, 264);
  await page.mouse.down();
  await page.mouse.move(240, 276, { steps: 4 });
  await page.mouse.up();
  assert.equal(await layers.innerText(), previousLayer);
  await orb.locator('[data-aether-math-hud]').click();
  await orb.getByLabel('상세 현황 닫기').click();
  await page.setViewportSize({ width: 375, height: 780 });
  await checkDock();
  await shot('mobile');
  const report = orb.locator('[data-scene-report]');
  const legend = report.locator('.scene-legend');
  await orb.locator('.scene-mobile-summary').getByText('사진 대기').click();
  assert.equal(await report.getAttribute('data-scene-report'), '1');
  assert.equal(await report.locator('.scene-column').count(), 1, 'only nonempty photo groups should rise');
  assert.equal(await report.locator('.scene-lift').first().evaluate(el => getComputedStyle(el).animationName), 'none');
  await shot('inspection');
  await legend.getByText('보완 요청').click();
  await orb.getByText('보완 요청된 사진이 없습니다.').waitFor();
  await esc();
  await scene(2).click();
  assert.equal(await report.locator('.scene-population').count(), 2);
  await shot('distribution');
  await legend.getByText('후속 조치').click();
  assert.equal(await orb.locator('.nexus-sanctuary-incident-card').count(), 2);
  await esc();
  await scene(3).click();
  assert.match(await report.innerText(), /최신 자료 없음|기상 자료 수신 중/);
  assert.equal(await report.locator('.scene-compass,.scene-rain,.scene-wind').count(), 0, 'no simulated readings when weather is missing');
  await scene(4).click();
  assert.match(await report.innerText(), /12\.5/);
  assert.equal(await report.locator('.scene-repair circle').first().getAttribute('stroke-dasharray'), '0.09375 1');
  await shot('closure');
  await legend.getByText('종결').click();
  assert.equal(await orb.locator('.nexus-sanctuary-incident-card').count(), 1);
  assert.equal(await orb.locator('[data-pure-orb-case-directive]').count(), 0);
  await esc();
  await orb.getByRole('button', {name:'3D 보기'}).click();
  assert.equal(await report.count(), 0);
  await orb.getByRole('button', {name:'수치 보기'}).click();
  await report.waitFor();
  await scene(0).click();
  await priority.click();
  assert.equal(await orb.locator('.is-stopwork').count(), 5);
  await shot('cases');
  await orb.getByRole('button', { name: '후속 조치 2' }).click();
  assert.match(await orb.innerText(), /재점검 확인 대기/);
  await esc();
  await orb.getByLabel('다음 확인 항목').click();
  assert.match(await priority.innerText(), /후속 조치 2건/);
  await portal('weather');
  await orb.getByText('미수신', { exact: true }).first().waitFor();
  assert.equal(await orb.locator('[data-pure-orb-weather-dispatch]').count(), 0);
  weatherOnline = true;
  await orb.getByRole('button', { name: '다시 불러오기' }).click();
  await orb.getByText('17.0℃', { exact: true }).first().waitFor();
  await esc();
  await scene(3).click();
  assert.match(await report.innerText(), /8\.0/);
  assert.equal(await report.locator('.scene-compass').count(), 1);
  assert.equal(await report.locator('.scene-rain').count(), 0);
  await shot('weather');
  // Check the chart's entire touch area, including the narrowest two-column layout.
  for (const [width, height] of [[540, 320], [568, 320], [667, 375], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await checkDock();
    for (const id of [1, 2, 3, 4]) {
      await scene(id).click();
      await orb.locator('[data-scene-report="' + id + '"]').waitFor();
      const chart = await report.locator('.scene-figure').boundingBox();
      const controls = await legend.boundingBox();
      const label = width + 'px landscape scene ' + id;
      assert.ok(chart?.width > 0 && chart.height > 0 && chart.x >= 0 && chart.y >= 0 &&
        chart.y + chart.height <= height, label + ': chart outside viewport');
      assert.ok(controls?.width > 0 && controls.height > 0 && controls.y >= 0 &&
        controls.x + controls.width <= width && controls.y + controls.height <= height,
        label + ': controls outside viewport');
      assert.ok(chart.x + chart.width <= controls.x, label + ': chart overlaps controls');
    }
    await shot('landscape-' + width);
  }
  await scene(0).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await orb.locator('[data-aether-replay-toggle]').click();
  await orb.getByRole('button', { name: '-6h', exact: true }).click();
  assert.equal(await orb.getByRole('button', { name: '-6h', exact: true }).getAttribute('aria-pressed'), 'true');
  await orb.locator('[data-aether-live-toggle]').click();
  await orb.locator('[data-ranked-site-btn="SITE-01-SUBRC"]').click();
  await portal('photo');
  await orb.getByText('합성 점검 0', { exact: true }).waitFor();
  await orb.locator('[data-pure-orb-photo-revise]').click();
  await orb.getByText('합성 점검 1', { exact: true }).waitFor();
  await esc();
  await orb.locator('[data-aether-sim-toggle]').click();
  await orb.locator('[data-aether-sim-approve]').check();
  await orb.locator('[data-aether-sim-apply]').click();
  await shot('sim');
  await orb.locator('[data-aether-sim-apply-confirm]').click();
  const states = await page.evaluate(() => Object.fromEntries(
    JSON.parse(localStorage.getItem('psi_nexus_equipment_photo_reports_v1')).map(p => [p.submissionId, p.status])));
  assert.deepEqual(states, { P0: 'revision_requested_hq', P1: 'hq_verified_for_ceo',
    P2: 'hq_verified_for_ceo', P3: 'submitted_to_hq' });
  await portal('photo');
  await orb.getByText(/검토 대기 사진이 없습니다/).waitFor();
  await orb.getByRole('button', { name: '전체 3', exact: true }).click();
  assert.equal(await orb.locator('[data-spatial-viewer]').count(), 1);
  await esc();
  await esc();
  await page.getByRole('button', { name: /현장 안전관리자 \(단일 현장 격리\)/ }).click();
  await page.getByTestId('psi-home-nexus-tab').first().click();
  await page.locator('main[data-workspace-role="field"]').waitFor();
  await open();
  await scene(4).click();
  assert.doesNotMatch(await report.innerText(), /100%/);
  await scene(0).click();
  await portal('sites');
  assert.equal(await orb.locator('[data-pure-orb-site-card]').count(), 1);
  await portal('accident');
  assert.equal(await orb.locator('[data-pure-orb-case-directive]').count(), 0);
  await esc();
  await orb.locator('[data-aether-sim-toggle]').click();
  await orb.locator('[data-aether-sim-approve]').check();
  assert.equal(await orb.locator('[data-aether-sim-apply]').count(), 0);
  await esc();
  await page.locator('.nexus-header-nav-tabs').getByRole('tab', { name: /즉시 실행/, selected: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS Pure Orb priorities, weather retry, review queue, scoped simulation and field isolation');
} catch (error) {
  await shot('failure');
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
