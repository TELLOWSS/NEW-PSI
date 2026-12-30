#!/usr/bin/env node
/**
 * Formal Playwright E2E verifier for <WorkerBatchCertificatePrint />.
 *
 * Verifies the pre-writing batch handout print portal using synthetic workers
 * (no dependency on real worker scans or external datasets):
 *  - Prints ONLY 1 page per worker (exact 5 pages for 5 entries; no admin appendix)
 *  - Cleanly mounts into document.body (.report-batch-print-portal) and unmounts cleanly
 *  - Zero vertical overflow on every sheet (scrollHeight <= clientHeight + 2)
 *  - Zero Hangul leakage on all foreign worker sheets
 *  - Zero placeholder IDs or internal review memo leakage
 *
 * Usage:
 *   npm run qa:worker-batch-print
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const req = createRequire(path.join(repoRoot, 'package.json'));

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'psi-worker-batch-print-'));
const appDir = path.join(workDir, 'app');
const outDir = path.join(workDir, 'dist');
fs.mkdirSync(appDir, { recursive: true });

const distAssets = path.join(repoRoot, 'dist', 'assets');
const cssFiles = fs.existsSync(distAssets) ? fs.readdirSync(distAssets).filter((f) => f.endsWith('.css')) : [];
if (cssFiles.length === 0) {
  console.error('[qa:worker-batch-print] FAIL: dist/assets/*.css not found. Run `npm run build` first.');
  fs.rmSync(workDir, { recursive: true, force: true });
  process.exit(1);
}
const builtCss = cssFiles.map((f) => fs.readFileSync(path.join(distAssets, f), 'utf8')).join('\n');

const syntheticScanSvg = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
    <rect width="800" height="520" fill="#f8fafc" stroke="#94a3b8" stroke-width="6"/>
    <text x="40" y="64" font-family="sans-serif" font-size="26" font-weight="700" fill="#334155">Synthetic Batch Handout Preview</text>
  </svg>`,
  'utf8',
).toString('base64')}`;

const indexHtml = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
${builtCss}
html, body { margin: 0; padding: 0; background: #fff; }
</style>
</head>
<body>
<div id="root"></div>
<script type="module" src="./main.tsx"></script>
</body>
</html>`;

const mainTsx = `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WorkerBatchCertificatePrint } from ${JSON.stringify(path.join(repoRoot, 'components/report/WorkerBatchCertificatePrint.tsx'))};

const SYNTH_IMG = ${JSON.stringify(syntheticScanSvg)};

const makeRec = (p: any) => ({
  id: p.id,
  worker_uuid: 'w-' + p.id,
  name: p.name,
  jobField: p.job,
  date: '2026-12-28',
  nationality: p.nat,
  language: p.lang,
  safetyScore: p.score,
  safetyLevel: p.score >= 80 ? '고급' : p.score >= 60 ? '중급' : '초급',
  strengths: ['작업 위험요인을 스스로 기재함'],
  weakAreas: [],
  improvement: '',
  suggestions: ['원본 이미지와 대조해 성명·공종 확인 후 빅데이터 확정'],
  aiInsights: '[PSI-RA-02 / 테스트] 작성률 100%',
  selfAssessedRiskLevel: '중',
  fullText: '',
  koreanTranslation: '',
  originalImage: p.withImg ? SYNTH_IMG : '',
  handwrittenAnswers: [
    { questionNumber: '1', answerText: p.q1, koreanTranslation: p.q1 },
    { questionNumber: '2', answerText: p.q2, koreanTranslation: p.q2 },
    { questionNumber: '4', answerText: p.q4, koreanTranslation: p.q4 },
  ],
  ra02Metadata: {
    formCode: 'PSI-RA-02',
    q2SelectedHazards: ['fall', 'falling-object'],
  },
  psiBigDataMeta: {
    formCode: 'PSI-RA-02',
    projectPhase: '3차',
    standardHazards: ['fall', 'falling-object'],
    completionRate: 75,
    specificityLevel: 2,
    blankQuestions: [3],
    workerOpinionIntake: p.proposal
      ? { kind: 'proposal', isProposal: true, summary: '난간 보강 요청', urgency: 'immediate', method: 'ai_precomputed' }
      : undefined,
  },
});

const ENTRIES = [
  { id: 'b-ko', name: '김영희', nat: '대한민국', lang: 'ko', job: '견출', score: 82, q1: '101동 4층 외부 작업', q2: '추락, 낙하', q4: '안전고리 선체결', withImg: true, proposal: true },
  { id: 'b-vi', name: 'TRAN VAN B', nat: '베트남', lang: 'vi', job: '정리', score: 70, q1: 'Dọn dẹp tầng 4', q2: 'Ngã cao, vật rơi', q4: 'Móc dây an toàn', withImg: false, proposal: false },
  { id: 'b-my', name: '미확인_検수필요_12', nat: '미얀마', lang: 'my', job: '할석', score: 58, q1: 'အထပ် ၄ အလုပ်', q2: 'အမြင့်မှ ပြုတ်ကျခြင်း', q4: 'ခါးပတ်ချိတ်ပါ', withImg: false, proposal: false },
  { id: 'b-km', name: 'CHEA S.', nat: '캄보디아', lang: 'km', job: '조공', score: 66, q1: 'ជាន់ទី ៤ ការងារ', q2: 'ធ្លាក់ពីទីខ្ពស់', q4: 'ថ្ពក់ខ្សែសុវត្ថិភាព', withImg: false, proposal: false },
  { id: 'b-ru', name: 'PETROV A.', nat: '러시아', lang: 'ru', job: '유도원', score: 78, q1: 'Этаж 4, работа снаружи', q2: 'Падение с высоты', q4: 'Пристегнуть страховку', withImg: false, proposal: true },
].map((p) => {
  const rec = makeRec(p) as any;
  return { record: rec, history: [rec] };
});

function App() {
  const [open, setOpen] = useState(true);
  return (
    <div id="app-shell">
      <button id="toggle-batch" onClick={() => setOpen((v) => !v)}>toggle</button>
      {open && <WorkerBatchCertificatePrint entries={ENTRIES} />}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
`;

let browser;
let server;

try {
  fs.writeFileSync(path.join(appDir, 'index.html'), indexHtml, 'utf8');
  fs.writeFileSync(path.join(appDir, 'main.tsx'), mainTsx, 'utf8');

  const { build } = await import(pathToFileURL(req.resolve('vite')).href);
  await build({
    configFile: false,
    root: appDir,
    base: './',
    logLevel: 'warn',
    resolve: {
      alias: {
        react: path.join(repoRoot, 'node_modules/react'),
        'react-dom': path.join(repoRoot, 'node_modules/react-dom'),
        recharts: path.join(repoRoot, 'node_modules/recharts'),
      },
    },
    build: { outDir, emptyOutDir: true },
  });

  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  server = http.createServer((reqObj, res) => {
    const urlPath = (reqObj.url || '/').split('?')[0];
    const filePath = path.join(outDir, urlPath === '/' ? 'index.html' : urlPath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      res.writeHead(200, { 'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.writeHead(404);
      res.end('Not found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  let chromium;
  try {
    ({ chromium } = req('playwright'));
  } catch {
    ({ chromium } = req('@playwright/test'));
  }

  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 1400 } });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.report-batch-print-portal [data-report-page="true"]', { state: 'attached' });
  await page.evaluate(() => {
    document.body.dataset.reportBatchPrint = 'true';
  });
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(async () => {
    for (let i = 0; i < 24; i += 1) await new Promise((r) => requestAnimationFrame(r));
  });

  const pdfPath = path.join(workDir, 'batch_handout.pdf');
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
  const pdfBytes = fs.readFileSync(pdfPath);
  const pageCount = (pdfBytes.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;

  const inspect = await page.evaluate(() => {
    const hangulRe = /[가-힣]/;
    const sheets = Array.from(document.querySelectorAll('.report-batch-print-sheet'));
    const portalVisibleInPrint = Boolean(document.querySelector('.report-batch-print-portal'))
      && getComputedStyle(document.querySelector('.report-batch-print-portal')).display === 'block';
    const appHiddenInPrint = getComputedStyle(document.querySelector('#root')).display === 'none';
    const adminAppendixCount = document.querySelectorAll('[data-interpretation-appendix="true"]').length;
    const rows = sheets.map((sheet, idx) => {
      const pageEl = sheet.querySelector('[data-report-page="true"]');
      const inner = sheet.querySelector('[data-report-page1-inner="true"]');
      const text = (pageEl?.textContent || '').replace(/\s+/g, ' ').trim();
      const isForeign = idx > 0;
      return {
        idx,
        lang: pageEl?.getAttribute('lang'),
        scale: pageEl?.getAttribute('data-report-autofit-scale'),
        scrollH: inner?.scrollHeight ?? 0,
        clientH: inner?.clientHeight ?? 0,
        overflows: inner ? inner.scrollHeight > inner.clientHeight + 2 : true,
        hangulLeak: isForeign ? hangulRe.test(text) : false,
        boilerplateLeak: /원본\s*이미지와\s*대조해\s*성명|\[PSI-RA-0[12]\b|미확인_検수필요/.test(text),
      };
    });
    return { portalVisibleInPrint, appHiddenInPrint, adminAppendixCount, rows };
  });

  // Verify clean unmount removes portal completely
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => {
    delete document.body.dataset.reportBatchPrint;
  });
  await page.click('#toggle-batch');
  const portalRemainingAfterUnmount = await page.locator('.report-batch-print-portal').count();

  const failures = [];
  if (pageCount !== 5) failures.push(`Expected 5 PDF pages, got ${pageCount}`);
  if (!inspect.portalVisibleInPrint) failures.push('Batch print portal did not display in print media');
  if (!inspect.appHiddenInPrint) failures.push('Main app root was not hidden during batch print');
  if (inspect.adminAppendixCount !== 0) failures.push(`Found ${inspect.adminAppendixCount} admin appendix nodes (expected 0)`);
  if (portalRemainingAfterUnmount !== 0) failures.push(`Portal still mounted after unmount (${portalRemainingAfterUnmount})`);
  for (const r of inspect.rows) {
    if (r.overflows) failures.push(`sheet ${r.idx} (${r.lang}): overflow ${r.scrollH}/${r.clientH}`);
    if (r.hangulLeak) failures.push(`sheet ${r.idx} (${r.lang}): Hangul leak`);
    if (r.boilerplateLeak) failures.push(`sheet ${r.idx} (${r.lang}): boilerplate/placeholder leak`);
  }

  console.log(`\n[qa:worker-batch-print] PDF: ${pageCount} pages (expected 5) · ${pdfBytes.length} bytes`);
  for (const r of inspect.rows) {
    const ok = !r.overflows && !r.hangulLeak && !r.boilerplateLeak;
    console.log(`  sheet#${r.idx} ${String(r.lang).padEnd(6)} scale=${r.scale} scroll=${r.scrollH}/${r.clientH} [${ok ? 'OK' : 'FAIL'}]`);
  }
  console.log(`  printVisible=${inspect.portalVisibleInPrint} appHidden=${inspect.appHiddenInPrint} adminAppendix=${inspect.adminAppendixCount} unmountCleanup=${portalRemainingAfterUnmount === 0}`);

  if (failures.length > 0) {
    console.error('[qa:worker-batch-print] FAIL');
    for (const f of failures) console.error(`  - ${f}`);
    process.exitCode = 1;
  } else {
    console.log('[qa:worker-batch-print] PASS (5/5 worker-only A4 sheets, 0 appendix, 0 overflow, 0 Hangul/placeholder leaks, clean unmount)');
  }
} finally {
  if (browser) await browser.close();
  if (server) server.close();
  fs.rmSync(workDir, { recursive: true, force: true });
}
