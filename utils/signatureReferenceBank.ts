export interface SignatureReferenceEntry {
    id: string;
    workerName: string;
    normalizedName: string;
    standardTrade: string;
    rawFolder: string;
    nameFile?: File;
    sigFile?: File;
    nameDataUri?: string;
    sigDataUri?: string;
}

export interface SignatureBankIndex {
    sourceLabel: string;
    entries: SignatureReferenceEntry[];
    byNormalizedName: Record<string, SignatureReferenceEntry[]>;
    totalWorkers: number;
    pairCompleteCount: number;
}

export interface SignatureCandidateMatch {
    entry: SignatureReferenceEntry;
    score: number;
    reasonTags: string[];
    isAssignedMatch: boolean;
    isNotSubmittedCandidate: boolean;
}

export interface SignatureCandidateQuery {
    currentName?: string;
    rawName?: string;
    trade?: string;
    notSubmittedNames?: ReadonlySet<string>;
    notSubmittedTradesByName?: Readonly<Record<string, string>>;
    searchText?: string;
    limit?: number;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp)$/i;
const IGNORE_SEGMENT_RE = /^S30C-/i;
const IGNORE_FILE_RE = /^(S30C-|명함_|다운로드)/i;

const CHOSUNG = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
const JUNGSUNG = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
const JONGSUNG = ['','ㄱ','ㄲ','ㄳ','ㄴ','ㄵ','ㄶ','ㄷ','ㄹ','ㄺ','ㄻ','ㄼ','ㄽ','ㄾ','ㄿ','ㅀ','ㅁ','ㅂ','ㅄ','ㅅ','ㅆ','ㅇ','ㅈ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

export function normalizeSignatureWorkerName(name: string): string {
    return String(name || '')
        .normalize('NFC')
        .replace(/\s+/g, '')
        .replace(/[()[\]{}·._-]/g, '')
        .toLowerCase();
}

export function normalizeSignatureFolderToTrade(folderPath: string): string {
    const segs = String(folderPath || '').split(/[\\/]+/).filter(Boolean);
    const matched = segs.find((seg) => {
        const clean = seg.replace(/\s+/g, '').toLowerCase();
        return (
            clean.includes('형틀') ||
            clean.includes('철근') ||
            clean.includes('알폼') ||
            clean.includes('갱폼') ||
            clean.includes('시스템') ||
            clean.includes('바닥미장') ||
            clean.includes('해체') ||
            clean.includes('정리') ||
            clean.includes('콘비') ||
            clean.includes('콘크리트') ||
            clean.includes('비계') ||
            clean.includes('할석') ||
            clean.includes('견출') ||
            clean.includes('미장') ||
            clean.includes('인력') ||
            clean.includes('망치건설') ||
            clean.includes('직영') ||
            clean.includes('유도원') ||
            clean.includes('장비') ||
            clean.includes('동계보양') ||
            clean.includes('단열데크') ||
            clean.includes('차양막') ||
            clean.includes('신호수') ||
            clean.includes('휘강관리') ||
            clean.includes('관리')
        );
    }) || segs[0] || '';
    const clean = matched.replace(/\s+/g, '').toLowerCase();
    if (!clean) return '미확인';
    if (clean.includes('형틀')) return '형틀';
    if (clean.includes('철근')) return '철근';
    if (clean.includes('알폼')) return '알폼';
    if (clean.includes('갱폼')) return '갱폼';
    if (clean.includes('시스템')) return '시스템';
    if (clean.includes('바닥미장')) return '바닥미장';
    if (clean.includes('해체') || clean.includes('정리')) return '해체정리';
    if (clean.includes('콘비') || clean.includes('콘크리트') || clean.includes('비계')) return '콘크리트비계';
    if (clean.includes('할석') || clean.includes('견출') || clean.includes('미장')) return '할석미장견출';
    if (clean.includes('인력') || clean.includes('망치건설')) return '용역';
    if (
        clean.includes('직영') ||
        clean.includes('유도원') ||
        clean.includes('장비') ||
        clean.includes('동계보양') ||
        clean.includes('단열데크') ||
        clean.includes('차양막') ||
        clean.includes('신호수')
    ) {
        return '직영';
    }
    if (clean.includes('휘강관리') || clean.includes('관리')) return '관리';
    return matched || '미확인';
}

function toJamo(input: string): string {
    let out = '';
    for (const ch of String(input || '').normalize('NFC')) {
        const code = ch.charCodeAt(0);
        if (code >= 0xac00 && code <= 0xd7a3) {
            const s = code - 0xac00;
            out += CHOSUNG[Math.floor(s / 588)] + JUNGSUNG[Math.floor((s % 588) / 28)] + JONGSUNG[s % 28];
        } else if (!/\s/.test(ch)) {
            out += ch.toLowerCase();
        }
    }
    return out;
}

function levenshtein(a: string, b: string): number {
    const m = a.length;
    const n = b.length;
    if (!m) return n;
    if (!n) return m;
    const dp = new Array<number>(n + 1);
    for (let j = 0; j <= n; j += 1) dp[j] = j;
    for (let i = 1; i <= m; i += 1) {
        let prev = dp[0];
        dp[0] = i;
        for (let j = 1; j <= n; j += 1) {
            const tmp = dp[j];
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
            prev = tmp;
        }
    }
    return dp[n];
}

function jamoSimilarity(a: string, b: string): number {
    const ja = toJamo(a);
    const jb = toJamo(b);
    if (!ja || !jb) return 0;
    return 1 - levenshtein(ja, jb) / Math.max(ja.length, jb.length);
}

function buildIndex(entries: SignatureReferenceEntry[], sourceLabel: string): SignatureBankIndex {
    const sorted = [...entries].sort((a, b) =>
        a.standardTrade.localeCompare(b.standardTrade, 'ko') ||
        a.workerName.localeCompare(b.workerName, 'ko') ||
        a.rawFolder.localeCompare(b.rawFolder, 'ko'),
    );
    const byNormalizedName: Record<string, SignatureReferenceEntry[]> = {};
    let pairCompleteCount = 0;
    for (const entry of sorted) {
        if (!byNormalizedName[entry.normalizedName]) byNormalizedName[entry.normalizedName] = [];
        byNormalizedName[entry.normalizedName].push(entry);
        const hasName = Boolean(entry.nameFile || entry.nameDataUri);
        const hasSig = Boolean(entry.sigFile || entry.sigDataUri);
        if (hasName && hasSig) pairCompleteCount += 1;
    }
    return {
        sourceLabel,
        entries: sorted,
        byNormalizedName,
        totalWorkers: sorted.length,
        pairCompleteCount,
    };
}

/**
 * Parses a folder-picked list of reference signature files (`{실명}_1.png`, `{실명}_2.png`).
 * Strictly local in browser memory using lazy File handles (no upfront base64 reading).
 */
export function parseSignatureBankFiles(
    files: readonly File[],
    label = '로컬 서명 기준 폴더',
): SignatureBankIndex {
    const byKey = new Map<string, SignatureReferenceEntry>();
    for (const file of files) {
        const relPath = (file.webkitRelativePath || file.name || '').replace(/\\/g, '/');
        const parts = relPath.split('/').filter(Boolean);
        const fileName = parts[parts.length - 1] || file.name;
        if (!IMAGE_EXT_RE.test(fileName)) continue;
        if (IGNORE_FILE_RE.test(fileName)) continue;
        if (parts.slice(0, -1).some((seg) => IGNORE_SEGMENT_RE.test(seg))) continue;

        const baseNoExt = fileName.replace(IMAGE_EXT_RE, '').normalize('NFC');
        const match = baseNoExt.match(/^(.+?)_([12])$/);
        if (!match) continue;
        const workerName = match[1].trim();
        const slot = match[2];
        if (!workerName || IGNORE_FILE_RE.test(workerName)) continue;

        // Drop top-level picked folder wrapper (e.g. "1.명함 및 서명/철근/노티엔광_1.png" -> "철근").
        const dirParts = parts.slice(0, -1);
        const effectiveDirParts = dirParts.length >= 2 && /명함|서명|signature/i.test(dirParts[0])
            ? dirParts.slice(1)
            : dirParts;
        const rawFolder = effectiveDirParts.join('/');
        const standardTrade = normalizeSignatureFolderToTrade(rawFolder);
        const normalizedName = normalizeSignatureWorkerName(workerName);
        if (!normalizedName) continue;
        const key = `${rawFolder}::${normalizedName}`;

        if (!byKey.has(key)) {
            byKey.set(key, {
                id: key,
                workerName,
                normalizedName,
                standardTrade,
                rawFolder,
            });
        }
        const entry = byKey.get(key)!;
        if (slot === '1') entry.nameFile = file;
        else entry.sigFile = file;
    }

    return buildIndex(Array.from(byKey.values()), label);
}

/**
 * Parses a compact `psi-signature-pack/v1` JSON exported by `build_signature_bank.mjs`.
 */
export function parseSignaturePackJson(
    text: string,
    label = '서명 팩 JSON',
): SignatureBankIndex {
    const parsed = JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
    if (parsed?.schema !== 'psi-signature-pack/v1' || !Array.isArray(parsed.workers)) {
        throw new Error('지원하지 않는 서명 팩 형식입니다. (psi-signature-pack/v1 필요)');
    }
    const entries: SignatureReferenceEntry[] = [];
    for (const row of parsed.workers) {
        const workerName = String(row?.workerName || '').trim();
        if (!workerName) continue;
        const normalizedName = normalizeSignatureWorkerName(workerName);
        const rawFolder = String(row?.rawFolder || '').trim();
        const standardTrade = String(row?.standardTrade || '').trim() || normalizeSignatureFolderToTrade(rawFolder);
        const nameDataUri = typeof row?.nameDataUri === 'string' && row.nameDataUri.startsWith('data:image/')
            ? row.nameDataUri
            : undefined;
        const sigDataUri = typeof row?.sigDataUri === 'string' && row.sigDataUri.startsWith('data:image/')
            ? row.sigDataUri
            : undefined;
        if (!nameDataUri && !sigDataUri) continue;
        entries.push({
            id: `${rawFolder}::${normalizedName}`,
            workerName,
            normalizedName,
            standardTrade,
            rawFolder,
            nameDataUri,
            sigDataUri,
        });
    }
    return buildIndex(entries, label);
}

export function rankSignatureCandidates(
    bank: SignatureBankIndex | undefined,
    query: SignatureCandidateQuery,
): SignatureCandidateMatch[] {
    if (!bank || !bank.entries.length) return [];

    const limit = Math.max(1, Math.min(40, query.limit ?? 6));
    const search = normalizeSignatureWorkerName(query.searchText || '');
    const currentNorm = normalizeSignatureWorkerName(query.currentName || '');
    const rawNorm = normalizeSignatureWorkerName(query.rawName || '');
    const trade = String(query.trade || '').trim();
    const isUnknownCurrent = !currentNorm || currentNorm.startsWith('미확인');

    const nsNormMap = new Map<string, string>();
    if (query.notSubmittedNames) {
        query.notSubmittedNames.forEach((nm) => {
            const norm = normalizeSignatureWorkerName(nm);
            if (!norm) return;
            nsNormMap.set(norm, query.notSubmittedTradesByName?.[nm] || '');
        });
    }

    const scored: SignatureCandidateMatch[] = [];
    for (const entry of bank.entries) {
        if (search) {
            const hay = normalizeSignatureWorkerName(`${entry.workerName} ${entry.standardTrade} ${entry.rawFolder}`);
            if (!hay.includes(search)) continue;
        }

        let score = 0;
        const reasonTags: string[] = [];
        let isAssignedMatch = false;
        let isNotSubmittedCandidate = false;

        if (!isUnknownCurrent && entry.normalizedName === currentNorm) {
            score += 120;
            isAssignedMatch = true;
            reasonTags.push('현재 배정 근로자');
        }

        if (nsNormMap.has(entry.normalizedName)) {
            isNotSubmittedCandidate = true;
            const nsTrade = nsNormMap.get(entry.normalizedName) || '';
            if (trade && (entry.standardTrade === trade || nsTrade === trade)) {
                score += 95;
                reasonTags.push('동일공종 미제출 후보');
            } else {
                score += 65;
                reasonTags.push('미제출 후보');
            }
        }

        if (trade && entry.standardTrade === trade) {
            score += 25;
            if (!reasonTags.some((t) => t.includes('동일공종'))) {
                reasonTags.push('동일공종');
            }
        }

        const rawSim = rawNorm ? jamoSimilarity(rawNorm, entry.normalizedName) : 0;
        const curSim = !isUnknownCurrent && !isAssignedMatch ? jamoSimilarity(currentNorm, entry.normalizedName) : 0;
        const bestSim = Math.max(rawSim, curSim);
        const substrHit = Boolean(
            (rawNorm && rawNorm.length >= 2 && (rawNorm.includes(entry.normalizedName) || entry.normalizedName.includes(rawNorm)))
            || (!isUnknownCurrent && !isAssignedMatch && currentNorm.length >= 2 && (currentNorm.includes(entry.normalizedName) || entry.normalizedName.includes(currentNorm))),
        );
        if (substrHit || bestSim >= 0.48) {
            score += Math.round((substrHit ? 35 : 0) + bestSim * 45);
            if (!isAssignedMatch) reasonTags.push('유사명 후보');
        }

        if (search) {
            score += entry.normalizedName === search ? 50 : 20;
        }

        if (score > 0 || search) {
            scored.push({
                entry,
                score,
                reasonTags: reasonTags.slice(0, 3),
                isAssignedMatch,
                isNotSubmittedCandidate,
            });
        }
    }

    scored.sort((a, b) =>
        b.score - a.score ||
        Number(Boolean(b.entry.nameFile || b.entry.nameDataUri) && Boolean(b.entry.sigFile || b.entry.sigDataUri)) -
            Number(Boolean(a.entry.nameFile || a.entry.nameDataUri) && Boolean(a.entry.sigFile || a.entry.sigDataUri)) ||
        a.entry.workerName.localeCompare(b.entry.workerName, 'ko'),
    );

    return scored.slice(0, limit);
}
