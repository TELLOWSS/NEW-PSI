import { chromium } from 'playwright';
import { preview } from 'vite';
import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:4232';
const server = await preview({ preview: { host: '127.0.0.1', port: 4232, strictPort: true } });
const browser = await chromium.launch({ headless: true });
try {
    for (const width of [390, 1440]) {
        const mobile = width < 700;
        const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
        page.setDefaultTimeout(18000);
        await page.addInitScript(mobile => {
            sessionStorage.setItem('isAdminAuthenticated', 'true');
            if (mobile) localStorage.setItem('psi_nexus_workspace_authority_v1', 'field');
        }, mobile);
        const calls = [], errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/*', async route => {
            const request = route.request(), url = new URL(request.url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/qa-bootstrap') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Local synthetic fixture</title>' });
            if (url.pathname === '/api/admin/auth') return route.fulfill({ json: { ok: true, authenticated: true } });
            if (url.pathname === '/api/admin/inspector') {
                const op = request.postDataJSON()?.op;
                calls.push(op);
                if (op === 'global-action-register') return route.fulfill({ json: { ok: true, rows: [], inspectionCount: 0, hasMore: false, nextCursor: null } });
                return route.fulfill({ json: { ok: true, items: [], usage: { projectBytes: 100, uploadCeilingBytes: 900000000 } } });
            }
            if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 403, json: { ok: false } });
            return route.continue();
        });
        const button = name => page.getByRole('button', { name });
        const back = name => button(name).click();
        const tab = name => page.getByRole('tab', { name });
        const selected = async name => assert.equal(await tab(name).getAttribute('aria-selected'), 'true');
        const layer = code => page.locator('.nexus-layer-tabs').getByRole('button', { name: new RegExp('보기 ' + code) }).click();
        const nodeName = name => page.locator('.nexus-stage').getByRole('button', { name, exact: true });
        const openNode = async name => {
            const label = nodeName(name).locator('.nexus-orbit-name');
            await label.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            if (mobile) await label.tap();
            else await label.click();
        };
        await page.goto(origin + '/qa-bootstrap');
        await page.evaluate(async () => {
            await new Promise((resolve, reject) => {
                const request = indexedDB.open('PSI_Enterprise_V4', 2);
                request.onupgradeneeded = () => {
                    request.result.createObjectStore('worker_records', { keyPath: 'id' });
                    request.result.createObjectStore('safety_checks', { keyPath: 'id' });
                };
                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                    const db = request.result;
                    const tx = db.transaction('worker_records', 'readwrite');
                    tx.oncomplete = () => { db.close(); resolve(); };
                    tx.onerror = () => reject(tx.error);
                    tx.objectStore('worker_records').put({
                        id: 'SYNTH-PSI-RETURN', name: '테스트반 합성근로자', filename: 'synthetic-record.png',
                        jobField: '철근', teamLeader: '합성팀', date: '2026-11-30', nationality: '대한민국',
                        safetyLevel: '중급', safetyScore: 65, handwrittenAnswers: [],
                    });
                };
            });
        });
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        if (mobile) await page.getByTestId('psi-home-nexus-tab').click();
        await layer('01');
        await openNode('05 실천약속 업무 열기');
        await selected('3. 환류 · 서명 현황');
        await tab(/한 장 교육자료/).click();
        await selected(/한 장 교육자료/);
        await back(/이전 탭으로 돌아가기/);
        await selected('3. 환류 · 서명 현황');
        await button(/이행체계 증빙 반영/).click();
        await back(/돌아가기 · 교육 환류/);
        await selected('3. 환류 · 서명 현황');
        await back(/구체로 돌아가기/);
        assert.equal(await nodeName('05 실천약속 업무 열기').getAttribute('aria-current'), 'true');

        await layer('02');
        await openNode('02 사고사례 데이터 DB 업무 열기');
        await selected(/동종재해 사례 DB/);
        await tab(/주기별 계도 리포트/).click();
        await selected(/주기별 계도 리포트/);
        await button(/교육 환류 전체 흐름/).click();
        await selected('3. 환류 · 서명 현황');
        await back(/돌아가기 · 동종재해/);
        await selected(/주기별 계도 리포트/);
        await button(/이행 증빙 ZIP/).click();
        await back(/돌아가기 · 동종재해/);
        await selected(/주기별 계도 리포트/);
        await back(/이전 탭으로 돌아가기/);
        await selected(/동종재해 사례 DB/);
        await back(/구체로 돌아가기/);
        assert.equal(await nodeName('02 사고사례 데이터 DB 업무 열기').getAttribute('aria-current'), 'true');

        await openNode('03 AI 사진점검 업무 열기');
        const hub = page.locator('[data-psi-hub="unified-inspection"]');
        const issueTab = /통합 지적 · 개선관제/;
        await hub.locator('.si-quick').waitFor();
        await hub.getByRole('tab', {name:issueTab}).click();
        await selected(issueTab);
        await tab(/본사 · 전현장 사진조치 SLA 관제/).click();
        await selected(/본사 · 전현장 사진조치 SLA 관제/);
        await back(/이전 탭으로 돌아가기/);
        await selected(/현장 통합 지적 · 시정 대장/);
        await back(/이전 탭으로 돌아가기/);
        await hub.locator('.si-quick').waitFor();
        const note = hub.locator('#si-one-photo-note');
        const photo = await page.evaluate(() => {
            const c = document.createElement('canvas');
            c.width=640; c.height=480; c.getContext('2d').fillRect(0,0,640,480);
            return c.toDataURL('image/jpeg').split(',')[1];
        });
        await hub.getByLabel('현장사진 선택',{exact:true}).setInputFiles({name:'qa.jpg',mimeType:'image/jpeg',buffer:Buffer.from(photo,'base64')});
        await note.fill('합성 사진 초안, 뒤로 가기 취소 시 남아 있어야 함');
        page.once('dialog', d => d.dismiss());
        await back(/구체로 돌아가기/);
        assert.match(await note.inputValue(), /합성 사진 초안/);
        page.once('dialog', d => d.accept());
        await back(/구체로 돌아가기/);
        assert.equal(await nodeName('03 AI 사진점검 업무 열기').getAttribute('aria-current'), 'true');
        await openNode('06 조치·재점검·인계 업무 열기');
        const workbench = page.locator('#nexus-closed-loop-workbench');
        const initialWork = await workbench.locator('[role="tab"][aria-selected="true"]').textContent();
        await workbench.getByRole('tab', { name: /건설기계 사용전 사진|건설기계 사진 검토/ }).click();
        await workbench.getByRole('button', { name: /이전 업무함으로 돌아가기/ }).click();
        assert.equal(await workbench.locator('[role="tab"][aria-selected="true"]').textContent(), initialWork);
        await workbench.getByRole('button', { name: /구체로 돌아가기/ }).click();
        if (!mobile) {
            const navItems = page.locator('[data-testid^="psi-nav-"]:visible');
            const identifiers = [...new Set(await navItems.evaluateAll(items =>
                items.map(item => item.dataset.testid).filter(Boolean),
            ))].filter(id => id !== 'psi-nav-safety-nexus');
            assert.ok(identifiers.length >= 7, 'inspect the actual current practitioner menu');
            for (const id of identifiers) {
                await page.getByTestId(id).click();
                const target = id.slice('psi-nav-'.length);
                await page.locator(`#psi-main-content[data-psi-active-feature="${target}"]`).waitFor();
                await back(/구체로 돌아가기/);
                assert.equal(await nodeName('06 조치·재점검·인계 업무 열기').getAttribute('aria-current'), 'true');
            }
            console.log('PASS visible practitioner menu and return: ' + identifiers.join(', '));
        }
        // A tab change on the home page is a real, reversible step.
        const ops = page.getByTestId('psi-home-ops-tab');
        const sphere = page.getByTestId('psi-home-nexus-tab');
        await ops.click();
        await sphere.click();
        await back(/이전 탭으로 돌아가기/);
        assert.equal(await ops.getAttribute('aria-selected'), 'true');
        if (!mobile) {
            await button('상세 분석 대시보드').click();
            // A stale legacy URL filter must not stack with an explicit contextual handoff.
            await page.evaluate(() => history.replaceState(history.state, '', '?harnessFilter=approval-backlog&harnessTrade=synthetic#journey'));
            await button(/식별 보완 필요 데이터/).click();
            await page.getByText(/식별 보완 필요 데이터 필터링 중/).waitFor();
            const search = page.getByPlaceholder('근로자 이름·공종·팀으로 검색...');
            await search.fill('합성근로자');
            const photoSelect = page.locator('select').filter({ has: page.locator('option[value="missing-photo"]') });
            await photoSelect.selectOption('missing-photo');
            await button('식별 보완 하위데이터 보기').click();
            await page.getByTestId('psi-nav-settings').click();
            assert.match(page.url(), /#journey$/);
            assert.doesNotMatch(page.url(), /harnessFilter|harnessTrade/);
            await back(/돌아가기 · 근로자/);
            await page.getByText(/식별 보완 필요 데이터 필터링 중/).waitFor();
            await button('식별 보완 하위데이터 접기').waitFor();
            assert.equal(await search.inputValue(), '합성근로자');
            assert.equal(await photoSelect.inputValue(), 'missing-photo');
            await back(/돌아가기 · 위험관리 홈/);
            assert.equal(await ops.getAttribute('aria-selected'), 'true');
            await page.getByTestId('psi-nav-worker-management').click();
            await search.waitFor();
            assert.equal(await search.inputValue(), '');
            assert.equal(await page.getByText(/식별 보완 필요 데이터 필터링 중/).count(), 0);
            await back(/돌아가기 · 위험관리 홈/);
            await button(/식별 보완 필요 데이터/).waitFor();
            await button(/기본 보드로 돌아가기|통합 보드로 돌아가기|기본 운영 보드/).click();
        }

        await button('위험성평가 원문 확인 화면으로 이동').click();
        const drawer = page.locator('details.psi-ocr-utility-drawer').filter({ has: page.getByText('전체 기록·상세 관리', { exact: true }) });
        await drawer.locator(':scope > summary').click();
        const records = page.locator('#ocr-record-workspace');
        if (mobile) await records.getByRole('button', { name: '상세 기록 목록 펼치기', exact: true }).click();
        const report = records.getByRole('button', { name: mobile ? '교육 리포트' : '교육 리포트 열기', exact: true });
        await report.click();
        await page.locator('[data-psi-active-feature="individual-report"]').waitFor();
        await back(/돌아가기 · 위험성평가/);
        await report.waitFor();
        assert.equal(await drawer.getAttribute('open'), '');
        await back(/돌아가기 · 위험관리 홈/);
        assert.equal(await ops.getAttribute('aria-selected'), 'true');
        console.log(`PASS ${width}px: home tab history and OCR record-list → individual report → same open list`);
        assert.ok(calls.every(op => ['list','usage','events','reports','global-action-register'].includes(op)), JSON.stringify(calls));
        assert.deepEqual(errors, []);
        console.log(`PASS ${width}px: multi-step trail, nested tabs, same globe selection and guarded photo draft`);
        await page.close();
    }
} finally {
    await browser.close();
    await new Promise(resolve => server.httpServer.close(resolve));
}
