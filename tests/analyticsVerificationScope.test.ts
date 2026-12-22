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
