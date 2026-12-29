import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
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
});
