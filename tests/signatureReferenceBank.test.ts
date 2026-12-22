import { describe, expect, it } from 'vitest';
import {
    normalizeSignatureFolderToTrade,
    parseSignatureBankFiles,
    parseSignaturePackJson,
    rankSignatureCandidates,
} from '../utils/signatureReferenceBank';

const makeFile = (relativePath: string): File => {
    const parts = relativePath.split('/');
    const name = parts[parts.length - 1];
    const f = new File(['png'], name, { type: 'image/png' });
    Object.defineProperty(f, 'webkitRelativePath', { value: relativePath, configurable: true });
    return f;
};

describe('signatureReferenceBank', () => {
    it('normalizes known trade/team folders cleanly', () => {
        expect(normalizeSignatureFolderToTrade('콘비')).toBe('콘크리트비계');
        expect(normalizeSignatureFolderToTrade('대선인력')).toBe('용역');
        expect(normalizeSignatureFolderToTrade('할석미장')).toBe('할석미장견출');
        expect(normalizeSignatureFolderToTrade('견출')).toBe('할석미장견출');
        expect(normalizeSignatureFolderToTrade('노조-유도원')).toBe('직영');
        expect(normalizeSignatureFolderToTrade('휘강관리')).toBe('관리');
        expect(normalizeSignatureFolderToTrade('형틀/김철희팀')).toBe('형틀');
    });

    it('pairs _1/_2 worker images and ignores scanner dump files', () => {
        const files = [
            makeFile('1.명함 및 서명/철근/노티엔광_1.png'),
            makeFile('1.명함 및 서명/철근/노티엔광_2.png'),
            makeFile('1.명함 및 서명/콘비/위차이_1.png'),
            makeFile('1.명함 및 서명/콘비/위차이_2.png'),
            makeFile('1.명함 및 서명/알폼/새 폴더/원반넛_1.png'),
            makeFile('1.명함 및 서명/S30C-0i25081613080.png/S30C-0i25081613080_1.png'),
            makeFile('1.명함 및 서명/명함_휘강건설.jpg'),
            makeFile('1.명함 및 서명/다운로드.png'),
        ];

        const index = parseSignatureBankFiles(files);
        expect(index.totalWorkers).toBe(3);
        expect(index.pairCompleteCount).toBe(2);

        const wi = index.byNormalizedName['위차이']?.[0];
        expect(wi?.standardTrade).toBe('콘크리트비계');
        expect(wi?.nameFile?.name).toBe('위차이_1.png');
        expect(wi?.sigFile?.name).toBe('위차이_2.png');

        const wan = index.byNormalizedName['원반넛']?.[0];
        expect(wan?.standardTrade).toBe('알폼');
        expect(wan?.sigFile).toBeUndefined();
    });

    it('parses psi-signature-pack/v1 JSON and validates schema', () => {
        const pack = JSON.stringify({
            schema: 'psi-signature-pack/v1',
            workers: [
                {
                    workerName: '황영혁',
                    standardTrade: '용역',
                    rawFolder: '대선인력',
                    nameDataUri: 'data:image/png;base64,YQ==',
                    sigDataUri: 'data:image/png;base64,Yg==',
                },
            ],
        });
        const index = parseSignaturePackJson(pack);
        expect(index.totalWorkers).toBe(1);
        expect(index.pairCompleteCount).toBe(1);
        expect(index.entries[0].standardTrade).toBe('용역');

        expect(() => parseSignaturePackJson('{"schema":"bad"}')).toThrow();
    });

    it('ranks assigned worker first, then same-trade non-submitters, then similarity, and supports full search', () => {
        const index = parseSignatureBankFiles([
            makeFile('1.명함 및 서명/용역/이성_1.png'),
            makeFile('1.명함 및 서명/용역/이성_2.png'),
            makeFile('1.명함 및 서명/용역/황영혁_1.png'),
            makeFile('1.명함 및 서명/용역/황영혁_2.png'),
            makeFile('1.명함 및 서명/철근/테리_1.png'),
            makeFile('1.명함 및 서명/철근/테리_2.png'),
            makeFile('1.명함 및 서명/알폼/원반넛_1.png'),
            makeFile('1.명함 및 서명/알폼/원반넛_2.png'),
        ]);

        const ranked = rankSignatureCandidates(index, {
            currentName: '이성',
            rawName: '이성황영혁',
            trade: '용역',
            notSubmittedNames: new Set(['황영혁', '원반넛']),
            notSubmittedTradesByName: { 황영혁: '용역', 원반넛: '알폼' },
        });
        expect(ranked[0].entry.workerName).toBe('이성');
        expect(ranked[0].isAssignedMatch).toBe(true);
        expect(ranked[1].entry.workerName).toBe('황영혁');
        expect(ranked[1].isNotSubmittedCandidate).toBe(true);
        expect(ranked[1].reasonTags).toContain('동일공종 미제출 후보');

        const searched = rankSignatureCandidates(index, { searchText: '테리' });
        expect(searched).toHaveLength(1);
        expect(searched[0].entry.workerName).toBe('테리');

        expect(rankSignatureCandidates(undefined, { currentName: '이성' })).toEqual([]);
    });
});
