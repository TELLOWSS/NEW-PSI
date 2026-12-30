import {describe,expect,it} from 'vitest';
import type {WorkerRecord} from '../types';
import {readEvidence} from '../utils/psiEvidence';
import {
    applyPaperCorrection,
    computePaperReviewPriority,
    encodeDecisions,
    encodeReviewBundle,
    extractWorkspaceAnalyticsRecords,
    finalExports,
    mergeDecisions,
    mergeReviewBundle,
    paperContent,
    rosterMatchStatusLabel,
} from '../utils/psiPaperReview';
const example={
    id:'synthetic-record',siteId:'site-demo',date:'2026-08-01',jobField:'합성 공종',
    psiBigDataMeta:{pageIndex:2,formCode:'FORM-1',languageCode:'VI',needsHumanReview:true},
    handwrittenAnswers:[{questionNumber:'1',answerText:'example',koreanTranslation:'검사용 번역'}],
    originalImage:'data:image/jpeg;base64,YQ==',
} as unknown as WorkerRecord;
const file=(path:string)=>({webkitRelativePath:path,text:async()=>JSON.stringify({records:[example]})} as File);
describe('local paper review',()=>{
    it('chooses only final monthly exports and never reads intermediate or trade files',()=>{
        const a=file('root/may/stage2_may_roster_final/psi_import_ready.json');
        expect(finalExports([a,file('root/stage2_p01_final/psi_import_ready.json'),
            file('folder_roster_final/psi_import_형틀.json'),file('folder_roster_final/review.json')])).toEqual([a]);
    });
    it('prefers stage4_native_enriched over stage3_opinion_enriched and legacy roster_final copies',()=>{
        const legacy=file('psi_converted_output/용인2_3단지_말미/stage2_nov_roster_final/psi_import_ready.json');
        const stage3=file('psi_converted_output/용인2_3단지_통합/stage3_opinion_enriched_17months/by_month/stage2_2026_11_roster_final/psi_import_ready.json');
        const stage4=file('psi_converted_output/용인2_3단지_통합/stage4_native_enriched_17months/by_month/stage2_2026_11_roster_final/psi_import_ready.json');
        expect(finalExports([legacy,stage3])).toEqual([stage3]);
        expect(finalExports([legacy,stage3,stage4])).toEqual([stage4]);
    });
    it('stores only references and checksums in the index and excludes repeated IDs',async()=>{
        const f=file('demo');
        const archive=await readEvidence([f],()=>{},true);
        expect(archive.rows[0].paper).toMatchObject({row:0,file:0,review:true,hasImage:true});
        expect(JSON.stringify(archive)).not.toMatch(/검사용 번역|data:image|example/);
        expect((await readEvidence([f,f],()=>{},true)).held).toBe(2);
    });
    it('preserves the standalone v1 order and invalidates changes to source or translation',async()=>{
        const {key}=await paperContent(example);
        const parts=['synthetic-record','site-demo','2026-08-01','합성 공종',2,'FORM-1','VI',[['1','example','검사용 번역']],example.originalImage];
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
        expect(key).toBe(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));
        const changed=await paperContent({...example,originalImage:'https://example.invalid/not-a-scan'});
        expect(changed.key).not.toEqual(key);expect(changed.image).toBe('');
        const translated=await paperContent({...example,handwrittenAnswers:[{...example.handwrittenAnswers[0],koreanTranslation:'바뀜'}]});
        expect(translated.key).not.toEqual(key);
        const data=encodeDecisions(new Map([[key,'ok']]));
        expect(data).not.toMatch(/data:image|example|synthetic-record/);
        expect(mergeDecisions(data,new Map(),new Set([changed.key])).skipped).toBe(1);
        expect(mergeDecisions(data,new Map([[key,'hold']]),new Set([key])).next.get(key)).toBe('hold');
        expect(()=>mergeDecisions(data.replace('"ok"','"fake"'),new Map(),new Set([key]))).toThrow();
    });
    it('exposes worker metadata for field review without altering the hash key or leaking images into analytics sync',async()=>{
        const rich={
            ...example,
            name:'원반넛',
            nationality:'베트남',
            ocrFieldConfidences:{name:0.9,jobField:0.9,date:1,nationality:0.95,handwrittenAnswers:0.85},
            psiBigDataMeta:{
                ...example.psiBigDataMeta,
                rawName:'밧낫',
                rawJobField:'합성 원공종',
                rosterRawRole:'알폼 공연주팀',
                rosterNo:'74',
                rosterMatchStatus:'alias',
                reviewReasons:['출력부성명보정(밧낫→원반넛)'],
            },
        } as unknown as WorkerRecord;
        const result=await paperContent(rich);
        expect(result.worker).toMatchObject({
            name:'원반넛',
            rawName:'밧낫',
            jobField:'합성 공종',
            rawJobField:'합성 원공종',
            rosterRawRole:'알폼 공연주팀',
            nationality:'베트남',
            rosterNo:'74',
            rosterMatchStatus:'alias',
            nameConfidence:0.9,
            reviewReasons:['출력부성명보정(밧낫→원반넛)'],
        });
        expect(rosterMatchStatusLabel(result.worker.rosterMatchStatus)).toBe('유사명 보정');
        expect(rosterMatchStatusLabel('exact')).toBe('출력부 일치');
        expect(rosterMatchStatusLabel('unmatched')).toBe('출력부 미일치');

        // Hash key stays 100% bound to the original v1 array order
        const parts=[rich.id,rich.siteId,rich.date,rich.jobField,rich.psiBigDataMeta!.pageIndex,rich.psiBigDataMeta!.formCode,rich.psiBigDataMeta!.languageCode,result.answers,rich.originalImage];
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
        expect(result.key).toBe(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));

        const f={webkitRelativePath:'demo/psi_import_ready.json',text:async()=>JSON.stringify({records:[rich]})} as File;
        const extracted=await extractWorkspaceAnalyticsRecords([f]);
        expect(extracted.records).toHaveLength(1);
        expect(extracted.records[0].originalImage).toBe('');
        expect(extracted.records[0].name).toBe('원반넛');
        expect(extracted.records[0].handwrittenAnswers[0].koreanTranslation).toBe('검사용 번역');
        expect(extracted.paperKeyByRecordId[rich.id]).toBe(result.key);
    });
    it('supports inline corrections with audit trail, v1/v2 review bundle compatibility, and smart priority scoring',async()=>{
        const {key}=await paperContent(example);
        const corr={
            name:'보정이름',
            jobField:'형틀',
            answers:[['1','수정원문','수정번역'] as [string,string,string]],
            editedAt:'2026-12-22T01:00:00Z',
            editedBy:'현장소장',
            audit:[{field:'성명',before:'',after:'보정이름',editedAt:'2026-12-22T01:00:00Z',editedBy:'현장소장'}],
        };
        const updated=applyPaperCorrection(example,corr);
        expect(updated.name).toBe('보정이름');
        expect(updated.jobField).toBe('형틀');
        expect(updated.handwrittenAnswers[0].koreanTranslation).toBe('수정번역');
        expect(updated.correctionHistory).toHaveLength(1);

        const v2=encodeReviewBundle(new Map([[key,'flag']]),new Map([[key,corr]]));
        expect(v2).toContain('psi-local-review-v2');
        const merged=mergeReviewBundle(v2,new Map(),new Map(),new Set([key]));
        expect(merged.next.get(key)).toBe('flag');
        expect(merged.correctionCount).toBe(1);
        expect(merged.nextCorrections.get(key)?.name).toBe('보정이름');

        // v1 backward compatibility
        const v1=encodeDecisions(new Map([[key,'ok']]));
        const mergedV1=mergeReviewBundle(v1,new Map(),new Map(),new Set([key]));
        expect(mergedV1.next.get(key)).toBe('ok');
        expect(mergedV1.correctionCount).toBe(0);

        const urgent=computePaperReviewPriority({rosterMatchStatus:'unmatched',nameConfidence:0.6});
        const normal=computePaperReviewPriority({rosterMatchStatus:'exact',nameConfidence:0.98});
        expect(urgent.level).toBe('urgent');
        expect(urgent.score).toBeGreaterThan(normal.score);
        expect(normal.level).toBe('normal');
    });
    it('safely handles missing handwrittenAnswers without throwing',async()=>{
        const missingAns={...example,handwrittenAnswers:undefined} as unknown as WorkerRecord;
        const result=await paperContent(missingAns);
        expect(result.answers).toEqual([]);
        expect(result.key).toMatch(/^[a-f0-9]{64}$/);

        const corrected=applyPaperCorrection(missingAns,{
            name:'미제출근로자',
            answers:[['1','원문','번역']],
            editedAt:'2026-12-22T02:00:00Z',
            editedBy:'현장소장',
            audit:[],
        });
        expect(corrected.handwrittenAnswers[0]).toMatchObject({questionNumber:'1',answerText:'원문',koreanTranslation:'번역'});

        const sparseFile={
            webkitRelativePath:'demo/psi_import_ready.json',
            text:async()=>JSON.stringify({
                records:[{
                    ...example,
                    id:'not-submitted-sparse',
                    handwrittenAnswers:undefined,
                    psiBigDataMeta:{...example.psiBigDataMeta,rosterMatchStatus:'not_submitted'},
                }],
            }),
        } as File;
        const extracted=await extractWorkspaceAnalyticsRecords([sparseFile]);
        expect(extracted.records).toHaveLength(1);
        expect(extracted.records[0].id).toBe('not-submitted-sparse');
        expect(extracted.records[0].handwrittenAnswers).toEqual([]);
    });
    it('supports checkbox and structured Q2/Q3/Q4 inline corrections and rescues blank sheets without altering SHA-256 key',async()=>{
        const ra02={
            ...example,
            id:'ra02-blank-check',
            psiBigDataMeta:{
                ...example.psiBigDataMeta,
                formCode:'PSI-RA-02',
                submissionCompleteness:'full_blank',
                totalQuestionSlots:4,
                answeredQuestionCount:0,
                blankQuestions:['1','2','3','4'],
                completionRate:0,
            },
            handwrittenAnswers:[
                {questionNumber:'1',answerText:'',koreanTranslation:''},
                {questionNumber:'2',answerText:'',koreanTranslation:''},
                {questionNumber:'3',answerText:'',koreanTranslation:''},
                {questionNumber:'4',answerText:'',koreanTranslation:''},
            ],
            ra02Metadata:{
                formCode:'PSI-RA-02',
                q2SelectedHazards:[],
                q2ValidationStatus:'blank',
                q3ExperienceSource:'unknown',
                q3SiteCheckNeed:'unknown',
                q4Status:'unrecorded',
            },
            pendingStructuredQuestions:[2,3,4],
        } as unknown as WorkerRecord;
        const {key,worker}=await paperContent(ra02);
        expect(worker.structured.isThirdGen).toBe(true);
        expect(worker.structured.selectedHazards).toEqual([]);
        const parts=[ra02.id,ra02.siteId,ra02.date,ra02.jobField,ra02.psiBigDataMeta!.pageIndex,ra02.psiBigDataMeta!.formCode,ra02.psiBigDataMeta!.languageCode,[['1','',''],['2','',''],['3','',''],['4','','']],ra02.originalImage];
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
        expect(key).toBe(Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''));

        const corr={
            selectedHazards:['fall','falling-object'],
            q3ExperienceSource:'direct' as const,
            q3SiteCheckNeed:'needed' as const,
            q4PersonalAction:'안전고리 체결',
            q4SiteRequest:'상부 통제 요청',
            answers:[
                ['1','2층 단부','2층 단부'] as [string,string,string],
                ['2','추락, 낙하','추락, 낙하'] as [string,string,string],
                ['3','직접 겪음','직접 겪음'] as [string,string,string],
                ['4','안전고리 체결 / 상부 통제 요청','안전고리 체결 / 상부 통제 요청'] as [string,string,string],
            ],
            editedAt:'2026-12-29T06:00:00Z',
            editedBy:'안전관리자',
            audit:[{field:'위험 체크',before:'',after:'fall, falling-object',editedAt:'2026-12-29T06:00:00Z',editedBy:'안전관리자'}],
        };
        const updated=applyPaperCorrection(ra02,corr);
        expect(updated.ra02Metadata?.q2SelectedHazards).toEqual(['fall','falling-object']);
        expect(updated.ra02Metadata?.q2ValidationStatus).toBe('valid');
        expect(updated.ra02Metadata?.q3ExperienceSource).toBe('direct');
        expect(updated.ra02Metadata?.q3SiteCheckNeed).toBe('needed');
        expect(updated.ra02Metadata?.q4PersonalAction).toBe('안전고리 체결');
        expect(updated.ra02Metadata?.q4SiteRequest).toBe('상부 통제 요청');
        expect(updated.ra02Metadata?.q4Status).toBe('provided');
        expect(updated.pendingStructuredQuestions).toBeUndefined();
        expect(updated.psiBigDataMeta?.submissionCompleteness).toBe('full');
        expect((updated.psiBigDataMeta as Record<string, unknown> | undefined)?.completionRate).toBe(100);

        // Bundle round-trip keeps selectedHazards
        const bundle=encodeReviewBundle(new Map([[key,'ok']]),new Map([[key,corr]]));
        const merged=mergeReviewBundle(bundle,new Map(),new Map(),new Set([key]));
        expect(merged.nextCorrections.get(key)?.selectedHazards).toEqual(['fall','falling-object']);
    });
});
