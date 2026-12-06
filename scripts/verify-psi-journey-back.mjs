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
        assert.ok(calls.every(op => ['list','usage','events','reports','global-action-register'].includes(op)), JSON.stringify(calls));
        assert.deepEqual(errors, []);
        console.log(`PASS ${width}px: multi-step trail, nested tabs, same globe selection and guarded photo draft`);
        await page.close();
    }
} finally {
    await browser.close();
    await new Promise(resolve => server.httpServer.close(resolve));
}
