// Explicit local authoring checkpoint, never an approved question set or a server submission.
export type DraftQuestion={prompt:string;choices:string[];correctIndex?:number;sourceReference?:string};
export type QuizDraftContext={site:string;releaseId:string;sourceHash:string;mode:'canonical'|'localized';quizId:string|null;language:string;translationId:string|null;translationHash:string|null};
export type QuizDraft=QuizDraftContext&{requestId:string;questions:DraftQuestion[];savedAt:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,hash=/^[0-9a-f]{64}$/;
const id=(x:unknown)=>typeof x==='string'&&uuid.test(x);
const sha=(x:unknown)=>typeof x==='string'&&hash.test(x);
const text=(x:unknown,max:number)=>typeof x==='string'&&x.length<=max;
const only=(x:any,keys:string[])=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const foreign=['vi','zh','th','km','uz','id','mn','ru','my','kk','bn'];
export function validQuizDraft(d:any):d is QuizDraft{
 if(!only(d,['requestId','site','releaseId','sourceHash','mode','quizId','language','translationId','translationHash','questions','savedAt'])||!id(d.requestId)||!id(d.site)||!id(d.releaseId)||!sha(d.sourceHash)||typeof d.savedAt!=='string'||!Number.isFinite(Date.parse(d.savedAt))||!Array.isArray(d.questions)||d.questions.length<1||d.questions.length>20)return false;
 if(d.mode==='canonical'){if(d.quizId!==null||d.language!=='ko'||d.translationId!==null||d.translationHash!==null)return false;}
 else if(d.mode!=='localized'||!id(d.quizId)||!foreign.includes(d.language)||!id(d.translationId)||!sha(d.translationHash))return false;
 return d.questions.every((q:any)=>only(q,d.mode==='canonical'?['prompt','choices','correctIndex','sourceReference']:['prompt','choices'])&&text(q.prompt,500)&&Array.isArray(q.choices)&&q.choices.length>=2&&q.choices.length<=4&&q.choices.every((x:any)=>text(x,300))&&(d.mode==='localized'||(Number.isInteger(q.correctIndex)&&q.correctIndex>=0&&q.correctIndex<q.choices.length&&text(q.sourceReference,500))));
}
export function draftMatchesContext(d:QuizDraft,c:QuizDraftContext){return validQuizDraft(d)&&(['site','releaseId','sourceHash','mode','quizId','language','translationId','translationHash'] as const).every(k=>d[k]===c[k]);}
export function draftFingerprint(c:QuizDraftContext,questions:DraftQuestion[]){return JSON.stringify([c.site,c.releaseId,c.sourceHash,c.mode,c.quizId,c.language,c.translationId,c.translationHash,questions]);}
