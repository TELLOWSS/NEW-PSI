import type {
    OcrDocumentValidation,
    PsiFormVariant,
    PsiRa02ExperienceSource,
    PsiRa02LanguageCode,
    PsiRa02Q2HazardKey,
    PsiRa02Q2ValidationStatus,
    PsiRa02RecordMetadata,
    PsiRa02SiteCheckNeed,
    PsiRa02WritingMode,
    WorkerRecord,
} from '../types';

/**
 * PSI-RA-02 / Rev. 2.2 다국어 위험성평가 기록지 통합 규격 및 결정론적 판독·검수 엔진
 */
export const PSI_RA_02_FORM_CODE = 'PSI-RA-02' as const;
export const PSI_RA_02_REVISION = 'Rev. 2.2' as const;
export const PSI_RA_02_PAGE_SIZE_PT = { width: 595, height: 842 } as const;

export const PSI_RA_02_CHECKBOX_BREAKDOWN = {
    writingMode: 2,
    q2Hazards: 15,
    q3Experience: 3,
    q3SiteCheck: 3,
    total: 23,
} as const;

export const PSI_RA_02_EMERGENCY_ORDER = ['작업중지', '안전한 곳 대피', '즉시 보고'] as const;

export interface PsiRa02LanguageSpec {
    pageNumber: number;
    code: PsiRa02LanguageCode;
    labelKo: string;
    checkboxMaxOffsetPt: number;
    pypdfNullCount: number;
    requiresExtractionCrossCheck: boolean;
}

export const PSI_RA_02_LANGUAGES: readonly PsiRa02LanguageSpec[] = [
    { pageNumber: 1, code: 'KO', labelKo: '한국어', checkboxMaxOffsetPt: 0, pypdfNullCount: 0, requiresExtractionCrossCheck: false },
    { pageNumber: 2, code: 'VI', labelKo: '베트남어', checkboxMaxOffsetPt: 0, pypdfNullCount: 0, requiresExtractionCrossCheck: false },
    { pageNumber: 3, code: 'ZH', labelKo: '중국어', checkboxMaxOffsetPt: 0, pypdfNullCount: 0, requiresExtractionCrossCheck: false },
    { pageNumber: 4, code: 'TH', labelKo: '태국어', checkboxMaxOffsetPt: 0, pypdfNullCount: 57, requiresExtractionCrossCheck: true },
    { pageNumber: 5, code: 'ID', labelKo: '인도네시아어', checkboxMaxOffsetPt: 0, pypdfNullCount: 0, requiresExtractionCrossCheck: false },
    { pageNumber: 6, code: 'MN', labelKo: '몽골어', checkboxMaxOffsetPt: 7.5, pypdfNullCount: 0, requiresExtractionCrossCheck: false },
    { pageNumber: 7, code: 'KM', labelKo: '크메르어', checkboxMaxOffsetPt: 0, pypdfNullCount: 208, requiresExtractionCrossCheck: true },
    { pageNumber: 8, code: 'RU', labelKo: '러시아어', checkboxMaxOffsetPt: 3.0, pypdfNullCount: 0, requiresExtractionCrossCheck: false },
    { pageNumber: 9, code: 'UZ', labelKo: '우즈베크어', checkboxMaxOffsetPt: 3.0, pypdfNullCount: 0, requiresExtractionCrossCheck: false },
    { pageNumber: 10, code: 'MY', labelKo: '미얀마어', checkboxMaxOffsetPt: 0, pypdfNullCount: 79, requiresExtractionCrossCheck: true },
    { pageNumber: 11, code: 'KK', labelKo: '카자흐어', checkboxMaxOffsetPt: 3.0, pypdfNullCount: 0, requiresExtractionCrossCheck: false },
    { pageNumber: 12, code: 'HI', labelKo: '힌디어', checkboxMaxOffsetPt: 0, pypdfNullCount: 98, requiresExtractionCrossCheck: true },
];

export interface PsiRa02Q2OptionSpec {
    bitIndex: number;
    key: PsiRa02Q2HazardKey;
    labelKo: string;
    exclusive?: boolean;
}

export const PSI_RA_02_Q2_OPTIONS: readonly PsiRa02Q2OptionSpec[] = [
    { bitIndex: 0, key: 'fall', labelKo: '추락·높은 곳 떨어짐' },
    { bitIndex: 1, key: 'falling-object', labelKo: '낙하·물체 떨어짐' },
    { bitIndex: 2, key: 'caught', labelKo: '끼임·말림' },
    { bitIndex: 3, key: 'crushed', labelKo: '깔림·중량물' },
    { bitIndex: 4, key: 'collapse', labelKo: '붕괴·무너짐' },
    { bitIndex: 5, key: 'electric', labelKo: '감전·전기' },
    { bitIndex: 6, key: 'fire', labelKo: '화재·폭발·불티' },
    { bitIndex: 7, key: 'cut', labelKo: '베임·찔림·절단' },
    { bitIndex: 8, key: 'collision', labelKo: '충돌·차량·장비' },
    { bitIndex: 9, key: 'asphyxia', labelKo: '질식·밀폐·유해가스' },
    { bitIndex: 10, key: 'heat', labelKo: '온열·혹서·한랭' },
    { bitIndex: 11, key: 'slip-trip', labelKo: '미끄러짐·넘어짐' },
    { bitIndex: 12, key: 'other', labelKo: '다른 위험(Q3 서술 연결)' },
    { bitIndex: 13, key: 'unknown', labelKo: '모름(단독 선택)', exclusive: true },
    { bitIndex: 14, key: 'none', labelKo: '없음(단독 선택)', exclusive: true },
];

export interface PsiRa02QuestionDefinition {
    questionNumber: '1' | '2' | '3' | '4';
    key: 'Q1' | 'Q2' | 'Q3' | 'Q4';
    title: string;
    subtitle: string;
}

export const PSI_RA_02_QUESTIONS: readonly PsiRa02QuestionDefinition[] = [
    {
        questionNumber: '1',
        key: 'Q1',
        title: 'Q1. 작업 장소와 하는 일',
        subtitle: '어디에서 어떤 일을 할 때인가요? 장소와 작업을 분리해 보존하며, 장소가 불명확하면 담당자가 확인합니다.',
    },
    {
        questionNumber: '2',
        key: 'Q2',
        title: 'Q2. 위험 복수 선택 (12개 + 다른 위험 / 모름·없음 단독)',
        subtitle: '해당하는 위험을 모두 고릅니다. 모름·없음은 각각 단독이며, 빈칸이나 충돌은 임의 보정하지 않습니다.',
    },
    {
        questionNumber: '3',
        key: 'Q3',
        title: 'Q3. 경험 구분 및 현장 확인 필요 여부',
        subtitle: '직접 겪음·목격·예상과 확인 필요·불필요·모름을 분리 저장합니다. 예상은 실제 사고 건수에 포함하지 않으며, 불필요도 관리자 판정을 대신하지 않습니다.',
    },
    {
        questionNumber: '4',
        key: 'Q4',
        title: 'Q4. 개인 행동 · 현장/관리자 개선 의견',
        subtitle: '내가 할 안전행동과 현장에 바라는 개선 중 한 칸만 써도 충분합니다. 두 칸 모두 비어도 다른 제출 의견을 보존하고 미기재로 남깁니다.',
    },
];

export const getPsiRa02QuestionLabel = (questionNumber: unknown): { title: string; subtitle: string } => {
    const normalized = String(questionNumber || '').match(/[1-4]/)?.[0];
    const found = PSI_RA_02_QUESTIONS.find((item) => item.questionNumber === normalized);
    return found
        ? { title: found.title, subtitle: found.subtitle }
        : { title: `문항 ${String(questionNumber || '').trim() || '-'}`, subtitle: 'PSI-RA-02 Rev. 2.2 4문항 기록지와 대조합니다.' };
};

export const getPsiRa02LanguageSpec = (code?: string): PsiRa02LanguageSpec | undefined => {
    const upper = String(code || '').trim().toUpperCase();
    return PSI_RA_02_LANGUAGES.find((item) => item.code === upper);
};

export const resolvePsiRa02LanguageCode = (
    rawCode?: unknown,
    nationality?: unknown,
    language?: unknown,
): PsiRa02LanguageCode | 'UNKNOWN' => {
    const direct = String(rawCode || '').trim().toUpperCase();
    if (PSI_RA_02_LANGUAGES.some((item) => item.code === direct)) {
        return direct as PsiRa02LanguageCode;
    }

    const joined = `${String(language || '')} ${String(nationality || '')}`.toLowerCase();
    if (/\bko\b|한국|대한/i.test(joined)) return 'KO';
    if (/\bvi\b|베트남|viet/i.test(joined)) return 'VI';
    if (/\bzh\b|중국|china|한족|조선족/i.test(joined)) return 'ZH';
    if (/\bth\b|태국|thai/i.test(joined)) return 'TH';
    if (/\bid\b|인도네시아|indones/i.test(joined)) return 'ID';
    if (/\bmn\b|몽골|mongol/i.test(joined)) return 'MN';
    if (/\bkm\b|캄보디아|크메르|cambod|khmer/i.test(joined)) return 'KM';
    if (/\bru\b|러시아|russ/i.test(joined)) return 'RU';
    if (/\buz\b|우즈벡|uzbek/i.test(joined)) return 'UZ';
    if (/\bmy\b|미얀마|버마|myanmar/i.test(joined)) return 'MY';
    if (/\bkk\b|카자흐|kazakh/i.test(joined)) return 'KK';
    if (/\bhi\b|인도|힌디|india|hindi/i.test(joined)) return 'HI';
    return 'UNKNOWN';
};

/**
 * 15개 체크칸 bitmask 검증 (총 32,768 조합: 허용 8,193 / 충돌 24,574 / 전부 빈 조합 1)
 * bit 13 = unknown(모름), bit 14 = none(없음)
 */
export const validatePsiRa02Q2Bitmask = (mask: number): PsiRa02Q2ValidationStatus => {
    const sanitized = mask & ((1 << 15) - 1);
    if (sanitized === 0) return 'blank';
    const hasUnknown = (sanitized & (1 << 13)) !== 0;
    const hasNone = (sanitized & (1 << 14)) !== 0;
    const otherBits = sanitized & ((1 << 13) - 1);
    if ((hasUnknown || hasNone) && (otherBits !== 0 || (hasUnknown && hasNone))) {
        return 'conflict';
    }
    return 'valid';
};

export const validatePsiRa02Q2Selection = (
    selectedInput: readonly PsiRa02Q2HazardKey[],
): {
    status: PsiRa02Q2ValidationStatus;
    selected: PsiRa02Q2HazardKey[];
    autoCorrected: false;
    reason: string;
} => {
    const unique = Array.from(new Set(selectedInput)).filter((key) =>
        PSI_RA_02_Q2_OPTIONS.some((opt) => opt.key === key),
    );
    if (unique.length === 0) {
        return {
            status: 'blank',
            selected: [],
            autoCorrected: false,
            reason: 'Q2 위험 선택이 비어 있습니다. 빈칸을 임의 보정하지 않고 원본을 확인합니다.',
        };
    }

    const hasExclusive = unique.includes('unknown') || unique.includes('none');
    if (hasExclusive && unique.length > 1) {
        return {
            status: 'conflict',
            selected: unique,
            autoCorrected: false,
            reason: "'모름'·'없음'은 각각 단독 선택 기준입니다. 충돌 체크를 임의 보정하지 않고 우선 검수합니다.",
        };
    }

    return {
        status: 'valid',
        selected: unique,
        autoCorrected: false,
        reason: unique[0] === 'unknown' || unique[0] === 'none'
            ? `'${unique[0] === 'unknown' ? '모름' : '없음'}' 단독 선택 확인`
            : `선택 위험 ${unique.length}건 확인`,
    };
};

export const evaluatePsiRa02Q4 = (
    personalAction?: unknown,
    siteRequest?: unknown,
): {
    personalAction: string;
    siteRequest: string;
    status: 'provided' | 'unrecorded';
} => {
    const personal = String(personalAction || '').trim();
    const site = String(siteRequest || '').trim();
    return {
        personalAction: personal,
        siteRequest: site,
        status: personal.length > 0 || site.length > 0 ? 'provided' : 'unrecorded',
    };
};

const SUPPLY_OR_COMFORT_PATTERNS: readonly RegExp[] = [
    /안전화\s*(?:주|교체|바꿔|새|필요|없|불편|낡)/u,
    /장갑\s*(?:주|교체|필요)/u,
    /안전모\s*(?:주|교체|바꿔|필요)/u,
    /(?:신발|작업화|보호구)\s*(?:주|교체|바꿔|불편)/u,
    /giày\s*bảo\s*hộ|đổi\s*giày/iu,
    /安全鞋|劳保鞋|换鞋|给鞋/u,
    /sepatu\s*safety|minta\s*sepatu/iu,
    /safety\s*shoes?/iu,
];

export const detectSupplyOrComfortRequest = (
    text: unknown,
): {
    detected: boolean;
    followupQuestion: string;
    guidance: string;
} => {
    const normalized = String(text || '').trim();
    const detected = Boolean(normalized) && SUPPLY_OR_COMFORT_PATTERNS.some((pattern) => pattern.test(normalized));
    return {
        detected,
        followupQuestion: '신고 일할 때 어떤 점이 불편했나요?',
        guidance: '원문을 보존하고 현장 미끄럼/위험 확인과 지급·교체 안내 중 어떤 취지인지 사람 확인으로 구분합니다(지급 여부·위험을 자동 확정하지 않음).',
    };
};

export const isFourQuestionRa02Form = (
    target?: Partial<WorkerRecord> | OcrDocumentValidation | null,
): boolean => {
    if (!target) return false;
    if ('ocrDocumentValidation' in target || 'ra02Metadata' in target || 'fullText' in target) {
        const record = target as Partial<WorkerRecord>;
        const variant = record.ocrDocumentValidation?.formVariant;
        if (variant === 'form-v22-ra02' || variant === 'form-v21-ko') return true;
        if (record.ra02Metadata?.formCode === 'PSI-RA-02' || record.ra02Metadata?.formCode === 'V2.1') return true;
        const markers = (record.ocrDocumentValidation?.detectedMarkers || []).join(' ');
        const text = `${record.ocrDocumentValidation?.formCode || ''} ${markers} ${record.fullText || ''}`;
        return /psi[-\s]?ra[-\s]?02|rev\.?\s*2\.2|v2\.2|v2\.1\s*한국어/i.test(text);
    }

    const validation = target as OcrDocumentValidation;
    if (validation.formVariant === 'form-v22-ra02' || validation.formVariant === 'form-v21-ko') return true;
    const text = `${validation.formCode || ''} ${(validation.detectedMarkers || []).join(' ')}`;
    return /psi[-\s]?ra[-\s]?02|rev\.?\s*2\.2|v2\.2|v2\.1\s*한국어/i.test(text);
};

export const normalizePsiRa02Metadata = (
    raw: Record<string, unknown>,
    context: {
        formVariant?: PsiFormVariant;
        nationality?: string;
        language?: string;
        handwrittenAnswers?: Array<{ questionNumber?: string; answerText?: string; koreanTranslation?: string }>;
        fullText?: string;
        koreanTranslation?: string;
    } = {},
): PsiRa02RecordMetadata | undefined => {
    const rawMeta = (raw.ra02Metadata && typeof raw.ra02Metadata === 'object')
        ? (raw.ra02Metadata as Record<string, unknown>)
        : null;
    const detectedRa02 = context.formVariant === 'form-v22-ra02'
        || context.formVariant === 'form-v21-ko'
        || Boolean(rawMeta)
        || /psi[-\s]?ra[-\s]?02|rev\.?\s*2\.2/i.test(
            `${String(raw.fullText || context.fullText || '')} ${Array.isArray(raw.documentMarkers) ? raw.documentMarkers.join(' ') : ''}`,
        );

    if (!detectedRa02) return undefined;

    const languageCode = resolvePsiRa02LanguageCode(
        rawMeta?.languageCode ?? raw.languageCode,
        context.nationality ?? raw.nationality,
        context.language ?? raw.language,
    );
    const langSpec = languageCode === 'UNKNOWN' ? undefined : getPsiRa02LanguageSpec(languageCode);

    const rawWritingMode = String(rawMeta?.writingMode || '').trim().toLowerCase();
    const proxyWriterName = String(rawMeta?.proxyWriterName || '').trim() || undefined;
    const writingMode: PsiRa02WritingMode = rawWritingMode === 'assisted' || Boolean(proxyWriterName)
        ? 'assisted'
        : rawWritingMode === 'self'
            ? 'self'
            : 'unknown';

    const selectedHazardsInput = Array.isArray(rawMeta?.q2SelectedHazards)
        ? (rawMeta.q2SelectedHazards.map((item) => String(item || '').trim()) as PsiRa02Q2HazardKey[])
        : [];
    const q2Check = validatePsiRa02Q2Selection(selectedHazardsInput);

    const answers = context.handwrittenAnswers || [];
    const q4Answer = answers.find((item) => /4/.test(String(item.questionNumber || '')));
    const q4Combined = `${String(rawMeta?.q4PersonalAction || '')}\n${String(rawMeta?.q4SiteRequest || '')}\n${String(q4Answer?.koreanTranslation || q4Answer?.answerText || '')}`;
    // A combined Q4 transcription cannot identify which box the worker filled.
    const q4Check = evaluatePsiRa02Q4(rawMeta?.q4PersonalAction, rawMeta?.q4SiteRequest);
    const q4Unseparated = !q4Check.personalAction && !q4Check.siteRequest
        && !!String(q4Answer?.koreanTranslation || q4Answer?.answerText || '').trim();

    const combinedAllText = [
        q4Combined,
        String(context.koreanTranslation || raw.koreanTranslation || ''),
        String(context.fullText || raw.fullText || ''),
        ...answers.map((item) => `${item.answerText || ''} ${item.koreanTranslation || ''}`),
    ].join('\n');
    const supplyCheck = detectSupplyOrComfortRequest(combinedAllText);

    const rawExperience = String(rawMeta?.q3ExperienceSource || '').trim().toLowerCase();
    const q3ExperienceSource: PsiRa02ExperienceSource =
        rawExperience === 'direct' || rawExperience === 'witnessed' || rawExperience === 'anticipated'
            ? rawExperience
            : 'unknown';

    const rawSiteNeed = String(rawMeta?.q3SiteCheckNeed || '').trim().toLowerCase();
    const q3SiteCheckNeed: PsiRa02SiteCheckNeed =
        rawSiteNeed === 'needed' || rawSiteNeed === 'not_needed'
            ? rawSiteNeed
            : 'unknown';

    const formCode: PsiRa02RecordMetadata['formCode'] =
        context.formVariant === 'form-v21-ko' ? 'V2.1' : PSI_RA_02_FORM_CODE;

    return {
        formCode,
        revision: String(rawMeta?.revision || PSI_RA_02_REVISION).trim() || PSI_RA_02_REVISION,
        languageCode,
        sessionRoundId: String(rawMeta?.sessionRoundId || raw.sessionRoundId || '').trim() || undefined,
        sessionRoundLabel: String(rawMeta?.sessionRoundLabel || '').trim() || undefined,
        writingMode,
        proxyWriterName,
        signatureVerified: typeof rawMeta?.signatureVerified === 'boolean' ? rawMeta.signatureVerified : undefined,
        q1WorkLocation: String(rawMeta?.q1WorkLocation || '').trim() || undefined,
        q1WorkTask: String(rawMeta?.q1WorkTask || '').trim() || undefined,
        q2SelectedHazards: q2Check.selected,
        q2ValidationStatus: q2Check.status,
        q3ExperienceSource,
        q3SiteCheckNeed,
        ...(q4Unseparated ? {q4Unseparated:true} : {}),
        q4PersonalAction: q4Check.personalAction || undefined,
        q4SiteRequest: q4Check.siteRequest || undefined,
        q4Status: q4Check.status,
        supplyRequestDetected: typeof rawMeta?.supplyRequestDetected === 'boolean'
            ? rawMeta.supplyRequestDetected
            : supplyCheck.detected,
        supplyRequestFollowupStatus: supplyCheck.detected
            ? (rawMeta?.supplyRequestFollowupStatus === 'hazard-followup' || rawMeta?.supplyRequestFollowupStatus === 'supply-guidance'
                ? rawMeta.supplyRequestFollowupStatus
                : 'unconfirmed')
            : undefined,
        extractionCautionLanguage: langSpec?.requiresExtractionCrossCheck ?? false,
    };
};

export const countsAsActualIncident = (meta?: PsiRa02RecordMetadata): boolean => (
    meta?.q3ExperienceSource === 'direct' || meta?.q3ExperienceSource === 'witnessed'
);

export interface PsiRa02ReviewFlag {
    id:
        | 'site-check-needed'
        | 'q2-conflict'
        | 'q2-blank'
        | 'extraction-caution-language'
        | 'supply-request-unconfirmed'
        | 'q1-location-unclear'
        | 'evidence-signature-check';
    label: string;
    severity: 'priority' | 'warning' | 'info';
}

export const collectPsiRa02ReviewFlags = (record: Partial<WorkerRecord>): PsiRa02ReviewFlag[] => {
    const meta = record.ra02Metadata;
    if (!meta) return [];
    const flags: PsiRa02ReviewFlag[] = [];

    if (meta.q3SiteCheckNeed === 'needed') {
        flags.push({ id: 'site-check-needed', label: '현장 확인 필요 (Q3)', severity: 'priority' });
    }
    if (meta.q2ValidationStatus === 'conflict') {
        flags.push({ id: 'q2-conflict', label: 'Q2 모름·없음 충돌 (임의 보정 금지)', severity: 'priority' });
    } else if (meta.q2ValidationStatus === 'blank') {
        flags.push({ id: 'q2-blank', label: 'Q2 위험 선택 빈칸 확인', severity: 'warning' });
    }
    if (meta.extractionCautionLanguage) {
        flags.push({ id: 'extraction-caution-language', label: '원문 대조·재추출 우선 언어', severity: 'warning' });
    }
    if (meta.supplyRequestDetected && meta.supplyRequestFollowupStatus === 'unconfirmed') {
        flags.push({ id: 'supply-request-unconfirmed', label: '불편/지급 취지 확인 필요', severity: 'warning' });
    }
    if (!meta.q1WorkLocation) {
        flags.push({ id: 'q1-location-unclear', label: '작업 장소 별도 확인(Q1)', severity: 'info' });
    }
    if (meta.signatureVerified === false) {
        flags.push({ id: 'evidence-signature-check', label: '등록명·서명 증빙 별도 확인', severity: 'info' });
    }
    return flags;
};

export interface PsiRa02RoundSummary {
    opinionCount: number;
    confirmedIncidentCount: number;
    actionCount: number;
    nativeReplyCount: number;
    anticipatedExcludedCount: number;
    v22Count: number;
    legacyCount: number;
}

export const summarizePsiRa02Rounds = (records: readonly WorkerRecord[]): PsiRa02RoundSummary => {
    const summary: PsiRa02RoundSummary = {
        opinionCount: 0,
        confirmedIncidentCount: 0,
        actionCount: 0,
        nativeReplyCount: 0,
        anticipatedExcludedCount: 0,
        v22Count: 0,
        legacyCount: 0,
    };

    for (const record of records) {
        const hasAnswers = (record.handwrittenAnswers || []).some((ans) => String(ans.answerText || '').trim().length > 0);
        if (hasAnswers || Boolean(record.ra02Metadata)) summary.opinionCount += 1;

        if (isFourQuestionRa02Form(record)) summary.v22Count += 1;
        else summary.legacyCount += 1;

        if (record.ra02Metadata) {
            if (countsAsActualIncident(record.ra02Metadata)) summary.confirmedIncidentCount += 1;
            else if (record.ra02Metadata.q3ExperienceSource === 'anticipated') summary.anticipatedExcludedCount += 1;
        }

        const followups = record.riskFollowupEvents || [];
        if (followups.length > 0) summary.actionCount += 1;

        const hasReply = (record.workerVoiceEvents || []).some(
            (event) => event.kind === 'reply' && (event.state === 'delivered' || event.state === 'confirmed'),
        );
        if (hasReply) summary.nativeReplyCount += 1;
    }

    return summary;
};
