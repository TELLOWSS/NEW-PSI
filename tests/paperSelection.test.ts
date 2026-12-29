import {describe,it,expect} from 'vitest';
import type {WorkerRecord} from '../types';
import {initialPlan,assessmentScope,sessionKey} from '../utils/assessmentRounds';
import {previewEvidence,type Evidence} from '../utils/psiEvidence';
import {paperSelection,registrationReview} from '../utils/paperSelection';

const make=(id:string,date:string,siteId='A',sessionRoundId='S')=>({
    id,date,siteId,sessionRoundId,workerUuid:id,jobField:id==='C'?'알폼':'철근',language:'KO',
    psiBigDataMeta:{formCode:'PSI-RA-02',submissionCompleteness:'full'},
    handwrittenAnswers:[],
} as unknown as WorkerRecord);
const records=[make('o','2026-10-30'),make('n','2026-11-30'),make('A','2026-12-28'),
    make('B','2026-12-28','A','separate'),make('C','2026-12-29')];
const input=previewEvidence(records).rows;
const plan={...initialPlan,months:['2026-10','2026-12']};
const paper=(r:Evidence)=>({...r,paper:{key:r.id,file:0,row:0,review:false,hasImage:false}});

describe('적용한 분석 조건과 영구 등록',()=>{
    it('keeps nonconsecutive months, filters and projected IDs in sync',()=>{
        const result=paperSelection(input,new Map(),plan,false);
        expect(result.rows.map(r=>r.id)).toEqual(['o','A','B','C']);
        expect(result.periods).toEqual(['2026-10','2026-12']);
        expect(paperSelection(input,new Map(),{...plan,trade:'알폼'},false).rows.map(r=>r.id)).toEqual(['C']);
        expect(paperSelection(input,new Map(),{...plan,form:'FORM-1'},false).rows).toEqual([]);
        expect(paperSelection(input,new Map(),{...plan,language:'ZZZ'},false).rows).toEqual([]);
    });
    it('keeps different sessions and sites apart even on a single day',()=>{
        const rows=previewEvidence([...records,make('z','2026-12-28','B')]).rows;
        const p={...plan,months:['2026-12'],session:sessionKey(rows[2])};
        const result=paperSelection(rows,new Map(),p,false);
        expect(result.rows.map(x=>x.id)).toEqual(['A','C']);
        expect(assessmentScope(rows,rows,records,p).rows.map(x=>x.id)).toEqual(['A','C']);
    });
    it('moves the analysis month of a makeup only for the targeted site and retains source dates',()=>{
        const rows=previewEvidence([...records,make('makeup','2027-01-02'),make('z','2027-01-02','B')]).rows;
        const links=[{site:'A',from:'2027-01-02',to:'2026-12-28',reason:'강설'}];
        const result=paperSelection(rows,new Map(),{...plan,links,unit:'day'},false);
        expect(result.rows.at(-1)).toMatchObject({id:'makeup',day:'2027-01-02',month:'2026-12'});
        expect(rows.at(-2)?.month).toBe('2027-01');
        expect(result.included.has('z')).toBe(false);
    });
    it('excludes pending/held/failed and lets only verified new IDs through once',()=>{
        const rows=input.map(paper);
        const approved=paperSelection(rows,new Map([['o','ok'],['B','flag'],['A','hold'],['C','ok']]),plan,true);
        expect(approved.rows.map(x=>x.id)).toEqual(['o','C']);
        const decisions=new Map([['o','ok'],['C','ok']] as const);
        const first=registrationReview(records,[records[0]],approved.rows,decisions);
        expect(first.fresh.map(x=>x.id)).toEqual(['C']);
        expect(first.same).toBe(1);
        const second=registrationReview(records,[records[0],{...records[4],jobField:'다른 공종'}],approved.rows,decisions);
        expect(second.conflict).toBe(1);
        expect(second.fresh).toEqual([]);
        expect(registrationReview([...records,records[4]],[records[0]],approved.rows,decisions).fresh).toEqual([]);
        expect(paperSelection([{...rows[0],failed:true}],decisions,plan,true).rows).toHaveLength(0);
    });
});
