import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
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
    for (const width of [320, 390, 1440]) {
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
        const month = (id,date,answer)=>({name:'psi_import_ready.json',mimeType:'application/json',
            buffer:Buffer.from(JSON.stringify({records:[{...record,id,date,psiBigDataMeta:{...record.psiBigDataMeta,formCode:'FORM-1'},
                handwrittenAnswers:[{questionNumber:'2',answerText:'example',koreanTranslation:'추락'},{questionNumber:'4',answerText:'example',koreanTranslation:answer}]}]}))});
        const upload = panel.locator('[data-paper-input=json]');
        await upload.setInputFiles([month('a','2026-01-08','대책'),month('b','2026-02-08','대책')]);
        await panel.getByText(/읽기 전용/).waitFor();
        assert.match(await panel.locator('.pe-measure').innerText(),/0.0%/);
        await button(panel,/대조할 기록/).click();
        await panel.locator('summary').filter({hasText:'분석 조건'}).click();
        await panel.getByLabel('양식',{exact:false}).filter({visible:true}).first().selectOption('FORM-1');
        await button(panel,/우선 검토 목록 열기 · 추락 원문 대조 · 2건/).click();
        assert.equal(await panel.locator('.pe-records li').count(),2);
        assert.match(await panel.locator('.pe-records h4').innerText(),/추락 원문 대조/);
        assert.equal(await button(panel,/기록 열기/).count(),0);
        assert.ok(!(await panel.innerText()).includes(record.name));
        await button(panel,/월별 분석/).click();
        const download = page.waitForEvent('download');
        await button(panel,/CSV 저장/).click();
        const csv = await (await import('node:fs/promises')).readFile(await (await download).path(),'utf8');
        assert.ok(csv.includes('추락·대책 동시 언급') && !csv.includes('synthetic q4') && !csv.includes(record.name));
        assert.ok(await panel.evaluate(root=>root.scrollWidth <= root.clientWidth+1));
        await button(panel,/월별 분석/).click();
        await upload.setInputFiles([month('a','2026-01-08','대책'),month('b','2026-02-08','안전고리')]);
        await panel.locator('.pe-measure').getByText('50.0%').waitFor();
        if (width<640) {
            await panel.locator('.pe-trend').scrollIntoViewIfNeeded();
            await page.locator('[data-psi-floating-top]').waitFor({state:'hidden'});
            assert.ok(await button(panel,/맨 위로/).isVisible());
        }
        await button(panel,/2026-02/).click();
        assert.match(await panel.locator('.pe-measure').innerText(),/100.0%/);
        await button(panel,/분자/).click();
        assert.match(await panel.locator('.pe-records').innerText(),/2026-02-08/);
        assert.doesNotMatch(await panel.locator('.pe-records').innerText(),/2026-01-08/);
        await button(panel,/전체 기간/).click();
        await panel.locator('.pe-statbar select').selectOption('request');
        assert.match(await panel.locator('.pe-measure').innerText(),/산출 보류/);
        await page.evaluate(()=>document.documentElement.classList.add('dark'));
        assert.ok(await panel.evaluate(root=>root.scrollWidth <= root.clientWidth+1));
        await page.evaluate(()=>document.documentElement.classList.remove('dark'));
        await button(panel,/PSI 기록으로 복귀/).click();
        assert.match(await button(panel,/현장 개선요청률/).innerText(),/100.0%/);
        await button(panel,/자료 가져오기/).click();
        const finalDir=await fs.mkdtemp(path.join(os.tmpdir(),'psi-synthetic-'));
        const image=await page.evaluate(()=>{
            const c=document.createElement('canvas');c.width=600;c.height=800;
            const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,600,800);
            ctx.fillStyle='#144854';ctx.font='bold 28px sans-serif';ctx.fillText('PSI    근로자 위험성평가',36,68);
            ctx.font='20px sans-serif';ctx.fillText('검증용 예시      ·      01',36,120);
            for(const [i,text] of ['2.   단부 추락','4.   안전고리 체결'].entries()){
                ctx.strokeStyle='#aac4c9';ctx.strokeRect(34,155+i*180,532,170);
                ctx.fillText(text,52,220+i*180);
            }
            return c.toDataURL('image/jpeg');
        });
        const paper={...record,originalImage:image,psiBigDataMeta:{...record.psiBigDataMeta,formCode:'FORM-1',pageIndex:1,languageCode:'KO'},
            handwrittenAnswers:[{questionNumber:'2',answerText:'단부 추락',koreanTranslation:'단부 추락'},{questionNumber:'4',answerText:'안전고리 체결',koreanTranslation:'안전고리 체결'}]};
        for(const dir of ['stage2_test_roster_final','stage2_partial']){
            const location=path.join(finalDir,dir);
            await fs.mkdir(location);
            await fs.writeFile(path.join(location,'psi_import_ready.json'),JSON.stringify({records:[paper,{...paper,id:'missing',originalImage:''}]}));
        }
        const folder=panel.locator('[data-paper-input=folder]');
        await folder.setInputFiles(finalDir);
        await panel.locator('.pw-progress').getByText('0 / 2건').waitFor();
        const quick=panel.locator('[data-instant-analysis]');
        assert.match(await quick.innerText(),/대조 전 2건/);
        assert.ok(await quick.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
        await button(panel,/대조 시작/).click();
        const desk=page.getByRole('dialog',{name:'수기 원본 검증'});
        await desk.locator('img').waitFor();
        await button(desk,/화면 가리기/).click();
        assert.equal(await desk.locator('img').count(),0);
        await button(desk,/다시 보기/).click();
        await button(desk,/^확대$/).click();
        await button(desk,/한 장/).click();
        assert.ok(await desk.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await button(desk,/대조 일치/).click();
        await desk.getByText(/이미지가 없어/).waitFor();
        assert.ok(await button(desk,/대조 일치/).isDisabled());
        await button(desk,/보류/).click();
        await button(desk,/직전 취소/).click();
        await button(desk,/수정 필요/).click();
        const saved=page.waitForEvent('download');
        await button(desk,/판정 저장/).click();
        const savedPath=await (await saved).path();
        const body=await fs.readFile(savedPath,'utf8');
        assert.equal(JSON.parse(body).decisions.length,2);
        assert.ok(!body.includes(record.name)&&!body.includes('단부 추락')&&!body.includes('data:image'));
        await button(desk,/닫기/).click();
        assert.match(await quick.innerText(),/대조·승인 1건/);
        assert.match(await quick.innerText(),/수정 필요·보류·반려 1건/);
        await button(panel,/자료 가져오기/).click();
        await folder.setInputFiles(finalDir);
        await panel.locator('.pw-progress').getByText('0 / 2건').waitFor();
        await panel.locator('[data-paper-input=decisions]').setInputFiles(savedPath);
        await panel.locator('.pw-progress').getByText('2 / 2건').waitFor();
        await button(panel,/성과 보고/).click();
        await panel.getByLabel('대조 일치 기록만 집계').check();
        assert.match(await panel.locator('.pw-report-head').innerText(),/제출 1건/);
        const reportReady=page.waitForEvent('download');
        await button(panel,/보고서 저장/).click();
        const report=await fs.readFile(await (await reportReady).path(),'utf8');
        assert.ok(report.includes('대조 일치분')&&!report.includes(record.name)&&!report.includes('data:image'));
        await button(panel,/PSI 기록으로 복귀/).click();
        const draft={...record,id:'draft-third',reviewStatus:'PENDING',secondPassStatus:'DONE',
            ra02Metadata:{formCode:'PSI-RA-02',q2SelectedHazards:['fall'],q2ValidationStatus:'valid',
                q3SiteCheckNeed:'needed',q4SiteRequest:'synthetic request',q4Status:'provided'}};
        await button(panel,/자료 가져오기/).click();
        await upload.setInputFiles({name:'psi_import_ready.json',mimeType:'application/json',
            buffer:Buffer.from(JSON.stringify({records:[draft]}))});
        await quick.getByText(/개선란 기재 중 요청 판정 대기 1건/).waitFor();
        assert.match(await quick.innerText(),/관리자 요청 확인 0건/);
        assert.doesNotMatch(await quick.innerText(),/synthetic request/);
        await button(quick,/개선 요청란 기재/).click();
        assert.match(await panel.locator('.pe-measure').innerText(),/100.0%/);
        await panel.locator('.pe-statbar select').selectOption('request');
        assert.match(await panel.locator('.pe-measure').innerText(),/산출 보류/);
        assert.deepEqual(errors,[]);
        console.log('PASS PSI evidence',width);
        await context.close();
    }
} finally {await browser.close();}
