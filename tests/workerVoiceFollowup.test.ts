import { describe, expect, it } from 'vitest';
import type { WorkerRecord, WorkerRiskFollowupEvent, WorkerVoiceChange, WorkerVoiceOpinion } from '../types';
import { applyWorkerVoiceChange, buildWorkerVoiceMeetingCsv, isWorkerVoiceHistoryPreserved, summarizeWorkerVoice } from '../utils/workerVoiceFollowup';

const day = '2026-11-20';
const original = { recordId: 'A', questionNumber: 2 } as const;
const second = { recordId: 'B', questionNumber: 3 } as const;
const source = (id: string) => ({
    id, name: '개인 이름', language: 'vi', jobField: '형틀',
    handwrittenAnswers: [{questionNumber:'3', answerText:'비공개 필기 원문'}],
}) as WorkerRecord;
const field = (id: string,status: WorkerRiskFollowupEvent['status'], hour: number): WorkerRiskFollowupEvent => ({
    id, caseId:'incident', questionNumber:2, status, timestamp: day + 'T' + String(hour).padStart(2,'0') + ':00:00Z',
    actor:'현장 관리자', owner:'현장 담당', actionDetail:'현장 확인 내역', verifiedBy:status==='completed'?'현장검수':undefined,
});
const seed = () => ({...source('A'),riskFollowupEvents:[field('a','open',1),field('b','completed',2)]});
const context: WorkerVoiceChange = { kind:'context', context:{site:'현장 1',location:'2층',trade:'형틀',hazard:'난간'} };
const reply = (opinion: WorkerVoiceOpinion, state: 'draft'|'delivered'|'confirmed'|'disputed'|'unreachable', message='Đã kiểm tra lan can.') : WorkerVoiceChange =>
    ({kind:'reply',opinion,state,language:'vi',message,response: state==='unreachable'?'연락 경로 미지정':state==='disputed'?'다른 층입니다.':''});
const save = (r: WorkerRecord, change: WorkerVoiceChange, id: string) =>
    applyWorkerVoiceChange(r,'incident',change,'관리자',id,day+'T03:00:00Z',[r,source('B')]);

describe('worker voice incident and reply tracking',()=>{
    it('exports aggregate case counts without worker statements, names or replies', () => {
        const classified = save(seed(), context, 'classified');
        const delivered = save(classified, reply(original, 'delivered', 'PRIVATE_REPLY'), 'sent');
        const record = { ...delivered, name: 'PRIVATE_NAME', fullText: 'PRIVATE_STATEMENT' };
        const csv = buildWorkerVoiceMeetingCsv(summarizeWorkerVoice([record], day));
        expect(csv).toContain('"현장 1","2층","형틀","난간","1","1"');
        expect(csv).not.toContain('PRIVATE_');
    });
    it('counts multiple reviewed opinions once per incident and uses actual deliveries as the numerator',()=>{
        const classified = save(seed(),context,'c');
        const linked = save(classified,{kind:'link',opinion:second},'d');
        const draft = save(linked,reply(original,'draft'),'e');
        const sent = save(draft,reply(original,'delivered'),'f');
        expect(summarizeWorkerVoice([sent,source('B')],day)).toMatchObject({incidents:1,reachable:1,waiting:1,delivered:0,groups:[{incidents:1,opinions:2}]});
        const last = save(sent,reply(second,'delivered'),'g');
        const report = summarizeWorkerVoice([last,last,source('B')],day);
        expect(report).toMatchObject({incidents:1,reachable:1,waiting:0,delivered:1});
        expect(JSON.stringify(report)).not.toMatch(/비공개|개인 이름|Đã kiểm tra/);
        expect(isWorkerVoiceHistoryPreserved(linked,last)).toBe(true);
        expect(isWorkerVoiceHistoryPreserved(last,linked)).toBe(false);
    });
    it('retains verified evidence and delivered feedback, resetting reply eligibility after the worker disputes a result',()=>{
        const before = save(seed(),reply(original,'delivered'),'c');
        const disputed = save(before,reply(original,'disputed'),'d');
        expect(before.riskFollowupEvents).toHaveLength(2);
        expect(disputed.riskFollowupEvents?.at(-1)).toMatchObject({status:'reopened',caseId:'incident'});
        expect(disputed.workerVoiceEvents?.at(-1)).toMatchObject({state:'disputed',response:'다른 층입니다.',completionId:'b'});
        expect(summarizeWorkerVoice([disputed],day)).toMatchObject({unresolved:1,completed:0,reachable:0,delivered:0,reopenedThisWeek:1});
        const rechecked = {...disputed,riskFollowupEvents:[...disputed.riskFollowupEvents!,field('again','completed',4)]};
        expect(summarizeWorkerVoice([rechecked],day)).toMatchObject({completed:1,reachable:1,delivered:0,waiting:1});
    });
    it('rejects responses before delivery, unreviewed links, duplicate links, unlinking the original, and edits to immutable history',()=>{
        expect(()=>save(seed(),reply(original,'confirmed'),'c')).toThrow();
        expect(()=>save(seed(),{kind:'link',opinion:second},'c')).toThrow();
        const linked = save(save(seed(),context,'c'),{kind:'link',opinion:second},'d');
        expect(()=>save(linked,{kind:'link',opinion:second},'e')).toThrow();
        expect(()=>save(linked,{kind:'unlink',opinion:original},'e')).toThrow();
        const detached = save(linked,{kind:'unlink',opinion:second},'e');
        expect(summarizeWorkerVoice([detached],day).groups[0].opinions).toBe(1);
        const corrupt = {...detached,workerVoiceEvents:detached.workerVoiceEvents!.map(e=>({...e,actor:'다른 기록자'}))};
        expect(isWorkerVoiceHistoryPreserved(detached,corrupt)).toBe(false);
        expect(summarizeWorkerVoice([detached,corrupt],day)).toMatchObject({conflictingRecords:1,incidents:0});
    });
    it('preserves legacy open/verified states, excludes unreachable from eligible replies, and counts days from completion',()=>{
        expect(summarizeWorkerVoice([seed()],'2026-11-25')).toMatchObject({completed:1,waiting:1,oldestWaitingDays:5,unclassified:1});
        const noRoute = save(seed(),reply(original,'unreachable',''),'c');
        expect(summarizeWorkerVoice([noRoute],day)).toMatchObject({completed:1,reachable:0,unreachable:1,waiting:0});
        expect(summarizeWorkerVoice([noRoute],'2026-10-01')).toMatchObject({incidents:0,completed:0});
    });
});
