import type {WorkerRecord} from '../types';

export const verdictLabels = {ok:'대조 일치',flag:'수정 필요',hold:'보류'} as const;
export type Verdict = keyof typeof verdictLabels;
export type Decisions = Map<string,Verdict>;
export type Paper = {key:string; file:number; row:number; review:boolean; hasImage:boolean};

const str=(a:unknown)=>typeof a==='string'?a.trim():'';
export function finalExports(files:File[]){
    return files.filter(f=>/(?:^|\/)[^/]*roster_final\/psi_import_ready\.json$/i.test(f.webkitRelativePath))
        .sort((a,b)=>a.webkitRelativePath.localeCompare(b.webkitRelativePath,'ko'));
}

// PSI-review-v1 is shared with the offline desk. Bind both the scan and the exact displayed answers.
export async function paperContent(r:WorkerRecord) {
    const m=r.psiBigDataMeta!;
    const answers=r.handwrittenAnswers.map(a=>[str(String(a.questionNumber??'')),str(a.answerText),str(a.koreanTranslation)]);
    const src=str(r.originalImage);
    const text=JSON.stringify([r.id,r.siteId,r.date,r.jobField,m.pageIndex,m.formCode,m.languageCode,answers,src]);
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    const key=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    const image=/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=\s]+$/i.test(src)?src:'';
    return {key,image,answers};
}

export function encodeDecisions(d:Decisions){
    return JSON.stringify({schema:'psi-local-review-v1',decisions:[...d]});
}
export function mergeDecisions(text:string,prior:Decisions,allowed:Set<string>){
    const data=JSON.parse(text);
    if(data?.schema!=='psi-local-review-v1'||!Array.isArray(data.decisions)) throw Error();
    const next=new Map(prior);
    let skipped=0,conflicts=0;
    for(const pair of data.decisions){
        if(!Array.isArray(pair)||pair.length!==2) throw Error();
        const [k,v]=pair;
        if(typeof k!=='string'||!/^[a-f0-9]{64}$/.test(k)||typeof v!=='string'||!Object.hasOwn(verdictLabels,v))throw Error();
        if(!allowed.has(k)){skipped++;continue;}
        if(next.has(k)&&next.get(k)!==v){conflicts++;continue;}
        next.set(k,v as Verdict);
    }
    return {next,skipped,conflicts};
}

export function downloadText(text:string,name:string,mime:string){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}));
    a.download=name;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
