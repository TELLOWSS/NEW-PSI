import type { WorkerRecord } from '../types';
import { GUIDANCE_LANGUAGE_SPECS } from './monthlyGuidanceMultilingual';

/** A transcription is evidence of what was written, not evidence of site compliance. */
export const INTERPRETATION_NOTE_VERSION = '2026-12-31-v2';

export interface InterpretationNoteRow {
    number: number;
    question: string;
    original: string;
    korean: string;
    sourceState: 'recorded' | 'missing';
    translationState: 'draft-needs-review' | 'missing';
}

export interface WorkerInterpretationNote {
    formCode: 'PSI-RA-01' | 'PSI-RA-02';
    isThirdGen: boolean;
    totalQuestions: number;
    rows: InterpretationNoteRow[];
    sourceCount: number;
    translationCount: number;
    managerRecordApproved: boolean;
    reviewMessages: string[];
}

const QUESTIONS_GEN12 = [
    '가장 위험한 작업',
    '가장 큰 위험요소',
    '본인이 판단한 위험 정도와 이유',
    '내가 할 수 있는 예방조치',
    '오늘부터 실천할 안전행동',
] as const;

const QUESTIONS_RA02 = [
    '오늘 가장 위험한 작업 · 위치',
    '선택한 위험요소 (체크 · 직접 작성)',
    '비슷한 위험 경험 · 현장 확인 필요',
    '본인 예방행동 · 현장 개선 건의',
] as const;

const EXPERIENCE_LABELS: Record<string, string> = {
    experienced: '비슷한 위험 경험 있음',
    heard: '동료에게 듣거나 본 적 있음',
    none: '아직 경험 없음',
};

const SITE_CHECK_LABELS: Record<string, string> = {
    yes: '관리자 현장 확인 필요',
    no: '확인 요청 없음',
};

const toQuestionIndex = (value: string): number | null => {
    const matched = String(value ?? '').trim().match(/^(?:Q(?:UESTION)?[\s-]*)?([1-5])(?:[.)]\s*|$)/i);
    return matched ? Number(matched[1]) : null;
};

/**
 * Converts existing, stored OCR rows into a faithful bilingual note.
 * Automatically adapts between legacy 5-question (PSI-RA-01) and 3rd-gen 4-question (PSI-RA-02).
 * No translation is generated here. Never infer high/medium/low from adjectives.
 */
export const buildWorkerInterpretationNote = (
    record: Pick<
        WorkerRecord,
        'handwrittenAnswers' | 'reviewStatus' | 'approvalStatus' | 'psiBigDataMeta' | 'ra02Metadata'
    >,
): WorkerInterpretationNote => {
    const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
    const rawFormCode = String(meta.formCode || record.ra02Metadata?.formCode || '').trim();
    const isThirdGen = rawFormCode === 'PSI-RA-02' || Boolean(record.ra02Metadata);
    const questions = isThirdGen ? QUESTIONS_RA02 : QUESTIONS_GEN12;
    const answers = Array.isArray(record.handwrittenAnswers) ? record.handwrittenAnswers : [];

    const rows: InterpretationNoteRow[] = questions.map((question, index): InterpretationNoteRow => {
        const number = index + 1;
        const answer = answers.find(item => toQuestionIndex(item.questionNumber) === number);
        let original = String(answer?.answerText || '').trim();
        let korean = String(answer?.koreanTranslation || '').trim();

        if (isThirdGen) {
            const loc = String(record.ra02Metadata?.q1WorkLocation || meta.workLocation || '').trim();
            if (number === 1 && loc) {
                if (!original.includes(loc)) original = original ? `${original} (${loc})` : loc;
                if (!korean.includes(loc)) korean = korean ? `${korean} (${loc})` : loc;
            }
            if (number === 2 && !original && Array.isArray(record.ra02Metadata?.q2SelectedHazards) && record.ra02Metadata.q2SelectedHazards.length > 0) {
                const koNames = record.ra02Metadata.q2SelectedHazards
                    .map((k) => GUIDANCE_LANGUAGE_SPECS.ko.hazards[k as keyof typeof GUIDANCE_LANGUAGE_SPECS.ko.hazards]?.label || String(k))
                    .join(' · ');
                original = `[체크 항목] ${koNames}`;
                if (!korean) korean = koNames;
            }
            if (number === 3) {
                const exp = EXPERIENCE_LABELS[String(record.ra02Metadata?.q3ExperienceSource || meta.experienceSource || '')] || '';
                const chk = SITE_CHECK_LABELS[String(record.ra02Metadata?.q3SiteCheckNeed || meta.siteCheckNeed || '')] || '';
                const extra = [exp, chk].filter(Boolean).join(' · ');
                if (extra && !korean.includes(extra)) korean = korean ? `${korean} / ${extra}` : extra;
            }
            if (number === 4) {
                const intake = (meta.workerOpinionIntake || {}) as Record<string, unknown>;
                const extraParts = [
                    String(record.ra02Metadata?.q4PersonalAction || '').trim(),
                    String(record.ra02Metadata?.q4SiteRequest || meta.siteImprovementRequest || '').trim(),
                    intake.isProposal && intake.summary ? `[건의] ${String(intake.summary).trim()}` : '',
                ].filter(Boolean);
                const extra = Array.from(new Set(extraParts)).join(' / ');
                if (extra && !korean) korean = extra;
                else if (intake.isProposal && intake.summary && !korean.includes(String(intake.summary).trim())) {
                    korean = `${korean} / [건의] ${String(intake.summary).trim()}`;
                }
            }
        }

        return {
            number,
            question,
            original,
            korean,
            sourceState: original ? 'recorded' : 'missing',
            translationState: korean ? 'draft-needs-review' : 'missing',
        };
    });

    const totalQuestions = questions.length;
    const sourceCount = rows.filter(row => row.sourceState === 'recorded').length;
    const translationCount = rows.filter(row => row.translationState !== 'missing').length;
    const managerRecordApproved = record.reviewStatus === 'APPROVED' || record.approvalStatus === 'APPROVED';
    const reviewMessages: string[] = [];

    if (sourceCount < totalQuestions) reviewMessages.push('원문이 누락된 문항은 원본 사진과 다시 대조해야 합니다.');
    if (translationCount < totalQuestions) reviewMessages.push('한국어 번역이 없는 문항은 관리자 확인 후 보완해야 합니다.');
    reviewMessages.push('번역은 원문과 대조할 검토용 텍스트입니다. 자연스러움·정확성은 별도 언어 검수가 필요합니다.');
    reviewMessages.push('Q3의 자필 표현은 근로자의 자기 인식이며 공식 위험등급 확정이나 안전점수의 근거가 아닙니다.');
    reviewMessages.push('Q4·Q5의 보호구·행동 약속은 실제 착용·조치 완료 증빙이 아닙니다.');

    return {
        formCode: isThirdGen ? 'PSI-RA-02' : 'PSI-RA-01',
        isThirdGen,
        totalQuestions,
        rows,
        sourceCount,
        translationCount,
        managerRecordApproved,
        reviewMessages,
    };
};
