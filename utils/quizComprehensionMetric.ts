// Aggregate-only comprehension view contract. Never accepts or exposes individual evidence.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=/^[0-9a-f]{64}$/;
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const timestamp=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export const metricReasons={
 open:'교육 평가 기간 진행 중',revoked:'교육 배포 회수',source_changed:'교육 원문 또는 대상자 변경',
 no_valid_version:'유효한 승인 평가 버전 없음',evidence_invalid:'평가 증거 검증 불일치',suppressed:'개인정보 보호를 위한 집계 제한'
} as const;
type UnavailableState=keyof typeof metricReasons;
type Base={releaseId:string;siteId:string;definitionVersion:'comprehension-v1-pilot';asOf:string;closedAt:string};
export type QuizMetric=(Base&{state:UnavailableState})|(Base&{state:'available';quizId:string;sourceHash:string;targetCount:number;responseCount:number;missingCount:number;correctCount:number;questionCount:number;comprehensionPercent:number;coveragePercent:number});
export function parseQuizMetric(data:unknown,site:string,release:string):QuizMetric{
 const d=data as Record<string,unknown>|null;
 const invalid=()=>{throw Error('교육이해도 산정 결과를 확인할 수 없습니다.');};
 if(!d||typeof d!=='object'||d.siteId!==site||d.releaseId!==release||d.definitionVersion!=='comprehension-v1-pilot'||!timestamp(d.asOf)||!timestamp(d.closedAt))return invalid();
 const base:Base={siteId:site,releaseId:release,definitionVersion:'comprehension-v1-pilot',asOf:d.asOf,closedAt:d.closedAt};
 if(typeof d.state==='string'&&Object.prototype.hasOwnProperty.call(metricReasons,d.state))return {...base,state:d.state as UnavailableState};
 if(d.state!=='available'||Date.parse(d.closedAt)>Date.parse(d.asOf)||typeof d.quizId!=='string'||!uuid.test(d.quizId)||typeof d.sourceHash!=='string'||!sha.test(d.sourceHash)||!integer(d.targetCount,10,200)||!integer(d.responseCount,10,d.targetCount)||d.missingCount!==d.targetCount-d.responseCount||(d.missingCount!==0&&(d.missingCount as number)<5)||!integer(d.questionCount,d.responseCount,d.responseCount*20)||d.questionCount%d.responseCount!==0||!integer(d.correctCount,5,d.questionCount-5)||d.comprehensionPercent!==Math.round(1000*d.correctCount/d.questionCount)/10||d.coveragePercent!==Math.round(1000*d.responseCount/d.targetCount)/10)return invalid();
 return {...base,state:'available',quizId:d.quizId,sourceHash:d.sourceHash,targetCount:d.targetCount,responseCount:d.responseCount,missingCount:d.targetCount-d.responseCount,correctCount:d.correctCount,questionCount:d.questionCount,comprehensionPercent:d.comprehensionPercent as number,coveragePercent:d.coveragePercent as number};
}
