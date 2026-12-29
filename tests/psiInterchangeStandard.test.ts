import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import {
    buildPsiInterchangeCsv,
    buildPsiInterchangePackage,
    parsePsiInterchangePackage,
    PSI_INTERCHANGE_SCHEMA,
} from '../utils/psiInterchangeStandard';

const makeRec = (id: string, overrides: Partial<WorkerRecord> = {}): WorkerRecord => ({
    id,
    name: `민감성명_${id}`,
    jobField: '알폼',
    date: '2026-12-29',
    nationality: '베트남',
    language: 'VI',
    filename: `${id}.pdf`,
    originalImage: 'data:image/jpeg;base64,/9j/4AAQ',
    handwrittenAnswers: [
        { questionNumber: '4', answerText: '원본 수기 문장 비밀', koreanTranslation: '번역 문장 비밀' },
    ],
    fullText: '전체 원문 비밀',
    koreanTranslation: '전체 번역 비밀',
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

describe('psiInterchangeStandard (psi-interchange/v1)', () => {
    it('exports a self-describing de-identified package with zero PII leakage and round-trips cleanly', () => {
        const records = [
            makeRec('r1', {
                date: '2026-12-28',
                jobField: '용역',
                sessionRoundId: 'yongin-23-2026-12-ra02-r1',
                portableWorkerId: 'psi-wkr-abc123',
                ra02Metadata: {
                    formCode: 'PSI-RA-02',
                    revision: 'Rev. 2.3.1',
                    languageCode: 'KO',
                    sessionRoundId: 'yongin-23-2026-12-ra02-r1',
                    writingMode: 'self',
                    q1WorkLocation: '1~5동',
                    q1WorkTask: '신호수',
                    q2SelectedHazards: ['fall', 'unknown'],
                    q2ValidationStatus: 'conflict',
                    q3ExperienceSource: 'direct',
                    q3SiteCheckNeed: 'needed',
                    q4PersonalAction: '출입 통제',
                    q4SiteRequest: '리프트 통제 요청',
                    q4Status: 'provided',
                },
                psiBigDataMeta: {
                    rosterMatchStatus: 'exact',
                    specificityLevel: 3,
                },
                pendingStructuredQuestions: [2],
            }),
            makeRec('r2', {
                date: '2026-12-29',
                jobField: '알폼',
                sessionRoundId: 'yongin-23-2026-12-ra02-r1',
                ra02Metadata: {
                    formCode: 'PSI-RA-02',
                    revision: 'Rev. 2.3.1',
                    languageCode: 'VI',
                    sessionRoundId: 'yongin-23-2026-12-ra02-r1',
                    writingMode: 'assisted',
                    q2SelectedHazards: ['slip-trip'],
                    q2ValidationStatus: 'valid',
                    q3ExperienceSource: 'witnessed',
                    q3SiteCheckNeed: 'needed',
                    q4SiteRequest: 'Không có',
                    q4Status: 'provided',
                },
                psiBigDataMeta: {
                    rosterMatchStatus: 'signature_verified',
                    specificityLevel: 2,
                },
            }),
        ];

        const pkg = buildPsiInterchangePackage(records, {
            exportedAt: '2026-12-29T02:00:00Z',
            siteLabel: '용인 2,3단지',
        });
        expect(pkg.schema).toBe(PSI_INTERCHANGE_SCHEMA);
        expect(pkg.privacyMode).toBe('deidentified');
        expect(pkg.fieldDictionary.length).toBeGreaterThanOrEqual(18);
        expect(pkg.roundLedgers).toHaveLength(1);
        expect(pkg.roundLedgers[0]).toMatchObject({
            sessionRoundId: 'yongin-23-2026-12-ra02-r1',
            dates: ['2026-12-28', '2026-12-29'],
            submittedCount: 2,
            conflictCount: 1,
        });

        // False-none "Không có" must NOT count as substantive site request
        expect(pkg.records[0].q4SiteRequestProvided).toBe(true);
        expect(pkg.records[0].q4Category).toBe('both');
        expect(pkg.records[1].q4SiteRequestProvided).toBe(false);
        expect(pkg.records[1].q4Category).toBe('blank');

        const noneHelpPkg = buildPsiInterchangePackage([
            makeRec('r3', {
                date: '2026-12-28',
                jobField: '직영',
                ra02Metadata: {
                    formCode: 'PSI-RA-02',
                    revision: 'Rev. 2.3.1',
                    languageCode: 'KO',
                    writingMode: 'self',
                    q2SelectedHazards: ['fall'],
                    q2ValidationStatus: 'valid',
                    q3ExperienceSource: 'anticipated',
                    q3SiteCheckNeed: 'not_needed',
                    q4SiteRequest: '관리자 도움 필요 없음',
                    q4Status: 'provided',
                },
            }),
        ], { exportedAt: '2026-12-29T02:00:00Z' });
        expect(noneHelpPkg.records[0].q4SiteRequestProvided).toBe(false);
        expect(noneHelpPkg.records[0].q4Category).toBe('blank');

        const serialized = JSON.stringify(pkg);
        expect(serialized).not.toMatch(/민감성명|원본 수기 문장 비밀|data:image/);

        const parsed = parsePsiInterchangePackage(serialized);
        expect(parsed.records).toHaveLength(2);
        expect(() => parsePsiInterchangePackage('{"schema":"wrong"}')).toThrow();

        const csv = buildPsiInterchangeCsv(pkg);
        expect(csv.startsWith('\uFEFF')).toBe(true);
        expect(csv).toContain('비식별 작성자 ID');
        expect(csv).toContain('평가 회차 ID');
        expect(csv).not.toContain('민감성명');
    });
});
