import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { WorkerRecord, WorkerLearningCheck, WorkerPracticeVerificationEvent } from '../types';
import { readCycle, recordCheck } from '../utils/learningCycle';
import { learningRows, learningSummary } from '../utils/learningSummary';
import { appendPracticeVerificationEvent } from '../utils/practiceVerification';
import { fieldQuestions } from '../utils/fieldQuestions';

const record=(id:string,month='01',pledge='안전대 체결')=>({
    id, name:'합성근로자',siteId:'synthetic',date:'2026-'+month+'-01',jobField:'형틀',
    psiBigDataMeta:{languageCode:'KO',formCode:'FORM-1',projectPhase:'골조',submissionCompleteness:'full'},
    handwrittenAnswers:['현장','추락','조심','난간 확인',pledge].map((answerText,i)=>({answerText,questionNumber:String(i+1)})),
} as unknown as WorkerRecord);
const time=(hour:number)=>new Date(Date.UTC(2026,9,1,hour)).toISOString();
const check=(phase:WorkerLearningCheck['phase'],hour:number):WorkerLearningCheck=>({
    id:'check-'+hour,phase,timestamp:time(hour),language:'VI',interpreter:true,channel:'drawing',
    actor:'합성관리',evidence:'테스트용 답변 근거 기재',participantConfirmed:true,newTask:phase==='transfer',
    purpose:'independent',hazard:'independent',action:'independent',...(phase==='after'?{educationId:'lesson'}:{}),
});
const lesson:WorkerPracticeVerificationEvent={id:'lesson',timestamp:time(1),stage:'education',questionNumber:4,
    sessionReference:'log-001',actor:'합성관리',result:'delivered',evidenceNote:'테스트 교육 근거 기재'};
const before=check('before',0),after=check('after',2),transfer=check('transfer',24);
const start=(id:string,guided=true)=>recordCheck({...record(id),practiceVerificationEvents:[lesson]},
    {...before,purpose:guided?'guided':'independent'});
const complete=(id:string,guided=true)=>recordCheck(recordCheck(start(id,guided),after),transfer);
const summary=(records:WorkerRecord[])=>learningSummary(learningRows(records).rows);

describe('Learning follow-up',()=>{
    beforeAll(()=>{vi.useFakeTimers();vi.setSystemTime(new Date(time(240)));});
    afterAll(()=>vi.useRealTimers());
    it('requires the same participant, education in order and a later new task',()=>{
        expect(()=>recordCheck(record('a'),{...before,participantConfirmed:false})).toThrow();
        expect(()=>recordCheck({...record('a'),worker_uuid:'one',workerUuid:'two'},before)).toThrow();
        expect(()=>recordCheck(recordCheck(record('a'),before),after)).toThrow();
        expect(()=>recordCheck(start('a'),check('after',16))).toThrow();
        const ready=recordCheck(start('a'),after);
        expect(()=>recordCheck(ready,check('transfer',12))).toThrow();
        expect(()=>recordCheck(ready,{...transfer,newTask:false})).toThrow();
        expect(readCycle(recordCheck(ready,check('transfer',15)))?.transfer).toBeDefined();
        expect(readCycle({...ready,learningChecks:[after,before]})).toBeNull();
    });
    it('retains pending attempts, excludes unfinished cases from rates and counts interpretation separately',()=>{
        const held=recordCheck(record('pending'),{...before,action:'unknown'});
        expect(()=>recordCheck(held,after)).toThrow();
        expect(readCycle(recordCheck(held,check('before',1)))?.accepted).toHaveLength(2);
        const s=summary([complete('a'),complete('b',false),start('c'),held]);
        expect(s).toMatchObject({assigned:4,base:3,complete:2,waiting:1,initiallyGuided:2,guidedTotal:1,improved:1,
            stableTotal:1,retained:1,interpreted:4,linkedPositive:0,responseLanguages:[{code:'VI',started:4,complete:2}]});
        expect(s.items[0].values).toEqual([1,2,2]);
        expect(JSON.stringify(s)).not.toContain('합성');
    });
    it('only credits a linked observation on the taught question and uses the latest result',()=>{
        const r=complete('a');
        const event:WorkerPracticeVerificationEvent={...lesson,id:'safe',stage:'field_check',result:'observed_safe',
            timestamp:time(3),evidenceReference:'ref',learningCheckId:after.id};
        for(const alt of [{learningCheckId:undefined},{questionNumber:5 as const}]){
            expect(summary([{...r,practiceVerificationEvents:[lesson,{...event,...alt}]}]).observed).toBe(0);
        }
        r.practiceVerificationEvents=appendPracticeVerificationEvent([lesson],event);
        expect(summary([r]).linkedPositive).toBe(1);
        r.practiceVerificationEvents.push({...event,id:'late',timestamp:time(25),result:'unable_to_verify',nextCheckDueDate:'2026-10-04'});
        expect(summary([r])).toMatchObject({linkedPositive:0,observed:0,unobserved:1});
    });
    it('does not infer people from names or compare different conditions',()=>{
        const rows=[record('a','01','조심'),record('b','02'),record('c','03')];
        expect(summary(rows)).toMatchObject({linked:0,usable:3,both:2,planOnly:1});
        const linked=rows.map(r=>({...r,workerUuid:'synthetic-id'}));
        expect(summary(linked).patterns).toEqual({'011':1});
        expect(summary([...linked,{...linked[0],id:'dup'}]).patterns).toEqual({});
        expect(summary([{...linked[0],jobField:'기타'},...linked.slice(1)]).patterns).toEqual({});
        expect(summary(linked.map(r=>({...r,workerUuid:'WN-NAME'}))).linked).toBe(0);
    });
    it('separates non-submission, duplicate IDs, translation gaps, and third-form requests',()=>{
        const absent=record('absent'),viRecord=record('vi'),third=record('third');
        Object.assign(absent.psiBigDataMeta!,{rosterMatchStatus:'not_submitted'});
        Object.assign(viRecord.psiBigDataMeta!,{languageCode:'VI'});
        Object.assign(third.psiBigDataMeta!,{formCode:'PSI-RA-02',siteImprovementRequest:'합성 요청'});
        const result=learningRows([record('d'),record('d'),absent,viRecord,third]);
        expect(result).toMatchObject({blocked:2,absent:1});
        expect(learningSummary(result.rows)).toMatchObject({requests:1,usable:0,total:2,review:1,reasons:[{reason:'번역 확인',n:1}]});
        expect(Object.keys(fieldQuestions)).toHaveLength(12);
    });
});
