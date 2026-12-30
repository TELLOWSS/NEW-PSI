import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import {
    buildWorkerPersonalizedReport,
    isInternalReviewBoilerplate,
} from '../utils/workerPersonalizedReport';
import { buildWorkerInterpretationNote } from '../utils/workerInterpretationNote';
import { WorkerInterpretationAppendix } from '../components/report/WorkerInterpretationAppendix';
import { hasHangul, type ReportLanguageCode } from '../utils/reportLanguagePolicy';
import { ReportTemplate } from '../components/ReportTemplate';

const FOREIGN_CASES: Array<{ code: ReportLanguageCode; nationality: string; language: string; sampleAns: string }> = [
    { code: 'vi', nationality: '베트남', language: 'vi', sampleAns: 'Lắp đặt cốp pha tầng 5' },
    { code: 'zh', nationality: '중국', language: 'zh', sampleAns: '5层模板安装作业' },
    { code: 'th', nationality: '태국', language: 'th', sampleAns: 'งานติดตั้งแบบหล่อชั้น 5' },
    { code: 'my', nationality: '미얀마', language: 'my', sampleAns: 'အထပ် ၅ ပုံစံခွက် တပ်ဆင်ခြင်း' },
    { code: 'uz', nationality: '우즈베키스탄', language: 'uz', sampleAns: '5-qavat qolip oʻrnatish' },
    { code: 'km', nationality: '캄보디아', language: 'km', sampleAns: 'ការដំឡើងពុម្ពជាន់ទី ៥' },
    { code: 'id', nationality: '인도네시아', language: 'id', sampleAns: 'Pemasangan bekisting lantai 5' },
    { code: 'ms', nationality: '말레이시아', language: 'ms', sampleAns: 'Pemasangan acuan tingkat 5' },
    { code: 'mn', nationality: '몽골', language: 'mn', sampleAns: '5-р давхрын хэв угсралт' },
    { code: 'ru', nationality: '러시아', language: 'ru', sampleAns: 'Монтаж опалубки на 5 этаже' },
    { code: 'kk', nationality: '카자흐스탄', language: 'kk', sampleAns: '5-қабатта қалып орнату' },
    { code: 'ne', nationality: '네팔', language: 'ne', sampleAns: '५ औं तलामा फर्मवर्क जडान' },
    { code: 'en', nationality: '필리핀', language: 'en', sampleAns: 'Installing formwork on level 5' },
];

function makeRa02Record(patch: Partial<WorkerRecord> = {}): WorkerRecord {
    return {
        id: 'ra02-test-1',
        worker_uuid: 'w-1',
        name: 'Test Worker',
        jobField: '알폼',
        date: '2026-12-28',
        nationality: '대한민국',
        language: 'ko',
        safetyScore: 72,
        safetyLevel: '중급',
        strengths: ['본인 작업의 위험요인을 스스로 기재함'],
        weakAreas: ['일부 문항 공백 (3번 미기재)'],
        improvement: '',
        suggestions: ['원본 이미지와 대조해 성명·공종 확인 후 빅데이터 확정'],
        aiInsights: '[PSI-RA-02 / 용인 푸르지오 원클러스터 2,3단지 / 알폼] 작성률 75%, 인지 구체성 1단계, 위험-대책 정합성 partial',
        score_reason: '작성률 75% · 인지 구체성 1단계 (fall, caught, electric)',
        selfAssessedRiskLevel: '중',
        fullText: '',
        koreanTranslation: '',
        handwrittenAnswers: [
            { questionNumber: '1', answerText: '102동 5층 알폼 인양 작업', koreanTranslation: '102동 5층 알폼 인양 작업' },
            { questionNumber: '2', answerText: '추락, 끼임, 감전', koreanTranslation: '추락, 끼임, 감전' },
            { questionNumber: '3', answerText: '', koreanTranslation: '' },
            { questionNumber: '4', answerText: '안전고리 체결, 102동 난간 보강 필요', koreanTranslation: '안전고리 체결, 102동 난간 보강 필요' },
        ],
        ra02Metadata: {
            formCode: 'PSI-RA-02',
            revision: 'v2.2',
            q1WorkLocation: '102동 5층',
            q2SelectedHazards: ['fall', 'caught', 'electric'],
            q3ExperienceSource: 'experienced',
            q3SiteCheckNeed: 'yes',
            q4PersonalAction: '안전고리 선체결',
            q4SiteRequest: '102동 난간 보강 필요',
        },
        psiBigDataMeta: {
            formCode: 'PSI-RA-02',
            projectPhase: '3차',
            standardHazards: ['fall', 'caught', 'electric'],
            completionRate: 75,
            specificityLevel: 1,
            hazardActionAlignment: 'partial',
            blankQuestions: [3],
            workerOpinionIntake: {
                kind: 'proposal',
                isProposal: true,
                summary: '102동 난간 보강 필요',
                category: '시설·가설 보강',
                urgency: 'immediate',
                method: 'ai_precomputed',
            },
        },
        ...patch,
    } as unknown as WorkerRecord;
}

describe('personalized worker report and 3rd-gen 4-question appendix', () => {
    it('filters internal review boilerplate and personalizes Korean PSI-RA-02 page 1', () => {
        expect(isInternalReviewBoilerplate('원본 이미지와 대조해 성명·공종 확인 후 빅데이터 확정')).toBe(true);
        expect(isInternalReviewBoilerplate('[PSI-RA-02 / 용인 푸르지오 / 알폼] 작성률 50%')).toBe(true);
        expect(isInternalReviewBoilerplate('안전고리를 먼저 걸고 난간을 확인합니다.')).toBe(false);

        const record = makeRa02Record();
        const report = buildWorkerPersonalizedReport(record, 'ko', '알폼');
        expect(report.isThirdGen).toBe(true);
        expect(report.qaItems.map((i) => i.slot)).toEqual(['Q1', 'Q2', 'Q4']);
        expect(report.hazardActions.map((h) => h.key)).toEqual(['fall', 'caught', 'electric']);
        expect(report.proposalMessage).toContain('102동 난간 보강 필요');
        expect(report.coaching.join(' ')).toContain('Q3');
        expect(report.coaching.join(' ')).toContain('어디서');
        expect(report.coaching.join(' ')).toContain('짝지어');

        const html = renderToStaticMarkup(React.createElement(ReportTemplate, { record, includeAdminAppendix: false }));
        expect(html).toContain('data-report-personal-answers="true"');
        expect(html).toContain('data-report-hazard-actions="true"');
        expect(html).toContain('102동 5층 알폼 인양 작업');
        expect(html).toContain('현장 건의 접수');
        expect(html).not.toContain('원본 이미지와 대조해 성명');
        expect(html).not.toContain('[PSI-RA-02 / 용인');
        // No empty original image box when scan is not connected
        expect(html).not.toContain('이미지 없음');
    });

    it('keeps foreign worker page 1 strictly Hangul-free across all 13 foreign languages', () => {
        for (const { code, nationality, language, sampleAns } of FOREIGN_CASES) {
            const record = makeRa02Record({
                nationality,
                language,
                handwrittenAnswers: [
                    { questionNumber: '1', answerText: sampleAns, koreanTranslation: '5층 거푸집 작업' },
                    { questionNumber: '2', answerText: '', koreanTranslation: '' },
                    { questionNumber: '4', answerText: sampleAns, koreanTranslation: '난간 확인' },
                ],
                ra02Metadata: {
                    formCode: 'PSI-RA-02',
                    q2SelectedHazards: ['fall', 'falling-object', 'electric'],
                } as WorkerRecord['ra02Metadata'],
            });
            const report = buildWorkerPersonalizedReport(record, code, 'Formwork');
            const payload = [
                report.myAnswersTitle,
                report.hazardActionsTitle,
                report.proposalBadge || '',
                report.proposalMessage || '',
                report.verdict,
                ...report.qaItems.flatMap((q) => [q.label, q.text]),
                ...report.hazardActions.flatMap((h) => [h.label, h.action]),
                ...report.strengths,
                ...report.coaching,
                ...report.qualityBasis,
            ].join('\n');
            expect(hasHangul(payload), `${code} personalized report leaked Hangul:\n${payload}`).toBe(false);
            expect(report.qaItems.some((q) => q.slot === 'Q1')).toBe(true);
            expect(report.qaItems.some((q) => q.slot === 'Q2')).toBe(true);
            expect(report.hazardActions).toHaveLength(3);
            expect(report.proposalBadge).toBeTruthy();

            const html = renderToStaticMarkup(React.createElement(ReportTemplate, { record, includeAdminAppendix: false }));
            const textOnly = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
            expect(hasHangul(textOnly), `${code} rendered page 1 leaked Hangul`).toBe(false);
        }
    });

    it('renders exactly 4 questions in WorkerInterpretationAppendix for PSI-RA-02 with no ghost Q5', () => {
        const record = makeRa02Record();
        const note = buildWorkerInterpretationNote(record);
        expect(note.isThirdGen).toBe(true);
        expect(note.formCode).toBe('PSI-RA-02');
        expect(note.totalQuestions).toBe(4);
        expect(note.rows.map((r) => r.number)).toEqual([1, 2, 3, 4]);

        const html = renderToStaticMarkup(React.createElement(WorkerInterpretationAppendix, { record }));
        expect((html.match(/data-interpretation-question=/g) || [])).toHaveLength(4);
        expect(html).toContain('3세대 4문항 양식');
        expect(html).toContain('102동 난간 보강 필요');
        expect(html).toContain('관리자 현장 확인 필요');
        expect(html).not.toContain('Q5.');
    });

    it('maps all 34 Yongin, rawJobField, and common construction trades across 14 languages without Hangul leaks', async () => {
        const { getNativeJobFieldLabel, getReportLanguagePolicy } = await import('../utils/reportLanguagePolicy');
        const allTrades = [
            '보통인부', '콘크리트', '유도원', '신호수', '알폼', '갱폼', '시스템', '직영', '용역',
            '형틀', '목수', '철근', '골조', '배관', '전기', '미장', '견출', '할석', '정리', '조공',
            '비계', '용접', '타설', '해체', '방수', '도장', '조적', '타일', '창호', '유리', '석공',
            '조경', '토목', '설비',
        ];
        for (const trade of allTrades) {
            const koPolicy = getReportLanguagePolicy('대한민국', 'ko');
            expect(getNativeJobFieldLabel(trade, koPolicy), `${trade} in ko fell back to generic`).not.toBe(koPolicy.genericWork);
            for (const c of FOREIGN_CASES) {
                const policy = getReportLanguagePolicy(c.nationality, c.language);
                const label = getNativeJobFieldLabel(trade, policy);
                expect(label, `${trade} in ${c.code} fell back to generic`).not.toBe(policy.genericWork);
                expect(hasHangul(label), `${trade} in ${c.code} leaked Hangul`).toBe(false);
            }
        }

        const q2FallbackRec = makeRa02Record({
            name: '미확인_検수필요_39',
            nationality: '미얀마',
            language: 'my',
            handwrittenAnswers: [
                { questionNumber: '2', answerText: 'fall', koreanTranslation: '추락 및 감전, 미끄러짐' },
            ],
            ra02Metadata: undefined,
            psiBigDataMeta: { formCode: 'PSI-RA-01', completionRate: 25, specificityLevel: 1, blankQuestions: [1, 3, 4] } as unknown as WorkerRecord['psiBigDataMeta'],
        });
        const rpt = buildWorkerPersonalizedReport(q2FallbackRec, 'my', 'ng');
        expect(rpt.hazardActions.map((h) => h.key)).toEqual(['fall', 'electric', 'slip-trip']);
        expect(rpt.strengths).not.toContain(rpt.proposalBadge);

        const html = renderToStaticMarkup(React.createElement(ReportTemplate, { record: q2FallbackRec, includeAdminAppendix: false }));
        expect(html).not.toContain('미확인_検수필요_39');
        expect(hasHangul(html.replace(/<[^>]+>/g, ' '))).toBe(false);
    });

    it('never duplicates sentences between 개선 권고 and 안전 실천 코칭 boxes', () => {
        const extractListTexts = (html: string, markerClass: string, headingText: string): string[] => {
            const idx = html.indexOf(markerClass);
            if (idx === -1) return [];
            const end = html.indexOf('</ul>', idx);
            if (end === -1) return [];
            const block = html.slice(idx, end);
            if (!block.includes(headingText)) return [];
            return Array.from(block.matchAll(/<span class="break-words">([\s\S]*?)<\/span>/g))
                .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim())
                .filter(Boolean);
        };

        const scenarios: Array<{ label: string; record: WorkerRecord; coachHeading: string; weakHeading: string }> = [
            {
                label: 'ko-identical-weak-and-coaching',
                record: (() => {
                    const base = makeRa02Record({
                        weakAreas: [],
                        improvement: '',
                        ra02Metadata: { formCode: 'PSI-RA-02', q2SelectedHazards: ['fall', 'electric'] } as WorkerRecord['ra02Metadata'],
                        psiBigDataMeta: {
                            formCode: 'PSI-RA-02',
                            standardHazards: ['fall', 'electric'],
                            completionRate: 100,
                            specificityLevel: 2,
                            hazardActionAlignment: 'aligned',
                            blankQuestions: [],
                        } as unknown as WorkerRecord['psiBigDataMeta'],
                    });
                    const p = buildWorkerPersonalizedReport(base, 'ko', '알폼');
                    return { ...base, weakAreas: [p.coaching[0]], improvement: p.coaching[0] };
                })(),
                coachHeading: '안전 실천 코칭',
                weakHeading: '개선 권고',
            },
            {
                label: 'ko-blank-single-hazard',
                record: makeRa02Record({
                    weakAreas: [],
                    improvement: '',
                    handwrittenAnswers: [],
                    ra02Metadata: { formCode: 'PSI-RA-02', q2SelectedHazards: ['fall'] } as WorkerRecord['ra02Metadata'],
                    psiBigDataMeta: {
                        formCode: 'PSI-RA-02',
                        standardHazards: ['fall'],
                        completionRate: 25,
                        specificityLevel: 1,
                        blankQuestions: [1, 3, 4],
                    } as unknown as WorkerRecord['psiBigDataMeta'],
                }),
                coachHeading: '안전 실천 코칭',
                weakHeading: '개선 권고',
            },
            {
                label: 'mn-blank-with-duplicate-native',
                record: (() => {
                    const base = makeRa02Record({
                        nationality: '몽골',
                        language: 'mn',
                        handwrittenAnswers: [],
                        weakAreas: [],
                        weakAreas_native: [],
                        improvement: '',
                        improvement_native: '',
                        ra02Metadata: { formCode: 'PSI-RA-02', q2SelectedHazards: ['fall', 'caught'] } as WorkerRecord['ra02Metadata'],
                        psiBigDataMeta: {
                            formCode: 'PSI-RA-02',
                            standardHazards: ['fall', 'caught'],
                            completionRate: 0,
                            specificityLevel: 1,
                            blankQuestions: [1, 2, 3, 4],
                        } as unknown as WorkerRecord['psiBigDataMeta'],
                    });
                    const p = buildWorkerPersonalizedReport(base, 'mn', 'хөнгөн цагаан хэв');
                    return { ...base, weakAreas_native: [p.coaching[0]] };
                })(),
                coachHeading: 'Аюулгүй ажиллагааны зөвлөмж',
                weakHeading: 'Сайжруулах зөвлөмж',
            },
            {
                label: 'zh-partial-blank',
                record: makeRa02Record({
                    nationality: '중국',
                    language: 'zh',
                    handwrittenAnswers: [
                        { questionNumber: '1', answerText: '5层铝模板', koreanTranslation: '5층 알폼' },
                    ],
                    weakAreas: ['일부 문항 공백'],
                    weakAreas_native: [],
                    ra02Metadata: { formCode: 'PSI-RA-02', q2SelectedHazards: ['fall', 'falling-object'] } as WorkerRecord['ra02Metadata'],
                    psiBigDataMeta: {
                        formCode: 'PSI-RA-02',
                        standardHazards: ['fall', 'falling-object'],
                        completionRate: 25,
                        specificityLevel: 1,
                        hazardActionAlignment: 'partial',
                        blankQuestions: [2, 3, 4],
                    } as unknown as WorkerRecord['psiBigDataMeta'],
                }),
                coachHeading: '安全实践指导',
                weakHeading: '改进建议',
            },
        ];

        for (const s of scenarios) {
            const html = renderToStaticMarkup(React.createElement(ReportTemplate, { record: s.record, includeAdminAppendix: false }));
            const coachingItems = extractListTexts(html, 'border-amber-300 bg-amber-50', s.coachHeading);
            const improvementItems = extractListTexts(html, 'border-rose-200 bg-rose-50', s.weakHeading);
            expect(coachingItems.length, `${s.label} should render coaching items`).toBeGreaterThan(0);
            const norm = (t: string) => t.toLowerCase().replace(/[^0-9a-z가-힣\u3400-\u9fff\u0400-\u04ff\u1000-\u109f\u1780-\u17ff\u0e00-\u0e7f\u0900-\u097f]/gu, '');
            const coachSet = new Set(coachingItems.map(norm));
            const duplicates = improvementItems.filter((item) => coachSet.has(norm(item)));
            expect(duplicates, `${s.label} duplicated coaching inside 개선 권고: ${duplicates.join(' | ')}`).toEqual([]);
            expect(html).not.toContain('원본 이미지와 대조해 성명');
            expect(html).not.toContain('[PSI-RA-02');
            expect(html).not.toContain('미확인_検수필요');
        }
    });
});
