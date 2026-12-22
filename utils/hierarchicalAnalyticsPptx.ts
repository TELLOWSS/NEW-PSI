import type { HierarchicalSafetyAnalysis } from './hierarchicalSafetyAnalytics';
import { buildPsiExportFileName } from './exportFileNaming';

export interface HierarchicalAnalyticsTopographySlideInput {
    imageDataUrl?: string;
    title?: string;
    scopeText?: string;
    volumeText?: string;
    shadowRiskText?: string;
    peakLabel?: string;
}

export interface HierarchicalAnalyticsDeckSlide {
    slideNumber: number;
    kind: 'cover_summary' | 'site_comparison' | 'trade_nationality' | 'worker_cohorts' | 'risk_topography';
    title: string;
    subtitle: string;
    kpiCards?: ReadonlyArray<{ label: string; value: string; sub: string }>;
    tableHeaders?: readonly string[];
    tableRows?: ReadonlyArray<readonly string[]>;
    bullets?: readonly string[];
    imageDataUrl?: string;
    narrativeCards?: ReadonlyArray<{ title: string; text: string }>;
}

export interface HierarchicalAnalyticsDeckSpec {
    asOfDate: string;
    reporterLabel: string;
    fileName: string;
    totalSlides: number;
    slides: readonly HierarchicalAnalyticsDeckSlide[];
}

export const buildHierarchicalAnalyticsDeckSpec = (
    analysis: HierarchicalSafetyAnalysis,
    options?: {
        asOfDate?: string;
        reporterLabel?: string;
        topography?: HierarchicalAnalyticsTopographySlideInput;
    },
): HierarchicalAnalyticsDeckSpec => {
    const asOfDate = options?.asOfDate || new Date().toISOString().slice(0, 10);
    const reporterLabel = String(options?.reporterLabel || '').trim() || '본사 CSO · 안전보건실';
    const ev = analysis.executiveVerdict;
    const df = analysis.domesticVsForeignSummary;
    const gapText = `${df.gap >= 0 ? `+${df.gap}` : df.gap}점`;

    const siteRows = analysis.sites.slice(0, 10).map((s) => [
        s.siteName,
        `${s.recordCount}건 / ${s.workerCount}명`,
        `${s.participationRate}%`,
        `${s.averageScore}점`,
        `σ=${s.stdDev}`,
        `${s.upwardLevelingIndex}`,
        s.verdictLabel,
    ]);

    const tradeRows = analysis.trades.slice(0, 8).map((t) => [
        t.trade,
        `${t.workerCount}명`,
        `${t.mean}점`,
        `${t.p25}~${t.p75}`,
        `σ=${t.stdDev}`,
        `${t.highRiskRate}%`,
        t.verdictLabel,
    ]);

    const topGrowthWorkers = [...analysis.workers]
        .filter((w) => w.assessmentCount >= 2 && w.deltaScore > 0)
        .sort((a, b) => b.deltaScore - a.deltaScore)
        .slice(0, 5)
        .map((w) => `상승 우수: ${w.name} (${w.jobField} · ${w.nationality}) ${w.initialScore} → ${w.latestScore}점 (+${w.deltaScore})`);

    const priorityCareWorkers = analysis.workers
        .filter((w) => w.cohort === 'immediate_care' || w.cohort === 'drop_alert')
        .slice(0, 5)
        .map((w) => `우선 보호: ${w.name} (${w.jobField} · ${w.nationality}) 최근 ${w.latestScore}점`);

    const slides: HierarchicalAnalyticsDeckSlide[] = [
        {
            slideNumber: 1,
            kind: 'cover_summary',
            title: '현장·공종·근로자 자율 판단 통계 경영진 보고',
            subtitle: `기준일 ${asOfDate} · 보고: ${reporterLabel} · 표본 신뢰도: ${ev.sampleConfidence} (${analysis.totalRecords.toLocaleString()}건 / ${analysis.totalWorkers.toLocaleString()}명)`,
            kpiCards: [
                { label: '종합 판정', value: ev.overallLabel, sub: `상향 평준화 지수 ${ev.upwardLevelingIndex}` },
                { label: '평균 / 제출자', value: `${ev.averageScore} / ${ev.submittedAverageScore}`, sub: `편차 σ=${ev.stdDev}` },
                { label: '참여율', value: `${ev.participationRate}%`, sub: `우선지원 비중 ${ev.highRiskRate}%` },
                { label: '내·외국인 격차', value: gapText, sub: `내국인 ${df.domesticMean} vs 외국인 ${df.foreignMean}` },
            ],
            bullets: ev.priorityActions.map((a, idx) => `${idx + 1}. ${a.title} — ${a.detail}`),
        },
        {
            slideNumber: 2,
            kind: 'site_comparison',
            title: '현장별 종합 진단 비교',
            subtitle: `대상 현장 ${analysis.sites.length}개소 · 편차·참여율·평준화지수 기준 자율 판정`,
            tableHeaders: ['현장명', '기록 / 인원', '참여율', '평균', '편차', '평준화지수', '판정'],
            tableRows: siteRows.length > 0 ? siteRows : [['데이터 없음', '-', '-', '-', '-', '-', '-']],
        },
        {
            slideNumber: 3,
            kind: 'trade_nationality',
            title: '공종별 위험 편차 및 국적별 격차',
            subtitle: `외국인 비중 ${df.foreignShareRate}% · 내국인 대비 격차 ${gapText} (외국인 ${df.foreignWorkers}명 / 내국인 ${df.domesticWorkers}명)`,
            tableHeaders: ['공종', '인원', '평균', 'IQR(P25~P75)', '편차', '우선지원', '판정'],
            tableRows: tradeRows.length > 0 ? tradeRows : [['데이터 없음', '-', '-', '-', '-', '-', '-']],
            bullets: analysis.nationalities.slice(0, 6).map(
                (n) => `${n.nationality}: ${n.workerCount}명 · 평균 ${n.mean}점 · 참여율 ${n.participationRate}%${n.gapVsDomestic !== null ? ` (내국인 대비 ${n.gapVsDomestic >= 0 ? `+${n.gapVsDomestic}` : n.gapVsDomestic}점)` : ''}`,
            ),
        },
        {
            slideNumber: 4,
            kind: 'worker_cohorts',
            title: '보호 코호트 분포 및 다월 성장·보호 대상',
            subtitle: '징계성 서열화가 아닌 지원·보호·성장 관점의 맞춤 교육 환류 대상',
            kpiCards: [
                { label: '즉시 보호·면담', value: `${analysis.cohortCounts.immediate_care}명`, sub: '우선 안전 조치' },
                { label: '급락 주의', value: `${analysis.cohortCounts.drop_alert}명`, sub: '최근 추세 하락' },
                { label: '미제출 계도', value: `${analysis.cohortCounts.coaching_unsubmitted}명`, sub: '참여 유도 교육' },
                { label: '성장 상승형', value: `${analysis.cohortCounts.rising_growth}명`, sub: `안정 정착 ${analysis.cohortCounts.steady_stable}명` },
            ],
            bullets: [
                ...(topGrowthWorkers.length > 0 ? topGrowthWorkers : ['다월 성장 우수 데이터 수집 진행 중']),
                ...(priorityCareWorkers.length > 0 ? priorityCareWorkers : ['현재 즉시 보호·급락 주의 인원 없음']),
            ],
        },
    ];

    if (options?.topography) {
        const topo = options.topography;
        slides.push({
            slideNumber: slides.length + 1,
            kind: 'risk_topography',
            title: topo.title || `${analysis.totalRecords.toLocaleString()}건의 수기 기록이 보여주는 현장의 실체`,
            subtitle: `건축 도면형 3D 위험 밀도 지형도 (2D 가우시안 KDE)${topo.peakLabel ? ` · 최다 밀집: ${topo.peakLabel}` : ''}`,
            imageDataUrl: topo.imageDataUrl,
            narrativeCards: [
                { title: '[ 시야의 확장 ]', text: topo.scopeText || '한 사람의 기록에서 현장 전체의 위험 지형도로 시선을 확장했습니다.' },
                { title: '[ 데이터 볼륨 ]', text: topo.volumeText || `수기 기록 ${analysis.totalRecords.toLocaleString()}건 / ${analysis.totalWorkers.toLocaleString()}명 반영` },
                { title: '[ 그림자 리스크 ]', text: topo.shadowRiskText || '대조 전·외국어·예시 복사 의심 등 집중 검수 대상 표시' },
            ],
        });
    }

    return {
        asOfDate,
        reporterLabel,
        fileName: buildPsiExportFileName({
            tokens: ['PSI', '경영진통계보고', asOfDate],
            extension: 'pptx',
        }),
        totalSlides: slides.length,
        slides,
    };
};

export const exportHierarchicalAnalyticsPptx = async (
    analysis: HierarchicalSafetyAnalysis,
    options?: {
        asOfDate?: string;
        reporterLabel?: string;
        topography?: HierarchicalAnalyticsTopographySlideInput;
    },
): Promise<string> => {
    const spec = buildHierarchicalAnalyticsDeckSpec(analysis, options);
    const { default: PptxGenJS } = await import('pptxgenjs');
    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.title = 'PSI 경영진 통계 보고';
    pptx.author = spec.reporterLabel;

    for (const slideSpec of spec.slides) {
        const slide = pptx.addSlide();
        slide.background = { color: 'F8FAFC' };

        slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 1.05, fill: { color: '0F172A' } });
        slide.addText(slideSpec.title, {
            x: 0.55,
            y: 0.16,
            w: 11.4,
            h: 0.45,
            fontSize: 22,
            bold: true,
            color: 'FFFFFF',
        });
        slide.addText(slideSpec.subtitle, {
            x: 0.55,
            y: 0.6,
            w: 11.4,
            h: 0.3,
            fontSize: 11,
            color: 'CBD5E1',
        });
        slide.addText(`${slideSpec.slideNumber} / ${spec.totalSlides}`, {
            x: 12.1,
            y: 0.32,
            w: 0.8,
            h: 0.3,
            fontSize: 11,
            color: '94A3B8',
            align: 'right',
        });

        let cursorY = 1.35;

        if (slideSpec.kpiCards && slideSpec.kpiCards.length > 0) {
            const cardW = 2.95;
            const gap = 0.2;
            slideSpec.kpiCards.forEach((card, idx) => {
                const x = 0.55 + idx * (cardW + gap);
                slide.addShape(pptx.ShapeType.roundRect, {
                    x,
                    y: cursorY,
                    w: cardW,
                    h: 1.35,
                    fill: { color: 'FFFFFF' },
                    line: { color: 'CBD5E1', width: 1 },
                });
                slide.addText(card.label, { x: x + 0.18, y: cursorY + 0.15, w: cardW - 0.36, h: 0.28, fontSize: 11, color: '64748B', bold: true });
                slide.addText(card.value, { x: x + 0.18, y: cursorY + 0.46, w: cardW - 0.36, h: 0.48, fontSize: 20, color: '0F172A', bold: true });
                slide.addText(card.sub, { x: x + 0.18, y: cursorY + 0.96, w: cardW - 0.36, h: 0.25, fontSize: 10, color: '475569' });
            });
            cursorY += 1.7;
        }

        if (slideSpec.tableHeaders && slideSpec.tableRows) {
            const tableData = [
                slideSpec.tableHeaders.map((text) => ({
                    text,
                    options: { bold: true, color: 'FFFFFF', fill: { color: '1E293B' }, fontSize: 10 },
                })),
                ...slideSpec.tableRows.map((row, rowIdx) =>
                    row.map((cell) => ({
                        text: cell,
                        options: {
                            color: '0F172A',
                            fill: { color: rowIdx % 2 === 0 ? 'FFFFFF' : 'F1F5F9' },
                            fontSize: 9.5,
                        },
                    })),
                ),
            ];
            const tableHeight = Math.min(3.9, 0.45 + slideSpec.tableRows.length * 0.38);
            slide.addTable(tableData, {
                x: 0.55,
                y: cursorY,
                w: 12.23,
                border: { type: 'solid', color: 'CBD5E1', pt: 0.5 },
                valign: 'middle',
            });
            cursorY += tableHeight + 0.25;
        }

        if (slideSpec.bullets && slideSpec.bullets.length > 0) {
            slide.addShape(pptx.ShapeType.roundRect, {
                x: 0.55,
                y: cursorY,
                w: 12.23,
                h: Math.max(1.2, Math.min(3.6, slideSpec.bullets.length * 0.36 + 0.4)),
                fill: { color: 'FFFFFF' },
                line: { color: 'E2E8F0', width: 1 },
            });
            slide.addText(
                slideSpec.bullets.map((line) => `• ${line}`).join('\n'),
                {
                    x: 0.78,
                    y: cursorY + 0.18,
                    w: 11.75,
                    h: Math.max(0.9, Math.min(3.2, slideSpec.bullets.length * 0.36)),
                    fontSize: 11,
                    color: '1E293B',
                    valign: 'top',
                },
            );
        }

        if (slideSpec.kind === 'risk_topography') {
            if (slideSpec.imageDataUrl) {
                slide.addImage({
                    data: slideSpec.imageDataUrl,
                    x: 0.55,
                    y: 1.3,
                    w: 8.15,
                    h: 4.96,
                });
            }
            if (slideSpec.narrativeCards && slideSpec.narrativeCards.length > 0) {
                slideSpec.narrativeCards.forEach((nc, ni) => {
                    const ny = 1.3 + ni * 1.72;
                    const accent = ni === 0 ? 'EA580C' : ni === 1 ? '0284C7' : 'B45309';
                    slide.addShape(pptx.ShapeType.roundRect, {
                        x: 8.95,
                        y: ny,
                        w: 3.83,
                        h: 1.54,
                        fill: { color: ni === 2 ? 'FFFBEB' : 'FFFFFF' },
                        line: { color: ni === 2 ? 'FCD34D' : 'CBD5E1', width: 1 },
                    });
                    slide.addText(nc.title, { x: 9.15, y: ny + 0.14, w: 3.43, h: 0.3, fontSize: 11.5, bold: true, color: accent });
                    slide.addText(nc.text, { x: 9.15, y: ny + 0.48, w: 3.43, h: 0.94, fontSize: 10, color: '1E293B', valign: 'top' });
                });
            }
        }
    }

    await pptx.writeFile({ fileName: spec.fileName });
    return spec.fileName;
};
