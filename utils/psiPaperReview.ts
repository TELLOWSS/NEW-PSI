import {voiceQuestionNumber} from './workerVoiceReview';
import {validatePsiRa02Q2Selection} from './psiRa02V22';
import type {
    PsiRa02ExperienceSource,
    PsiRa02LanguageCode,
    PsiRa02Q2HazardKey,
    PsiRa02RecordMetadata,
    PsiRa02SiteCheckNeed,
    WorkerRecord,
} from '../types';

export type PaperStructuredSummary = {
    isThirdGen: boolean;
    selectedHazards: string[];
    hazardSource: string;
    q3ExperienceSource: string;
    q3SiteCheckNeed: string;
    q4PersonalAction: string;
    q4SiteRequest: string;
    selfAssessedRiskLevel: string;
};

export const verdictLabels = {ok:'대조 일치',flag:'수정 필요',hold:'보류'} as const;
export type Verdict = keyof typeof verdictLabels;
export type Decisions = Map<string,Verdict>;
export type Paper = {key:string; file:number; row:number; review:boolean; hasImage:boolean};
export type PaperWorkerSummary = {
    name: string;
    rawName: string;
    jobField: string;
    rawJobField: string;
    rosterRawRole: string;
    nationality: string;
    languageCode: string;
    siteName: string;
    date: string;
    teamLeader: string;
    rosterNo: string;
    rosterMatchStatus: string;
    nameConfidence: number | null;
    reviewReasons: string[];
    signaturePresent: boolean | null;
    formCode: string;
    formRevision: string;
    sessionRoundId: string;
    q2ValidationStatus: string;
    projectPhase: string;
    pageIndex: string;
    signatureMatchNote: string;
    structured: PaperStructuredSummary;
};

const str=(a:unknown)=>typeof a==='string'?a.trim():'';
const num=(a:unknown)=>typeof a==='number'&&Number.isFinite(a)?a:null;

export function rosterMatchStatusLabel(status?: string): string {
    switch (str(status)) {
        case 'exact': return '출력부 일치';
        case 'alias': return '유사명 보정';
        case 'signature_verified': return '서명·필체 일치';
        case 'unmatched': return '출력부 미일치';
        case 'not_submitted': return '미제출';
        default: return '확인 전';
    }
}

const FINAL_EXPORT_RE = /(?:^|\/)[^/]*roster_final\/psi_import_ready\.json$/i;
const STAGE3_ENRICHED_EXPORT_RE = /(?:^|\/)stage3_opinion_enriched_[^/]*\/by_month\/[^/]*roster_final\/psi_import_ready\.json$/i;
const STAGE4_ENRICHED_EXPORT_RE = /(?:^|\/)stage4_native_enriched_[^/]*\/by_month\/[^/]*roster_final\/psi_import_ready\.json$/i;

export function allFinalExports(files:File[]){
    return files.filter(f=>FINAL_EXPORT_RE.test(f.webkitRelativePath))
        .sort((a,b)=>a.webkitRelativePath.localeCompare(b.webkitRelativePath,'ko'));
}

export function finalExports(files:File[]){
    const all = allFinalExports(files);
    // Avoid colliding duplicate record IDs when a parent folder contains legacy monthly exports
    // alongside consolidated stage3_opinion_enriched_* or stage4_native_enriched_* folders.
    const stage4 = all.filter(f=>STAGE4_ENRICHED_EXPORT_RE.test(f.webkitRelativePath));
    if (stage4.length) return stage4;
    const stage3 = all.filter(f=>STAGE3_ENRICHED_EXPORT_RE.test(f.webkitRelativePath));
    return stage3.length ? stage3 : all;
}

// PSI-review-v1 is shared with the offline desk. Bind both the scan and the exact displayed answers.
export async function paperContent(r:WorkerRecord) {
    const m=(r.psiBigDataMeta||{}) as Record<string,unknown>;
    const answers=(Array.isArray(r.handwrittenAnswers)?r.handwrittenAnswers:[]).map(a=>[str(String(a?.questionNumber??'')),str(a?.answerText),str(a?.koreanTranslation)]);
    const src=str(r.originalImage);
    const text=JSON.stringify([r.id,r.siteId,r.date,r.jobField,m.pageIndex,m.formCode,m.languageCode,answers,src]);
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
    const key=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    const image=/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=\s]+$/i.test(src)?src:'';
    const worker: PaperWorkerSummary = {
        name: str(r.name),
        rawName: str(m.rawName),
        jobField: str(r.jobField),
        rawJobField: str(m.rawJobField),
        rosterRawRole: str(m.rosterRawRole),
        nationality: str(r.nationality),
        languageCode: str(m.languageCode || r.language),
        siteName: str(m.siteName || r.siteId),
        date: str(r.date),
        teamLeader: str(r.teamLeader),
        rosterNo: str(m.rosterNo),
        rosterMatchStatus: str(m.rosterMatchStatus),
        nameConfidence: num(r.ocrFieldConfidences?.name),
        reviewReasons: Array.isArray(m.reviewReasons) ? m.reviewReasons.map(str).filter(Boolean) : [],
        signaturePresent: typeof r.ra02Metadata?.signatureVerified === 'boolean'
            ? r.ra02Metadata.signatureVerified
            : (typeof m.signaturePresent === 'boolean' ? m.signaturePresent : null),
        formCode: str(m.formCode || r.ocrDocumentValidation?.formCode),
        formRevision: str(m.formRevision || r.ocrDocumentValidation?.formRevision || r.ra02Metadata?.revision),
        sessionRoundId: str(r.sessionRoundId || m.sessionRoundId),
        q2ValidationStatus: str(r.ra02Metadata?.q2ValidationStatus),
        projectPhase: str(m.projectPhase),
        pageIndex: Number.isInteger(m.pageIndex) ? String(m.pageIndex) : str(m.pageIndex),
        signatureMatchNote: str((m.signatureMatchEvidence as Record<string, unknown> | undefined)?.evidence),
        structured: (() => {
            const code = str(m.formCode || r.ocrDocumentValidation?.formCode);
            const isThirdGen = code === 'PSI-RA-02' || r.ra02Metadata?.formCode === 'PSI-RA-02';
            const rawList = isThirdGen && Array.isArray(r.ra02Metadata?.q2SelectedHazards) && r.ra02Metadata.q2SelectedHazards.length > 0
                ? r.ra02Metadata.q2SelectedHazards
                : (Array.isArray(m.standardHazards) ? m.standardHazards : []);
            const selectedHazards = Array.from(new Set(rawList.map((item) => str(item)).filter(Boolean)));
            return {
                isThirdGen,
                selectedHazards,
                hazardSource: str(m.hazardSource),
                q3ExperienceSource: str(r.ra02Metadata?.q3ExperienceSource || m.experienceSource || 'unknown'),
                q3SiteCheckNeed: str(r.ra02Metadata?.q3SiteCheckNeed || m.siteCheckNeed || 'unknown'),
                q4PersonalAction: str(r.ra02Metadata?.q4PersonalAction),
                q4SiteRequest: str(r.ra02Metadata?.q4SiteRequest || m.siteImprovementRequest),
                selfAssessedRiskLevel: str(r.selfAssessedRiskLevel || m.legacyRiskLevel),
            };
        })(),
    };
    return {key,image,answers,worker};
}

/**
 * Strip heavy base64 scan images while preserving all analysis & worker identity fields
 * so unverified local monthly exports immediately populate SurveyIntelligence & PredictiveAnalysis.
 */
export function createWorkspaceCollector() {
    const byId = new Map<string,WorkerRecord|null>();
    const keys = new Map<string,string>();
    function add(raw:WorkerRecord,key:string) {
        const id = str(raw.id);
        if (byId.has(id)) {
            // Every occurrence is ambiguous, including the first one.
            byId.set(id,null);
            keys.delete(id);
            return;
        }
        byId.set(id,{...raw,originalImage:'',
            handwrittenAnswers:Array.isArray(raw.handwrittenAnswers)?raw.handwrittenAnswers:[]});
        keys.set(raw.id,key);
    }
    function result() {
        const records = Array.from(byId.values()).filter((r):r is WorkerRecord=>r!==null);
        return {records,paperKeyByRecordId:Object.fromEntries(records.map(r=>[r.id,keys.get(r.id)!]))};
    }
    return {add,result};
}

export async function extractWorkspaceAnalyticsRecords(files: File[]) {
    const collector = createWorkspaceCollector();
    for (const file of files) {
        const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
        if (!Array.isArray(parsed?.records)) continue;
        for (const raw of parsed.records as WorkerRecord[]) {
            if (!str(raw?.id) || !raw.psiBigDataMeta) continue;
            collector.add(raw,(await paperContent(raw)).key);
        }
    }
    return collector.result();
}

export type PaperCorrectionAuditEntry = {
    field: string;
    before: string;
    after: string;
    editedAt: string;
    editedBy: string;
};

export type PaperRecordCorrection = {
    name?: string;
    jobField?: string;
    nationality?: string;
    date?: string;
    answers?: Array<[string, string, string]>;
    selectedHazards?: string[];
    q3ExperienceSource?: PsiRa02ExperienceSource;
    q3SiteCheckNeed?: PsiRa02SiteCheckNeed;
    q4PersonalAction?: string;
    q4SiteRequest?: string;
    selfAssessedRiskLevel?: '상' | '중' | '하' | '';
    editedAt: string;
    editedBy: string;
    audit: PaperCorrectionAuditEntry[];
};

export type PaperCorrections = Map<string, PaperRecordCorrection>;

export type PaperReviewPriority = {
    score: number;
    level: 'urgent' | 'high' | 'normal';
    reasons: string[];
};

export function computePaperReviewPriority(row: {
    rosterMatchStatus?: string;
    nameConfidence?: number | null;
    suspect?: boolean;
    blank?: boolean;
    paper?: { review?: boolean };
}): PaperReviewPriority {
    let score = 0;
    const reasons: string[] = [];
    if (row.rosterMatchStatus === 'unmatched') {
        score += 100;
        reasons.push('출력부 미일치');
    }
    if (typeof row.nameConfidence === 'number' && row.nameConfidence < 0.75) {
        score += 70;
        reasons.push(`이름 신뢰도 ${Math.round(row.nameConfidence * 100)}%`);
    }
    if (row.rosterMatchStatus === 'alias') {
        score += 55;
        reasons.push('유사명 보정');
    }
    if (row.suspect) {
        score += 50;
        reasons.push('오역 의심');
    }
    if (row.paper?.review) {
        score += 35;
        reasons.push('검토 표시');
    }
    if (row.blank) {
        score += 20;
        reasons.push('백지 판독');
    }
    const level: PaperReviewPriority['level'] = score >= 90 ? 'urgent' : score >= 50 ? 'high' : 'normal';
    return { score, level, reasons };
}

export function applyPaperCorrection(
    record: WorkerRecord,
    correction?: PaperRecordCorrection,
): WorkerRecord {
    if (!correction) return record;
    const existingAnswers = Array.isArray(record.handwrittenAnswers) ? record.handwrittenAnswers : [];
    const next: WorkerRecord = {
        ...record,
        name: correction.name !== undefined ? correction.name : record.name,
        jobField: correction.jobField !== undefined ? correction.jobField : record.jobField,
        nationality: correction.nationality !== undefined ? correction.nationality : record.nationality,
        date: correction.date !== undefined ? correction.date : record.date,
        handwrittenAnswers: Array.isArray(correction.answers)
            ? correction.answers.map(([q, a, ko], idx) => ({
                ...(existingAnswers[idx] || {}),
                questionNumber: q || String(idx + 1),
                answerText: a,
                koreanTranslation: ko,
            }))
            : existingAnswers,
    };
    const pending = new Set(record.pendingStructuredQuestions || []);
    if (correction.answers) {
        const value = (rows:typeof existingAnswers, question:number) => JSON.stringify(rows
            .filter(x=>voiceQuestionNumber(x.questionNumber)===question)
            .map(x=>[str(x.answerText),str(x.koreanTranslation)]));
        for (const q of [2,3,4]) {
            if (value(existingAnswers,q)!==value(next.handwrittenAnswers || [],q)) pending.add(q);
        }
    }
    const isThirdGen = record.psiBigDataMeta?.formCode === 'PSI-RA-02' || record.ra02Metadata?.formCode === 'PSI-RA-02';
    const nextMeta = next.psiBigDataMeta ? ({ ...next.psiBigDataMeta } as Record<string, unknown>) : undefined;
    let nextRa02: PsiRa02RecordMetadata | undefined = next.ra02Metadata ? { ...next.ra02Metadata } : undefined;
    const baseRa02 = (): PsiRa02RecordMetadata => ({
        formCode: 'PSI-RA-02',
        revision: str(nextMeta?.formRevision || record.ocrDocumentValidation?.formRevision || 'Rev. 2.2'),
        languageCode: (str(nextMeta?.languageCode || record.language).toUpperCase() || 'UNKNOWN') as PsiRa02LanguageCode | 'UNKNOWN',
        writingMode: 'unknown',
        q2SelectedHazards: [],
        q2ValidationStatus: 'blank',
        q3ExperienceSource: 'unknown',
        q3SiteCheckNeed: 'unknown',
        q4Status: 'unrecorded',
    });
    if (correction.selectedHazards !== undefined) {
        const hazards = Array.from(new Set(correction.selectedHazards.map((h) => str(h)).filter(Boolean)));
        if (nextMeta) {
            nextMeta.standardHazards = hazards;
            nextMeta.hazardSource = hazards.length > 0 ? 'explicit' : 'none';
        }
        if (isThirdGen) {
            const validated = validatePsiRa02Q2Selection(hazards as PsiRa02Q2HazardKey[]);
            nextRa02 = {
                ...(nextRa02 || baseRa02()),
                q2SelectedHazards: validated.selected,
                q2ValidationStatus: validated.status,
            };
            if (validated.status === 'conflict') pending.add(2);
            else pending.delete(2);
        }
    }
    if (correction.q3ExperienceSource !== undefined || correction.q3SiteCheckNeed !== undefined) {
        if (isThirdGen) {
            nextRa02 = {
                ...(nextRa02 || baseRa02()),
                ...(correction.q3ExperienceSource !== undefined ? { q3ExperienceSource: correction.q3ExperienceSource } : {}),
                ...(correction.q3SiteCheckNeed !== undefined ? { q3SiteCheckNeed: correction.q3SiteCheckNeed } : {}),
            };
        }
        if (nextMeta) {
            if (correction.q3ExperienceSource !== undefined) nextMeta.experienceSource = correction.q3ExperienceSource;
            if (correction.q3SiteCheckNeed !== undefined) nextMeta.siteCheckNeed = correction.q3SiteCheckNeed;
        }
        pending.delete(3);
    }
    if (correction.q4PersonalAction !== undefined || correction.q4SiteRequest !== undefined) {
        const prevPa = str(nextRa02?.q4PersonalAction);
        const prevReq = str(nextRa02?.q4SiteRequest || nextMeta?.siteImprovementRequest);
        const pa = correction.q4PersonalAction !== undefined ? str(correction.q4PersonalAction) : prevPa;
        const req = correction.q4SiteRequest !== undefined ? str(correction.q4SiteRequest) : prevReq;
        if (isThirdGen) {
            nextRa02 = {
                ...(nextRa02 || baseRa02()),
                q4PersonalAction: pa || undefined,
                q4SiteRequest: req || undefined,
                q4Unseparated: undefined,
                q4Status: pa || req ? 'provided' : 'unrecorded',
            };
        }
        if (nextMeta) {
            nextMeta.siteImprovementRequest = req || null;
        }
        pending.delete(4);
    }
    if (correction.selfAssessedRiskLevel !== undefined) {
        if (correction.selfAssessedRiskLevel === '상' || correction.selfAssessedRiskLevel === '중' || correction.selfAssessedRiskLevel === '하') {
            next.selfAssessedRiskLevel = correction.selfAssessedRiskLevel;
        }
        if (nextMeta) {
            nextMeta.legacyRiskLevel = correction.selfAssessedRiskLevel || null;
        }
    }
    if (nextMeta && (correction.answers || correction.selectedHazards !== undefined)) {
        const prevComp = str(nextMeta.submissionCompleteness);
        if (prevComp === 'full_blank' || prevComp === 'partial_blank') {
            const ansRows = Array.isArray(next.handwrittenAnswers) ? next.handwrittenAnswers : [];
            const totalSlots = Number(nextMeta.totalQuestionSlots) || (isThirdGen ? 4 : Math.max(5, ansRows.length));
            const answeredNums = new Set<string>();
            ansRows.forEach((a, idx) => {
                if (str(a?.answerText) || str(a?.koreanTranslation)) {
                    answeredNums.add(str(String(a?.questionNumber ?? idx + 1)) || String(idx + 1));
                }
            });
            if (isThirdGen && (nextRa02?.q2SelectedHazards?.length || 0) > 0) answeredNums.add('2');
            if (isThirdGen && (nextRa02?.q3ExperienceSource && nextRa02.q3ExperienceSource !== 'unknown')) answeredNums.add('3');
            if (isThirdGen && (nextRa02?.q4PersonalAction || nextRa02?.q4SiteRequest)) answeredNums.add('4');
            const blankQs: string[] = [];
            for (let i = 1; i <= totalSlots; i += 1) {
                if (!answeredNums.has(String(i))) blankQs.push(String(i));
            }
            const count = answeredNums.size;
            if (count > 0) {
                nextMeta.answeredQuestionCount = count;
                nextMeta.blankQuestions = blankQs;
                nextMeta.completionRate = Math.min(100, Math.round((count / totalSlots) * 100));
                nextMeta.submissionCompleteness = blankQs.length === 0 ? 'full' : 'partial_blank';
            }
        }
    }
    if (nextMeta) next.psiBigDataMeta = nextMeta as WorkerRecord['psiBigDataMeta'];
    if (nextRa02) next.ra02Metadata = nextRa02;
    if (pending.size > 0) next.pendingStructuredQuestions = [...pending];
    else delete next.pendingStructuredQuestions;
    if (correction.audit.length > 0) {
        const existingHistory = Array.isArray(record.correctionHistory) ? record.correctionHistory : [];
        next.correctionHistory = [
            ...existingHistory,
            {
                timestamp: correction.editedAt,
                actor: correction.editedBy,
                changedFields: correction.audit.map((a) => a.field),
                reason: `원문 대조 인라인 보정 (${correction.audit.map((a) => a.field).join(', ')})`,
                previousValues: Object.fromEntries(correction.audit.map((a) => [a.field, a.before])),
                nextValues: Object.fromEntries(correction.audit.map((a) => [a.field, a.after])),
            },
        ];
    }
    return next;
}

export function encodeDecisions(d:Decisions){
    return JSON.stringify({schema:'psi-local-review-v1',decisions:[...d]});
}
export function encodeReviewBundle(d: Decisions, corrections?: PaperCorrections) {
    if (!corrections || corrections.size === 0) {
        return encodeDecisions(d);
    }
    return JSON.stringify({
        schema: 'psi-local-review-v2',
        decisions: [...d],
        corrections: [...corrections],
    });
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
export function mergeReviewBundle(
    text: string,
    priorDecisions: Decisions,
    priorCorrections: PaperCorrections,
    allowed: Set<string>,
) {
    const data = JSON.parse(text);
    if (!['psi-local-review-v1', 'psi-local-review-v2'].includes(data?.schema) || !Array.isArray(data.decisions)) {
        throw Error();
    }
    const base = mergeDecisions(
        JSON.stringify({ schema: 'psi-local-review-v1', decisions: data.decisions }),
        priorDecisions,
        allowed,
    );
    const nextCorrections = new Map(priorCorrections);
    let correctionCount = 0;
    if (data.schema === 'psi-local-review-v2' && Array.isArray(data.corrections)) {
        for (const pair of data.corrections) {
            if (!Array.isArray(pair) || pair.length !== 2) continue;
            const [k, corr] = pair as [string, PaperRecordCorrection];
            if (typeof k !== 'string' || !/^[a-f0-9]{64}$/.test(k) || !allowed.has(k) || !corr || typeof corr !== 'object') continue;
            if (!nextCorrections.has(k)) {
                nextCorrections.set(k, corr);
                correctionCount += 1;
            }
        }
    }
    return { ...base, nextCorrections, correctionCount };
}

export function downloadText(text:string,name:string,mime:string){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}));
    a.download=name;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
