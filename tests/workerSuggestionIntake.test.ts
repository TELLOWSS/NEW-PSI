import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import { WorkerOpinionDetailModal } from '../components/ocr/WorkerOpinionDetailModal';
import { WorkerSuggestionIntakePanel } from '../components/ocr/WorkerSuggestionIntakePanel';
import {
    buildWorkerSuggestionAnalytics,
    buildWorkerSuggestionDeidentifiedCsv,
    buildWorkerSuggestionInternalCsv,
    classifyWorkerSuggestionCategory,
    isSubstantiveWorkerOpinion,
    type WorkerSuggestionLedgerMap,
} from '../utils/workerSuggestionIntake';

const makeRec = (id: string, overrides: Partial<WorkerRecord> = {}): WorkerRecord => ({
    id,
    name: `근로자_${id}`,
    jobField: '형틀',
    date: '2026-12-28',
    nationality: '베트남',
    language: 'VI',
    handwrittenAnswers: [],
    psiBigDataMeta: {
        siteName: '용인2_3단지',
        formCode: 'PSI-RA-02',
        languageCode: 'VI',
        submissionCompleteness: 'full',
    },
    ...overrides,
} as unknown as WorkerRecord);

describe('workerSuggestionIntake', () => {
    it('separates substantive worker opinions from personal pledges, false-none answers, blanks, and non-submitters', () => {
        const records = [
            // 3rd-gen real request + personal action separated
            makeRec('r1', {
                name: '응우옌',
                jobField: '알폼',
                ra02Metadata: {
                    formCode: 'PSI-RA-02',
                    revision: 'Rev. 2.3.1',
                    languageCode: 'VI',
                    writingMode: 'self',
                    q2SelectedHazards: ['fall'],
                    q2ValidationStatus: 'valid',
                    q3ExperienceSource: 'direct',
                    q3SiteCheckNeed: 'needed',
                    q4PersonalAction: '안전고리 체결',
                    q4SiteRequest: '2층 개구부 안전난간 보강 요청',
                    q4Status: 'provided',
                },
            }),
            // 3rd-gen false-none must NOT count as opinion
            makeRec('r2', {
                name: '김영수',
                jobField: '직영',
                ra02Metadata: {
                    formCode: 'PSI-RA-02',
                    revision: 'Rev. 2.3.1',
                    languageCode: 'KO',
                    writingMode: 'self',
                    q2SelectedHazards: ['slip-trip'],
                    q2ValidationStatus: 'valid',
                    q3ExperienceSource: 'anticipated',
                    q3SiteCheckNeed: 'not_needed',
                    q4PersonalAction: '조심해서 이동',
                    q4SiteRequest: '관리자 도움 필요 없음',
                    q4Status: 'provided',
                },
            }),
            // 2nd-gen legacy text with clear proposal keyword
            makeRec('r3', {
                name: '이철수',
                jobField: '철근',
                psiBigDataMeta: {
                    siteId: '용인2_3단지',
                    formCode: 'PSI-RA-01',
                    languageCode: 'KO',
                    submissionCompleteness: 'full',
                },
                handwrittenAnswers: [
                    { questionNumber: '4', answerText: '안전모 착용', koreanTranslation: '안전모 착용' },
                    { questionNumber: '5', answerText: '야간 작업장 조명 설치 요청', koreanTranslation: '야간 작업장 조명 설치 요청' },
                ],
            }),
            // 1st-gen personal pledge only
            makeRec('r4', {
                name: '박민수',
                jobField: '형틀',
                psiBigDataMeta: {
                    siteId: '용인2_3단지',
                    formCode: 'FORM-1',
                    languageCode: 'KO',
                    submissionCompleteness: 'full',
                },
                handwrittenAnswers: [
                    { questionNumber: '4', answerText: '안전고리 체결', koreanTranslation: '안전고리 체결' },
                    { questionNumber: '5', answerText: '천천히 이동', koreanTranslation: '천천히 이동' },
                ],
            }),
            // Non-submitted & full blank excluded
            makeRec('raw-psi-nonsub-5', {
                psiBigDataMeta: { rosterMatchStatus: 'not_submitted', submissionCompleteness: 'not_submitted' },
            }),
            makeRec('r6', {
                psiBigDataMeta: { formCode: 'PSI-RA-02', submissionCompleteness: 'full_blank' },
            }),
        ];

        const ledger: WorkerSuggestionLedgerMap = {
            r1: {
                recordId: 'r1',
                status: 'replied',
                owner: '안전팀장',
                replyNote: '안전난간 보강 후 팀장 회신 완료',
                updatedAt: '2026-12-29T06:00:00Z',
            },
        };

        const analytics = buildWorkerSuggestionAnalytics(records, ledger);
        expect(analytics.submittedTotal).toBe(4);
        expect(analytics.opinionTotal).toBe(2);
        expect(analytics.personalOnlyTotal).toBe(2);
        expect(analytics.excludedNoneTotal).toBe(1);
        expect(analytics.pendingTotal).toBe(1);
        expect(analytics.appliedOrRepliedTotal).toBe(1);
        expect(analytics.repliedTotal).toBe(1);
        expect(analytics.actionRate).toBe(50);

        expect(isSubstantiveWorkerOpinion('Không có')).toBe(false);
        expect(isSubstantiveWorkerOpinion('관리자 도움 필요 없음')).toBe(false);
        expect(classifyWorkerSuggestionCategory('개구부 안전난간 보강 요청')).toBe('시설·가설 보강');
        expect(classifyWorkerSuggestionCategory('방진마스크 지급 요청')).toBe('보호구·자재 지급');

        const internalCsv = buildWorkerSuggestionInternalCsv(analytics);
        expect(internalCsv.startsWith('\uFEFF')).toBe(true);
        expect(internalCsv).toContain('응우옌');
        expect(internalCsv).toContain('2층 개구부 안전난간 보강 요청');
        expect(internalCsv).toContain('회신·고지 완료');

        const deidCsv = buildWorkerSuggestionDeidentifiedCsv(analytics);
        expect(deidCsv.startsWith('\uFEFF')).toBe(true);
        expect(deidCsv).toContain('근로자 의견 청취 합계');
        expect(deidCsv).not.toMatch(/응우옌|이철수|김영수|박민수|2층 개구부 안전난간 보강 요청/);
    });

    it('prioritizes precomputed AI context classification, urgency sorting, false-none safety net, and clusters', () => {
        const records = [
            // No proposal keyword, yet AI context identifies site lighting proposal
            makeRec('ai-1', {
                name: '비공개A',
                jobField: '철근',
                date: '2026-12-27',
                handwrittenAnswers: [
                    { questionNumber: '4', answerText: '바닥이 너무 어두워 발이 걸림', koreanTranslation: '바닥이 너무 어두워 발이 걸림' },
                ],
                psiBigDataMeta: {
                    siteId: 'yongin',
                    formCode: 'PSI-RA-01',
                    languageCode: 'KO',
                    submissionCompleteness: 'full',
                    workerOpinionIntake: {
                        kind: 'proposal',
                        isProposal: true,
                        summary: '지하 통로 조명 보강 필요',
                        category: '작업환경·정리정돈',
                        urgency: 'immediate',
                        clusterKey: '지하통로_조명보강',
                        method: 'ai_precomputed',
                    },
                } as unknown as WorkerRecord['psiBigDataMeta'],
            }),
            // Second worker reporting the same cluster issue
            makeRec('ai-2', {
                name: '비공개B',
                jobField: '형틀',
                date: '2026-12-28',
                handwrittenAnswers: [
                    { questionNumber: '4', answerText: '지하에 불이 나가서 안 보임', koreanTranslation: '지하에 불이 나가서 안 보임' },
                ],
                psiBigDataMeta: {
                    siteId: 'yongin',
                    formCode: 'PSI-RA-01',
                    languageCode: 'KO',
                    submissionCompleteness: 'full',
                    workerOpinionIntake: {
                        kind: 'proposal',
                        isProposal: true,
                        summary: '지하 작업구간 투광등 점검·교체',
                        category: '작업환경·정리정돈',
                        urgency: 'normal',
                        clusterKey: '지하통로_조명보강',
                        method: 'ai_precomputed',
                    },
                } as unknown as WorkerRecord['psiBigDataMeta'],
            }),
            // Contains keyword "조명", yet AI context correctly marks it as a personal pledge
            makeRec('ai-3', {
                name: '비공개C',
                jobField: '직영',
                handwrittenAnswers: [
                    { questionNumber: '4', answerText: '작업 전 조명 확인하고 안전고리 체결', koreanTranslation: '작업 전 조명 확인하고 안전고리 체결' },
                ],
                psiBigDataMeta: {
                    siteId: 'yongin',
                    formCode: 'PSI-RA-01',
                    languageCode: 'KO',
                    submissionCompleteness: 'full',
                    workerOpinionIntake: {
                        kind: 'personal',
                        isProposal: false,
                        summary: '',
                        category: '',
                        urgency: 'normal',
                        clusterKey: '',
                        method: 'ai_precomputed',
                    },
                } as unknown as WorkerRecord['psiBigDataMeta'],
            }),
            // Safety net: even if AI accidentally marks "관리자 도움 필요 없음" as proposal, exclude it
            makeRec('ai-4', {
                name: '비공개D',
                jobField: '알폼',
                psiBigDataMeta: {
                    siteId: 'yongin',
                    formCode: 'PSI-RA-02',
                    languageCode: 'KO',
                    submissionCompleteness: 'full',
                    workerOpinionIntake: {
                        kind: 'proposal',
                        isProposal: true,
                        summary: '관리자 도움 필요 없음',
                        category: '현장 소통·제도',
                        urgency: 'normal',
                        clusterKey: '',
                        method: 'ai_precomputed',
                    },
                } as unknown as WorkerRecord['psiBigDataMeta'],
            }),
        ];

        const analytics = buildWorkerSuggestionAnalytics(records);
        expect(analytics.submittedTotal).toBe(4);
        expect(analytics.opinionTotal).toBe(2);
        expect(analytics.aiPrecomputedCount).toBe(2);
        expect(analytics.legacyKeywordCount).toBe(0);
        expect(analytics.personalOnlyTotal).toBe(1);
        expect(analytics.excludedNoneTotal).toBe(1);
        expect(analytics.immediateTotal).toBe(1);
        // Immediate urgency sorts before newer normal item
        expect(analytics.items[0].recordId).toBe('ai-1');
        expect(analytics.items[0].matchBasis).toBe('ai_precomputed');
        expect(analytics.clusters).toHaveLength(1);
        expect(analytics.clusters[0]).toMatchObject({
            clusterKey: '지하통로_조명보강',
            label: '지하통로 조명보강',
            total: 2,
            immediateCount: 1,
        });

        const internalCsv = buildWorkerSuggestionInternalCsv(analytics);
        expect(internalCsv).toContain('AI 문맥 판별');
        expect(internalCsv).toContain('긴급 현장확인');
        expect(internalCsv).toContain('지하통로 조명보강');

        const deidCsv = buildWorkerSuggestionDeidentifiedCsv(analytics);
        expect(deidCsv).toContain('반복 공통 주제');
        expect(deidCsv).toContain('지하통로 조명보강');
        expect(deidCsv).not.toMatch(/비공개A|비공개B|비공개C|비공개D|지하에 불이 나가서/);
    });

    it('renders clickable worker cards and original/interpreted detail popup with privacy masking', () => {
        const sampleImage = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
        const record = makeRec('pop-1', {
            name: '네반쿵',
            jobField: '형틀',
            nationality: '베트남',
            language: 'VI',
            originalImage: sampleImage,
            improvement_native: 'Đề xuất: Lắp thêm lan can tầng 2.',
            actionable_coaching_native: 'Móc dây an toàn trước khi làm.',
            handwrittenAnswers: [
                { questionNumber: '1', answerText: 'Cốp pha', koreanTranslation: '거푸집 작업' },
                { questionNumber: '3', answerText: '', koreanTranslation: '' },
                { questionNumber: '4', answerText: 'Cần thêm lan can tầng 2', koreanTranslation: '2층 난간 추가 설치 요청' },
            ],
            psiBigDataMeta: {
                siteName: '용인2_3단지',
                formCode: 'PSI-RA-01',
                languageCode: 'VI',
                submissionCompleteness: 'partial',
                nativeEnrichment: { targetLang: 'vi', reviewStatus: 'pre_verified' },
                workerOpinionIntake: {
                    kind: 'proposal',
                    isProposal: true,
                    summary: '2층 난간 추가 설치 요청',
                    category: '시설·가설 보강',
                    urgency: 'immediate',
                    clusterKey: '개구부_안전난간',
                    method: 'ai_precomputed',
                },
            } as unknown as WorkerRecord['psiBigDataMeta'],
        });

        const panelHtml = renderToStaticMarkup(
            React.createElement(WorkerSuggestionIntakePanel, { records: [record], defaultOpen: true }),
        );
        expect(panelHtml).toContain('원본·해석 보기 →');
        expect(panelHtml).toContain('네반쿵 원본과 해석된 글 팝업 보기');

        const analytics = buildWorkerSuggestionAnalytics([record]);
        const modalHtml = renderToStaticMarkup(
            React.createElement(WorkerOpinionDetailModal, {
                item: analytics.items[0],
                record,
                privacyMode: 'internal-realname',
                index: 0,
                total: 1,
                onClose: () => {},
            }),
        );
        expect(modalHtml).toContain('data-psi-opinion-modal="true"');
        expect(modalHtml).toContain(sampleImage);
        expect(modalHtml).toContain('Cần thêm lan can tầng 2');
        expect(modalHtml).toContain('2층 난간 추가 설치 요청');
        expect(modalHtml).toContain('미기재 (공백 제출)');
        expect(modalHtml).toContain('의견 출처');
        expect(modalHtml).toContain('data-psi-opinion-native="true"');
        expect(modalHtml).toContain('Đề xuất: Lắp thêm lan can tầng 2.');

        const maskedHtml = renderToStaticMarkup(
            React.createElement(WorkerOpinionDetailModal, {
                item: analytics.items[0],
                record,
                privacyMode: 'external-masked',
                index: 0,
                total: 1,
                onClose: () => {},
            }),
        );
        expect(maskedHtml).not.toContain('네반쿵');
        expect(maskedHtml).not.toContain(sampleImage);
        expect(maskedHtml).toContain('비식별 모드에서는 실명·서명 보호를 위해 원본 스캔 이미지를 표시하지 않습니다.');
    });
});
