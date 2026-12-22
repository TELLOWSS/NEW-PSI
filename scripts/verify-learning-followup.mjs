import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.PSI_UI_URL || 'http://127.0.0.1:4196/');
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
        await page.getByRole('dialog', { name: '전체 메뉴' }).getByTestId('psi-nav-education-return').click();
    } else {
        await page.locator('.psi-sidebar nav').getByTestId('psi-nav-education-return').click();
    }
    await page.getByRole('tab',{name:/환류 · 서명 현황/}).click();
    await page.getByRole('button',{name:'근로자 의견 분석',exact:true}).click();
    await page.locator('.lr-entry').waitFor();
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
    for (const width of [1440, 390, 320]) {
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
        await page.evaluate(()=>localStorage.setItem('psi_user_role_preset_v1','hq'));
        await page.reload();
        await openAnalysis(page, width);

        page.setDefaultTimeout(10000);
        const panel=page.locator('.lr-panel');
        const enter=async()=>{
            await page.locator('.lr-entry>button').click();
            assert.equal(await panel.getAttribute('data-learning-view'),'hq');
            assert.equal(await panel.getByText('확인 등록',{exact:true}).count(),0);
            assert.ok(!(await panel.innerText()).includes(record.name));
            assert.ok(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth+1),'HQ width '+width);
            await panel.getByRole('button',{name:'답변 언어별'}).click();
            await panel.getByRole('button',{name:'현장소장·관리자'}).click();
            assert.equal(await panel.getAttribute('data-learning-view'),'field');
            assert.ok(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth+1),'field width '+width);
            const queue=panel.locator('[data-learning-queue] button').first();
            await queue.click();
            await panel.locator('.lr-content>section>label>select').selectOption(recordId);
            await panel.locator('.lr-check>summary').click();
        };
        const answer=async phase=>{
            const check=panel.locator('.lr-check form');
            if(phase==='after') await check.getByLabel('오늘 진행한 교육').selectOption({index:1});
            await check.getByLabel('실제 답변 언어').selectOption('VI');
            await check.getByText(/Vì sao chúng/).waitFor();
            await check.getByLabel('표현 방법').selectOption('drawing');
            await check.getByLabel('통역을 이용했습니다').check();
            for(const label of ['작성 목적','위험과 원인','예방 행동']) {
                await check.getByLabel(label,{exact:true}).selectOption(phase==='before'&&label==='작성 목적'?'guided':'independent');
            }
            await check.getByLabel('확인자',{exact:true}).fill('합성관리');
            await check.locator('textarea').fill('합성 장면과 근거 검증 테스트');
            await check.getByLabel(/당사자와 확인/).check();
            if(phase==='transfer')await check.getByLabel(/이전과 다른 작업/).check();
            await check.locator('button').click();
            await panel.locator('.lr-check [role=status]').filter({hasText:/저장했습니다/}).waitFor();
        };
        await enter();
        const practice=panel.locator('[data-worker-practice-verification]>form');
        assert.equal(await practice.getByLabel('연결 문항').inputValue(),'4');
        assert.ok(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth+1),'width '+width);
        await answer('before');
        await panel.getByText(/실제 교육을/).waitFor();
        await practice.getByLabel('확인 관리자').fill('합성관리');
        await practice.getByLabel(/교육 회차/).fill('TEST-001');
        await practice.locator('textarea').fill('합성 교육 회차 전달 검증');
        await practice.locator('button[type=submit]').click();
        await answer('after');
        await panel.getByText(/오늘은 아래에서/).waitFor();
        await practice.getByLabel('확인 단계').selectOption('field_check');
        await practice.getByLabel(/이 관찰을 연결/).check();
        await practice.getByLabel(/현장 관찰 증빙/).fill('TEST-OBS');
        await practice.locator('textarea').fill('합성 현장 관찰 사례 입력');
        await practice.locator('button[type=submit]').click();
        await panel.getByText('누적 이력 2회').waitFor();
        const result=await selectedRecord(page);
        assert.equal(result.learningChecks.length,2);
        assert.equal(result.practiceVerificationEvents[1].learningCheckId,result.learningChecks[1].id);
        assert.equal(result.handwrittenAnswers[0].answerText,source);
        await page.clock.setFixedTime(new Date(Date.now()+86400000));
        await page.reload();
        await openAnalysis(page,width);
        await enter();
        await answer('transfer');
        await panel.getByText('배움과 변화',{exact:true}).click();
        await panel.locator('[data-learning-chain]').getByText(/후속 관찰 미확인 1건/).waitFor();
        await page.clock.setFixedTime(new Date(Date.now()+86400000+60000));
        await panel.getByRole('button',{name:/실천 관찰 1건/}).click();
        await panel.locator('.lr-content>section>label>select').selectOption(recordId);
        await panel.locator('.le-history').getByText('다음 작업 확인 후 관찰').waitFor();
        await practice.getByLabel('확인 단계').selectOption('field_check');
        await practice.getByLabel(/이 관찰을 연결/).check();
        await practice.getByLabel('확인 관리자').fill('합성관리');
        await practice.getByLabel(/현장 관찰 증빙/).fill('TEST-LATER');
        await practice.locator('textarea').fill('합성 다음 작업 관찰 사례 입력');
        await practice.locator('button[type=submit]').click();
        await panel.getByText('누적 이력 3회').waitFor();
        await panel.getByText('배움과 변화',{exact:true}).click();
        await panel.locator('[data-learning-chain]').getByText(/1 \/ 1건 · 100.0%/).waitFor();
        await panel.getByRole('button',{name:'위험과 원인'}).click();
        await panel.getByRole('button',{name:'작성 목적'}).click();
        await panel.getByText('직후부터 유지',{exact:true}).waitFor();
        await panel.getByRole('button',{name:'경영진·본사'}).click();
        assert.ok(!(await panel.innerText()).includes(record.name));
        assert.ok(await panel.evaluate(p=>p.scrollWidth<=p.clientWidth+1),'completed width '+width);
        if(process.env.PSI_LAYOUT_DIR)await panel.screenshot({path:process.env.PSI_LAYOUT_DIR+'/learning-'+width+'.png'});
        await panel.getByText('교육 전후와 실천',{exact:true}).click();
        await panel.getByText(/1 \/ 1건 · 100.0%/).first().waitFor();
        assert.match(await panel.innerText(),/현장 관찰도 긍정적인 사례\s+1 \/ 1건/);
        assert.equal((await selectedRecord(page)).learningChecks.length,3);
        await page.evaluate(()=>{
            localStorage.setItem('psi_user_role_preset_v1','site-chief');
            window.dispatchEvent(new Event('psi:userRolePresetChanged'));
        });
        await page.locator('[data-learning-view="field"]').waitFor();
        await page.evaluate(()=>{
            localStorage.setItem('psi_nexus_workspace_authority_v1','field');
            window.dispatchEvent(new Event('psi-nexus-authority-updated'));
        });
        await page.locator('[data-learning-view="field"]').waitFor();
        await panel.getByText(/담당 현장 ·/).waitFor();
        assert.equal(await panel.getByRole('button',{name:'경영진·본사'}).count(),0);
        assert.equal(await panel.getByLabel('확인 현장').count(),0);
        assert.ok(!(await panel.innerText()).includes(record.name));
        assert.deepEqual(errors,[]);
        await context.close();
        console.log('PASS',width,'education, observation, reload, transfer');
    }
} finally {await browser.close();}
