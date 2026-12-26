import { preview } from 'vite';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = new URL('http://127.0.0.1:4274/');
assert(['127.0.0.1', 'localhost'].includes(base.hostname));
const server = await preview({
    build: { outDir: process.env.STORY_BUILD || 'dist' },
    preview: {
        host: base.hostname,
        port: Number(base.port),
        strictPort: true,
    },
});
const browser = await chromium.launch();
try {
    for (const width of [390, 1440, 320, 768]) {
        const p = await browser.newPage({
            viewport: { width, height: width < 390 ? 700 : 844 },
            reducedMotion: width === 320 ? 'reduce' : 'no-preference',
            serviceWorkers: 'block',
        });
        const errors = [];
        p.on('pageerror', (e) => errors.push(e.message));
        p.setDefaultTimeout(30000);
        await p.route('**/*', (route) => {
            const u = new URL(route.request().url());
            if (u.origin !== base.origin) return route.abort();
            if (u.pathname === '/api/admin/auth') return route.fulfill({ json: { ok: true, authenticated: true } });
            if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 503, body: 'SYNTHETIC_OFFLINE' });
            return route.continue();
        });
        await p.goto(base.href, { waitUntil: 'domcontentloaded' });
        await p.waitForFunction(() => document.documentElement.dataset.psiMounted === '1');
        await p.waitForTimeout(900);
        await p.evaluate(
            () =>
                new Promise((resolve, reject) => {
                    const db = indexedDB.open('PSI_Enterprise_V4');
                    db.onsuccess = () => {
                        const t = db.result.transaction('worker_records', 'readwrite');
                        for (let j = 0; j < 110; j++) {
                            const day = new Date(Date.now() - Math.floor(j / 10) * 86400000)
                                .toISOString()
                                .slice(0, 10);
                            const answerText = j % 8 === 0 ? '미상' : j % 3 === 0 ? '추락' : '낙하 및 감전';
                            const event = {
                                id: 's1',
                                caseId: 'case' + j,
                                questionNumber: 2,
                                status: 'open',
                                timestamp: day + 'T00:00:00Z',
                            };
                            t.objectStore('worker_records').add({
                                id: 'sample' + j,
                                workerUuid: 'tester-' + (j % 10),
                                siteId: 'local-test',
                                name: '비공개합성' + j,
                                jobField: ['형틀', '철근', '전기'][j % 3],
                                language: 'KO',
                                date: day,
                                handwrittenAnswers: [
                                    { questionNumber: '2', answerText },
                                    { questionNumber: '4', answerText: j % 2 ? '안전모 착용' : '없음' },
                                ],
                                psiBigDataMeta: {
                                    formCode: 'PSI-RA-01',
                                    languageCode: 'KO',
                                    standardHazards: j % 5 === 2 ? ['fall'] : [],
                                    hazardSource: 'explicit',
                                    specificityLevel: j < 55 ? 3 : 1,
                                    submissionCompleteness: j >= 100 ? 'not_submitted' : 'full',
                                },
                                ocrStatus: 'SUCCESS',
                                reviewStatus: j % 2 ? 'PENDING' : 'APPROVED',
                                safetyScore: 65,
                                safetyLevel: '중급',
                                strengths: [],
                                weakAreas: [],
                                suggestions: [],
                                fullText: 'synthetic',
                                riskFollowupEvents:
                                    j > 20
                                        ? [
                                              event,
                                              ...(j % 3
                                                  ? [
                                                        {
                                                            ...event,
                                                            id: 's2',
                                                            status: 'completed',
                                                            verifiedBy: '검수',
                                                            evidenceNote: '합성 완료 증빙',
                                                            timestamp: new Date(
                                                                Date.parse(day) + (j % 3) * 86400000,
                                                            ).toISOString(),
                                                        },
                                                    ]
                                                  : []),
                                          ]
                                        : [],
                            });
                        }
                        t.oncomplete = () => {
                            db.result.close();
                            resolve();
                        };
                        t.onabort = () => reject(t.error);
                    };
                }),
        );
        await p.reload({ waitUntil: 'domcontentloaded' });
        await p.waitForFunction(() => document.documentElement.dataset.psiMounted === '1');
        await p.waitForTimeout(800);
        const nav = p.getByTestId('psi-nav-accident-bigdata');
        if (!(await nav.first().isVisible()))
            await p
                .getByRole('navigation', { name: '모바일 하단 탐색' })
                .getByRole('button', { name: '더보기' })
                .click();
        await p.locator('[data-testid="psi-nav-accident-bigdata"]:visible').first().click();
        await p.getByRole('tab', { name: /현장·공종·근로자 통계/ }).click();
        const start = p.locator('.pi-story').first();
        await start.click();
        const d = p.locator('dialog.ss-modal');
        await d.waitFor();
        const btn = (n) => d.getByRole('button', { name: n, exact: true });
        const capture = async (name) => {
            if (process.env.PSI_STORY_SHOTS)
                await p.screenshot({ path: process.env.PSI_STORY_SHOTS + '/' + name + width + '.png' });
        };
        if (width === 320) await p.evaluate(() => document.documentElement.classList.add('dark'));
        const fits = async () =>
            assert(
                await d.evaluate((el) =>
                    [el, el.querySelector('.ss-main')].every((x) => x.scrollWidth <= x.clientWidth + 2),
                ),
            );
        await fits();
        await capture('dash');
        assert.equal(await d.locator('.ss-grid button').count(), 9);
        assert(!/비공개합성|tester-/.test(await d.innerText()));
        await btn('심층분석').click();
        for (let i = 0; i < 9; i++) {
            await d.getByLabel('분석 주제').selectOption(String(i));
            await fits();
            assert.equal(await d.locator('.ss-scene').count(), 1);
            assert.equal(
                await d.locator('.ss-stage h3').innerText(),
                (await d.locator('.ss-picker option:checked').innerText()).slice(2).trim(),
            );
            if (i === 1 || i === 3 || i === 7) {
                await p.waitForTimeout(900);
                await capture('deep' + i);
            }
            if (i === 2) {
                await d.locator('.ss-days button').first().click();
                assert.equal(await d.locator('.ss-days button').first().getAttribute('aria-pressed'), 'true');
            }
            await d.locator('.ss-info summary').click();
            await fits();
        }
        await btn('스토리').click();
        await btn('자동 재생').click();
        if (width === 390) await d.getByText('2 / 9', { exact: true }).waitFor();
        await btn('일시정지').click();
        await btn('다음').click();
        await btn('이전').click();
        await d.getByLabel('검수 범위').selectOption('ok');
        await fits();
        await p.keyboard.press('Escape');
        await d.waitFor({ state: 'detached' });
        assert.deepEqual(errors, []);
        console.log('PASS', width);
        await p.close();
    }
} finally {
    await browser.close();
    await new Promise((r) => server.httpServer.close(r));
}
