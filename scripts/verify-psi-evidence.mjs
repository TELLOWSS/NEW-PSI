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
    siteId: 'synthetic-test',
    psiBigDataMeta: {formCode:'PSI-RA-02',languageCode:'VI',submissionCompleteness:'full'},
    ocrStatus: 'SUCCESS', reviewStatus: 'PENDING', safetyScore: 65, safetyLevel: '중급',
    aiInsights: '형틀 작업 전 난간을 확인하세요.', aiInsights_native: 'Kiểm tra lan can.',
    strengths: [], strengths_native: [], weakAreas: [], weakAreas_native: [],
    suggestions: [], suggestions_native: [], improvement: '', improvement_native: '',
};

async function openAnalysis(page, width) {
    await page.waitForFunction(() => document.documentElement.dataset.psiMounted === '1');
    if (width < 640) {
        await page.getByRole('navigation', { name: '모바일 하단 탐색' }).getByRole('button', { name: '더보기' }).click();
        await page.getByRole('dialog', { name: '전체 메뉴' }).getByTestId('psi-nav-ocr-analysis').click();
    } else {
        await page.locator('.psi-sidebar nav').getByTestId('psi-nav-ocr-analysis').click();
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


record.handwrittenAnswers.push({questionNumber:'4',answerText:'synthetic q4',koreanTranslation:'합성 개선 요청',nativeTranslation:''});
const browser = await chromium.launch();
try {
    for (const width of [390, 1440]) {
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

        page.setDefaultTimeout(12000);
        const panel = page.getByRole('region',{name:'참여 근거 분석'});
        const button = (root,name)=>root.getByRole('button',{name});
        await button(panel,/기록에서 현장 조치까지/).click();
        assert.equal(await panel.locator('select').first().isVisible(),false);
        await button(panel,/우선 검토 목록 열기/).click();
        await button(panel,/기록 열기/).click();
        const card = page.locator('[data-worker-voice-card]');
        await button(card,/4번 원문 보기/).click();
        await button(card,/현장 요청 확인/).click();
        await card.getByText(/기록을 저장했습니다/).waitFor();
        assert.equal((await selectedRecord(page)).handwrittenAnswers[1].evidenceReview.decision,'request');
        await page.reload();
        await openAnalysis(page,width);
        await button(panel,/기록에서 현장 조치까지/).click();
        assert.match(await button(panel,/현장 개선요청률/).innerText(),/100.0%/);
        await button(panel,/조치 연결 전 1/).click();
        const month = (id)=>({name:'psi_import_ready.json',mimeType:'application/json',
            buffer:Buffer.from(JSON.stringify({records:[{...record,id,psiBigDataMeta:{...record.psiBigDataMeta,formCode:'FORM-1'},
                handwrittenAnswers:[{questionNumber:'2',answerText:'example',koreanTranslation:'추락'},{questionNumber:'4',answerText:'example',koreanTranslation:'대책'}]}]}))});
        await panel.locator('input[type=file]').setInputFiles([month('a'),month('b')]);
        await panel.getByText(/읽기 전용/).waitFor();
        await panel.locator('summary').filter({hasText:'분석 조건'}).click();
        await panel.getByLabel('양식',{exact:false}).filter({visible:true}).first().selectOption('FORM-1');
        assert.match(await button(panel,/^추락 원문 대조/).innerText(),/2/);
        assert.equal(await button(panel,/기록 열기/).count(),0);
        assert.ok(!(await panel.innerText()).includes(record.name));
        const download = page.waitForEvent('download');
        await button(panel,/CSV 저장/).click();
        const csv = await (await import('node:fs/promises')).readFile(await (await download).path(),'utf8');
        assert.ok(csv.includes('추락·대책 동시 언급') && !csv.includes('synthetic q4') && !csv.includes(record.name));
        assert.ok(await panel.evaluate(root=>root.scrollWidth <= root.clientWidth+1));
        await button(panel,/PSI 기록으로 복귀/).click();
        assert.match(await button(panel,/현장 개선요청률/).innerText(),/100.0%/);
        assert.deepEqual(errors,[]);
        console.log('PASS PSI evidence',width);
        await context.close();
    }
} finally {await browser.close();}
