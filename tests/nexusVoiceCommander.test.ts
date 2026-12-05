import { describe, expect, it } from 'vitest';
import {
    buildNexusExternalAiBriefingPrompt,
    buildNexusVoiceBriefingSpeech,
    parseNexusVoiceCommand,
    type NexusVoiceSnapshot,
} from '../utils/nexusVoiceCommander';

const sampleSites = [
    { siteId: 'site-1', siteName: '제1현장 지하 RC구간', shortLabel: '제1현장' },
    { siteId: 'site-2', siteName: '제2현장 초고층 타워크레인구간', shortLabel: '제2현장' },
];

const sampleSnapshot: NexusVoiceSnapshot = {
    scopeLabel: '제1현장 지하 RC구간',
    asOfDate: '2026-12-05',
    workspaceRole: 'hq',
    orbitLayer: 'structural',
    selectedNodeIndex: '09',
    selectedNodeTitle: '타워크레인·양중',
    selectedNodeDetail: '인양물 하부 출입통제 및 줄걸이 2인 1조 확인',
    stopWorkCount: 2,
    openCaseCount: 5,
    equipmentPendingCount: 3,
    investigationPendingCount: 1,
    incompleteTrainingCount: 4,
    workerRecordCount: 42,
    managedSites: sampleSites,
};

describe('SafetyNexus 0-won Korean Voice Commander & External Paid AI Prompt Bridge', () => {
    it('parses orbit switches, node synonyms, zoom/motion controls, site selection, and navigation commands', () => {
        expect(parseNexusVoiceCommand('10대 골조 보기', sampleSites)).toMatchObject({
            kind: 'switch_layer',
            layer: 'structural',
        });
        expect(parseNexusVoiceCommand('6대 핵심기능 궤도', sampleSites)).toMatchObject({
            kind: 'switch_layer',
            layer: 'modules',
        });
        expect(parseNexusVoiceCommand('5단계 순환 보여줘', sampleSites)).toMatchObject({
            kind: 'switch_layer',
            layer: 'cycle',
        });

        expect(parseNexusVoiceCommand('타워크레인 보여줘', sampleSites)).toMatchObject({
            kind: 'focus_node',
            layer: 'structural',
            nodeIndex: 8,
        });
        expect(parseNexusVoiceCommand('외부 비계 확인', sampleSites)).toMatchObject({
            kind: 'focus_node',
            layer: 'structural',
            nodeIndex: 7,
        });
        expect(parseNexusVoiceCommand('지하 RC 공정', sampleSites)).toMatchObject({
            kind: 'focus_node',
            layer: 'structural',
            nodeIndex: 0,
        });
        expect(parseNexusVoiceCommand('실천약속 열어줘', sampleSites)).toMatchObject({
            kind: 'focus_node',
            layer: 'cycle',
            nodeIndex: 4,
        });

        expect(parseNexusVoiceCommand('구체 확대', sampleSites)).toMatchObject({
            kind: 'zoom_sphere',
            mode: 'in',
        });
        expect(parseNexusVoiceCommand('구체 멈춰', sampleSites)).toMatchObject({
            kind: 'toggle_motion',
            paused: true,
        });
        expect(parseNexusVoiceCommand('전체화면', sampleSites)).toMatchObject({
            kind: 'toggle_immersive',
            enabled: true,
        });

        expect(parseNexusVoiceCommand('제2현장 열어줘', sampleSites)).toMatchObject({
            kind: 'select_site',
            siteId: 'site-2',
        });
        expect(parseNexusVoiceCommand('전사 전체 현황', sampleSites)).toMatchObject({
            kind: 'select_site',
            siteId: '',
        });

        expect(parseNexusVoiceCommand('작업중지 현황 보여줘', sampleSites)).toMatchObject({
            kind: 'open_view',
            view: 'hq_ops',
            workbenchTab: 'inspect_03_06',
        });
        expect(parseNexusVoiceCommand('경영 브리핑 열어줘', sampleSites)).toMatchObject({
            kind: 'open_view',
            view: 'hq_bi',
        });
        expect(parseNexusVoiceCommand('위험성평가 기록지 이동', sampleSites)).toMatchObject({
            kind: 'navigate_page',
            page: 'ocr-analysis',
        });

        expect(parseNexusVoiceCommand('오늘 브리핑 읽어줘', sampleSites)).toMatchObject({
            kind: 'read_briefing',
        });
        expect(parseNexusVoiceCommand('제미나이 지시문 복사', sampleSites)).toMatchObject({
            kind: 'copy_ai_prompt',
            target: 'gemini',
        });
        expect(parseNexusVoiceCommand('챗지피티 프롬프트 복사', sampleSites)).toMatchObject({
            kind: 'copy_ai_prompt',
            target: 'chatgpt',
        });
        expect(parseNexusVoiceCommand('읽기 중지', sampleSites)).toMatchObject({
            kind: 'stop_speaking',
        });
    });

    it('builds concise spoken briefing and anonymized paid Gemini/ChatGPT prompts with 0-won privacy guard', () => {
        const speech = buildNexusVoiceBriefingSpeech(sampleSnapshot);
        expect(speech).toContain('2026-12-05');
        expect(speech).toContain('제1현장 지하 RC구간');
        expect(speech).toContain('09번 타워크레인·양중');
        expect(speech).toContain('작업중지 요청 2건');
        expect(speech).toContain('총 등록 기록지는 42건');

        const gemini = buildNexusExternalAiBriefingPrompt(
            sampleSnapshot,
            'gemini',
            '타워크레인 양중 작업 전 핵심 체크리스트 알려줘',
        );
        expect(gemini.targetUrl).toBe('https://gemini.google.com/app');
        expect(gemini.promptText).toContain('타워크레인·양중');
        expect(gemini.promptText).toContain('작업중지(Stop-Work) 미결: 2건');
        expect(gemini.promptText).toContain('타워크레인 양중 작업 전 핵심 체크리스트 알려줘');
        expect(gemini.promptText).toContain('개인식별정보는 포함하지 않았으며');

        const gpt = buildNexusExternalAiBriefingPrompt(sampleSnapshot, 'chatgpt');
        expect(gpt.targetUrl).toBe('https://chatgpt.com/');
        expect(gpt.promptText).toContain('비식별 현장 브리핑 분석 요청');
    });
});
