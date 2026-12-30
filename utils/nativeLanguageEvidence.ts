import { escapeSpreadsheetCsvCell } from './spreadsheetCsv';
import { hasVoiceNumberDifference, voiceMeaningWarnings } from './workerVoiceReview';
import { resolveReportLanguageCode } from './reportLanguagePolicy';
import type { WorkerRecord } from '../types';
import { evaluateOcrVerificationCompleteness, evaluateOcrVerificationQuality } from './ocrVerificationLanguageUtils';

export interface LanguageEvidenceRow {
    language: string;
    records: number;
    complete: number;
    checksPassed: number;
    numberWarnings: number;
}

/** Structural checks are evidence of coverage, never certification of native fluency. */
export const summarizeNativeLanguageEvidence = (records: WorkerRecord[]): LanguageEvidenceRow[] => {
    const groups = new Map<string, LanguageEvidenceRow>();
    for (const record of records) {
        const language = String(record.language || '').trim() || `언어 미지정 (${record.nationality || '국적 미상'})`;
        const row = groups.get(language) || { language, records: 0, complete: 0, checksPassed: 0, numberWarnings: 0 };
        const completeness = evaluateOcrVerificationCompleteness(record);
        const quality = evaluateOcrVerificationQuality(record);
        const answers = record.handwrittenAnswers || [];
        const numberWarning = answers.some(hasVoiceNumberDifference);
        const languageCode = resolveReportLanguageCode(record.language ? '' : record.nationality, record.language);
        const meaningWarning = answers.some(answer => voiceMeaningWarnings(answer, languageCode).length > 0);
        row.records++;
        if (completeness.isComplete) row.complete++;
        if (completeness.isComplete && quality.isHealthy && !meaningWarning) row.checksPassed++;
        if (numberWarning) row.numberWarnings++;
        groups.set(language, row);
    }
    return [...groups.values()].sort((a, b) => a.language.localeCompare(b.language));
};

export const buildNativeLanguageEvidenceCsv = (rows: LanguageEvidenceRow[], timestamp: string): string => {
    const cell = escapeSpreadsheetCsvCell;
    const data: Array<Array<string | number>> = [
        ['검사시각(UTC)', timestamp],
        ['검사범위', '현재 PC 기록 전체. 자동 점검 기준 결과이며 외부 원어민 검수는 선택 사항(기본 미전제)입니다.'],
        ['언어', '기록 수', '구조 완결', '자동 점검 통과', '숫자 대조 필요', '외부 원어민 검수(선택)'],
        ...rows.map(row => [row.language, row.records, row.complete, row.checksPassed, row.numberWarnings, '증빙 미등록']),
    ];
    return '\uFEFF' + data.map(row => row.map(cell).join(',')).join('\r\n');
};
