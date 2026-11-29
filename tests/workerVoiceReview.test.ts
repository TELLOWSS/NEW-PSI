import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import { summarizeNativeLanguageEvidence } from '../utils/nativeLanguageEvidence';
import { evaluateOcrVerificationCompleteness } from '../utils/ocrVerificationLanguageUtils';
import { currentVoiceReview, hasPendingVoiceReview, voiceReviewBinding, voiceMeaningWarnings } from '../utils/workerVoiceReview';

const samples = [
    ['vi','베트남','Không có lan can ở tầng 2.','Có lan can ở tầng 2.','Hãy kiểm tra lan can.'],
    ['zh','중국','第2层没有护栏。','第2层有护栏。','请检查护栏。'],
    ['id','인도네시아','Tidak ada pagar pengaman di lantai 2.','Ada pagar pengaman di lantai 2.','Periksa pagar pengaman.'],
];

describe.each(samples)('%s worker voice', (language,nationality,source,reversed,guidance) => {
    const sample = () => ({
        language, nationality, fullText:'NEW-PSI Q1 Q2 Q3 Q4 Q5', jobField:'형틀', safetyScore:65,
        weakAreas:['난간'], koreanTranslation:'2층에 난간이 없습니다.', aiInsights:'형틀 작업 전 난간을 확인하세요.', aiInsights_native:guidance,
        handwrittenAnswers: Array.from({length:5},(_,i) => ({questionNumber:String(i+1),answerText:i===1?source:guidance,
            koreanTranslation:i===1?'2층에 난간이 없습니다.':'난간을 확인하세요.',nativeTranslation:i===1?source:guidance})),
    } as WorkerRecord);
    it('preserves a healthy control as structurally readable and awaits interpretation', () => {
        const record=sample();
        expect(summarizeNativeLanguageEvidence([record])[0].checksPassed).toBe(1);
        expect(hasPendingVoiceReview(record)).toBe(true);
    });
    it('flags missing native text', () => {
        const r=sample(); r.handwrittenAnswers[1].nativeTranslation='';
        expect(evaluateOcrVerificationCompleteness(r).isComplete).toBe(false);
    });
    it('flags missing source', () => {
        const r=sample();r.handwrittenAnswers[1].answerText='';
        expect(evaluateOcrVerificationCompleteness(r).isComplete).toBe(false);
    });
    it('flags a reversal even when both translations agree', () => {
        const r=sample(); Object.assign(r.handwrittenAnswers[1],{koreanTranslation:'2층에 난간이 있습니다.',nativeTranslation:reversed});
        expect(voiceMeaningWarnings(r.handwrittenAnswers[1],language)).toHaveLength(1);
        expect(summarizeNativeLanguageEvidence([r])[0].checksPassed).toBe(0);
    });
    it.each([false,true])('flags location digit disagreement when both translations changed = %s', both => {
        const r=sample(); const row=r.handwrittenAnswers[1];row.nativeTranslation=source.replace('2','3');
        if(both) row.koreanTranslation='3층에 난간이 없습니다.';
        expect(summarizeNativeLanguageEvidence([r])[0]).toMatchObject({checksPassed:0,numberWarnings:1});
    });
    it('finds a missing unique question in a five-row questionnaire', () => {
        const r=sample();r.handwrittenAnswers[2].questionNumber='2';
        expect(evaluateOcrVerificationCompleteness(r).isComplete).toBe(false);
        expect(hasPendingVoiceReview(r)).toBe(true);
    });
    it('keeps manager approval separate and expires confirmation after an edit', () => {
        const r=sample(); r.reviewStatus='APPROVED';
        expect(hasPendingVoiceReview(r)).toBe(true);
        for(const row of r.handwrittenAnswers) row.voiceReview={status:'confirmed',timestamp:'2026-11-28T00:00:00Z',binding:voiceReviewBinding(row,language)};
        expect(hasPendingVoiceReview(r)).toBe(false);
        r.handwrittenAnswers[1].koreanTranslation='수정';
        expect(currentVoiceReview(r.handwrittenAnswers[1],language)).toBeUndefined();
        expect(hasPendingVoiceReview(r)).toBe(true);
    });
});
