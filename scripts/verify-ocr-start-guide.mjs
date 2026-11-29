import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
await mkdir('artifacts', { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
try {
    for (const width of [1440, 390]) {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.hostname !== '127.0.0.1' || url.port !== '5177') return route.abort();
            if (url.pathname === '/api/admin/auth') return route.fulfill({ json: { ok: true, authenticated: true } });
            if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 503, body: 'OFFLINE_QA' });
            return route.continue();
        });
        const page = await context.newPage();
        page.setDefaultTimeout(20000);
        const errors = []; page.on('pageerror', error => errors.push(error.message));
        await page.goto('http://127.0.0.1:5177', { waitUntil: 'networkidle' });
        await page.locator('.psi-sidebar nav button').filter({ hasText: '위험성평가 분석' }).first().click();
        await page.getByRole('heading', { name: '위험성평가 기록지', exact: true }).waitFor();
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        const guide = page.locator('#ocr-start-guide');
        assert.equal(await guide.getByRole('button').count(), 2);
        if (width === 390) assert.ok((await guide.boundingBox()).height < 420);
        await guide.getByRole('button', { name: /확인이 필요한 기록 0건/ }).click();
        const review = page.locator('#ocr-voice-review-queue');
        await review.getByText('현재 확인을 기다리는 기록이 없습니다.').waitFor();
        assert.equal(await page.locator('#ocr-operation-tools').evaluate(element => element.open), false);
        await page.screenshot({ path: `artifacts/ocr-start-${width}.png` });
        await guide.getByRole('button', { name: /기록지 찍기/ }).click();
        await page.waitForFunction(() => document.activeElement?.id === 'new-ocr-capture-section');
        await page.getByText('기록지 작성 질문 · 언어 선택과 인쇄', { exact: true }).click();
        const writingLanguage = page.getByRole('combobox', { name: /근로자가 선택한 언어/ });
        await writingLanguage.selectOption('vi');
        await page.getByRole('heading', { name: /Hôm nay khi làm việc/ }).waitFor();
        await page.locator('#new-ocr-capture-section').getByRole('button', { name: '처음 작업 선택으로', exact: true }).click();
        await page.waitForFunction(() => document.activeElement?.id === 'ocr-start-guide');
        await page.locator('#ocr-operation-tools > summary').click();
        await page.getByRole('button', { name: '백업에서 이어하기', exact: true }).click();
        const picker = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: 'JSON 파일 불러오기 · 50MiB 미만', exact: true }).click();
        await picker;
        await page.getByRole('button', { name: '큰 JSON·PC 보관함 열기', exact: true }).click();
        await page.waitForFunction(() => document.activeElement?.id === 'ocr-archive-workspace');
        assert.equal(await page.locator('#ocr-operation-tools').evaluate(element => element.open), true);
        assert.equal(await page.locator('#ocr-archive-workspace details').evaluate(element => element.open), true);
        await page.getByRole('button', { name: '기존 기록 확인', exact: true }).click();
        await page.waitForFunction(() => document.activeElement?.id === 'ocr-record-workspace');
        assert.equal(await page.locator('[data-ocr-collapse-delete="toggle-controls"]').innerText().then(text => text.includes('접기')), true);
        assert.deepEqual(errors, []);
        results.push({ width, passed: true, tasks: ['two-entry-actions', 'review-queue', 'preferred-language-prompt', 'new-document', 'json-picker', 'archive-expanded', 'record-search-expanded'], apiCallsAllowed: false });
        await context.close();
    }
    await writeFile('artifacts/ocr-start-guide.json', JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results));
} finally { await browser.close(); }
