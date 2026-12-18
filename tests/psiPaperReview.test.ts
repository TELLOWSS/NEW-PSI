import {describe,expect,it} from 'vitest';
import type {WorkerRecord} from '../types';
import {readEvidence} from '../utils/psiEvidence';
import {encodeDecisions,finalExports,mergeDecisions,paperContent} from '../utils/psiPaperReview';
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
});
