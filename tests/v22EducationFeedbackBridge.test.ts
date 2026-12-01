import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkerRecord } from '../types';
import {
    clearV22EducationFeedback,
    extractAnonymizedV22Feedback,
    publishV22FeedbackToEducation,
    readV22EducationFeedback,
    V22_EDU_FEEDBACK_STORAGE_KEY,
    V22_EDU_FEEDBACK_UPDATED_EVENT,
} from '../utils/v22EducationFeedbackBridge';

afterEach(() => {
    vi.unstubAllGlobals();
});

const makeWorkerRecord = (overrides: Partial<WorkerRecord> = {}): WorkerRecord => ({
    id: 'rec-1',
    name: '홍길동',
    jobField: '비계',
    date: '2026-04-01',
    nationality: '베트남',
    language: 'VI',
    handwrittenAnswers: [{ questionNumber: '1', answerText: '고소작업 난간 흔들림', koreanTranslation: '고소작업 난간 흔들림' }],
    fullText: '고소작업 난간 흔들림',
    koreanTranslation: '고소작업 난간 흔들림',
    safetyScore: 84,
    safetyLevel: '중급',
    strengths: [],
    strengths_native: [],
    weakAreas: [],
    weakAreas_native: [],
    improvement: '',
    improvement_native: '',
    suggestions: [],
    suggestions_native: [],
    aiInsights: '',
    aiInsights_native: '',
    selfAssessedRiskLevel: '상',
    ...overrides,
});

describe('V2.2 PSI-RA-02 -> A4 Education Anonymized Feedback Bridge', () => {
    it('strips worker names, proxy writer names, and signature data from extracted feedback items and snippet', () => {
        const record = makeWorkerRecord({
            name: '응우옌반남',
            originalImage: 'data:image/png;base64,SENSITIVE_SIGNATURE_DATA',
            profileImage: 'data:image/jpeg;base64,SENSITIVE_WORKER_PHOTO',
            ra02Metadata: {
                formCode: 'PSI-RA-02',
                revision: 'Rev. 2.2',
                languageCode: 'VI',
                writingMode: 'assisted',
                proxyWriterName: '김대필반장',
                signatureVerified: true,
                q1WorkLocation: '103동 5층 외부 비계 (김대필반장 확인)',
                q1WorkTask: '비계 발판 고정',
                q2SelectedHazards: ['fall', 'falling-object'],
                q2ValidationStatus: 'valid',
                q3ExperienceSource: 'direct',
                q3SiteCheckNeed: 'needed',
                q4SiteRequest: '응우옌반남 작업 구역 안전난간 볼트 체결 보강 요청',
                q4Status: 'provided',
            },
            riskFollowupEvents: [
                {
                    id: 'fu-1',
                    caseId: 'case-1',
                    questionNumber: 3,
                    status: 'completed',
                    timestamp: '2026-04-01T10:00:00Z',
                    actor: '안전팀',
                    owner: '안전팀',
                    actionDetail: '응우옌반남 구역 비계 안전난간 보강 완료',
                },
            ],
            workerVoiceEvents: [
                {
                    id: 'wv-1',
                    caseId: 'case-1',
                    timestamp: '2026-04-01T11:00:00Z',
                    actor: '안전팀',
                    kind: 'reply',
                    opinion: { recordId: 'rec-1', questionNumber: 3 },
                    state: 'delivered',
                    language: 'VI',
                    message: 'Lan can an toan da duoc gia co.',
                },
            ],
        });

        const payload = extractAnonymizedV22Feedback([record]);
        const serialized = JSON.stringify(payload);

        expect(payload.opinionCount).toBe(1);
        expect(payload.confirmedIncidentCount).toBe(1);
        expect(payload.actionCount).toBe(1);
        expect(payload.nativeReplyCount).toBe(1);
        expect(payload.items).toHaveLength(1);
        expect(payload.items[0].hazardSummary).toContain('추락');
        expect(payload.items[0].actionSummary).toContain('비계 안전난간 보강 완료');
        expect(payload.items[0].replyDelivered).toBe(true);

        expect(serialized).not.toContain('응우옌반남');
        expect(serialized).not.toContain('김대필반장');
        expect(serialized).not.toContain('SENSITIVE_SIGNATURE_DATA');
        expect(serialized).not.toContain('SENSITIVE_WORKER_PHOTO');
        expect(payload.coreMessageSnippet).toContain('[이전 회차 확인·조치 회신]');
        expect(payload.coreMessageSnippet).not.toContain('응우옌반남');
    });

    it('publishes, reads, dispatches update event, and clears storage cleanly', () => {
        const store = new Map<string, string>();
        const dispatched: string[] = [];

        class MockCustomEvent {
            type: string;
            detail: unknown;
            constructor(type: string, init?: { detail?: unknown }) {
                this.type = type;
                this.detail = init?.detail;
            }
        }

        vi.stubGlobal('CustomEvent', MockCustomEvent);
        vi.stubGlobal('window', {
            localStorage: {
                getItem: (key: string) => store.get(key) ?? null,
                setItem: (key: string, val: string) => {
                    store.set(key, val);
                },
                removeItem: (key: string) => {
                    store.delete(key);
                },
            },
            dispatchEvent: (evt: { type: string }) => {
                dispatched.push(evt.type);
                return true;
            },
        });

        const published = publishV22FeedbackToEducation([
            makeWorkerRecord({
                ra02Metadata: {
                    formCode: 'PSI-RA-02',
                    revision: 'Rev. 2.2',
                    languageCode: 'KO',
                    writingMode: 'self',
                    q2SelectedHazards: ['electric'],
                    q2ValidationStatus: 'valid',
                    q3ExperienceSource: 'witnessed',
                    q3SiteCheckNeed: 'needed',
                    q4PersonalAction: '절연장갑 착용 후 배전반 작업',
                    q4Status: 'provided',
                },
            }),
        ]);

        expect(store.has(V22_EDU_FEEDBACK_STORAGE_KEY)).toBe(true);
        expect(dispatched).toContain(V22_EDU_FEEDBACK_UPDATED_EVENT);

        const loaded = readV22EducationFeedback();
        expect(loaded?.id).toBe(published.id);
        expect(loaded?.items[0].hazardSummary).toContain('감전');

        clearV22EducationFeedback();
        expect(readV22EducationFeedback()).toBeNull();
    });
});
