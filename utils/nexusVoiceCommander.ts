import type { Page } from '../types';
import {
    NEXUS_SPHERE_NODES_BY_LAYER,
    type NexusOrbitLayer,
} from './nexusSphereProjection';

export type NexusVoiceWorkspaceView =
    | 'hq_command'
    | 'hq_bi'
    | 'hq_ops'
    | 'hq_audit'
    | 'field_sphere'
    | 'field_ops'
    | 'field_inbox';

export type NexusVoiceWorkbenchTab =
    | 'equipment_photo'
    | 'inspect_03_06'
    | 'investigate_05_02'
    | 'training_04'
    | 'visit_01';

export interface NexusVoiceManagedSiteRef {
    siteId: string;
    siteName: string;
    shortLabel: string;
}

export interface NexusVoiceSnapshot {
    scopeLabel: string;
    asOfDate: string;
    workspaceRole: 'hq' | 'field';
    orbitLayer: NexusOrbitLayer;
    selectedNodeIndex: string;
    selectedNodeTitle: string;
    selectedNodeDetail: string;
    stopWorkCount: number;
    openCaseCount: number;
    equipmentPendingCount: number;
    investigationPendingCount: number;
    incompleteTrainingCount: number;
    workerRecordCount: number;
    managedSites: readonly NexusVoiceManagedSiteRef[];
}

export type NexusVoiceIntent =
    | { kind: 'switch_layer'; layer: NexusOrbitLayer; rawText: string }
    | { kind: 'focus_node'; layer: NexusOrbitLayer; nodeIndex: number; label: string; rawText: string }
    | { kind: 'step_node'; delta: 1 | -1; rawText: string }
    | { kind: 'zoom_sphere'; mode: 'in' | 'out' | 'reset'; rawText: string }
    | { kind: 'toggle_motion'; paused: boolean; rawText: string }
    | { kind: 'toggle_immersive'; enabled?: boolean; rawText: string }
    | { kind: 'select_site'; siteId: string; label: string; rawText: string }
    | {
          kind: 'open_view';
          view: NexusVoiceWorkspaceView;
          workbenchTab?: NexusVoiceWorkbenchTab;
          label: string;
          rawText: string;
      }
    | { kind: 'navigate_page'; page: Page; label: string; rawText: string }
    | { kind: 'read_briefing'; rawText: string }
    | { kind: 'copy_ai_prompt'; target: 'gemini' | 'chatgpt'; rawText: string }
    | { kind: 'stop_speaking'; rawText: string }
    | { kind: 'unknown'; rawText: string };

export const NEXUS_VOICE_QUICK_CHIPS: ReadonlyArray<{ label: string; command: string }> = [
    { label: '오늘 브리핑 읽어줘', command: '오늘 브리핑 읽어줘' },
    { label: '10대 골조 보기', command: '10대 골조 보기' },
    { label: '타워크레인 노드', command: '타워크레인 보여줘' },
    { label: '작업중지 현황', command: '작업중지 현황 보여줘' },
    { label: '경영 브리핑', command: '경영 브리핑 열어줘' },
    { label: '위험성평가 이동', command: '위험성평가 기록지 열어줘' },
];

const normalizeVoiceText = (raw: string): string =>
    raw
        .toLowerCase()
        .replace(/[\s\-_·.,!?'"()]+/g, '')
        .trim();

const NODE_SYNONYM_MAP: ReadonlyArray<{
    patterns: readonly string[];
    layer: NexusOrbitLayer;
    nodeIndex: number;
    label: string;
}> = [
    // Cycle (5단계 순환)
    { patterns: ['위험작업', '1단계'], layer: 'cycle', nodeIndex: 0, label: '01 위험작업' },
    { patterns: ['위험요소', '2단계'], layer: 'cycle', nodeIndex: 1, label: '02 위험요소' },
    { patterns: ['자가평가', '3단계'], layer: 'cycle', nodeIndex: 2, label: '03 자가평가' },
    { patterns: ['안전조치', '4단계'], layer: 'cycle', nodeIndex: 3, label: '04 안전조치' },
    { patterns: ['실천약속', '5단계약속'], layer: 'cycle', nodeIndex: 4, label: '05 실천약속' },
    // Modules (6대 핵심기능)
    { patterns: ['행선지', '순회점검'], layer: 'modules', nodeIndex: 0, label: '01 행선지·현장점검' },
    { patterns: ['사고사례', '데이터db'], layer: 'modules', nodeIndex: 1, label: '02 사고사례 데이터 DB' },
    { patterns: ['ai사진점검', '인공지능사진'], layer: 'modules', nodeIndex: 2, label: '03 AI 사진점검' },
    { patterns: ['대표이사교육', '대표이사안전교육'], layer: 'modules', nodeIndex: 3, label: '04 대표이사 안전교육' },
    { patterns: ['사고조사', '원인분석'], layer: 'modules', nodeIndex: 4, label: '05 AI 사고조사·원인분석' },
    { patterns: ['조치재점검', '조치인계'], layer: 'modules', nodeIndex: 5, label: '06 조치·재점검·인계' },
    // Structural (골조·지하RC 10대 공정)
    { patterns: ['지하rc', '지하구조물', '지하층'], layer: 'structural', nodeIndex: 0, label: '01 지하 RC구조물' },
    { patterns: ['형틀공정', '거푸집'], layer: 'structural', nodeIndex: 1, label: '02 형틀공정' },
    { patterns: ['갱폼', '갱폼인상'], layer: 'structural', nodeIndex: 2, label: '03 갱폼 인상·해체' },
    { patterns: ['al폼', '알폼', '알루미늄폼'], layer: 'structural', nodeIndex: 3, label: '04 AL폼 설치·해체' },
    { patterns: ['철근배근', '철근'], layer: 'structural', nodeIndex: 4, label: '05 철근배근' },
    { patterns: ['콘크리트타설', '타설', '펌프카'], layer: 'structural', nodeIndex: 5, label: '06 콘크리트 타설' },
    { patterns: ['시스템동바리', '동바리'], layer: 'structural', nodeIndex: 6, label: '07 시스템동바리' },
    { patterns: ['시스템비계', '외부비계', '비계'], layer: 'structural', nodeIndex: 7, label: '08 외부 시스템비계' },
    { patterns: ['타워크레인', '크레인', '양중'], layer: 'structural', nodeIndex: 8, label: '09 타워크레인·양중' },
    { patterns: ['고소작업대', '고소작업', '렌탈', '스카이'], layer: 'structural', nodeIndex: 9, label: '10 고소작업대' },
];

const LAYER_LABELS: Record<NexusOrbitLayer, string> = {
    cycle: '5단계 안전지능 순환',
    modules: '6대 핵심기능 궤도',
    structural: '골조·지하RC 10대 공정',
};

/**
 * API 호출 0원 · 결정론적 한국어 음성/텍스트 명령 파서
 */
export function parseNexusVoiceCommand(
    rawTranscript: string,
    managedSites: readonly NexusVoiceManagedSiteRef[] = [],
): NexusVoiceIntent {
    const rawText = rawTranscript.trim();
    const norm = normalizeVoiceText(rawText);
    if (!norm) return { kind: 'unknown', rawText };

    // 1. 음성 출력 즉시 중지
    if (/조용히|음성중지|말멈춰|읽기중지|읽지마|음성꺼/.test(norm)) {
        return { kind: 'stop_speaking', rawText };
    }

    // 2. 외부 유료 AI (0원 지시문 복사 브리지)
    if ((norm.includes('제미나이') || norm.includes('gemini')) && /복사|지시문|프롬프트|질문|보내|열어/.test(norm)) {
        return { kind: 'copy_ai_prompt', target: 'gemini', rawText };
    }
    if ((norm.includes('챗지피티') || norm.includes('지피티') || norm.includes('chatgpt') || norm.includes('gpt')) && /복사|지시문|프롬프트|질문|보내|열어/.test(norm)) {
        return { kind: 'copy_ai_prompt', target: 'chatgpt', rawText };
    }

    // 3. 오늘 브리핑 읽어주기
    if (/브리핑읽|현황읽|요약읽|상황말해|브리핑말해|브리핑들|오늘브리핑/.test(norm)) {
        return { kind: 'read_briefing', rawText };
    }

    // 4. 현장 필터 선택 (전사 또는 등록된 현장명)
    if (/전사전체|전체현장|모든현장|전사통합/.test(norm)) {
        return { kind: 'select_site', siteId: '', label: '전사 전체 현장', rawText };
    }
    for (const site of managedSites) {
        const candidates = [site.shortLabel, site.siteName, site.siteId].map(normalizeVoiceText).filter(Boolean);
        if (candidates.some(c => norm.includes(c))) {
            return { kind: 'select_site', siteId: site.siteId, label: site.shortLabel || site.siteName, rawText };
        }
    }

    // 5. 작업 화면 / 탭 전환 (경영 BI, 작업중지, 사진 결재 등)
    if (/작업중지|스톱워크|stopwork|시정조치관제/.test(norm)) {
        return {
            kind: 'open_view',
            view: 'hq_ops',
            workbenchTab: 'inspect_03_06',
            label: '작업중지 · 시정조치 관제',
            rawText,
        };
    }
    if (/건설기계|장비사진|사진결재|사진승인/.test(norm)) {
        return {
            kind: 'open_view',
            view: 'hq_ops',
            workbenchTab: 'equipment_photo',
            label: '건설기계 사진 결재함',
            rawText,
        };
    }
    if (/경영브리핑|대표이사보고|경영bi|매트릭스/.test(norm)) {
        return { kind: 'open_view', view: 'hq_bi', label: '경영 브리핑 BI', rawText };
    }
    if (/증빙zip|이행증빙|법정증빙|감사자료/.test(norm)) {
        return { kind: 'open_view', view: 'hq_audit', label: '법정 이행 · 증빙 패키지', rawText };
    }
    if (/구체화면|입체구체|황금구체|원형구체|전사지휘/.test(norm) && !/확대|축소|멈춰|정지/.test(norm)) {
        return { kind: 'open_view', view: 'hq_command', label: '3D 입체 지휘 구체', rawText };
    }

    // 6. 구체 궤도 레이어 전환
    if (/10대골조|골조공정|지하rc궤도|보기03|보기3/.test(norm)) {
        return { kind: 'switch_layer', layer: 'structural', rawText };
    }
    if (/6대기능|6대핵심|핵심기능궤도|보기02|보기2/.test(norm)) {
        return { kind: 'switch_layer', layer: 'modules', rawText };
    }
    if (/5단계|안전지능순환|보기01|보기1/.test(norm)) {
        return { kind: 'switch_layer', layer: 'cycle', rawText };
    }

    // 7. 구체 노드 직접 포커스 (21개 전체 노드 매칭)
    for (const synonym of NODE_SYNONYM_MAP) {
        if (synonym.patterns.some(p => norm.includes(normalizeVoiceText(p)))) {
            return {
                kind: 'focus_node',
                layer: synonym.layer,
                nodeIndex: synonym.nodeIndex,
                label: synonym.label,
                rawText,
            };
        }
    }
    for (const layerKey of ['cycle', 'modules', 'structural'] as const) {
        const nodes = NEXUS_SPHERE_NODES_BY_LAYER[layerKey];
        for (let idx = 0; idx < nodes.length; idx++) {
            const titleNorm = normalizeVoiceText(nodes[idx].title);
            if (titleNorm && norm.includes(titleNorm)) {
                return {
                    kind: 'focus_node',
                    layer: layerKey,
                    nodeIndex: idx,
                    label: `${nodes[idx].index} ${nodes[idx].title}`,
                    rawText,
                };
            }
        }
    }

    // 8. 8대 핵심 화면 이동
    if (/위험성평가|기록지|ocr/.test(norm)) {
        return { kind: 'navigate_page', page: 'ocr-analysis', label: '03 · 위험성평가 · OCR', rawText };
    }
    if (/이행체계|안전보건이행|경영책임자/.test(norm)) {
        return { kind: 'navigate_page', page: 'sapa-defense-center', label: '02 · 안전보건 이행체계', rawText };
    }
    if (/교육자료제작|a4교육/.test(norm)) {
        return { kind: 'navigate_page', page: 'a4-education-material', label: '연계 · A4 교육자료 제작', rawText };
    }
    if (/교육환류|서명현황|전파교육/.test(norm)) {
        return { kind: 'navigate_page', page: 'education-return', label: '04 · 교육 환류', rawText };
    }
    if (/사진점검|지적조치|개선대장/.test(norm)) {
        return { kind: 'navigate_page', page: 'safety-compliance-hub', label: '05 · 사진점검 · 지적조치', rawText };
    }
    if (/근로자명부|근로자관리|근로자목록/.test(norm)) {
        return { kind: 'navigate_page', page: 'worker-management', label: '06 · 근로자 명부 · 이력', rawText };
    }
    if (/동종재해|사고빅데이터|증빙리포트|종합보고서/.test(norm)) {
        return { kind: 'navigate_page', page: 'accident-bigdata', label: '07 · 동종재해 · 증빙리포트', rawText };
    }
    if (/시스템설정|환경설정|erp설정|권한설정|사옥스킨/.test(norm)) {
        return { kind: 'navigate_page', page: 'settings', label: '08 · 환경 · ERP · 권한', rawText };
    }
    if (/관제센터|대시보드/.test(norm)) {
        return { kind: 'navigate_page', page: 'dashboard', label: '현장 안전 관제센터', rawText };
    }

    // 9. 구체 회전 / 확대·축소 / 모션 / 전체화면 제어
    if (/전체화면|몰입모드|크게봐|구체크게/.test(norm)) {
        return { kind: 'toggle_immersive', enabled: true, rawText };
    }
    if (/전체화면닫|몰입해제|원래크기|축소화면|나가기/.test(norm)) {
        return { kind: 'toggle_immersive', enabled: false, rawText };
    }
    if (/다음항목|다음노드|다음포인트|다음으로|오른쪽회전/.test(norm) || norm === '다음') {
        return { kind: 'step_node', delta: 1, rawText };
    }
    if (/이전항목|이전노드|이전포인트|이전으로|왼쪽회전/.test(norm) || norm === '이전') {
        return { kind: 'step_node', delta: -1, rawText };
    }
    if (/구체확대|가까이|줌인|확대해/.test(norm)) {
        return { kind: 'zoom_sphere', mode: 'in', rawText };
    }
    if (/구체축소|멀리|줌아웃|축소해/.test(norm)) {
        return { kind: 'zoom_sphere', mode: 'out', rawText };
    }
    if (/정면맞춤|정면보기|원위치|초기화/.test(norm)) {
        return { kind: 'zoom_sphere', mode: 'reset', rawText };
    }
    if (/구체멈춰|회전멈춰|일시정지|모션정지|멈춰/.test(norm)) {
        return { kind: 'toggle_motion', paused: true, rawText };
    }
    if (/구체돌려|구체회전|회전시작|모션재생|다시돌려|돌려줘/.test(norm)) {
        return { kind: 'toggle_motion', paused: false, rawText };
    }

    return { kind: 'unknown', rawText };
}

/**
 * 브라우저 TTS(window.speechSynthesis)용 익명 안전 현황 브리핑 문장을 생성합니다.
 */
export function buildNexusVoiceBriefingSpeech(snapshot: NexusVoiceSnapshot): string {
    const scope = snapshot.scopeLabel || '전사 통합 현장';
    const layerName = LAYER_LABELS[snapshot.orbitLayer];
    const parts = [
        `${snapshot.asOfDate} ${scope} 기준 안전 브리핑입니다.`,
        `현재 구체는 ${layerName}의 ${snapshot.selectedNodeIndex}번 ${snapshot.selectedNodeTitle} 항목을 비추고 있습니다.`,
        snapshot.stopWorkCount > 0
            ? `미해결 작업중지 요청 ${snapshot.stopWorkCount}건이 우선 확인 대상입니다.`
            : '미해결 작업중지 요청은 없습니다.',
        snapshot.openCaseCount > 0
            ? `진행 중인 현장 시정조치는 ${snapshot.openCaseCount}건입니다.`
            : '진행 중인 시정조치 미결 건은 없습니다.',
        snapshot.equipmentPendingCount > 0
            ? `건설기계 사진 검토 대기가 ${snapshot.equipmentPendingCount}건 있습니다.`
            : '',
        snapshot.incompleteTrainingCount > 0
            ? `미완료 교육 회차는 ${snapshot.incompleteTrainingCount}건입니다.`
            : '',
        `총 등록 기록지는 ${snapshot.workerRecordCount}건입니다.`,
    ];
    return parts.filter(Boolean).join(' ');
}

/**
 * 유료 Gemini / ChatGPT 구독 웹앱에 붙여넣어 0원으로 추가 해석·대책 보고서를 얻는 프롬프트 생성기.
 * 근로자 성명 등 개인식별정보는 포함하지 않습니다.
 */
export function buildNexusExternalAiBriefingPrompt(
    snapshot: NexusVoiceSnapshot,
    target: 'gemini' | 'chatgpt',
    spokenQuestion?: string,
): { promptText: string; targetUrl: string; targetLabel: string } {
    const targetUrl =
        target === 'gemini' ? 'https://gemini.google.com/app' : 'https://chatgpt.com/';
    const targetLabel = target === 'gemini' ? 'Gemini 유료 웹' : 'ChatGPT 유료 웹';
    const cleanQuestion = (spokenQuestion || '').trim();

    const lines = [
        '[PSI 안전지능 입체관제 — 비식별 현장 브리핑 분석 요청]',
        `기준일: ${snapshot.asOfDate} · 범위: ${snapshot.scopeLabel || '전사 통합 현장'} · 권한모드: ${snapshot.workspaceRole === 'hq' ? '본사 경영진' : '현장 실행'}`,
        `현재 구체 포커스: ${LAYER_LABELS[snapshot.orbitLayer]} / ${snapshot.selectedNodeIndex}. ${snapshot.selectedNodeTitle}`,
        `- 포커스 설명: ${snapshot.selectedNodeDetail}`,
        `- 작업중지(Stop-Work) 미결: ${snapshot.stopWorkCount}건`,
        `- 진행 중 시정조치: ${snapshot.openCaseCount}건`,
        `- 건설기계 사진 검토 대기: ${snapshot.equipmentPendingCount}건`,
        `- 사고조사 결재 대기: ${snapshot.investigationPendingCount}건`,
        `- 교육 이행 미완료: ${snapshot.incompleteTrainingCount}건`,
        `- 누적 위험성평가 기록지(비식별 건수): ${snapshot.workerRecordCount}건`,
        '',
        cleanQuestion
            ? `현장 질의: "${cleanQuestion}"`
            : '요청사항: 위 지표를 바탕으로 오늘 작업 전 안전교육·조례 및 경영진 보고에 바로 쓸 수 있는 1) 최우선 예방조치 3가지, 2) 공종·작업중지 확인 체크포인트 3가지, 3) 근로자 전달용 2줄 핵심 메시지를 간결하게 정리해 주세요.',
        '',
        '※ 주의: 개인 실명·주민번호·연락처 등 개인식별정보는 포함하지 않았으며, 현장 관리자의 최종 판단·확인 자료로 활용합니다.',
    ];

    return {
        promptText: lines.join('\n'),
        targetUrl,
        targetLabel,
    };
}
