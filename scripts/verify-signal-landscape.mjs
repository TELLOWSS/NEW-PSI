import {chromium} from 'playwright';
import {preview} from 'vite';
import assert from 'node:assert/strict';

const server=await preview({build:{outDir:process.env.PSI_QA_DIST || 'dist'},preview:{port:4193,strictPort:true,host:'127.0.0.1'}});
const base='http://127.0.0.1:4193';
const browser=await chromium.launch();
try {
    for (const width of [1440,390]) {
        const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.route('**/*',route=>{
            const u=new URL(route.request().url());
            if(u.origin!==base)return route.abort();
            if(u.pathname==='/api/admin/auth')return route.fulfill({json:{ok:true,authenticated:true}});
            if(u.pathname.startsWith('/api/'))return route.fulfill({status:503,body:'SYNTHETIC_OFFLINE'});
            return route.continue();
        });
        page.setDefaultTimeout(15000);
        page.setDefaultNavigationTimeout(60000);
        await page.addInitScript(()=>localStorage.setItem('psi_ui_composition_v1',JSON.stringify({version:4,
            sidebarOrder:['dashboard','survey-intelligence','predictive-analysis','accident-bigdata','ocr-analysis'],hiddenSidebarPages:[]})));
        await page.goto(base,{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>document.documentElement.dataset.psiMounted==='1');
        const nav=async id=>{
            if(width<640) {
                await page.getByRole('navigation',{name:'모바일 하단 탐색'}).getByRole('button',{name:'더보기'}).click();
                await page.getByRole('dialog',{name:'전체 메뉴'}).getByTestId('psi-nav-'+id).click();
            } else await page.locator('.psi-sidebar nav').getByTestId('psi-nav-'+id).click();
        };
        await nav('ocr-analysis');
        const panel=page.getByRole('region',{name:'참여 근거 분석'});
        await panel.getByRole('button',{name:/기록에서 현장 조치까지/}).click();
        const file=(id,date)=>({name:'psi_import_ready.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({records:[{
            id,name:'합성검증',jobField:'형틀',date,teamLeader:'합성팀',language:'KO',nationality:'한국',siteId:'synthetic',
            safetyScore:75,safetyLevel:'중급',ocrStatus:'SUCCESS',reviewStatus:'PENDING',strengths:[],weakAreas:[],suggestions:[],
            psiBigDataMeta:{languageCode:'KO',formCode:'FORM-1',submissionCompleteness:'full',standardHazards:['fall','cut']},
            handwrittenAnswers:[{questionNumber:'2',answerText:'추락'},{questionNumber:'4',answerText:'안전고리 체결'},{questionNumber:'5',answerText:'조심'}],
        }]}))});
        await panel.locator('[data-paper-input=json]').setInputFiles([file('case-a','2024-01-10'),file('case-b','2024-02-10')]);
        await panel.getByText(/읽기 전용/).first().waitFor();
        await nav('accident-bigdata');
        const hub=page.locator('[data-psi-hub="unified-evidence"]');
        await hub.getByText(/수기 작업대 2건/).waitFor();
        await hub.getByRole('tab',{name:/빅데이터 대시보드/}).click();
        await hub.getByText('아직 축적된 사고 빅데이터가 없습니다').waitFor();
        assert.equal(await hub.getByText('누적 사고 사례',{exact:true}).count(),0);
        await hub.getByRole('tab',{name:/현장·공종·근로자 통계/}).click();
        await hub.getByText(/전체 기간 · 실무 제출 2건/).waitFor();
        const view=page.locator('.psi-land');
        await view.locator('.sl-info h4').waitFor();
        console.log(width,'workspace only',await view.locator('.sl-info h4').innerText());
        for(const [id,kind] of [['survey-intelligence','voice'],['predictive-analysis','hazard']]){
            await nav(id);
            await page.locator('[data-lens="'+kind+'"] .sl-info h4').waitFor();
            console.log(width,kind,await view.locator('.sl-info h4').innerText());
            await view.getByRole('button',{name:'전체 수치표'}).click();
            const cells=await view.locator('tbody button').allInnerTexts();
            assert.equal(cells.reduce((a,b)=>a+Number(b),0),kind==='voice'?2:4);
            await view.getByRole('button',{name:/선택한 응답 확인/}).click();
            assert.equal(await view.locator('article').count(),2);
            await view.getByLabel('분석 월').selectOption('2024-02');
            await view.getByRole('button',{name:/선택한 응답 확인/}).click();
            assert.equal(await view.locator('article').count(),1);
            assert.doesNotMatch(await view.locator('article').innerText(),/2024-01/);
            assert.ok(await view.evaluate(e=>e.getBoundingClientRect().right<=window.innerWidth+1));
        }
        await page.evaluate(()=>localStorage.setItem('psi_accident_bigdata_v1','{'));
        await nav('accident-bigdata');
        await hub.getByText(/사고 사례 저장소를 확인할 수 없어/).waitFor();
        assert.equal(await hub.getByText('누적 사고 사례',{exact:true}).count(),0);
        await nav('survey-intelligence');
        await page.locator('[data-lens="voice"]').waitFor();
        await page.evaluate(()=>localStorage.setItem('psi_accident_bigdata_v1', JSON.stringify([{
            id:'test',occurredDate:'2024-02-01',siteName:'합성',sourceContractor:'합성',jobField:'형틀',
            hazardType:'추락',severity:'아차사고',workTask:'test',preWorkCheckpoints:[],summary:'test',
            causes:[],preventiveMeasures:[],sourceType:'manual',createdAt:'2024-02-01',updatedAt:'2024-02-01'
        }])));
        await nav('accident-bigdata');
        const kpi=hub.getByText('누적 사고 사례',{exact:true}).locator('..');
        await kpi.waitFor();
        assert.match(await kpi.innerText(),/1건/);
        console.log(width,'case DB empty, read error, one case PASS');
        assert.deepEqual(errors,[]);
        await page.close();
    }
} finally {await browser.close(); await server.close()}
