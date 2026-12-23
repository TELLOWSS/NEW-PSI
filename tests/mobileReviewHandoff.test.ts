import {describe,it,expect} from 'vitest';
import {captureBundle,decodeHandoff,referenceBundle} from '../utils/mobileReviewHandoff';
import {protectPaperHandoff,openPaperHandoff} from '../utils/encryptedLocalBackupArchive';
import {readWorkspaceEvidence} from '../utils/psiEvidence';
import type {WorkerRecord} from '../types';

const fixture=(id:string)=>({id,siteId:'qa',name:'합성참여자',date:'2026-11-09',language:'KO',jobField:'QA',
    filename:'private-filename',originalImage:'data:image/png;base64,QUJD',reviewStatus:'APPROVED',
    workerUuid:'private-uuid',correctionHistory:[{actor:'private-actor'}],
    handwrittenAnswers:[{questionNumber:'4',answerText:'합성답변',koreanTranslation:'',evidenceReview:{decision:'request'}}],
    psiBigDataMeta:{formCode:'FORM-1'}} as unknown as WorkerRecord);
const password='synthetic-passphrase';
describe('mobile capture and reference transfer',()=>{
    it('keeps the original and resets the review copy, never carrying over approvals or private audit data',async()=>{
        const r=fixture('photo');
        r.ra02Metadata={proxyWriterName:'private-writer',signatureVerified:true} as WorkerRecord['ra02Metadata'];
        const data=captureBundle([r]);
        expect(JSON.stringify(data)).not.toMatch(/private-|evidenceReview|APPROVED|signatureVerified/);
        const text=await protectPaperHandoff(JSON.stringify(data),password);
        expect(text).not.toMatch(/합성|image\/png|filename/);
        const opened=decodeHandoff(await openPaperHandoff(new Blob([text]),password));
        if(opened.kind!=='captures')throw Error();
        const ws=await readWorkspaceEvidence([opened.file],()=>{});
        expect(ws.scope.rows[0].paper?.hasImage).toBe(true);
        expect(ws.records[0].originalImage).toBe('');
        expect(ws.scope.rows[0].approved).toBe(false);
        expect(r.reviewStatus).toBe('APPROVED');
        expect(r.originalImage).toBeTruthy();
    });
    it('rejects a wrong password and damaged payload before a workspace is opened',async()=>{
        const text=await protectPaperHandoff('{"kind":"test"}',password);
        await expect(openPaperHandoff(new Blob([text]),'another-password')).rejects.toThrow();
        const packet=JSON.parse(text);
        packet.ciphertext=(packet.ciphertext[0]==='A'?'B':'A')+packet.ciphertext.slice(1);
        await expect(openPaperHandoff(new Blob([JSON.stringify(packet)]),password)).rejects.toThrow();
    });
    it('rejects duplicate scans, mixed sites, missing originals, unsupported formats and incomplete packets',()=>{
        const r=fixture('a'),other=fixture('b');
        expect(()=>captureBundle([r,other])).toThrow();
        expect(()=>captureBundle([r,{...other,siteId:'b',originalImage:'data:image/png;base64,REVG'}])).toThrow();
        expect(()=>captureBundle([{...r,originalImage:''}])).toThrow();
        expect(()=>decodeHandoff({kind:'captures',records:[r],count:2})).toThrow();
        expect(()=>decodeHandoff({kind:'references',count:1,workers:[{workerName:'qa',sigDataUri:'data:image/svg+xml;base64,QUJD'}]})).toThrow();
    });
    it('transfers selected references without local folders or inferred identity',async()=>{
        const exported=await referenceBundle([{id:'1',workerName:'가상',normalizedName:'가상',
            rawFolder:'private-folder',standardTrade:'공종',sigDataUri:'data:image/png;base64,QUJD'}]);
        expect(JSON.stringify(exported)).not.toContain('private-folder');
        const result=decodeHandoff(exported);
        if(result.kind!=='references')throw Error();
        expect(result.bank.entries[0]).toMatchObject({workerName:'가상',standardTrade:'공종'});
        expect(result.bank.totalWorkers).toBe(1);
    });
});
