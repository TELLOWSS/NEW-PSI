import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import type { WorkerRecord } from '../types';
import {
    buildMonthlyGuidanceInsights,
    buildNationalityGrowthRows,
    buildStandardHazardTop,
    countUniqueWorkersSafely,
    GUIDANCE_LANGUAGE_CODES,
    GUIDANCE_LANGUAGE_SPECS,
    type GuidanceHazardKey,
} from '../utils/monthlyGuidanceMultilingual';
import { MonthlyOnePageCard } from '../components/report/MonthlyOnePageCard';

const ALL_HAZARDS: GuidanceHazardKey[] = [
    'fall',
    'falling-object',
    'caught',
    'crushed',
    'collapse',
    'electric',
    'fire',
    'cut',
    'collision',
    'asphyxia',
    'heat',
    'slip-trip',
    'other',
];

const HANGUL_RE = /[가-힣]/;

function makeRecord(
    overrides: Omit<Partial<WorkerRecord>, 'psiBigDataMeta'> & {
        psiBigDataMeta?: Record<string, unknown>;
    },
): WorkerRecord {
    return {
        id: 'r1',
        siteId: 'site-test',
        name: '합성근로자',
        jobField: '형틀',
        date: '2026-12-28',
        nationality: '대한민국',
        language: 'KO',
        handwrittenAnswers: [],
        psiBigDataMeta: {
            siteId: 'site-test',
            formCode: 'PSI-RA-01',
            completionRate: 80,
            specificityLevel: 2,
            standardHazards: ['fall'],
        },
        ...overrides,
    } as unknown as WorkerRecord;
}

describe('monthly guidance multilingual signature', () => {
    it('covers all 12 required languages with zero Korean text leaked inside foreign copy', () => {
        expect(GUIDANCE_LANGUAGE_CODES).toEqual([
            'ko', 'en', 'vi', 'zh', 'km', 'id', 'ru', 'mn', 'my', 'th', 'kk', 'uz',
        ]);
        for (const code of GUIDANCE_LANGUAGE_CODES) {
            const spec = GUIDANCE_LANGUAGE_SPECS[code];
            expect(spec).toBeTruthy();
            const strings: string[] = [
                spec.ui.sheetBadge,
                spec.ui.title,
                spec.ui.topHazardsTitle,
                spec.ui.voiceTitle,
                spec.ui.growthTitle,
                spec.ui.promiseTitle,
                spec.ui.promiseText,
                spec.ui.emergencyTitle,
                spec.ui.stop,
                spec.ui.evacuate,
                spec.ui.report,
                spec.ui.voiceEmpty,
                spec.ui.growthPraise,
                spec.ui.footerNotice,
                spec.ui.voiceSummary(3, 1, Object.values(spec.categories)[0]),
                spec.ui.growthSummary(85.2, 42),
                ...Object.values(spec.categories),
                ...ALL_HAZARDS.flatMap((k) => [spec.hazards[k].label, spec.hazards[k].action]),
            ];
            for (const s of strings) {
                expect(s.trim().length).toBeGreaterThan(0);
                if (code !== 'ko') {
                    expect(s).not.toMatch(HANGUL_RE);
                }
            }
        }
    });

    it('uses standardized hazard codes and never counts OCR review prompts as TOP hazards', () => {
        const rows = [
            makeRecord({
                id: 'a',
                weakAreas: ['일부 문항 공백 (1,3번 미기재)'],
                suggestions: ['원본 이미지와 대조해 성명·공종 확인 후 빅데이터 확정'],
                psiBigDataMeta: { standardHazards: ['fall', 'caught'] },
            }),
            makeRecord({
                id: 'b',
                weakAreas: ['일부 문항 공백'],
                psiBigDataMeta: { standardHazards: ['fall'] },
            }),
            makeRecord({
                id: 'c',
                psiBigDataMeta: { rosterMatchStatus: 'not_submitted', standardHazards: ['fire'] },
            }),
        ];
        const top = buildStandardHazardTop(rows, 5);
        expect(top.map((t) => [t.key, t.count])).toEqual([
            ['fall', 2],
            ['caught', 1],
        ]);
        expect(JSON.stringify(top)).not.toContain('일부 문항 공백');
        expect(JSON.stringify(top)).not.toContain('원본 이미지');
    });

    it('groups nationalities with fewer than 5 records into 기타·소수 국적 and merges 한국/대한민국', () => {
        const cur = [
            ...Array.from({ length: 5 }, (_, i) =>
                makeRecord({ id: `ko-${i}`, nationality: i === 0 ? '한국' : '대한민국' }),
            ),
            ...Array.from({ length: 3 }, (_, i) =>
                makeRecord({ id: `kk-${i}`, nationality: '카자흐스탄' }),
            ),
            makeRecord({ id: 'uz-0', nationality: '우즈베키스탄' }),
        ];
        const prev = [
            ...Array.from({ length: 5 }, (_, i) =>
                makeRecord({
                    id: `p-ko-${i}`,
                    nationality: '대한민국',
                    psiBigDataMeta: { rosterMatchStatus: i === 0 ? 'not_submitted' : 'exact' },
                }),
            ),
        ];
        const insights = buildMonthlyGuidanceInsights(cur, prev);
        expect(insights.minorityNationalitiesCount).toBe(2);
        expect(insights.nationalityRows.map((r) => [r.nationality, r.rosterTotal, r.isMinorityGroup])).toEqual([
            ['대한민국', 5, false],
            ['기타·소수 국적', 4, true],
        ]);
        expect(insights.nationalityRows[0].deltaParticipation).toBe(20);
        // Minority names must never leak into the comparison table rows
        expect(JSON.stringify(insights.nationalityRows)).not.toContain('카자흐스탄');
        expect(JSON.stringify(insights.nationalityRows)).not.toContain('우즈베키스탄');
    });

    it('does not merge homonyms by name alone', () => {
        const homonyms = [
            makeRecord({ id: 'h1', name: '김민수', psiBigDataMeta: { rosterNo: '1', siteId: 'site-test' } }),
            makeRecord({ id: 'h2', name: '김민수', psiBigDataMeta: { rosterNo: '2', siteId: 'site-test' } }),
        ];
        expect(countUniqueWorkersSafely(homonyms)).toBe(2);
    });

    it('renders MonthlyOnePageCard cleanly for all 12 languages with pictograms, A3 mode, completed action, delta, and QR admin label', () => {
        const prev = [
            makeRecord({ id: 'p1', psiBigDataMeta: { rosterMatchStatus: 'not_submitted' } }),
            makeRecord({ id: 'p2', psiBigDataMeta: { rosterMatchStatus: 'exact' } }),
        ];
        const insights = buildMonthlyGuidanceInsights([
            makeRecord({
                id: 'x1',
                psiBigDataMeta: {
                    standardHazards: ['fall', 'falling-object', 'electric'],
                    workerOpinionIntake: {
                        kind: 'proposal',
                        isProposal: true,
                        summary: '난간 보강 요청',
                        category: '시설·가설 보강',
                        urgency: 'immediate',
                        method: 'ai_precomputed',
                    },
                },
            }),
        ], prev);
        expect(insights.prevParticipationRate).toBe(50);
        expect(insights.deltaParticipation).toBe(50);

        for (const code of GUIDANCE_LANGUAGE_CODES) {
            const html = renderToStaticMarkup(
                React.createElement(MonthlyOnePageCard, {
                    language: code,
                    siteName: '용인 2·3단지',
                    periodLabel: '2026-12',
                    insights,
                    completedActionNote: '102동 비계 발판 물기 제거 완료',
                    qrValue: 'https://new-psi-eta.vercel.app/?guidancePeriod=2026-12',
                    showQr: true,
                    paperSize: code === 'ko' ? 'a3' : 'a4',
                }),
            );
            expect(html).toContain(`data-mg-a4-sheet="${code}"`);
            expect(html).toContain('mg-a4-hazard-svg');
            expect(html).toContain('대표 조치 완료');
            expect(html).toContain('102동 비계 발판 물기 제거 완료');
            expect(html).toContain('▲ +50.0%p');
            expect(html).toContain('관리자 권한용');
            if (code !== 'ko') {
                expect(html).toContain('관리자 확인용: 참여율 100%');
            } else {
                expect(html).toContain('is-a3');
                expect(html).toContain('data-mg-paper="a3"');
            }
            expect(html).not.toMatch(/NaN|undefined/);
        }

        const source = readFileSync(new URL('../pages/MonthlyGuidanceReport.tsx', import.meta.url), 'utf8');
        expect(source).not.toContain('분모');
        expect(source).not.toContain('산식');
        expect(source).not.toContain('alert(');
        expect(source).toContain('useState(true)');
        expect(source).toContain('관리자 권한용');
        expect(source).toContain('meta.siteName');
        expect(source).toContain('60000');
        expect(source).toContain('saveCardAsPng');

        const hubSource = readFileSync(new URL('../components/workspaces/UnifiedEvidenceReportHub.tsx', import.meta.url), 'utf8');
        expect(hubSource).toContain('workerRecords={analyticsRecords}');
        expect(hubSource).toContain('workspaceLinkedCount={workspaceLinkedCount}');

        const appSource = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
        expect(appSource).toContain('<Reports workerRecords={analyticsWorkerRecords} workspaceLinkedCount={paperWorkspaceRecords.length}');

        const reportsSource = readFileSync(new URL('../pages/Reports.tsx', import.meta.url), 'utf8');
        expect(reportsSource).toContain('작성 전 읽기용 묶음 인쇄 (A4 1장/인)');
        expect(reportsSource).toContain('WorkerBatchCertificatePrint');
        const batchPrintSource = readFileSync(new URL('../components/report/WorkerBatchCertificatePrint.tsx', import.meta.url), 'utf8');
        expect(batchPrintSource).toContain('report-batch-print-portal');
        expect(batchPrintSource).toContain('includeAdminAppendix={false}');

        const individualSource = readFileSync(new URL('../pages/IndividualReport.tsx', import.meta.url), 'utf8');
        expect(individualSource).toContain('getCaptureScale');
    });
});
