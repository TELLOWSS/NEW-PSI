import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { WorkerRecord, WorkerLearningCheck, WorkerPracticeVerificationEvent } from '../types';
import { mapUserRolePresetToDashboardAudience } from '../utils/userRolePresetUtils';
import { assessmentSite, evidenceStats, nextStep, repeatAssessments } from '../utils/learningEvidence';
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
    it('distinguishes early observations, later practice, correction and ambiguous evidence',()=>{
        const event:WorkerPracticeVerificationEvent={...lesson,id:'safe',stage:'field_check',result:'observed_safe',
            timestamp:time(26),evidenceReference:'ref',learningCheckId:after.id};
        const row=(...events:WorkerPracticeVerificationEvent[])=>learningRows([{...complete('one'),practiceVerificationEvents:[lesson,...events]}]).rows[0];
        const early=row({...event,timestamp:time(3)});
        expect(nextStep(early)).toBe('observe');
        expect(evidenceStats([early])).toMatchObject({complete:1,prompted:1,gained:1,pending:1,positive:0});
        const ok=row(event);
        expect(nextStep(ok)).toBe('done');
        expect(evidenceStats([ok])).toMatchObject({positive:1,followup:0,languages:[{name:'VI',positive:1}]});
        expect(JSON.stringify(evidenceStats([ok]))).not.toContain('합성관리');
        const correction={...event,id:'late',timestamp:time(28),result:'correction_required' as const,nextCheckDueDate:'2026-10-05'};
        expect(nextStep(row(event,correction))).toBe('correct');
        expect(evidenceStats([row(event,correction)])).toMatchObject({correction:1,positive:0});
        for(const alt of [{timestamp:time(24)},{questionNumber:5 as const},{evidenceReference:''},{learningCheckId:'other'}]){
            expect(evidenceStats([row({...event,...alt})]).positive).toBe(0);
        }
        expect(evidenceStats([row(event,{...event,id:'tie'})]).positive).toBe(0);
    });
    it('partitions each learning item and separates initially independent, incomplete and held cases',()=>{
        const changed=(id:string,a:'guided'|'independent',t:'guided'|'independent',prompt=true)=>
            recordCheck(recordCheck(start(id,prompt),{...after,purpose:a}),{...transfer,purpose:t});
        const group=[complete('a'),changed('b','guided','independent'),changed('c','independent','guided'),
            changed('d','guided','guided'),changed('e','independent','guided',false),start('f'),recordCheck(record('g'),{...before,action:'unknown'})];
        const rows=learningRows(group).rows;
        const stats=evidenceStats(rows);
        expect(stats).toMatchObject({started:7,complete:5,prompted:4,gained:1,positive:0});
        expect(stats.items[0]).toMatchObject({base:4,gained:1,late:1,lost:1,guided:1,slipped:1});
        expect(nextStep(rows[2])).toBe('explain');
        expect(nextStep(rows[6])).toBe('retry');
        expect(stats.queue.reduce((n,q)=>n+q.total,0)).toBe(7);
    });
    it('uses one first/latest pre-training comparison per verified person and rejects mismatches',()=>{
        const cycle=(i:number,prompt:boolean)=>{
            const r=complete(String(i),prompt);
            const shift=(stamp:string)=>new Date(Date.parse(stamp)+i*48*3600000).toISOString();
            return {...r,workerUuid:'synthetic-only',date:'2026-10-0'+(i*2+1),
                learningChecks:r.learningChecks!.map(c=>({...c,timestamp:shift(c.timestamp)})),
                practiceVerificationEvents:r.practiceVerificationEvents!.map(e=>({...e,timestamp:shift(e.timestamp)}))};
        };
        const a=cycle(0,true), b=cycle(1,false), c=cycle(2,true);
        const compare=(...records:WorkerRecord[])=>repeatAssessments(learningRows(records).rows);
        expect(compare(b,a).up).toBe(1);
        expect(compare(b,c).down).toBe(1);
        expect(compare(b,c,a)).toMatchObject({up:0,guided:1});
        for(const alt of [{date:a.date},{jobField:'기타'},{workerUuid:undefined},{siteId:'other'},{worker_uuid:'conflict'},
            {psiBigDataMeta:{...b.psiBigDataMeta!,formCode:'PSI-RA-01' as const}},
            {practiceVerificationEvents:[{...b.practiceVerificationEvents[0],questionNumber:3 as const}]}]){
            expect(compare(a,{...b,...alt} as WorkerRecord).pairs).toHaveLength(0);
        }
        expect(assessmentSite({...a,psiBigDataMeta:{...a.psiBigDataMeta!,siteId:'conflict'}})).toBe('');
    });
    it('groups site chiefs and managers in the same field view',()=>{
        expect(mapUserRolePresetToDashboardAudience('site-chief')).toBe('manager');
        expect(mapUserRolePresetToDashboardAudience('manager')).toBe('manager');
        expect(mapUserRolePresetToDashboardAudience('hq')).toBe('executive');
    });
    it('compares the same readable items within one form and month only',()=>{
        const a=record('one');
        a.handwrittenAnswers![1].answerText='난간 미설치';
        const b=record('two','02');
        b.handwrittenAnswers![1].answerText='';
        const c=record('three','01');
        c.psiBigDataMeta!.formCode='PSI-RA-01';
        const third=record('four');
        third.psiBigDataMeta!.formCode='PSI-RA-02';
        const result=summary([a,b,c,third]).writingSeries;
        expect(result[0].months).toMatchObject([{month:'2026-01',total:1,n:1,cause:1,plan:1,pledge:1,both:1},
            {month:'2026-02',total:1,n:0,cause:0,pledge:0}]);
        expect(result[1].months).toMatchObject([{n:1,cause:0}]);
    });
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
