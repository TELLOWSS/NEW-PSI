import type { WorkerRecord } from '../types';
import { voiceResponseType, formOf, writtenCause } from './psiEvidence';
import { getWorkerUuidValues } from './workerIdentity';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import { dimensions, independent, readCycle, held } from './learningCycle';
import { voiceQuestionNumber } from './workerVoiceReview';

const str=(x:unknown)=>typeof x==='string'?x.trim():'';
export function languageOf(r:WorkerRecord) {
    const s=str(r.psiBigDataMeta?.languageCode || r.ra02Metadata?.languageCode || r.ocrDocumentValidation?.languageCode || r.language).toUpperCase();
    return /^KO(-|$)|^한국어$/.test(s)?'KO':/^[A-Z]{2}$/.test(s)?s:'UNKNOWN';
}
export function reviewReason(r:WorkerRecord) {
    const meta=r.psiBigDataMeta;
    if(meta?.mistranslatedFormFlag===true || (Array.isArray(meta?.reviewReasons) && meta.reviewReasons.includes('구양식오역영향의심')))return '오역 의심';
    const lang=languageOf(r);
    if(lang==='UNKNOWN')return '언어 확인';
    const form=formOf(r);
    if(form!=='FORM-1' && form!=='PSI-RA-01')return '양식·요청 확인';
    const pair=[4,5].map(n=>(r.handwrittenAnswers||[]).filter(a=>voiceQuestionNumber(a.questionNumber)===n));
    if(pair.some(rows=>rows.length!==1 || !str(rows[0].answerText)))return '원문 누락·중복';
    if(lang!=='KO' && pair.some(rows=>!str(rows[0].koreanTranslation)))return '번역 확인';
    return '판독 확인';
}
const monthKey=(r:WorkerRecord)=>{
    const value=str(r.date).slice(0,10);
    return /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
        new Date(value).toISOString().slice(0,10)===value ? value.slice(0,7) : '월 미확인';
};
export function learningRows(records: readonly WorkerRecord[]) {
    const ids=new Map<string,number>();
    for(const r of records) ids.set(r.id,(ids.get(r.id)||0)+1);
    const usable=records.filter(r=>str(r.id)&&ids.get(r.id)===1);
    const rows=usable.filter(r=>!isNonSubmittedRecord(r)).map(record=>{
        const label=voiceResponseType(record);
        const m=record.psiBigDataMeta;
        const site=str(record.siteId)||str(m?.siteId);
        const keys=getWorkerUuidValues(record);
        const key=site && (!str(m?.siteId) || str(m?.siteId)===site) && keys.length===1 ? JSON.stringify([site,keys[0]]) : '';
        const cycle=readCycle(record);
        return {record,key,label,cause:writtenCause(record),form:formOf(record),lang:languageOf(record),month:monthKey(record),cycle,
            reason:label==='원문 확인'?reviewReason(record):'',trade:str(record.jobField),phase:str(m?.projectPhase)};
    });
    return {rows,blocked:records.length-usable.length,absent:usable.length-rows.length};
}
export type LearningRow=ReturnType<typeof learningRows>['rows'][number];
function count<T>(rows:T[], test:(x:T)=>unknown) { return rows.reduce((n,r)=>n+Number(!!test(r)),0); }
const by=<T,>(rows:T[],get:(r:T)=>string)=>{
    const buckets=new Map<string,T[]>();
    for(const row of rows) {
        const key=get(row);
        if(!buckets.has(key))buckets.set(key,[]);
        buckets.get(key)!.push(row);
    }
    return buckets;
};
const legacy=(r:LearningRow)=>r.form==='FORM-1'||r.form==='PSI-RA-01';
const pledge=(r:LearningRow)=>r.label==='두 답 모두'||r.label==='다짐에만';
function writingTrend(rows:LearningRow[]) {
    const patterns:Record<string,number>={};
    for(const person of by(rows.filter(r=>r.key && r.month!=='월 미확인'),r=>r.key).values()){
        const months=by(person,r=>r.month);
        const first=[...months.keys()].sort();
        for(const m of first){
            const seq=[0,1,2].map(i=>{
                const date=new Date(m+'-01T00:00:00Z');
                date.setUTCMonth(date.getUTCMonth()+i);
                const found=months.get(date.toISOString().slice(0,7));
                return found?.length===1?found[0]:undefined;
            });
            const a=seq[0];
            if(!a || [a.trade,a.phase,a.lang].some(x=>!x || /^(미확인|미상|미분류|미지정|기타|unknown|-)$/i.test(x)) || !legacy(a) || seq.some(r=>!r || r.reason || r.form!==a.form ||
                r.lang!==a.lang || r.trade!==a.trade || r.phase!==a.phase))continue;
            const pattern=seq.map(r=>pledge(r!)?'1':'0').join('');
            patterns[pattern]=(patterns[pattern]||0)+1;
            break;
        }
    }
    return patterns;
}
function writing(rows:LearningRow[]){
    const classified=rows.filter(r=>legacy(r) && !r.reason);
    return {total:rows.length,review:count(rows,r=>r.reason),usable:classified.length,
        planOnly:count(classified,r=>r.label==='대책에만'),pledge:count(classified,pledge),
        both:count(classified,r=>r.label==='두 답 모두'),requests:count(rows,r=>r.label==='현장 요청 기재')};
}
function writingSeries(rows:LearningRow[]) {
    return (['FORM-1','PSI-RA-01'] as const).map(form=>{
        const submitted=rows.filter(r=>r.form===form && r.month!=='월 미확인');
        return {form,months:[...by(submitted,r=>r.month)].map(([month,g])=>{
            const classified=g.filter(r=>r.cause!==undefined && !r.reason);
            return {month,total:g.length,n:classified.length,cause:count(classified,r=>r.cause),
                plan:count(classified,r=>r.label==='대책에만'||r.label==='두 답 모두'),
                pledge:count(classified,pledge),both:count(classified,r=>r.cause && pledge(r))};
        }).sort((a,b)=>a.month.localeCompare(b.month))};
    });
}

export function learningSummary(rows:LearningRow[]) {
    const all=writing(rows);
    const active=rows.flatMap(r=>r.cycle?.accepted.length?[r.cycle]:[]);
    const complete=active.filter(c=>c.before && c.after && c.transfer);
    const improved=complete.filter(c=>!independent(c.before!));
    const stable=complete.filter(c=>independent(c.before!));
    const sustained=(c:typeof complete[number])=>independent(c.after!) && independent(c.transfer!);
    const lessons=active.filter(c=>c.after);
    const observations=lessons.filter(c=>c.field && c.field.result!=='unable_to_verify');
    const confirmed=active.filter(c=>c.before);
    const initiallyGuided=count(confirmed,c=>!independent(c.before!));
    const rate=(list:typeof complete,stage:'before'|'transfer')=>count(list,c=>independent(c[stage]!));
    return {
        ...all,writingSeries:writingSeries(rows),
        byLanguage:[...by(rows,r=>r.lang).entries()].map(([code,g])=>({code,...writing(g)})).sort((a,b)=>b.total-a.total),
        languageGroups:['KO','other','UNKNOWN'].map(code=>({code,...writing(rows.filter(r=>code==='other'?!['KO','UNKNOWN'].includes(r.lang):r.lang===code))})),
        reasons:[...by(rows.filter(r=>r.reason),r=>r.reason)].map(([reason,g])=>({reason,n:g.length})).sort((a,b)=>b.n-a.n),
        months:[...by(rows,r=>r.month)].map(([month,g])=>({month,...writing(g)})).sort((a,b)=>a.month.localeCompare(b.month)),
        linked:count(rows,r=>r.key),patterns:writingTrend(rows),
        assigned:active.length,invalid:count(rows,r=>!r.cycle),
        waiting:count(active,c=>held(c.accepted.at(-1)!)),interpreted:count(active,c=>c.accepted.some(e=>e.interpreter)),
        responseLanguages:[...by(active,c=>c.accepted[0].language)].map(([code,g])=>({code,started:g.length,complete:count(g,c=>c.transfer)})),
        base:confirmed.length,lessons:lessons.length,complete:complete.length,
        initiallyGuided,initiallyIndependent:confirmed.length-initiallyGuided,
        improved:count(improved,sustained),guidedTotal:improved.length,
        retained:count(stable,sustained),stableTotal:stable.length,
        selfBefore:rate(complete,'before'),selfAfter:count(complete,c=>independent(c.after!)),selfLater:rate(complete,'transfer'),
        items:dimensions.map(d=>({dimension:d,values:(['before','after','transfer'] as const).map(t=>count(complete,c=>c[t]![d]==='independent'))})),
        observed:observations.length,positive:count(observations,c=>c.field?.result==='observed_safe'),
        unobserved:count(lessons,c=>c.field?.result==='unable_to_verify'),
        linkedPositive:count(complete,c=>sustained(c) && c.field?.result==='observed_safe'),
    };
}
export type LearningSummary=ReturnType<typeof learningSummary>;
