import {describe,it,expect} from 'vitest';
import type {WorkerRecord} from '../types';
import {instantAnalysis} from '../utils/instantAnalysis';
import {previewEvidence,reviewEvidence,correctedEvidence,readEvidence,readWorkspaceEvidence} from '../utils/psiEvidence';
import {normalizePsiRa02Metadata} from '../utils/psiRa02V22';
import {applyPaperCorrection,extractWorkspaceAnalyticsRecords} from '../utils/psiPaperReview';
import {resolveRecordVerificationState} from '../utils/analyticsVerificationScope';

const old=(id:string,formCode='FORM-1',answer='안전모 착용')=>({
    id,siteId:'test',date:'2026-01-05',language:'KO',
    handwrittenAnswers:['3층','발판 미설치','중','안전대 체결',answer].map((answerText,i)=>({
        questionNumber:String(i+1),answerText,koreanTranslation:'',
    })),
    psiBigDataMeta:{formCode,submissionCompleteness:'full',needsHumanReview:false},
    secondPassStatus:'DONE',
} as unknown as WorkerRecord);
const third=(id:string)=>({...old(id,'PSI-RA-02'),ra02Metadata:{
    formCode:'PSI-RA-02',q2SelectedHazards:['fall','fall','caught'],q2ValidationStatus:'valid',
    q3SiteCheckNeed:'needed',q4SiteRequest:'합성 요청',q4Status:'provided',
}} as WorkerRecord);
const summary=(list:WorkerRecord[])=>instantAnalysis(previewEvidence(list).rows,()=>undefined);
const sample=(records:WorkerRecord[])=>({text:async()=>JSON.stringify({records})} as File);

describe('instant AI statistics',()=>{
    it('separates readable expressions by form and never treats automated checks as approval',()=>{
        const approved=old('c');
        approved.reviewStatus='APPROVED';
        const normal=old('p');
        expect(resolveRecordVerificationState(normal)).toBe('unverified');
        const res=summary([normal,approved,old('s','PSI-RA-01','')]);
        expect(res).toMatchObject({size:3,pending:2,checked:1});
        expect(res.forms[0].items[0]).toMatchObject({all:{yes:2,total:2},checked:{total:1},pending:{total:1}});
        expect(res.forms[1].items[0].all.total).toBe(0);
        expect(res.forms[1].items[1].all.rate).toBe('산출 보류');
    });
    it('counts Q4 entries before adjudication without inventing a confirmed request or action',()=>{
        const record=third('test');
        const s=summary([record]);
        expect(s).toMatchObject({pendingRequests:1,confirmedRequests:0});
        expect(s.hazards.map(h=>h[1])).toEqual([1,1]);
        expect(s.forms[0].items.map(m=>m.all.yes)).toEqual([1,1,0]);
        expect(JSON.stringify(s)).not.toContain('합성 요청');
        const after=summary([{...record,handwrittenAnswers:reviewEvidence(record,'request')}]);
        expect(after).toMatchObject({pendingRequests:0,confirmedRequests:1,checked:0});
        expect(summary([{...record,handwrittenAnswers:reviewEvidence(record,'no-request')}]))
            .toMatchObject({pendingRequests:0,confirmedRequests:0});
    });
    it('does not duplicate site requests as personal action or classify an unsplit transcription',()=>{
        const handwrittenAnswers=[{questionNumber:'4',answerText:'난간 설치 요청'}];
        const raw=third('request');
        raw.ra02Metadata=normalizePsiRa02Metadata({ra02Metadata:{q4SiteRequest:'난간 설치 요청'}},{handwrittenAnswers});
        expect(summary([raw]).forms[0].items.slice(1).map(m=>m.all.yes)).toEqual([1,0]);
        raw.ra02Metadata=normalizePsiRa02Metadata({ra02Metadata:{}},{handwrittenAnswers});
        expect(summary([raw]).forms[0].items.slice(1).map(m=>m.all.total)).toEqual([0,0]);
        raw.ra02Metadata!.q4Unseparated=false;
        raw.ra02Metadata!.q4PersonalAction=raw.ra02Metadata!.q4SiteRequest='난간 설치 요청';
        expect(summary([raw]).unresolvedQ4).toBe(1);
        expect(summary([raw]).forms[0].items[2].all.total).toBe(0);
    });
    it('holds structured values after an inline edit to the corresponding question',()=>{
        const before=third('edit');
        const after=applyPaperCorrection(before,{answers:[['1','3층',''],['2','',''],['3','',''],['4','','']],
            audit:[],editedAt:'2026-01-06',editedBy:'test'});
        const s=summary([after]);
        expect(s.hazards).toEqual([]);
        expect(s.forms[0].items.map(m=>m.all.total)).toEqual([0,0,0]);
        expect(s).toMatchObject({pendingRequests:0,unresolvedQ4:1,uncheckedHazards:1});
        expect(summary([before]).pendingRequests).toBe(1);
    });
    it('excludes rejections and leaves conflicting approval states pending',()=>{
        expect(summary([{...third('a'),reviewStatus:'REJECTED'}, {...third('b'),approvalState:'REJECTED'},
            {...third('c'),reviewStatus:'APPROVED',approvalState:'PENDING'}]))
            .toMatchObject({size:1,checked:0,pending:1,flagged:2});
    });
    it('keeps unknowns separate from actual zeroes and excludes invalid hazard selections',()=>{
        const r=third('a');
        r.ra02Metadata!.q2SelectedHazards=['none','fall'];
        r.ra02Metadata!.q3SiteCheckNeed='unknown';
        const s=summary([r]);
        expect(s.uncheckedHazards).toBe(1);
        expect(s.hazards).toEqual([]);
        expect(s.forms[0].items[0].all.total).toBe(0);
        expect(s.forms[0].items[2].all).toMatchObject({yes:0,total:1});
        expect(summary([old('missing','PSI-RA-02')]).forms[0].items[1].all.total).toBe(0);
    });
    it('holds duplicate IDs, ignores non-submission rows, and distinguishes quality warnings from failed records',async()=>{
        const list=[old('a'),old('a'),old('raw-psi-nonsub-1'),old('b'),old('c')];
        list[3].ocrErrorType='UNKNOWN';
        list[4].ocrErrorType='QUALITY';
        expect(previewEvidence(list)).toMatchObject({held:2,absent:1});
        expect(summary(list)).toMatchObject({size:1,pending:1,failed:1,quality:1});
        const workspace=await extractWorkspaceAnalyticsRecords([sample(list)]);
        expect(workspace.records.some(r=>r.id==='a')).toBe(false);
        expect(workspace.paperKeyByRecordId.a).toBeUndefined();
    });
    it('reads each monthly file just once and keeps duplicate handling identical across views',async()=>{
        let reads=0;
        const file={text:async()=>{
            reads++;
            return JSON.stringify({records:[old('a'),old('a'),{...third('b'),originalImage:'data:image/png;base64,AAAA'}]});
        }} as File;
        const {scope,records,paperKeyByRecordId}=await readWorkspaceEvidence([file],()=>{});
        expect(reads).toBe(1);
        expect(scope.held).toBe(2);
        expect(scope.rows[0].paper!.key).toBe(paperKeyByRecordId.b);
        expect(records.map(r=>r.id)).toEqual(['b']);
        expect(records[0].originalImage).toBe('');
    });
    it('recounts corrected rows exactly once and respects local review and undo',async()=>{
        const r=old('test'),other=old('other');
        const scope=await readEvidence([sample([r,other])],()=>{},true);
        expect(instantAnalysis(scope.rows,()=>undefined)).toMatchObject({size:2,pending:2});
        const changed=old('test','FORM-1','조심');
        const row=correctedEvidence(changed,scope.rows[0]);
        expect(row.pledgeAction).toBe(false);
        expect(row.paper).toEqual(scope.rows[0].paper);
        const s=instantAnalysis([row,scope.rows[1]],x=>x.id==='other'?'hold':'ok');
        expect(s).toMatchObject({size:1,checked:1,pending:0,flagged:1});
        expect(s.forms[0].items[1].all).toMatchObject({yes:0,total:1});
        expect(instantAnalysis([row],()=>undefined)).toMatchObject({size:1,pending:1});
    });
});
