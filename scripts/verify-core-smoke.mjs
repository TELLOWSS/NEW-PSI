// Unified 5-journey smoke suite for NEW-PSI core flows.
// Blocks external network traffic and stubs /api/* so it runs deterministically offline.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const baseUrl = process.env.PSI_SMOKE_URL || 'http://127.0.0.1:5177';
const origin = new URL(baseUrl);

const browser = await chromium.launch({ headless: true });
const pageErrors = [];
const unexpectedDialogs = [];

try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 960 },
    serviceWorkers: 'block',
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== origin.hostname || url.port !== origin.port) {
      return route.abort();
    }
    if (url.pathname === '/api/admin/auth') {
      return route.fulfill({ json: { ok: true, authenticated: true } });
    }
    if (url.pathname.startsWith('/api/')) {
      return route.fulfill({ status: 200, json: { ok: true, data: {} } });
    }
    return route.continue();
  });

  const page = await context.newPage();
  page.on('dialog', async (dialog) => {
    unexpectedDialogs.push(`${dialog.type()}: ${dialog.message()}`);
    await dialog.dismiss();
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // Journey 1: Home / SafetyNexus loads cleanly
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('.psi-sidebar nav button').first().waitFor({ state: 'visible', timeout: 15000 });

  // Journey 2: Settings & Backup Center (lightweight stats toggle present)
  await page.locator('.psi-sidebar nav button').filter({ hasText: /환경/ }).first().click();
  await page.getByText('백업 · 복구', { exact: true }).first().click();
  const restoreTab = page.getByText(/백업 복구 · 검증/).first();
  await restoreTab.waitFor({ state: 'visible', timeout: 15000 });
  await restoreTab.click();
  await page.getByLabel(/통계 전용 경량 적재/).waitFor({ state: 'visible', timeout: 10000 });

  // Journey 3: Global PsiConfirmHost danger modal (safe Cancel focus + Escape)
  await page.evaluate(() => {
    window.__psiSmokeConfirm = new Promise((resolve) => {
      const detail = {
        id: 'smoke-' + Date.now(),
        options: {
          title: '스모크 확인 모달 점검',
          message: '기본 포커스와 Escape 취소 동작을 확인합니다.',
          confirmLabel: '진행',
          cancelLabel: '취소',
          tone: 'danger',
        },
        resolve,
        handled: false,
      };
      window.dispatchEvent(new CustomEvent('psi:confirm-request', { detail }));
      if (!detail.handled) resolve('UNHANDLED');
    });
  });
  const dialog = page.getByRole('alertdialog');
  await dialog.waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForTimeout(100);
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim() || '');
  assert.equal(focused, '취소', `Expected danger confirm default focus on 취소, got: ${focused}`);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden', timeout: 5000 });
  assert.equal(await page.evaluate(() => window.__psiSmokeConfirm), false);

  // Journey 4: Evidence Hub & Recharts-backed Analytics studio
  await page.locator('.psi-sidebar nav button').filter({ hasText: /동종재해/ }).first().click();
  const analyticsTab = page.locator('button, [role="tab"]').filter({ hasText: /통계/ }).first();
  await analyticsTab.waitFor({ state: 'visible', timeout: 15000 });
  await analyticsTab.click();
  await page.getByRole('button', { name: '전체 기간' }).first().waitFor({ state: 'visible', timeout: 15000 });

  // Journey 5: Mobile 390px overflow checks on Analytics & Home
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const analyticsMobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(250);
  const homeMobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );

  assert.equal(unexpectedDialogs.length, 0, `Unexpected native dialogs: ${unexpectedDialogs.join(' | ')}`);
  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
  assert.equal(analyticsMobileOverflow, false, 'Analytics mobile horizontal overflow detected');
  assert.equal(homeMobileOverflow, false, 'Home mobile horizontal overflow detected');

  console.log(JSON.stringify({
    STATUS: 'CORE_SMOKE_PASSED',
    journeys: 5,
    dangerDefaultFocus: focused,
    analyticsMobileOverflow,
    homeMobileOverflow,
    unexpectedDialogs: unexpectedDialogs.length,
    pageErrors: pageErrors.length,
  }, null, 2));
} finally {
  await browser.close();
}
