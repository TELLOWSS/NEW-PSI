import type { WorkerRecord } from '../types';
import { dimensions, day, held, independent } from './learningCycle';
import type { LearningRow } from './learningSummary';

export const learningViews = { hq: '경영진·본사', field: '현장소장·관리자' } as const;
export type LearningView = keyof typeof learningViews;
export const steps = {
    correct:'행동 보완', retry:'답변 재확인', teach:'교육·직후 확인', transfer:'다음 작업 확인',
    observe:'실천 관찰', explain:'다시 설명', start:'교육 전 확인', done:'확인 완료', invalid:'이력 점검'
} as const;
export type Step = keyof typeof steps;

const text = (v:unknown) => typeof v==='string' ? v.trim() : '';
export function assessmentSite(record:WorkerRecord) {
    const id=text(record.siteId), meta=text(record.psiBigDataMeta?.siteId);
    if(id && meta && id!==meta) return '';
    return id || meta;
}

// The latest linked observation must follow the different-task interview.
// A same-day classroom demonstration cannot establish transfer to field practice.
export function observedLater(row:LearningRow) {
    const c=row.cycle;
    if(!c?.transfer || !c.field || Date.parse(c.field.timestamp)<=Date.parse(c.transfer.timestamp)) return;
    const tied=row.record.practiceVerificationEvents?.filter(e=>e &&
        (e.stage==='field_check'||e.stage==='recheck') && e.learningCheckId===c.after?.id &&
        e.questionNumber===c.lesson?.questionNumber && Date.parse(e.timestamp)>=Date.parse(c.field!.timestamp));
    return tied?.length===1 ? c.field : undefined;
}
export function nextStep(row:LearningRow):Step {
    const c=row.cycle;
    if(!c) return 'invalid';
    if(c.field?.result==='correction_required') return 'correct';
    const last=c.accepted.at(-1);
    if(last && held(last)) return 'retry';
    if(!c.before) return 'start';
    if(!c.after) return 'teach';
    if(!c.transfer) return 'transfer';
    if(!independent(c.transfer)) return 'explain';
    if(observedLater(row)?.result!=='observed_safe') return 'observe';
    return 'done';
}
function count<T>(list:T[], match:(v:T)=>unknown){ return list.filter(match).length; }
function groups(rows:LearningRow[],key:(r:LearningRow)=>string) {
    const map=new Map<string,LearningRow[]>();
    for(const r of rows){
        const k=key(r);
        if(!map.has(k)) map.set(k,[]);
        map.get(k)!.push(r);
    }
    return map;
}

function proof(rows:LearningRow[]) {
    const started=rows.filter(r=>r.cycle?.accepted.length);
    const complete=started.filter(r=>r.cycle?.transfer);
    const prompted=complete.filter(r=>!independent(r.cycle!.before!));
    const gained=prompted.filter(r=>independent(r.cycle!.after!) && independent(r.cycle!.transfer!));
    const seen=gained.map(observedLater);
    const positive=count(seen,e=>e?.result==='observed_safe');
    const correction=count(seen,e=>e?.result==='correction_required');
    return {total:rows.length,started:started.length,complete:complete.length,
        prompted:prompted.length,gained:gained.length,positive,correction,
        pending:gained.length-positive-correction,
        followup:count(started,r=>nextStep(r)!=='done')};
}

// Each site + verified UUID contributes at most one pair. Compare the first and last
// completed cycles, never a best pair or two observations of one assessment.
export function repeatAssessments(rows:LearningRow[]) {
    const pairs:{first:LearningRow;last:LearningRow}[]=[];
    let excluded=0;
    for(const person of groups(rows.filter(r=>r.key && r.cycle?.transfer),r=>r.key).values()){
        if(person.length<2) continue;
        person.sort((a,b)=>Date.parse(a.cycle!.before!.timestamp)-Date.parse(b.cycle!.before!.timestamp));
        const first=person[0], last=person[person.length-1];
        const known=[first.trade,first.phase,first.lang,first.form,first.cycle!.before!.language].every(x=>
            !!x && !/^(?:미확인|미상|미분류|미지정|기타|unknown|other|양식 충돌|-)$/i.test(x));
        if(!known || person.some((r,i)=>r.trade!==first.trade || r.phase!==first.phase ||
            r.form!==first.form || r.lang!==first.lang || r.cycle!.lesson?.questionNumber!==first.cycle!.lesson?.questionNumber ||
            r.cycle!.before!.language!==first.cycle!.before!.language || r.month==='월 미확인' || r.record.date.slice(0,10)>day(r.cycle!.before!.timestamp) ||
            (i>0 && (person[i-1].record.date.slice(0,10)>=r.record.date.slice(0,10) ||
                day(person[i-1].cycle!.transfer!.timestamp)>=day(r.cycle!.before!.timestamp))))){
            excluded++;continue;
        }
        pairs.push({first,last});
    }
    const change=(p:typeof pairs[number])=>Number(independent(p.last.cycle!.before!))-Number(independent(p.first.cycle!.before!));
    return {pairs,excluded,up:count(pairs,p=>change(p)>0),down:count(pairs,p=>change(p)<0),
        kept:count(pairs,p=>change(p)===0 && independent(p.first.cycle!.before!)),
        guided:count(pairs,p=>change(p)===0 && !independent(p.first.cycle!.before!))};
}
export function evidenceStats(rows:LearningRow[]) {
    const complete=rows.flatMap(r=>r.cycle?.transfer?[r.cycle]:[]);
    const items=dimensions.map(d=>{
        const initial=complete.filter(c=>c.before![d]==='guided');
        return {dimension:d,base:initial.length,
            gained:count(initial,c=>c.after![d]==='independent' && c.transfer![d]==='independent'),
            lost:count(initial,c=>c.after![d]==='independent' && c.transfer![d]==='guided'),
            late:count(initial,c=>c.after![d]==='guided' && c.transfer![d]==='independent'),
            guided:count(initial,c=>c.after![d]==='guided' && c.transfer![d]==='guided'),
            slipped:count(complete,c=>c.before![d]==='independent' && c.transfer![d]==='guided')};
    });
    const rollup=(list:LearningRow[],key:(r:LearningRow)=>string)=>Array.from(groups(list,key),
        ([name,items])=>({name,...proof(items)})).sort((a,b)=>b.followup-a.followup || b.total-a.total);
    return {...proof(rows),items,
        sites:rollup(rows,r=>assessmentSite(r.record)||'현장 미확인'),
        months:rollup(rows,r=>r.month).sort((a,b)=>b.name.localeCompare(a.name)),
        languages:rollup(rows.filter(r=>r.cycle?.accepted.length),r=>r.cycle!.before?.language||r.cycle!.accepted[0].language),
        queue:rollup(rows,nextStep),
    };
}
