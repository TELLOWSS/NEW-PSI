import { describe, expect, it } from 'vitest';
import { formatWorkerLabelByPrivacy, maskWorkerName, PRIVACY_MODE_GUIDE } from '../utils/rolePrivacyGate';

describe('rolePrivacyGate', () => {
    it('masks Korean, short, foreign, and blank worker names cleanly', () => {
        expect(maskWorkerName('홍길동')).toBe('홍*동');
        expect(maskWorkerName('원반넛')).toBe('원*넛');
        expect(maskWorkerName('김철')).toBe('김*');
        expect(maskWorkerName('이')).toBe('이*');
        expect(maskWorkerName('NGUYEN VAN A')).toBe('NG****A');
        expect(maskWorkerName('', 4)).toBe('근로자 #5');
    });

    it('switches between internal real-name review and external masked presentation modes', () => {
        expect(formatWorkerLabelByPrivacy('이태호', 'internal-realname', 0)).toBe('이태호');
        expect(formatWorkerLabelByPrivacy('이태호', 'external-masked', 0)).toBe('이*호');
        expect(formatWorkerLabelByPrivacy('', 'internal-realname', 2)).toBe('성명 미확인 #3');
        expect(PRIVACY_MODE_GUIDE['internal-realname'].includesRealName).toBe(true);
        expect(PRIVACY_MODE_GUIDE['external-masked'].includesRealName).toBe(false);
    });
});
