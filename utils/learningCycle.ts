import type { WorkerLearningCheck, WorkerRecord, LearningPhase, WorkerPracticeVerificationEvent } from '../types';
import { getKoreanCalendarDay } from './monthlyFieldFollowup';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import { getWorkerUuidValues } from './workerIdentity';
import { validatePracticeVerificationEvent } from './practiceVerification';

export const phases = {before:'교육 전', after:'교육 직후', transfer:'다음 작업'} as const;
export const dimensions = ['purpose','hazard','action'] as const;
export const dimensionNames = {purpose:'작성 목적',hazard:'위험과 원인',action:'예방 행동'};
export const answers = {independent:'스스로 설명', guided:'단서 후 설명', unknown:'확인 보류'};
export const channels = {speech:'말', writing:'글', drawing:'그림·지목'};
export const day = (t:string) => Number.isFinite(Date.parse(t)) ? getKoreanCalendarDay(new Date(t)) : '';
export const independent = (c:WorkerLearningCheck) => dimensions.every(d=>c[d]==='independent');
export const held = (c:WorkerLearningCheck) => dimensions.some(d=>c[d]==='unknown');
const validText = (v:unknown,min:number,max:number) => typeof v==='string' && v.trim().length>=min && v.length<=max;
const validPractice = (record:WorkerRecord,e:WorkerPracticeVerificationEvent) => {
    const events = record.practiceVerificationEvents || [];
    try { return Boolean(e?.id && events.filter(x=>x?.id===e.id).length===1 &&
        !validatePracticeVerificationEvent(e,events.slice(0,events.indexOf(e)),record.riskFollowupEvents).length); } catch { return false; }
};
export function availableEducation(record:WorkerRecord, from:string) {
    return (Array.isArray(record.practiceVerificationEvents)?record.practiceVerificationEvents:[]).filter(e=>e?.stage==='education' && e.result==='delivered' &&
        Date.parse(e.timestamp)>Date.parse(from) && validPractice(record,e));
}
export function nextPhase(checks:WorkerLearningCheck[]):LearningPhase | undefined {
    const last=checks.at(-1);
    if(!last) return 'before';
    if(held(last)) return last.phase;
    return last.phase==='before'?'after':last.phase==='after'?'transfer':undefined;
}
function validate(record:WorkerRecord, previous:WorkerLearningCheck[], c:WorkerLearningCheck) {
    const last=previous.at(-1);
    if(!c || !validText(c.id,1,100) || previous.some(x=>x.id===c.id) || previous.length>=30 ||
        !c.phase || c.phase!==nextPhase(previous)) return '같은 평가 기록에서 진행 순서를 확인해 주세요.';
    if(!validText(c.actor,2,80) || !validText(c.evidence,8,500)) return '확인자와 실제 답변 근거를 8자 이상 적어 주세요.';
    if(!day(c.timestamp) || Date.parse(c.timestamp)>Date.now()+60000 ||
       (last && Date.parse(c.timestamp)<=Date.parse(last.timestamp))) return '기록 시각과 순서를 확인해 주세요.';
    if(c.participantConfirmed!==true || getWorkerUuidValues(record).length>1) return '같은 근로자인지 확인하세요. 식별자가 충돌하면 먼저 정정하세요.';
    if(!/^[A-Z]{2}$|^OTHER$/.test(c.language) || !Object.hasOwn(channels,c.channel) || typeof c.interpreter!=='boolean' ||
       dimensions.some(d=>!Object.hasOwn(answers,c[d]))) return '응답 언어, 전달 방법, 세 항목을 모두 확인해 주세요.';
    if(c.phase==='after') {
        const before=previous.find(x=>x.phase==='before'&&!held(x));
        const instruction=before && availableEducation(record,before.timestamp).find(e=>e.id===c.educationId);
        if(!instruction || Date.parse(instruction.timestamp)>=Date.parse(c.timestamp) || day(instruction.timestamp)!==day(c.timestamp))
            return '교육 전 확인 이후에 등록한 오늘의 교육 전달 이력을 연결하세요.';
    }
    if(c.phase==='transfer') {
        const after=previous.find(x=>x.phase==='after'&&!held(x));
        if(!after || day(after.timestamp)>=day(c.timestamp) || c.newTask!==true)
            return '교육 다음 날부터 다른 작업 장면을 제시한 뒤 확인해 주세요.';
    }
    return '';
}

// A sequence belongs to one assessment. A name or inferred match never joins two records.
export function readCycle(record:WorkerRecord) {
    const accepted:WorkerLearningCheck[]=[];
    const entries=record.learningChecks ?? [];
    if(!Array.isArray(record.practiceVerificationEvents ?? []) || !Array.isArray(entries) || entries.length>30 || isNonSubmittedRecord(record)) return null;
    for(const c of entries) {
        if(validate(record,accepted,c)) return null;
        accepted.push(c);
    }
    const at=(phase:LearningPhase)=>accepted.find(c=>c.phase===phase && !held(c));
    const before=at('before'), after=at('after'), transfer=at('transfer');
    const lesson=after && record.practiceVerificationEvents?.find(e=>e?.id===after.educationId);
    const field=after && lesson && (record.practiceVerificationEvents || []).filter(e=>
        (e?.stage==='field_check' || e?.stage==='recheck') && e.learningCheckId===after.id &&
        e.questionNumber===lesson.questionNumber && Date.parse(e.timestamp)>Date.parse(after.timestamp) && validPractice(record,e))
        .sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp))[0];
    return {accepted,before,after,transfer,lesson,field,next:nextPhase(accepted)};
}
export function recordCheck(record:WorkerRecord, check:WorkerLearningCheck):WorkerRecord {
    const cycle=readCycle(record);
    if(!cycle) throw Error('미제출 또는 기존 이력의 불일치 여부를 먼저 확인하세요.');
    const error=validate(record,cycle.accepted,check);
    if(error) throw Error(error);
    return {...record,learningChecks:[...cycle.accepted,check],auditTrail:[...(record.auditTrail||[]),
        {stage:'action',timestamp:check.timestamp,actor:check.actor,note:'위험성평가 이해 확인 · '+phases[check.phase]+(held(check)?' · 판정 보류':'')}]};
}
