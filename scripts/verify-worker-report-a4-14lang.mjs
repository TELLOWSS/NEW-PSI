#!/usr/bin/env node
/**
 * Formal 14-language A4 1-page Playwright layout & regression verifier for <ReportTemplate />.
 *
 * Self-contained: uses synthetic worst-case PSI-RA-02 fixtures and a synthetic SVG
 * placeholder scan preview (zero dependency on real worker scans or external datasets).
 *
 * Checks per language (ko, vi, zh, th, my, uz, km, id, ms, mn, ru, kk, ne, en):
 *  - PDF prints to exactly 14 A4 pages (1 page per worker)
 *  - No vertical overflow (scrollHeight <= clientHeight + 2)
 *  - No Hangul leakage on the 13 foreign languages
 *  - No internal review boilerplate or placeholder ID leakage
 *  - Zero duplicate lines between 개선 권고 (rose) and 안전 실천 코칭 (amber) boxes
 *  - Personalized Q&A and hazard checklist sections are rendered
 *
 * Usage:
 *   npm run qa:worker-report-14lang
 *   node scripts/verify-worker-report-a4-14lang.mjs [--keep-artifacts <dir>]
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

function parseArgs(argv) {
  const args = { keepArtifacts: '' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--keep-artifacts' && argv[i + 1]) args.keepArtifacts = path.resolve(argv[++i]);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'psi-worker-report-14lang-'));
const appDir = path.join(workDir, 'app');
const outDir = path.join(workDir, 'dist');
fs.mkdirSync(appDir, { recursive: true });

// Ensure compiled Tailwind CSS exists so ReportTemplate matches production styling.
const distAssets = path.join(repoRoot, 'dist', 'assets');
const cssFiles = fs.existsSync(distAssets) ? fs.readdirSync(distAssets).filter((f) => f.endsWith('.css')) : [];
if (cssFiles.length === 0) {
  console.error('[qa:worker-report-14lang] FAIL: dist/assets/*.css not found. Run `npm run build` first.');
  fs.rmSync(workDir, { recursive: true, force: true });
  process.exit(1);
}
const builtCss = cssFiles.map((f) => fs.readFileSync(path.join(distAssets, f), 'utf8')).join('\n');

// Tiny synthetic SVG sheet preview so the KO "with original scan" layout branch is verified
// without embedding any real worker scan or personal information.
const syntheticScanSvg = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560" viewBox="0 0 800 560">
    <rect width="800" height="560" fill="#f8fafc" stroke="#94a3b8" stroke-width="6"/>
    <text x="40" y="64" font-family="sans-serif" font-size="28" font-weight="700" fill="#334155">PSI-RA-02 Synthetic Form Preview</text>
    <rect x="40" y="96" width="720" height="80" fill="#fff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="40" y="196" width="720" height="120" fill="#fff" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="40" y="336" width="720" height="180" fill="#fff" stroke="#cbd5e1" stroke-width="2"/>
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
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  [data-report-page="true"] { break-after: page; page-break-after: always; box-shadow: none !important; margin: 0 !important; }
  [data-report-page="true"]:last-child { break-after: auto; page-break-after: auto; }
}
</style>
</head>
<body>
<div id="root"></div>
<script type="module" src="./main.tsx"></script>
</body>
</html>`;

const mainTsx = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ReportTemplate } from ${JSON.stringify(path.join(repoRoot, 'components/ReportTemplate.tsx'))};

const CASES = [
  { code: 'ko', name: '김철수', nat: '대한민국', lang: 'ko', job: '알폼', coachHeading: '안전 실천 코칭', weakHeading: '개선 권고', q1: '102동 5층 외부 알폼 인양 및 고정 작업', q2: '고소 추락, 자재 낙하, 감전 위험', q3: '동료가 지난 달 비슷한 구간에서 발을 헛디뎌 위험했던 경험 있음', q4: '안전고리 선체결 및 작업 전 난간 점검, 102동 난간 추가 보강 요청', withImg: true },
  { code: 'vi', name: 'NGUYEN VAN A', nat: '베트남', lang: 'vi', job: '알폼', coachHeading: 'Hướng dẫn thực hành an toàn', weakHeading: 'Điểm cần cải thiện', q1: 'Lắp đặt cốp pha nhôm tầng 5 khu B ngoài trời', q2: 'Ngã cao, vật rơi, điện giật khi dùng máy cầm tay', q3: 'Đã từng nghe đồng nghiệp bị trượt chân ở gần mép sàn', q4: 'Móc dây an toàn trước, đề nghị bổ sung lan can bảo vệ tầng 5', withImg: false },
  { code: 'zh', name: 'ZHANG WEI', nat: '중국', lang: 'zh', job: '형틀', coachHeading: '安全实践指导', weakHeading: '改进建议', q1: '102栋5层外墙铝模板吊装及固定作业', q2: '高处坠落、物体打击、临时用电触电', q3: '以前见过临边护栏松动导致险情', q4: '先挂安全带再作业，建议加固102栋临边防护栏杆', withImg: false },
  { code: 'th', name: 'SOMCHAI K.', nat: '태국', lang: 'th', job: '철근', coachHeading: 'คำแนะนำการปฏิบัติงานอย่างปลอดภัย', weakHeading: 'ข้อเสนอเพื่อปรับปรุง', q1: 'งานติดตั้งแบบหล่ออลูมิเนียมชั้น 5 ด้านนอกอาคาร 102', q2: 'ตกจากที่สูง ของตกหล่น และไฟฟ้าดูดจากสายไฟเปียก', q3: 'เคยเห็นเพื่อนร่วมงานเกือบลื่นใกล้ช่องเปิด', q4: 'เกี่ยวสายกันตกก่อนเริ่มงาน และขอให้เสริมราวกันตกชั้น 5', withImg: false },
  { code: 'my', name: 'AUNG KYAW', nat: '미얀마', lang: 'my', job: '비계', coachHeading: 'ဘေးကင်းရေး လက်တွေ့ လမ်းညွှန်', weakHeading: 'တိုးတက်ရန် အချက်များ', q1: 'အဆောက်အဦ ၁၀၂ အထပ် ၅ အပြင်ဘက် ပုံစံခွက် တပ်ဆင်ခြင်း', q2: 'အမြင့်မှ ပြုတ်ကျခြင်း၊ ပစ္စည်းကျခြင်းနှင့် ဓာတ်လိုက်ခြင်း အန္တရာယ်', q3: 'ယခင်က လုပ်ဖော်ကိုင်ဖက်တစ်ဦး အနီးနားတွင် ချော်လဲလုနီးပါး ဖြစ်ဖူးသည်', q4: 'ဘေးကင်းရေးခါးပတ် အရင်ချိတ်ပါမည်။ အထပ် ၅ လက်ရန်း အားဖြည့်ပေးရန် အကြံပြုသည်', withImg: false },
  { code: 'uz', name: 'AKMAL R.', nat: '우즈베키스탄', lang: 'uz', job: '방수', coachHeading: 'Xavfsiz amaliyot boʻyicha yoʻriqnoma', weakHeading: 'Yaxshilash tavsiyalari', q1: '102-bino 5-qavat tashqi alyuminiy qolip oʻrnatish', q2: 'Balandlikdan tushish, buyum tushishi, elektr toki', q3: 'Oldin hamkasbim chetda sirpanib ketishiga sal qolgan', q4: 'Avval kamar ilgagini taqish, 5-qavat toʻsiqni mustahkamlash kerak', withImg: false },
  { code: 'km', name: 'SOK DARA', nat: '캄보디아', lang: 'km', job: '도장', coachHeading: 'ការណែនាំអនុវត្តសុវត្ថិភាព', weakHeading: 'ចំណុចត្រូវកែលម្អ', q1: 'ការដំឡើងពុម្ពអាលុយមីញ៉ូមជាន់ទី ៥ អគារ ១០២ ខាងក្រៅ', q2: 'ធ្លាក់ពីទីខ្ពស់ វត្ថុធ្លាក់ និងឆក់អគ្គិសនីពីខ្សែសើម', q3: 'ធ្លាប់ឃើញមិត្តរួមការងាររអិលជិតគែមជាន់ទី ៥', q4: 'ថ្ពក់ខ្សែសុវត្ថិភាពជាមុន និងស្នើបន្ថែមបង្កាន់ដៃការពារ', withImg: false },
  { code: 'id', name: 'BUDI S.', nat: '인도네시아', lang: 'id', job: '조적', coachHeading: 'Panduan praktik keselamatan', weakHeading: 'Saran perbaikan', q1: 'Pemasangan bekisting aluminium lantai 5 luar gedung 102', q2: 'Jatuh dari ketinggian, benda jatuh, tersengat listrik', q3: 'Pernah melihat rekan hampir terpeleset di tepi lantai', q4: 'Kaitkan tali pengaman dulu, mohon perkuat pagar pengaman lantai 5', withImg: false },
  { code: 'ms', name: 'RAZAK H.', nat: '말레이시아', lang: 'ms', job: '타일', coachHeading: 'Panduan amalan keselamatan', weakHeading: 'Cadangan penambahbaikan', q1: 'Pemasangan acuan aluminium tingkat 5 luar bangunan 102', q2: 'Jatuh tinggi, objek jatuh, renjatan elektrik', q3: 'Pernah dengar rakan hampir tergelincir di tepi lantai', q4: 'Kait tali keselamatan dahulu dan cadang kukuhkan pagar tingkat 5', withImg: false },
  { code: 'mn', name: 'BATBOLD T.', nat: '몽골', lang: 'mn', job: '신호수', coachHeading: 'Аюулгүй ажиллагааны зөвлөмж', weakHeading: 'Сайжруулах зөвлөмж', q1: '102-р барилгын 5-р давхрын гадна хэв угсрах ажил', q2: 'Өндрөөс унах, дээрээс юм унах, цахилгаанд цохиулах', q3: 'Өмнө нь хамтран ажиллагч ирмэг дээр халтирч байсан', q4: 'Эхлээд оосроо бэхэлнэ, 5-р давхрын хашлагыг бэхжүүлж өгнө үү', withImg: false },
  { code: 'ru', name: 'IVANOV S.', nat: '러시아', lang: 'ru', job: '용접', coachHeading: 'Практические рекомендации по безопасности', weakHeading: 'Рекомендации по улучшению', q1: 'Монтаж алюминиевой опалубки на 5 этаже снаружи корпуса 102', q2: 'Падение с высоты, падение предметов, удар током', q3: 'Раньше коллега едва не поскользнулся у открытого края', q4: 'Сначала пристегнуть страховку и усилить ограждение на 5 этаже', withImg: false },
  { code: 'kk', name: 'NURLAN A.', nat: '카자흐스탄', lang: 'kk', job: '설비', coachHeading: 'Қауіпсіз жұмыс жөніндегі нұсқау', weakHeading: 'Жақсарту ұсыныстары', q1: '102-ғимараттың 5-қабатында сыртқы қалып орнату', q2: 'Биіктен құлау, зат түсуі, электр тогы соғу қаупі', q3: 'Бұрын әріптесім жиекте тайып кетуге жақын қалған', q4: 'Алдымен белдікті бекіту, 5-қабат қоршауын күшейтуді сұраймын', withImg: false },
  { code: 'ne', name: 'BIKASH T.', nat: '네팔', lang: 'ne', job: '보통인부', coachHeading: 'सुरक्षित अभ्यास निर्देशन', weakHeading: 'सुधार सुझाव', q1: 'भवन १०२ को ५ औं तला बाहिर फर्मवर्क जडान कार्य', q2: 'उचाइबाट खस्ने, वस्तु खस्ने र करेन्ट लाग्ने जोखिम', q3: 'पहिले साथी छेउमा चिप्लिन लागेको देखेको थिएँ', q4: 'पहिले सुरक्षा बेल्ट बाँध्ने र ५ औं तलाको रेलिङ बलियो पार्न अनुरोध', withImg: false },
  { code: 'en', name: 'MARK D.', nat: '필리핀', lang: 'en', job: '토목', coachHeading: 'Safety practice coaching', weakHeading: 'Improvement recommendations', q1: 'Installing aluminum formwork on level 5 exterior of Bldg 102', q2: 'Falls from height, falling objects, electric shock', q3: 'Saw a teammate nearly slip near the unprotected edge last month', q4: 'Hook harness before work; please reinforce the level 5 guardrail', withImg: false },
];

const SYNTHETIC_IMG = ${JSON.stringify(syntheticScanSvg)};

const makeRec = (c: any) => ({
  id: 'verify-' + c.code,
  worker_uuid: 'w-' + c.code,
  name: c.name,
  jobField: c.job,
  date: '2026-12-28',
  nationality: c.nat,
  language: c.lang,
  safetyScore: 76,
  safetyLevel: '중급',
  strengths: ['본인 작업의 위험요인을 스스로 기재함'],
  weakAreas: ['일부 문항 보강 권장'],
  improvement: '',
  suggestions: ['원본 이미지와 대조해 성명·공종 확인 후 빅데이터 확정'],
  aiInsights: '[PSI-RA-02 / 테스트 현장 / ' + c.job + '] 작성률 100%, 인지 구체성 2단계',
  score_reason: '작성률 100% · 인지 구체성 2단계',
  selfAssessedRiskLevel: '중',
  fullText: '',
  koreanTranslation: '',
  originalImage: c.withImg ? SYNTHETIC_IMG : '',
  handwrittenAnswers: [
    { questionNumber: '1', answerText: c.q1, koreanTranslation: c.q1 },
    { questionNumber: '2', answerText: c.q2, koreanTranslation: c.q2 },
    { questionNumber: '3', answerText: c.q3, koreanTranslation: c.q3 },
    { questionNumber: '4', answerText: c.q4, koreanTranslation: c.q4 },
  ],
  ra02Metadata: {
    formCode: 'PSI-RA-02',
    revision: 'v2.2',
    q1WorkLocation: c.code === 'ko' ? '102동 5층' : 'Bldg 102 L5',
    q2SelectedHazards: ['fall', 'falling-object', 'electric'],
    q3ExperienceSource: 'experienced',
    q3SiteCheckNeed: 'yes',
    q4PersonalAction: c.q4,
    q4SiteRequest: c.q4,
  },
  psiBigDataMeta: {
    formCode: 'PSI-RA-02',
    projectPhase: '3차',
    standardHazards: ['fall', 'falling-object', 'electric'],
    completionRate: 100,
    specificityLevel: 2,
    hazardActionAlignment: 'partial',
    blankQuestions: [],
    workerOpinionIntake: {
      kind: 'proposal',
      isProposal: true,
      summary: '102동 5층 난간 보강 요청',
      category: '시설·가설 보강',
      urgency: 'immediate',
      method: 'ai_precomputed',
    },
  },
});

const historyFor = (c: any) => [
  { ...makeRec(c), id: 'h1-' + c.code, date: '2026-10-28', safetyScore: 62 },
  { ...makeRec(c), id: 'h2-' + c.code, date: '2026-11-28', safetyScore: 69 },
  makeRec(c),
];

createRoot(document.getElementById('root')!).render(
  <div>
    {CASES.map((c) => (
      <div key={c.code} data-verify-card={c.code} data-coach-heading={c.coachHeading} data-weak-heading={c.weakHeading}>
        <ReportTemplate record={makeRec(c) as any} history={historyFor(c) as any} includeAdminAppendix={false} />
      </div>
    ))}
  </div>,
);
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
    build: {
      outDir,
      emptyOutDir: true,
    },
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
  await page.evaluate(async () => {
    for (let i = 0; i < 20; i += 1) await new Promise((r) => requestAnimationFrame(r));
  });

  const stats = await page.evaluate(() => {
    const hangulRe = /[가-힣]/;
    const norm = (t) => t.toLowerCase().replace(/[^0-9a-z가-힣\u3400-\u9fff\u0400-\u04ff\u1000-\u109f\u1780-\u17ff\u0e00-\u0e7f\u0900-\u097f]/gu, '');
    const extractBoxItems = (root, selector, heading) => {
      const box = root.querySelector(selector);
      if (!box || !box.textContent?.includes(heading)) return [];
      return Array.from(box.querySelectorAll('li span.break-words'))
        .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
    };

    return Array.from(document.querySelectorAll('[data-verify-card]')).map((wrap) => {
      const code = wrap.getAttribute('data-verify-card');
      const coachHeading = wrap.getAttribute('data-coach-heading') || '';
      const weakHeading = wrap.getAttribute('data-weak-heading') || '';
      const pageEl = wrap.querySelector('[data-report-page="true"]');
      const inner = wrap.querySelector('[data-report-page1-inner="true"]');
      const text = (pageEl?.textContent || '').replace(/\s+/g, ' ').trim();
      const coachingItems = extractBoxItems(wrap, '.border-amber-300.bg-amber-50', coachHeading);
      const improvementItems = extractBoxItems(wrap, '.border-rose-200.bg-rose-50', weakHeading);
      const coachSet = new Set(coachingItems.map(norm));
      const duplicateLines = improvementItems.filter((line) => coachSet.has(norm(line)));
      const boilerplateLeak = /원본\s*이미지와\s*대조해\s*성명|\[PSI-RA-0[12]\b|미확인_検수필요/.test(text);
      return {
        code,
        scale: pageEl?.getAttribute('data-report-autofit-scale'),
        scrollH: inner?.scrollHeight ?? 0,
        clientH: inner?.clientHeight ?? 0,
        overflows: inner ? inner.scrollHeight > inner.clientHeight + 2 : true,
        hangulLeak: code !== 'ko' ? hangulRe.test(text) : false,
        boilerplateLeak,
        duplicateLines,
        hasPersonalAnswers: Boolean(wrap.querySelector('[data-report-personal-answers="true"]')),
        hasHazardActions: Boolean(wrap.querySelector('[data-report-hazard-actions="true"]')),
        hasOrigImg: Boolean(wrap.querySelector('img[alt="수기 원본 기록"]')),
      };
    });
  });

  const pdfPath = path.join(args.keepArtifacts || workDir, 'verify_worker_report_14lang.pdf');
  if (args.keepArtifacts) fs.mkdirSync(args.keepArtifacts, { recursive: true });
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
  const pdfBytes = fs.readFileSync(pdfPath);
  const pageCount = (pdfBytes.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;

  console.log(`\n[qa:worker-report-14lang] PDF: ${pageCount} pages (expected 14) · ${pdfBytes.length} bytes`);
  const failures = [];
  if (pageCount !== 14) failures.push(`Expected 14 PDF pages, got ${pageCount}`);

  for (const s of stats) {
    const flags = [];
    if (s.overflows) flags.push('OVERFLOW');
    if (s.hangulLeak) flags.push('HANGUL_LEAK');
    if (s.boilerplateLeak) flags.push('BOILERPLATE_LEAK');
    if (s.duplicateLines.length > 0) flags.push(`DUP_COACH(${s.duplicateLines.length})`);
    if (!s.hasPersonalAnswers) flags.push('MISSING_QA');
    if (!s.hasHazardActions) flags.push('MISSING_HZ');
    if (flags.length > 0) failures.push(`${s.code}: ${flags.join(', ')}`);
    console.log(
      `  ${s.code.padEnd(3)} scale=${s.scale} scroll=${s.scrollH}/${s.clientH} [${flags.length === 0 ? 'OK' : flags.join(',')}] qa=${s.hasPersonalAnswers} hz=${s.hasHazardActions} origImg=${s.hasOrigImg}`,
    );
  }

  if (args.keepArtifacts) {
    for (const code of ['ko', 'vi', 'my', 'km', 'th', 'ru']) {
      await page.locator(`[data-verify-card="${code}"] [data-report-page="true"]`).first()
        .screenshot({ path: path.join(args.keepArtifacts, `worker_report_${code}.png`) });
    }
    console.log(`[qa:worker-report-14lang] Artifacts saved to ${args.keepArtifacts}`);
  }

  if (failures.length > 0) {
    console.error('[qa:worker-report-14lang] FAIL');
    for (const f of failures) console.error(`  - ${f}`);
    process.exitCode = 1;
  } else {
    console.log('[qa:worker-report-14lang] PASS (14/14 exact A4 pages, 0 overflow, 0 Hangul leaks, 0 boilerplate, 0 duplicate coaching)');
  }
} finally {
  if (browser) await browser.close();
  if (server) server.close();
  fs.rmSync(workDir, { recursive: true, force: true });
}
