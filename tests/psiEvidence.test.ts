import {describe, expect, it} from 'vitest';
import type {WorkerRecord, WorkerRiskFollowupEvent} from '../types';
import {compute, evidenceReviewOptions, liveEvidence, metrics, readEvidence, reviewEvidence} from '../utils/psiEvidence';

const record = (id:string, formCode='FORM-1', extra={}) => ({
    id, siteId:'synthetic', date:'2026-02-03', language:'ko',
    psiBigDataMeta: {formCode,submissionCompleteness:'full', languageCode:'KO',...extra},
    handwrittenAnswers:['2층','단부 추락','','주변 정리',''].map((answerText,i)=>({
        questionNumber:String(i+1),answerText,koreanTranslation:'',
    })),
} as unknown as WorkerRecord);
const third = (id:string) => record(id,'PSI-RA-02');
const judge = (r:WorkerRecord) => ({...r,handwrittenAnswers:reviewEvidence(r,'request')});
const stats = (records:WorkerRecord[],key:string) => compute(liveEvidence(records).rows,metrics.find(m=>m.key===key)!);
const event = (status: WorkerRiskFollowupEvent['status'], day:number):WorkerRiskFollowupEvent => ({
    id:'ev'+day, status, timestamp:'2026-02-0'+day+'T00:00:00Z', caseId:'a',owner:'담당',questionNumber:4,
    actor:'관리',actionDetail:'합성 검증 데이터',verifiedBy:'확인',evidenceReference:'ref',
});

describe('PSI-E1',()=>{
    it('keeps blank, absent, duplicate and mistranslation exclusions distinct',()=>{
        const a=record('a','FORM-1',{actionableVoice:false,isTemplateCopy:false,legacyRiskLevel:'상'});
        const list=[a,record('b','PSI-RA-01',{reviewReasons:['전체백지제출','구양식오역영향의심']}),
            record('c','FORM-1',{mistranslatedFormFlag:true,actionableVoice:true,isTemplateCopy:true}),
            record('d','FORM-1',{rosterMatchStatus:'not_submitted'}),record('e'),record('e')];
        expect(liveEvidence(list)).toMatchObject({held:2,absent:1});
        expect(stats(list,'blank')).toMatchObject({yes:1,total:3});
        expect(stats(list,'cp')).toMatchObject({yes:1,total:2});
        expect(stats(list,'av')).toMatchObject({yes:0,total:1,rate:'0.0%'});
        expect(stats(list,'high')).toMatchObject({yes:1,total:1});
        expect(stats(list,'request').rate).toBe('산출 보류');
    });
    it('requires supported field values and rejects conflicting form attribution',()=>{
        const r=third('new');
        r.ocrDocumentValidation={formVariant:'form-1-legacy'} as WorkerRecord['ocrDocumentValidation'];
        expect(liveEvidence([r]).rows[0].form).toBe('양식 충돌');
        expect(()=>reviewEvidence(r,'request')).toThrow();
        const old=record('old','PSI-RA-01',{hazardActionAlignment:['aligned']});
        expect(stats([old],'al')).toMatchObject({total:0,missing:1});
        expect(stats([old],'av').total).toBe(0);
        expect(stats([third('r')],'high').total).toBe(0);
        expect(stats([record('v','V2.1')],'review').total).toBe(0);
    });
    it('tracks text separately from inferred codes and invalidates stale comparisons',()=>{
        const old=record('old','FORM-1',{hazardSource:'inferred',standardHazards:['fall']});
        const translated=record('foreign','PSI-RA-01',{languageCode:'VI'});
        translated.handwrittenAnswers[1].koreanTranslation='추락';
        translated.handwrittenAnswers[3].koreanTranslation='안전대 체결';
        const checked={...old,handwrittenAnswers:reviewEvidence(old,'checked')};
        expect(liveEvidence([checked]).rows[0]).toMatchObject({candidate:false,provenance:'문맥 추정'});
        checked.handwrittenAnswers[4].answerText='다시 확인';
        expect(liveEvidence([checked]).rows[0].candidate).toBe(true);
        expect(stats([checked,translated],'fall')).toMatchObject({yes:1,total:2});
        translated.handwrittenAnswers[3].koreanTranslation='';
        expect(stats([translated],'fall').total).toBe(0);
    });
    it('keeps personal actions, no-request decisions and pending reviews separate',()=>{
        const a=third('a');
        a.ra02Metadata={formCode:'PSI-RA-02',q4PersonalAction:'개인 약속',q4Status:'provided',
            q2SelectedHazards:['none','fall'],q2ValidationStatus:'valid'} as WorkerRecord['ra02Metadata'];
        expect(liveEvidence([a]).rows[0]).toMatchObject({q2Conflict:true,requestHint:false,hazards:[]});
        expect(stats([a],'request').total).toBe(0);
        const b=third('b');
        b.handwrittenAnswers=reviewEvidence(b,'no-request');
        expect(stats([a,b],'request')).toMatchObject({yes:0,total:1,missing:1});
        const checked=judge(a);
        checked.handwrittenAnswers[3].koreanTranslation='수정';
        expect(evidenceReviewOptions(checked).decision).toBeUndefined();
        checked.handwrittenAnswers[3].answerText='';
        expect(()=>judge(checked)).toThrow();
    });
    it('counts a confirmed sheet once and invalidates reopening, later corrections or incomplete proof',()=>{
        const r=judge(third('r'));
        r.riskFollowupEvents=[event('open',1),event('completed',2)];
        expect(stats([r],'done').yes).toBe(1);
        expect(stats([r],'loop').yes).toBe(0);
        r.workerVoiceEvents=[{kind:'reply',state:'confirmed',opinion:{recordId:'r',questionNumber:4},
            completionId:'ev2',caseId:'a',timestamp:event('open',3).timestamp}] as WorkerRecord['workerVoiceEvents'];
        r.practiceVerificationEvents=[{stage:'recheck',result:'observed_safe',timestamp:event('open',4).timestamp,
            relatedFollowupCaseId:'a',evidenceNote:'합성 검증'}] as WorkerRecord['practiceVerificationEvents'];
        expect(stats([r],'loop')).toMatchObject({yes:1,total:1});
        r.practiceVerificationEvents.push({...r.practiceVerificationEvents[0],timestamp:event('open',5).timestamp,result:'correction_required'});
        expect(stats([r],'loop').yes).toBe(0);
        r.riskFollowupEvents.push(event('reopened',6));
        expect(stats([r],'heard').yes).toBe(0);
        r.riskFollowupEvents.push({...event('completed',7),verifiedBy:''});
        expect(stats([r],'done').yes).toBe(0);
        r.riskFollowupEvents.push(event('reopened',8),event('completed',9));
        expect(stats([r],'heard').yes).toBe(0);
        r.riskFollowupEvents.push({...event('open',2),caseId:'b',id:'other'});
        expect(stats([r],'done')).toMatchObject({yes:0,total:1});
    });
    it('requires explicit same-site Q4 linkage for a case on another record',()=>{
        const owner=record('owner'),r=judge(third('r'));
        owner.riskFollowupEvents=[event('open',1),event('completed',2)].map(e=>({...e,questionNumber:2}));
        expect(stats([owner,r],'tracked').yes).toBe(0);
        owner.workerVoiceEvents=[{kind:'link',caseId:'a',opinion:{recordId:'r',questionNumber:4}}] as WorkerRecord['workerVoiceEvents'];
        expect(stats([owner,r],'done').yes).toBe(1);
        owner.siteId='elsewhere';
        expect(stats([owner,r],'done').yes).toBe(0);
    });
    it('reads archives without retaining handwriting, joining actions or partially accepting errors', async()=>{
        const file=(rows:WorkerRecord[])=>({text:async()=>JSON.stringify({records:rows})} as File);
        const parsed=await readEvidence([file([record('a')]),file([third('b')])],()=>{});
        expect(parsed.rows[1].source).toBe('2번 파일 · 1행');
        expect(JSON.stringify(parsed)).not.toContain('주변 정리');
        expect(parsed.rows[1].tracked).toBeUndefined();
        await expect(readEvidence([file([record('a')]),file([])],()=>{})).rejects.toThrow('2번 파일');
    });
});
