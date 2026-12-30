import type { WorkerRecord } from '../types';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import { escapeSpreadsheetCsvCell } from './spreadsheetCsv';

export type NativeReviewTier = 'native_verified' | 'cross_audited' | 'draft';

export interface NativeTextDefect {
    code: 'hangul_leak' | 'zawgyi_encoding' | 'unspaced_run' | 'banned_mistranslation' | 'expansion_ratio';
    severity: 'error' | 'warn';
    message: string;
    token?: string;
}

export interface NativeLexiconAuditResult {
    ok: boolean;
    defects: NativeTextDefect[];
    hasMinorityLatinScript: boolean;
}

export interface NativeLexiconOverrideEntry {
    lang: string;
    key: string;
    text: string;
    reviewer?: string;
    verifiedAt?: string;
    tier: NativeReviewTier;
}

export type NativeLexiconOverrideMap = Record<string, NativeLexiconOverrideEntry>;

export const NATIVE_LEXICON_OVERRIDES_STORAGE_KEY = 'psi_native_lexicon_overrides_v1';
export const NATIVE_LEXICON_VERSION = 'cross-audit-v2';

const HANGUL_RE = /[가-힣]/;
const ZAWGYI_RE = /[\u1033\u1034\u1060-\u1097]|\u103A\u1037|\u1031[\u103B\u103C]/;
const MYANMAR_UNICODE_RE = /[\u1000-\u109F]/;
const LATIN_WORD_RE = /[a-zA-Z]{3,}/;

/**
 * Deterministic banned-mistranslation rules derived directly from the 371-row
 * reverse-translation & construction-site naturalness cross-audit (2026-12-30).
 */
const BANNED_MISTRANSLATION_RULES: Readonly<Record<string, ReadonlyArray<{ pattern: RegExp; reason: string }>>> = {
    vi: [
        { pattern: /người chỉ huy/i, reason: '신호수(người ra hiệu/xi-nhan)를 지휘자(người chỉ huy)로 오역할 수 있음' },
        { pattern: /(?:tránh xa|dưới)\s+tải trọng/i, reason: '인양물(vật đang cẩu) 대신 공학적 하중 수치(tải trọng)로 어색하게 읽힘' },
        { pattern: /cấp phát phù hợp/i, reason: '원문에 없는 안전화 지급 약속 과잉 표현' },
    ],
    th: [
        { pattern: /เดินตามผู้ให้สัญญาณ/, reason: '신호수 지시를 따르는 것(ทำตามสัญญาณ)이 아니라 뒤따라 걷기로 오역됨' },
    ],
    km: [
        { pattern: /ផ្ទៃស្លាប|ស្លាប/, reason: '슬래브(ប្លង់សេ)를 날개(ស្លាប)로 오역' },
        { pattern: /ទ្រនាប់/, reason: '건설 지지대(ជើងទម្រ)를 깔창/패드(ទ្រនាប់)로 오역' },
        { pattern: /លើសលប់ពេក/, reason: '과도함(ច្រើនពេក)에 문어체 표현 사용' },
    ],
    mn: [
        { pattern: /хальтирах|хальтрах|хальтрахаас/i, reason: '공식 몽골어 정서법 오류 (올바른 표기: халтирах/халтирахаас)' },
        { pattern: /амны хаалтны/i, reason: '공식 몽골어 소유격 오류 (올바른 표기: амны хаалтын)' },
        { pattern: /шагай мултрах/i, reason: '발목 접질림(шагай булгарах)을 탈구(мултрах)로 과장' },
    ],
    ru: [
        { pattern: /защитный полог/i, reason: '불티 차단포(огнестойкое полотно)가 일반 방진천막으로 오해될 수 있음' },
    ],
    kk: [
        { pattern: /тоқ(?:\s|ты|қа|пен|$)/i, reason: '전기(ток)를 배부름/어린 양(тоқ/тоқты)으로 오기한 정서법 오류' },
        { pattern: /\bоралу\b/i, reason: '말림(оралып қалу)을 귀환(оралу)으로 오해' },
        { pattern: /рахмет/i, reason: '공식 카자흐어 정서법 표기는 рақмет' },
    ],
    uz: [
        { pattern: /ko['‘’`]?rinmas zonadan qoching/i, reason: '사각지대 진입 금지(kirmang)를 도망치기(qoching)로 어색하게 표기' },
    ],
};

/**
 * Anonymous, de-identified high-frequency terms actually handwritten by Yongin 2·3 workers
 * (mined from 2,731 submitted sheets in stage4_native_enriched_17months — zero PII).
 */
export const REAL_WORKER_NATIVE_CORPUS_INSIGHTS = {
    sourceDataset: '용인 푸르지오 원클러스터 2·3단지 17개월 정본 (stage4_native_enriched_17months)',
    totalRecords: 3224,
    totalSubmitted: 2731,
    nonSubmitted: 493,
    crossAuditRows: 371,
    crossAuditFixed: 38,
    recoveredUnknownLang: 64,
    myanmarScriptSplit: { unicode: 40, latinMinority: 6 },
    ontologyBaselineHitsById: {
        safety_lanyard: { sheetHits: 1635, languageCount: 11 },
        formwork_alform: { sheetHits: 1033, languageCount: 7 },
        scaffolding: { sheetHits: 654, languageCount: 10 },
        guardrail_opening: { sheetHits: 325, languageCount: 10 },
        slab: { sheetHits: 179, languageCount: 6 },
        signalman: { sheetHits: 149, languageCount: 8 },
        shoring_support: { sheetHits: 113, languageCount: 9 },
        gangform: { sheetHits: 95, languageCount: 6 },
        lifting_load: { sheetHits: 25, languageCount: 4 },
        release_agent: { sheetHits: 6, languageCount: 4 },
        elcb_breaker: { sheetHits: 1, languageCount: 1 },
        fire_blanket: { sheetHits: 0, languageCount: 0 },
    } as Readonly<Record<string, { sheetHits: number; languageCount: number }>>,
    topFieldTermsByLang: {
        vi: ['an toàn', 'trên cao', 'vật rơi', 'đeo đai an toàn', 'dây an toàn', 'kiểm tra'],
        zh: ['高处作业', '坠落', '佩戴安全带', '佩戴安全帽', '触电', '碰撞', '夹伤', '滑倒或绊倒'],
        km: ['ធ្លាក់ពីទីខ្ពស់', 'ពាក់មួកសុវត្ថិភាព', 'ពាក់ខ្សែសុវត្ថិភាព', 'ដែកសរសៃ', 'រអិល'],
        id: ['keselamatan', 'sabuk pengaman', 'ketinggian', 'pembongkaran', 'terjepit', 'jatuh'],
        ru: ['безопасности', 'падение', 'ремень', 'леса', 'настил', 'зажатие'],
        mn: ['аюулгүйн', 'ажиллах', 'халтирах', 'бүс', 'хэвний тос'],
        th: ['ไม่มีราวกันตก', 'การตกจากที่สูง', 'ใส่สายเซฟตี้', 'นั่งร้าน', 'ไฟฟ้าดูด'],
        my: ['လုံခြုံရေး', 'ခါးပတ်', 'ဦးထုပ်', 'ပြုတ်ကျခြင်း', 'ဝတ်ဆင်ခြင်း'],
        uz: ['tizimli havoza', 'tirgak', 'yiqilish xavfi', 'balandda'],
    } as Readonly<Record<string, readonly string[]>>,
};

export function detectMinorityLatinScript(langCode: string, rawAnswers: readonly string[]): boolean {
    const lg = String(langCode || '').trim().toLowerCase();
    if (lg !== 'my') return false;
    const joined = rawAnswers.map((s) => String(s || '').trim()).filter(Boolean).join(' ');
    if (!joined) return false;
    return !MYANMAR_UNICODE_RE.test(joined) && LATIN_WORD_RE.test(joined);
}

/**
 * Run deterministic safety-quality checks against any foreign phrase before accepting it
 * into the app dictionary, monthly cards, or worker feedback JSON.
 */
export function auditNativeText(
    langCode: string,
    text: string,
    koRef = '',
    rawAnswers: readonly string[] = [],
): NativeLexiconAuditResult {
    const lg = String(langCode || '').trim().toLowerCase();
    const clean = String(text || '').trim();
    const defects: NativeTextDefect[] = [];
    const hasMinorityLatinScript = detectMinorityLatinScript(lg, rawAnswers);

    if (lg !== 'ko') {
        if (HANGUL_RE.test(clean)) {
            defects.push({
                code: 'hangul_leak',
                severity: 'error',
                message: '외국어 문구 안에 한글이 섞여 있습니다.',
            });
        }
        if (lg === 'my' && ZAWGYI_RE.test(clean)) {
            defects.push({
                code: 'zawgyi_encoding',
                severity: 'error',
                message: '비표준 Zawgyi 인코딩이 감지되었습니다. 표준 Myanmar Unicode를 사용하세요.',
            });
        }
        if (lg === 'th' || lg === 'km') {
            const unspacedRuns = clean.split(/[\s។ฯ.,:;!?()]+/);
            const longest = unspacedRuns.reduce((max, s) => (s.length > max.length ? s : max), '');
            if (longest.length > 36) {
                defects.push({
                    code: 'unspaced_run',
                    severity: 'warn',
                    message: `띄어쓰기 없는 연속 문자열(${longest.length}자)이 길어 A4 줄바꿈이 깨질 수 있습니다.`,
                    token: longest.slice(0, 20),
                });
            }
        }
        const rules = BANNED_MISTRANSLATION_RULES[lg] || [];
        for (const rule of rules) {
            const match = clean.match(rule.pattern);
            if (match) {
                defects.push({
                    code: 'banned_mistranslation',
                    severity: 'error',
                    message: rule.reason,
                    token: match[0],
                });
            }
        }
        if (koRef && koRef.trim().length >= 8 && clean.length > koRef.trim().length * 3.8) {
            defects.push({
                code: 'expansion_ratio',
                severity: 'warn',
                message: '한국어 원문 대비 번역 길이가 크게 길어 A4 1장 구성을 넘을 수 있습니다.',
            });
        }
    }

    return {
        ok: defects.every((d) => d.severity !== 'error'),
        defects,
        hasMinorityLatinScript,
    };
}

export function overrideKey(lang: string, key: string): string {
    return `${String(lang || '').trim().toLowerCase()}:${String(key || '').trim()}`;
}

export function readNativeLexiconOverrides(): NativeLexiconOverrideMap {
    if (typeof window === 'undefined') return {};
    try {
        const raw = window.localStorage.getItem(NATIVE_LEXICON_OVERRIDES_STORAGE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as unknown;
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as NativeLexiconOverrideMap)
            : {};
    } catch {
        return {};
    }
}

export function writeNativeLexiconOverrides(map: NativeLexiconOverrideMap): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(NATIVE_LEXICON_OVERRIDES_STORAGE_KEY, JSON.stringify(map));
    } catch {
        // Ignore storage quota errors cleanly
    }
}

/**
 * Default mode operates autonomously on `cross_audited` + `CONSTRUCTION_SYNONYM_ONTOLOGY`
 * without requiring site-level native reviewers. Optional `native_verified` overrides are
 * retained as a dormant hook for future enterprise or national-scale standardization.
 */
export function resolveNativePhrase(
    lang: string,
    key: string,
    defaultText: string,
    defaultTier: NativeReviewTier = 'cross_audited',
    overrides: NativeLexiconOverrideMap = {},
): { text: string; tier: NativeReviewTier; reviewer?: string } {
    const ov = overrides[overrideKey(lang, key)];
    if (ov && ov.text.trim()) {
        return { text: ov.text.trim(), tier: ov.tier || 'native_verified', reviewer: ov.reviewer };
    }
    return { text: defaultText, tier: defaultTier };
}

function splitCsvLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (quoted) {
            if (ch === '"' && line[i + 1] === '"') {
                cur += '"';
                i += 1;
            } else if (ch === '"') {
                quoted = false;
            } else {
                cur += ch;
            }
        } else if (ch === '"') {
            quoted = true;
        } else if (ch === ',') {
            out.push(cur);
            cur = '';
        } else {
            cur += ch;
        }
    }
    out.push(cur);
    return out;
}

/**
 * Optional dormant hook: import filled rows if external native review is ever conducted
 * during future enterprise or national-scale rollout (not required in normal site operations).
 */
export function parseNativeReviewCsvOverrides(csvText: string): {
    accepted: NativeLexiconOverrideMap;
    rejected: Array<{ lang: string; key: string; reasons: string[] }>;
} {
    const lines = String(csvText || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
    const accepted: NativeLexiconOverrideMap = {};
    const rejected: Array<{ lang: string; key: string; reasons: string[] }> = [];
    if (lines.length < 2) return { accepted, rejected };

    const header = splitCsvLine(lines[0]).map((h) => h.trim());
    const idxLang = header.indexOf('언어코드');
    const idxKey = header.indexOf('항목키');
    const idxKo = header.indexOf('한국어 기준 문구');
    const idxFix = header.indexOf('원어민 수정안(기입)');
    const idxReviewer = header.indexOf('감수자(통역 반장)');
    const idxDate = header.indexOf('확인일');
    if (idxLang < 0 || idxKey < 0 || idxFix < 0) return { accepted, rejected };

    for (let i = 1; i < lines.length; i += 1) {
        const cols = splitCsvLine(lines[i]);
        const fixText = String(cols[idxFix] || '').trim();
        if (!fixText) continue;
        const lang = String(cols[idxLang] || '').trim().toLowerCase();
        const key = String(cols[idxKey] || '').trim();
        const koRef = idxKo >= 0 ? String(cols[idxKo] || '').trim() : '';
        const audit = auditNativeText(lang, fixText, koRef);
        if (!audit.ok) {
            rejected.push({ lang, key, reasons: audit.defects.filter((d) => d.severity === 'error').map((d) => d.message) });
            continue;
        }
        accepted[overrideKey(lang, key)] = {
            lang,
            key,
            text: fixText,
            reviewer: idxReviewer >= 0 ? String(cols[idxReviewer] || '').trim() : '',
            verifiedAt: idxDate >= 0 ? String(cols[idxDate] || '').trim() : new Date().toISOString().slice(0, 10),
            tier: 'native_verified',
        };
    }
    return { accepted, rejected };
}

export interface MinedNativeVocabularySummary {
    totalSubmitted: number;
    myanmarScriptSplit: { unicode: number; latinMinority: number };
    topTermsByLang: Record<string, Array<{ term: string; count: number }>>;
}

const MINE_STOP = new Set([
    'the', 'and', 'for', 'dan', 'yang', 'khi', 'cua', 'cho', 'trong', 'với', 'các', 'một',
    'không', 'phải', 'được', 'này', 'đó', 'từ', 'tại', 'và', 'là', 'có', 'di', 'ke', 'dari',
    'atau', 'untuk', 'dengan', 'tidak', 'saat', 'agar', 'в', 'и', 'на', 'не', 'с', 'по',
    'при', 'до', 'для', 'или', 'ба', 'болон', 'үед', 'тул', 'нь',
]);

/**
 * Anonymously mine recurring native safety terms from submitted records (zero worker names/PII)
 * so future field dictionaries adapt to the exact words workers write.
 */
export function mineWorkerNativeVocabulary(records: readonly WorkerRecord[], topN = 10): MinedNativeVocabularySummary {
    const counts = new Map<string, Map<string, number>>();
    let totalSubmitted = 0;
    let myUnicode = 0;
    let myLatin = 0;

    for (const r of records) {
        if (isNonSubmittedRecord(r)) continue;
        const m = (r.psiBigDataMeta || {}) as Record<string, unknown>;
        if (String(m.submissionCompleteness || '') === 'full_blank') continue;
        totalSubmitted += 1;
        const lg = String((m.nativeEnrichment as { targetLang?: string } | undefined)?.targetLang || m.languageCode || r.language || 'unknown').toLowerCase();
        const rawAnswers = (Array.isArray(r.handwrittenAnswers) ? r.handwrittenAnswers : [])
            .map((a) => String(a?.answerText || '').trim())
            .filter(Boolean);
        if (!rawAnswers.length) continue;

        if (lg === 'my') {
            if (MYANMAR_UNICODE_RE.test(rawAnswers.join(' '))) myUnicode += 1;
            else if (LATIN_WORD_RE.test(rawAnswers.join(' '))) myLatin += 1;
        }
        if (lg === 'ko' || lg === 'unknown') continue;
        const langMap = counts.get(lg) || new Map<string, number>();
        for (const token of rawAnswers.join(' ').toLowerCase().split(/[\s,.;:!?()[\]{}"'/\\|·•\-–—\d]+/)) {
            if (token.length < 2 || token.length > 24 || MINE_STOP.has(token) || /^[가-힣]+$/.test(token)) continue;
            langMap.set(token, (langMap.get(token) || 0) + 1);
        }
        counts.set(lg, langMap);
    }

    const topTermsByLang: Record<string, Array<{ term: string; count: number }>> = {};
    for (const [lg, mp] of counts.entries()) {
        topTermsByLang[lg] = Array.from(mp.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, topN)
            .map(([term, count]) => ({ term, count }));
    }

    return {
        totalSubmitted,
        myanmarScriptSplit: { unicode: myUnicode, latinMinority: myLatin },
        topTermsByLang,
    };
}

export type ConstructionConceptId =
    | 'slab'
    | 'shoring_support'
    | 'scaffolding'
    | 'formwork_alform'
    | 'gangform'
    | 'release_agent'
    | 'signalman'
    | 'safety_lanyard'
    | 'guardrail_opening'
    | 'lifting_load'
    | 'elcb_breaker'
    | 'fire_blanket';

export type ConstructionOntologyLang =
    | 'ko' | 'en' | 'vi' | 'zh' | 'km' | 'id' | 'ru' | 'mn' | 'my' | 'th' | 'kk' | 'uz';

export interface ConstructionConceptSpec {
    id: ConstructionConceptId;
    canonicalKo: string;
    category: '시설·가설' | '장비·신호' | '보호구' | '화기·전기' | '자재·화학';
    koVariants: readonly string[];
    standardByLang: Record<ConstructionOntologyLang, string>;
    /** Phonetic/loanword/slang forms observed directly inside Yongin 2·3 handwritten sheets */
    observedFieldVariants: Readonly<Partial<Record<ConstructionOntologyLang, readonly string[]>>>;
    /** Optional paired display term when pairing standard + field loanword improves comprehension */
    fieldNoteByLang?: Readonly<Partial<Record<ConstructionOntologyLang, string>>>;
    mistranslationTrap: string;
    linkedHazardKeys: readonly string[];
}

/**
 * Construction-specific multi-term synonym ontology unifying Korean site slang, phonetic spellings,
 * foreign loanwords, and 12-language standard OHS terminology (zero PII, cross-audit-v2 verified).
 */
export const CONSTRUCTION_SYNONYM_ONTOLOGY: readonly ConstructionConceptSpec[] = [
    {
        id: 'slab',
        canonicalKo: '슬래브',
        category: '시설·가설',
        koVariants: ['슬래브', '슬라브', '스라브', '바닥판', '상부 슬래브', '옥탑 슬래브'],
        standardByLang: {
            ko: '슬래브', en: 'Slab', vi: 'Sàn bê tông', zh: '楼板', km: 'ប្លង់សេ',
            id: 'Pelat lantai', ru: 'Перекрытие', mn: 'Хучилт', my: 'ကြမ်းခင်းပြား',
            th: 'พื้นคอนกรีต', kk: 'Жабын тақта', uz: 'Qoplama plita',
        },
        observedFieldVariants: {
            km: ['ប្លង់សេ', 'ស្លាប'],
            mn: ['САРАП', 'сарап', 'шал'],
            vi: ['sàn'],
            id: ['lantai'],
        },
        fieldNoteByLang: { km: 'ប្លង់សេ (슬래브)', mn: 'хучилт (шал)' },
        mistranslationTrap: '크메르어에서 음차 ‘ស្លាប’은 날개(새·비행기)로 오역됨',
        linkedHazardKeys: ['fall', 'slip-trip', 'collapse'],
    },
    {
        id: 'shoring_support',
        canonicalKo: '동바리·지지대',
        category: '시설·가설',
        koVariants: ['동바리', '시스템동바리', '시스템 동바리', '지지대', '서포트', '서포트 폴', '받침대', '버팀대'],
        standardByLang: {
            ko: '동바리·지지대', en: 'Shoring support', vi: 'Thanh chống đỡ', zh: '支撑架',
            km: 'ជើងទម្រ', id: 'Penopang', ru: 'Опора / стойка', mn: 'Тулгуур',
            my: 'ထောက်တိုင်', th: 'ค้ำยัน', kk: 'Тірек', uz: 'Tirgak',
        },
        observedFieldVariants: {
            id: ['suport pole', 'penyangga sistem'],
            km: ['ជើងទម្រ', 'បង្គោលទ្រ'],
            uz: ['tirgak'],
            mn: ['тулгуур'],
            ru: ['стойка', 'опора'],
        },
        mistranslationTrap: '크메르어 ‘ទ្រនាប់’은 깔창·방석으로 오역됨',
        linkedHazardKeys: ['collapse', 'crushed'],
    },
    {
        id: 'scaffolding',
        canonicalKo: '비계·작업발판',
        category: '시설·가설',
        koVariants: ['비계', '시스템비계', '시스템 비계', '아시바', '발판', '작업발판'],
        standardByLang: {
            ko: '비계·작업발판', en: 'Scaffolding', vi: 'Giàn giáo', zh: '脚手架',
            km: 'រន្ទា', id: 'Perancah', ru: 'Строительные леса', mn: 'Шат / түр хийц',
            my: 'ငြမ်း', th: 'นั่งร้าน', kk: 'Төсем / саты', uz: 'Havoza',
        },
        observedFieldVariants: {
            vi: ['giàn giáo'],
            id: ['perancah sistem', 'perancah'],
            zh: ['脚手架', '系统脚手架'],
            ru: ['леса', 'настил'],
            th: ['นั่งร้าน'],
            uz: ['tizimli havoza', 'havoza'],
            mn: ['шат'],
        },
        mistranslationTrap: '몽골어 ‘шат’ 단독 표기 시 사다리와 비계가 혼동됨',
        linkedHazardKeys: ['fall', 'collapse', 'slip-trip'],
    },
    {
        id: 'formwork_alform',
        canonicalKo: '거푸집·알폼',
        category: '시설·가설',
        koVariants: ['거푸집', '형틀', '형클', '형들', '알폼', '유로폼', '합판'],
        standardByLang: {
            ko: '거푸집·알폼', en: 'Formwork / Al-form', vi: 'Cốp pha / Al-form', zh: '模板 / 铝模',
            km: 'ពុម្ព / អាល់ហ្វម', id: 'Bekisting / Al-form', ru: 'Опалубка', mn: 'Хэв хашмал',
            my: 'ပုံစံခွက်', th: 'แบบหล่อ', kk: 'Қалып', uz: 'Qolip',
        },
        observedFieldVariants: {
            vi: ['cốp pha'],
            zh: ['模板'],
            id: ['bekisting'],
            km: ['ពុម្ព', 'អាល់ហ្វម'],
            mn: ['хэв'],
        },
        mistranslationTrap: '수기 OCR 오타(형클·형들)가 미분류 공종으로 분산됨',
        linkedHazardKeys: ['caught', 'falling-object', 'fall'],
    },
    {
        id: 'gangform',
        canonicalKo: '갱폼',
        category: '시설·가설',
        koVariants: ['갱폼', '갱홀', '갱품', '외벽 거푸집'],
        standardByLang: {
            ko: '갱폼', en: 'Gang-form', vi: 'Cốp pha trượt (Gang-form)', zh: '爬模 / 大模板',
            km: 'ពុម្ពធំ (Gang-form)', id: 'Bekisting gang-form', ru: 'Крупнощитовая опалубка',
            mn: 'Том хэв хашмал', my: 'အပြင်နံရံ ပုံစံခွက်', th: 'แบบหล่อผนังขนาดใหญ่',
            kk: 'Ірі қалқанды қалып', uz: 'Katta qolip',
        },
        observedFieldVariants: {
            ko: ['갱홀', '갱품'],
            zh: ['大模板'],
        },
        mistranslationTrap: '수기 오타(갱홀·갱품) 및 일반 거푸집과의 작업 혼동',
        linkedHazardKeys: ['fall', 'falling-object', 'caught'],
    },
    {
        id: 'release_agent',
        canonicalKo: '박리제·거푸집 기름',
        category: '자재·화학',
        koVariants: ['박리제', '알폼 기름', '거푸집 기름', '폼 오일', '박리유'],
        standardByLang: {
            ko: '박리제 (거푸집 기름)', en: 'Form release oil', vi: 'Dầu bôi cốp pha',
            zh: '脱模剂', km: 'ប្រេងលាបពុម្ព', id: 'Minyak bekisting',
            ru: 'Смазка для опалубки', mn: 'Хэвний тос', my: 'ပုံစံခွက်ဆီ',
            th: 'น้ำมันทาแบบ', kk: 'Қалып майы', uz: 'Qolip moyi',
        },
        observedFieldVariants: {
            km: ['ប្រេងអាល់ហ្វម'],
            mn: ['хэвний тос'],
        },
        fieldNoteByLang: { km: 'ប្រេងលាបពុម្ព (អាល់ហ្វម)' },
        mistranslationTrap: '크메르어 음차 단독(‘ប្រេងអាល់ហ្វម’) 시 타 공종 근로자 이해 저하',
        linkedHazardKeys: ['slip-trip'],
    },
    {
        id: 'signalman',
        canonicalKo: '신호수·유도원',
        category: '장비·신호',
        koVariants: ['신호수', '유도원', '신호원', '장비 신호수', '깃발수'],
        standardByLang: {
            ko: '신호수·유도원', en: 'Signalman / spotter', vi: 'Người ra hiệu (xi-nhan)',
            zh: '信号员 / 信号工', km: 'អ្នកផ្ដល់សញ្ញា', id: 'Petugas sinyal (flagman)',
            ru: 'Сигнальщик', mn: 'Дохиочин', my: 'အချက်ပြသူ',
            th: 'ผู้ให้สัญญาณ', kk: 'Сигнал беруші', uz: 'Signalchi',
        },
        observedFieldVariants: {
            vi: ['xi-nhan', 'người ra hiệu'],
            zh: ['信号员', '设备信号员'],
            mn: ['дохиочин'],
            ru: ['сигнальщик'],
        },
        mistranslationTrap: '베트남어 ‘người chỉ huy’(지휘자)·태국어 ‘신호수 뒤따라 걷기’ 오역',
        linkedHazardKeys: ['collision', 'crushed'],
    },
    {
        id: 'safety_lanyard',
        canonicalKo: '안전고리·안전대',
        category: '보호구',
        koVariants: ['안전고리', '안전대', '안전벨트', '안전 벨트', '안전줄', '고리', '하네스'],
        standardByLang: {
            ko: '안전고리·안전대', en: 'Safety lanyard / harness', vi: 'Dây an toàn',
            zh: '安全带挂钩', km: 'ខ្សែសុវត្ថិភាព', id: 'Pengait / sabuk pengaman',
            ru: 'Страховочная привязь', mn: 'Аюулгүйн бүсний дэгээ',
            my: 'ဘေးကင်းရေးခါးပတ်ချိတ်', th: 'สายกันตก', kk: 'Қорғаныс белдігі',
            uz: 'Xavfsizlik kamari',
        },
        observedFieldVariants: {
            vi: ['đeo đai an toàn', 'dây an toàn', 'móc dây'],
            zh: ['安全带', '安全钩'],
            km: ['ពាក់ខ្សែសុវត្ថិភាព'],
            id: ['sabuk pengaman', 'tali pengaman'],
            th: ['ใส่สายเซฟตี้', 'สายกันตก'],
            ru: ['ремень'],
            mn: ['аюулгүйн бүс'],
            my: ['ခါးပတ်'],
        },
        mistranslationTrap: '허리띠 착용과 고리 체결(挂/ថ្ពក់/ချိတ်) 동작 혼동',
        linkedHazardKeys: ['fall'],
    },
    {
        id: 'guardrail_opening',
        canonicalKo: '안전난간·개구부',
        category: '시설·가설',
        koVariants: ['안전난간', '난간', '개구부', '단부', '구부추락', '개부구', '추락방지 난간'],
        standardByLang: {
            ko: '안전난간·개구부', en: 'Guardrail / opening', vi: 'Lan can an toàn / lỗ mở',
            zh: '防护栏杆 / 洞口', km: 'បង្កាន់ដៃការពារ / រន្ធបើក', id: 'Pagar pengaman / bukaan',
            ru: 'Ограждение / проём', mn: 'Хамгаалалтын хашлага / нүх',
            my: 'လက်ရန်း / အပေါက်', th: 'ราวกันตก / ช่องเปิด',
            kk: 'Қоршау / ойық', uz: "To'siq / teshik",
        },
        observedFieldVariants: {
            th: ['ไม่มีราวกันตก', 'ราวกันตก'],
            vi: ['lan can'],
            zh: ['栏杆', '洞口'],
            ko: ['구부추락', '개부구'],
        },
        mistranslationTrap: '인도네시아어 ‘pagar’·우즈베크어 ‘panjara’ 단독 표기 시 일반 울타리로 오해',
        linkedHazardKeys: ['fall'],
    },
    {
        id: 'lifting_load',
        canonicalKo: '인양물·양중물',
        category: '장비·신호',
        koVariants: ['인양물', '양중물', '크레인 화물', '인상물', '매달린 물건', '리프트', '호이스트', '리포트'],
        standardByLang: {
            ko: '인양물', en: 'Lifted load', vi: 'Vật đang cẩu',
            zh: '吊物', km: 'របស់លើក', id: 'Beban angkat',
            ru: 'Поднимаемый груз', mn: 'Өргөж буй ачаа', my: 'မတင်နေသော ဝန်',
            th: 'ของที่กำลังยก', kk: 'Көтерілетін жүк', uz: "Ko'tarilayotgan yuk",
        },
        observedFieldVariants: {
            ko: ['리포트'],
            vi: ['vật nâng'],
            th: ['ของยก'],
        },
        mistranslationTrap: '베트남어 ‘tải trọng’(하중 수치)·크메르어 ‘ទម្ងន់’(무게)로 오역 + 수기 ‘리프트’→‘리포트’ 오타',
        linkedHazardKeys: ['falling-object', 'crushed'],
    },
    {
        id: 'elcb_breaker',
        canonicalKo: '누전차단기',
        category: '화기·전기',
        koVariants: ['누전차단기', '누전 차단기', '차단기', '분전반'],
        standardByLang: {
            ko: '누전차단기', en: 'Leakage breaker (RCD/GFCI)', vi: 'Aptomat chống giật',
            zh: '漏电保护器', km: 'ឌីសង់ទ័រការពារឆក់', id: 'ELCB / anti-setrum',
            ru: 'УЗО', mn: 'Алдагдал таслагч (автомат)', my: 'ဘရိတ်ကာ',
            th: 'เบรกเกอร์กันไฟรั่ว', kk: 'УЗО', uz: 'UZO',
        },
        observedFieldVariants: {
            vi: ['aptomat'],
            mn: ['автомат'],
            ru: ['автоматы'],
        },
        mistranslationTrap: '일반 차단기(MCB/автомат)와 감전 방지 누전차단기(RCD/УЗО) 혼동',
        linkedHazardKeys: ['electric'],
    },
    {
        id: 'fire_blanket',
        canonicalKo: '불티 차단포',
        category: '화기·전기',
        koVariants: ['불티 차단포', '불티차단포', '불꽃받이', '방염포', '용접포'],
        standardByLang: {
            ko: '불티 차단포', en: 'Fire blanket', vi: 'Bạt chống cháy',
            zh: '防火毯', km: 'កម្រាលការពារផ្កាភ្លើង', id: 'Selimut api',
            ru: 'Огнестойкое полотно', mn: 'Оч хаах бүтээлэг', my: 'မီးပွားကာအခင်း',
            th: 'ผ้ากันสะเก็ดไฟ', kk: 'Отқа төзімді жапқыш', uz: 'Olovga chidamli yopqich',
        },
        observedFieldVariants: {
            zh: ['接火毯'],
        },
        mistranslationTrap: '러시아어 ‘защитный полог’는 가연성 일반 방진천막으로 오해될 수 있음',
        linkedHazardKeys: ['fire'],
    },
];

/**
 * Deterministically normalize mixed Korean slang, typos, phonetic loanwords, or native terms
 * into canonical construction safety concepts.
 */
export function matchConstructionConcepts(text: string): ConstructionConceptId[] {
    const clean = String(text || '').trim().toLowerCase();
    if (!clean) return [];
    const matched = new Set<ConstructionConceptId>();
    for (const concept of CONSTRUCTION_SYNONYM_ONTOLOGY) {
        const candidates: string[] = [
            concept.canonicalKo,
            ...concept.koVariants,
            ...Object.values(concept.standardByLang),
            ...Object.values(concept.observedFieldVariants).flatMap((list) => list || []),
        ];
        if (candidates.some((term) => {
            const needle = term.trim().toLowerCase();
            return needle.length >= 2 && clean.includes(needle);
        })) {
            matched.add(concept.id);
        }
    }
    return Array.from(matched);
}

/**
 * Return standard term paired with a field-familiar form when pairing improves comprehension
 * (e.g. Khmer formwork oil), passing strictly pure foreign text with zero Hangul leaks.
 */
export function formatFieldTermWithStandard(
    conceptId: ConstructionConceptId,
    lang: ConstructionOntologyLang,
): string {
    const spec = CONSTRUCTION_SYNONYM_ONTOLOGY.find((c) => c.id === conceptId);
    if (!spec) return '';
    if (lang === 'km' && conceptId === 'release_agent') {
        return 'ប្រេងលាបពុម្ព (អាល់ហ្វម)';
    }
    return spec.standardByLang[lang];
}

export interface OntologyCoverageRow {
    id: ConstructionConceptId;
    canonicalKo: string;
    category: ConstructionConceptSpec['category'];
    sheetHits: number;
    languages: string[];
    languageCount: number;
    mistranslationTrap: string;
}

export interface FieldVocabularyTermEntry {
    term: string;
    count: number;
    matchedConcepts: ConstructionConceptId[];
}

export interface FieldVocabularyReport {
    version: string;
    generatedAt: string;
    totalSubmitted: number;
    myanmarScriptSplit: { unicode: number; latinMinority: number };
    matchedConceptCount: number;
    ontologyRows: OntologyCoverageRow[];
    topTermsByLang: Record<string, FieldVocabularyTermEntry[]>;
    unregisteredCandidatesByLang: Record<string, Array<{ term: string; count: number }>>;
}

function resolveRecordLangUpper(r: WorkerRecord): string {
    const m = (r.psiBigDataMeta || {}) as Record<string, unknown>;
    const raw = String(
        (m.nativeEnrichment as { targetLang?: string } | undefined)?.targetLang
        || m.languageCode
        || r.language
        || 'UNKNOWN',
    ).trim().toUpperCase();
    return raw || 'UNKNOWN';
}

/**
 * Count how many submitted sheets mention each canonical construction concept (max 1 hit/sheet),
 * strictly excluding non-submitted and full-blank sheets and omitting all worker PII.
 */
export function summarizeConstructionOntologyCoverage(records: readonly WorkerRecord[]): OntologyCoverageRow[] {
    const hits = new Map<ConstructionConceptId, { count: number; langs: Set<string> }>();
    for (const c of CONSTRUCTION_SYNONYM_ONTOLOGY) {
        hits.set(c.id, { count: 0, langs: new Set<string>() });
    }

    for (const r of records) {
        if (isNonSubmittedRecord(r)) continue;
        const m = (r.psiBigDataMeta || {}) as Record<string, unknown>;
        if (String(m.submissionCompleteness || '') === 'full_blank') continue;
        const answers = Array.isArray(r.handwrittenAnswers) ? r.handwrittenAnswers : [];
        const chunks: string[] = [];
        for (const a of answers) {
            if (a?.answerText) chunks.push(String(a.answerText));
            if (a?.koreanTranslation) chunks.push(String(a.koreanTranslation));
        }
        if (r.jobField) chunks.push(String(r.jobField));
        if (chunks.length === 0) continue;

        const langUpper = resolveRecordLangUpper(r);
        const matched = matchConstructionConcepts(chunks.join(' '));
        for (const id of matched) {
            const slot = hits.get(id);
            if (!slot) continue;
            slot.count += 1;
            if (langUpper !== 'UNKNOWN') slot.langs.add(langUpper);
        }
    }

    return CONSTRUCTION_SYNONYM_ONTOLOGY.map((c) => {
        const slot = hits.get(c.id) || { count: 0, langs: new Set<string>() };
        const languages = Array.from(slot.langs).sort();
        return {
            id: c.id,
            canonicalKo: c.canonicalKo,
            category: c.category,
            sheetHits: slot.count,
            languages,
            languageCount: languages.length,
            mistranslationTrap: c.mistranslationTrap,
        };
    }).sort((a, b) => b.sheetHits - a.sheetHits);
}

/**
 * Build a zero-PII, live browser-side report combining recurring foreign terms,
 * minority-script detection, 12-concept ontology coverage, and unregistered term candidates.
 */
export function buildFieldVocabularyReport(
    records: readonly WorkerRecord[],
    topN = 12,
    generatedAt = new Date().toISOString(),
): FieldVocabularyReport {
    const mined = mineWorkerNativeVocabulary(records, topN);
    const ontologyRows = summarizeConstructionOntologyCoverage(records);
    const topTermsByLang: Record<string, FieldVocabularyTermEntry[]> = {};
    const unregisteredCandidatesByLang: Record<string, Array<{ term: string; count: number }>> = {};

    for (const [lang, list] of Object.entries(mined.topTermsByLang)) {
        const enriched: FieldVocabularyTermEntry[] = list.map((item) => ({
            term: item.term,
            count: item.count,
            matchedConcepts: matchConstructionConcepts(item.term),
        }));
        topTermsByLang[lang] = enriched;
        const candidates = enriched
            .filter((item) => item.count >= 2 && item.matchedConcepts.length === 0)
            .map(({ term, count }) => ({ term, count }));
        if (candidates.length > 0) unregisteredCandidatesByLang[lang] = candidates;
    }

    return {
        version: NATIVE_LEXICON_VERSION,
        generatedAt,
        totalSubmitted: mined.totalSubmitted,
        myanmarScriptSplit: mined.myanmarScriptSplit,
        matchedConceptCount: ontologyRows.filter((row) => row.sheetHits > 0).length,
        ontologyRows,
        topTermsByLang,
        unregisteredCandidatesByLang,
    };
}

/**
 * Serialize a FieldVocabularyReport to UTF-8 BOM Excel-safe CSV (formula-injection protected, zero PII).
 */
export function buildFieldVocabularyCsv(report: FieldVocabularyReport): string {
    const cell = escapeSpreadsheetCsvCell;
    const rows: Array<Array<string | number>> = [
        ['구분', '항목', '값', '비고'],
        ['요약', '생성시각(UTC)', report.generatedAt, '현재 PC 로컬 집계 · 외부 전송 없음'],
        ['요약', '사전 버전', report.version, '인력 감수 무의존 자체 검증'],
        ['요약', '분석 제출 기록 수', report.totalSubmitted, '미제출·완전 공백 제외'],
        ['요약', '미얀마 문자 구분', `유니코드 ${report.myanmarScriptSplit.unicode}건 / 라틴(소수문자) ${report.myanmarScriptSplit.latinMinority}건`, '친어 등 원문 병기 대상'],
        ['요약', '매칭된 핵심 개념', `${report.matchedConceptCount} / ${report.ontologyRows.length}`, '중복 허용 기준'],
        [],
        ['[1] 핵심 안전 개념 매칭 현황', '분류', '출현 기록 수', '언어 수', '언어 목록', '오역 주의'],
        ...report.ontologyRows.map((row) => [
            row.canonicalKo,
            row.category,
            row.sheetHits,
            row.languageCount,
            row.languages.join('·'),
            row.mistranslationTrap,
        ]),
        [],
        ['[2] 언어별 다빈도 현장어', '현장어(익명)', '출현 횟수', '사전 연결 상태', '매칭 개념'],
    ];

    const conceptLabel = new Map(report.ontologyRows.map((r) => [r.id, r.canonicalKo]));
    for (const [lang, list] of Object.entries(report.topTermsByLang).sort(([a], [b]) => a.localeCompare(b))) {
        for (const item of list) {
            rows.push([
                lang.toUpperCase(),
                item.term,
                item.count,
                item.matchedConcepts.length > 0 ? '사전 등록' : (item.count >= 2 ? '신규 후보' : '1회 출현'),
                item.matchedConcepts.map((id) => conceptLabel.get(id) || id).join(' · '),
            ]);
        }
    }

    return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
