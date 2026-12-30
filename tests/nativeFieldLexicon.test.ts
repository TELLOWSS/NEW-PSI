import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import {
    GUIDANCE_LANGUAGE_CODES,
    GUIDANCE_LANGUAGE_SPECS,
} from '../utils/monthlyGuidanceMultilingual';
import {
    auditNativeText,
    buildFieldVocabularyCsv,
    buildFieldVocabularyReport,
    CONSTRUCTION_SYNONYM_ONTOLOGY,
    detectMinorityLatinScript,
    formatFieldTermWithStandard,
    matchConstructionConcepts,
    mineWorkerNativeVocabulary,
    parseNativeReviewCsvOverrides,
    REAL_WORKER_NATIVE_CORPUS_INSIGHTS,
    resolveNativePhrase,
    summarizeConstructionOntologyCoverage,
} from '../utils/nativeFieldLexicon';

describe('nativeFieldLexicon algorithm', () => {
    it('blocks known real-world mistranslations, orthography errors, and Hangul leaks', () => {
        expect(auditNativeText('kk', 'Тоқты өшіріп').ok).toBe(false);
        expect(auditNativeText('km', 'ពេលធ្វើការលើផ្ទៃស្លាប').ok).toBe(false);
        expect(auditNativeText('mn', 'хальтрах, шагай мултрах').ok).toBe(false);
        expect(auditNativeText('vi', 'Đi theo người chỉ huy').ok).toBe(false);
        expect(auditNativeText('th', 'เดินตามผู้ให้สัญญาณ').ok).toBe(false);
        expect(auditNativeText('ru', 'Держите защитный полог').ok).toBe(false);
        expect(auditNativeText('vi', 'An toàn 추락').ok).toBe(false);

        // Verified corrected replacements pass cleanly
        expect(auditNativeText('kk', 'Токты сөндіріп, айналмалы бөлікке жоламаңыз.').ok).toBe(true);
        expect(auditNativeText('km', 'ពេលធ្វើការលើប្លង់សេ។').ok).toBe(true);
        expect(auditNativeText('mn', 'халтирах, шагай булгарах').ok).toBe(true);
        expect(auditNativeText('vi', 'Di chuyển theo người ra hiệu (xi-nhan), tránh điểm mù.').ok).toBe(true);
        expect(auditNativeText('th', 'ทำตามสัญญาณผู้ให้สัญญาณ และเลี่ยงจุดอับสายตา').ok).toBe(true);
        expect(auditNativeText('ru', 'Держите рядом огнетушитель и огнестойкое полотно.').ok).toBe(true);
    });

    it('ensures ALL 12 languages in GUIDANCE_LANGUAGE_SPECS pass the lexicon quality gate with zero errors', () => {
        for (const code of GUIDANCE_LANGUAGE_CODES) {
            const spec = GUIDANCE_LANGUAGE_SPECS[code];
            const koHazards = GUIDANCE_LANGUAGE_SPECS.ko.hazards;
            for (const [k, pair] of Object.entries(spec.hazards)) {
                const koPair = koHazards[k as keyof typeof koHazards];
                const labelAudit = auditNativeText(code, pair.label, koPair.label);
                const actionAudit = auditNativeText(code, pair.action, koPair.action);
                expect(labelAudit.ok, `${code}.${k}.label failed: ${JSON.stringify(labelAudit.defects)}`).toBe(true);
                expect(actionAudit.ok, `${code}.${k}.action failed: ${JSON.stringify(actionAudit.defects)}`).toBe(true);
            }
        }
    });

    it('detects minority Latin script written inside Myanmar records (e.g. Falam Chin)', () => {
        expect(detectMinorityLatinScript('my', ['Nan thyh thiam lo le in ra sut nwn hlah uh'])).toBe(true);
        expect(detectMinorityLatinScript('my', ['ပြုတ်ကျခြင်း ခါးပတ်ကြိုးချိတ်ပါ'])).toBe(false);
        expect(detectMinorityLatinScript('vi', ['Ngã cao dây an toàn'])).toBe(false);
    });

    it('accepts valid native review CSV overrides and rejects defective ones', () => {
        const csv = [
            '구분,언어코드,언어명,항목키,카테고리/월,한국어 기준 문구,현재 모국어 문구,검수 상태,원어민 수정안(기입),감수자(통역 반장),확인일,비고',
            '공통,VI,베트남어,hazard.fall.action,행동,안전고리 걸기,Old,원어민 확인 권장,Móc dây an toàn trước khi làm.,팀장A,2026-12-30,',
            '공통,KK,카자흐어,hazard.caught.action,행동,전원 차단,Old,원어민 확인 권장,Тоқты өшіріп,팀장B,2026-12-30,',
        ].join('\n');
        const res = parseNativeReviewCsvOverrides(csv);
        expect(Object.keys(res.accepted)).toEqual(['vi:hazard.fall.action']);
        expect(res.rejected).toHaveLength(1);
        expect(res.rejected[0].lang).toBe('kk');

        const resolved = resolveNativePhrase('vi', 'hazard.fall.action', 'Default', 'cross_audited', res.accepted);
        expect(resolved.tier).toBe('native_verified');
        expect(resolved.text).toBe('Móc dây an toàn trước khi làm.');
    });

    it('anonymously mines recurring native terms without leaking PII', () => {
        const records = [
            {
                id: 'r1',
                name: '비공개이름',
                language: 'TH',
                handwrittenAnswers: [{ questionNumber: '2', answerText: 'ไม่มีราวกันตก นั่งร้าน' }],
                psiBigDataMeta: { languageCode: 'TH', submissionCompleteness: 'full' },
            },
            {
                id: 'r2',
                name: '비공개이름2',
                language: 'MY',
                handwrittenAnswers: [{ questionNumber: '4', answerText: 'mit kharh tul mei hri' }],
                psiBigDataMeta: { languageCode: 'MY', submissionCompleteness: 'full' },
            },
        ] as unknown as WorkerRecord[];
        const summary = mineWorkerNativeVocabulary(records);
        expect(summary.totalSubmitted).toBe(2);
        expect(summary.myanmarScriptSplit).toEqual({ unicode: 0, latinMinority: 1 });
        expect(summary.topTermsByLang.th[0].term).toBe('ไม่มีราวกันตก');
        expect(JSON.stringify(summary)).not.toContain('비공개이름');
    });

    it('unifies multi-term construction slang, phonetic loanwords, and 12-language standard terms cleanly', () => {
        expect(CONSTRUCTION_SYNONYM_ONTOLOGY).toHaveLength(12);
        // Same concept across Korean slang, typos, phonetic loanwords, and foreign scripts
        expect(matchConstructionConcepts('스라브 길때')).toContain('slab');
        expect(matchConstructionConcepts('САРАП тос')).toContain('slab');
        expect(matchConstructionConcepts('ប្លង់សេ')).toContain('slab');
        expect(matchConstructionConcepts('아시바 작업')).toContain('scaffolding');
        expect(matchConstructionConcepts('perancah sistem')).toContain('scaffolding');
        expect(matchConstructionConcepts('นั่งร้าน')).toContain('scaffolding');
        expect(matchConstructionConcepts('서포트 폴')).toContain('shoring_support');
        expect(matchConstructionConcepts('xi-nhan 통제')).toContain('signalman');
        expect(matchConstructionConcepts('알폼 기름')).toContain('release_agent');
        expect(matchConstructionConcepts('ใส่สายเซฟตี้')).toContain('safety_lanyard');
        expect(matchConstructionConcepts('강제로 리포트 사용 자제')).toContain('lifting_load');

        expect(formatFieldTermWithStandard('release_agent', 'km')).toBe('ប្រេងលាបពុម្ព (អាល់ហ្វម)');

        // Zero Hangul leaks / Zawgyi / banned mistranslations across ALL 12 concepts × 12 languages
        for (const concept of CONSTRUCTION_SYNONYM_ONTOLOGY) {
            for (const [lang, term] of Object.entries(concept.standardByLang)) {
                const audit = auditNativeText(lang, term, concept.canonicalKo);
                expect(audit.ok, `${concept.id}.${lang} failed: ${JSON.stringify(audit.defects)}`).toBe(true);
            }
        }
    });

    it('builds live zero-PII ontology coverage, unregistered term candidates, and formula-safe CSV', () => {
        const records = [
            {
                id: 'r1',
                name: '비공개성명1',
                language: 'VI',
                handwrittenAnswers: [
                    { questionNumber: '1', answerText: 'giàn giáo giàn giáo =BADFORMULA =BADFORMULA', koreanTranslation: '비계 점검' },
                ],
                psiBigDataMeta: { languageCode: 'VI', submissionCompleteness: 'full' },
            },
            {
                id: 'r2',
                name: '비공개성명2',
                language: 'VI',
                handwrittenAnswers: [
                    { questionNumber: '1', answerText: 'giàn giáo', koreanTranslation: '아시바 발판' },
                ],
                psiBigDataMeta: { languageCode: 'VI', submissionCompleteness: 'full' },
            },
            {
                id: 'r3',
                name: '미제출자성명',
                language: 'VI',
                handwrittenAnswers: [{ questionNumber: '1', answerText: 'giàn giáo', koreanTranslation: '비계' }],
                psiBigDataMeta: { languageCode: 'VI', submitted: false, submissionCompleteness: 'not_submitted', rosterMatchStatus: 'not_submitted' },
            },
            {
                id: 'r4',
                name: '공백제출자성명',
                language: 'MY',
                handwrittenAnswers: [{ questionNumber: '1', answerText: 'mit kharh tul mei hri', koreanTranslation: '' }],
                psiBigDataMeta: { languageCode: 'MY', submissionCompleteness: 'full' },
            },
        ] as unknown as WorkerRecord[];

        const cov = summarizeConstructionOntologyCoverage(records);
        const scaffold = cov.find((r) => r.id === 'scaffolding');
        expect(scaffold?.sheetHits).toBe(2); // max 1 per sheet, non-submitted excluded
        expect(scaffold?.languages).toEqual(['VI']);

        const report = buildFieldVocabularyReport(records, 10, '2026-12-30T05:00:00Z');
        expect(report.totalSubmitted).toBe(3);
        expect(report.myanmarScriptSplit).toEqual({ unicode: 0, latinMinority: 1 });
        expect(report.unregisteredCandidatesByLang.vi?.some((c) => c.term === '=badformula')).toBe(true);
        expect(JSON.stringify(report)).not.toContain('비공개성명1');
        expect(JSON.stringify(report)).not.toContain('미제출자성명');

        const csv = buildFieldVocabularyCsv(report);
        expect(csv.startsWith('\uFEFF')).toBe(true);
        expect(csv).toContain('"\t=badformula"');
        expect(csv).not.toContain('비공개성명1');

        expect(REAL_WORKER_NATIVE_CORPUS_INSIGHTS.totalSubmitted).toBe(2731);
        expect(Object.keys(REAL_WORKER_NATIVE_CORPUS_INSIGHTS.ontologyBaselineHitsById)).toHaveLength(12);
    });
});
