export type PrivacyExportMode = 'internal-realname' | 'external-masked';

export const PRIVACY_MODE_GUIDE: Record<PrivacyExportMode, {
    label: string;
    shortBadge: string;
    description: string;
    includesRealName: boolean;
}> = {
    'internal-realname': {
        label: '현장·본사 실명 대조 모드',
        shortBadge: '내부 실명',
        description: '현장 관리자 및 본사 안전관리자 원문 대조·감사용으로 성명·공종·출력부 번호를 모두 표시합니다.',
        includesRealName: true,
    },
    'external-masked': {
        label: '외부 공유·발표 마스킹 모드',
        shortBadge: '발표 마스킹',
        description: '원도급사 제출·회의실 프로젝터 시연·교육자료용으로 성명과 출력부 번호를 자동 가립니다.',
        includesRealName: false,
    },
};

export function maskWorkerName(name: string | undefined | null, fallbackIndex?: number): string {
    const clean = String(name || '').trim();
    if (!clean) {
        return typeof fallbackIndex === 'number' && fallbackIndex >= 0
            ? `근로자 #${fallbackIndex + 1}`
            : '근로자';
    }
    const chars = Array.from(clean);
    if (chars.length === 1) return `${chars[0]}*`;
    if (chars.length === 2) return `${chars[0]}*`;
    if (chars.length <= 4) return `${chars[0]}${'*'.repeat(chars.length - 2)}${chars[chars.length - 1]}`;
    // Longer foreign / multi-word names: keep first 2 and last 1 character
    return `${chars.slice(0, 2).join('')}${'*'.repeat(Math.min(4, chars.length - 3))}${chars[chars.length - 1]}`;
}

export function formatWorkerLabelByPrivacy(
    name: string | undefined | null,
    mode: PrivacyExportMode,
    fallbackIndex?: number,
): string {
    const clean = String(name || '').trim();
    if (mode === 'internal-realname') {
        return clean || (typeof fallbackIndex === 'number' && fallbackIndex >= 0 ? `성명 미확인 #${fallbackIndex + 1}` : '성명 미확인');
    }
    return maskWorkerName(clean, fallbackIndex);
}
