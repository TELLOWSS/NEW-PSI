import { getStoredBrowserApiKey } from './apiKeyStorage';

export type OcrExecutionKeySource =
    | 'local-primary'
    | 'env-primary'
    | 'none';

export type OcrExecutionKeyStatus = {
    ready: boolean;
    hasKey: boolean;
    modeLabel: '무료' | '유료';
    modeApiLabel: '무료 분석' | '유료 분석';
    source: OcrExecutionKeySource;
    sourceLabel: string;
};

type ResolveOcrExecutionKeyStatusOptions = {
    isPaidApiMode: boolean;
    freeLocalKey?: string;
    paidLocalKey?: string;
    freeEnvKey?: string;
    paidEnvKey?: string;
};

const readTrimmed = (value: unknown): string => String(value || '').trim();

export const resolveOcrExecutionKeyStatus = ({
    isPaidApiMode,
    freeLocalKey,
    paidLocalKey,
    freeEnvKey,
    paidEnvKey,
}: ResolveOcrExecutionKeyStatusOptions): OcrExecutionKeyStatus => {
    const localFree = readTrimmed(freeLocalKey ?? getStoredBrowserApiKey('free'));
    const localPaid = readTrimmed(paidLocalKey ?? getStoredBrowserApiKey('paid'));
    const envFree = readTrimmed(freeEnvKey);
    const envPaid = readTrimmed(paidEnvKey);

    const primaryLocal = isPaidApiMode ? localPaid : localFree;
    const primaryEnv = isPaidApiMode ? envPaid : envFree;
    let source: OcrExecutionKeySource = 'none';
    if (primaryLocal) source = 'local-primary';
    else if (primaryEnv) source = 'env-primary';

    const sourceLabel = source === 'local-primary'
        ? '설정 키(현재 모드)'
        : source === 'env-primary'
            ? '환경변수(현재 모드)'
            : '미설정';

    const hasKey = source !== 'none';

    return {
        ready: hasKey,
        hasKey,
        modeLabel: isPaidApiMode ? '유료' : '무료',
        modeApiLabel: isPaidApiMode ? '유료 분석' : '무료 분석',
        source,
        sourceLabel,
    };
};
