import type { HandwrittenAnswer, WorkerRecord } from '../types';
import { resolveReportLanguageCode } from './reportLanguagePolicy.js';

export type VoiceQuestion = 1 | 2 | 3 | 4 | 5;

export function voiceQuestionNumber(value: string): VoiceQuestion | undefined {
    const match = String(value ?? '').trim().match(/^(?:Q(?:UESTION)?[\s-]*)?([1-5])(?:[.)]\s*|$)/i);
    return match ? Number(match[1]) as VoiceQuestion : undefined;
}

export function missingVoiceQuestions(answers: readonly HandwrittenAnswer[]) {
    const present = new Set(answers.filter(a => a.answerText?.trim()).map(a => voiceQuestionNumber(a.questionNumber)));
    return ([1, 2, 3, 4, 5] as const).filter(n => !present.has(n));
}

export function voiceReviewBinding(row: HandwrittenAnswer, language: string) {
    return JSON.stringify([language, row.questionNumber, row.answerText, row.koreanTranslation, row.nativeTranslation ?? '']);
}

export function currentVoiceReview(row: HandwrittenAnswer, language: string) {
    return row.voiceReview?.binding === voiceReviewBinding(row, language) ? row.voiceReview : undefined;
}

const numberTokens = (value: string) => (value.normalize('NFKC').match(/\d+(?:[.,]\d+)*/g) || []).join('|');
export function hasVoiceNumberDifference(row: HandwrittenAnswer) {
    const versions = [row.answerText, row.koreanTranslation, row.nativeTranslation].filter((v): v is string => Boolean(v?.trim()));
    return new Set(versions.map(numberTokens)).size > 1;
}

// Only flag a possible reversal. A human compares the full sentence, including implied negation.
const negation: Record<string, RegExp> = {
    vi: /\bkhông\b|chưa/iu,
    zh: /没|沒有|无|無|未|不/u,
    id: /\b(tidak|belum|tanpa|bukan)\b/iu,
    ko: /없|않|아니|못|미설치|미비|누락/u,
};

export function voiceMeaningWarnings(row: HandwrittenAnswer, language: string): string[] {
    const warnings: string[] = [];
    if (hasVoiceNumberDifference(row)) warnings.push('원문과 번역에 쓰인 숫자나 순서가 다릅니다.');
    const source = row.answerText?.trim();
    const korean = row.koreanTranslation?.trim();
    const native = row.nativeTranslation?.trim();
    const sourceNegation = negation[language];
    if (source && korean && sourceNegation &&
        (sourceNegation.test(source) !== negation.ko.test(korean) ||
        (native && sourceNegation.test(source) !== sourceNegation.test(native)))) {
        warnings.push('있음·없음 등 부정 표현의 뜻을 대조하세요.');
    }
    return warnings;
}

export function voiceApprovalConcerns(record: WorkerRecord): string[] {
    const rows = record.handwrittenAnswers || [];
    const language = resolveReportLanguageCode(record.language ? '' : record.nationality, record.language);
    const concerns: string[] = [];
    for (const row of rows) {
        const review = currentVoiceReview(row, language);
        if (review?.status === 'interpreter-requested') concerns.push(`${row.questionNumber}번 문항 통역 확인 대기`);
        else if (review?.status !== 'confirmed' && voiceMeaningWarnings(row, language).length)
            concerns.push(`${row.questionNumber}번 문항의 원문과 번역 대조 필요`);
    }
    return concerns;
}

export function hasPendingVoiceReview(record: WorkerRecord): boolean {
    const rows = record.handwrittenAnswers || [];
    const language = resolveReportLanguageCode(record.language ? '' : record.nationality, record.language);
    const form = record.ocrDocumentValidation?.formVariant;
    const questionsRequired = form === 'form-2-psi' || (form !== 'form-1-legacy' && /\bQ[1-5]\b|PSI-RA-01/i.test(record.fullText || ''));
    if (questionsRequired && (missingVoiceQuestions(rows).length ||
        new Set(rows.map(row => voiceQuestionNumber(row.questionNumber))).size !== rows.length)) return true;
    return rows.some(row => {
        const state = currentVoiceReview(row, language)?.status;
        if (state === 'interpreter-requested' || !row.answerText?.trim() || (language !== 'ko' && !row.koreanTranslation?.trim())) return true;
        return state !== 'confirmed' && (language !== 'ko' || voiceMeaningWarnings(row, language).length > 0);
    });
}
