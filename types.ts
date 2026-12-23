import type { LegacyBackupProvenance } from './utils/legacyBackupMigration';

export type Page =
    'dashboard' | 
    'safety-nexus' |
    'sapa-defense-center' |
    'ocr-analysis' | 
    'accident-bigdata' |
    'education-return' |
    'monthly-guidance-report' |
    'a4-education-material' |
    'ppt-pdf-one-page-summary' |
    'worker-management' | 
    'predictive-analysis' |
    'performance-analysis' |
    'safety-checks' |
    'site-issue-management' |
    'reports' |
    'feedback' |
    'introduction' |
    'individual-report' |
    'admin-training' |
    'worker-training' |
    'safety-behavior-management' |
    'safety-compliance-hub' |
    'safety-inspector' |
    'survey-intelligence' |
    'settings' |
    // Mobile 12-screen additions (Phase B-2)
    'field-context-input' |
    'intervention-coaching' |
    'judgment-tagging-input';

export type ModalState = {
    type: 'workerHistory' | 'recordDetail' | null;
    record?: WorkerRecord;
    workerName?: string;
    source?: 'worker-management-photo-queue' | 'ocr-analysis';
    queueRecordIds?: string[];
};

export type AssessmentCadence = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'custom';

export interface AssessmentCyclePolicySnapshot {
    cadence: AssessmentCadence;
    weeklyDueDay: number;
    monthlyDueDay: number;
    customIntervalDays: number;
    anchorDate: string;
    policyVersion: string;
    effectiveFrom: string;
    timeZone: string;
}

export interface AssessmentCycleSettings extends AssessmentCyclePolicySnapshot {
    recordLabel: string;
    policyHistory?: AssessmentCyclePolicySnapshot[];
}

export interface AppSettings {
    siteName: string;
    siteRegionCode?: string;
    siteManager: string;
    safetyManager: string;
    jobFields: string[];
    apiKey: string;
    assessmentCycle?: AssessmentCycleSettings;
    trainingLanguagePreset?: string[];
    competencyWeights?: {
        psychological: number;
        jobUnderstanding: number;
        riskAssessmentUnderstanding: number;
        proficiency: number;
        improvementExecution: number;
        repeatViolationPenalty: number;
        version: string;
    };
    safetyLevelThresholds?: {
        advancedMin: number;
        intermediateMin: number;
    };
    batchSplitSize?: number; // 일괄 재분석 분할 단위 (기본 50건)
    approvalPolicy?: {
        strictRoleGate: boolean;
    };
    feedbackChannel?: {
        webhookUrl: string;
        timeoutMs: number;
        includeMetadata: boolean;
    };
}

export interface PsiFeedbackMetadata {
    appVersion: string;
    userAgentSummary: string;
    timezone: string;
}

export type PsiFeedbackType =
    | '긴급'
    | '버그'
    | '기능'
    | 'Gemini협업'
    | '디자인'
    | '번역OCR'
    | '모바일UX'
    | '특허법무'
    | '운영';

export interface PsiFeedbackPayload {
    id: string;
    type: PsiFeedbackType;
    content: string;
    timestamp: string;
    metadata: PsiFeedbackMetadata;
}

export type OcrErrorType =
    | 'QUALITY'
    | 'RESOLUTION'
    | 'HANDWRITING'
    | 'LAYOUT'
    | 'UNKNOWN';

export type OcrFailureCode =
    | 'QUOTA'
    | 'KEY'
    | 'FORMAT'
    | 'PARSE'
    | 'PAYLOAD'
    | 'NETWORK'
    | 'UNKNOWN';

/**
 * OCR 처리 경로 상태 (비용 통제 운영 규칙)
 * - TEXT_READY: 현재 텍스트 품질로 운영 가능
 * - OCR_REQUIRED: 이미지 재처리가 필요한 대상
 * - TEXT_ONLY_REVIEW: 이미지가 없어 관리자 텍스트 검토가 필요한 대상
 */
export type OcrProcessingStatus =
    | 'TEXT_READY'
    | 'OCR_REQUIRED'
    | 'TEXT_ONLY_REVIEW';

/**
 * UNKNOWN 실패코드 2차 분류 (P0 운영 안정성)
 * - network-like  : 네트워크/타임아웃/fetch 오류 의심
 * - parse-like    : 응답 JSON 파싱 실패/빈 텍스트 의심
 * - policy-like   : API 키/권한/할당량 정책 제한 의심
 * - uncategorized : 분류 불가, 수동 확인 필요
 */
export type OcrUnknownSubCategory =
    | 'network-like'
    | 'parse-like'
    | 'policy-like'
    | 'uncategorized';

/**
 * OCR 추적 정보 (P0 Trace 표준화)
 * 재분석/OCR 경로마다 저장하여 장애 원인 재현성을 확보한다.
 */
export interface OcrTraceInfo {
    /** 실제 실행된 프로바이더 경로 */
    providerUsed: 'server_gemini' | 'client_gemini' | 'client_fallback' | 'unknown';
    /** 실제 요청에 사용된 Google 프로젝트 요금 등급 */
    billingTier?: 'free' | 'paid';
    /** 명시 승인 후 발생한 유료 generateContent 호출 수(정책상 0 또는 1) */
    paidCalls?: number;
    /** 무료 공급자 할당량 소진 여부 */
    freeQuotaExhausted?: boolean;
    /** 유료 OCR 승인이 실제 소비되었는지 여부 */
    paidApprovalUsed?: boolean;
    /** 승인 nonce의 SHA-256 식별자. 원문 토큰·키는 기록하지 않음 */
    paidApprovalNonceHash?: string | null;
    /** 총 소요 시간 (ms) */
    latencyMs: number;
    /** API 재시도 횟수 */
    attempts: number;
    /** 폴백 깊이 (0 = 서버 직성공, 1 = 1단계 폴백 등) */
    fallbackDepth: number;
    /** 최종 채택된 모델 ID */
    modelUsed?: string;
    /** 실제로 요청한 모델 목록 (최대 2회) */
    modelsAttempted?: string[];
    /** 저신뢰 결과 때문에 정밀 모델로 승격했는지 여부 */
    precisionEscalated?: boolean;
    /** 문서별 예상비용 상한 때문에 추가 승격을 막았는지 여부 */
    costGuardBlocked?: boolean;
    /** 구조·필드·Q1~Q5를 합친 품질 점수 (0~1) */
    qualityScore?: number;
    /** 승격 또는 검수 사유 코드 */
    qualityReasons?: string[];
    /** 공급자 응답 기준 누적 입력 토큰 */
    inputTokens?: number;
    /** 공급자 응답 기준 누적 출력 토큰 */
    outputTokens?: number;
    /** 공급자 응답 기준 누적 thinking 토큰 */
    thinkingTokens?: number;
    /** 공식 단가 카탈로그 기준 예상 비용(USD) */
    estimatedCostUsd?: number;
    /** 최종 실패코드 (성공 시 undefined) */
    finalCode?: OcrFailureCode;
    /** 추적 기록 타임스탬프 */
    recordedAt: string;
}

export type OcrDocumentType = 'psi-risk-assessment' | 'other-safety-document' | 'unknown';
export type PsiFormVariant = 'form-1-legacy' | 'form-2-psi' | 'form-v21-ko' | 'form-v22-ra02' | 'unknown';

export type PsiRa02LanguageCode =
    | 'KO'
    | 'VI'
    | 'ZH'
    | 'TH'
    | 'ID'
    | 'MN'
    | 'KM'
    | 'RU'
    | 'UZ'
    | 'MY'
    | 'KK'
    | 'HI';

export type PsiRa02WritingMode = 'self' | 'assisted' | 'unknown';

export type PsiRa02Q2HazardKey =
    | 'fall'
    | 'falling-object'
    | 'caught'
    | 'crushed'
    | 'collapse'
    | 'electric'
    | 'fire'
    | 'cut'
    | 'collision'
    | 'asphyxia'
    | 'heat'
    | 'slip-trip'
    | 'other'
    | 'unknown'
    | 'none';

export type PsiRa02Q2ValidationStatus = 'valid' | 'conflict' | 'blank';
export type PsiRa02ExperienceSource = 'direct' | 'witnessed' | 'anticipated' | 'unknown';
export type PsiRa02SiteCheckNeed = 'needed' | 'not_needed' | 'unknown';

export interface PsiRa02RecordMetadata {
    formCode: 'PSI-RA-02' | 'PSI-RA-01' | 'V2.1' | 'FORM-1';
    revision: string;
    languageCode: PsiRa02LanguageCode | 'UNKNOWN';
    sessionRoundId?: string;
    sessionRoundLabel?: string;
    writingMode: PsiRa02WritingMode;
    proxyWriterName?: string;
    signatureVerified?: boolean;
    q1WorkLocation?: string;
    q1WorkTask?: string;
    q2SelectedHazards: PsiRa02Q2HazardKey[];
    q2ValidationStatus: PsiRa02Q2ValidationStatus;
    q3ExperienceSource: PsiRa02ExperienceSource;
    q3SiteCheckNeed: PsiRa02SiteCheckNeed;
    q4Unseparated?: boolean;
    q4PersonalAction?: string;
    q4SiteRequest?: string;
    q4Status: 'provided' | 'unrecorded';
    supplyRequestDetected?: boolean;
    supplyRequestFollowupStatus?: 'unconfirmed' | 'hazard-followup' | 'supply-guidance';
    extractionCautionLanguage?: boolean;
}

export interface OcrDocumentValidation {
    documentType: OcrDocumentType;
    formVariant?: PsiFormVariant;
    formCode?: string;
    formRevision?: string;
    languageCode?: PsiRa02LanguageCode;
    isPsiForm: boolean;
    reason: string;
    detectedMarkers: string[];
}

export interface OcrFieldConfidences {
    name?: number;
    jobField?: number;
    date?: number;
    nationality?: number;
    handwrittenAnswers?: number;
}
export interface HandwrittenAnswer {
    evidenceReview?: {
        decision: 'request' | 'no-request' | 'checked' | 'defer';
        binding: string;
        timestamp: string;
    };
    voiceReview?: {
        status: 'confirmed' | 'interpreter-requested';
        binding: string;
        timestamp: string;
    };
    questionNumber: string;
    answerText: string;
    koreanTranslation: string;
    nativeTranslation?: string; // 작업자 모국어 번역 (외국인 근로자 전용, 한국인은 빈 문자열)
}

export interface PsychologicalAnalysis {
    pressureLevel: 'high' | 'medium' | 'low';
    hasLayoutIssue: boolean;
}

export interface CorrectionEntry {
    timestamp: string;
    actor: string;
    changedFields: string[];
    reason: string;
    previousValues?: Record<string, unknown>;
    nextValues?: Record<string, unknown>;
}

export type ScoreAdjustmentReasonCode =
    | 'BEHAVIOR_NON_COMPLIANCE'
    | 'UNDERSTANDING_GAP'
    | 'DOCUMENT_INCONSISTENCY'
    | 'EVIDENCE_INSUFFICIENT'
    | 'OTHER';

export interface ScoreAdjustmentEntry {
    timestamp: string;
    actor: string;
    previousScore: number;
    nextScore: number;
    reasonCode: ScoreAdjustmentReasonCode;
    reasonDetail: string;
    evidenceSummary: string;
}

export interface SafetyCompetencyProfile {
    psychologicalScore: number;
    jobUnderstandingScore: number;
    riskAssessmentUnderstandingScore: number;
    proficiencyScore: number;
    improvementExecutionScore: number;
    repeatViolationPenalty: number;
    weightedScore: number;
    weightVersion: string;
}

/**
 * [6대 핵심 평가 지표 - 현장별 위험성평가 운영 주기 공통]
 * 총 100점 + 감점(repeatViolationPenalty)
 */
export interface SixMetricBreakdown {
    /** ① 응답 충실도 (10점): 구체적이고 현장 맥락이 담긴 문장 작성 정도 */
    psychological: number;
    /** ② 업무이해도 (20점): 본인 공종·자재·도구 명시 수준 */
    jobUnderstanding: number;
    /** ③ 위험성평가 이해도 (20점): 교육 핵심 위험요인을 본인 작업에 연결 */
    riskAssessmentUnderstanding: number;
    /** ④ 숙련도 (30점): 현장 경험이 녹아있는 실효성 있는 대책 */
    proficiency: number;
    /** ⑤ 개선이행도 (20점): 구체적으로 작성하려는 노력 */
    improvementExecution: number;
    /** ⑥ 반복위반 패널티 (감점): 다음 운영 주기 추적에서 동일 위험 재발/약속 행동 미이행 확인 시 최대 -30점 */
    repeatViolationPenalty: number;
}

export interface AdminWorkerInsightReport {
    id?: string;
    workerId: string;
    workerName?: string;
    assessmentMonth: string;
    workType: string;
    scoreBreakdown: SixMetricBreakdown;
    repeatedIssues: string[];
    improvementActions: string[];
    createdAt: string;
}

export interface MonthlyGuidanceReport {
    id?: string;
    siteName: string;
    educationMonth: string;
    basedOnAssessmentMonth: string;
    totalWorkers: number;
    analyzedRecords: number;
    overallSummary: string;
    topRiskFactors: { riskName: string; count: number; relatedWorkTypes: string[]; guidanceMessage: string }[];
    goodWritingExamples: { question: string; example: string; whyGood: string }[];
    poorWritingExamples: { question: string; example: string; improvedExample: string; coachingPoint: string }[];
    repeatedIssues: {
        issueName: string;
        previousCount?: number;
        currentCount?: number;
        trend: 'improved' | 'same' | 'worsened' | 'new';
        guidanceMessage: string;
    }[];
    sixMetricTrends: {
        psychologicalAvg: number;
        jobUnderstandingAvg: number;
        riskAssessmentUnderstandingAvg: number;
        proficiencyAvg: number;
        improvementExecutionAvg: number;
        repeatViolationPenaltyAvg: number;
    };
    nextMonthEducationFocus: string[];
    multilingualSummaries?: { languageCode: string; summaryText: string; koVerificationText?: string }[];
    createdAt: string;
}

export interface MonthlyTrendDashboard {
    month: string;
    averageScore: number;
    workTypeChanges: Record<string, number>;
    languageWritingTrends: Record<string, number>;
    improvementExecutionRate: number;
    repeatedIssueCount: number;
    nextEducationFocus: string[];
}

/** 현장 환류 상태. 근로자 자필과 독립된 관리자 실측/확인 이벤트입니다. */
export type WorkerRiskFollowupStatus =
    | 'open'
    | 'interim_control'
    | 'scheduled'
    | 'completed'
    | 'reopened';

/**
 * 불변·추가기록 형태의 Q1~Q5 현장 환류 이벤트.
 * 사진은 크기 제한된 JPEG data URL, 경로/식별자는 evidenceReference에 보존.
 * 'completed'도 작업재개 허가나 법적 적합성 판정과 같지 않습니다.
 */
export interface WorkerRiskFollowupEvent {
    id: string;
    caseId: string;
    questionNumber: 1 | 2 | 3 | 4 | 5;
    status: WorkerRiskFollowupStatus;
    timestamp: string;
    actor: string;
    owner: string;
    actionDetail: string;
    dueDate?: string;
    interimControl?: string;
    evidenceReference?: string;
    evidenceNote?: string;
    evidencePhoto?: string;
    verifiedBy?: string;
}

export type WorkerVoiceOpinion = { recordId: string; questionNumber: WorkerRiskFollowupEvent['questionNumber'] };
export interface WorkerVoiceIncidentContext {
    site: string;
    location: string;
    trade: string;
    hazard: string;
}
export type WorkerVoiceReplyState = 'draft' | 'delivered' | 'confirmed' | 'disputed' | 'unreachable';
export type WorkerVoiceChange =
    | { kind: 'context'; context: WorkerVoiceIncidentContext }
    | { kind: 'link' | 'unlink'; opinion: WorkerVoiceOpinion }
    | { kind: 'reply'; opinion: WorkerVoiceOpinion; state: WorkerVoiceReplyState;
        language: string; message: string; response?: string; completionId?: string };
export type WorkerVoiceEvent = WorkerVoiceChange & {
    id: string; caseId: string; timestamp: string; actor: string;
};

/** PSI 자체 기록: SMART TBM 또는 법정 교육이수 자동확인이 아닙니다. */
export type WorkerPracticeStage = 'education' | 'understanding' | 'field_check' | 'recheck';
export type WorkerPracticeResult =
    | 'delivered'
    | 'understood'
    | 'needs_explanation'
    | 'observed_safe'
    | 'correction_required'
    | 'unable_to_verify';

export type LearningPhase = 'before' | 'after' | 'transfer';
export type LearningAnswer = 'independent' | 'guided' | 'unknown';
export interface WorkerLearningCheck {
    id: string;
    timestamp: string;
    phase: LearningPhase;
    language: string;
    channel: 'speech' | 'writing' | 'drawing';
    interpreter: boolean;
    participantConfirmed: boolean;
    newTask: boolean;
    purpose: LearningAnswer;
    hazard: LearningAnswer;
    action: LearningAnswer;
    actor: string;
    evidence: string;
    educationId?: string;
}

export interface WorkerPracticeVerificationEvent {
    learningCheckId?: string;
    id: string;
    timestamp: string;
    questionNumber: 1 | 2 | 3 | 4 | 5;
    stage: WorkerPracticeStage;
    result: WorkerPracticeResult;
    actor: string;
    evidenceNote: string;
    sessionReference?: string;
    relatedFollowupCaseId?: string;
    nextCheckDueDate?: string;
    evidenceReference?: string;
}

export interface ActionEntry {
    timestamp: string;
    actor: string;
    actionType: string;
    detail: string;
}

export interface ApprovalEntry {
    timestamp: string;
    actor: string;
    status: 'pending' | 'approved' | 'rejected';
    comment?: string;
}

export interface AuditTrailEntry {
    stage: 'ocr' | 'validation' | 'correction' | 'action' | 'approval' | 'reassessment';
    timestamp: string;
    actor: string;
    note?: string;
}

export type HarnessWorkflowState =
    | 'uploaded'
    | 'ocr_validating'
    | 'manual_review_required'
    | 'context_ready'
    | 'first_pass_analyzing'
    | 'evaluator_review'
    | 'awaiting_manager_approval'
    | 'manager_revised'
    | 'second_pass_analyzing'
    | 'completed';

export type HarnessRiskDecision =
    | 'SAFE_TO_PROCEED'
    | 'SUPPLEMENTARY_REVIEW'
    | 'IMMEDIATE_ATTENTION'
    | 'CRITICAL_STOP';

export type HarnessApprovalState =
    | 'NOT_REQUIRED'
    | 'REQUIRED'
    | 'PENDING'
    | 'APPROVED'
    | 'REJECTED';

export interface WorkerRecord {
    /** 원문 보정 후 구조화 판독을 다시 확인해야 하는 문항. */
    pendingStructuredQuestions?: number[];
    /** 월별 변환본의 원본 판독값. 누락 또는 미지원 값은 집계 시 미확인으로 둔다. */
    psiBigDataMeta?: Partial<Record<
        'siteId' | 'projectPhase' | 'formCode' | 'languageCode' | 'pageIndex' |
        'rosterMatchStatus' | 'submissionCompleteness' | 'reviewReasons' | 'needsHumanReview' |
        'mistranslatedFormFlag' | 'legacyRiskLevel' | 'specificityLevel' |
        'isTemplateCopy' | 'hazardActionAlignment' | 'actionableVoice' |
        'siteImprovementRequest' | 'siteCheckNeed' | 'hazardSource' | 'standardHazards', unknown>>;
    /** 명시적으로 연결한 현장 ID. 미지정 기록은 현장별 법정 증빙에 집계하지 않습니다. */
    siteId?: string;
    id: string; // Unique ID for each record
    /** 실제 OCR 분석 완료 시각(UTC ISO). 문서 작성일·수정일과 구분한다. */
    ocrAnalyzedAt?: string;
    /** 구형 백업의 원평가와 변환 근거. 승인/정정 이력과 구분하며 최신 판정에 사용하지 않는다. */
    legacyBackup?: LegacyBackupProvenance;
    /**
     * 현장/회사 이동과 무관하게 근로자가 직접 보유·이관하는 불변 식별자.
     * 이름·국적·공종처럼 바뀌거나 중복될 수 있는 개인정보로 생성하지 않는다.
     */
    portableWorkerId?: string;
    worker_uuid?: string;
    workerUuid?: string;
    name: string;
    employeeId?: string;
    /** 관리번호의 회사/현장 범위. 범위 없는 관리번호는 동일인 자동 병합에 쓰지 않는다. */
    employeeIdScope?: string;
    /** 화면 표시용 자동 생성 번호는 본인 확인 근거가 아니다. */
    employeeIdGenerated?: boolean;
    qrId?: string;
    qrIdGenerated?: boolean;
    jobField: string;
    teamLeader?: string; // 팀장 이름 (식별용)
    matchMethod?: 'employeeId' | 'qr' | 'signature' | 'role' | 'name' | 'unmatched';
    signatureMatchScore?: number; // 0-1
    role?: 'worker' | 'leader' | 'sub_leader'; // 위계(Hierarchy)만 관리
    isTranslator?: boolean; // [NEW] 통역 담당 여부 (겸직 가능)
    isSignalman?: boolean;  // [NEW] 신호수 담당 여부 (겸직 가능)
    date: string;
    nationality: string;
    language: string;
    handwrittenAnswers: HandwrittenAnswer[];
    fullText: string;
    koreanTranslation: string;
    safetyScore: number;
    ocrConfidence?: number; // 0-1
    ocrDocumentValidation?: OcrDocumentValidation;
    ocrFieldConfidences?: OcrFieldConfidences;
    ra02Metadata?: PsiRa02RecordMetadata;
    sessionRoundId?: string;
    ocrErrorType?: OcrErrorType;
    ocrFailureCode?: OcrFailureCode;
    ocrStatus?: OcrProcessingStatus;
    /** UNKNOWN 실패코드 2차 분류 (P0: 운영 원인 세분화) */
    ocrUnknownSubCategory?: OcrUnknownSubCategory;
    /** OCR 추적 정보 — provider/latency/attempts/fallbackDepth (P0: Trace 표준화) */
    ocrTrace?: OcrTraceInfo;
    ocrErrorMessage?: string;
    integrityScore?: number; // 0-100
    safetyLevel: '초급' | '중급' | '고급';
    strengths: string[];
    strengths_native: string[];
    weakAreas: string[];
    weakAreas_native: string[];
    improvement: string;
    improvement_native: string;
    suggestions: string[];
    suggestions_native: string[];
    aiInsights: string;
    aiInsights_native: string;
    scoreReasoning?: string[];
    /** [6대 지표] 항목별 점수 (현장별 위험성평가 운영 주기 공통) */
    scoreBreakdown?: SixMetricBreakdown;
    /** 상세 채점 근거: 팩트 기반 감점/가점 사유 서술 (한국어) */
    score_reason?: string;
    /** 상세 채점 근거: 모국어 번역 (관리자 확인용 한국어와 병기) */
    score_reason_native?: string;
    /** 안전 코칭: 다음 운영 주기의 구체적 개선 행동 가이드 (한국어) */
    actionable_coaching?: string;
    /** 안전 코칭: 모국어 번역 (외국인 근로자 직접 확인용) */
    actionable_coaching_native?: string;
    selfAssessedRiskLevel: '상' | '중' | '하';
    psychologicalAnalysis?: PsychologicalAnalysis;
    originalImage?: string; // Base64 encoded document image from OCR
    profileImage?: string;  // Base64 encoded worker profile photo (Managed by User)
    filename?: string; // Original filename for reference
    correctionHistory?: CorrectionEntry[];
    scoreAdjustmentHistory?: ScoreAdjustmentEntry[];
    actionHistory?: ActionEntry[];
    /** 근로자 위험성평가 Q1~Q5와 연결된 불변 현장 환류 기록 */
    riskFollowupEvents?: WorkerRiskFollowupEvent[];
    workerVoiceEvents?: WorkerVoiceEvent[];
    /** 교육전달/이해/현장 관찰/재점검을 혼동하지 않는 추가형 증빙 이력 */
    practiceVerificationEvents?: WorkerPracticeVerificationEvent[];
    learningChecks?: WorkerLearningCheck[];
    approvalHistory?: ApprovalEntry[];
    auditTrail?: AuditTrailEntry[];
    evidenceHash?: string;
    competencyProfile?: SafetyCompetencyProfile;
    approvalStatus?: 'APPROVED' | 'PENDING' | 'OVERRIDDEN';
    approvedBy?: string;
    approvedAt?: string;
    approvalReason?: string;
    reviewStatus?: 'APPROVED' | 'REJECTED' | 'PENDING';
    adminComment?: string;
    reviewReason?: string;
    /** 2차 재가공 상태: 필요 / 진행중 / 완료 */
    secondPassStatus?: 'NEEDED' | 'IN_PROGRESS' | 'DONE';
    workflowRunId?: string;
    workflowState?: HarnessWorkflowState;
    riskDecision?: HarnessRiskDecision;
    approvalState?: HarnessApprovalState;
    harnessPersistenceWarning?: string;
}

export interface HighRiskWorker {
    name: string;
    score: number;
}

export interface SafetyBriefing {
    greeting: string;
    focus_area: {
        korean: string;
    };
    priority_workers: {
        name:string;
        reason_korean: string;
    }[];
    encouragement: {
        korean: string;
    };
}

export interface SafetyCheckRecord {
    id: string;
    workerName: string;
    date: string;
    type: 'unsafe_action' | 'unsafe_condition';
    reason: string;
    details: string;
    image?: string;
}

// Data type for Monthly Briefing Hub
export interface BriefingData {
    month: string;
    avgScore: number;
    totalWorkers: number;
    topWeakness: string;
    bestWorker: WorkerRecord | null;
    script: string;
    kpiAnalysis: string;
}

// Type for Risk Forecast Data
export interface RiskForecastData {
    nextMonth: string;
    predictedRisks: {
        risk: string;
        probability: string; // 'High' | 'Medium' | 'Low'
        action: string;
    }[];
    focusTeams: string[];
    aiAdvice: string;
}

// ============================================================
// 개인안전역량 무결성 검증 타입 (2026-03-18 추가)
// supabase_safety_integrity_migration.sql 테이블 구조와 대응
// ============================================================

/** 불안전행동 심각도 */
export type UnsafeBehaviorSeverity = '낮음' | '보통' | '높음' | '즉시조치';

/** 코칭·재교육 조치 유형 */
export type CoachingActionType = '재교육' | '현장코칭' | '작업중지' | '보호구개선' | '기타';

/** 코칭 후 후속 확인 결과 */
export type CoachingFollowupResult = '개선됨' | '재발' | '확인중';

/** 월별 무결성 판정 상태 */
export type IntegrityStatus = '확정' | '검증보류' | '재교육필요' | '관리자검토' | '2차재가공필요';

/** 무결성 판정 사유 코드 */
export type IntegrityReasonCode =
    | 'EDUCATION_INCOMPLETE'     // 교육/서명 미완료
    | 'COACHING_MISSING'         // 불안전행동 후 코칭 이력 없음
    | 'REPEAT_VIOLATION'         // 동일 위험행동 2회 이상 재발
    | 'TIMELINE_MISMATCH'        // 시간 순서 불일치 (관찰→코칭→교육→작성 역전)
    | 'DOCUMENT_INSUFFICIENT'    // 기록지 품질 미달
    | 'FOLLOWUP_PENDING';        // 후속확인 미완료(확인중 상태)

/**
 * safety_behavior_observations 테이블 대응
 * 현장에서 관찰된 불안전행동 기록.
 * unsafe_behavior_flag = false 이면 "해당 월 이상 없음" 확인 기록으로 사용.
 */
export interface SafetyBehaviorObservation {
    id: string;
    worker_id: string;
    assessment_month: string;          // 'YYYY-MM'
    observed_at?: string;              // ISO 8601
    observer_name?: string;
    unsafe_behavior_flag: boolean;
    unsafe_behavior_type?: string;
    severity_level?: UnsafeBehaviorSeverity;
    evidence_note?: string;
    evidence_photo_url?: string;
    related_risk_category?: string;
    created_at: string;
}

/**
 * safety_coaching_actions 테이블 대응
 * 불안전행동 관찰 후 실시된 재교육·코칭·시정조치.
 * source_observation_id 로 관찰 건과 연결.
 */
export interface SafetyCoachingAction {
    id: string;
    worker_id: string;
    assessment_month: string;
    source_observation_id?: string;
    action_type: CoachingActionType;
    action_detail?: string;
    action_completed_at?: string;
    coach_name?: string;
    followup_result?: CoachingFollowupResult;
    followup_checked_at?: string;
    created_at: string;
}

/**
 * worker_integrity_reviews 테이블 대응
 * 월별 무결성 자동판정 결과 (문서축 + 실천축).
 */
export interface WorkerIntegrityReview {
    id: string;
    worker_id: string;
    assessment_month: string;
    education_session_id?: string;

    // 점수 구성요소
    document_score?: number;           // w1·w2·w3 기록지 품질 합산
    education_score?: number;          // w4 교육이수도
    improvement_score?: number;        // w5 개선이행도
    repeat_violation_penalty: number;  // w6 월별 반복위반 패널티

    // 판정 결과
    integrity_status: IntegrityStatus;
    integrity_reason_codes: IntegrityReasonCode[];
    computed_total_score?: number;

    // 자동판정 메타
    auto_evaluated_at?: string;

    // 관리자 최종 처리
    approved_by?: string;
    approved_at?: string;
    approval_comment?: string;

    created_at: string;
    updated_at: string;
}

/**
 * 관리자 화면용 근로자별 월별 무결성 요약
 * (worker_integrity_reviews + safety_behavior_observations + safety_coaching_actions 조인 뷰)
 */
export interface WorkerMonthlyIntegritySummary {
    worker_id: string;
    worker_name: string;
    assessment_month: string;
    nationality?: string;
    job_field?: string;
    unsafe_behavior_count: number;
    coaching_completed_count: number;
    repeat_violation_count: number;
    education_completed: boolean;
    document_score?: number;
    integrity_status: IntegrityStatus;
    integrity_reason_codes: IntegrityReasonCode[];
    last_observation_date?: string;
    last_coaching_date?: string;
    approved_by?: string;
    approved_at?: string;
}

export type AccidentSeverity =
    | '아차사고'
    | '경미(응급·외래)'
    | '휴업재해(3일↑)'
    | '중상(장기·입원)'
    | '중대재해';
export type AccidentTimeSlot = '오전 작업전' | '오전' | '점심 직후' | '오후' | '야간' | '미상';
export type AccidentWorkStage =
    | '설치·조립'
    | '해체·탈형'
    | '정리·반출'
    | '양중·인양'
    | '타설·양생'
    | '가공·절단'
    | '점검·보수'
    | '이동·운반'
    | '미상';
export type AccidentSourceProvider = 'gemini' | 'chatgpt' | 'claude' | 'csv' | 'manual';

export interface AccidentBigDataRecord {
    id: string;
    sourceContractor: string;
    siteName: string;
    occurredDate: string;
    timeSlot: AccidentTimeSlot;
    jobField: string;
    workStage?: AccidentWorkStage;
    workTask: string;
    hazardType: string;
    severity: AccidentSeverity;
    causingAgent: string;
    summary: string;
    directCause: string;
    rootCause: string;
    preventionMeasure: string;
    preWorkCheckpoints: string[];
    educationKeywords: string[];
    sourceAiProvider: AccidentSourceProvider;
    sourceFormatNote: string;
    piiMasked: boolean;
    importedAt: string;
    fingerprint: string;
}
