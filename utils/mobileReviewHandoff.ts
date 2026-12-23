import type {WorkerRecord} from '../types';
import {formOf} from './psiEvidence';
import {parseSignaturePackJson, type SignatureReferenceEntry} from './signatureReferenceBank';
import {isNonSubmittedRecord} from './nonSubmissionGuidance';

const photo=/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i;
const maxSize=24*1024*1024;
export function isCapture(r:WorkerRecord) {
    return !!r.id?.trim() && !!r.originalImage && /^data:image\/(?:png|jpeg|webp);base64,/i.test(r.originalImage)
        && !isNonSubmittedRecord(r) && (!r.ocrErrorType || r.ocrErrorType==='QUALITY');
}

function checkGroup<T>(items:T[],key:(v:T)=>string) {
    if(!items.length || items.length>30) throw Error('한 번에 1~30건을 선택하세요.');
    if(new Set(items.map(key)).size!==items.length) throw Error('같은 항목이 중복되었습니다. 선택을 확인하세요.');
}

export function captureBundle(records:WorkerRecord[]) {
    checkGroup(records,r=>r.id.trim());
    checkGroup(records,r=>r.originalImage!);
    if(new Set(records.map(r=>r.siteId || r.psiBigDataMeta?.siteId || '')).size>1)
        throw Error('현장별로 나누어 선택하세요.');
    if(records.reduce((n,r)=>n+(r.originalImage?.length||0),0)>maxSize)
        throw Error('24MB를 넘습니다. 촬영분을 나누어 선택하세요.');
    return {kind:'captures',count:records.length,records:records.map(r=>{
        if(!isCapture(r)||!photo.test(r.originalImage!)) throw Error('원본이 없거나 지원하지 않는 이미지입니다.');
        const m=r.psiBigDataMeta;
        const a=r.ra02Metadata;
        // Only transfer the review copy. Keep approvals, worker IDs, notes and history on the source device.
        return {
            id:r.id,date:r.date,siteId:r.siteId,name:r.name,nationality:r.nationality,jobField:r.jobField,
            language:r.language,originalImage:r.originalImage,ocrErrorType:r.ocrErrorType,
            reviewStatus:'PENDING',pendingStructuredQuestions:r.pendingStructuredQuestions,
            handwrittenAnswers:(r.handwrittenAnswers||[]).map(({questionNumber,answerText,koreanTranslation})=>
                ({questionNumber,answerText,koreanTranslation})),
            ra02Metadata:a && {
                formCode:a.formCode,revision:a.revision,languageCode:a.languageCode,writingMode:a.writingMode,
                q1WorkLocation:a.q1WorkLocation,q1WorkTask:a.q1WorkTask,q2SelectedHazards:a.q2SelectedHazards,
                q2ValidationStatus:a.q2ValidationStatus,q3ExperienceSource:a.q3ExperienceSource,
                q3SiteCheckNeed:a.q3SiteCheckNeed,q4PersonalAction:a.q4PersonalAction,
                q4SiteRequest:a.q4SiteRequest,q4Status:a.q4Status,q4Unseparated:a.q4Unseparated,
            },
            psiBigDataMeta:{formCode:formOf(r),siteId:m?.siteId,languageCode:m?.languageCode||r.language,
                needsHumanReview:true,reviewReasons:m?.reviewReasons,submissionCompleteness:m?.submissionCompleteness,
                standardHazards:m?.standardHazards,siteCheckNeed:m?.siteCheckNeed,siteImprovementRequest:m?.siteImprovementRequest,
                hazardSource:m?.hazardSource,mistranslatedFormFlag:m?.mistranslatedFormFlag},
        };
    })};
}

export function captureFile(records:WorkerRecord[]) {
    return new File([JSON.stringify(captureBundle(records))],'psi_mobile_review.json',{type:'application/json'});
}

async function imageValue(file?:File,uri?:string) {
    if (!file && !uri) return;
    const value=file?await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result));
        reader.onerror=()=>reject(Error('선택한 이미지를 읽지 못했습니다.'));
        reader.readAsDataURL(file);
    }):uri!;
    if(!photo.test(value))throw Error('PNG, JPG, WebP 서명 이미지만 사용할 수 있습니다.');
    return value;
}

export async function referenceBundle(entries:SignatureReferenceEntry[]) {
    checkGroup(entries,e=>e.id);
    if(entries.reduce((n,e)=>n+(e.nameFile?.size||0)+(e.sigFile?.size||0),0)>maxSize*0.75)
        throw Error('이미지가 너무 큽니다. 대상을 나누어 선택하세요.');
    const workers=[];
    for(const e of entries) {
        const nameDataUri=await imageValue(e.nameFile,e.nameDataUri);
        const sigDataUri=await imageValue(e.sigFile,e.sigDataUri);
        if (!nameDataUri&&!sigDataUri) throw Error('대조할 이미지가 없습니다.');
        workers.push({workerName:e.workerName,standardTrade:e.standardTrade,nameDataUri,sigDataUri});
    }
    return {kind:'references',count:workers.length,workers};
}

export function decodeHandoff(input:unknown) {
    const packet=input as {kind?:string;count?:number;records?:WorkerRecord[];workers?:SignatureReferenceEntry[]};
    if(packet?.kind==='captures' && Array.isArray(packet.records) && packet.records.length===packet.count)
        return {kind:'captures' as const,file:captureFile(packet.records),count:packet.count};
    if(packet?.kind==='references' && Array.isArray(packet.workers) && packet.workers.length===packet.count){
        const workers=packet.workers.map((w,i)=>{
            if(!w.workerName?.trim()||(!w.nameDataUri&&!w.sigDataUri)
                ||[w.nameDataUri,w.sigDataUri].some(uri=>uri!==undefined && !photo.test(uri)))
                throw Error('이름·서명 자료를 확인하세요.');
            return {...w,rawFolder:String(i+1)};
        });
        checkGroup(workers,w=>w.rawFolder);
        const bank=parseSignaturePackJson(JSON.stringify({schema:'psi-signature-pack/v1',workers}),'기기 인계 · 임시 서명');
        return {kind:'references' as const,bank,count:bank.totalWorkers};
    }
    throw Error('PSI에서 만든 촬영 또는 서명 인계 파일을 선택하세요.');
}
