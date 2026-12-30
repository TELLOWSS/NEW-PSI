import { riskTerms } from './riskTerms';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import { isReviewRejected, resolveRecordVerificationState } from './analyticsVerificationScope';
import {createWorkspaceCollector, paperContent, type Paper} from './psiPaperReview';
import type { HandwrittenAnswer, WorkerRecord } from '../types';
import { voiceQuestionNumber, voiceReviewBinding } from './workerVoiceReview';
import { collectWorkerRiskFollowupCases } from './workerRiskFollowup';
import { getVoiceCase, voiceOpinionKey } from './workerVoiceFollowup';
import { PSI_RA_02_Q2_OPTIONS, validatePsiRa02Q2Selection } from './psiRa02V22';

export const RULE = 'PSI-E1.0';
export const verdicts = {
    request: '현장 요청 확인', 'no-request': '요청 없음 확인', checked: '원문 대조 완료', defer: '판정 보류',
};
export type Decision = keyof typeof verdicts;
const str = (x: unknown) => typeof x === 'string' ? x.trim() : '';
const norm = (x: unknown) => str(x).normalize('NFKC').toLowerCase().replace(/[^가-힣a-z0-9]/g, '');
const forms = {
    'form-1-legacy': 'FORM-1', 'form-2-psi': 'PSI-RA-01',
    'form-v22-ra02': 'PSI-RA-02', 'form-v21-ko': 'V2.1', unknown: '',
};
const siteOf = (r: WorkerRecord) => str(r.siteId) || str(r.psiBigDataMeta?.siteId);
export function formOf(r: WorkerRecord) {
    const doc = r.ocrDocumentValidation;
    const codes = new Set([r.psiBigDataMeta?.formCode, r.ra02Metadata?.formCode, doc?.formCode,
        forms[doc?.formVariant ?? 'unknown']].map(str).filter(code => code && code !== 'UNKNOWN'));
    if (codes.size !== 1) return codes.size ? '양식 충돌' : '미확인';
    const [code] = codes;
    return Object.values(forms).includes(code) ? code : '미확인';
}

const fall = /추락|높은곳에서떨어|고소에서떨어|높은데서떨어|떨어질위험발판|떨어질위험단부|단부에서떨어|발판에서떨어|고소작업중떨어/;
const control = /안전고리|안전대(?!책|비|상)|안전벨트|안전밸트|안전띠|안전로프|생명줄|안전난간|난간대|추락방지|개구부덮개|안전그네|하네스|(?:고리|훅)(?:를|을)?(?:체결|걸|사용|확인|채우|착용|결속|고정)/;
const place = /(?:지하|지상|제)?[0-9]+(?:동|층|구역|공구|블록)|b[1-9]층|개구부|단부|계단실|승강기통로|엘리베이터홀|피트층|옥상|정문|후문/;
const cause = /미설치|미체결|미착용|미고정|미흡|미비|불량|누락|파손|훼손|균열|부식|이탈|결함|미확인|미준수|젖어|젖은|빗물|물기|얼음|결빙|강풍|돌풍|시야.{0,4}(?:가리|가려|확보안)|사각지대|(?:난간|덮개|발판|고리|통로|조명|방호망|안전대|신호수|고정장치|지지대)(?:이|가|은|는)?(?:없|부족|빠|흔들|불안)|(?:착용|체결|걸|고정|설치)(?:하지|지)않/;
const action = /(?:안전모|안전대(?!책|비|상)|안전장비|안전화|안전띠|보호구|안전벨트|고리|하네스|보안경|장갑|마스크|귀마개|난간|발판|생명줄|통로|통행로|동선|장비|전선|전원|누전차단기|작업대|소화기|불티|가연물|자재|작업구역|작업장|주변|주위|바닥|개구부|덮개|로프|와이어|결속|슬링|줄걸이|샤클|중심|차량|후방|운전자|신호수|작업반경|위험구역|위험시|이상시|위험하면|관리자|공구|배선|비계|사다리|안전거리|헬멧|기계|유도원|통행차량|이동경로|이동통로|가설통로|받침대|장구|보호장구).{0,8}(?:착용|체결|확인|점검|체크|정리|청소|걸기|걸고|걸겠|걸어|고정|결속|설치|제거|배치|교체|분리|유도|차단|통제|중지|멈추|보고|신고|물어|요청|확보|유지|준수|사용|부착|비우|접지|정돈|장착|살피|살펴|맞추|소통|공유|잠그)/;

// Only interpretable, single Q2 responses from the two open-answer forms.
export function writtenCause(r:WorkerRecord) {
    return detectCause(r,describe(r));
}

function detectCause(r:WorkerRecord, d:ReturnType<typeof describe>) {
    if(!d.legacy || d.suspect || d.blank!==false || d.language==='미확인' || !/[가-힣]/.test(d.q2)) return;
    const original=(r.handwrittenAnswers||[]).find(a=>voiceQuestionNumber(a.questionNumber)===2);
    if(!str(original?.answerText)) return;
    return cause.test(d.q2);
}

export function voiceResponseType(r: WorkerRecord): string {
    return classifyResponse(r,describe(r));
}

function classifyResponse(r:WorkerRecord, d:ReturnType<typeof describe>): string {
    if (d.suspect || d.blank !== false) return '원문 확인';
    if (d.third) {
        if (d.requestText) return '현장 요청 기재';
        return str(r.ra02Metadata?.q4PersonalAction) ? '개인 행동 기재' : '원문 확인';
    }
    if (!d.legacy || d.language === '미확인') return '원문 확인';
    const match = (n: number, text: string) => (r.handwrittenAnswers || []).some(a =>
        voiceQuestionNumber(a.questionNumber) === n && str(a.answerText)) && /[가-힣]/.test(text) ? action.test(text) : undefined;
    const plan = match(4, d.q4), pledge = match(5, d.q5);
    if (plan === undefined || pledge === undefined) return '원문 확인';
    return plan ? (pledge ? '두 답 모두' : '대책에만') : (pledge ? '다짐에만' : '둘 다 미탐지');
}

function describe(r: WorkerRecord) {
    const m = r.psiBigDataMeta || {};
    const a = r.ra02Metadata;
    const form = formOf(r);
    const legacy = form === 'FORM-1' || form === 'PSI-RA-01';
    const third = form === 'PSI-RA-02';
    const lang = str(m.languageCode || a?.languageCode || r.ocrDocumentValidation?.languageCode || r.language).toUpperCase();
    const language = /^KO(?:-|$)|^한국어$/.test(lang) ? 'KO' : /^[A-Z]{2}$/.test(lang) ? lang : '미확인';
    const rows = r.handwrittenAnswers || [];
    const answers = (n: number) => rows.filter(x => voiceQuestionNumber(x.questionNumber) === n);
    const get = (n: number) => {
        const matches = answers(n);
        return matches.length === 1 ? matches[0] : undefined;
    };
    const [q1,q2,,q4,q5] = [1,2,3,4,5].map(n => {
        const row = get(n);
        return norm(language === 'KO' ? row?.answerText : row?.koreanTranslation);
    });
    const reasons = Array.isArray(m.reviewReasons) ? m.reviewReasons : [];
    const absent = isNonSubmittedRecord(r);
    const blank = reasons.includes('전체백지제출') || m.submissionCompleteness === 'full_blank' ? true :
        ['full','partial_blank'].includes(str(m.submissionCompleteness)) ||
        rows.some(x => str(x.answerText)) || str(a?.q4SiteRequest) || str(a?.q4PersonalAction) || str(m.siteImprovementRequest) || a?.q2SelectedHazards?.length ? false : undefined;
    const suspect = m.mistranslatedFormFlag === true || reasons.includes('구양식오역영향의심');
    const pair = Boolean(q2 && (q4 || q5));
    const mentions = fall.test(q2);
    const matched = control.test(q4) || control.test(q5);
    const candidate = legacy && mentions && !matched;
    const target = third ? 4 : candidate ? 2 : undefined;
    const row = target && get(target);
    const canReview = Boolean(row && str(row.answerText) && !absent && blank === false);
    const requestText = str(a?.q4SiteRequest) || str(m.siteImprovementRequest);
    // Same content binding convention as voiceReview. Never exported in the summary.
    const binding = canReview ? JSON.stringify([RULE, r.id, siteOf(r), form, language, r.date,
        third ? [requestText, a?.q4PersonalAction] : null,
        rows.filter(x => (third ? [4] : [2,4,5]).includes(voiceQuestionNumber(x.questionNumber) || 0))
            .map(x => voiceReviewBinding(x, language))]) : '';
    const review = row?.evidenceReview;
    const decision = review && binding && review.binding === binding && Number.isFinite(Date.parse(review.timestamp))
        ? review.decision : undefined;
    return { form, legacy, third, language, absent, blank, suspect, pair, mentions, matched, candidate,
        target, canReview, binding, decision, requestText, q1,q2,q4,q5 };
}

export function evidenceReviewOptions(r: WorkerRecord) {
    const {target, decision, canReview, third, binding} = describe(r);
    const options: Decision[] = third ? ['request','no-request','defer'] : ['checked','defer'];
    return { target, decision, canReview, binding, options };
}
export function reviewEvidence(r: WorkerRecord, decision: Decision): HandwrittenAnswer[] {
    const {target, canReview, binding, options} = evidenceReviewOptions(r);
    if (!canReview || !options.includes(decision)) throw Error('원문과 양식을 확인해 주세요.');
    return r.handwrittenAnswers.map(row => voiceQuestionNumber(row.questionNumber) === target
        ? {...row, evidenceReview: { decision, binding, timestamp: new Date().toISOString() }} : row);
}

type Progress = { owner: string; done: boolean; heard: boolean; rechecked: boolean };
function indexActions(records: WorkerRecord[]) {
    const index = new Map<string,Progress[]>();
    const byId = new Map(records.map(r => [r.id,r]));
    for (const r of records) {
        for (const item of collectWorkerRiskFollowupCases(r.riskFollowupEvents)) {
            const {latest, caseId} = item;
            const {opinions, replies} = getVoiceCase(r,item);
            const end = Date.parse(latest.timestamp);
            const done = latest.status === 'completed' && Boolean(latest.id && str(latest.verifiedBy).length >= 2 &&
                (str(latest.evidenceNote).length >= 6 || str(latest.evidenceReference) || str(latest.evidencePhoto))) &&
                Number.isFinite(end) && Date.parse(item.opened.timestamp) <= end && ['open','scheduled','interim_control'].includes(item.opened.status);
            const check = r.practiceVerificationEvents?.filter(e => e.relatedFollowupCaseId === caseId &&
                (e.stage === 'recheck' || e.stage === 'field_check') && Date.parse(e.timestamp) > end)
                .sort((a,b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).at(-1);
            for (const op of opinions) {
                const target = byId.get(op.recordId);
                if (op.questionNumber !== 4 || !target) continue;
                if (r !== target && (!siteOf(r) || siteOf(r) !== siteOf(target))) continue;
                const reply = replies.get(voiceOpinionKey(op));
                const list = index.get(target.id) || [];
                list.push({owner:r.id, done,
                    heard: done && reply?.state === 'confirmed' && Date.parse(reply.timestamp) >= end,
                    rechecked: done && check?.stage === 'recheck' && check.result === 'observed_safe' && !!str(check.evidenceNote)});
                index.set(target.id,list);
            }
        }
    }
    return index;
}

const bool = (value: unknown) => typeof value === 'boolean' ? value : undefined;
const classified = (value: unknown, yes: unknown, ...others: unknown[]) =>
    value === yes ? true : others.includes(value) ? false : undefined;

function snapshot(r: WorkerRecord, source: string, actions?: Progress[], paper?:Paper) {
    const m = (r.psiBigDataMeta || {}) as Record<string, unknown>;
    const a = r.ra02Metadata;
    const d = describe(r);
    const {form,legacy,third,language,absent,blank,suspect,pair,mentions,matched,candidate,decision} = d;
    const written = legacy ? classifyResponse(r,d) : undefined;
    const causeSignal = legacy ? detectCause(r,d) : undefined;
    const readablePair = legacy && written !== '원문 확인';
    const failed = !!r.ocrErrorType && r.ocrErrorType !== 'QUALITY';
    const request = classified(decision,'request','no-request');
    const selected = Array.isArray(a?.q2SelectedHazards) ? a.q2SelectedHazards : [];
    const stale = (n:number) => third && !!r.pendingStructuredQuestions?.includes(n);
    const mergedAction = !!d.requestText && !!str(a?.q4PersonalAction)
        && str(a?.q4PersonalAction) === d.requestText;
    const unresolved = stale(4) || !!a?.q4Unseparated;
    const valid = !stale(2) && a?.q2ValidationStatus === 'valid' && validatePsiRa02Q2Selection(selected).status === 'valid';
    const rawHazards = legacy && Array.isArray(m.standardHazards) ? m.standardHazards : [];
    const hazards = PSI_RA_02_Q2_OPTIONS.filter(opt => third ? valid && selected.includes(opt.key) :
        rawHazards.includes(opt.key)).map(opt=>opt.labelKo);
    const sourceLabel = {explicit:'직접 선택', inferred:'문맥 추정', mixed:'혼합', none:'분류 없음'};
    const provenance = third && valid ? '직접 선택' : legacy && Object.hasOwn(sourceLabel,str(m.hazardSource)) ?
        sourceLabel[str(m.hazardSource) as keyof typeof sourceLabel] : '미확인';
    const page = Number.isInteger(m.pageIndex) ? String(m.pageIndex) : '';
    const date = str(r.date);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0,10) === date ? date : '미확인';
    const tracked = actions && actions.length > 0;
    const reviewReasons = Array.isArray(m.reviewReasons) ? m.reviewReasons.map(str).filter(Boolean) : [];
    return {
        q2Terms: legacy && language!=='미확인' && !r.pendingStructuredQuestions?.includes(2) &&
            !!str(r.handwrittenAnswers?.find(a=>voiceQuestionNumber(a.questionNumber)===2)?.answerText)
            ? riskTerms(d.q2) : [],
        q2Stale: !!r.pendingStructuredQuestions?.includes(2),
        failed, rejected:isReviewRejected(r), qualityWarning:r.ocrErrorType==='QUALITY', approved: resolveRecordVerificationState(r)==='verified',
        causeAndAction: readablePair && causeSignal !== undefined ? causeSignal && written !== '둘 다 미탐지' : undefined,
        pledgeAction: readablePair ? written === '다짐에만' || written === '두 답 모두' : undefined,
        personalHint: !unresolved && !mergedAction && !!str(a?.q4PersonalAction),
        q4NeedsReview: third && (unresolved || mergedAction),
        hasRequestField: !unresolved && (!!d.requestText || a?.q4Status==='provided' || a?.q4Status==='unrecorded'
            || typeof m.siteImprovementRequest==='string'),
        hasActionField: !unresolved && !mergedAction && (!!str(a?.q4PersonalAction)
            || a?.q4Status==='provided' || a?.q4Status==='unrecorded'),
        id: r.id, source, paper, page, hazards, provenance, form, legacy, third, language, absent, blank, suspect, pair, mentions, matched,
        sessionId: str(r.sessionRoundId)||str(a?.sessionRoundId)||str(m.sessionRoundId),
        site: siteOf(r) || '미지정', month: day.slice(0,7), phase: str(m.projectPhase) || '미확인',
        trade: str(r.jobField) || '미확인', day,
        workerName: str(r.name),
        rawName: str(m.rawName),
        nationality: str(r.nationality),
        rosterNo: str(m.rosterNo),
        rosterRawRole: str(m.rosterRawRole),
        rosterMatchStatus: str(m.rosterMatchStatus),
        nameConfidence: typeof r.ocrFieldConfidences?.name === 'number' && Number.isFinite(r.ocrFieldConfidences.name)
            ? r.ocrFieldConfidences.name : null,
        reviewReasons,
        av: bool(m.actionableVoice), cp: bool(m.isTemplateCopy), sp: classified(m.specificityLevel,3,1,2),
        al: classified(m.hazardActionAlignment,'aligned','partial','misaligned'), high: classified(m.legacyRiskLevel,'상','중','하'),
        location: d.q1 ? place.test(d.q1) : undefined, cause: d.q2 ? cause.test(d.q2) : undefined,
        action: d.q4 || d.q5 ? action.test(d.q4) || action.test(d.q5) : undefined,
        candidate: candidate && decision !== 'checked', deferred: decision === 'defer',
        request, requestHint: !unresolved && !!d.requestText,
        intakeProposal: bool((m.workerOpinionIntake as { isProposal?: unknown } | undefined)?.isProposal),
        checkNeeded: stale(3) ? undefined : classified(a?.q3SiteCheckNeed || m.siteCheckNeed,'needed','not_needed'),
        q2Conflict: third && !valid, tracked, done: tracked && actions.every(x=>x.done),
        heard: tracked && actions.every(x=>x.heard), rechecked: tracked && actions.every(x=>x.rechecked),
        owners: actions?.map(x => x.owner).filter(id => id !== r.id) || [],
    };
}
export type Evidence = ReturnType<typeof snapshot>;

// Keep the source binding used by PaperDesk while refreshing editable fields and answer metrics.
export function correctedEvidence(record:WorkerRecord, original:Evidence) {
    return snapshot(record,original.source,undefined,original.paper);
}

export function previewEvidence(records:WorkerRecord[]) {
    return partition(records.map(record=>snapshot(record,'')));
}

function partition<T extends {id:string; absent:boolean}>(items:T[]) {
    const counts = new Map<string,number>();
    for (const row of items) counts.set(str(row.id), 1 + (counts.get(str(row.id)) || 0));
    const unique = items.filter(row => str(row.id) && counts.get(str(row.id)) === 1);
    const rows = unique.filter(row => !row.absent);
    return { rows, held: items.length - unique.length, absent: unique.length - rows.length };
}

export function liveEvidence(records: WorkerRecord[]) {
    const scope = partition(records.map(r => ({id:r.id, absent:describe(r).absent, record:r})));
    const index = indexActions(scope.rows.map(x=>x.record));
    return {...scope, rows:scope.rows.map(({record}) => snapshot(record,'',index.get(record.id) || []))};
}

// Parse and index one monthly file at a time. A workspace keeps the lightweight
// record for inline edits, never a second copy of the scan.
type Collector=ReturnType<typeof createWorkspaceCollector>;
async function readMonth(json: string, fileIndex: number, indexPapers:boolean, collector?:Collector) {
    const data = JSON.parse(json.replace(/^\uFEFF/,''));
    if (!Array.isArray(data?.records) || !data.records.length) throw Error();
    const rows:Evidence[]=[];
    for (const [i,r] of (data.records as WorkerRecord[]).entries()) {
        if (!str(r?.id) || !r.psiBigDataMeta || !Array.isArray(r.handwrittenAnswers) ||
            !r.handwrittenAnswers.every(x => x && typeof x === 'object')) throw Error();
        let paper:Paper|undefined;
        if(indexPapers){
            const {key,image}=await paperContent(r);
            collector?.add(r,key);
            paper={key,file:fileIndex-1,row:i,review:r.psiBigDataMeta.needsHumanReview===true,hasImage:!!image};
        }
        rows.push(snapshot(r, fileIndex + '번 파일 · ' + (i+1) + '행',undefined,paper));
    }
    return rows;
}
export async function readEvidence(files: File[], progress: (i:number) => void,indexPapers=false,collector?:Collector) {
    const rows: Evidence[] = [];
    for (const [i,file] of files.entries()) {
        progress(i+1);
        if (file.size > 96 * 1024 * 1024) throw Error((i+1)+'번 파일이 96MB를 넘습니다. 월별로 분할해 주세요.');
        try {
            for (const item of await readMonth(await file.text(), i+1,indexPapers,collector)) rows.push(item);
        } catch {
            throw Error((i+1)+'번 파일을 읽을 수 없습니다. psi_import_ready.json 형식을 확인해 주세요. 이번 선택은 반영하지 않았습니다.');
        }
    }
    return partition(rows);
}

export async function readWorkspaceEvidence(files:File[], progress:(i:number)=>void) {
    const collector=createWorkspaceCollector();
    const scope=await readEvidence(files,progress,true,collector);
    return {scope,...collector.result()};
}

type Base = 'all'|'valid'|'depth'|'legacy'|'oldDepth'|'third'|'confirmed'|'fall';
type Metric = { key: string; label: string; definition: string; base: Base; value:(x:Evidence)=>boolean|undefined };
export const metrics: Metric[] = [
    {key:'requestHint',label:'개선 요청란 기재',definition:'3차 Q4 개선란 판독분 중 기재된 기록 · 요청 여부는 별도 판정',base:'third',value:x=>x.hasRequestField ? x.requestHint : undefined},
    {key:'personalHint',label:'개인 행동란 기재',definition:'3차 Q4 개인 행동란 판독분 중 기재된 기록 · 실천 여부와 구분',base:'third',value:x=>x.hasActionField ? x.personalHint : undefined},
    {key:'causeAction',label:'원인과 행동 함께 표현',definition:'1·2차 Q2·4·5 판독 가능 기록 중 원인과 예방 행동 표현을 함께 탐지',base:'legacy',value:x=>x.causeAndAction},
    {key:'pledgeAction',label:'다짐의 행동 표현',definition:'1·2차 Q4·5 판독 가능 기록 중 Q5에서 대상과 행동 표현을 탐지',base:'legacy',value:x=>x.pledgeAction},
    {key:'request',label:'현장 개선요청률',definition:'3세대 Q4에서 관리자가 요청 여부를 판정한 기록 중 요청 확인',base:'third',value:x=>x.request},
    {key:'review',label:'요청 판정률',definition:'3세대 유효 제출 중 Q4 요청 또는 요청 없음으로 확인',base:'third',value:x=>x.request !== undefined},
    {key:'check',label:'현장 확인 필요',definition:'3세대 Q3 응답 중 현장 확인 필요 선택',base:'third',value:x=>x.checkNeeded},
    {key:'tracked',label:'조치 연결률',definition:'확인한 요청 중 Q4에 연결한 현장 조치가 한 건 이상',base:'confirmed',value:x=>x.tracked},
    {key:'done',label:'증빙 완료율',definition:'확인한 요청 중 연결된 조치 모두에 완료 증빙과 확인자 기록',base:'confirmed',value:x=>x.done},
    {key:'heard',label:'근로자 확인율',definition:'확인한 요청 중 모든 조치의 최신 완료 결과에 근로자 확인 기록',base:'confirmed',value:x=>x.heard},
    {key:'rechecked',label:'재점검 확인율',definition:'확인한 요청 중 모든 조치의 완료 후 최종 현장 확인이 증빙 있는 양호 재점검',base:'confirmed',value:x=>x.rechecked},
    {key:'loop',label:'전 과정 확인율',definition:'확인한 요청 중 증빙 완료와 근로자 확인, 재점검을 모두 충족',base:'confirmed',value:x=>x.heard && x.rechecked},
    {key:'fall',label:'추락·대책 동시 언급',definition:'1·2세대 Q2 추락 표현과 함께 Q4 또는 Q5에 관련 대책 표현이 있는 비율',base:'fall',value:x=>x.matched},
    {key:'loc',label:'위치 표현',definition:'1·2세대 Q1에서 층·구역·단부 등 위치 표현 탐지',base:'legacy',value:x=>x.location},
    {key:'cause',label:'원인 표현',definition:'1·2세대 Q2에서 미설치·결빙 등 위험 원인 표현 탐지',base:'legacy',value:x=>x.cause},
    {key:'action',label:'행동 표현',definition:'1·2세대 Q4 또는 Q5에서 대상과 8자 이내 행동 동사 탐지',base:'legacy',value:x=>x.action},
    {key:'blank',label:'백지 제출률',definition:'전체 제출 중 전체백지제출 또는 full_blank 표시',base:'all',value:x=>x.blank},
    {key:'av',label:'실질 참여율',definition:'변환본에서 실질 의견으로 판독한 기록 (actionableVoice = true)',base:'depth',value:x=>x.av},
    {key:'cp',label:'예시 복사율',definition:'변환본에서 예시 복사로 판독한 기록 (isTemplateCopy = true)',base:'valid',value:x=>x.cp},
    {key:'al',label:'위험·대책 정합률',definition:'변환본의 hazardActionAlignment가 aligned인 기록',base:'depth',value:x=>x.al},
    {key:'sp',label:'구체성 3점 비율',definition:'변환본에서 specificityLevel이 3인 기록',base:'depth',value:x=>x.sp},
    {key:'high',label:'위험등급 상',definition:'1·2세대 원표기 legacyRiskLevel이 상인 기록',base:'oldDepth',value:x=>x.high},
];

export function exclusion(x: Evidence, m: Metric) {
    if (x.failed) return '분석 실패';
    if (x.rejected) return '반려';
    const b = m.base;
    if (b !== 'all') {
        if (!x.third && !x.legacy || (['legacy','oldDepth','fall'].includes(b) && !x.legacy) ||
            (['third','confirmed'].includes(b) && !x.third)) return '양식 제외';
        if (x.blank) return '백지';
        if (x.blank === undefined) return '제출 내용 미확인';
        if ((b === 'oldDepth' || b === 'depth') && x.suspect) return '오역 의심';
        if (b === 'confirmed' && !x.request) return '확인된 요청 외';
        if (b === 'fall' && !x.pair) return '비교 문항 부족';
        if (b === 'fall' && !x.mentions) return '추락 표현 미탐지';
    }
    if (m.value(x) === undefined) return '미판정·값 누락';
    return '';
}

export function compute(rows:Evidence[], metric:Metric) {
    const excluded = new Map<string,number>();
    let total = 0, yes = 0;
    for (const x of rows) {
        const reason = exclusion(x,metric);
        if (reason) excluded.set(reason, (excluded.get(reason) || 0)+1);
        else { total++; if (metric.value(x)) yes++; }
    }
    const missing = excluded.get('미판정·값 누락') || 0;
    return {yes,total,rate: total ? (100*yes/total).toFixed(1)+'%' : '산출 보류', missing,
        reasons: [...excluded].map(([k,v]) => k+' '+v+'건').join(' · ')};
}
