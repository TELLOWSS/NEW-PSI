import type { WorkerRecord } from '../types';
import { escapeSpreadsheetCsvCell } from './spreadsheetCsv';
import { resolveRecordVerificationState } from './analyticsVerificationScope';
import type { Verdict } from './psiPaperReview';

export const PSI_INTERCHANGE_SCHEMA = 'psi-interchange/v1' as const;

export interface PsiInterchangeFieldSpec {
    key: keyof PsiInterchangeRecord;
    labelKo: string;
    type: string;
    description: string;
}

export const PSI_INTERCHANGE_FIELD_DICTIONARY: readonly PsiInterchangeFieldSpec[] = [
    { key: 'portableWorkerId', labelKo: '비식별 작성자 ID', type: 'string|null', description: '동일 현장·작성자 추적용 비식별 식별자(실명 복원 불가)' },
    { key: 'sessionRoundId', labelKo: '평가 회차 ID', type: 'string', description: '본작성과 보충 작성을 같은 회차로 묶는 식별자' },
    { key: 'recordDate', labelKo: '실제 작성일', type: 'YYYY-MM-DD', description: '서류에 기록된 실제 작성일' },
    { key: 'jobField', labelKo: '표준 공종', type: 'string', description: '현장 표준 공종 분류' },
    { key: 'formCode', labelKo: '양식 코드', type: 'string', description: 'FORM-1(1차) / PSI-RA-01(2차) / PSI-RA-02(3차)' },
    { key: 'formRevision', labelKo: '양식 개정번호', type: 'string', description: '인쇄본 하단 개정번호(예: Rev. 2.3.1)' },
    { key: 'languageCode', labelKo: '작성 언어', type: 'string', description: 'ISO 2자리 언어코드(KO/VI/ZH/KM/ID/MY/TH/MN 등)' },
    { key: 'writingMode', labelKo: '작성 방식', type: 'enum', description: 'self(직접) / assisted(도움받아 작성) / unknown(미확인)' },
    { key: 'q1HasLocation', labelKo: '1번 장소 기재', type: 'boolean', description: '작업 장소 분리 기재 여부' },
    { key: 'q1HasTask', labelKo: '1번 작업 기재', type: 'boolean', description: '수행 작업 분리 기재 여부' },
    { key: 'q2SelectedHazards', labelKo: '2번 선택 위험', type: 'string[]', description: '체크된 표준 위험요인 키 목록' },
    { key: 'q2ValidationStatus', labelKo: '2번 선택 검증상태', type: 'enum', description: 'valid(정상) / blank(공란) / conflict(동시 체크 충돌)' },
    { key: 'q3ExperienceSource', labelKo: '3번 경험 출처', type: 'enum', description: 'direct / witnessed / anticipated / unknown' },
    { key: 'q3SiteCheckNeed', labelKo: '3번 현장 확인 필요', type: 'enum', description: 'needed / not_needed / unknown' },
    { key: 'q4PersonalActionProvided', labelKo: '4번 개인 행동 기재', type: 'boolean', description: '개인 안전행동 작성 여부' },
    { key: 'q4SiteRequestProvided', labelKo: '4번 현장 건의 기재', type: 'boolean', description: "'없음' 제외 실질 현장 건의 작성 여부" },
    { key: 'q4Unseparated', labelKo: '4번 칸 미분리', type: 'boolean', description: '개인 행동과 현장 건의가 구분되지 않은 상태' },
    { key: 'q4Category', labelKo: '4번 응답 유형', type: 'enum', description: 'personal_only / request_only / both / blank / unseparated' },
    { key: 'specificityLevel', labelKo: '구체성 단계', type: '1|2|3|null', description: 'PSI-SP-1.0 규칙 기준(1~3, 미확인은 null)' },
    { key: 'rosterMatchStatus', labelKo: '명부 대조 상태', type: 'enum', description: 'exact / fuzzy / signature_verified / unmatched / not_submitted' },
    { key: 'verificationState', labelKo: '원문 검증 상태', type: 'enum', description: 'verified(확정) / unverified(확인 전)' },
    { key: 'pendingStructuredQuestions', labelKo: '재확인 필요 문항', type: 'number[]', description: '원문 재확인이 필요한 문항 번호' },
];

export interface PsiInterchangeRecord {
    portableWorkerId: string | null;
    sessionRoundId: string;
    recordDate: string;
    jobField: string;
    formCode: string;
    formRevision: string;
    languageCode: string;
    writingMode: 'self' | 'assisted' | 'unknown';
    q1HasLocation: boolean;
    q1HasTask: boolean;
    q2SelectedHazards: string[];
    q2ValidationStatus: 'valid' | 'blank' | 'conflict';
    q3ExperienceSource: string;
    q3SiteCheckNeed: string;
    q4PersonalActionProvided: boolean;
    q4SiteRequestProvided: boolean;
    q4Unseparated: boolean;
    q4Category: 'personal_only' | 'request_only' | 'both' | 'blank' | 'unseparated';
    specificityLevel: number | null;
    rosterMatchStatus: string;
    verificationState: 'verified' | 'unverified';
    pendingStructuredQuestions: number[];
}

export interface PsiInterchangeRoundLedger {
    sessionRoundId: string;
    dates: string[];
    trades: string[];
    submittedCount: number;
    notSubmittedCount: number;
    unmatchedCount: number;
    conflictCount: number;
}

export interface PsiInterchangePackage {
    schema: typeof PSI_INTERCHANGE_SCHEMA;
    product: 'NEW-PSI';
    exportedAt: string;
    privacyMode: 'deidentified';
    siteLabel: string;
    roundNote?: string;
    fieldDictionary: readonly PsiInterchangeFieldSpec[];
    roundLedgers: PsiInterchangeRoundLedger[];
    records: PsiInterchangeRecord[];
}

const FALSE_NONE_REQUEST_RE = /^(없음|없습니다|해당\s*없음|특이\s*사항\s*없음|별도\s*없음|관리자\s*도움\s*필요\s*없음|도움\s*필요\s*없음|필요\s*없음|không\s*có|khong\s*co|မရှိပါ|tidak\s*perlu|tidak\s*ada|ok|안전|주의|조심|안전에\s*주의|an\s*toàn|an\s*toan|chú\s*ý|cẩn\s*thận|none|n\/a|-|\.)+$/i;

function isSubstantiveRequest(text?: unknown): boolean {
    const clean = String(text ?? '').trim().replace(/^요청\s*:\s*/i, '').trim();
    return Boolean(clean && !FALSE_NONE_REQUEST_RE.test(clean));
}

function stableFallbackId(input: string): string {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < input.length; i += 1) {
        const ch = input.charCodeAt(i);
        h1 ^= ch;
        h1 = Math.imul(h1, 0x01000193) >>> 0;
        h2 ^= ch + i;
        h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return `psi-ref-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(4, '0').slice(0, 4)}`;
}

export function buildPsiInterchangePackage(
    records: readonly WorkerRecord[],
    options?: {
        paperDecisions?: Record<string, Verdict>;
        paperKeyByRecordId?: Record<string, string>;
        siteLabel?: string;
        roundNote?: string;
        exportedAt?: string;
    },
): PsiInterchangePackage {
    const exportedAt = options?.exportedAt || new Date().toISOString();
    const outRecords: PsiInterchangeRecord[] = [];
    const ledgerMap = new Map<string, {
        dates: Set<string>;
        trades: Set<string>;
        submittedCount: number;
        notSubmittedCount: number;
        unmatchedCount: number;
        conflictCount: number;
    }>();

    for (const r of records) {
        const meta = (r.psiBigDataMeta || {}) as Record<string, unknown>;
        const ra = r.ra02Metadata;
        const matchStatus = String(meta.rosterMatchStatus || 'unknown');
        const isNotSubmitted = matchStatus === 'not_submitted';
        const recordDate = String(r.date || '').trim();
        const sessionRoundId = String(r.sessionRoundId || ra?.sessionRoundId || meta.sessionRoundId || recordDate.slice(0, 7) || 'unspecified');
        const formCode = String(ra?.formCode || meta.formCode || r.ocrDocumentValidation?.formCode || 'UNKNOWN');
        const formRevision = String(ra?.revision || meta.formRevision || r.ocrDocumentValidation?.formRevision || '미확인');
        const languageCode = String(ra?.languageCode || meta.languageCode || r.language || 'UNKNOWN').toUpperCase();
        const writingMode = ra?.writingMode === 'self' || ra?.writingMode === 'assisted' ? ra.writingMode : 'unknown';

        const q4Personal = Boolean(String(ra?.q4PersonalAction || '').trim());
        const q4Request = isSubstantiveRequest(ra?.q4SiteRequest || meta.siteImprovementRequest);
        const q4Unsep = Boolean(ra?.q4Unseparated);
        const q4Category: PsiInterchangeRecord['q4Category'] = q4Unsep
            ? 'unseparated'
            : q4Personal && q4Request
                ? 'both'
                : q4Personal
                    ? 'personal_only'
                    : q4Request
                        ? 'request_only'
                        : 'blank';

        const q2Hazards = Array.isArray(ra?.q2SelectedHazards)
            ? ra.q2SelectedHazards.map(String)
            : (Array.isArray(meta.standardHazards) ? meta.standardHazards.map(String).filter((x) => x !== 'none') : []);
        const q2ValidationStatus: PsiInterchangeRecord['q2ValidationStatus'] = ra?.q2ValidationStatus === 'conflict' || ra?.q2ValidationStatus === 'blank' || ra?.q2ValidationStatus === 'valid'
            ? ra.q2ValidationStatus
            : q2Hazards.length === 0
                ? 'blank'
                : ((q2Hazards.includes('unknown') || q2Hazards.includes('none')) && q2Hazards.length > 1 ? 'conflict' : 'valid');

        const specRaw = meta.specificityLevel;
        const specificityLevel = typeof specRaw === 'number' && Number.isFinite(specRaw) && !isNotSubmitted ? specRaw : null;

        const verificationState = resolveRecordVerificationState(r, options?.paperDecisions, options?.paperKeyByRecordId);
        const portableWorkerId = matchStatus === 'unmatched'
            ? null
            : (r.portableWorkerId || stableFallbackId(`${r.siteId || ''}|${r.jobField || ''}|${r.id}`));

        const icRow: PsiInterchangeRecord = {
            portableWorkerId,
            sessionRoundId,
            recordDate,
            jobField: String(r.jobField || '미확인'),
            formCode,
            formRevision,
            languageCode,
            writingMode,
            q1HasLocation: Boolean(String(ra?.q1WorkLocation || meta.workLocation || '').trim()),
            q1HasTask: Boolean(String(ra?.q1WorkTask || '').trim()),
            q2SelectedHazards: q2Hazards,
            q2ValidationStatus,
            q3ExperienceSource: String(ra?.q3ExperienceSource || meta.experienceSource || 'unknown'),
            q3SiteCheckNeed: String(ra?.q3SiteCheckNeed || meta.siteCheckNeed || 'unknown'),
            q4PersonalActionProvided: q4Personal,
            q4SiteRequestProvided: q4Request,
            q4Unseparated: q4Unsep,
            q4Category,
            specificityLevel,
            rosterMatchStatus: matchStatus,
            verificationState,
            pendingStructuredQuestions: Array.isArray(r.pendingStructuredQuestions) ? r.pendingStructuredQuestions : [],
        };
        outRecords.push(icRow);

        if (!ledgerMap.has(sessionRoundId)) {
            ledgerMap.set(sessionRoundId, {
                dates: new Set(),
                trades: new Set(),
                submittedCount: 0,
                notSubmittedCount: 0,
                unmatchedCount: 0,
                conflictCount: 0,
            });
        }
        const entry = ledgerMap.get(sessionRoundId)!;
        if (recordDate) entry.dates.add(recordDate);
        if (icRow.jobField) entry.trades.add(icRow.jobField);
        if (isNotSubmitted) entry.notSubmittedCount += 1;
        else {
            entry.submittedCount += 1;
            if (matchStatus === 'unmatched') entry.unmatchedCount += 1;
            if (q2ValidationStatus === 'conflict') entry.conflictCount += 1;
        }
    }

    const roundLedgers: PsiInterchangeRoundLedger[] = Array.from(ledgerMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([sessionRoundId, info]) => ({
            sessionRoundId,
            dates: Array.from(info.dates).sort(),
            trades: Array.from(info.trades).sort((a, b) => a.localeCompare(b, 'ko')),
            submittedCount: info.submittedCount,
            notSubmittedCount: info.notSubmittedCount,
            unmatchedCount: info.unmatchedCount,
            conflictCount: info.conflictCount,
        }));

    return {
        schema: PSI_INTERCHANGE_SCHEMA,
        product: 'NEW-PSI',
        exportedAt,
        privacyMode: 'deidentified',
        siteLabel: options?.siteLabel || '현장 비식별 표준 패키지',
        roundNote: options?.roundNote,
        fieldDictionary: PSI_INTERCHANGE_FIELD_DICTIONARY,
        roundLedgers,
        records: outRecords,
    };
}

export function buildPsiInterchangeCsv(pkg: PsiInterchangePackage): string {
    const headers = PSI_INTERCHANGE_FIELD_DICTIONARY.map((f) => f.labelKo);
    const lines = [
        headers.map(escapeSpreadsheetCsvCell).join(','),
        ...pkg.records.map((row) =>
            PSI_INTERCHANGE_FIELD_DICTIONARY.map((f) => {
                const v = row[f.key];
                return escapeSpreadsheetCsvCell(Array.isArray(v) ? v.join('|') : (v ?? ''));
            }).join(','),
        ),
    ];
    return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function parsePsiInterchangePackage(text: string): PsiInterchangePackage {
    const parsed = JSON.parse(String(text || '').replace(/^\uFEFF/, '')) as Partial<PsiInterchangePackage>;
    if (parsed?.schema !== PSI_INTERCHANGE_SCHEMA || !Array.isArray(parsed.records)) {
        throw new Error('지원하지 않는 PSI 연동 표준 형식입니다. (psi-interchange/v1 필요)');
    }
    return parsed as PsiInterchangePackage;
}
