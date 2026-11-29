import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.PSI_UI_URL || 'http://127.0.0.1:4182/');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Use a local synthetic preview');
const source = 'Không có lan can ở tầng 2.';
const recordId = 'synthetic-worker-voice';
const day = new Date().toISOString().slice(0, 10);
const record = {
    id: recordId, workerUuid: 'synthetic-voice-a', name: '합성의견가', date: day,
    jobField: '형틀', teamLeader: '합성팀', nationality: '베트남', language: 'vi',
    fullText: 'NEW-PSI Q1 Q2 Q3 Q4 Q5', koreanTranslation: '3층에 난간이 있습니다.',
    handwrittenAnswers: [{ questionNumber: '2', answerText: source, koreanTranslation: '3층에 난간이 있습니다.', nativeTranslation: 'Có lan can ở tầng 3.' }],
    ocrStatus: 'SUCCESS', reviewStatus: 'PENDING', safetyScore: 65, safetyLevel: '중급',
    aiInsights: '형틀 작업 전 난간을 확인하세요.', aiInsights_native: 'Kiểm tra lan can.',
    strengths: [], strengths_native: [], weakAreas: [], weakAreas_native: [],
    suggestions: [], suggestions_native: [], improvement: '', improvement_native: '',
};

async function openAnalysis(page, width) {
    await page.waitForFunction(() => document.documentElement.dataset.psiMounted === '1');
    if (width < 640) {
        await page.getByRole('navigation', { name: '모바일 하단 탐색' }).getByRole('button', { name: '더보기' }).click();
        await page.getByRole('dialog', { name: '전체 메뉴' }).getByRole('button', { name: '위험성평가 분석', exact: true }).click();
    } else {
        await page.locator('.psi-sidebar nav').getByRole('button', { name: '위험성평가 분석', exact: true }).click();
    }
    await page.locator('#ocr-start-guide').waitFor();
}

// Creating the schema belongs to the application. The test writes only to a fresh Playwright profile.
async function seedRecord(page) {
    await page.waitForFunction(async () => (await indexedDB.databases()).some(db => db.name === 'PSI_Enterprise_V4' && db.version >= 2));
    await page.evaluate(async row => {
        await new Promise((resolve, reject) => {
            const request = indexedDB.open('PSI_Enterprise_V4');
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction('worker_records', 'readwrite');
                tx.objectStore('worker_records').add(row);
                tx.oncomplete = () => { db.close(); resolve(); };
                tx.onabort = () => { db.close(); reject(tx.error); };
            };
        });
    }, record);
}

async function selectedRecord(page) {
    return page.evaluate(id => new Promise((resolve, reject) => {
        const request = indexedDB.open('PSI_Enterprise_V4');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('worker_records');
            const read = tx.objectStore('worker_records').get(id);
            tx.oncomplete = () => { db.close(); resolve(read.result); };
            tx.onabort = () => { db.close(); reject(tx.error); };
        };
    }), recordId);
}

async function openVoice(page) {
    await page.locator('[data-worker-voice="open-review-queue"]').click();
    await page.locator('#ocr-voice-review-queue').getByRole('button', { name: new RegExp(record.name) }).click();
    const card = page.locator('[data-worker-voice-card]');
    await card.waitFor();
    assert.equal(await card.locator('blockquote').innerText(), source);
    return card;
}

const browser = await chromium.launch();
try {
    for (const width of [1440, 390]) {
        const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', err => errors.push(err.message));
        await context.route('**/*', route => {
            const u = new URL(route.request().url());
            if (u.origin !== base.origin) return route.abort();
            if (u.pathname === '/api/admin/auth') return route.fulfill({ json: { ok: true, authenticated: true } });
            if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 503, body: 'SYNTHETIC_OFFLINE' });
            return route.continue();
        });
        await page.goto(base.href, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => document.documentElement.dataset.psiMounted === '1');
        await seedRecord(page);
        await page.reload();
        await openAnalysis(page, width);
        const hero = page.locator('#ocr-start-guide');
        assert.equal(await hero.getByRole('button').count(), 2);
        assert.ok((await hero.boundingBox()).height < page.viewportSize().height);
        let card = await openVoice(page);
        const text = await card.innerText();
        assert.match(text, /숫자/);
        assert.match(text, /부정 표현/);
        await card.locator('summary').click();
        await card.getByRole('button', { name: '통역 도움 요청 기록' }).click();
        await card.getByText(/통역 도움 요청됨/).waitFor();
        await page.reload();
        await openAnalysis(page, width);
        card = await openVoice(page);
        assert.match(await card.innerText(), /통역 도움 요청됨/);
        await card.getByRole('button', { name: '현장 확인 맡기기' }).click();
        const panel = page.locator('[data-worker-risk-followup-panel]:visible');
        const assign = panel.locator('form').first();
        assert.equal(await assign.getByLabel('연결 문항').inputValue(), '2');
        await assign.getByLabel('기록자 성명').fill('합성기록자');
        await assign.getByLabel('조치 담당자').fill('합성담당자');
        await assign.getByLabel('현장 확인·실시 내용').fill('합성 2층 통로의 난간을 확인합니다.');
        await assign.getByRole('button', { name: '현장 환류 이력 저장' }).click();
        await panel.getByText(/현장 환류 이력이 기록에 저장/).waitFor();
        let saved = await selectedRecord(page);
        assert.equal(saved.riskFollowupEvents.length, 1);
        const first = saved.riskFollowupEvents[0];
        assert.equal(first.questionNumber, 2);
        await assign.getByLabel('대상 조치').selectOption(first.caseId);
        await assign.getByLabel('현장 조치 상태').selectOption('completed');
        await assign.getByLabel('현장 확인·실시 내용').fill('합성 현장에서 난간 보강을 확인했습니다.');
        await assign.getByLabel('완료 확인자').fill('합성확인자');
        await assign.getByLabel('증빙 설명').fill('합성 위치 표시와 현장 조치 대조 완료');
        await assign.getByRole('button', { name: '현장 환류 이력 저장' }).click();
        await panel.getByText(/현장 환류 이력이 기록에 저장/).waitFor();
        saved = await selectedRecord(page);
        assert.deepEqual(saved.riskFollowupEvents[0], first);
        assert.equal(saved.riskFollowupEvents[1].status, 'completed');
        assert.equal(saved.handwrittenAnswers[0].answerText, source);
        const reply = panel.locator('[data-worker-voice-case]');
        await reply.getByLabel('회신·연결 기록자').fill('합성회신자');
        await reply.getByLabel('근로자가 선택한 회신 언어').fill('베트남어');
        const message = 'Đã kiểm tra lan can ở tầng 2.';
        await reply.getByLabel('그 언어로 쓴 회사 답변').fill(message);
        assert.ok(await reply.getByRole('button', { name: /다른 곳이에요/ }).isDisabled());
        await reply.getByRole('button', { name: '실제 전달 완료 기록' }).click();
        await reply.getByText('전달 완료', { exact: true }).filter({visible:true}).first().waitFor();
        await reply.getByLabel('근로자 반응 또는 회신 경로가 없는 사유').fill('다른 통로의 위치를 다시 확인해 주세요.');
        await reply.getByRole('button', { name: /다른 곳이에요/ }).click();
        await page.waitForFunction(async id => {
            const db = await new Promise((resolve, reject) => {
                const request = indexedDB.open('PSI_Enterprise_V4');
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
            try {
                const read = db.transaction('worker_records').objectStore('worker_records').get(id);
                const row = await new Promise((resolve, reject) => {
                    read.onsuccess = () => resolve(read.result);
                    read.onerror = () => reject(read.error);
                });
                return row?.riskFollowupEvents?.at(-1)?.status === 'reopened';
            } finally { db.close(); }
        }, recordId);
        saved = await selectedRecord(page);
        assert.deepEqual(saved.riskFollowupEvents.map(e => e.status), ['open','completed','reopened']);
        assert.deepEqual(saved.workerVoiceEvents.map(e => e.state), ['delivered','disputed']);
        assert.ok(saved.workerVoiceEvents.every(e => e.message === message && e.language === '베트남어'));
        await page.reload();
        await openAnalysis(page, width);
        const weekly = page.locator('[data-worker-voice-weekly]');
        await weekly.locator(':scope > summary').click();
        assert.equal(await weekly.locator('dt').filter({hasText:'현장 확인 중'}).locator('..').locator('dd').innerText(), '1건');
        assert.equal(await weekly.locator('dt').filter({hasText:'이번 주 다시 열린 사건'}).locator('..').locator('dd').innerText(), '1건');
        assert.ok(!(await weekly.innerText()).includes(record.name));
        assert.ok(!(await weekly.innerText()).includes(source));
        assert.deepEqual(errors, []);
        await context.close();
        console.log('PASS worker voice synthetic IndexedDB journey at ' + width + 'px');
    }
} finally { await browser.close(); }
