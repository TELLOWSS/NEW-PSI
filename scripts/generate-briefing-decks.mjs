import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PptxGenJS from 'pptxgenjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const ASSETS_DIR = path.join(ROOT, 'public', 'briefing', 'assets');
const DOCS_OUT = path.join(ROOT, 'docs', 'presentations');
const PUB_OUT = path.join(ROOT, 'public', 'briefing', 'downloads');

fs.mkdirSync(DOCS_OUT, { recursive: true });
fs.mkdirSync(PUB_OUT, { recursive: true });

const img = (name) => path.join(ASSETS_DIR, name);

const FONT_KO = 'Malgun Gothic';

const EXEC_THEME = {
  bg: '070D1A',
  panel: '0F172A',
  panelAlt: '111C33',
  border: '24334F',
  accent: '10B981',
  gold: 'F59E0B',
  indigo: '6366F1',
  rose: 'F43F5E',
  text: 'F8FAFC',
  muted: '94A3B8',
};

const FIELD_THEME = {
  bg: '09111E',
  panel: '0F1A2E',
  panelAlt: '14223B',
  border: '253A5E',
  accent: '14B8A6',
  gold: 'FBBF24',
  indigo: '6366F1',
  rose: 'F43F5E',
  text: 'F8FAFC',
  muted: '94A3B8',
};

function setupSlideChrome(pptx, slide, theme, slideNum, total, trackLabel, kicker, title) {
  slide.background = { color: theme.bg };

  // Subtle geometric header & ambient glow shapes
  slide.addShape(pptx.ShapeType.rect, {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.06,
    fill: { color: theme.accent },
    line: { color: theme.accent, width: 0 },
  });

  // Top bar metadata
  slide.addText(`PSI V4.1 · ${trackLabel}`, {
    x: 0.55,
    y: 0.24,
    w: 6.5,
    h: 0.28,
    fontFace: FONT_KO,
    fontSize: 10,
    bold: true,
    color: theme.accent,
  });

  slide.addText(`${String(slideNum).padStart(2, '0')} / ${String(total).padStart(2, '0')}`, {
    x: 11.4,
    y: 0.24,
    w: 1.38,
    h: 0.28,
    align: 'right',
    fontFace: FONT_KO,
    fontSize: 10,
    bold: true,
    color: theme.muted,
  });

  if (kicker) {
    slide.addText(kicker, {
      x: 0.55,
      y: 0.56,
      w: 12.2,
      h: 0.26,
      fontFace: FONT_KO,
      fontSize: 11,
      bold: true,
      color: theme.gold,
    });
  }

  if (title) {
    slide.addText(title, {
      x: 0.55,
      y: 0.82,
      w: 12.2,
      h: 0.55,
      fontFace: FONT_KO,
      fontSize: 23,
      bold: true,
      color: theme.text,
    });
  }

  // Footer
  slide.addText('Proactive Safety Intelligence · https://new-psi-eta.vercel.app', {
    x: 0.55,
    y: 7.12,
    w: 9.0,
    h: 0.24,
    fontFace: FONT_KO,
    fontSize: 9,
    color: theme.muted,
  });
}

function addGlassCard(pptx, slide, theme, opts) {
  const { x, y, w, h, borderColor, fillColor } = opts;
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: fillColor || theme.panel },
    line: { color: borderColor || theme.border, width: 1.2 },
  });
}

function addScreenshotFrame(pptx, slide, theme, imageFile, caption, x, y, w, h) {
  addGlassCard(pptx, slide, theme, { x, y, w, h, fillColor: '0B1222' });
  const pad = 0.08;
  const captionH = 0.34;
  slide.addImage({
    path: img(imageFile),
    x: x + pad,
    y: y + pad,
    w: w - pad * 2,
    h: h - pad * 2 - captionH,
    sizing: { type: 'contain', w: w - pad * 2, h: h - pad * 2 - captionH },
  });
  slide.addText(caption, {
    x: x + 0.14,
    y: y + h - captionH,
    w: w - 0.28,
    h: 0.26,
    fontFace: FONT_KO,
    fontSize: 9.5,
    bold: true,
    color: theme.muted,
    align: 'center',
  });
}

function buildExecutiveDeck() {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'PSI Platform Team';
  pptx.title = 'PSI V4.1 경영진용 설명회 발표자료';
  pptx.subject = '중대재해처벌법 이행 · 3D 위험 관제 · 전사 안전보건 거버넌스';
  const T = EXEC_THEME;
  const total = 10;

  // S01 Cover
  {
    const s = pptx.addSlide();
    s.background = { color: T.bg };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.08, fill: { color: T.accent }, line: { color: T.accent, width: 0 } });
    addGlassCard(pptx, s, T, { x: 0.65, y: 0.85, w: 4.5, h: 0.42, fillColor: '0E2926', borderColor: T.accent });
    s.addText('EXECUTIVE BRIEFING · PSI V4.1', { x: 0.78, y: 0.91, w: 4.2, h: 0.3, fontFace: FONT_KO, fontSize: 11, bold: true, color: T.accent });

    s.addText('안전보건 거버넌스의 새로운 기준\nPSI 경영진 통합 브리핑', {
      x: 0.65, y: 1.55, w: 6.4, h: 1.75, fontFace: FONT_KO, fontSize: 32, bold: true, color: T.text, breakLine: true,
    });
    s.addText('중대재해처벌법 시행령 제4조 9대 확보의무 1분 결재 · 전 현장 3D 위험 관제 · 추가 AI 비용 0원 구조', {
      x: 0.65, y: 3.45, w: 6.3, h: 0.75, fontFace: FONT_KO, fontSize: 14, color: T.muted,
    });

    const pills = [
      ['1분 결재 · SHA-256 봉인', '법정 증빙 ZIP/PDF 원클릭 생성'],
      ['전 현장 3D 실시간 관제', '본사↔현장 보고 시차 제로'],
      ['추가 토큰·음성 비용 0원', '기존 Gemini/GPT + Edge 무료 음성'],
    ];
    pills.forEach((p, idx) => {
      const py = 4.45 + idx * 0.76;
      addGlassCard(pptx, s, T, { x: 0.65, y: py, w: 6.1, h: 0.62, fillColor: T.panel });
      s.addText(`✓ ${p[0]}`, { x: 0.85, y: py + 0.06, w: 5.7, h: 0.26, fontFace: FONT_KO, fontSize: 12, bold: true, color: T.accent });
      s.addText(p[1], { x: 0.85, y: py + 0.32, w: 5.7, h: 0.24, fontFace: FONT_KO, fontSize: 10, color: T.muted });
    });

    addScreenshotFrame(pptx, s, T, 'home-nexus.png', '실제 가동 화면 · 위험관리 홈 (3D 오리온 관제)', 7.0, 1.35, 5.75, 4.4);
    s.addText('발표 대상: 대표이사 · CSO · 안전보건 임원 · 본사 관리본부', { x: 0.65, y: 6.95, w: 12.0, h: 0.28, fontFace: FONT_KO, fontSize: 10, color: T.muted });
    s.addNotes('오프닝: PSI V4.1은 단순 현장 기록 앱이 아니라, 대표이사와 경영진이 중대재해처벌법 확보의무를 1분 안에 결재·봉인하고 전 현장 위험을 즉시 파악하는 경영 거버넌스 플랫폼입니다.');
  }

  // S02 Challenges
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 2, total, '경영진용 설명회', '01 · PROBLEM STATEMENT', '왜 지금, 경영진 전용 통합 안전 거버넌스가 필요한가?');
    const cards = [
      ['법적 입증 공백', '매월·반기 의무 이행이 종이/카톡에 흩어져 있어 감사 시 즉시 제출할 통합 증빙(PDF·ZIP) 확보가 어려움', '9대 의무', T.rose],
      ['본사 ↔ 현장 시차', '현장의 미완료 조치, 기한 초과 위험성평가, 원청 지적이 주간·월간 보고 후에야 경영진에 도달함', '실시간 0초', T.gold],
      ['다국어 전달 사각', '외국인 근로자가 안전 지시·공지를 실제로 이해하고 확인했는지 객관적 열람률 증빙이 부족함', '12개국어', T.accent],
    ];
    cards.forEach((c, i) => {
      const cx = 0.55 + i * 4.18;
      addGlassCard(pptx, s, T, { x: cx, y: 1.65, w: 3.92, h: 4.8, borderColor: c[3] });
      s.addText(c[2], { x: cx + 0.25, y: 1.95, w: 3.4, h: 0.6, fontFace: FONT_KO, fontSize: 28, bold: true, color: c[3] });
      s.addText(c[0], { x: cx + 0.25, y: 2.65, w: 3.4, h: 0.45, fontFace: FONT_KO, fontSize: 17, bold: true, color: T.text });
      s.addText(c[1], { x: cx + 0.25, y: 3.25, w: 3.4, h: 2.2, fontFace: FONT_KO, fontSize: 12.5, color: T.muted, valign: 'top' });
    });
    s.addNotes('경영진이 가장 우려하는 3대 리스크는 법정 증빙 공백, 현장 보고 시차, 외국인 근로자 전달 불확실성입니다. PSI는 이 세 가지를 한 번에 해결합니다.');
  }

  // S03 3 Innovations
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 3, total, '경영진용 설명회', '02 · SOLUTION ARCHITECTURE', 'PSI V4.1이 경영진에게 제공하는 3대 핵심 가치');
    const items = [
      ['1. 시행령 제4조 9대 의무 1분 결재', '전 현장 신호등 매트릭스(🟢/🟣/🟡/🔴)에서 결재대기 셀을 클릭하고 타임스탬프 + SHA-256 해시로 즉시 봉인합니다.', T.accent],
      ['2. 전 현장 3D 입체 관제 & D-Day 경보', '위험성평가 OCR, 사진점검, 교육 서명률이 자동 집계되어 위험관리 홈 3D 구체와 D-Day 경보함으로 바로 보입니다.', T.indigo],
      ['3. 추가 AI 토큰 · 음성 비용 0원 구조', '유료 Gemini/ChatGPT 연동 0원 파이프라인으로 사고 빅데이터와 12개국어 공지 번역을 처리하고 Edge 무료 자연음성으로 송출합니다.', T.gold],
    ];
    items.forEach((it, idx) => {
      const y = 1.65 + idx * 1.72;
      addGlassCard(pptx, s, T, { x: 0.55, y, w: 12.2, h: 1.48, borderColor: it[2] });
      s.addText(it[0], { x: 0.85, y: y + 0.22, w: 11.5, h: 0.4, fontFace: FONT_KO, fontSize: 17, bold: true, color: it[2] });
      s.addText(it[1], { x: 0.85, y: y + 0.72, w: 11.5, h: 0.56, fontFace: FONT_KO, fontSize: 13, color: T.text });
    });
    s.addNotes('대표이사는 복잡한 현장 메뉴를 다 들어갈 필요가 없습니다. 결재 봉인, 3D 관제, 0원 비용 구조가 PSI의 핵심 설계입니다.');
  }

  // S04 8 Menu Map
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 4, total, '경영진용 설명회', '03 · ROLE GOVERNANCE', '좌측 「본사 · 대표이사」 모드 기준 8대 메뉴 활용 지도');
    const rows = [
      [
        { text: '구분', options: { bold: true, fill: { color: '13243E' }, color: T.accent } },
        { text: '실제 메뉴명', options: { bold: true, fill: { color: '13243E' }, color: T.accent } },
        { text: '경영진 활용 포인트', options: { bold: true, fill: { color: '13243E' }, color: T.accent } },
        { text: '권장 빈도', options: { bold: true, fill: { color: '13243E' }, color: T.accent } },
      ],
      ['경영진 핵심', '위험관리 홈', '3D 구체 관제 · 경영 BI · 순회·감사 · 몰입 ⤢ 회의 브리핑', '매일 1분'],
      ['경영진 핵심', '안전보건 이행체계', '9대 확보의무 신호등 · 1분 결재 봉인 · PDF/ZIP 법정 증빙', '매일/주간 2분'],
      ['경영진 핵심', '동종재해 · 증빙리포트', '동종재해 사례 DB · 주기별 계도 · 제출용 증빙·분석 리포트', '주간 5분'],
      ['경영진 수시', '🔔 안전 공지 (상단 바)', '대표이사 특별 안전지시 전 현장 송출 · 12개국어 QR 열람률 확인', '긴급/주간'],
      ['실무 위임', '위험성평가 · OCR / 교육 환류', '자필 기록지 해독 · A4/PPTX 제작 · QR 서명 (결과만 홈 수신)', '드릴다운'],
      ['실무 위임', '사진점검 · 지적조치 / 근로자 · 환경', '조치 전·후 비교 · 스티커/사원증 · 공종/ERP 기준 설정', '월간 점검'],
    ];
    s.addTable(rows, {
      x: 0.55, y: 1.6, w: 12.2, h: 5.1,
      fontFace: FONT_KO, fontSize: 11.5, color: T.text,
      fill: { color: T.panel },
      border: { pt: 1, color: T.border },
      colW: [1.8, 3.0, 5.8, 1.6],
      valign: 'middle',
    });
    s.addNotes('8대 메뉴 중 경영진은 상위 3개 메뉴와 상단 공지센터만 보시면 전사 통제가 완결됩니다.');
  }

  // S05 SAPA Live Matrix
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 5, total, '경영진용 설명회', '04 · SAPA GOVERNANCE CENTER', '안전보건 이행체계 — 9대 확보의무 신호등 1분 결재');
    addGlassCard(pptx, s, T, { x: 0.55, y: 1.55, w: 5.2, h: 5.1 });
    const legend = [
      ['🟢 이행봉인', '현장 증빙 완료 + 타임스탬프 + SHA-256 해시 봉인', T.accent],
      ['🟣 결재대기', '대표이사/CSO 확인 및 예산지원 최종 결재 대기', 'A78BFA'],
      ['🟡 마감임박', '월간 · 반기 · 착공 법정 루틴 기한 임박 경고', T.gold],
      ['🔴 미이행·보완', '기한 초과 또는 필수 증빙 누락 — 즉시 보완 지시', T.rose],
    ];
    s.addText('시행령 제4조 9대 의무 매트릭스 판독', { x: 0.78, y: 1.78, w: 4.8, h: 0.35, fontFace: FONT_KO, fontSize: 14, bold: true, color: T.text });
    legend.forEach((l, i) => {
      const ly = 2.28 + i * 1.05;
      addGlassCard(pptx, s, T, { x: 0.78, y: ly, w: 4.74, h: 0.88, fillColor: T.panelAlt, borderColor: l[2] });
      s.addText(l[0], { x: 0.94, y: ly + 0.08, w: 4.4, h: 0.3, fontFace: FONT_KO, fontSize: 12.5, bold: true, color: l[2] });
      s.addText(l[1], { x: 0.94, y: ly + 0.42, w: 4.4, h: 0.38, fontFace: FONT_KO, fontSize: 10.5, color: T.muted });
    });
    addScreenshotFrame(pptx, s, T, 'sapa-center.png', 'V4.1 실제 화면 · 안전보건 이행체계 & 4대 KPI', 6.0, 1.55, 6.75, 5.1);
    s.addNotes('보라색 결재대기 셀이나 빨간색 미이행 셀을 누르면 현장 증빙과 지시 템플릿이 바로 열리며, 클릭 한 번으로 SHA-256 해시가 봉인됩니다.');
  }

  // S06 ERP 2-Stage
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 6, total, '경영진용 설명회', '05 · ERP COEXISTENCE STRATEGY', '기존 ERP와 충돌 없는 2단계 안전결재 도입 전략');
    addGlassCard(pptx, s, T, { x: 0.55, y: 1.65, w: 5.9, h: 4.95, borderColor: T.indigo });
    s.addText('Stage 1 · ERP 공존 연계 (즉시 도입)', { x: 0.85, y: 1.95, w: 5.3, h: 0.42, fontFace: FONT_KO, fontSize: 18, bold: true, color: T.indigo });
    s.addText('• 기존 사내 ERP 품의·결재 번호를 PSI 현장 카드에 그대로 연결\n• 현장 위험성평가 OCR, 12개국어 TBM, 사진 전후 비교 등 자동화 기능만 즉시 흡수\n• 시스템 교체 부담 없이 현업 저항 Zero로 전 현장 적용', {
      x: 0.85, y: 2.6, w: 5.3, h: 3.4, fontFace: FONT_KO, fontSize: 13, color: T.text, breakLine: true,
    });

    addGlassCard(pptx, s, T, { x: 6.85, y: 1.65, w: 5.9, h: 4.95, borderColor: T.accent });
    s.addText('Stage 2 · PSI 단독 안전결재 (완전 전환)', { x: 7.15, y: 1.95, w: 5.3, h: 0.42, fontFace: FONT_KO, fontSize: 18, bold: true, color: T.accent });
    s.addText('• 작성 → 현장소장 → 안전관리자 → 대표이사 4단계 PSI 단독 결재라인 완결\n• 별도 ERP 없이도 타임스탬프 + SHA-256 봉인 무결성 확보\n• 버튼 한 번으로 Stage 1 ↔ Stage 2 실시간 전환 가능', {
      x: 7.15, y: 2.6, w: 5.3, h: 3.4, fontFace: FONT_KO, fontSize: 13, color: T.text, breakLine: true,
    });
    s.addNotes('기존 ERP 때문에 망설이실 필요가 없습니다. Stage 1 공존 모드로 먼저 붙여서 쓰다가, 원하실 때 Stage 2 단독 안전결재로 전환하시면 됩니다.');
  }

  // S07 Notice & Evidence ZIP
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 7, total, '경영진용 설명회', '06 · NOTICE & LEGAL ZIP', '대표이사 지시 → 12개국어 QR 열람률 → 법정 증빙 ZIP 자동 편입');
    addGlassCard(pptx, s, T, { x: 0.55, y: 1.6, w: 6.2, h: 5.0 });
    const steps = [
      ['STEP 1 · 대표이사 특별 안전지시 발송', '상단 🔔 안전 공지 → 긴급/중요 등급 작성 → 전 현장 화면 상단 티커 즉시 송출'],
      ['STEP 2 · 12개국어 TBM 음성 & QR 스캔 확인', '근로자가 모국어로 안내를 듣고 QR 스캔 확인 버튼 클릭 → 국적·시각별 열람률(%) 실시간 집계'],
      ['STEP 3 · 법정 이행 증빙 패키지(ZIP) 자동 생성', '9대 확보의무 원천 대장 + 안전 공지 확인 이력 CSV + PDF 요약서를 원클릭 ZIP 보관'],
    ];
    steps.forEach((st, idx) => {
      const sy = 1.85 + idx * 1.52;
      addGlassCard(pptx, s, T, { x: 0.8, y: sy, w: 5.7, h: 1.32, fillColor: T.panelAlt });
      s.addText(st[0], { x: 1.0, y: sy + 0.14, w: 5.3, h: 0.34, fontFace: FONT_KO, fontSize: 13, bold: true, color: T.accent });
      s.addText(st[1], { x: 1.0, y: sy + 0.54, w: 5.3, h: 0.65, fontFace: FONT_KO, fontSize: 11, color: T.text });
    });
    addScreenshotFrame(pptx, s, T, 'tbm-console.png', '실제 화면 · 12개국어 TBM 전광판·QR 열람률 콘솔', 7.0, 1.6, 5.75, 5.0);
    s.addNotes('지시를 내리는 것에서 끝나지 않고, 외국인 근로자 한 명 한 명이 모국어로 읽고 확인한 이력이 그대로 법정 증빙 ZIP 파일 안에 CSV로 들어갑니다.');
  }

  // S08 Zero Cost AI & BigData
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 8, total, '경영진용 설명회', '07 · ZERO ADDITIONAL COST', '동종재해 빅데이터 · 12개국어 번역·음성 추가 비용 0원 구조');
    addScreenshotFrame(pptx, s, T, 'bigdata-hub.png', '실제 화면 · 원도급사 사고 빅데이터 허브 (0원 AI 연동 DB)', 0.55, 1.55, 6.9, 5.1);
    addGlassCard(pptx, s, T, { x: 7.7, y: 1.55, w: 5.05, h: 5.1, borderColor: T.gold });
    s.addText('외부 과금 ZERO 아키텍처', { x: 7.95, y: 1.85, w: 4.55, h: 0.4, fontFace: FONT_KO, fontSize: 17, bold: true, color: T.gold });
    const zItems = [
      '• 이미 구독 중인 유료 Gemini / ChatGPT 답변을 복사·붙여넣기로 표준 JSON/CSV 변환 (별도 API 토큰 과금 0원)',
      '• 개인정보 자동 마스킹(비식별 검증) 후 위험성평가 동종재해 경고로 자동 연결',
      '• 12개국어 TBM 자연음성은 Microsoft Edge 내장 신경망 음성을 활용해 추가 TTS 비용 0원',
      '• 로컬 우선 저장 + 월마감 백업 ZIP으로 유지·관리비 최소화',
    ];
    s.addText(zItems.join('\n\n'), { x: 7.95, y: 2.45, w: 4.55, h: 3.9, fontFace: FONT_KO, fontSize: 12, color: T.text, valign: 'top' });
    s.addNotes('AI와 다국어 기능을 도입할 때 가장 부담되는 매월 토큰 비용과 TTS 과금을 0원 구조로 설계해 전 현장 확산에 부담이 없습니다.');
  }

  // S09 Closed Loop
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 9, total, '경영진용 설명회', '08 · CLOSED-LOOP SYSTEM', '현장 실무 입력과 경영진 의사결정의 완전한 폐루프 순환');
    const nodes = [
      ['현장 실무진', 'OCR 기록지 · TBM QR\n사진점검 · A4 교육', T.accent],
      ['PSI 자동 집계', '3D 위험 구체 업데이트\n9대 의무 셀·열람률 반영', T.indigo],
      ['경영진 결재', '1분 결재 · 예산지원\nSHA-256 해시 봉인', T.gold],
      ['현장 환류·증빙', '긴급 공지 전 현장 송출\nPDF/ZIP 법정 마감 보관', T.accent],
    ];
    nodes.forEach((n, i) => {
      const nx = 0.55 + i * 3.12;
      addGlassCard(pptx, s, T, { x: nx, y: 2.15, w: 2.84, h: 2.75, borderColor: n[2] });
      s.addText(`STEP 0${i + 1}`, { x: nx + 0.2, y: 2.38, w: 2.4, h: 0.3, fontFace: FONT_KO, fontSize: 11, bold: true, color: n[2] });
      s.addText(n[0], { x: nx + 0.2, y: 2.75, w: 2.4, h: 0.45, fontFace: FONT_KO, fontSize: 17, bold: true, color: T.text });
      s.addText(n[1], { x: nx + 0.2, y: 3.38, w: 2.4, h: 1.2, fontFace: FONT_KO, fontSize: 12, color: T.muted });
    });
    addGlassCard(pptx, s, T, { x: 0.55, y: 5.25, w: 12.2, h: 1.15, fillColor: T.panelAlt });
    s.addText('💡 핵심 효과: 현장에서 안전 활동을 수행하는 순간, 별도 보고서 작업 없이 경영진 대시보드와 법적 증빙 패키지가 동시에 완성됩니다.', {
      x: 0.85, y: 5.55, w: 11.6, h: 0.55, fontFace: FONT_KO, fontSize: 14, bold: true, color: T.text,
    });
    s.addNotes('실무진이 현장에서 일할수록 경영진의 법적 면책 증빙이 자동으로 쌓이는 구조가 바로 PSI의 선순환입니다.');
  }

  // S10 Roadmap & Closing
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 10, total, '경영진용 설명회', '09 · EXECUTIVE ROUTINE', '경영진 3분 · 10분 · 15분 실행 루틴 & 시작 안내');
    const routines = [
      ['매일 · 3분', '위험관리 홈 위험 신호 확인 → 이행체계 🟣 결재대기·🔴 미이행 처리 → 긴급 시 공지 발송', T.accent],
      ['매주 · 10분', '안전보건 이행체계 「⏱️ 법정 마감 D-Day 경보함」 점검 + 동종재해 사례 브리핑 (몰입 ⤢)', T.indigo],
      ['매월 · 15분', '「법정 이행 요약서(PDF)」 · 「법정 이행 증빙 패키지(ZIP)」 출력 및 감사·보고 아카이브 저장', T.gold],
    ];
    routines.forEach((r, i) => {
      const rx = 0.55 + i * 4.18;
      addGlassCard(pptx, s, T, { x: rx, y: 1.75, w: 3.92, h: 3.35, borderColor: r[2] });
      s.addText(r[0], { x: rx + 0.25, y: 2.05, w: 3.4, h: 0.5, fontFace: FONT_KO, fontSize: 22, bold: true, color: r[2] });
      s.addText(r[1], { x: rx + 0.25, y: 2.78, w: 3.4, h: 1.9, fontFace: FONT_KO, fontSize: 13, color: T.text });
    });
    addGlassCard(pptx, s, T, { x: 0.55, y: 5.42, w: 12.2, h: 1.15, fillColor: '0E2926', borderColor: T.accent });
    s.addText('포털 바로가기: https://new-psi-eta.vercel.app   |   상단 「● 관리자 확인 기준 ▾」으로 언제든 브리핑 바 토글 가능', {
      x: 0.85, y: 5.75, w: 11.6, h: 0.5, fontFace: FONT_KO, fontSize: 14, bold: true, color: T.accent, align: 'center',
    });
    s.addNotes('하루 3분만 투자하셔도 전 현장의 안전보건 이행과 대표이사 결재 증빙이 완벽하게 관리됩니다. 감사합니다.');
  }

  return pptx;
}

function buildFieldDeck() {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'PSI Platform Team';
  pptx.title = 'PSI V4.1 현장 실무진용 설명회 발표자료';
  pptx.subject = 'TBM 12개국어 방송 · OCR 기록지 · 사진점검 전후 비교 · A4/QR 교육';
  const T = FIELD_THEME;
  const total = 10;

  // S01 Cover
  {
    const s = pptx.addSlide();
    s.background = { color: T.bg };
    s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: 0.08, fill: { color: T.accent }, line: { color: T.accent, width: 0 } });
    addGlassCard(pptx, s, T, { x: 0.65, y: 0.85, w: 4.8, h: 0.42, fillColor: '0C2B33', borderColor: T.accent });
    s.addText('FIELD PRACTITIONER GUIDE · PSI V4.1', { x: 0.78, y: 0.91, w: 4.5, h: 0.3, fontFace: FONT_KO, fontSize: 11, bold: true, color: T.accent });

    s.addText('현장 실무자의 손을 덜어주는\n가장 스마트한 안전 파트너 PSI', {
      x: 0.65, y: 1.55, w: 6.4, h: 1.75, fontFace: FONT_KO, fontSize: 31, bold: true, color: T.text, breakLine: true,
    });
    s.addText('수기 기록지 OCR 해독 · 12개국어 TBM 자동 음성 방송 · 사진 전후 비교 슬라이더 · A4/PPTX 원클릭 생성', {
      x: 0.65, y: 3.45, w: 6.3, h: 0.75, fontFace: FONT_KO, fontSize: 13.5, color: T.muted,
    });

    const badges = [
      ['12개국어 TBM 무료 자연음성', 'Microsoft Edge 권장 · 한국어 릴레이 콘솔 + 2단 자막'],
      ['원클릭 현장 서류 자동화', '수기 OCR + A4 교육자료/PPTX + 조치 전·후 비교'],
      ['첫 화면 즉시 업무 (V4.1)', '불필요한 배너 자동 숨김 + 우측 CSV 등록 드로어'],
    ];
    badges.forEach((b, idx) => {
      const py = 4.45 + idx * 0.76;
      addGlassCard(pptx, s, T, { x: 0.65, y: py, w: 6.1, h: 0.62, fillColor: T.panel });
      s.addText(`★ ${b[0]}`, { x: 0.85, y: py + 0.06, w: 5.7, h: 0.26, fontFace: FONT_KO, fontSize: 12, bold: true, color: T.accent });
      s.addText(b[1], { x: 0.85, y: py + 0.32, w: 5.7, h: 0.24, fontFace: FONT_KO, fontSize: 10, color: T.muted });
    });

    addScreenshotFrame(pptx, s, T, 'tbm-console.png', '현장 실전 화면 · 12개국어 TBM 음성·전광판 콘솔', 7.0, 1.35, 5.75, 4.4);
    s.addText('발표 대상: 현장소장 · 안전/보건관리자 · 공종별 팀장 · 관리 실무자', { x: 0.65, y: 6.95, w: 12.0, h: 0.28, fontFace: FONT_KO, fontSize: 10, color: T.muted });
    s.addNotes('현장 실무진 여러분의 아침 TBM 준비, 수기 위험성평가 정리, 사진대지 편집, 교육 서명 수거 시간을 획기적으로 줄여주는 PSI V4.1 실전 가이드를 소개합니다.');
  }

  // S02 Before & After
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 2, total, '현장 실무진용 설명회', '01 · WORKFLOW INNOVATION', '현장 실무 4대 병목, PSI V4.1 도입 전 vs 후');
    const rows = [
      [
        { text: '업무 영역', options: { bold: true, fill: { color: '13243E' }, color: T.accent } },
        { text: '기존 수작업 방식', options: { bold: true, fill: { color: '13243E' }, color: T.rose } },
        { text: 'PSI V4.1 실무 방식', options: { bold: true, fill: { color: '13243E' }, color: T.accent } },
      ],
      ['아침 TBM 다국어 전달', '한국어로만 설명하거나 번역 앱 일일이 복붙', '12개국어 릴레이 음성 + 2단 자막 + 근로자 QR 확인 집계'],
      ['자필 위험성평가 정리', '모국어 필기 내용을 일일이 타이핑·번역', '사진 찍으면 OCR 다국어 해독·점수화·검수 큐 즉시 생성'],
      ['사진점검·지적 조치 보고', '사진 폴더에서 찾아 엑셀·한글 사진대지 수동 편집', 'AI 공문 자동 등록 + 조치후 사진 드래그 슬라이더 비교'],
      ['교육자료·명부·스티커', 'PPT 별도 제작 + 종이 서명 취합 + 라벨 수동 편집', 'A4/PPTX 자동 생성 + QR 서명 + 근로자 CSV 드로어·스티커 인쇄'],
    ];
    s.addTable(rows, {
      x: 0.55, y: 1.65, w: 12.2, h: 4.95,
      fontFace: FONT_KO, fontSize: 12, color: T.text,
      fill: { color: T.panel },
      border: { pt: 1, color: T.border },
      colW: [2.6, 4.4, 5.2],
      valign: 'middle',
    });
    s.addNotes('실무자 입장에서 가장 귀찮았던 반복 서류 작업 4가지를 화면 하나로 통합했습니다.');
  }

  // S03 Daily Routine
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 3, total, '현장 실무진용 설명회', '02 · DAILY FIELD TIMELINE', '출근부터 퇴근 전 보고까지, 현장 하루 10분 루틴');
    const steps = [
      ['07:00 출근', 'Microsoft Edge로 PSI 접속\n🔔 안전 공지 확인', T.accent],
      ['07:20 TBM', '국적 묶음 1클릭 선택\n12개국어 방송 + QR 스캔', T.indigo],
      ['08:00 작업전', '위험성평가 기록지 촬영\n확인 필요 항목만 검수', T.gold],
      ['14:00 순회', '사진점검 & 지적 조치\n조치후 사진 슬라이더 검증', T.accent],
      ['16:30 마감', 'A4/QR 교육 서명 수거\n본사 이행체계 자동 반영', T.indigo],
    ];
    steps.forEach((st, i) => {
      const sx = 0.55 + i * 2.48;
      addGlassCard(pptx, s, T, { x: sx, y: 1.85, w: 2.32, h: 4.35, borderColor: st[2] });
      s.addText(st[0], { x: sx + 0.16, y: 2.15, w: 2.0, h: 0.42, fontFace: FONT_KO, fontSize: 15, bold: true, color: st[2] });
      s.addText(st[1], { x: sx + 0.16, y: 2.85, w: 2.0, h: 2.6, fontFace: FONT_KO, fontSize: 12, color: T.text });
    });
    s.addNotes('시간대별 루틴만 따라오시면 별도 야근 없이 하루 안전 관리와 본사 증빙 보고가 자동으로 끝납니다.');
  }

  // S04 TBM 12-Language Console
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 4, total, '현장 실무진용 설명회', '03 · TBM MULTILINGUAL KIOSK', '아침 TBM 12개국어 릴레이 음성 & 전체화면 전광판');
    addGlassCard(pptx, s, T, { x: 0.55, y: 1.55, w: 6.1, h: 5.1 });
    s.addText('한국인 관리자 편의 기능 총집합', { x: 0.8, y: 1.8, w: 5.6, h: 0.36, fontFace: FONT_KO, fontSize: 15, bold: true, color: T.accent });
    const tbmPts = [
      '• 12개국어 버튼 모두 한국어 국가명 + 현지어 병기 (VN 베트남어, UZ 우즈베크어 등)',
      '• ✓ 전체 선택(12) · ✕ 일괄 해제 · 📍 현장 국적 · 한·베·중·영 · 동남아/중앙아 빠른 묶음',
      '• 실제 방송 순서 ← / → 실시간 조정 & 0.8x / 0.95x / 1.1x 속도 조절',
      '• Microsoft Edge 자동 감지 (PC·모바일 Edge에서 무료 자연음성 즉시 재생 / 타 브라우저는 Edge용 주소 복사 버튼 제공)',
      '• 전체화면 단축키: Space(재생/정지, 큐 0개면 현재 언어 1회 재생), ←/→(언어 전환), B(안전 구호), ESC(닫기)',
    ];
    s.addText(tbmPts.join('\n\n'), { x: 0.8, y: 2.3, w: 5.6, h: 4.1, fontFace: FONT_KO, fontSize: 11.5, color: T.text, valign: 'top' });
    addScreenshotFrame(pptx, s, T, 'tbm-console.png', '실제 화면 · Edge 안내 배지 + 12개국어 릴레이 콘솔', 6.9, 1.55, 5.85, 5.1);
    s.addNotes('Microsoft Edge 브라우저에서 실행하시면 별도 비용 없이 12개국어 자연음성이 완벽하게 출력됩니다. 전체화면에서 Space와 화살표 키로 진행하세요.');
  }

  // S05 OCR
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 5, total, '현장 실무진용 설명회', '04 · OCR RISK ASSESSMENT', '위험성평가 기록지 촬영 · 다국어 자동 해독 & 검수 큐');
    const ocrCards = [
      ['① 기록지 찍기', '1안 · 2안 · V2.2(PSI-RA-02) 수기 기록지를 카메라로 촬영하거나 사진·PDF 파일 선택', T.accent],
      ['② 다국어 해독·점수화', '베트남어·중국어·우즈베크어 등 자필 걱정사항(Q2)을 AI가 한국어로 자동 해독·6대 지표 산출', T.indigo],
      ['③ 확인 필요 기록 검수', '재확인이 필요한 항목만 모아 원문과 번역을 대조하고 보호 조치·모국어 회신 완료', T.gold],
    ];
    ocrCards.forEach((c, i) => {
      const y = 1.7 + i * 1.65;
      addGlassCard(pptx, s, T, { x: 0.55, y, w: 12.2, h: 1.4, borderColor: c[2] });
      s.addText(c[0], { x: 0.85, y: y + 0.2, w: 11.5, h: 0.36, fontFace: FONT_KO, fontSize: 16, bold: true, color: c[2] });
      s.addText(c[1], { x: 0.85, y: y + 0.68, w: 11.5, h: 0.52, fontFace: FONT_KO, fontSize: 12.5, color: T.text });
    });
    s.addNotes('근로자가 모국어로 적은 종이 기록지를 버리지 말고 사진만 찍으세요. PSI가 원문 보관과 한국어 해석, 후속 조치 대상 분류까지 자동으로 정리합니다.');
  }

  // S06 A4 & Education Hub
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 6, total, '현장 실무진용 설명회', '05 · UNIFIED EDUCATION HUB', '한 장 교육자료 (A4 · PPTX) → QR 다국어 전파 → 서명 환류');
    addScreenshotFrame(pptx, s, T, 'education-hub.png', 'V4.1 실제 화면 · 중복 헤더 제거로 첫 화면에 5단계 작업창 즉시 노출', 0.55, 1.55, 6.85, 5.1);
    addGlassCard(pptx, s, T, { x: 7.65, y: 1.55, w: 5.1, h: 5.1, borderColor: T.indigo });
    s.addText('3개 통합 탭 원스톱 워크플로우', { x: 7.9, y: 1.85, w: 4.6, h: 0.38, fontFace: FONT_KO, fontSize: 16, bold: true, color: T.indigo });
    const eduPts = [
      '• 탭 1 [한 장 교육자료 (A4·PPTX)]: 자료 모으기 → AI 초안 → 5단계 검수 → 한 장 편집 → PNG·PDF·PPTX 출력',
      '• 안전 공지 자동 연동: 🔔 안전 공지에 등록된 활성 지시사항을 원클릭으로 교육자료에 반영',
      '• 탭 2 [QR·다국어 전파]: 다국어 QR 생성 및 카톡·밴드 공유',
      '• 탭 3 [환류·서명 현황]: 미서명자 추적 후 「🛡️ 이행체계 증빙 반영 →」 클릭으로 보고 종결',
    ];
    s.addText(eduPts.join('\n\n'), { x: 7.9, y: 2.45, w: 4.6, h: 3.9, fontFace: FONT_KO, fontSize: 12, color: T.text, valign: 'top' });
    s.addNotes('교육자료 만들기, QR 뿌리기, 서명 받기가 한 허브 안에서 1-2-3 탭으로 이어집니다. V4.1에서는 중복 배너를 제거해 스크롤 없이 작업할 수 있습니다.');
  }

  // S07 Inspection & Before/After
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 7, total, '현장 실무진용 설명회', '06 · INSPECTION & BEFORE/AFTER', '사진점검 · AI 공문 등록 · 조치 전·후 드래그 비교 슬라이더');
    const col = [
      ['1. 현장 사진점검', '위험 개소 촬영 및 즉시 개선 기록을 남기고 필요 시 통합 지적 대장으로 바로 발행합니다.', T.accent],
      ['2. AI 공문 & 안전한 삭제', '원청·감독관 지적 공문을 AI로 자동 추출·등록하고, 실수 방지를 위한 2단계 [삭제 확인] 및 Toast 알림을 제공합니다.', T.gold],
      ['3. 전·후 사진 슬라이더 (V4.1)', '카드 하단 「📷 조치후 사진」 등록 후 「⇄ 전·후 사진 비교」를 열면 사진 위 직접 드래그·키보드 ←/→·스냅 버튼으로 검증합니다.', T.indigo],
    ];
    col.forEach((c, idx) => {
      const cx = 0.55 + idx * 4.18;
      addGlassCard(pptx, s, T, { x: cx, y: 1.75, w: 3.92, h: 4.75, borderColor: c[2] });
      s.addText(c[0], { x: cx + 0.25, y: 2.05, w: 3.4, h: 0.44, fontFace: FONT_KO, fontSize: 16, bold: true, color: c[2] });
      s.addText(c[1], { x: cx + 0.25, y: 2.75, w: 3.4, h: 3.2, fontFace: FONT_KO, fontSize: 12.5, color: T.text });
    });
    s.addNotes('원청 지적사항 공문을 사진 찍어 올리면 AI가 위치와 기한을 자동 채우고, 시정 후 사진을 올리면 전·후 슬라이더로 깔끔하게 증빙할 수 있습니다.');
  }

  // S08 Worker Management Drawer
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 8, total, '현장 실무진용 설명회', '07 · WORKER REGISTRY & STICKER', '첫 화면 명부 즉시 확인 + 우측 CSV 등록 드로어');
    addScreenshotFrame(pptx, s, T, 'workers-firstfold.png', '첫 화면 · 검색·미등록 필터·명부 즉시 노출', 0.55, 1.55, 6.0, 4.9);
    addScreenshotFrame(pptx, s, T, 'workers-drawer.png', '우측 Glass Drawer · CSV 대량 업로드·1명 등록 (ESC 닫기)', 6.78, 1.55, 6.0, 4.9);
    s.addText('💡 등록 결과 요약 및 Toast 알림이 드로어 내부 상단에 즉시 표시되어 창을 닫지 않고도 신규/보완 건수를 바로 확인할 수 있습니다.', {
      x: 0.55, y: 6.62, w: 12.2, h: 0.38, fontFace: FONT_KO, fontSize: 11, bold: true, color: T.accent,
    });
    s.addNotes('과거에는 등록 폼이 화면 위를 차지해 명단이 안 보였지만, V4.1에서는 명단·스티커 발급이 첫 화면에 바로 나오고 등록·CSV만 우측 드로어로 열립니다.');
  }

  // S09 Settings & Auto Mapping
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 9, total, '현장 실무진용 설명회', '08 · SETTINGS & AUTO-SYNC', '환경설정 미저장 보호 바 & 실무 기록 → 본사 자동 반영표');
    addScreenshotFrame(pptx, s, T, 'settings-unsaved.png', 'V4.1 · 현장·공종 수정 시 하단 미저장 플로팅 바 & 이탈 방지', 0.55, 1.55, 6.3, 5.0);
    const mapRows = [
      [
        { text: '실무자 입력 항목', options: { bold: true, fill: { color: '13243E' }, color: T.accent } },
        { text: '자동 반영되는 경영진 화면', options: { bold: true, fill: { color: '13243E' }, color: T.accent } },
      ],
      ['OCR 기록지 촬영·검수', '위험관리 홈(3D 구체·미완료 지표) + 이행체계 증빙'],
      ['통합 지적 조치 완료·사진', '이행체계 확보의무 완료 + 법정 마감 D-Day 경보 해제'],
      ['TBM 공지 QR 스캔 확인', '공지센터 열람률(%) + SAPA 법정 증빙 ZIP CSV 편입'],
      ['교육자료 QR 서명 수거', '위험관리 홈 서명률 요약 + 이행체계 교육 증빙'],
    ];
    s.addTable(mapRows, {
      x: 7.05, y: 1.55, w: 5.7, h: 5.0,
      fontFace: FONT_KO, fontSize: 11.5, color: T.text,
      fill: { color: T.panel },
      border: { pt: 1, color: T.border },
      colW: [2.4, 3.3],
      valign: 'middle',
    });
    s.addNotes('환경설정에서 공종 텍스트만 고쳐도 하단 플로팅 저장 바가 뜨며, 실무진이 입력하는 모든 기록은 자동으로 본사 경영진 화면에 올라갑니다.');
  }

  // S10 Cheat Sheet & Closing
  {
    const s = pptx.addSlide();
    setupSlideChrome(pptx, s, T, 10, total, '현장 실무진용 설명회', '09 · FIELD CHEAT SHEET', '현장 1분 핵심 체크 & 바로가기');
    const cheat = [
      ['1. Edge 사용 권장', 'PC·모바일 모두 Microsoft Edge로 접속하면 12개국어 TBM 음성이 100% 무료 재생됩니다.', T.accent],
      ['2. 키보드 단축키', 'Ctrl+K(빠른 이동), TBM 전체화면 [Space(재생/정지) · ←→(언어) · B(구호) · ESC(닫기)]', T.indigo],
      ['3. 야외·모바일 팁', '햇빛 아래에선 「화면 설정 → 고대비」, 모바일(390px)에선 하단 5대 고정 바로 한 손 조작!', T.gold],
    ];
    cheat.forEach((c, i) => {
      const cx = 0.55 + i * 4.18;
      addGlassCard(pptx, s, T, { x: cx, y: 1.75, w: 3.92, h: 3.35, borderColor: c[2] });
      s.addText(c[0], { x: cx + 0.25, y: 2.05, w: 3.4, h: 0.45, fontFace: FONT_KO, fontSize: 18, bold: true, color: c[2] });
      s.addText(c[1], { x: cx + 0.25, y: 2.75, w: 3.4, h: 1.9, fontFace: FONT_KO, fontSize: 12.5, color: T.text });
    });
    addGlassCard(pptx, s, T, { x: 0.55, y: 5.42, w: 12.2, h: 1.15, fillColor: '0C2B33', borderColor: T.accent });
    s.addText('현장 접속: https://new-psi-eta.vercel.app   |   설명회 웹덱: https://new-psi-eta.vercel.app/briefing/field', {
      x: 0.85, y: 5.75, w: 11.6, h: 0.5, fontFace: FONT_KO, fontSize: 13.5, bold: true, color: T.accent, align: 'center',
    });
    s.addNotes('Microsoft Edge와 단축키 몇 개만 기억하시면 내일 아침 TBM부터 바로 활용하실 수 있습니다. 감사합니다.');
  }

  return pptx;
}

async function main() {
  const execPptx = buildExecutiveDeck();
  const fieldPptx = buildFieldDeck();

  const execDocsPath = path.join(DOCS_OUT, 'PSI_경영진용_설명회_발표자료_V4.1.pptx');
  const execPubPath = path.join(PUB_OUT, 'PSI_Executive_Briefing_V4.1.pptx');
  const fieldDocsPath = path.join(DOCS_OUT, 'PSI_현장실무진용_설명회_발표자료_V4.1.pptx');
  const fieldPubPath = path.join(PUB_OUT, 'PSI_Field_Briefing_V4.1.pptx');

  await execPptx.writeFile({ fileName: execDocsPath });
  fs.copyFileSync(execDocsPath, execPubPath);

  await fieldPptx.writeFile({ fileName: fieldDocsPath });
  fs.copyFileSync(fieldDocsPath, fieldPubPath);

  console.log('Generated PPTX decks:');
  for (const p of [execDocsPath, execPubPath, fieldDocsPath, fieldPubPath]) {
    const stat = fs.statSync(p);
    console.log(`- ${path.relative(ROOT, p)} (${stat.size} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
