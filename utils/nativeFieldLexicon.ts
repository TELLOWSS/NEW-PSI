import type { WorkerRecord } from '../types';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';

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
    sourceDataset: 'stage4_native_enriched_17months (2,731 submitted sheets)',
    myanmarScriptSplit: { unicode: 40, latinMinority: 6 },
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
 * Priority resolution: native_verified override -> cross_audited default -> draft.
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
 * Import only filled `원어민 수정안(기입)` rows from `native_review_checklist_12lang.csv`,
 * validating each through `auditNativeText` before promoting it to `native_verified`.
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
