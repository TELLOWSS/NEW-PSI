import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import { normalizeOcrDocumentMetadata } from '../utils/ocrDocumentValidation';
import { enforceBreakdownDrivenScore } from '../utils/ocrSafetyScoreCalibration';
import { evaluatePsiFormIntegrity } from '../utils/psiFormIntegrity';
import {
    PSI_RA_02_CHECKBOX_BREAKDOWN,
    PSI_RA_02_EMERGENCY_ORDER,
    PSI_RA_02_FORM_CODE,
    PSI_RA_02_LANGUAGES,
    PSI_RA_02_Q2_OPTIONS,
    PSI_RA_02_REVISION,
    collectPsiRa02ReviewFlags,
    countsAsActualIncident,
    detectSupplyOrComfortRequest,
    evaluatePsiRa02Q4,
    isFourQuestionRa02Form,
    normalizePsiRa02Metadata,
    summarizePsiRa02Rounds,
    validatePsiRa02Q2Bitmask,
    validatePsiRa02Q2Selection,
} from '../utils/psiRa02V22';
import { workerVoiceQueueReason } from '../utils/workerVoiceQueue';
import { hasPendingVoiceReview, missingVoiceQuestions } from '../utils/workerVoiceReview';

const buildV22Record = (patch: Partial<WorkerRecord> = {}): WorkerRecord => ({
    id: 'v22-rec-1',
    name: '응우옌 반 민',
    jobField: '형틀',
    date: '2026-12-01',
    nationality: '베트남',
    language: 'vi',
    handwrittenAnswers: [
        { questionNumber: '1', answerText: 'Tầng 5 khu vực giàn giáo', koreanTranslation: '5층 비계 구역 거푸집 설치', nativeTranslation: 'Tầng 5 khu vực giàn giáo' },
        { questionNumber: '2', answerText: 'Sợ ngã từ chỗ hở', koreanTranslation: '개구부 주변 추락 위험이 걱정됩니다', nativeTranslation: 'Lo ngại bị ngã từ chỗ hở' },
        { questionNumber: '3', answerText: 'Đã thấy tuần trước, cần kiểm tra ngay', koreanTranslation: '지난주 목격, 현장 확인 필요', nativeTranslation: 'Đã thấy tuần trước, cần kiểm tra ngay' },
        { questionNumber: '4', answerText: 'Móc dây an toàn và xin lắp lan can', koreanTranslation: '안전대 고리 체결 · 난간 보강 요청', nativeTranslation: 'Móc dây an toàn và xin lắp lan can' },
    ],
    fullText: 'PSI-RA-02 Rev. 2.2 VI Q1 Q2 Q3 Q4',
    koreanTranslation: '5층 비계 개구부 추락 위험 확인 필요',
    safetyScore: 84,
    safetyLevel: '고급',
    strengths: ['작업 위치·위험·대책이 구체적임'],
    strengths_native: ['Vị trí làm việc và biện pháp rõ ràng.'],
    weakAreas: ['개구부 안전난간'],
    weakAreas_native: ['Lan can an toàn tại lỗ mở'],
    improvement: '안전난간 보강 확인',
    improvement_native: 'Kiểm tra bổ sung lan can an toàn.',
    suggestions: [],
    suggestions_native: [],
    aiInsights: '5층 비계 개구부 주변 안전난간과 안전대 고리 체결을 확인하세요.',
    aiInsights_native: 'Hãy kiểm tra lan can an toàn và móc dây an toàn ở tầng 5.',
    selfAssessedRiskLevel: '중',
    ocrDocumentValidation: {
        documentType: 'psi-risk-assessment',
        formVariant: 'form-v22-ra02',
        formCode: 'PSI-RA-02',
        formRevision: 'Rev. 2.2',
        languageCode: 'VI',
        isPsiForm: true,
        reason: 'PSI-RA-02 Rev. 2.2 베트남어 4문항 확인',
        detectedMarkers: ['PSI-RA-02', 'Rev. 2.2', 'VI', 'Q1', 'Q2', 'Q3', 'Q4'],
    },
    ra02Metadata: {
        formCode: 'PSI-RA-02',
        revision: 'Rev. 2.2',
        languageCode: 'VI',
        writingMode: 'self',
        q1WorkLocation: '5층 비계 구역',
        q1WorkTask: '거푸집 설치',
        q2SelectedHazards: ['fall'],
        q2ValidationStatus: 'valid',
        q3ExperienceSource: 'witnessed',
        q3SiteCheckNeed: 'needed',
        q4PersonalAction: '안전대 고리 체결',
        q4SiteRequest: '개구부 안전난간 보강',
        q4Status: 'provided',
    },
    ...patch,
});

describe('PSI-RA-02 / Rev. 2.2 multilingual transition specification', () => {
    it('defines 12 languages, 23 checkboxes, language-specific offsets, and extraction caution flags', () => {
        expect(PSI_RA_02_FORM_CODE).toBe('PSI-RA-02');
        expect(PSI_RA_02_REVISION).toBe('Rev. 2.2');
        expect(PSI_RA_02_LANGUAGES).toHaveLength(12);
        expect(PSI_RA_02_Q2_OPTIONS).toHaveLength(15);
        expect(PSI_RA_02_CHECKBOX_BREAKDOWN.total).toBe(23);
        expect(PSI_RA_02_EMERGENCY_ORDER).toEqual(['작업중지', '안전한 곳 대피', '즉시 보고']);

        const mn = PSI_RA_02_LANGUAGES.find((item) => item.code === 'MN');
        expect(mn?.checkboxMaxOffsetPt).toBe(7.5);
        ['RU', 'UZ', 'KK'].forEach((code) => {
            expect(PSI_RA_02_LANGUAGES.find((item) => item.code === code)?.checkboxMaxOffsetPt).toBe(3.0);
        });

        const cautionCodes = PSI_RA_02_LANGUAGES.filter((item) => item.requiresExtractionCrossCheck).map((item) => item.code);
        expect(cautionCodes).toEqual(['TH', 'KM', 'MY', 'HI']);
        expect(PSI_RA_02_LANGUAGES.find((item) => item.code === 'KM')?.pypdfNullCount).toBe(208);
    });

    it('matches exact 32,768 Q2 checkbox combination math (8,193 valid / 24,574 conflict / 1 blank)', () => {
        let validCount = 0;
        let conflictCount = 0;
        let blankCount = 0;

        for (let mask = 0; mask < (1 << 15); mask += 1) {
            const status = validatePsiRa02Q2Bitmask(mask);
            if (status === 'valid') validCount += 1;
            else if (status === 'conflict') conflictCount += 1;
            else blankCount += 1;
        }

        expect(validCount + conflictCount + blankCount).toBe(32_768);
        expect(validCount).toBe(8_193);
        expect(conflictCount).toBe(24_574);
        expect(blankCount).toBe(1);

        expect(validatePsiRa02Q2Selection(['fall', 'unknown'])).toMatchObject({
            status: 'conflict',
            autoCorrected: false,
        });
        expect(validatePsiRa02Q2Selection([])).toMatchObject({
            status: 'blank',
            autoCorrected: false,
        });
    });

    it('detects PSI-RA-02 Rev. 2.2 without breaking Form 1, Form 2, or non-PSI gate', () => {
        const result = normalizeOcrDocumentMetadata({
            documentType: 'psi-risk-assessment',
            isPsiForm: true,
            documentValidationReason: 'PSI-RA-02 Rev. 2.2 몽골어 확인',
            documentMarkers: ['PSI-RA-02', 'Rev. 2.2', 'MN', 'Q1', 'Q2', 'Q3', 'Q4'],
            languageCode: 'MN',
            nationality: '몽골',
            language: 'mn',
            handwrittenAnswers: [1, 2, 3, 4].map((questionNumber) => ({ questionNumber })),
        });

        expect(result.validation.isPsiForm).toBe(true);
        expect(result.validation.formVariant).toBe('form-v22-ra02');
        expect(result.validation.formCode).toBe('PSI-RA-02');
        expect(result.validation.languageCode).toBe('MN');
        expect(isFourQuestionRa02Form(result.validation)).toBe(true);
    });

    it('never flags Q5 missing on V2.2 4-question records across review, queue, and integrity', () => {
        const v22 = buildV22Record({
            ra02Metadata: {
                formCode: 'PSI-RA-02',
                revision: 'Rev. 2.2',
                languageCode: 'VI',
                writingMode: 'assisted',
                proxyWriterName: '김반장',
                q1WorkLocation: '5층 비계 구역',
                q1WorkTask: '거푸집 설치',
                q2SelectedHazards: ['fall'],
                q2ValidationStatus: 'valid',
                q3ExperienceSource: 'anticipated',
                q3SiteCheckNeed: 'not_needed',
                q4PersonalAction: '',
                q4SiteRequest: '',
                q4Status: 'unrecorded',
            },
        });

        expect(missingVoiceQuestions(v22.handwrittenAnswers, 'form-v22-ra02')).toEqual([]);
        expect(evaluatePsiFormIntegrity(v22).issues.some((issue) => issue.relatedQuestions?.includes('Q5'))).toBe(false);
        expect(countsAsActualIncident(v22.ra02Metadata)).toBe(false);

        const q4Single = evaluatePsiRa02Q4('', '안전난간 보강 부탁합니다');
        expect(q4Single.status).toBe('provided');
        const q4Blank = evaluatePsiRa02Q4('', '');
        expect(q4Blank.status).toBe('unrecorded');
    });

    it('handles "안전화 주세요" without auto-confirming supply or hazard and prioritizes V2.2 triage', () => {
        const detection = detectSupplyOrComfortRequest('안전화 주세요');
        expect(detection.detected).toBe(true);
        expect(detection.followupQuestion).toBe('신고 일할 때 어떤 점이 불편했나요?');

        const normalized = normalizePsiRa02Metadata({
            fullText: 'PSI-RA-02 Rev. 2.2 TH',
            languageCode: 'TH',
            ra02Metadata: {
                q2SelectedHazards: ['slip-trip', 'none'],
                q3ExperienceSource: 'anticipated',
                q3SiteCheckNeed: 'needed',
                q4SiteRequest: '안전화 주세요',
            },
        }, { formVariant: 'form-v22-ra02', nationality: '태국', language: 'th' });

        expect(normalized?.q2ValidationStatus).toBe('conflict');
        expect(normalized?.supplyRequestDetected).toBe(true);
        expect(normalized?.supplyRequestFollowupStatus).toBe('unconfirmed');
        expect(normalized?.extractionCautionLanguage).toBe(true);

        const rec = buildV22Record({ ra02Metadata: normalized });
        expect(workerVoiceQueueReason(rec, false, false)).toBe('Q2 체크 충돌 확인');
        expect(hasPendingVoiceReview(rec)).toBe(true);
        expect(collectPsiRa02ReviewFlags(rec).map((f) => f.id)).toEqual(
            expect.arrayContaining(['site-check-needed', 'q2-conflict', 'extraction-caution-language', 'supply-request-unconfirmed']),
        );
    });

    it('does not penalize assisted writing or missing Q5 during score calibration and separates 4-axis round metrics', () => {
        const answers = buildV22Record().handwrittenAnswers;
        const result = enforceBreakdownDrivenScore(
            78,
            '중급',
            [],
            {
                psychological: 4,
                jobUnderstanding: 16,
                riskAssessmentUnderstanding: 16,
                proficiency: 22,
                improvementExecution: 15,
                repeatViolationPenalty: 0,
            },
            answers,
            0,
            { isFourQuestionForm: true, writingMode: 'assisted' },
        );

        expect(result.scoreReasoning.join(' ')).not.toContain('Q5(실천행동) 미작성');
        expect(result.scoreReasoning.join(' ')).toContain('안전의식 감점 요인으로 적용하지 않음');
        expect(result.scoreBreakdown?.psychological).toBeGreaterThanOrEqual(7);

        const recWitnessed = buildV22Record();
        const recAnticipated = buildV22Record({
            id: 'v22-rec-2',
            ra02Metadata: { ...buildV22Record().ra02Metadata!, q3ExperienceSource: 'anticipated' },
        });
        const rounds = summarizePsiRa02Rounds([recWitnessed, recAnticipated]);
        expect(rounds.opinionCount).toBe(2);
        expect(rounds.confirmedIncidentCount).toBe(1);
        expect(rounds.anticipatedExcludedCount).toBe(1);
        expect(rounds.v22Count).toBe(2);
    });
});
