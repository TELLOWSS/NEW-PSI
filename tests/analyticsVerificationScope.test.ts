import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import {
    extractStandardHazardKeywords,
    filterRecordsByVerificationScope,
    inferStandardHazardRiskLabel,
    mergeAnalyticsWorkerRecords,
    resolveRecordVerificationState,
    summarizeVerificationScope,
} from '../utils/analyticsVerificationScope';

const makeRecord = (id: string, overrides: Partial<WorkerRecord> = {}): WorkerRecord => ({
    id,
    name: `근로자-${id}`,
    jobField: '형틀',
    date: '2026-10-28',
    nationality: '베트남',
    language: 'VI',
    filename: `${id}.pdf`,
    handwrittenAnswers: [],
    fullText: '',
    koreanTranslation: '',
    safetyScore: 70,
    safetyLevel: '중급',
    scoreBreakdown: {
        psychological: 6,
        jobUnderstanding: 15,
        riskAssessmentUnderstanding: 15,
        proficiency: 20,
        improvementExecution: 14,
        repeatViolationPenalty: 0,
    },
    selfAssessedRiskLevel: '중',
    strengths: [],
    weakAreas: [],
    improvement: '',
    suggestions: [],
    aiInsights: '',
    score_reason: '',
    actionable_coaching: '',
    ...overrides,
} as WorkerRecord);

describe('analyticsVerificationScope', () => {
    it('classifies unverified and verified records accurately including local paper verdicts', () => {
        const pending = makeRecord('r-pending', {
            psiBigDataMeta: { needsHumanReview: true },
        });
        const matched = makeRecord('r-matched', {
            psiBigDataMeta: { needsHumanReview: true },
        });
        const flagged = makeRecord('r-flagged', {
            reviewStatus: 'APPROVED',
        });
        const approved = makeRecord('r-approved', {
            reviewStatus: 'APPROVED',
        });
        const keyMap = { 'r-matched': 'k-match', 'r-flagged': 'k-flag' };
        const decisions = { 'k-match': 'ok' as const, 'k-flag': 'flag' as const };

        expect(resolveRecordVerificationState(pending, decisions, keyMap)).toBe('unverified');
        expect(resolveRecordVerificationState(matched, decisions, keyMap)).toBe('verified');
        // Flagged local review overrides prior approved flag until re-verified
        expect(resolveRecordVerificationState(flagged, decisions, keyMap)).toBe('unverified');
        expect(resolveRecordVerificationState(approved, decisions, keyMap)).toBe('verified');

        const summary = summarizeVerificationScope([pending, matched, flagged, approved], decisions, keyMap, 2);
        expect(summary).toEqual({ total: 4, verified: 2, unverified: 2, workspaceLinked: 2 });
    });

    it('keeps all records including unverified in default "all" mode and merges saved + local workspace records', () => {
        const saved = [makeRecord('a', { name: '저장본', reviewStatus: 'APPROVED' })];
        const workspace = [
            makeRecord('a', { name: '로컬본', psiBigDataMeta: { needsHumanReview: true } }),
            makeRecord('b', { name: '대조전', psiBigDataMeta: { needsHumanReview: true } }),
        ];

        const merged = mergeAnalyticsWorkerRecords(saved, workspace);
        expect(merged).toHaveLength(2);
        // Saved record wins on ID collision
        expect(merged.find((r) => r.id === 'a')?.name).toBe('저장본');
        expect(merged.find((r) => r.id === 'b')?.name).toBe('대조전');

        expect(filterRecordsByVerificationScope(merged, 'all')).toHaveLength(2);
        expect(filterRecordsByVerificationScope(merged, 'unverified').map((r) => r.id)).toEqual(['b']);
        expect(filterRecordsByVerificationScope(merged, 'verified').map((r) => r.id)).toEqual(['a']);
    });

    it('preserves newer inline PaperDesk corrections from workspace over older saved record while retaining saved review status', () => {
        const saved = [
            makeRecord('a', {
                name: '기존이름',
                jobField: '미확인',
                reviewStatus: 'APPROVED',
                handwrittenAnswers: [{ questionNumber: '1', answerText: '원본', koreanTranslation: '기존번역' }],
                correctionHistory: [
                    {
                        timestamp: '2026-12-20T01:00:00Z',
                        actor: '초기관리자',
                        changedFields: ['공종'],
                        reason: '초기보정',
                        previousValues: { 공종: '' },
                        nextValues: { 공종: '미확인' },
                    },
                ],
            }),
        ];
        const workspace = [
            makeRecord('a', {
                name: '보정이름',
                jobField: '형틀',
                reviewStatus: 'PENDING',
                handwrittenAnswers: [{ questionNumber: '1', answerText: '수정원본', koreanTranslation: '수정번역' }],
                correctionHistory: [
                    {
                        timestamp: '2026-12-20T01:00:00Z',
                        actor: '초기관리자',
                        changedFields: ['공종'],
                        reason: '초기보정',
                        previousValues: { 공종: '' },
                        nextValues: { 공종: '미확인' },
                    },
                    {
                        timestamp: '2026-12-22T02:00:00Z',
                        actor: '현장소장',
                        changedFields: ['성명', '공종'],
                        reason: '원문 대조 인라인 보정 (성명, 공종)',
                        previousValues: { 성명: '기존이름', 공종: '미확인' },
                        nextValues: { 성명: '보정이름', 공종: '형틀' },
                    },
                ],
            }),
        ];

        const merged = mergeAnalyticsWorkerRecords(saved, workspace);
        expect(merged).toHaveLength(1);
        expect(merged[0].reviewStatus).toBe('APPROVED');
        expect(merged[0].name).toBe('보정이름');
        expect(merged[0].jobField).toBe('형틀');
        expect(merged[0].handwrittenAnswers[0].koreanTranslation).toBe('수정번역');
        expect(merged[0].correctionHistory).toHaveLength(2);
    });

    it('extracts standard hazard keywords and infers risk labels for unverified records with sparse weakAreas', () => {
        const r1 = makeRecord('h1', {
            psiBigDataMeta: { standardHazards: ['fall', 'falling-object'] },
        });
        expect(extractStandardHazardKeywords(r1)).toEqual(['추락', '낙하']);
        expect(inferStandardHazardRiskLabel(r1)).toBe('추락 위험');

        const r2 = makeRecord('h2', {
            handwrittenAnswers: [
                { questionNumber: '2', answerText: 'ngã cao', koreanTranslation: '개구부 추락 위험' },
            ],
        });
        expect(inferStandardHazardRiskLabel(r2)).toBe('추락 위험');

        const r3 = makeRecord('h3', {
            fullText: '전기선 피복 손상으로 감전 우려',
        });
        expect(inferStandardHazardRiskLabel(r3)).toBe('감전 위험');
    });
});
