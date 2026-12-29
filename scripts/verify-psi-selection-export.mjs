import {preview} from 'vite';
const server=await preview({build:{outDir:process.env.PSI_QA_DIST||'dist'},preview:{host:'127.0.0.1',port:4288,strictPort:true}});
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';


import { chromium } from 'playwright';

const base = new URL('http://127.0.0.1:4288/');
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

record.psiBigDataMeta.workerOpinionIntake={kind:'proposal',summary:'비공개합성원문',urgency:'immediate',category:'작업환경·정리정돈',clusterKey:'합성주제'};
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

        page.setDefaultTimeout(24000);
        const panel = page.getByRole('region',{name:'참여 근거 분석'});
        const button = (root,name)=>root.getByRole('button',{name});
        await button(panel,/기록에서 현장 조치까지/).click();

        const make=(date,id,worker,trade,depth,absent=false)=>({...record,id,workerUuid:worker,jobField:trade,date,psiBigDataMeta:{...record.psiBigDataMeta,specificityLevel:depth,submissionCompleteness:absent?'not_submitted':'full'},ra02Metadata:{formCode:'PSI-RA-02',q2ValidationStatus:'valid',q2SelectedHazards:['fall'],q4SiteRequest:trade==='알폼'?'합성 건의':'',q4Status:'provided'}});
        const month=(rows)=>({name:'psi_import_ready.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({records:rows}))});
        const upload=panel.locator('[data-paper-input=json]');
        const oct=month([make('2026-10-30','oct','ID1','철근',1)]);
        const nov=month([make('2026-11-30','nov','ID1','철근',2)]);
        const dec=month([make('2026-12-28','A','ID1','철근',3),make('2026-12-28','B','ID2','철근',2),make('2026-12-28','miss','ID3','알폼',1,true),make('2026-12-29','C','ID3','알폼',2)]);
        await upload.setInputFiles([dec]);
        await panel.getByText(/읽기 전용/).waitFor();
        const dialog=page.locator('dialog.ss-modal:not(.sr-list)');
        const btn=n=>dialog.getByRole('button',{name:n,exact:true});
        await panel.locator('.pi-story').first().click();
        await dialog.waitFor();
        assert.equal(await dialog.getByLabel('분석 회차').inputValue(),'2026-12');
        await btn('그래프·교차분석').click();
        const board=page.getByRole('dialog',{name:'위험성평가 기록 분석'});
        await board.waitFor();
        assert.equal(await board.locator('select#date option').count(),1);
        await board.locator('#cross').click();
        assert.match(await board.innerText().catch(()=>'' )||await board.locator('.cx-grid').innerText(),/직전 회차|같은 현장|전체 대상/);
        await board.locator('#exit').click();
        await btn('월 선택·회차').click();
        assert.match(await dialog.locator('.ap-hero').innerText(),/작성일 2개 · 분석 1회차/);
        assert.match(await dialog.locator('.ap').innerText(),/미제출 1건/);
        await dialog.getByLabel('통계 공종').selectOption('알폼');
        assert.match(await dialog.locator('.ap-hero').innerText(),/날짜 확인분 1건/);
        await btn('전체 초기화').click();
        await dialog.getByLabel('통계 닫기').click();
        await upload.setInputFiles([oct,nov,dec]);
        await panel.locator('.pi-scope').getByText(/집계 5건/).waitFor();
        await panel.locator('.pi-story').first().click();
        await btn('월 선택·회차').click();
        await btn('2026-12').click(); await btn('2026-10').click();
        assert.equal(await dialog.locator('.ap-scroll thead button').count(),2);
        assert.equal(await dialog.locator('.ap-scroll thead button').first().innerText(),'2026-10 ↗');
        await btn('한눈에').click();
        assert.match(await dialog.locator('.so-writing').innerText(),/1쌍/);
        assert(!/합성의견가|synthetic-voice/.test(await dialog.innerText()));
        await dialog.getByLabel('통계 닫기').click();

        if(!await panel.getByText('월별 CSV 저장',{exact:true}).isVisible())await button(panel,/위험인지 분석|월별 분석/).first().click();
        const exp=page.waitForEvent('download');
        await panel.getByText('월별 CSV 저장',{exact:true}).click();
        const csv=await fs.readFile(await(await exp).path(),'utf8');
        await button(panel,/성과 보고/).first().click();
        const dload=page.waitForEvent('download');
        await button(panel,/보고서 저장 · 인쇄용/).click();
        const ht=await fs.readFile(await(await dload).path(),'utf8');

        await panel.getByText(/외부 연동 · 선택한 4건/).click();
        const dl=page.waitForEvent('download');
        await button(panel,/타 프로그램 연동 JSON/).click();
        const payload=JSON.parse(await fs.readFile(await(await dl).path(),'utf8'));
        assert.equal(payload.records.length,4);
        assert(!payload.records.some(row=>row.recordDate.startsWith('2026-11')));
        assert(ht.includes('제출 4건')&&!ht.includes('2026-11'));assert(!csv.includes('2026-11'));assert(csv.includes('2026-10')&&csv.includes('2026-12'));
        await panel.locator('.pi-story').first().click();await btn('월 선택·회차').click();await btn('2026-11').click();
        await dialog.getByLabel('변경 취소').click();assert.match(await panel.locator('.pi-scope').innerText(),/집계 4건/);
        await panel.locator('.pi-story').first().click();await btn('월 선택·회차').click();await dialog.getByLabel('통계 공종').selectOption('알폼');await dialog.getByLabel('통계 닫기').click();
        assert.match(await panel.locator('.pi-scope').innerText(),/집계 1건/);
        await panel.getByText('전체 범위로 변경').click();assert.match(await panel.locator('.pi-scope').innerText(),/집계 5건/);
        const quick=async(text)=>{
            await page.getByRole('button',{name:'빠른 찾기 열기'}).click();
            const finder=page.getByRole('dialog',{name:'빠른 찾기',exact:true});
            await finder.getByRole('searchbox').fill(text);
            await finder.getByRole('option').first().click();
        };
        await quick('통계');
        await dialog.locator('.ap-hero').waitFor();
        await dialog.getByLabel('변경 취소').click();
        await quick('건의');
        const voice=page.locator('[data-psi-suggestion-panel]');
        await voice.getByLabel(/처리 상태 변경/).first().selectOption('replied');
        await voice.getByRole('button',{name:/익명 교육 질문 검토/}).first().click();
        const question=page.getByRole('region',{name:'익명 건의 교육 질문'});
        await question.waitFor();
        assert(!/비공개합성원문|합성의견가|synthetic-voice/.test(await question.innerText()));
        await question.getByRole('button').click();
        await question.getByText(/교육 초안에 반영됨/).waitFor();
        assert.deepEqual(errors,[]); console.log('PASS December JSON, cross, filter, selected months',width);
        await context.close();
    }
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r))}
