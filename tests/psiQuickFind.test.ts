import { describe, expect, it } from 'vitest';
import { normalizeQuickFind, quickFindScore } from '../config/psiQuickFind';

describe('PSI task finder', () => {
    it('ignores spacing, punctuation, lower/upper case and full-width characters', () => {
        expect(normalizeQuickFind(' ＱＲ · 사 진 ')).toBe('qr사진');
        expect(quickFindScore('조치 대장', '조치·개선대장', '조치대장|재점검', '')).toBe(6);
    });
    it('ranks a task title higher than descriptive copy and finds multiword tasks', () => {
        expect(quickFindScore('서명 확인', '교육 서명 확인', '환류', '')).toBeGreaterThan(quickFindScore('서명 확인', '교육자료 만들기', 'A4', '교육 서명 확인'));
        expect(quickFindScore('교육 사진', '사진점검', '교육|촬영', '')).toBe(1);
        expect(quickFindScore('자동 승인', '현장 사진점검', '카메라', '촬영 후 기록')).toBe(-1);
    });
});
