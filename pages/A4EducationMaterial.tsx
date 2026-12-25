import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalAiHandoffPanel } from '../components/tbm/ExternalAiHandoffPanel';
import { CountryFlag } from '../components/shared/CountryFlag';
import A4SafetyPoster from '../components/tbm/A4SafetyPoster';
import { draftToMasterProject, masterCapacityWarnings, replaceMasterAsset } from '../utils/psiDesignAdapter';
import type { MasterPosterProps } from '../components/tbm/MasterSafetyPoster';
import { makeMasterLanguageRequest, parseMasterLanguageBundle, buildMasterLanguagePoster, masterSourceFingerprint, type MasterLanguageBundle } from '../utils/psiDesignLanguages';
import { MASTER_TEMPLATE, type MasterLanguage } from '../utils/psiDesignMaster';
import { parseMasterProjectFile, serializeMasterProjectFile, inspectMasterOutput } from '../utils/psiDesignProjectFile';
import { useDevMode } from '../contexts/DevModeContext';
import { useOperationalMode } from '../contexts/OperationalModeContext';
import { getActiveSafetyNotices, SAFETY_NOTICE_PRIORITY_META } from '../utils/safetyNoticeStore';
import { emitPsiToast } from '../utils/psiToast';
import { useAssessmentCycle } from '../hooks/useAssessmentCycle';
import { getA4LanguagePolicy } from '../utils/a4LanguagePolicy';
import { inspectA4FontPreflight, type A4FontPreflight } from '../utils/educationA4FontPreflight';
import {
    A4_REVIEW_CHECKS,
    a4ReviewKey,
    calculateA4ReviewFingerprint,
    newA4ReviewChecks,
    readA4ReviewStore,
    saveA4ReviewStore,
    validA4Review,
    type A4OutputReview,
    type A4ReviewerRole,
} from '../utils/educationA4LocalReview';
import { TRAINING_LANGUAGE_LABELS } from '../utils/constructionTrainingTranslation';
import {
    A4_REVIEW_LEDGER_STATUSES,
    A4_REVIEW_ROLE_LABELS,
    buildA4ReviewLedger,
    buildA4ReviewLedgerCsv,
    buildA4ReviewLedgerText,
} from '../utils/educationA4ReviewLedger';
import {
    normalizeEducationPosterTranslationMap,
    type EducationPosterTranslation,
    type EducationPosterTranslationMap,
} from '../utils/educationPosterTranslation';
import type { WorkerRecord } from '../types';
import { ensureHtml2Canvas } from '../utils/externalScripts';
import { buildPsiExportFileName } from '../utils/exportFileNaming';
import { createEducationSceneManifest, createEducationWorkflowSvg } from '../utils/educationVisualExports';
import EducationPreview30 from '../components/tbm/EducationPreview30';
import MultilingualEducationAuditPanel from '../components/tbm/MultilingualEducationAuditPanel';
import LayaOfflineBenchmarkPanel from '../components/tbm/LayaOfflineBenchmarkPanel';
import LayaExtendedReviewPanel from '../components/tbm/LayaExtendedReviewPanel';
import { buildEducationLanguageAudit } from '../utils/multilingualEducationAudit';
import { captureReportCanvas, canvasToBlob, getCanvasPlacementOnA4 } from '../utils/pdfCapture';
import { buildEducationA4Pdf, type EducationPdfPage } from '../utils/educationLocalPdf';
import { cachedEducationPngToPdfPage } from '../utils/educationCachedPngPdf';
import { buildEducationPngZip, isMatchingA4Language, requestEducationDownload, type EducationZipFile } from '../utils/educationA4BatchExport';
import {
    buildMonthlyEducationPackageText,
    buildFieldRecordSource,
    buildTbmEducationDraft,
    estimateEducationTokens,
    getFiveMinuteVideoDuration,
    getHighGradeRiskShareItems,
    getTbmEducationScopeKey,
    normalizeTbmEducationDraft,
    TBM_MONTHLY_PACKAGE_STORAGE_KEY,
    type TbmEducationDraft,
    type TbmEvidenceSource,
    type TbmMonthlyPackagePayload,
} from '../utils/tbmEducationStudio';
import { extractTbmSourceFromFile } from '../utils/tbmSourceExtraction';
import {
    groupRecordsByAssessmentPeriod,
    resolveAssessmentPeriod,
} from '../utils/assessmentCycle';
import {
    clearAccidentEducationHandoff,
    readAccidentEducationHandoff,
    type AccidentEducationHandoff,
} from '../utils/accidentEducationBridge';
import {
    clearV22EducationFeedback,
    readV22EducationFeedback,
    V22_EDU_FEEDBACK_UPDATED_EVENT,
    type V22EducationFeedbackPayload,
} from '../utils/v22EducationFeedbackBridge';

interface Props {
    workerRecords: WorkerRecord[];
    onOpenTraining?: () => void;
    embeddedInHub?: boolean;
}

type StudioTab = 'sources' | 'ai' | 'package' | 'editor' | 'preview';
const STUDIO_STEPS: ReadonlyArray<readonly [StudioTab, string]> = [
    ['sources', '1. 자료 모으기'],
    ['ai', '2. AI 정밀 초안'],
    ['package', '3. 5단계 검수'],
    ['editor', '4. 한 장 편집'],
    ['preview', '5. 출력 확인'],
];

const getNextMonth = (): string => {
    const date = new Date();
    date.setMonth(date.getMonth() + 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

const MESSAGE_TEMPLATES = [
    '작업 시작 전 오늘의 작업, 주요 위험, 안전조치를 전원이 함께 확인하고 조건 변경 시 즉시 멈춘다.',
    '위험요인은 발견 즉시 제거하거나 차단하고, 불가능하면 작업을 중지한 뒤 관리자에게 알린다.',
    '서두르지 않고 정해진 작업순서와 보호구 착용 기준을 지키며 동료의 위험도 함께 확인한다.',
];

const CHECKLIST_TEMPLATES = [
    '작업 장소와 이동 동선의 위험요인을 직접 확인했는가?',
    '장비, 안전시설, 보호구의 이상 유무를 확인했는가?',
    '작업자별 역할과 신호 방법을 모두 이해했는가?',
    '기상, 공정, 인원 변경 시 작업중지 기준을 알고 있는가?',
];

const STUDIO_STORAGE_KEY = 'psi_tbm_education_studio_v2';
const STUDIO_STORE_VERSION = 3;
const DEFAULT_WORK_TYPE = '전체 공종';
const EMPTY_WORKER_RECORDS: WorkerRecord[] = [];

interface StoredStudioState {
    educationMonth: string;
    workType: string;
    sources: TbmEvidenceSource[];
    draft: TbmEducationDraft;
    translatedTexts?: Record<string, string>;
    structuredTranslations?: EducationPosterTranslationMap;
    translationSourceText?: string;
    savedAt?: string;
}

interface StoredStudioStore {
    version: typeof STUDIO_STORE_VERSION;
    lastScopeKey: string;
    snapshots: Record<string, StoredStudioState>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    Boolean(value && typeof value === 'object' && !Array.isArray(value));

const normalizeStoredStudioState = (value: unknown): StoredStudioState | null => {
    if (!isRecord(value) || !value.draft || !Array.isArray(value.sources)) return null;
    const draft = normalizeTbmEducationDraft(value.draft as TbmEducationDraft);
    const educationMonth = typeof value.educationMonth === 'string' && value.educationMonth.trim()
        ? value.educationMonth
        : draft.month || getNextMonth();
    const workType = typeof value.workType === 'string' && value.workType.trim()
        ? value.workType
        : draft.workType || DEFAULT_WORK_TYPE;
    return {
        educationMonth,
        workType,
        sources: value.sources.filter(isRecord) as unknown as TbmEvidenceSource[],
        draft: {
            ...draft,
            month: educationMonth,
            workType,
        },
        translatedTexts: isRecord(value.translatedTexts) ? value.translatedTexts as Record<string, string> : {},
        structuredTranslations: normalizeEducationPosterTranslationMap(value.structuredTranslations),
        translationSourceText: typeof value.translationSourceText === 'string' ? value.translationSourceText : '',
        savedAt: typeof value.savedAt === 'string' ? value.savedAt : undefined,
    };
};

const emptyStudioStore = (): StoredStudioStore => ({
    version: STUDIO_STORE_VERSION,
    lastScopeKey: '',
    snapshots: {},
});

const readStudioStore = (): StoredStudioStore => {
    if (typeof window === 'undefined') return emptyStudioStore();
    try {
        const parsed = JSON.parse(localStorage.getItem(STUDIO_STORAGE_KEY) || 'null') as unknown;
        if (!isRecord(parsed)) return emptyStudioStore();
        if (parsed.version === STUDIO_STORE_VERSION && isRecord(parsed.snapshots)) {
            const snapshots = Object.fromEntries(
                Object.entries(parsed.snapshots)
                    .map(([key, snapshot]) => [key, normalizeStoredStudioState(snapshot)] as const)
                    .filter((entry): entry is [string, StoredStudioState] => Boolean(entry[1])),
            );
            const lastScopeKey = typeof parsed.lastScopeKey === 'string' && snapshots[parsed.lastScopeKey]
                ? parsed.lastScopeKey
                : Object.keys(snapshots)[0] || '';
            return { version: STUDIO_STORE_VERSION, lastScopeKey, snapshots };
        }

        const legacyState = normalizeStoredStudioState(parsed);
        if (!legacyState) return emptyStudioStore();
        const scopeKey = getTbmEducationScopeKey(legacyState.educationMonth, legacyState.workType);
        return {
            version: STUDIO_STORE_VERSION,
            lastScopeKey: scopeKey,
            snapshots: { [scopeKey]: legacyState },
        };
    } catch {
        return emptyStudioStore();
    }
};

const loadStudioState = (scope?: { educationMonth: string; workType: string }): StoredStudioState | null => {
    if (typeof window === 'undefined') return null;
    const store = readStudioStore();
    if (scope) {
        return store.snapshots[getTbmEducationScopeKey(scope.educationMonth, scope.workType)] || null;
    }
    return (store.lastScopeKey && store.snapshots[store.lastScopeKey])
        || Object.values(store.snapshots)
            .sort((left, right) => String(right.savedAt || '').localeCompare(String(left.savedAt || '')))[0]
        || null;
};

const saveStudioState = (state: StoredStudioState): void => {
    if (typeof window === 'undefined') return;
    const normalized = normalizeStoredStudioState({
        ...state,
        savedAt: new Date().toISOString(),
    });
    if (!normalized) return;
    const scopeKey = getTbmEducationScopeKey(normalized.educationMonth, normalized.workType);
    const store = readStudioStore();
    localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify({
        version: STUDIO_STORE_VERSION,
        lastScopeKey: scopeKey,
        snapshots: {
            ...store.snapshots,
            [scopeKey]: normalized,
        },
    } satisfies StoredStudioStore));
};

const createFreshStudioState = (
    workerRecords: WorkerRecord[],
    educationMonth: string,
    workType: string,
    targetCycleLabel = '다음 달',
    targetPeriodLabel = '',
): StoredStudioState => ({
    educationMonth,
    workType,
    sources: [],
    draft: buildTbmEducationDraft({
        workerRecords,
        sources: [],
        month: educationMonth,
        workType,
        targetCycleLabel,
        targetPeriodLabel,
    }),
    translatedTexts: {},
    structuredTranslations: {},
    translationSourceText: '',
});

const updateAt = (items: string[], index: number, value: string): string[] =>
    items.map((item, itemIndex) => itemIndex === index ? value : item);

const removeAt = <T,>(items: T[], index: number): T[] =>
    items.filter((_, itemIndex) => itemIndex !== index);

interface TbmLocalization {
    headerTitle: string;
    targetLabel: string;
    videoTitle: string;
    accidentTitle: string;
    risksTitle: string;
    focusTitle: string;
    noticeTitle: string;
    pledgeBoxTitle: string;
    qLabel: string;
    pledgeLabel: string;
    signInstructor: string;
    signConfirmer: string;
    dateLabel: string;
    footerNotice: string;
    noVideoScenes: string;
    noAccidents: string;
    noRisks: string;
    noFocus: string;
    noNotices: string;
    qPlaceholder: string;
    pledgePlaceholder: string;
}

const NATIVE_LANGUAGE_NAMES: Record<string, string> = {
    'ko-KR': '한국어',
    'en-US': 'English',
    'vi-VN': 'Tiếng Việt',
    'cmn-CN': '中文 (简体)',
    'th-TH': 'ไทย',
    'id-ID': 'Bahasa Indonesia',
    'uz-UZ': 'O\'zbekcha',
    'mn-MN': 'Монгол хэл',
    'km-KH': 'ភាសាខ្មែរ',
    'ru-RU': 'Русский',
    'kk-KZ': 'Қазақ тілі',
    'ne-NP': 'नेपाली',
    'my-MM': 'မြန်မာဘာသာ',
    'fil-PH': 'Wikang Filipino',
    'hi-IN': 'हिन्दी',
    'bn-BD': 'বাংলা',
    'ur-PK': 'اردو',
    'si-LK': 'සිංහල',
};

const TBM_LOCALIZATIONS: Record<string, TbmLocalization> = {
    'ko-KR': {
        headerTitle: 'PSI 위험성평가 전파교육',
        targetLabel: '교육 대상',
        videoTitle: '1. 교육 전 5분 핵심 동영상',
        accidentTitle: '2. 최근 재해사례와 현장 연관성',
        risksTitle: '3. 위험성평가 상등급 공유',
        focusTitle: '4. 현장 중점관리 포인트',
        noticeTitle: '5. 공지사항',
        pledgeBoxTitle: '이해 확인과 행동 약속',
        qLabel: '이해 확인',
        pledgeLabel: '행동 약속',
        signInstructor: '교육자 (인)',
        signConfirmer: '확인자 (인)',
        dateLabel: '생성일',
        footerNotice: '이 안전교육 자료는 근로자의 안전을 위해 생성되었습니다.',
        noVideoScenes: '동영상 장면 정보가 없습니다.',
        noAccidents: '재해사례 정보가 없습니다.',
        noRisks: '위험성평가 상등급 항목이 없습니다.',
        noFocus: '중점관리 사항이 없습니다.',
        noNotices: '공지사항이 없습니다.',
        qPlaceholder: '작업 시작 전 이해 확인 질문에 답해주시기 바랍니다.',
        pledgePlaceholder: '안전 수칙을 준수하고 작업하겠습니다.'
    },
    'en-US': {
        headerTitle: 'PSI Risk Assessment Safety Guide',
        targetLabel: 'TARGET',
        videoTitle: '1. Video Guidance',
        accidentTitle: '2. Recent Accident Case',
        risksTitle: '3. High-Priority Risks',
        focusTitle: '4. Key Focus Points',
        noticeTitle: '5. Notices & Scheduling',
        pledgeBoxTitle: 'Comprehension & Safety Pledge',
        qLabel: 'Comprehension Checks',
        pledgeLabel: 'Safety Pledge',
        signInstructor: 'Instructor (Sign)',
        signConfirmer: 'Confirmed (Sign)',
        dateLabel: 'Date',
        footerNotice: 'This safety guide has been automatically translated for foreign workers.',
        noVideoScenes: 'No scene details available.',
        noAccidents: 'No accident case available.',
        noRisks: 'No risk details configured.',
        noFocus: 'No focus points.',
        noNotices: 'No active notices.',
        qPlaceholder: 'Please answer understanding questions before starting work.',
        pledgePlaceholder: 'I pledge to follow the safety guidelines and work safely.'
    },
    'vi-VN': {
        headerTitle: 'Hướng dẫn An toàn Đánh giá Rủi ro PSI',
        targetLabel: 'ĐỐI TƯỢNG',
        videoTitle: '1. Hướng dẫn Video',
        accidentTitle: '2. Trường hợp Tai nạn Gần đây',
        risksTitle: '3. Rủi ro Ưu tiên Cao',
        focusTitle: '4. Điểm Tập trung Chính',
        noticeTitle: '5. Thông báo & Lịch trình',
        pledgeBoxTitle: 'Hiểu biết & Cam kết An toàn',
        qLabel: 'Kiểm tra Hiểu biết',
        pledgeLabel: 'Cam kết An toàn',
        signInstructor: 'Người hướng dẫn (Ký)',
        signConfirmer: 'Xác nhận (Ký)',
        dateLabel: 'Ngày',
        footerNotice: 'Tài liệu hướng dẫn an toàn này được dịch tự động cho công nhân nước ngoài.',
        noVideoScenes: 'Không có chi tiết cảnh quay.',
        noAccidents: 'Không có thông tin tai nạn.',
        noRisks: 'Không có cấu hình chi tiết rủi ro.',
        noFocus: 'Không có điểm tập trung.',
        noNotices: 'Không có thông báo.',
        qPlaceholder: 'Vui lòng trả lời câu hỏi hiểu biết trước khi bắt đầu công việc.',
        pledgePlaceholder: 'Tôi cam kết tuân thủ các hướng dẫn an toàn và làm việc an toàn.'
    },
    'cmn-CN': {
        headerTitle: 'PSI 风险评估安全指南',
        targetLabel: '培训对象',
        videoTitle: '1. 视频指导',
        accidentTitle: '2. 最近事故案例',
        risksTitle: '3. 高优先级风险项目',
        focusTitle: '4. 关键关注点',
        noticeTitle: '5. 通知与日程',
        pledgeBoxTitle: '理解确认与安全承诺',
        qLabel: '理解检查',
        pledgeLabel: '安全承诺',
        signInstructor: '培训员 (签字)',
        signConfirmer: '确认人 (签字)',
        dateLabel: '日期',
        footerNotice: '本安全指南已自动翻译，供非韩籍员工阅读。',
        noVideoScenes: '无视频场景详情。',
        noAccidents: '无事故案例。',
        noRisks: '无风险详情配置。',
        noFocus: '无重点管理事项。',
        noNotices: '无通知事项。',
        qPlaceholder: '请在开始工作前回答理解性问题。',
        pledgePlaceholder: '我承诺遵守安全守则，安全作业。'
    },
    'th-TH': {
        headerTitle: 'คู่มือความปลอดภัยการประเมินความเสี่ยง PSI',
        targetLabel: 'กลุ่มเป้าหมาย',
        videoTitle: '1. คำแนะนำผ่านวิดีโอ',
        accidentTitle: '2. กรณีอุบัติเหตุล่าสุด',
        risksTitle: '3. ความเสี่ยงที่มีลำดับความสำคัญสูง',
        focusTitle: '4. จุดเน้นย้ำสำคัญ',
        noticeTitle: '5. ประกาศและกำหนดการ',
        pledgeBoxTitle: 'การตรวจสอบความเข้าใจและคำปฏิญาณ',
        qLabel: 'การตรวจสอบความเข้าใจ',
        pledgeLabel: 'คำปฏิญาณความปลอดภัย',
        signInstructor: 'ผู้สอน (ลงชื่อ)',
        signConfirmer: 'ผู้ยืนยัน (ลงชื่อ)',
        dateLabel: 'วันที่',
        footerNotice: 'คู่มือความปลอดภัยนี้ได้รับการแปลโดยอัตมัติสำหรับแรงงานต่างชาติ',
        noVideoScenes: 'ไม่มีรายละเอียดฉากวิดีโอ',
        noAccidents: 'ไม่มีข้อมูลอุบัติเหตุ',
        noRisks: 'ไม่มีการกำหนดรายละเอียดความเสี่ยง',
        noFocus: 'ไม่มีจุดเน้นย้ำ',
        noNotices: 'ไม่มีประกาศ',
        qPlaceholder: 'โปรดตอบคำถามความเข้าใจก่อนเริ่มงาน',
        pledgePlaceholder: 'ข้าพเจ้าขอปฏิญาณว่าจะปฏิบัติตามหลักความปลอดภัยและทำงานอย่างปลอดภัย'
    },
    'km-KH': {
        headerTitle: 'សៀវភៅណែនាំសុវត្ថិភាពសម្រាប់ការវាយតម្លៃហានិភ័យ PSI',
        targetLabel: 'គោលដៅ',
        videoTitle: '1. ការណែនាំវីដេអូ',
        accidentTitle: '2. ករណីគ្រោះថ្នាក់ថ្មីៗ',
        risksTitle: '3. ហានិភ័យអាទិភាពខ្ពស់',
        focusTitle: '4. ចំណុចសំខាន់ៗដែលត្រូវផ្តោត',
        noticeTitle: '5. ការជូនដំណឹង និងកាលវិភាគ',
        pledgeBoxTitle: 'ការយល់ដឹង និងការប្តេជ្ញាចិត្តសុវត្ថិភាព',
        qLabel: 'ការពិនិត្យការយល់ដឹង',
        pledgeLabel: 'ការប្តេជ្ញាចិត្តសុវត្ថិភាព',
        signInstructor: 'អ្នកណែនាំ (ហត្ថលេខា)',
        signConfirmer: 'អ្នកបញ្ជាក់ (ហត្ថលេខា)',
        dateLabel: 'កាលបរិច្ឆេទ',
        footerNotice: 'សន្លឹកណែនាំសុវត្ថិភាពនេះត្រូវបានបកប្រែដោយស្វ័យប្រវត្តិសម្រាប់កម្មករបរទេស។',
        noVideoScenes: 'មិនមានព័ត៌មានលម្អិតអំពីឈុតឆាកទេ។',
        noAccidents: 'មិនមានករណីគ្រោះថ្នាក់ត្រូវបានកត់ត្រាទេ។',
        noRisks: 'មិនមានហានិភ័យត្រូវបានកំណត់រចនាសម្ព័ន្ធទេ។',
        noFocus: 'មិនមានចំណុចផ្តោតសំខាន់ទេ។',
        noNotices: 'មិនមានការជូនដំណឹងសកម្មទេ។',
        qPlaceholder: 'សូមឆ្លើយសំណួរស្វែងយល់មុនពេលចាប់ផ្តើមការងារ។',
        pledgePlaceholder: 'ខ្ញុំប្តេជ្ញាអនុវត្តតាមគោលការណ៍ណែនាំសុវត្ថិភាព និងធ្វើការដោយសុវត្ថិភាព។'
    },
    'uz-UZ': {
        headerTitle: 'PSI Xavfni Baholash Bo\'yicha Xavfsizlik Qo\'llanmasi',
        targetLabel: 'KIM UCHUN',
        videoTitle: '1. Video Yo\'riqnoma',
        accidentTitle: '2. Yaqindagi Baxtsiz Hodisa',
        risksTitle: '3. Yuqori Xavfli Omillar',
        focusTitle: '4. Asosiy E\'tibor Nuqtalari',
        noticeTitle: '5. E\'lonlar va Jadval',
        pledgeBoxTitle: 'Tushunishni Tekshirish va Va\'da',
        qLabel: 'Tushunishni Tekshirish',
        pledgeLabel: 'Xavfsizlik Va\'dasi',
        signInstructor: 'Yo\'riqchi (Imzo)',
        signConfirmer: 'Tasdiqlovchi (Imzo)',
        dateLabel: 'Sana',
        footerNotice: 'Ushbu xavfsizlik yo\'riqnomasi xorijiy ishchilar uchun avtomatik ravishda tarjima qilindi.',
        noVideoScenes: 'Video lavhalar mavjud emas.',
        noAccidents: 'Baxtsiz hodisalar haqida ma\'lumot yo\'q.',
        noRisks: 'Xavfli omillar aniqlanmagan.',
        noFocus: 'E\'tibor nuqtalari yo\'q.',
        noNotices: 'E\'lonlar yo\'q.',
        qPlaceholder: 'Ishni boshlashdan oldin tushunish savollariga javob bering.',
        pledgePlaceholder: 'Men xavfsizlik qoidalariga rioya qilishga va xavfsiz ishlashga va\'da beraman.'
    },
    'my-MM': {
        headerTitle: 'PSI အန္တရာယ်အကဲဖြတ် ဘေးကင်းရေးလမ်းညွှန်',
        targetLabel: 'ပစ်မှတ်',
        videoTitle: '၁။ ဗီဒီယိုလမ်းညွှန်',
        accidentTitle: '၂။ လတ်တလော မတော်တဆမှုများ',
        risksTitle: '၃။ ဦးစားပေးအန္တရာယ်များ',
        focusTitle: '၄။ အဓိကအာရုံစိုက်ရမည့်အချက်များ',
        noticeTitle: '၅။ အသိပေးချက်များနှင့် အချိန်ဇယား',
        pledgeBoxTitle: 'နားလည်မှုစစ်ဆေးခြင်းနှင့် ဘေးကင်းရေးကတိကဝတ်',
        qLabel: 'နားလည်မှုစစ်ဆေးခြင်း',
        pledgeLabel: 'ဘေးကင်းရေးကတိကဝတ်',
        signInstructor: 'လမ်းညွှန်ပြသသူ (လက်မှတ်)',
        signConfirmer: 'အတည်ပြုသူ (လက်မှတ်)',
        dateLabel: 'ရက်စွဲ',
        footerNotice: 'ဤဘေးကင်းရေးလမ်းညွှန်လွှာကို နိုင်ငံခြားသားအလုပ်သမားများအတွက် အလိုအလျောက်ဘာသာပြန်ထားပါသည်။',
        noVideoScenes: 'ဗီဒီယိုအသေးစိတ်အချက်အလက်များ မရှိပါ။',
        noAccidents: 'မတော်တဆမှုအချက်အလက်များ မရှိပါ။',
        noRisks: 'သတ်မှတ်ထားသောအန္တရာယ်များ မရှိပါ။',
        noFocus: 'အာရုံစိုက်ရမည့်အချက်များ မရှိပါ။',
        noNotices: 'အသိပေးချက်များ မရှိပါ။',
        qPlaceholder: 'အလုပ်မစတင်မီ နားလည်မှုမေးခွန်းများကို ဖြေဆိုပေးပါရန်။',
        pledgePlaceholder: 'ဘေးကင်းရေးလမ်းညွှန်ချက်များကို လိုက်နာပြီး ဘေးကင်းစွာ လုပ်ဆောင်ရန် ကတိပြုပါသည်။'
    },
    'mn-MN': {
        headerTitle: 'PSI Эрсдэлийн үнэлгээний аюулгүй ажиллагааны зааварчилгаа',
        targetLabel: 'ЗОРИЛТОТ',
        videoTitle: '1. Видео зааварчилгаа',
        accidentTitle: '2. Сүүлийн үеийн осол, гэмтэл',
        risksTitle: '3. Өндөр эрсдэлтэй хүчин зүйлс',
        focusTitle: '4. Гол анхаарах зүйлс',
        noticeTitle: '5. Зарлал ба хуваарь',
        pledgeBoxTitle: 'Ойлголтын шалгалт ба аюулгүй ажиллагааны амлалт',
        qLabel: 'Ойлголтыг шалгах',
        pledgeLabel: 'Аюулгүй ажиллагааны амлалт',
        signInstructor: 'Багш (Гарын үсэг)',
        signConfirmer: 'Баталгаажуулсан (Гарын үсэг)',
        dateLabel: 'Огноо',
        footerNotice: 'Энэхүү аюулгүй ажиллагааны зааварчилгааг гадаад ажилчдад зориулан автомат орчуулгаар бэлтгэв.',
        noVideoScenes: 'Видео мэдээлэл байхгүй.',
        noAccidents: 'Осол гэмтлийн мэдээлэл байхгүй.',
        noRisks: 'Эрсдэлийн мэдээлэл тохируулаагүй байна.',
        noFocus: 'Анхаарах зүйлс байхгүй.',
        noNotices: 'Идэвхтэй зарлал байхгүй.',
        qPlaceholder: 'Ажил эхлэхээс өмнө ойлголтын асуултуудад хариулна уу.',
        pledgePlaceholder: 'Аюулгүй ажиллагааны зааварчилгааг дагаж мөрдөн, аюулгүй ажиллахаа амлаж байна.'
    },
    'ru-RU': {
        headerTitle: 'Инструкция PSI по безопасности при оценке рисков',
        targetLabel: 'ЦЕЛЬ',
        videoTitle: '1. Видео-руководство',
        accidentTitle: '2. Последний несчастный случай',
        risksTitle: '3. Высокоприоритетные риски',
        focusTitle: '4. Ключевые моменты',
        noticeTitle: '5. Объявления и график',
        pledgeBoxTitle: 'Проверка понимания и обязательство по безопасности',
        qLabel: 'Вопросы на понимание',
        pledgeLabel: 'Обязательство по безопасности',
        signInstructor: 'Инструктор (Подпись)',
        signConfirmer: 'Утвердил (Подпись)',
        dateLabel: 'Дата',
        footerNotice: 'Эта инструкция по безопасности была автоматически переведена для иностранных рабочих.',
        noVideoScenes: 'Детали сцен отсутствуют.',
        noAccidents: 'Нет информации о происшествиях.',
        noRisks: 'Настройки рисков отсутствуют.',
        noFocus: 'Нет ключевых моментов.',
        noNotices: 'Нет активных объявлений.',
        qPlaceholder: 'Пожалуйста, ответьте на вопросы перед началом работы.',
        pledgePlaceholder: 'Я обещаю соблювать правила техники безопасности и работать безопасно.'
    },
    'id-ID': {
        headerTitle: 'Panduan Keselamatan Penilaian Risiko PSI',
        targetLabel: 'SASARAN',
        videoTitle: '1. Panduan Video',
        accidentTitle: '2. Kasus Kecelakaan Terbaru',
        risksTitle: '3. Risiko Prioritas Tinggi',
        focusTitle: '4. Poin Fokus Utama',
        noticeTitle: '5. Pengumuman & Jadwal',
        pledgeBoxTitle: 'Pemeriksaan Pemahaman & Janji Keselamatan',
        qLabel: 'Pemeriksaan Pemahaman',
        pledgeLabel: 'Janji Keselamatan',
        signInstructor: 'Instruktur (Tanda Tangan)',
        signConfirmer: 'Dikonfirmasi (Tanda Tangan)',
        dateLabel: 'Tanggal',
        footerNotice: 'Panduan keselamatan ini diterjemahkan secara otomatis untuk pekerja asing.',
        noVideoScenes: 'Detail adegan tidak tersedia.',
        noAccidents: 'Kasus kecelakaan tidak tersedia.',
        noRisks: 'Detail risiko tidak dikonfigurasi.',
        noFocus: 'Tidak ada poin fokus.',
        noNotices: 'Tidak ada pengumuman aktif.',
        qPlaceholder: 'Harap jawab pertanyaan pemahaman sebelum mulai bekerja.',
        pledgePlaceholder: 'Saya berjanji untuk mematuhi panduan keselamatan dan bekerja dengan aman.'
    },
    'ne-NP': {
        headerTitle: 'PSI जोखिम मूल्याङ्कन सुरक्षा निर्देशिका',
        targetLabel: 'लक्ष्य',
        videoTitle: '१. भिडियो निर्देशन',
        accidentTitle: '२. भर्खरको दुर्घटना मामला',
        risksTitle: '३. उच्च-प्राथमिकता जोखिमहरू',
        focusTitle: '४. मुख्य ध्यान दिनुपर्ने बुँदाहरू',
        noticeTitle: '५. सूचना र तालिका',
        pledgeBoxTitle: 'बुझाइ जाँच र सुरक्षा प्रतिज्ञा',
        qLabel: 'बुझाइ जाँच',
        pledgeLabel: 'सुरक्षा प्रतिज्ञा',
        signInstructor: 'प्रशिक्षक (हस्ताक्षर)',
        signConfirmer: 'प्रमाणित (हस्ताक्षर)',
        dateLabel: 'मिति',
        footerNotice: 'यो सुरक्षा निर्देशिका विदेशी कामदारहरूको लागि स्वचालित रूपमा अनुवाद गरिएको हो।',
        noVideoScenes: 'भिडियो दृश्य विवरण उपलब्ध छैन।',
        noAccidents: 'कुनै दुर्घटना विवरण उपलब्ध छैन।',
        noRisks: 'जोखिम विवरण उपलब्ध छैन।',
        noFocus: 'ध्यान दिनुपर्ने बुँदाहरू छैनन्।',
        noNotices: 'कुनै सक्रिय सूचनाहरू छैनन्।',
        qPlaceholder: 'कृपया काम सुरु गर्नु अघि बुझाइ प्रश्नहरूको उत्तर दिनुहोस्।',
        pledgePlaceholder: 'म सुरक्षा दिशानिर्देशहरू पालना गर्न र सुरक्षित रूपमा काम गर्न प्रतिज्ञा गर्दछु।'
    },
    'fil-PH': {
        headerTitle: 'Gabay sa Kaligtasan sa Pagtatasa ng Panganib ng PSI',
        targetLabel: 'TARGET',
        videoTitle: '1. Gabay sa Video',
        accidentTitle: '2. Kamakailang Kaso ng Aksidente',
        risksTitle: '3. Mga Panganib na may Mataas na Priyoridad',
        focusTitle: '4. Mga Pangunahing Puntos na Dapat Pagtuunan',
        noticeTitle: '5. Mga Anunsyo at Iskedyul',
        pledgeBoxTitle: 'Pagsusuri sa Pag-unawa at Pangako sa Kaligtasan',
        qLabel: 'Mga Pagsusuri sa Pag-unawa',
        pledgeLabel: 'Pangako sa Kaligtasan',
        signInstructor: 'Tagapagturo (Lagda)',
        signConfirmer: 'Kinumpirma (Lagda)',
        dateLabel: 'Petsa',
        footerNotice: 'Ang gabay sa kaligtasang ito ay awtomatikong isinalin para sa mga dayuhang manggagawa.',
        noVideoScenes: 'Walang detalye ng eksena.',
        noAccidents: 'Walang magagamit na kaso ng aksidente.',
        noRisks: 'Walang pagsasaayos ng panganib.',
        noFocus: 'Walang mga puntos na dapat pagtuunan.',
        noNotices: 'Walang aktibong anunsyo.',
        qPlaceholder: 'Mangyaring sagutin ang mga tanong sa pag-unawa bago magsimulang magtrabaho.',
        pledgePlaceholder: 'Nangangako akong susundin ang mga alituntunin sa kaligtasan at gagawa nang ligtas.'
    }
};

const normalizeLanguageCode = (code: string): string => {
    if (!code) return 'en-US';
    const c = code.toLowerCase();
    if (c.startsWith('zh') || c.startsWith('cmn')) return 'cmn-CN';
    return code;
};

const LANGUAGE_KOREAN_NAMES: Record<string, string> = {
    'ko-KR': '한국어',
    'en-US': '영어',
    'vi-VN': '베트남어',
    'cmn-CN': '중국어',
    'th-TH': '태국어',
    'km-KH': '캄보디아어',
    'uz-UZ': '우즈베크어',
    'zh-CN': '중국어',
    'zh': '중국어',
};

const getTbmLocalization = (langCode: string): TbmLocalization => {
    const code = normalizeLanguageCode(langCode);
    return TBM_LOCALIZATIONS[code] || TBM_LOCALIZATIONS['en-US'];
};

interface ParsedTbmTranslation {
    title: string;
    opening: string;
    videoText: string;
    accidentText: string;
    risksText: string;
    focusText: string;
    noticesText: string;
    pledgeText: string;
}

const parseTbmTranslation = (text: string): ParsedTbmTranslation => {
    const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean);
    let title = '';
    let opening = '';
    const videoLines = [];
    const accidentLines = [];
    const riskLines = [];
    const focusLines = [];
    const noticeLines = [];
    const pledgeLines = [];

    let currentSection = 0; // 0: title/opening, 1: video, 2: accident, 3: risks, 4: focus, 5: notices, 6: pledge

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lowerLine = line.toLowerCase();

        if (i === 0 && line.startsWith('[') && line.endsWith(']')) {
            title = line.slice(1, -1).trim();
            continue;
        }

        if (/^1[.)]\s|^1\s|^1\./.test(line) || lowerLine.startsWith('1.') || lowerLine.includes('1. ') || lowerLine.includes('video') || lowerLine.includes('동영상')) {
            currentSection = 1;
            continue;
        }
        if (/^2[.)]\s|^2\s|^2\./.test(line) || lowerLine.startsWith('2.') || lowerLine.includes('2. ') || lowerLine.includes('accident') || lowerLine.includes('사례') || lowerLine.includes('재해')) {
            currentSection = 2;
            continue;
        }
        if (/^3[.)]\s|^3\s|^3\./.test(line) || lowerLine.startsWith('3.') || lowerLine.includes('3. ') || lowerLine.includes('risk') || lowerLine.includes('위험') || lowerLine.includes('상등급')) {
            currentSection = 3;
            continue;
        }
        if (/^4[.)]\s|^4\s|^4\./.test(line) || lowerLine.startsWith('4.') || lowerLine.includes('4. ') || lowerLine.includes('focus') || lowerLine.includes('중점') || lowerLine.includes('포인트')) {
            currentSection = 4;
            continue;
        }
        if (/^5[.)]\s|^5\s|^5\./.test(line) || lowerLine.startsWith('5.') || lowerLine.includes('5. ') || lowerLine.includes('notice') || lowerLine.includes('공지')) {
            currentSection = 5;
            continue;
        }
        if (line.startsWith('[') || lowerLine.includes('이해 확인') || lowerLine.includes('행동 약속') || lowerLine.includes('pledge') || lowerLine.includes('확약') || lowerLine.includes('약속')) {
            currentSection = 6;
            continue;
        }

        if (currentSection === 0) {
            if (!title) {
                title = line;
            } else {
                opening += (opening ? '\n' : '') + line;
            }
        } else if (currentSection === 1) {
            videoLines.push(line);
        } else if (currentSection === 2) {
            accidentLines.push(line);
        } else if (currentSection === 3) {
            riskLines.push(line);
        } else if (currentSection === 4) {
            focusLines.push(line);
        } else if (currentSection === 5) {
            noticeLines.push(line);
        } else if (currentSection === 6) {
            pledgeLines.push(line);
        }
    }

    return {
        title: title || 'Risk Assessment Safety Guide',
        opening: opening || 'Please review the safety guidelines carefully before beginning work.',
        videoText: videoLines.join('\n'),
        accidentText: accidentLines.join('\n'),
        risksText: riskLines.join('\n'),
        focusText: focusLines.join('\n'),
        noticesText: noticeLines.join('\n'),
        pledgeText: pledgeLines.join('\n'),
    };
};

const buildLegacyPosterTranslation = (text: string): EducationPosterTranslation | undefined => {
    if (!text.trim()) return undefined;
    const parsed = parseTbmTranslation(text);
    const lines = (value: string) => value
        .split('\n')
        .map((line) => line.replace(/^[•\-–—·*]\s*/, '').trim())
        .filter(Boolean);
    const accidentLines = lines(parsed.accidentText);
    const pledgeLines = lines(parsed.pledgeText);
    const questions = pledgeLines.filter((line) => /[?？؟]$/.test(line) || /^q\d*/i.test(line));
    const commitmentLines = pledgeLines.filter((line) => !questions.includes(line));

    return {
        workType: '',
        title: parsed.title,
        opening: parsed.opening,
        coreMessage: '',
        video: lines(parsed.videoText).map((narration) => ({ title: '', narration, visualGuide: '' })),
        accident: accidentLines.length > 0 ? [{
            title: accidentLines[0] || '',
            occurredAt: '',
            source: '',
            summary: accidentLines.slice(1).join(' '),
            siteRelevance: '',
            lesson: '',
        }] : [],
        risks: lines(parsed.risksText).map((risk) => ({ risk, action: '', owner: '' })),
        focus: lines(parsed.focusText),
        notices: lines(parsed.noticesText),
        questions,
        closingCommitment: commitmentLines.join(' '),
    };
};

const hasA4Overflow = (page: Element): boolean => {
    const clippedTextCandidates = Array.from(page.querySelectorAll('*')).filter((candidate) => {
        if (!(candidate instanceof HTMLElement)) return false;
        return Boolean(candidate.style.webkitLineClamp)
            || candidate.style.textOverflow === 'ellipsis';
    });
    const clippedTextSet = new Set(clippedTextCandidates);
    const isUrduPage = (page.getAttribute('lang') || page.closest('[lang]')?.getAttribute('lang') || '')
        .toLowerCase()
        .startsWith('ur');
    const candidates = [
        page,
        ...Array.from(page.querySelectorAll('[data-overflow-check="true"]')),
        ...clippedTextCandidates,
    ];
    return candidates.some((candidate) => {
        if (!(candidate instanceof HTMLElement)) return false;
        // Webfont glyphs can extend a few pixels beyond their CSS line box
        // without adding another rendered line. Keep page/card overflow
        // strict, and allow only that ink overhang on clamped text.
        const verticalTolerance = clippedTextSet.has(candidate)
            ? (isUrduPage ? 9 : 6)
            : 2;
        return candidate.scrollHeight > candidate.clientHeight + verticalTolerance
            || candidate.scrollWidth > candidate.clientWidth + 2;
    });
};

const waitForA4Fonts = (timeoutMs = 4_000): Promise<void> => {
    if (!document.fonts?.ready) return Promise.resolve();

    return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            resolve();
        };
        const timer = window.setTimeout(finish, timeoutMs);
        void document.fonts.ready.then(finish, finish);
    });
};

type A4FitMode = 'spacious' | 'balanced' | 'compact' | 'dense';

interface A4FitLimits {
    title: number;
    opening: number;
    coreMessage: number;
    videoSummary: number;
    accidentTitle: number;
    accidentBody: number;
    riskName: number;
    riskAction: number;
    focus: number;
    notice: number;
    question: number;
    commitment: number;
    translationLine: number;
    videoLines: number;
    accidentLines: number;
    riskLines: number;
    focusLines: number;
    noticeLines: number;
    pledgeLines: number;
}

interface A4PrintRisk {
    id: string;
    risk: string;
    action: string;
    owner: string;
    managerConfirmed: boolean;
    priorityPct: number;
}

interface A4KoreanPrintContent {
    title: string;
    opening: string;
    coreMessage: string;
    videoSummary: string;
    accidentTitle: string;
    accidentBody: string;
    accidentMeta: string;
    risks: A4PrintRisk[];
    focusPoints: string[];
    notices: string[];
    questions: string[];
    closingCommitment: string;
    hiddenCount: number;
}

interface A4TranslationPrintContent {
    title: string;
    opening: string;
    videoLines: string[];
    accidentLines: string[];
    riskLines: string[];
    focusLines: string[];
    noticeLines: string[];
    pledgeLines: string[];
    hiddenCount: number;
}

const A4_FIT_LIMITS: Record<A4FitMode, A4FitLimits> = {
    spacious: {
        title: 86,
        opening: 210,
        coreMessage: 170,
        videoSummary: 190,
        accidentTitle: 72,
        accidentBody: 220,
        riskName: 42,
        riskAction: 160,
        focus: 140,
        notice: 130,
        question: 110,
        commitment: 170,
        translationLine: 150,
        videoLines: 3,
        accidentLines: 3,
        riskLines: 3,
        focusLines: 3,
        noticeLines: 2,
        pledgeLines: 2,
    },
    balanced: {
        title: 72,
        opening: 176,
        coreMessage: 148,
        videoSummary: 164,
        accidentTitle: 64,
        accidentBody: 184,
        riskName: 34,
        riskAction: 138,
        focus: 118,
        notice: 112,
        question: 96,
        commitment: 154,
        translationLine: 128,
        videoLines: 3,
        accidentLines: 2,
        riskLines: 3,
        focusLines: 2,
        noticeLines: 1,
        pledgeLines: 2,
    },
    compact: {
        title: 62,
        opening: 136,
        coreMessage: 112,
        videoSummary: 124,
        accidentTitle: 50,
        accidentBody: 136,
        riskName: 28,
        riskAction: 104,
        focus: 90,
        notice: 84,
        question: 78,
        commitment: 116,
        translationLine: 94,
        videoLines: 2,
        accidentLines: 2,
        riskLines: 3,
        focusLines: 2,
        noticeLines: 1,
        pledgeLines: 1,
    },
    dense: {
        title: 50,
        opening: 96,
        coreMessage: 82,
        videoSummary: 88,
        accidentTitle: 38,
        accidentBody: 96,
        riskName: 22,
        riskAction: 74,
        focus: 64,
        notice: 62,
        question: 60,
        commitment: 86,
        translationLine: 72,
        videoLines: 2,
        accidentLines: 1,
        riskLines: 3,
        focusLines: 2,
        noticeLines: 1,
        pledgeLines: 1,
    },
};

const A4_FIT_LABELS: Record<A4FitMode, { label: string; detail: string }> = {
    spacious: {
        label: '시각 중심 여유형',
        detail: '내용이 짧을 때 핵심 카드와 아이콘을 키워 A4 화면을 안정적으로 채웁니다.',
    },
    balanced: {
        label: '원문 보존 1장',
        detail: '현장 문장을 그대로 유지하면서 카드 크기와 간격을 균형 있게 배치합니다.',
    },
    compact: {
        label: 'A4 균형 압축',
        detail: '문장은 숨기지 않고 글자 크기와 카드 간격을 줄여 한 장에 맞춥니다.',
    },
    dense: {
        label: '최종 1장 압축',
        detail: '가장 조밀한 배치로 원문을 유지하며, 그래도 넘치면 저장을 차단합니다.',
    },
};

const normalizePrintText = (value: unknown): string =>
    String(value ?? '')
        .replace(/\s+/g, ' ')
        .replace(/^[•\-–—·*]\s*/, '')
        .trim();

const trimToReadableBoundary = (text: string, maxLength: number): string => {
    if (text.length <= maxLength) return text;
    const slice = text.slice(0, Math.max(1, maxLength)).trim();
    const boundaryCandidates = ['. ', '? ', '! ', '。', '？', '！', ', ', ' · ', ' / ', ' 및 ', ' 또는 ', ' 그리고 ', '하며 ', '하고 '];
    let cutIndex = -1;
    for (const boundary of boundaryCandidates) {
        const found = slice.lastIndexOf(boundary);
        if (found > Math.floor(maxLength * 0.45)) {
            cutIndex = Math.max(cutIndex, found + boundary.trimEnd().length);
        }
    }
    if (cutIndex < 0) {
        const lastSpace = slice.lastIndexOf(' ');
        if (lastSpace > Math.floor(maxLength * 0.45)) cutIndex = lastSpace;
    }
    return (cutIndex > 0 ? slice.slice(0, cutIndex) : slice).replace(/[,.，、;；:：·/\-–—]+$/, '').trim();
};

const finishCompactSentence = (text: string, maxLength: number): string => {
    const cleaned = text.replace(/[,.，、;；:：·/\-–—]+$/, '').trim();
    if (!cleaned) return '';
    if (/[.!?。！？]$/.test(cleaned)) return cleaned.length <= maxLength ? cleaned : trimToReadableBoundary(cleaned, maxLength);
    const suffix = '.';
    if (cleaned.length + suffix.length <= maxLength) return `${cleaned}${suffix}`;
    const trimmed = trimToReadableBoundary(cleaned, Math.max(1, maxLength - suffix.length));
    return trimmed ? `${trimmed.replace(/[,.，、;；:：·/\-–—]+$/, '').trim()}${suffix}` : cleaned.slice(0, maxLength);
};

const compactText = (value: unknown, maxLength: number): string => {
    const text = normalizePrintText(value);
    if (text.length <= maxLength) return text;
    const sentences = text
        .split(/(?<=[.!?。！？])\s+|(?<=다\.)\s+|(?<=요\.)\s+/)
        .map((item) => item.trim())
        .filter(Boolean);
    let output = '';
    for (const sentence of sentences) {
        const next = output ? `${output} ${sentence}` : sentence;
        if (next.length > maxLength) break;
        output = next;
    }
    if (!output) output = trimToReadableBoundary(text, Math.max(1, maxLength - 1));
    return output.length < text.length ? finishCompactSentence(output, maxLength) : output;
};

const compactLines = (items: unknown[], maxItems: number, maxLength: number): string[] =>
    items
        .map((item) => compactText(item, maxLength))
        .filter(Boolean)
        .slice(0, maxItems);

const completeA4Items = (
    items: unknown[],
    fallbacks: string[],
    maxItems: number,
    maxLength: number,
): string[] => {
    const seen = new Set<string>();
    const completed: string[] = [];
    for (const item of [...items, ...fallbacks]) {
        const line = compactText(item, maxLength);
        if (!line || seen.has(line)) continue;
        seen.add(line);
        completed.push(line);
        if (completed.length >= maxItems) break;
    }
    return completed;
};

const getTranslationLines = (text: string, maxItems: number, maxLength: number): string[] =>
    compactLines(
        String(text || '')
            .split('\n')
            .map((line) => line.replace(/^[-•]\s*/, '').trim())
            .filter(Boolean),
        maxItems,
        maxLength,
    );

const estimateA4Load = (
    draft: TbmEducationDraft,
    previewLanguage: string,
    viewMode: 'split' | 'single',
    translatedText: string,
): number => {
    const accident = draft.accidentCases[0];
    const draftLoad = [
        draft.title,
        draft.opening,
        draft.coreMessage,
        draft.videoScenes.map((scene) => scene.title).join(' '),
        accident?.title,
        accident?.summary,
        accident?.siteRelevance,
        accident?.lesson,
        ...draft.risks.flatMap((risk) => [risk.risk, risk.action, risk.owner]),
        ...draft.focusPoints,
        ...draft.notices,
        ...draft.confirmationQuestions,
        draft.closingCommitment,
    ].reduce((sum, value) => sum + normalizePrintText(value).length, 0);
    const countPenalty = Math.max(0, draft.risks.length - 3) * 80
        + Math.max(0, draft.focusPoints.length - 3) * 45
        + Math.max(0, draft.notices.length - 2) * 45;
    if (previewLanguage === 'ko-KR') return draftLoad + countPenalty;

    const translationLength = normalizePrintText(translatedText).length;
    if (viewMode === 'single') {
        return translationLength * 0.82 + Math.max(0, translationLength - 2400) * 0.2;
    }

    return (draftLoad + countPenalty) * 0.55 + translationLength * 0.42;
};

const getA4FitMode = (
    draft: TbmEducationDraft,
    previewLanguage: string,
    viewMode: 'split' | 'single',
    translatedText: string,
): A4FitMode => {
    const load = estimateA4Load(draft, previewLanguage, viewMode, translatedText);
    if (load > 2700) return 'dense';
    if (load > 1900) return 'compact';
    if (load < 1250) return 'spacious';
    return 'balanced';
};

const buildA4KoreanPrintContent = (draft: TbmEducationDraft, fitMode: A4FitMode): A4KoreanPrintContent => {
    const limits = A4_FIT_LIMITS[fitMode];
    const accident = draft.accidentCases[0];
    const highGradeRisks = getHighGradeRiskShareItems(draft.risks);
    const maxScore = Math.max(1, ...highGradeRisks.map((risk) => Number(risk.score) || 0));
    const printRisks = highGradeRisks.slice(0, 3).map((risk) => ({
        id: risk.id,
        risk: compactText(risk.risk, limits.riskName),
        action: compactText(risk.action, limits.riskAction),
        owner: compactText(risk.owner || '담당자 지정 필요', 16),
        managerConfirmed: risk.managerConfirmed,
        priorityPct: Math.max(26, Math.min(100, Math.round(((Number(risk.score) || 1) / maxScore) * 100))),
    }));
    const hiddenCount = Math.max(0, highGradeRisks.length - printRisks.length)
        + Math.max(0, draft.focusPoints.length - 3)
        + Math.max(0, draft.notices.length - 2);
    const accidentBodySource = [
        accident?.siteRelevance,
        accident?.lesson && `교훈: ${accident.lesson}`,
    ].filter(Boolean).join(' ');
    const accidentMeta = [accident?.source, accident?.occurredAt || '발생일 확인 필요'].filter(Boolean).join(' · ');
    const focusFallbacks = [
        '작업구역, 일정, 인원, 장비 조건이 바뀌면 작업 전 다시 확인합니다.',
        '위험요인이 보이면 제거, 차단, 보호구 순서로 조치하고 불가능하면 멈춥니다.',
        '동료가 놓친 위험도 함께 확인하고 관리자에게 즉시 공유합니다.',
    ];
    const noticeFallbacks = [
        '별도 공지 없음. 현장 변경사항은 교육 전 최종 확인합니다.',
        '교육 후 실제 작업조건이 다르면 관리자 확인 전까지 임의 작업을 금지합니다.',
    ];
    const questionFallbacks = [
        '오늘 작업에서 즉시 멈춰야 할 위험 신호는 무엇입니까?',
        '위험을 발견하면 누구에게 바로 알리고 확인받아야 합니까?',
    ];

    return {
        title: compactText(draft.title, limits.title),
        opening: compactText(draft.opening, limits.opening),
        coreMessage: compactText(draft.coreMessage, limits.coreMessage),
        videoSummary: compactText(draft.videoScenes.map((scene) => scene.title).join(' → ') || '원페이지 자료 중심으로 핵심 위험과 작업중지 기준을 공유합니다.', limits.videoSummary),
        accidentTitle: compactText(accident?.title || '현장 기록 기반 위험공유', limits.accidentTitle),
        accidentBody: compactText(accidentBodySource || accident?.summary || '부적합한 사례는 제외하고, 이번 기록에서 확인된 위험 신호와 실천 조치만 전달합니다.', limits.accidentBody),
        accidentMeta: accident ? accidentMeta : '관리자 검수 반영',
        risks: printRisks,
        focusPoints: completeA4Items(draft.focusPoints, focusFallbacks, 3, limits.focus),
        notices: completeA4Items(draft.notices, noticeFallbacks, 2, limits.notice),
        questions: completeA4Items(draft.confirmationQuestions, questionFallbacks, 2, limits.question),
        closingCommitment: compactText(draft.closingCommitment || '교육 내용을 지키고 위험을 발견하면 즉시 멈추겠습니다.', limits.commitment),
        hiddenCount,
    };
};

const buildA4TranslationPrintContent = (
    parsed: ParsedTbmTranslation,
    fitMode: A4FitMode,
): A4TranslationPrintContent => {
    const limits = A4_FIT_LIMITS[fitMode];
    const allVideo = String(parsed.videoText || '').split('\n').filter(Boolean);
    const allAccidents = String(parsed.accidentText || '').split('\n').filter(Boolean);
    const allRisks = String(parsed.risksText || '').split('\n').filter(Boolean);
    const allFocus = String(parsed.focusText || '').split('\n').filter(Boolean);
    const allNotices = String(parsed.noticesText || '').split('\n').filter(Boolean);
    const allPledges = String(parsed.pledgeText || '').split('\n').filter(Boolean);
    const hiddenCount = Math.max(0, allVideo.length - limits.videoLines)
        + Math.max(0, allAccidents.length - limits.accidentLines)
        + Math.max(0, allRisks.length - limits.riskLines)
        + Math.max(0, allFocus.length - limits.focusLines)
        + Math.max(0, allNotices.length - limits.noticeLines)
        + Math.max(0, allPledges.length - limits.pledgeLines);

    return {
        title: compactText(parsed.title, limits.title),
        opening: compactText(parsed.opening, limits.opening),
        videoLines: getTranslationLines(parsed.videoText, limits.videoLines, limits.translationLine),
        accidentLines: getTranslationLines(parsed.accidentText, limits.accidentLines, limits.translationLine),
        riskLines: getTranslationLines(parsed.risksText, limits.riskLines, limits.translationLine),
        focusLines: getTranslationLines(parsed.focusText, limits.focusLines, limits.translationLine),
        noticeLines: getTranslationLines(parsed.noticesText, limits.noticeLines, limits.translationLine),
        pledgeLines: getTranslationLines(parsed.pledgeText, limits.pledgeLines + 2, limits.translationLine),
        hiddenCount,
    };
};

const A4EducationMaterial: React.FC<Props> = ({ workerRecords, onOpenTraining, embeddedInHub = false }) => {
    const { isDevMode } = useDevMode();
    const { mode: operationalMode } = useOperationalMode();
    const { cycle, copy: cycleCopy } = useAssessmentCycle();
    const isDeveloperExperience = isDevMode && operationalMode === 'developer';
    const assessmentPeriodGroups = useMemo(
        () => Array.from(groupRecordsByAssessmentPeriod<WorkerRecord>(workerRecords, cycle).values())
            .sort((left, right) => right.period.endDate.localeCompare(left.period.endDate)),
        [cycle, workerRecords],
    );
    const sourceRecords = assessmentPeriodGroups[0]?.records || EMPTY_WORKER_RECORDS;
    const sourcePeriod = assessmentPeriodGroups[0]?.period || resolveAssessmentPeriod(new Date(), cycle);
    const currentPeriod = resolveAssessmentPeriod(new Date(), cycle);
    const targetPeriod = useMemo(() => {
        const baselineEndDate = sourcePeriod.endDate > currentPeriod.endDate
            ? sourcePeriod.endDate
            : currentPeriod.endDate;
        const nextDate = new Date(`${baselineEndDate}T00:00:00.000Z`);
        nextDate.setUTCDate(nextDate.getUTCDate() + 1);
        return resolveAssessmentPeriod(nextDate, cycle);
    }, [currentPeriod.endDate, cycle, sourcePeriod.endDate]);
    const [initialHandoff] = useState<AccidentEducationHandoff | null>(() => readAccidentEducationHandoff());
    const [initialState] = useState<StoredStudioState | null>(() => {
        const base = loadStudioState();
        if (!initialHandoff) return base;
        const targetMonth = base?.educationMonth || getNextMonth();
        const targetWork = initialHandoff.workType || base?.workType || DEFAULT_WORK_TYPE;
        return loadStudioState({ educationMonth: targetMonth, workType: targetWork })
            || createFreshStudioState(
                sourceRecords,
                targetMonth,
                targetWork,
                cycleCopy.nextCycleLabel,
                targetPeriod.label,
            );
    });
    const initialEducationMonth = initialState?.educationMonth || getNextMonth();
    const initialWorkType = initialHandoff?.workType || initialState?.workType || DEFAULT_WORK_TYPE;
    const [activeTab, setActiveTab] = useState<StudioTab>('sources');
    const [masterDesign, setMasterDesign] = useState(false);
    const [masterBundles,setMasterBundles] = useState<Partial<Record<MasterLanguage,MasterLanguageBundle>>>({});
    const [masterAssets, setMasterAssets] = useState<Record<string,string>>({});
    const [masterPhotoLock, setMasterPhotoLock] = useState(true);
    const [masterSite, setMasterSite] = useState('');
    const [educationMonth, setEducationMonth] = useState(initialEducationMonth);
    const [workType, setWorkType] = useState(initialWorkType);
    const [manualText, setManualText] = useState('');
    const [linkedAccidentNotice, setLinkedAccidentNotice] = useState<{
        sourceLabel: string;
        workType: string;
        caseCount: number;
    } | null>(() =>
        initialHandoff
            ? {
                sourceLabel: initialHandoff.sourceLabel,
                workType: initialWorkType,
                caseCount: initialHandoff.accidentCases.length,
            }
            : null,
    );
    const [v22FeedbackNotice, setV22FeedbackNotice] = useState<V22EducationFeedbackPayload | null>(() =>
        readV22EducationFeedback(),
    );
    const [sources, setSources] = useState<TbmEvidenceSource[]>(() => {
        const baseSources = initialState?.sources || [];
        if (!initialHandoff) return baseSources;
        return [
            initialHandoff.evidenceSource,
            ...baseSources.filter((item) => item.id !== initialHandoff.evidenceSource.id),
        ];
    });
    const [isExtracting, setIsExtracting] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [batchProgress, setBatchProgress] = useState('');
    const [preparedBundle, setPreparedBundle] = useState<{ blob: Blob; filename: string } | null>(null);
    const [fontPreflight, setFontPreflight] = useState<A4FontPreflight | null>(null);
    const [localOutputReviews, setLocalOutputReviews] = useState(() => {
        if (typeof window === 'undefined') return {};
        try { return readA4ReviewStore(window.localStorage); }
        catch { return {}; }
    });
    const [reviewDigestSnapshot, setReviewDigestSnapshot] = useState<{ scope: string; digests: Record<string, string> }>({ scope: '', digests: {} });
    const [reviewChecks, setReviewChecks] = useState(newA4ReviewChecks);
    const [reviewerRole, setReviewerRole] = useState<A4ReviewerRole>('site-manager');
    const [reviewSaveMessage, setReviewSaveMessage] = useState('');
    const [preparedReviewCsv, setPreparedReviewCsv] = useState<{ blob: Blob; filename: string } | null>(null);
    const [notice, setNotice] = useState(() =>
        initialHandoff
            ? `사고 빅데이터에서 [${initialWorkType}] ${initialHandoff.sourceLabel} 사례(${initialHandoff.accidentCases.length}건)를 불러와 근거 자료와 초안에 반영했습니다.`
            : '',
    );
    const [translatedTexts, setTranslatedTexts] = useState<Record<string, string>>(
        initialState?.translatedTexts || {},
    );
    const [structuredTranslations, setStructuredTranslations] = useState<EducationPosterTranslationMap>(
        initialState?.structuredTranslations || {},
    );
    const [translationSourceText, setTranslationSourceText] = useState(
        initialState?.translationSourceText || '',
    );
    const [draft, setDraft] = useState<TbmEducationDraft>(() => {
        const baseDraft = initialState?.draft || createFreshStudioState(
            sourceRecords,
            initialEducationMonth,
            initialWorkType,
            cycleCopy.nextCycleLabel,
            targetPeriod.label,
        ).draft;
        if (!initialHandoff) return baseDraft;
        const mergedCases = [
            ...initialHandoff.accidentCases,
            ...baseDraft.accidentCases.filter(
                (item) =>
                    !initialHandoff.accidentCases.some(
                        (incoming) =>
                            incoming.id === item.id ||
                            (incoming.title === item.title && incoming.occurredAt === item.occurredAt),
                    ),
            ),
        ];
        const mergedRisks = initialHandoff.riskHint
            && !baseDraft.risks.some((item) => item.risk === initialHandoff.riskHint?.risk)
            ? [
                {
                    id: `bigdata-risk-${initialHandoff.id}`,
                    risk: initialHandoff.riskHint.risk,
                    action: initialHandoff.riskHint.action,
                    evidenceLabels: ['사고 빅데이터 연계'],
                    score: 95,
                    owner: '현장 안전관리자',
                    managerConfirmed: false,
                },
                ...baseDraft.risks,
            ]
            : baseDraft.risks;
        return {
            ...baseDraft,
            workType: initialWorkType,
            accidentCases: mergedCases,
            risks: mergedRisks,
        };
    });
    const [previewLanguage, setPreviewLanguage] = useState<string>('ko-KR');
    const [viewMode, setViewMode] = useState<'split' | 'single'>('single');
    const [isOverflowing, setIsOverflowing] = useState(false);
    const [forcedTightFit, setForcedTightFit] = useState(false);
    const [isPrintMode, setIsPrintMode] = useState(false);
    const sheetRef = useRef<HTMLElement>(null);
    // Re-use verified PNG pages for a subsequent PDF export, without
    // performing expensive multilingual DOM capture twice on a phone.
    const verifiedPngCacheRef = useRef<{ scope: string; files: EducationZipFile[] } | null>(null);

    const workTypes = useMemo(
        () => Array.from(new Set([
            DEFAULT_WORK_TYPE,
            ...(workType && workType !== DEFAULT_WORK_TYPE ? [workType] : []),
            ...sourceRecords.map((item) => item.jobField).filter(Boolean),
        ])).sort((a, b) => (a === DEFAULT_WORK_TYPE ? -1 : b === DEFAULT_WORK_TYPE ? 1 : a.localeCompare(b, 'ko-KR'))),
        [sourceRecords, workType],
    );

    useEffect(() => {
        if (initialHandoff) {
            clearAccidentEducationHandoff();
        }
    }, [initialHandoff]);
    const fieldSource = useMemo(
        () => buildFieldRecordSource(sourceRecords, workType, cycleCopy.nextCycleLabel, {
            followupRecords: workerRecords,
            practiceRecords: workerRecords,
            asOfDate: sourcePeriod.endDate,
            periodStartDate: sourcePeriod.startDate,
        }),
        [cycleCopy.nextCycleLabel, sourceRecords, workType, workerRecords, sourcePeriod.endDate, sourcePeriod.startDate],
    );
    const allSources = useMemo(
        () => fieldSource ? [fieldSource, ...sources] : sources,
        [fieldSource, sources],
    );
    const estimatedTokens = estimateEducationTokens(allSources);
    const videoDuration = getFiveMinuteVideoDuration(draft);
    const normalizedPreviewLanguage = normalizeLanguageCode(previewLanguage);
    const previewTranslationText = previewLanguage === 'ko-KR'
        ? ''
        : translatedTexts[previewLanguage] || translatedTexts[normalizedPreviewLanguage] || '';
    const previewStructuredTranslation = previewLanguage === 'ko-KR'
        ? undefined
        : structuredTranslations[previewLanguage] || structuredTranslations[normalizedPreviewLanguage];
    const resolvedPosterTranslation = useMemo(
        () => previewStructuredTranslation || buildLegacyPosterTranslation(previewTranslationText),
        [previewStructuredTranslation, previewTranslationText],
    );
    const previewLanguagePolicy = getA4LanguagePolicy(previewLanguage);
    const masterProject = useMemo(() => draftToMasterProject(draft, targetPeriod.startDate.slice(0,7), masterSite), [draft,targetPeriod.startDate,masterSite]);
    const masterWarnings = masterCapacityWarnings(draft);
    // Korean preview only until all translated labels and content are validated.
    const koreanMasterPoster: MasterPosterProps = {
        project: masterProject, assets: masterAssets, languageCode: 'ko-KR',
        labels: {badge:'위험성평가 전파교육',title:draft.title,language:'한국어',educationMonth:draft.month,
            accidents:'최근 재해사례와 반복 위험',highRisks:'위험성평가 [상] 중점작업',focus:'현장 중점관리 POINT',
            notice:'공지사항',footer:['위험 인지','팀장과 공유','보호구 확인','즉시 보고','안전하게 퇴근'],
            missingAsset:'사진 등록 필요',emptySection:'등록된 항목 없음'},
    };
    const masterLang = previewLanguage.split('-')[0] as MasterLanguage;
    const activeMasterBundle = masterBundles[masterLang];
    const masterPoster = !masterDesign ? undefined : masterLang==='ko' ? koreanMasterPoster :
        activeMasterBundle && activeMasterBundle.sourceFingerprint===masterSourceFingerprint(masterProject)
        ? buildMasterLanguagePoster(masterProject,masterAssets,activeMasterBundle,previewLanguage) : undefined;
    const usesVisualPoster = viewMode === 'single' || previewLanguage === 'ko-KR';
    const estimatedA4FitMode = useMemo(
        () => getA4FitMode(draft, previewLanguage, viewMode, previewTranslationText),
        [draft, previewLanguage, previewTranslationText, viewMode],
    );
    const a4FitMode: A4FitMode = forcedTightFit ? 'dense' : estimatedA4FitMode;
    const a4FitInfo = A4_FIT_LABELS[a4FitMode];
    const a4KoreanPrint = useMemo(
        () => buildA4KoreanPrintContent(draft, a4FitMode),
        [draft, a4FitMode],
    );
    const highGradeDraftRisks = useMemo(
        () => getHighGradeRiskShareItems(draft.risks),
        [draft.risks],
    );
    const hiddenNonHighGradeRiskCount = Math.max(0, draft.risks.length - highGradeDraftRisks.length);
    const currentTranslationSourceText = useMemo(
        () => buildMonthlyEducationPackageText(draft),
        [draft],
    );
    const translationLanguageCodes = useMemo(
        () => Array.from(new Set([
            ...Object.entries(translatedTexts)
                .filter(([code, text]) => code !== '__quality__' && Boolean(text))
                .map(([code]) => code),
            ...Object.keys(structuredTranslations),
        ])),
        [structuredTranslations, translatedTexts],
    );
    const translationNeedsRefresh = translationLanguageCodes.length > 0
        && translationSourceText !== currentTranslationSourceText;

    // A local review belongs to the exact month, work type, source, translation
    // and language. Any content change yields a different SHA-256; old reviews
    // must never be shown as valid for an updated safety message.
    const reviewLanguageCodes = useMemo(() => [
        'ko-KR',
        ...translationLanguageCodes.filter(code => code !== 'ko-KR'),
    ], [translationLanguageCodes]);
    const reviewScopes = useMemo(() => Object.fromEntries(reviewLanguageCodes.map(code => [
        code,
        JSON.stringify({
            educationMonth, workType, draft,
            currentTranslationSourceText,
            translationSourceText,
            language: code,
            text: code === 'ko-KR' ? '' : translatedTexts[code] || '',
            structured: code === 'ko-KR' ? null : structuredTranslations[code] || null,
        }),
    ])), [educationMonth, workType, draft, currentTranslationSourceText, translationSourceText, reviewLanguageCodes, translatedTexts, structuredTranslations]);
    const serializedReviewScopes = JSON.stringify(reviewScopes);
    const reviewDigests = reviewDigestSnapshot.scope === serializedReviewScopes ? reviewDigestSnapshot.digests : {};
    const currentReviewKey = a4ReviewKey(educationMonth, workType, previewLanguage);
    const currentReview = reviewDigests[previewLanguage]
        ? validA4Review(localOutputReviews, currentReviewKey, reviewDigests[previewLanguage])
        : null;
    const reviewLedgerRows = buildA4ReviewLedger({
        educationMonth, workType,
        languages: reviewLanguageCodes,
        labels: TRAINING_LANGUAGE_LABELS,
        fingerprints: reviewDigests,
        stored: localOutputReviews,
        translationNeedsRefresh,
    });
    const reviewedLanguageCount = reviewLedgerRows.filter(row => row.status === 'recorded').length;
    const recheckLanguageCount = reviewLedgerRows.filter(row => row.status === 'recheck').length;
    const currentPreviewIsStaleTranslation = translationNeedsRefresh && previewLanguage !== 'ko-KR';
    const languageAudit = useMemo(() => buildEducationLanguageAudit({
        draft,
        sourceText: currentTranslationSourceText,
        savedSourceText: translationSourceText,
        translatedTexts,
        structuredTranslations,
    }), [draft, currentTranslationSourceText, translationSourceText, translatedTexts, structuredTranslations]);

    // Do not offer a stale assembled file after its source, month or translation changes.
    useEffect(() => {
        setPreparedBundle(null);
        verifiedPngCacheRef.current = null;
    }, [draft, educationMonth, workType, structuredTranslations, translatedTexts]);
    useEffect(() => setFontPreflight(null), [previewLanguage, draft, structuredTranslations, translatedTexts]);
    useEffect(() => {
        setReviewChecks(newA4ReviewChecks());
        setReviewSaveMessage('');
    }, [previewLanguage, serializedReviewScopes]);
    useEffect(() => setPreparedReviewCsv(null), [serializedReviewScopes, localOutputReviews]);
    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const syncV22Feedback = () => setV22FeedbackNotice(readV22EducationFeedback());
        window.addEventListener(V22_EDU_FEEDBACK_UPDATED_EVENT, syncV22Feedback);
        return () => window.removeEventListener(V22_EDU_FEEDBACK_UPDATED_EVENT, syncV22Feedback);
    }, []);
    useEffect(() => {
        let active = true;
        setReviewDigestSnapshot({ scope: '', digests: {} });
        const scopes = JSON.parse(serializedReviewScopes) as Record<string, string>;
        void Promise.all(Object.entries(scopes).map(async ([language, scope]) => [
            language,
            await calculateA4ReviewFingerprint(scope),
        ] as const)).then(entries => {
            if (active) setReviewDigestSnapshot({ scope: serializedReviewScopes, digests: Object.fromEntries(entries) });
        }).catch(() => {
            if (active) setReviewSaveMessage('이 브라우저에서는 안전하게 변경 이력을 대조할 수 없어 확인기록 저장을 사용할 수 없습니다.');
        });
        return () => { active = false; };
    }, [serializedReviewScopes]);

    const applyStudioState = (nextState: StoredStudioState) => {
        setEducationMonth(nextState.educationMonth);
        setWorkType(nextState.workType);
        setSources(nextState.sources);
        setTranslatedTexts(nextState.translatedTexts || {});
        setStructuredTranslations(nextState.structuredTranslations || {});
        setTranslationSourceText(nextState.translationSourceText || '');
        setDraft(nextState.draft);
        setManualText('');
    };

    const switchStudioScope = (nextMonth: string, nextWorkType: string) => {
        if (!/^\d{4}-\d{2}$/.test(nextMonth)) return;
        const scopedState = loadStudioState({ educationMonth: nextMonth, workType: nextWorkType });
        if (scopedState) {
            applyStudioState(scopedState);
            setNotice(`${nextMonth} · ${nextWorkType} 저장본을 불러왔습니다. 다른 운영 구간의 영상·공지·번역은 섞지 않습니다.`);
            return;
        }

        applyStudioState(createFreshStudioState(
            sourceRecords,
            nextMonth,
            nextWorkType,
            cycleCopy.nextCycleLabel,
            targetPeriod.label,
        ));
        setNotice(`${nextMonth} · ${nextWorkType} 새 교육자료를 시작했습니다. 직전 운영 구간의 영상·사고사례·공지사항은 자동 복사하지 않습니다.`);
    };

    useEffect(() => {
        setForcedTightFit(false);
    }, [draft, previewLanguage, structuredTranslations, translatedTexts, viewMode]);

    // 글꼴 로드와 실제 하위 카드 높이를 반영해 출력용 레이아웃을 자동 고밀도 모드로 전환
    useEffect(() => {
        if (activeTab !== 'preview') {
            setIsOverflowing(false);
            return;
        }
        let cancelled = false;
        let timer = 0;
        const checkOverflow = () => {
            const pageEl = sheetRef.current?.querySelector('[data-report-page="true"]');
            if (pageEl && !cancelled) {
                const overflowDetected = hasA4Overflow(pageEl);
                setIsOverflowing(overflowDetected);
                if (overflowDetected && !forcedTightFit) {
                    setForcedTightFit(true);
                }
            }
        };
        const scheduleCheck = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(checkOverflow, 80);
        };
        const resizeObserver = typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(scheduleCheck);
        const pageEl = sheetRef.current?.querySelector('[data-report-page="true"]');
        if (pageEl) resizeObserver?.observe(pageEl);
        void document.fonts?.ready.then(scheduleCheck);
        scheduleCheck();

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
            resizeObserver?.disconnect();
        };
    }, [activeTab, a4FitMode, draft, forcedTightFit, previewLanguage, structuredTranslations, translatedTexts, viewMode]);

    useEffect(() => {
        saveStudioState({
            educationMonth,
            workType,
            sources,
            draft,
            translatedTexts,
            structuredTranslations,
            translationSourceText,
        });
    }, [draft, educationMonth, sources, structuredTranslations, translatedTexts, translationSourceText, workType]);

    useEffect(() => {
        if (!isPrintMode) return;
        let cancelled = false;
        const finishPrint = () => setIsPrintMode(false);
        window.addEventListener('afterprint', finishPrint, { once: true });
        const timer = window.setTimeout(() => {
            void (async () => {
                await waitForA4Fonts();
                if (cancelled) return;
                window.print();
                finishPrint();
            })();
        }, 120);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
            window.removeEventListener('afterprint', finishPrint);
        };
    }, [isPrintMode]);

    const generateDraft = () => {
        const nextDraft = buildTbmEducationDraft({
            workerRecords: sourceRecords,
            sources,
            month: educationMonth,
            workType,
            coreMessage: draft.coreMessage,
            targetCycleLabel: cycleCopy.nextCycleLabel,
            targetPeriodLabel: targetPeriod.label,
        });
        setDraft(nextDraft);
        setTranslatedTexts({});
        setStructuredTranslations({});
        setTranslationSourceText('');
        setActiveTab('package');
        setNotice(`근거 자료를 기준으로 ${cycleCopy.cadenceLabel} 5단계 교육 패키지를 다시 구성했습니다.`);
    };

    const resetStudio = () => {
        const month = getNextMonth();
        applyStudioState(createFreshStudioState(
            sourceRecords,
            month,
            DEFAULT_WORK_TYPE,
            cycleCopy.nextCycleLabel,
            targetPeriod.label,
        ));
        setNotice('교육자료 작업 내용을 초기화했습니다.');
    };

    const addManualSource = () => {
        const text = manualText.trim();
        if (!text) {
            setNotice(`붙여넣을 교육 내용이나 ${cycleCopy.nextCycleLabel} 작업계획을 입력해 주세요.`);
            return;
        }
        setSources((current) => [{
            id: `manual-${Date.now()}`,
            kind: 'manual',
            title: `직접 입력 ${current.filter((source) => source.kind === 'manual').length + 1}`,
            text,
            createdAt: new Date().toISOString(),
        }, ...current]);
        setManualText('');
        setNotice('직접 입력 내용을 자료함에 추가했습니다.');
    };

    const handleFiles = async (files: FileList | null) => {
        if (!files?.length) return;
        setIsExtracting(true);
        setNotice('');
        try {
            const extracted: TbmEvidenceSource[] = [];
            for (const file of Array.from(files).slice(0, 6)) {
                extracted.push(await extractTbmSourceFromFile(file));
            }
            setSources((current) => [...extracted, ...current]);
            setNotice(`${extracted.length}개 자료에서 글자를 추출해 자료함에 추가했습니다.`);
        } catch (error) {
            setNotice(error instanceof Error ? error.message : '자료를 읽지 못했습니다.');
        } finally {
            setIsExtracting(false);
        }
    };

    const sendToTraining = () => {
        const sourceText = currentTranslationSourceText;
        const translationsMatchCurrentDraft = !translationNeedsRefresh;
        const payload: TbmMonthlyPackagePayload = {
            draft,
            sourceText,
            translatedTexts: translationsMatchCurrentDraft ? translatedTexts : {},
            structuredTranslations: translationsMatchCurrentDraft ? structuredTranslations : {},
            translationNeedsRefresh,
            savedAt: new Date().toISOString(),
            month: draft.month,
            workType: draft.workType,
            title: draft.title,
            scopeKey: getTbmEducationScopeKey(draft.month, draft.workType),
        };
        localStorage.setItem(TBM_MONTHLY_PACKAGE_STORAGE_KEY, JSON.stringify(payload));
        localStorage.setItem('psi_tbm_package_handoff_pending_v1', '1');
        setNotice(
            translationsMatchCurrentDraft || translationLanguageCodes.length === 0
                ? '5단계 교육 원문을 QR/음성 파일럿 화면에 전달했습니다.'
                : '한국어 초안이 수정되어 기존 AI 번역은 배포용에서 제외했습니다. QR/음성 생성 단계에서 현재 원문 기준으로 다시 번역합니다.',
        );
        onOpenTraining?.();
    };

    const importExternalAiDraft = (
        nextDraft: TbmEducationDraft,
        nextTranslations: Record<string, string>,
        mode: 'generation' | 'translation' = 'generation',
        nextStructuredTranslations: EducationPosterTranslationMap = {},
    ) => {
        const draftToStore = mode === 'translation' ? draft : nextDraft;
        setDraft(draftToStore);
        setTranslatedTexts(nextTranslations);
        setStructuredTranslations(nextStructuredTranslations);
        setTranslationSourceText(buildMonthlyEducationPackageText(draftToStore));
        const translationCount = Object.keys(nextTranslations).length;
        setActiveTab(mode === 'translation' && translationCount > 0 ? 'preview' : 'package');
        setNotice(
            mode === 'translation' && translationCount > 0
                ? `수정본 기준 다국어 번역 ${translationCount}개를 갱신했습니다. 출력 확인에서 언어를 선택해 저장하세요.`
                : translationCount > 0
                ? `AI 초안과 다국어 결과 ${translationCount}개를 반영했습니다. 5단계 내용을 검수해 주세요.`
                : 'AI 초안을 반영했습니다. 5단계 내용을 검수해 주세요.',
        );
    };

    const markPackageDraftChanged = (
        nextDraft: TbmEducationDraft | ((currentDraft: TbmEducationDraft) => TbmEducationDraft),
        message: string,
    ) => {
        setDraft((currentDraft) => (
            typeof nextDraft === 'function' ? nextDraft(currentDraft) : nextDraft
        ));
        setTranslationSourceText('');
        setNotice(`${message} 기존 다국어 탭은 대조용으로 유지했습니다. 외국인 근로자 배포 전 현재 1장 기준으로 번역을 다시 생성해 주세요.`);
    };

    const buildCurrentFallbackDraft = () => buildTbmEducationDraft({
        workerRecords: sourceRecords,
        sources,
        month: educationMonth,
        workType,
        coreMessage: draft.coreMessage,
        targetCycleLabel: cycleCopy.nextCycleLabel,
        targetPeriodLabel: targetPeriod.label,
    });

    const openAiDraftStepWithCurrentSources = () => {
        const nextDraft = buildCurrentFallbackDraft();
        setDraft(nextDraft);
        setTranslationSourceText('');
        setActiveTab('ai');
        setNotice('업로드 자료와 직접 입력 내용을 기준으로 상등급 검증 목록을 먼저 갱신했습니다. AI 정밀 초안은 이 목록을 기준으로 반영됩니다.');
    };

    const restoreVideoScenes = () => {
        const fallback = buildCurrentFallbackDraft();
        markPackageDraftChanged((currentDraft) => ({ ...currentDraft, videoScenes: fallback.videoScenes }), '기본 5분 동영상 장면표를 다시 채웠습니다.');
    };

    const restoreAccidentCase = () => {
        const fallback = buildCurrentFallbackDraft();
        markPackageDraftChanged((currentDraft) => ({ ...currentDraft, accidentCases: fallback.accidentCases }), '최근 재해사례 입력칸을 다시 열었습니다.');
    };

    const addFocusPoint = () => {
        markPackageDraftChanged((currentDraft) => ({
            ...currentDraft,
            focusPoints: [...currentDraft.focusPoints, '작업 전 현장 조건과 안전조치 확인사항을 입력하세요.'],
        }), '현장 중점관리 포인트를 추가했습니다.');
    };

    const addNotice = () => {
        markPackageDraftChanged((currentDraft) => ({
            ...currentDraft,
            notices: [...currentDraft.notices, '교육 전 근로자에게 공유할 현장 공지사항을 입력하세요.'],
        }), '공지사항을 추가했습니다.');
    };

    const importActiveSafetyNotices = () => {
        const active = getActiveSafetyNotices();
        if (active.length === 0) {
            emitPsiToast({ title: '불러올 활성 현장 안전 공지가 없습니다', tone: 'info' });
            return;
        }
        const formatted = active.slice(0, 5).map(item => {
            const meta = SAFETY_NOTICE_PRIORITY_META[item.priority];
            return `[${meta.shortLabel}] ${item.title} — ${item.body}`;
        });
        let addedCount = 0;
        markPackageDraftChanged((currentDraft) => {
            const existing = new Set(currentDraft.notices.map(text => text.trim()));
            const additions = formatted.filter(line => !existing.has(line.trim()));
            addedCount = additions.length;
            return {
                ...currentDraft,
                notices: [...additions, ...currentDraft.notices],
            };
        }, '활성 현장 안전 공지를 교육자료에 불러왔습니다.');
        emitPsiToast({
            title: addedCount > 0 ? `활성 현장 공지 ${addedCount}건을 반영했습니다` : '이미 최신 현장 공지가 포함되어 있습니다',
            tone: 'success',
        });
    };

    const captureSheet = async () => {
        if (!sheetRef.current) throw new Error('내보낼 한 장 자료를 찾지 못했습니다.');
        // Use best-effort browser font loading only. The offline renderer
        // deliberately does not fetch/inline remote font assets.
        await waitForA4Fonts(1_000);
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const pageEl = sheetRef.current.querySelector('[data-report-page="true"]');
        if (!pageEl || hasA4Overflow(pageEl)) {
            throw new Error('일부 내용이 A4 영역을 벗어납니다. 문장을 줄이거나 번역을 갱신한 뒤 다시 저장해 주세요.');
        }
        // A4 export stays local: never fetch the legacy html2canvas CDN when
        // a remote font stalls, and never silently treat a fallback as verified.
        return captureReportCanvas(sheetRef.current, async (element, options) => {
            const fallback = await ensureHtml2Canvas();
            return fallback(element, options);
        }, {
            scale: masterDesign ? 300/96 : 3,
            preferOfflineRenderer: true,
            strictLocalCapture: true,
            assetTimeoutMs: 3_000,
            captureTimeoutMs: 20_000,
        });
    };

    const blockStaleTranslationExport = (): boolean => {
        if (masterDesign) {
            const root=sheetRef.current?.querySelector<HTMLElement>('[data-master-template]');
            const errors=root?inspectMasterOutput(root):['프리미엄 번역 또는 미리보기 미등록'];
            if (errors.length || masterWarnings.length) {setNotice([...errors,...masterWarnings].join(' / '));return true;}
        }
        if (isOverflowing) {
            setNotice('현재 언어의 일부 문장이 A4 영역을 벗어납니다. 문장을 줄이거나 번역을 갱신한 뒤 다시 저장해 주세요.');
            return true;
        }
        if (translationNeedsRefresh && previewLanguage !== 'ko-KR') {
            setNotice('현재 외국어 탭은 이전 번역 대조용입니다. “수정본 그대로 다국어만 갱신”을 완료한 뒤 저장하세요.');
            return true;
        }
        if (translationNeedsRefresh && previewLanguage === 'ko-KR') {
            setNotice('한국어 원문은 저장할 수 있습니다. 외국어 출력물은 다국어 갱신을 먼저 완료해야 합니다.');
        }
        return false;
    };

    const printA4 = () => {
        if (blockStaleTranslationExport()) return;
        setViewMode('single');
        setIsPrintMode(true);
    };

    const exportImage = async () => {
        if (blockStaleTranslationExport()) return;
        setIsExporting(true);
        try {
            const canvas = await captureSheet();
            const link = document.createElement('a');
            const langLabel = previewLanguage !== 'ko-KR' ? LANGUAGE_KOREAN_NAMES[normalizeLanguageCode(previewLanguage)] || '다국어' : '';
            const exportTokens = ['PSI_위험성평가교육자료', educationMonth, workType];
            if (langLabel) exportTokens.push(langLabel);
            
            link.download = buildPsiExportFileName({
                tokens: exportTokens,
                extension: 'png',
            });
            link.href = canvas.toDataURL('image/png', 1);
            link.click();
            setNotice('화면 품질을 유지한 PNG 이미지를 저장했습니다.');
        } catch (error) {
            setNotice(error instanceof Error ? error.message : 'PNG 이미지를 저장하지 못했습니다.');
        } finally {
            setIsExporting(false);
        }
    };

    const exportPdf = async () => {
        if (blockStaleTranslationExport()) return;
        setIsExporting(true);
        try {
            const canvas = await captureSheet();
            const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.96);
            if (!/^image\/jpeg$/i.test(jpeg.type)) throw new Error('이 브라우저는 로컬 PDF 이미지 변환을 지원하지 않습니다.');
            const langLabel = previewLanguage !== 'ko-KR' ? LANGUAGE_KOREAN_NAMES[normalizeLanguageCode(previewLanguage)] || '다국어' : '';
            const exportTokens = ['PSI_위험성평가교육자료', educationMonth, workType];
            if (langLabel) exportTokens.push(langLabel);
            const blob = buildEducationA4Pdf([{
                jpeg: new Uint8Array(await jpeg.arrayBuffer()),
                pixelWidth: canvas.width,
                pixelHeight: canvas.height,
                placement: getCanvasPlacementOnA4(canvas),
            }]);
            requestEducationDownload(blob, buildPsiExportFileName({
                tokens: exportTokens,
                extension: 'pdf',
            }));
            setNotice('로컬 A4 PDF 다운로드를 요청했습니다. 기기 다운로드 폴더에서 파일을 확인하세요.');
        } catch (error) {
            setNotice(error instanceof Error ? error.message : 'PDF를 저장하지 못했습니다.');
        } finally {
            setIsExporting(false);
        }
    };

    const exportPptx = async () => {
        if (blockStaleTranslationExport()) return;
        setIsExporting(true);
        try {
            const canvas = await captureSheet();
            const { default: PptxGenJS } = await import('pptxgenjs');
            const pptx = new PptxGenJS();
            pptx.defineLayout({ name: 'PSI_A4', width: 8.27, height: 11.69 });
            pptx.layout = 'PSI_A4';
            pptx.author = 'PSI';
            pptx.subject = '위험성평가 전파교육';
            pptx.title = draft.title;
            const slide = pptx.addSlide();
            slide.background = { color: 'FFFFFF' };
            slide.addImage({ data: canvas.toDataURL('image/png', 1), x: 0, y: 0, w: 8.27, h: 11.69 });
            
            const langLabel = previewLanguage !== 'ko-KR' ? LANGUAGE_KOREAN_NAMES[normalizeLanguageCode(previewLanguage)] || '다국어' : '';
            const exportTokens = ['PSI_위험성평가교육자료', educationMonth, workType];
            if (langLabel) exportTokens.push(langLabel);

            await pptx.writeFile({
                fileName: buildPsiExportFileName({
                    tokens: exportTokens,
                    extension: 'pptx',
                }),
            });
            setNotice('동일한 한 장 디자인으로 PPTX를 저장했습니다.');
        } catch (error) {
            setNotice(error instanceof Error ? error.message : 'PPTX를 저장하지 못했습니다.');
        } finally {
            setIsExporting(false);
        }
    };

    const exportLocalEducationArtifact = (format: 'json' | 'svg') => {
        try {
            const isSceneManifest = format === 'json';
            const content = isSceneManifest
                ? JSON.stringify(createEducationSceneManifest(draft), null, 2)
                : createEducationWorkflowSvg(draft);
            const blob = new Blob([content], {
                type: isSceneManifest ? 'application/json;charset=utf-8' : 'image/svg+xml;charset=utf-8',
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = buildPsiExportFileName({
                tokens: [isSceneManifest ? 'PSI_5분영상_제작장면표' : 'PSI_5단계교육_흐름도', educationMonth, workType],
                extension: format,
            });
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1500);
            setNotice(isSceneManifest
                ? '영상 제작용 장면표를 이 기기에 저장했습니다. 렌더링은 실행하지 않았습니다. 외부 제작에 사용하기 전 개인정보와 저작권을 확인하세요.'
                : '5단계 교육 흐름도 SVG를 이 기기에 저장했습니다. 교육 적용 전 관리자가 내용을 검토하세요.');
        } catch (error) {
            setNotice(error instanceof Error ? error.message : '교육 제작 파일을 저장하지 못했습니다.');
        }
    };


    const saveCurrentLocalReview = () => {
        const fingerprint = reviewDigests[previewLanguage];
        if (!fingerprint || !A4_REVIEW_CHECKS.every(check => reviewChecks[check])) {
            setReviewSaveMessage('파일·글자·안전지시 내용 3가지를 직접 확인한 후 저장해 주세요.');
            return;
        }
        if ((previewLanguage !== 'ko-KR' && translationNeedsRefresh) || isOverflowing) {
            setReviewSaveMessage('번역 갱신 또는 A4 넘침 해결 후 새 출력 파일을 다시 확인해 주세요.');
            return;
        }
        const next: A4OutputReview = {
            version: 1,
            key: currentReviewKey,
            fingerprint,
            language: previewLanguage,
            role: reviewerRole,
            checkedAt: new Date().toISOString(),
            checks: { fileOpened: true, glyphsLegible: true, safetyMeaningCompared: true },
        };
        const entries = { ...localOutputReviews, [currentReviewKey]: next };
        try {
            saveA4ReviewStore(window.localStorage, entries);
            setLocalOutputReviews(readA4ReviewStore(window.localStorage));
            setReviewSaveMessage('이 기기에 검수 확인 내용을 기록했습니다. 서버 승인이나 교육 완료 증명이 아닙니다.');
            setReviewChecks(newA4ReviewChecks());
        } catch {
            setReviewSaveMessage('이 기기의 저장공간 사용이 차단됐습니다. 검수 내용을 저장하지 못했습니다.');
        }
    };

    const clearCurrentLocalReview = () => {
        const entries = { ...localOutputReviews };
        delete entries[currentReviewKey];
        try {
            saveA4ReviewStore(window.localStorage, entries);
            setLocalOutputReviews(readA4ReviewStore(window.localStorage));
            setReviewSaveMessage('현재 언어의 기기 내 확인기록을 취소했습니다.');
        } catch {
            setReviewSaveMessage('이 기기의 저장공간 사용이 차단되어 확인기록 취소에 실패했습니다.');
        }
    };

    const exportReviewLedgerCsv = () => {
        try {
            const csv = buildA4ReviewLedgerCsv(educationMonth, workType, reviewLedgerRows);
            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
            const filename = buildPsiExportFileName({
                tokens: ['PSI_A4_기기검수현황', educationMonth, workType],
                extension: 'csv',
            });
            setPreparedReviewCsv({ blob, filename });
            try {
                requestEducationDownload(blob, filename);
                setReviewSaveMessage('이 기기의 수동 확인기록 CSV 다운로드를 요청했습니다. 파일 앱에서 실제 저장 여부를 확인하세요. 교육 이수 또는 법정 증빙이 아닙니다.');
            } catch {
                setReviewSaveMessage('CSV는 준비됐으나 브라우저가 다운로드 요청을 차단했습니다. 아래 파일 다시 다운로드를 눌러 주세요.');
            }
        } catch (error) {
            setPreparedReviewCsv(null);
            setReviewSaveMessage(error instanceof Error ? error.message : '검수 현황 파일을 준비하지 못했습니다.');
        }
    };

    const copyReviewLedgerSummary = async () => {
        try {
            if (!navigator.clipboard?.writeText) throw new Error('클립보드 복사가 지원되지 않습니다.');
            if (reviewLedgerRows.some(row => row.status === 'calculating')) {
                throw new Error('내용 확인 계산이 끝난 후 복사해 주세요.');
            }
            await navigator.clipboard.writeText(buildA4ReviewLedgerText(reviewLedgerRows));
            setReviewSaveMessage('언어별 검수 현황 문구를 복사했습니다. 수동 확인기록이며 법정 교육 증빙이 아닙니다.');
        } catch (error) {
            setReviewSaveMessage(error instanceof Error ? error.message : '복사할 수 없습니다. CSV 저장을 이용해 주세요.');
        }
    };

    const runFontPreflight = () => {
        const faces = document.fonts ? Array.from(document.fonts, face => ({ family: face.family, status: face.status })) : null;
        setFontPreflight(inspectA4FontPreflight(previewLanguage, faces, document.fonts?.status === 'loading'));
    };

    // Confirm React has rendered the exact language before each batch capture.
    // A fixed delay can silently save the previous language under the next file name.
    const waitForRenderedEducationLanguage = async (requestedLanguage: string) => {
        const deadline = Date.now() + 8_000;
        while (Date.now() < deadline) {
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            const page = sheetRef.current?.querySelector('[data-report-page="true"]');
            const poster = page?.querySelector('[data-a4-safety-poster="true"]');
            if (!isMatchingA4Language(requestedLanguage, page?.getAttribute('lang') ?? null, poster?.getAttribute('lang') ?? null)) {
                continue;
            }
            // Layout must be the new language. Font completeness is reviewed
            // separately; waiting for remote fonts here can stall every page.
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
            const finalPage = sheetRef.current?.querySelector('[data-report-page="true"]');
            const finalPoster = finalPage?.querySelector('[data-a4-safety-poster="true"]');
            if (isMatchingA4Language(requestedLanguage, finalPage?.getAttribute('lang') ?? null, finalPoster?.getAttribute('lang') ?? null)) {
                return;
            }
        }
        throw new Error(`'${TRAINING_LANGUAGE_LABELS[requestedLanguage as keyof typeof TRAINING_LANGUAGE_LABELS] || requestedLanguage}' 화면이 준비되지 않았습니다. 언어별 출력 확인을 진행한 후 다시 저장해 주세요.`);
    };

    // One local ZIP / one local PDF: prevents mobile browsers blocking 11 consecutive downloads.
    const exportLanguageBundle = async (format: 'png' | 'pdf') => {
        if (translationNeedsRefresh) {
            setNotice('수정된 한국어 원문 기준으로 다국어를 갱신한 후 묶음 파일을 생성해 주세요.');
            return;
        }
        if (isExporting) return;
        const originalLang = previewLanguage;
        const originalMode = viewMode;
        const languages = ['ko-KR', ...translationLanguageCodes.filter(lang => lang !== 'ko-KR')];
        const pngFiles: EducationZipFile[] = [];
        const pdfPages: EducationPdfPage[] = [];
        // Scope includes both the source and all translated content, so cache
        // reuse cannot cross a changed training package or work period.
        const cacheScope = JSON.stringify({ educationMonth, workType, draft, translatedTexts, structuredTranslations, languages });
        const cached = format === 'pdf' && verifiedPngCacheRef.current?.scope === cacheScope
            ? verifiedPngCacheRef.current.files
            : null;
        let prepared = 0;
        // Clear a previous failed attempt before starting a new export.
        // Otherwise the old error stays visible during retry and can be
        // mistaken for the outcome of the new request.
        setNotice('');
        setIsExporting(true);
        setPreparedBundle(null);
        setBatchProgress(`언어별 A4 검수 준비 · 0/${languages.length}`);
        try {
            for (const lang of languages) {
                setBatchProgress(`${lang} 자료 준비 중 · ${prepared}/${languages.length}`);
                if (cached) {
                    const source = cached[prepared];
                    if (!source || !(source.content instanceof Blob)) {
                        throw new Error('검수된 PNG 원본 캐시가 유효하지 않습니다.');
                    }
                    // The cached PNG remains an actual file, not a re-rendered
                    // screenshot. Safari/WebKit may lack createImageBitmap.
                    // The converter falls back to a local blob URL and releases
                    // all native image/canvas resources even if decoding fails.
                    const converted = await cachedEducationPngToPdfPage(source.content);
                    pdfPages.push(converted.page);
                    prepared++;
                    setBatchProgress(
                        `검수된 PNG 재사용 · ${prepared}/${languages.length}${converted.method === 'local-image' ? ' · 모바일 호환 방식' : ''}`,
                    );
                    continue;
                }
                setPreviewLanguage(lang);
                setViewMode('single');
                await waitForRenderedEducationLanguage(lang);
                // Allow the existing 80ms overflow observer to switch to dense A4
                // before deciding that a translated page cannot be exported.
                await new Promise<void>((resolve) => window.setTimeout(resolve, 160));
                await waitForRenderedEducationLanguage(lang);
                const canvas = await captureSheet();
                const page = sheetRef.current?.querySelector('[data-report-page="true"]');
                const poster = page?.querySelector('[data-a4-safety-poster="true"]');
                if (!isMatchingA4Language(lang, page?.getAttribute('lang') ?? null, poster?.getAttribute('lang') ?? null)) {
                    throw new Error('언어 전환 도중 화면이 바뀌었습니다. 잘못된 언어로 저장하지 않았습니다.');
                }
                if (format === 'png') {
                    const blob = await canvasToBlob(canvas, 'image/png', 1);
                    const langLabel = lang === 'ko-KR' ? '한국어' : LANGUAGE_KOREAN_NAMES[normalizeLanguageCode(lang)] || lang;
                    pngFiles.push({
                        name: buildPsiExportFileName({ tokens: ['PSI_위험성평가교육자료', educationMonth, workType, langLabel], extension: 'png' }),
                        content: blob,
                    });
                } else {
                    const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.96);
                    if (!/^image\/jpeg$/i.test(jpeg.type)) throw new Error('이 브라우저는 로컬 PDF 이미지 변환을 지원하지 않습니다.');
                    pdfPages.push({
                        jpeg: new Uint8Array(await jpeg.arrayBuffer()),
                        pixelWidth: canvas.width,
                        pixelHeight: canvas.height,
                        placement: getCanvasPlacementOnA4(canvas),
                    });
                }
                // Release the high-resolution raster promptly between pages.
                canvas.width = 0;
                canvas.height = 0;
                prepared += 1;
                setBatchProgress(`언어별 A4 확인 완료 · ${prepared}/${languages.length}`);
                // Yield to the UI; do not hold the phone unresponsive while rendering successive pages.
                await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
            }
            if (format === 'png') {
                verifiedPngCacheRef.current = { scope: cacheScope, files: pngFiles };
            }
            const filename = buildPsiExportFileName({
                tokens: ['PSI_위험성평가교육자료', educationMonth, workType, '다국어_' + languages.length + '개언어'],
                extension: format === 'png' ? 'zip' : 'pdf',
            });
            const blob = format === 'png'
                ? await buildEducationPngZip(pngFiles)
                : buildEducationA4Pdf(pdfPages);
            setPreparedBundle({ blob, filename });
            // Mobile browsers may reject a scripted download after async render.
            // Keep a second, explicitly user-initiated click available below.
            try {
                requestEducationDownload(blob, filename);
                setNotice(`${languages.length}개 언어의 묶음 다운로드를 요청했습니다. 기기 파일 앱의 다운로드 폴더에서 실제 파일을 확인해 주세요. 출력물은 기기 글꼴로 만들어졌으므로 외국어 문자·줄바꿈을 육안으로 확인하세요. 파일이 보이지 않으면 아래 '파일 다시 다운로드' 버튼을 누르세요.`);
            } catch {
                setNotice(`${languages.length}개 언어 파일은 준비됐지만 다운로드 요청이 차단됐습니다. 아래 '파일 다시 다운로드' 버튼을 눌러 주세요.`);
            }
        } catch (error) {
            const message = error instanceof Error ? error.message : '알 수 없는 생성 오류';
            setNotice(`${prepared}/${languages.length}개 언어 처리 후 중단했습니다. 묶음 다운로드는 요청하지 않았습니다. ${message} 필요한 언어를 개별 저장하거나 내용을 줄인 후 다시 시도해 주세요.`);
        } finally {
            setPreviewLanguage(originalLang);
            setViewMode(originalMode);
            setBatchProgress('');
            setIsExporting(false);
        }
    };

    const exportAllImages = async () => exportLanguageBundle('png');
    const exportAllPdfs = async () => exportLanguageBundle('pdf');

    return (
        <div
            data-psi-screen="a4-education-studio"
            data-embedded-in-hub={embeddedInHub ? 'true' : undefined}
            className="psi-page space-y-4 pb-16"
        >
            {!embeddedInHub && (
            <section className="psi-enterprise-hero no-print">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-100">Evidence-based Risk Assessment Studio</p>
                <h2 className="mt-2 text-2xl font-black sm:text-3xl">위험성평가 교육자료 스튜디오</h2>
                <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-blue-50">
                    현장 기록과 첨부자료를 근거로 5단계 전파교육 초안을 만들고, 선택한 AI의 정밀 분석 결과를 한 장짜리 위험성평가 교육자료와 필요 언어별 번역본으로 정리합니다.
                </p>
                <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
                    <span className="rounded-full bg-white/15 px-3 py-2">ChatGPT · Claude · Gemini</span>
                    <span className="rounded-full bg-white/15 px-3 py-2">로컬 무료 초안</span>
                    <span className="rounded-full bg-white/15 px-3 py-2">출처 표시</span>
                    <span className="rounded-full bg-white/15 px-3 py-2">PNG · PDF · PPTX</span>
                </div>
            </section>
            )}

            {/* 공통 설정 영역 (교육자료 보관 월 및 공종 선택) */}
            <section className="psi-enterprise-panel grid gap-4 p-5 lg:grid-cols-3 no-print">
                <label className="text-sm font-black text-slate-800 dark:text-slate-100">
                    {cycle.cadence === 'monthly' ? '교육 대상월' : '교육자료 보관 월'}
                    <input type="month" value={educationMonth} disabled={isExporting} onInput={(event) => switchStudioScope(event.currentTarget.value, workType)} className="mt-2 w-full rounded-xl border px-3 py-3 bg-white dark:bg-slate-900" />
                    {cycle.cadence !== 'monthly' && (
                        <span className="mt-2 block text-[11px] font-semibold leading-5 text-slate-500 dark:text-slate-400">
                            실제 교육 적용 구간: {targetPeriod.label} · {cycleCopy.frequencyLabel}
                        </span>
                    )}
                </label>
                <label className="text-sm font-black text-slate-800 dark:text-slate-100">
                    대상 공종
                    <select value={workType} disabled={isExporting} onChange={(event) => switchStudioScope(educationMonth, event.target.value)} className="mt-2 w-full rounded-xl border px-3 py-3 bg-white dark:bg-slate-900">
                        {workTypes.map((item) => <option key={item}>{item}</option>)}
                    </select>
                </label>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10 flex flex-col justify-center">
                    <p className="text-xs font-black text-emerald-800 dark:text-emerald-200">무료 사용량 보호</p>
                    <p className="mt-1 text-xl font-black text-emerald-900 dark:text-emerald-100">약 {estimatedTokens.toLocaleString()} 토큰</p>
                    <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">현재 근거자료를 AI에 보낼 경우의 예상량입니다.</p>
                </div>
            </section>

            <nav className="psi-segmented-nav grid grid-cols-2 gap-2 sm:grid-cols-5 no-print" aria-label="교육자료 제작 단계" aria-describedby="psi-studio-stage-status">
                {STUDIO_STEPS.map(([id, label]) => (
                    <button
                        key={id}
                        type="button"
                        disabled={isExporting}
                        onClick={() => setActiveTab(id)}
                        aria-current={activeTab === id ? 'step' : undefined}
                        className={`min-h-11 rounded-xl px-3 py-2 text-xs font-black transition-colors sm:text-sm ${
                            activeTab === id
                                ? 'bg-blue-700 text-white shadow-md'
                                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                    >
                        {label}
                    </button>
                ))}
            </nav>
            <p id="psi-studio-stage-status" data-psi-studio-progress="true" role="status" aria-live="polite" className="no-print text-xs font-semibold leading-5">
                현재 {STUDIO_STEPS.findIndex(([id]) => id === activeTab) + 1}/5단계 · {STUDIO_STEPS.find(([id]) => id === activeTab)?.[1].replace(/^\d+\.\s*/, '')} · 위 단계 버튼으로 필요한 작업을 바로 선택할 수 있습니다.
            </p>

            {linkedAccidentNotice && (
                <section
                    data-linked-accident-banner="true"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-300 bg-teal-50 px-4 py-3 text-teal-950 shadow-sm dark:border-teal-500/40 dark:bg-teal-950/60 dark:text-teal-100 no-print"
                >
                    <p className="text-xs font-extrabold sm:text-sm">
                        사고 빅데이터 연계 반영 완료 · [{linkedAccidentNotice.workType}] {linkedAccidentNotice.sourceLabel} ({linkedAccidentNotice.caseCount}건)이 자료와 초안에 자동 입력되었습니다.
                    </p>
                    <button
                        type="button"
                        onClick={() => setLinkedAccidentNotice(null)}
                        className="min-h-[34px] rounded-xl border border-teal-400/60 bg-white/80 px-3 text-xs font-extrabold text-teal-900 hover:bg-white dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-100"
                    >
                        안내 닫기
                    </button>
                </section>
            )}

            {v22FeedbackNotice && (
                <section
                    data-v22-feedback-banner="true"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-300 bg-indigo-50 px-4 py-3 text-indigo-950 shadow-sm dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-100 no-print"
                >
                    <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs font-extrabold sm:text-sm">
                            PSI-RA-02 회신 환류 도착 (익명 요약 · 성명/서명 제외) · 의견 {v22FeedbackNotice.opinionCount}건 · 조치 {v22FeedbackNotice.actionCount}건 · 모국어 전달 {v22FeedbackNotice.nativeReplyCount}건
                        </p>
                        <p className="truncate text-[11px] font-semibold opacity-90">
                            {v22FeedbackNotice.coreMessageSnippet}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                markPackageDraftChanged(
                                    (currentDraft) => {
                                        const existing = currentDraft.coreMessage.trim();
                                        const nextMessage = existing.includes(v22FeedbackNotice.coreMessageSnippet)
                                            ? existing
                                            : existing
                                            ? `${existing}\n${v22FeedbackNotice.coreMessageSnippet}`
                                            : v22FeedbackNotice.coreMessageSnippet;
                                        return { ...currentDraft, coreMessage: nextMessage };
                                    },
                                    '이전 회차 익명 조치·회신 요약을 핵심 안전 메시지에 반영했습니다.',
                                );
                                setActiveTab('editor');
                            }}
                            className="min-h-[34px] rounded-xl bg-indigo-600 px-3 text-xs font-extrabold text-white hover:bg-indigo-700"
                        >
                            핵심 메시지에 조치 회신 반영
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                clearV22EducationFeedback();
                                setV22FeedbackNotice(null);
                            }}
                            className="min-h-[34px] rounded-xl border border-indigo-300 bg-white/80 px-3 text-xs font-extrabold text-indigo-900 hover:bg-white dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-100"
                        >
                            닫기
                        </button>
                    </div>
                </section>
            )}

            {notice && (
                <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200 no-print">
                    {notice}
                </p>
            )}

            {activeTab === 'sources' && (
                <div className="space-y-4 no-print">
                    <section className="grid gap-4 lg:grid-cols-2">
                        <label className="flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50 p-5 text-center transition hover:border-blue-500 dark:border-blue-500/50 dark:bg-blue-500/10">
                            <span className="text-base font-black text-blue-800 dark:text-blue-200">{isExtracting ? '자료에서 글자를 읽는 중...' : 'PDF · PPTX · TXT 자료 추가'}</span>
                            <span className="mt-2 text-xs font-semibold leading-5 text-blue-600 dark:text-blue-300">최대 6개 파일을 한 번에 추가합니다. 스캔 PDF는 아래 직접 입력을 이용해 주세요.</span>
                            <input type="file" multiple accept=".pdf,.pptx,.txt,.md" className="sr-only" disabled={isExtracting} onChange={(event) => void handleFiles(event.target.files)} />
                        </label>
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                            <label className="text-sm font-black text-slate-800 dark:text-slate-100">
                                {cycleCopy.nextCycleLabel} 작업계획 · 교육 원문 직접 입력
                                <textarea
                                    value={manualText}
                                    onChange={(event) => setManualText(event.target.value)}
                                    rows={5}
                                    placeholder="예: 7월 철골 설치 작업, 고소작업대 사용, 개구부 주변 작업이 예정되어 추락 방지조치를 중점 교육한다."
                                    className="mt-2 w-full rounded-xl border p-3 text-sm font-semibold"
                                />
                            </label>
                            <button type="button" onClick={addManualSource} className="mt-3 min-h-11 w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-black text-white dark:bg-slate-100 dark:text-slate-900">
                                자료함에 추가
                            </button>
                        </div>
                    </section>

                    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h3 className="text-lg font-black">근거 자료함</h3>
                                <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">각 위험 항목에는 선택에 사용된 출처가 함께 표시됩니다.</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={resetStudio} className="min-h-11 rounded-xl border border-slate-300 px-4 py-3 text-xs font-black text-slate-600 dark:border-slate-600 dark:text-slate-300">
                                    작업 초기화
                                </button>
                                <button type="button" onClick={generateDraft} className="psi-button-secondary">
                                    AI 없이 기본 초안
                                </button>
                                <button type="button" onClick={openAiDraftStepWithCurrentSources} className="psi-button-primary">
                                    AI 정밀 초안 만들기
                                </button>
                            </div>
                        </div>
                        <div className="mt-4 grid gap-3 md:grid-cols-2">
                            {allSources.map((source) => (
                                <article key={source.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/70">
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <span className="text-[10px] font-black uppercase tracking-wide text-blue-700 dark:text-blue-300">
                                                {source.kind === 'field-record' ? '현장 기록' : source.kind === 'manual' ? '직접 입력' : '업로드 자료'}
                                            </span>
                                            <h4 className="mt-1 text-sm font-black">{source.title}</h4>
                                        </div>
                                        {source.kind !== 'field-record' && (
                                            <button type="button" onClick={() => setSources((current) => current.filter((item) => item.id !== source.id))} className="text-xs font-bold text-rose-600 dark:text-rose-300">
                                                삭제
                                            </button>
                                        )}
                                    </div>
                                    <p className="mt-3 line-clamp-3 text-xs font-medium leading-5 text-slate-600 dark:text-slate-300">{source.text}</p>
                                </article>
                            ))}
                            {!allSources.length && (
                                <p className="rounded-xl bg-slate-50 p-6 text-center text-sm font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300 md:col-span-2">
                                    아직 자료가 없습니다. 자료를 추가하지 않아도 기본 안전교육 보기글로 초안을 만들 수 있습니다.
                                </p>
                            )}
                        </div>
                    </section>
                </div>
            )}

            {activeTab === 'ai' && (
                <ExternalAiHandoffPanel
                    sources={allSources}
                    month={educationMonth}
                    workType={workType}
                    draft={draft}
                    targetCycleLabel={cycleCopy.nextCycleLabel}
                    targetPeriodLabel={targetPeriod.label}
                    translationNeedsRefresh={translationNeedsRefresh}
                    onImport={importExternalAiDraft}
                    onUseLocalDraft={generateDraft}
                    onNotice={setNotice}
                />
            )}

            {activeTab === 'package' && (
                <div className="space-y-4 no-print">
                    <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 dark:border-blue-500/30 dark:bg-blue-500/10">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h3 className="text-lg font-black text-blue-950 dark:text-blue-100">위험성평가 5단계 교육 흐름</h3>
                                <p className="mt-1 text-xs font-semibold leading-5 text-blue-700 dark:text-blue-300">공통 이해에서 현장 행동으로 이어지도록 영상 → 사례 → 상등급 → 중점관리 → 공지 순서로 진행하고, 마지막에 이해 확인과 작업중지 약속을 남깁니다.</p>
                            </div>
                            <span className={`rounded-full px-3 py-2 text-xs font-black ${videoDuration === 300 ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>
                                영상 {Math.floor(videoDuration / 60)}분 {videoDuration % 60}초 {videoDuration === 300 ? '완료' : '조정 필요'}
                            </span>
                        </div>
                    </section>

                    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h3 className="text-lg font-black">1. 교육 전 5분 핵심 동영상 구성</h3>
                                <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">맞지 않는 AI 장면은 제외하세요. 출력지는 남은 핵심 장면 또는 원페이지 교육 중심으로 자동 재배치됩니다.</p>
                            </div>
                            {draft.videoScenes.length === 0 && (
                                <button type="button" onClick={restoreVideoScenes} className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-black text-blue-800 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200">
                                    기본 장면 다시 채우기
                                </button>
                            )}
                        </div>
                        <div className="mt-4 space-y-3">
                            {draft.videoScenes.map((scene, index) => (
                                <article key={scene.id} className="grid gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-800 md:grid-cols-[90px_1fr_1fr]">
                                    <div className="flex items-center justify-between gap-3 md:col-span-3">
                                        <span className="rounded-full bg-blue-100 px-3 py-1 text-[11px] font-black text-blue-800 dark:bg-blue-500/20 dark:text-blue-200">장면 {index + 1}</span>
                                        <button
                                            type="button"
                                            onClick={() => markPackageDraftChanged((currentDraft) => ({
                                                ...currentDraft,
                                                videoScenes: currentDraft.videoScenes.filter((item) => item.id !== scene.id),
                                            }), '선택한 동영상 장면을 교육자료에서 제외했습니다.')}
                                            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-black text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300"
                                        >
                                            이 장면 제외
                                        </button>
                                    </div>
                                    <label className="text-xs font-black">장면 {index + 1} 시간
                                        <input type="number" min={5} value={scene.seconds} onChange={(event) => setDraft({ ...draft, videoScenes: draft.videoScenes.map((item) => item.id === scene.id ? { ...item, seconds: Number(event.target.value) } : item) })} className="mt-2 w-full rounded-lg border px-2 py-2" />
                                    </label>
                                    <label className="text-xs font-black">제목 · 내레이션
                                        <input value={scene.title} onChange={(event) => setDraft({ ...draft, videoScenes: draft.videoScenes.map((item) => item.id === scene.id ? { ...item, title: event.target.value } : item) })} className="mt-2 w-full rounded-lg border px-3 py-2" />
                                        <textarea value={scene.narration} onChange={(event) => setDraft({ ...draft, videoScenes: draft.videoScenes.map((item) => item.id === scene.id ? { ...item, narration: event.target.value } : item) })} rows={3} className="mt-2 w-full rounded-lg border p-3 text-xs font-semibold" />
                                    </label>
                                    <label className="text-xs font-black">화면 구성 지시
                                        <textarea value={scene.visualGuide} onChange={(event) => setDraft({ ...draft, videoScenes: draft.videoScenes.map((item) => item.id === scene.id ? { ...item, visualGuide: event.target.value } : item) })} rows={5} className="mt-2 w-full rounded-lg border p-3 text-xs font-semibold" />
                                    </label>
                                </article>
                            ))}
                            {draft.videoScenes.length === 0 && (
                                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm font-bold text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    동영상 장면표가 제외되었습니다. A4 자료에는 원페이지 교육 중심 문구로 자동 대체됩니다.
                                </div>
                            )}
                        </div>
                    </section>

                    <EducationPreview30 draft={draft} />
                    {isDeveloperExperience && <LayaOfflineBenchmarkPanel />}
                    {isDeveloperExperience && <LayaExtendedReviewPanel />}

                    <section className="rounded-2xl border border-indigo-200 bg-indigo-50/80 p-5 dark:border-indigo-500/30 dark:bg-indigo-500/10" aria-label="오프라인 교육 제작 패키지">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h3 className="text-lg font-black text-indigo-950 dark:text-indigo-100">오프라인 교육 제작 패키지</h3>
                                <p className="mt-1 max-w-3xl text-xs font-semibold leading-5 text-indigo-800 dark:text-indigo-200">
                                    현재 검수한 내용을 5분 영상 장면표(JSON) 또는 독립형 5단계 흐름도(SVG)로 저장합니다. 서버 전송·유료 API·자동 영상 렌더링 없이 기기에서만 파일을 만듭니다.
                                </p>
                            </div>
                            <span className="rounded-full bg-indigo-100 px-3 py-1.5 text-[11px] font-black text-indigo-900 dark:bg-indigo-900 dark:text-indigo-100">개발단계 · 로컬 내보내기</span>
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                            <button type="button" onClick={() => exportLocalEducationArtifact('json')}
                                disabled={videoDuration !== 300}
                                className="min-h-11 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50">
                                5분 영상 장면표 저장 (JSON)
                            </button>
                            <button type="button" onClick={() => exportLocalEducationArtifact('svg')}
                                className="min-h-11 rounded-xl border border-indigo-300 bg-white px-4 py-2 text-sm font-black text-indigo-800 hover:bg-indigo-100 dark:bg-slate-900 dark:text-indigo-200">
                                5단계 교육 흐름도 저장 (SVG)
                            </button>
                        </div>
                        <p className="mt-3 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">
                            장면표는 총 300초이며 각 장면의 시간·내레이션·화면 지시를 입력해야 합니다. 다운로드 자료를 외부 제작 도구에 업로드하기 전 이름·사진·사고사례 등 개인정보, 음원·영상 저작권 및 안전조치 정확성을 담당자가 확인하세요.
                        </p>
                    </section>

                    <section className="grid gap-4 lg:grid-cols-2">
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h3 className="text-lg font-black">2. 최근 재해사례와 현장 연관성</h3>
                                    <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">출처가 불명확하거나 현장과 맞지 않는 사례는 제외하고 현장 기록 기반 교육으로 대체합니다.</p>
                                </div>
                                {draft.accidentCases.length === 0 ? (
                                    <button type="button" onClick={restoreAccidentCase} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-black text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                                        사례 다시 추가
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => markPackageDraftChanged((currentDraft) => ({ ...currentDraft, accidentCases: [] }), '최근 재해사례를 교육자료에서 제외했습니다.')}
                                        className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-black text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300"
                                    >
                                        이 사례 제외
                                    </button>
                                )}
                            </div>
                            {draft.accidentCases.slice(0, 1).map((item) => (
                                <div key={item.id} className="mt-4 grid gap-3">
                                    <input value={item.title} onChange={(event) => setDraft({ ...draft, accidentCases: [{ ...item, title: event.target.value }] })} aria-label="최근 재해사례 제목" placeholder="사례 제목" className="rounded-xl border px-3 py-3 font-bold" />
                                    <div className="grid grid-cols-2 gap-2">
                                        <input type="date" value={item.occurredAt} onChange={(event) => setDraft({ ...draft, accidentCases: [{ ...item, occurredAt: event.target.value }] })} aria-label="사고 발생일" className="rounded-xl border px-3 py-3 text-sm" />
                                        <input value={item.source} onChange={(event) => setDraft({ ...draft, accidentCases: [{ ...item, source: event.target.value }] })} aria-label="최근 재해사례 출처" placeholder="출처" className="rounded-xl border px-3 py-3 text-sm" />
                                    </div>
                                    <textarea value={item.summary} onChange={(event) => setDraft({ ...draft, accidentCases: [{ ...item, summary: event.target.value }] })} rows={3} aria-label="최근 재해사례 요약" placeholder="사례 요약" className="rounded-xl border p-3 text-sm" />
                                    <textarea value={item.siteRelevance} onChange={(event) => setDraft({ ...draft, accidentCases: [{ ...item, siteRelevance: event.target.value }] })} rows={2} aria-label="최근 재해사례 현장 연관성" placeholder="우리 현장과 밀접한 이유" className="rounded-xl border p-3 text-sm" />
                                    <textarea value={item.lesson} onChange={(event) => setDraft({ ...draft, accidentCases: [{ ...item, lesson: event.target.value }] })} rows={2} aria-label="최근 재해사례 핵심 교훈" placeholder="반드시 실천할 교훈" className="rounded-xl border p-3 text-sm" />
                                    {(!item.occurredAt || !item.source || item.source === '관리자 확인 필요') && <p className="text-xs font-black text-amber-700 dark:text-amber-300">발생일과 공식 출처를 확인하기 전에는 실제 사례로 확정 표시하지 않습니다.</p>}
                                </div>
                            ))}
                            {draft.accidentCases.length === 0 && (
                                <div className="mt-4 rounded-xl border border-dashed border-amber-300 bg-amber-50 p-5 text-sm font-bold leading-6 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                                    재해사례가 제외되었습니다. A4 자료에는 부정확한 사례 대신 “현장 기록 기반 위험공유” 카드가 표시됩니다.
                                </div>
                            )}
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                            <h3 className="text-lg font-black">3. {cycleCopy.nextCycleLabel} 상등급 위험 공유</h3>
                            <p className="mt-1 text-xs font-semibold text-slate-500">{cycleCopy.nextCycleLabel} 위험성평가 회의자료(PPT/PDF/문서)에서 상등급으로 지정된 항목만 표시합니다. 나머지 위험은 현장 중점관리 포인트에서 다룹니다.</p>
                            <div className="mt-4 space-y-3">
                                {highGradeDraftRisks.map((item) => (
                                    <article key={item.id} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
                                        <div className="flex items-center justify-between gap-2">
                                            <input
                                                value={item.risk}
                                                onChange={(event) => setDraft({ ...draft, risks: draft.risks.map((risk) => risk.id === item.id ? { ...risk, risk: event.target.value } : risk) })}
                                                placeholder="위험 요인"
                                                className="text-sm font-bold border-b border-transparent hover:border-slate-300 focus:border-blue-500 bg-transparent px-1 py-0.5 focus:bg-white dark:focus:bg-slate-900 rounded w-[60%]"
                                            />
                                            <div className="flex items-center gap-3">
                                                <label className="flex items-center gap-1.5 text-xs font-black text-rose-700 dark:text-rose-300 cursor-pointer">
                                                    <input type="checkbox" checked={item.managerConfirmed} onChange={(event) => setDraft({ ...draft, risks: draft.risks.map((risk) => risk.id === item.id ? { ...risk, managerConfirmed: event.target.checked } : risk) })} />
                                                    상등급 확인
                                                </label>
                                                <button
                                                    type="button"
                                                    onClick={() => markPackageDraftChanged((currentDraft) => ({
                                                        ...currentDraft,
                                                        risks: currentDraft.risks.filter((risk) => risk.id !== item.id),
                                                    }), `${item.risk || '위험요인'} 항목을 교육자료에서 제외했습니다.`)}
                                                    className="text-xs font-bold text-rose-600 hover:text-rose-800 dark:text-rose-400 dark:hover:text-rose-300"
                                                >
                                                    제외
                                                </button>
                                            </div>
                                        </div>
                                        <input
                                            value={item.owner}
                                            onChange={(event) => setDraft({ ...draft, risks: draft.risks.map((risk) => risk.id === item.id ? { ...risk, owner: event.target.value } : risk) })}
                                            aria-label={`${item.risk} 위험 담당자`}
                                            placeholder="담당자 지정"
                                            className="mt-2 w-full rounded-lg border px-3 py-1.5 text-xs bg-white dark:bg-slate-900"
                                        />
                                        <textarea
                                            value={item.action}
                                            onChange={(event) => setDraft({ ...draft, risks: draft.risks.map((risk) => risk.id === item.id ? { ...risk, action: event.target.value } : risk) })}
                                            placeholder="핵심 안전조치 내용"
                                            rows={2}
                                            className="mt-2 w-full rounded-lg border p-2 text-xs font-semibold bg-white dark:bg-slate-900 resize-none"
                                        />
                                    </article>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => {
                                        const newRisk = {
                                            id: `custom-risk-${Date.now()}`,
                                            risk: '상등급 위험 요인',
                                            action: '상등급으로 확인된 위험의 작업 전 핵심 안전조치를 작성하십시오.',
                                            evidenceLabels: ['관리자 상등급 수동 확인'],
                                            score: 0,
                                            owner: '담당자 지정 필요',
                                            managerConfirmed: true,
                                        };
                                        markPackageDraftChanged((currentDraft) => ({
                                            ...currentDraft,
                                            risks: [...currentDraft.risks, newRisk],
                                        }), '새 위험요인을 추가했습니다.');
                                    }}
                                    className="min-h-10 w-full rounded-xl border border-dashed border-slate-300 hover:border-slate-400 text-xs font-black text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                    + 상등급 위험 수동 추가
                                </button>
                                {highGradeDraftRisks.length === 0 && (
                                    <div className="rounded-xl border border-dashed border-rose-200 bg-rose-50 p-4 text-center text-xs font-bold leading-5 text-rose-700">
                                        현재 회의자료에서 상등급으로 지정된 위험공유 항목이 없습니다. 임의 추천은 자동으로 넣지 않습니다.
                                    </div>
                                )}
                                {hiddenNonHighGradeRiskCount > 0 && (
                                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold leading-5 text-slate-600">
                                        상등급 근거가 없는 기존 추천 위험 {hiddenNonHighGradeRiskCount}건은 출력과 다국어 원문에서 자동 제외했습니다.
                                    </div>
                                )}
                            </div>
                        </div>
                    </section>

                    <section className="grid gap-4 lg:grid-cols-2">
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                            <div className="flex items-center justify-between gap-3">
                                <h3 className="text-lg font-black">4. 현장 중점관리 포인트</h3>
                                <button type="button" onClick={addFocusPoint} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                                    포인트 추가
                                </button>
                            </div>
                            <div className="mt-3 space-y-2">
                                {draft.focusPoints.map((item, index) => (
                                    <div key={index} className="grid gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 sm:grid-cols-[1fr_auto]">
                                        <textarea value={item} onChange={(event) => setDraft({ ...draft, focusPoints: updateAt(draft.focusPoints, index, event.target.value) })} rows={2} aria-label={`현장 중점관리 포인트 ${index + 1}`} className="w-full rounded-xl border p-3 text-sm" />
                                        <button
                                            type="button"
                                            onClick={() => markPackageDraftChanged((currentDraft) => ({
                                                ...currentDraft,
                                                focusPoints: removeAt(currentDraft.focusPoints, index),
                                            }), `현장 중점관리 포인트 ${index + 1}번을 제외했습니다.`)}
                                            className="min-h-10 rounded-xl border border-rose-200 bg-white px-3 text-xs font-black text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300"
                                        >
                                            제외
                                        </button>
                                    </div>
                                ))}
                                {draft.focusPoints.length === 0 && (
                                    <p className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50 p-4 text-sm font-bold leading-6 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
                                        중점관리 포인트가 제외되었습니다. A4 자료에는 작업 전 변경사항 확인 등 공통 안전 포인트가 자동 배치됩니다.
                                    </p>
                                )}
                            </div>
                        </div>
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-lg font-black">5. 공지사항</h3>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <button type="button" onClick={importActiveSafetyNotices} className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                                        📢 활성 현장 공지 불러오기
                                    </button>
                                    <button type="button" onClick={addNotice} className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-black text-violet-800 hover:bg-violet-100 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-200">
                                        공지 추가
                                    </button>
                                </div>
                            </div>
                            <div className="mt-3 space-y-2">
                                {draft.notices.map((item, index) => (
                                    <div key={index} className="grid gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800 sm:grid-cols-[1fr_auto]">
                                        <textarea value={item} onChange={(event) => setDraft({ ...draft, notices: updateAt(draft.notices, index, event.target.value) })} rows={2} aria-label={`공지사항 ${index + 1}`} className="w-full rounded-xl border p-3 text-sm" />
                                        <button
                                            type="button"
                                            onClick={() => markPackageDraftChanged((currentDraft) => ({
                                                ...currentDraft,
                                                notices: removeAt(currentDraft.notices, index),
                                            }), `공지사항 ${index + 1}번을 제외했습니다.`)}
                                            className="min-h-10 rounded-xl border border-rose-200 bg-white px-3 text-xs font-black text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300"
                                        >
                                            제외
                                        </button>
                                    </div>
                                ))}
                                {draft.notices.length === 0 && (
                                    <p className="rounded-xl border border-dashed border-violet-300 bg-violet-50 p-4 text-sm font-bold leading-6 text-violet-900 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-100">
                                        공지사항이 제외되었습니다. A4 자료에는 “별도 공지 없음, 현장 변경사항 최종 확인” 문구가 간결하게 표시됩니다.
                                    </p>
                                )}
                            </div>
                        </div>
                    </section>

                    <section className="rounded-2xl border border-orange-200 bg-orange-50 p-5 dark:border-orange-500/30 dark:bg-orange-500/10">
                        <h3 className="text-lg font-black text-orange-950 dark:text-orange-100">교육 마무리: 이해 확인과 행동 약속</h3>
                        <textarea value={draft.closingCommitment} onChange={(event) => setDraft({ ...draft, closingCommitment: event.target.value })} rows={2} aria-label="교육 마무리 행동 약속" className="mt-3 w-full rounded-xl border p-3 text-sm font-bold" />
                        <div className={`mt-4 grid gap-2 ${isDeveloperExperience ? 'sm:grid-cols-2' : ''}`}>
                            <button type="button" onClick={() => setActiveTab('editor')} className="min-h-12 rounded-xl bg-blue-700 px-5 py-3 text-sm font-black text-white">한 장 자료 편집</button>
                            {isDeveloperExperience && (
                                <button type="button" onClick={sendToTraining} className="min-h-12 rounded-xl bg-violet-700 px-5 py-3 text-sm font-black text-white">QR/음성 파일럿으로 보내기</button>
                            )}
                        </div>
                    </section>
                </div>
            )}

            {activeTab === 'editor' && (
                <div className="space-y-4 no-print">
                    <section className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900 lg:grid-cols-2">
                        <label className="text-sm font-black">교육자료 제목<input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} className="mt-2 w-full rounded-xl border px-3 py-3" /></label>
                        <label className="text-sm font-black">교육 시작 안내<input value={draft.opening} onChange={(event) => setDraft({ ...draft, opening: event.target.value })} className="mt-2 w-full rounded-xl border px-3 py-3" /></label>
                        <label className="text-sm font-black lg:col-span-2">
                            핵심 전달 문구
                            <textarea value={draft.coreMessage} onChange={(event) => setDraft({ ...draft, coreMessage: event.target.value })} rows={3} className="mt-2 w-full rounded-xl border p-3" />
                        </label>
                        <div className="lg:col-span-2">
                            <p className="text-xs font-black text-slate-500 dark:text-slate-400">보기글 선택</p>
                            <div className="mt-2 grid gap-2 md:grid-cols-3">
                                {MESSAGE_TEMPLATES.map((template) => (
                                    <button key={template} type="button" onClick={() => setDraft({ ...draft, coreMessage: template })} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-left text-xs font-bold leading-5 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800">
                                        {template}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </section>

                    <section className="space-y-3">
                        {draft.risks.map((item, index) => (
                            <article key={item.id} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900 md:grid-cols-[0.7fr_1.3fr]">
                                <label className="text-sm font-black">주요 위험 {index + 1}<input value={item.risk} onChange={(event) => setDraft({ ...draft, risks: draft.risks.map((risk) => risk.id === item.id ? { ...risk, risk: event.target.value } : risk) })} className="mt-2 w-full rounded-xl border px-3 py-3" /></label>
                                <label className="text-sm font-black">핵심 안전조치<textarea value={item.action} onChange={(event) => setDraft({ ...draft, risks: draft.risks.map((risk) => risk.id === item.id ? { ...risk, action: event.target.value } : risk) })} rows={2} className="mt-2 w-full rounded-xl border p-3" /></label>
                                <p className="text-xs font-bold text-slate-500 dark:text-slate-400 md:col-span-2">선정 근거: {item.evidenceLabels.join(' · ')}</p>
                            </article>
                        ))}
                    </section>

                    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
                        <div className="flex items-center justify-between gap-3">
                            <h3 className="text-lg font-black">현장 실천 확인</h3>
                            <button type="button" onClick={() => setDraft({ ...draft, checklist: CHECKLIST_TEMPLATES })} className="text-xs font-black text-blue-700 dark:text-blue-300">보기글 적용</button>
                        </div>
                        <div className="mt-3 grid gap-2 md:grid-cols-2">
                            {draft.checklist.map((item, index) => (
                                <input key={index} value={item} onChange={(event) => setDraft({ ...draft, checklist: updateAt(draft.checklist, index, event.target.value) })} className="rounded-xl border px-3 py-3 text-sm font-semibold" />
                            ))}
                        </div>
                    </section>
                    <button type="button" onClick={() => setActiveTab('preview')} className="min-h-12 w-full rounded-xl bg-blue-700 px-5 py-4 text-sm font-black text-white">
                        완성된 한 장 확인
                    </button>
                </div>
            )}

            {(activeTab === 'preview' || activeTab === 'editor') && (
                <section className={activeTab === 'editor' ? 'hidden' : ''}>
                    <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-bold no-print ${
                        a4FitMode === 'dense'
                            ? 'border-orange-300 bg-orange-50 text-orange-950 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-100'
                            : a4FitMode === 'compact'
                                ? 'border-blue-300 bg-blue-50 text-blue-950 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-100'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100'
                    }`}>
                        <span>{a4FitInfo.label}</span>
                        <span className="text-xs font-semibold opacity-80">{a4FitInfo.detail}</span>
                        <span className="rounded-full bg-white/70 px-3 py-1 text-[11px] font-black dark:bg-slate-950/40">
                            {isOverflowing ? 'A4 넘침 · 저장 차단' : '출력 1장 확인'}
                        </span>
                    </div>

                    <MultilingualEducationAuditPanel
                        audit={languageAudit}
                        onRegenerate={() => { if (!isExporting) setActiveTab('ai'); }}
                        onInspect={(item) => {
                            if (isExporting) return;
                            if (item.status === 'missing') {
                                setActiveTab('ai');
                                setNotice(item.label + ' 번역이 없습니다. 한국어 원문으로 번역을 준비해 주세요.');
                                return;
                            }
                            setPreviewLanguage(item.code);
                            setViewMode(item.code === 'ko-KR' ? 'single' : 'split');
                            if (item.issues.length > 0) setNotice(item.issues.join(' '));
                        }}
                    />

                    {/* 언어 선택 탭 */}
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-100 dark:bg-slate-800 p-4 rounded-2xl mb-4 no-print">
                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => setPreviewLanguage('ko-KR')}
                                disabled={isExporting}
                                className={`px-4 py-2 text-xs font-black rounded-xl border transition-all flex items-center gap-1.5 ${
                                    previewLanguage === 'ko-KR'
                                        ? 'bg-blue-700 border-blue-700 text-white shadow-sm'
                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200'
                                }`}
                            >
                                <CountryFlag code="ko-KR" />
                                한국어 원문
                            </button>
                            {translationLanguageCodes.map((code) => {
                                if (code === '__quality__') return null;
                                return (
                                    <button
                                        key={code}
                                        type="button"
                                        onClick={() => setPreviewLanguage(code)}
                                        disabled={isExporting}
                                        className={`px-4 py-2 text-xs font-black rounded-xl border transition-all flex items-center gap-1.5 ${
                                            previewLanguage === code
                                                ? 'bg-blue-700 border-blue-700 text-white shadow-sm'
                                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200'
                                        }`}
                                    >
                                        <CountryFlag code={code} />
                                        {TRAINING_LANGUAGE_LABELS[code as keyof typeof TRAINING_LANGUAGE_LABELS] || code}
                                        {translationNeedsRefresh && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] text-amber-800">이전 번역</span>}
                                    </button>
                                );
                            })}
                        </div>
                        
                        {/* 분할 대조 뷰 / 단독 뷰 토글 (다국어가 선택된 경우만 노출) */}
                        {previewLanguage !== 'ko-KR' && (
                            <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
                                <button
                                    type="button"
                                    onClick={() => setViewMode('split')}
                                    disabled={isExporting}
                                    className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all ${
                                        viewMode === 'split'
                                            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    검수용 좌우대조
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setViewMode('single')}
                                    disabled={isExporting}
                                    className={`px-3 py-1.5 text-xs font-black rounded-lg transition-all ${
                                        viewMode === 'single'
                                            ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    언어별 출력본
                                </button>
                            </div>
                        )}
                    </div>

                    {translationNeedsRefresh && (
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950 no-print dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                            <div className="max-w-4xl">
                                <p>5단계 검수 또는 한 장 편집으로 한국어 원문이 바뀌었습니다.</p>
                                <p className="mt-1 text-xs leading-5 opacity-90">
                                    다음 순서로 진행하세요: 수정본 그대로 다국어만 갱신 선택 → 요청문 복사 → 외부 AI 답변 붙여넣기 → 교육자료 초안에 반영 → 출력 확인에서 언어별 저장.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveTab('ai')}
                                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white hover:bg-amber-700"
                            >
                                다국어 재생성 단계로 이동
                            </button>
                        </div>
                    )}

                    <div data-psi-a4-font-preflight="true" className="no-print mb-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs font-black text-slate-800 dark:text-slate-100">글꼴·문자 출력 점검</p>
                                <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">외국어 글꼴 로드 상태는 참고용입니다. 깨진 글자·자음 결합·번역 오류는 실제 화면과 저장 파일에서 직접 확인해야 합니다.</p>
                            </div>
                            <button type="button" disabled={isExporting} onClick={runFontPreflight} className="min-h-11 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-black text-blue-800 disabled:opacity-50 dark:border-blue-700 dark:bg-blue-950 dark:text-blue-100">
                                현재 언어 글꼴 점검
                            </button>
                        </div>
                        <p lang={previewLanguagePolicy.lang} dir={previewLanguagePolicy.dir} style={{ fontFamily: previewLanguagePolicy.fontFamily }} className="mt-2 text-lg leading-relaxed text-slate-900 dark:text-slate-100" aria-label="선택 언어의 글자 모양 확인용 샘플">
                            {fontPreflight?.sample || '글꼴 점검 버튼을 눌러 해당 언어의 문자 샘플을 확인하세요.'}
                        </p>
                        {fontPreflight && (
                            <p role="status" aria-live="polite" data-psi-a4-font-result={fontPreflight.level} className="mt-1 text-xs font-semibold leading-5 text-slate-700 dark:text-slate-200">
                                {fontPreflight.family} · {fontPreflight.detail}
                            </p>
                        )}
                    </div>
                    <p className="psi-a4-preview-hint no-print text-xs font-semibold leading-5">
                        모바일 미리보기는 좌우로 이동해 전체 A4를 확인하세요. 인쇄·PDF·PNG는 원래 A4 크기로 저장됩니다.
                    </p>
                    <div className="no-print rounded-xl border border-slate-300 p-3 space-y-2">
                        <label className="flex items-center gap-2"><input type="checkbox" checked={masterDesign} onChange={e=>{setMasterDesign(e.target.checked);verifiedPngCacheRef.current=null;}}/> 프리미엄 디자인 (검증용)</label>
                        {masterDesign && <div className="space-y-2">
                            <p className="text-xs text-amber-700">시험 미리보기: 번역 JSON 등록 후 동일 디자인으로 표시됩니다. 미등록 언어는 기존 디자인으로 표시되며 프리미엄 출력은 차단됩니다.</p>
                            <input className="border rounded p-1 w-full" value={masterSite} placeholder="현장명 / 회사명" onChange={e=>{setMasterSite(e.target.value);verifiedPngCacheRef.current=null;}}/>
                            <div className="flex flex-wrap gap-2">
                                {masterLang!=='ko' && MASTER_TEMPLATE.languages.includes(masterLang) && <>
                                    <button type="button" className="border rounded p-2" onClick={async()=>{try{await navigator.clipboard.writeText(JSON.stringify(makeMasterLanguageRequest(masterProject,masterLang,koreanMasterPoster.labels),null,2));window.alert('번역 요청 JSON 복사 완료. translation과 labels의 문구만 번역하고 ID 및 sourceFingerprint를 유지하세요.');}catch(err){window.alert(String(err));}}}>번역 요청 복사</button>
                                    <label className="border rounded p-2">번역 JSON 등록<input type="file" accept=".json,application/json" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{const b=parseMasterLanguageBundle(await file.text(),masterProject,masterLang);setMasterBundles(old=>({...old,[masterLang]:b}));setViewMode('single');verifiedPngCacheRef.current=null;}catch(err){window.alert(String(err));}}}/></label>
                                </>}
                                <button type="button" className="border rounded p-2" onClick={()=>{try {
                                    const json=serializeMasterProjectFile({format:'psi-design-studio',version:1,project:masterProject,assets:masterAssets,translations:{},bundles:Object.fromEntries(Object.entries(masterBundles).filter(([,b])=>b?.sourceFingerprint===masterSourceFingerprint(masterProject))),photoLocked:masterPhotoLock});
                                    const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
                                    const link=document.createElement('a');link.href=url;link.download='psi-design-'+masterProject.educationMonth+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
                                } catch(e){window.alert(String(e));}}}>프로젝트 저장</button>
                                <label className="border rounded p-2">프로젝트 불러오기<input type="file" accept=".json,application/json" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{
                                    const loaded=parseMasterProjectFile(await file.text());
                                    if(JSON.stringify({...loaded.project,site:''})!==JSON.stringify({...masterProject,site:''}))throw new Error('현재 교육자료와 일치하는 프로젝트만 복원할 수 있습니다.');
                                    setMasterAssets(loaded.assets);setMasterBundles(loaded.bundles || {});setMasterSite(loaded.project.site);setMasterPhotoLock(loaded.photoLocked);verifiedPngCacheRef.current=null;
                                }catch(err){window.alert(String(err));}}}/></label>
                                <button type="button" className="border rounded p-2" onClick={()=>{const root=sheetRef.current?.querySelector<HTMLElement>('[data-master-template]');if(!root){window.alert('한국어 프리미엄 미리보기를 선택하세요.');return;}const errors=inspectMasterOutput(root);window.alert(errors.length?errors.join('\n'):'사진 및 넘침 사전검사 통과 (번역 검수 별도)');}}>출력 사전검사</button>
                            </div>
                            <label className="flex gap-2"><input type="checkbox" checked={masterPhotoLock} onChange={e=>setMasterPhotoLock(e.target.checked)}/> 사진 잠금</label>
                            {masterWarnings.map(w=><p key={w} className="text-red-700 text-xs">{w}</p>)}
                            {[{id:masterProject.headerAssetId,title:'헤더 사진'},...[...masterProject.accidents,...masterProject.highRisks,...masterProject.focus].map(a=>({id:a.assetId,title:a.title}))].map(a=><label key={a.id} className="block text-xs">{a.title} {masterAssets[a.id]?'(등록됨)':''}<input type="file" accept="image/png,image/jpeg,image/webp" disabled={masterPhotoLock} onChange={e=>{
                                const file=e.target.files?.[0]; if(!file || file.size>8*1024*1024)return;
                                const reader=new FileReader();reader.onload=()=>{try{setMasterAssets(old=>replaceMasterAsset(old,masterProject,a.id,String(reader.result),masterPhotoLock));verifiedPngCacheRef.current=null;}catch{ /* invalid image */ }};reader.readAsDataURL(file);
                            }}/></label>)}
                        </div>}
                    </div>
                    <div data-psi-a4-preview-scroll="true" role="region" aria-label="A4 교육자료 미리보기: 화면 폭이 좁으면 좌우로 이동" tabIndex={0}>
                    <article ref={sheetRef} data-report-template-root="true" className="mx-auto w-[210mm] max-w-full bg-white text-slate-900 shadow-2xl">
                        <div
                            data-report-page="true"
                            data-preserve-page-padding={usesVisualPoster ? undefined : 'true'}
                            data-self-contained-page={usesVisualPoster ? 'true' : undefined}
                            data-a4-fit-mode={a4FitMode}
                            lang={previewLanguagePolicy.lang}
                            dir={previewLanguagePolicy.dir}
                            style={{
                                fontFamily: previewLanguagePolicy.fontFamily,
                                lineHeight: previewLanguagePolicy.lineHeight,
                                wordBreak: previewLanguagePolicy.wordBreak,
                            }}
                            className={`flex h-[297mm] w-[210mm] max-w-full flex-col overflow-hidden bg-white ${
                                usesVisualPoster
                                    ? 'p-0'
                                    : a4FitMode === 'dense'
                                        ? 'p-[8mm]'
                                        : a4FitMode === 'compact'
                                            ? 'p-[10mm]'
                                            : a4FitMode === 'spacious'
                                                ? 'p-[12mm]'
                                                : 'p-[11mm]'
                            }`}
                        >
                            {usesVisualPoster ? (
                                <A4SafetyPoster
                                    masterPoster={masterPoster}
                                className="h-full min-h-0"
                                    draft={draft}
                                    languageCode={previewLanguage}
                                    targetPeriodLabel={targetPeriod.label}
                                    fitMode={a4FitMode}
                                    videoDuration={videoDuration}
                                    translation={resolvedPosterTranslation}
                                />
                            ) : viewMode === 'split' ? (
                                <div className="grid grid-cols-2 gap-6 h-full overflow-hidden text-slate-900">
                                    {/* 좌측: 한국어 요약 */}
                                    <div className="flex flex-col h-full border-r border-slate-200 pr-5">
                                        <header className="border-b-[3px] border-orange-500 pb-3">
                                            <p className="text-[10px] font-black text-blue-700">위험성평가 전파교육 (요약)</p>
                                            <h2 className="mt-1 text-base font-black leading-tight break-keep">{a4KoreanPrint.title}</h2>
                                            <p className="text-[10px] font-bold text-slate-500 mt-1">대상: {draft.workType} · 적용: {targetPeriod.label}</p>
                                        </header>
                                        
                                        <div className="space-y-2.5 mt-3 flex-1 overflow-hidden">
                                            <article className="rounded-xl border border-blue-100 bg-blue-50/50 p-2.5">
                                                <p className="text-[9px] font-black text-blue-700">1. 교육 전 5분 핵심 동영상</p>
                                                <p className="text-[10px] font-bold mt-1">총 {Math.floor(videoDuration / 60)}분 {videoDuration % 60}초</p>
                                                <p className="mt-1 text-[9px] leading-normal text-slate-600">{a4KoreanPrint.videoSummary}</p>
                                            </article>

                                            <article className="rounded-xl border border-amber-100 bg-amber-50/50 p-2.5">
                                                <p className="text-[9px] font-black text-amber-700">2. 최근 재해사례와 현장 연관성</p>
                                                <p className="mt-1 text-[10px] font-bold">{a4KoreanPrint.accidentTitle}</p>
                                                <p className="mt-1 text-[9px] leading-normal text-slate-600">{a4KoreanPrint.accidentBody}</p>
                                            </article>

                                            <article className="rounded-xl border border-rose-100 bg-rose-50/50 p-2.5">
                                                <p className="text-[9px] font-black text-rose-700">3. 위험성평가 상등급 공유</p>
                                                <div className="space-y-1.5 mt-1.5">
                                                    {a4KoreanPrint.risks.length > 0 ? a4KoreanPrint.risks.map((item) => (
                                                        <div key={item.id} className="text-[9px] leading-normal">
                                                            <b className="text-slate-800">• {item.risk}</b>: <span>{item.action}</span> <span className="text-slate-400">({item.owner})</span>
                                                        </div>
                                                    )) : (
                                                        <p className="text-[9px] font-bold leading-normal text-rose-700">상등급으로 확인된 공유 항목이 없습니다.</p>
                                                    )}
                                                </div>
                                            </article>

                                            <article className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-2.5">
                                                <p className="text-[9px] font-black text-emerald-700">4. 현장 중점관리 및 공지사항</p>
                                                <div className="space-y-1 mt-1 text-[9px] leading-normal text-slate-700">
                                                    {a4KoreanPrint.focusPoints.slice(0, 2).map((item, idx) => (
                                                        <div key={idx}>- {item}</div>
                                                    ))}
                                                    {a4KoreanPrint.notices.slice(0, 1).map((item, idx) => (
                                                        <div key={idx}>- {item}</div>
                                                    ))}
                                                </div>
                                            </article>

                                            <article className="rounded-xl border border-orange-200 bg-orange-50/50 p-2.5">
                                                <p className="text-[9px] font-black text-orange-800">5. 이해 확인과 행동 약속</p>
                                                <p className="mt-1 text-[9px] font-bold leading-relaxed text-slate-800">{a4KoreanPrint.closingCommitment}</p>
                                            </article>
                                        </div>
                                        
                                        <footer className="border-t border-slate-200 pt-3 text-[9px] font-bold text-slate-500 mt-auto">
                                            <div className="flex justify-between items-center">
                                                <span>교육자: (인) / 확인자: (인)</span>
                                                <span>생성: {new Date(draft.generatedAt).toLocaleDateString('ko-KR')}</span>
                                            </div>
                                        </footer>
                                    </div>

                                    {/* 우측: 다국어 번역 전문 (구조화 매칭) */}
                                    <div className="flex flex-col h-full pl-3 overflow-hidden">
                                        {(() => {
                                            const parsed = parseTbmTranslation(previewTranslationText);
                                            const compact = buildA4TranslationPrintContent(parsed, a4FitMode);

                                            const loc = getTbmLocalization(previewLanguage);
                                            const nativeName = NATIVE_LANGUAGE_NAMES[normalizeLanguageCode(previewLanguage)] || previewLanguage;

                                            return (
                                                <>
                                                    <header className="border-b-[3px] border-blue-900 pb-3 flex items-center justify-between">
                                                        <div>
                                                            <p className="text-[10px] font-black text-indigo-700 flex items-center gap-1.5">
                                                                <CountryFlag code={previewLanguage} />
                                                                {loc.headerTitle} ({nativeName})
                                                            </p>
                                                            <h2 className="mt-1 text-xs font-black leading-tight text-slate-500 break-keep">{compact.title}</h2>
                                                        </div>
                                                    </header>
                                                    
                                                    <div className="space-y-2.5 mt-3 flex-1 overflow-hidden">
                                                        <article className="rounded-xl border border-blue-100 bg-blue-50/50 p-2.5">
                                                            <p className="text-[9px] font-black text-blue-700">{loc.videoTitle}</p>
                                                            <div className="space-y-0.5 mt-1">
                                                                {compact.videoLines.map((line, idx) => (
                                                                    <p key={idx} className="text-[9.5px] leading-relaxed text-slate-700">• {line}</p>
                                                                ))}
                                                            </div>
                                                        </article>

                                                        <article className="rounded-xl border border-amber-100 bg-amber-50/50 p-2.5">
                                                            <p className="text-[9px] font-black text-amber-700">{loc.accidentTitle}</p>
                                                            <div className="space-y-0.5 mt-1">
                                                                {compact.accidentLines.map((line, idx) => (
                                                                    <p key={idx} className="text-[9.5px] leading-relaxed text-slate-700">• {line}</p>
                                                                ))}
                                                            </div>
                                                        </article>

                                                        <article className="rounded-xl border border-rose-100 bg-rose-50/50 p-2.5">
                                                            <p className="text-[9px] font-black text-rose-700">{loc.risksTitle}</p>
                                                            <div className="space-y-1 mt-1">
                                                                {compact.riskLines.map((line, idx) => (
                                                                    <div key={idx} className="text-[9.5px] leading-normal text-slate-700">
                                                                        • {line}
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </article>

                                                        <article className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-2.5">
                                                            <p className="text-[9px] font-black text-emerald-700">{loc.focusTitle} & {loc.noticeTitle}</p>
                                                            <div className="space-y-1 mt-1 text-[9.5px] leading-normal text-slate-700">
                                                                {compact.focusLines.map((item, idx) => (
                                                                    <div key={idx}>- {item}</div>
                                                                ))}
                                                                {compact.noticeLines.map((item, idx) => (
                                                                    <div key={idx}>- {item}</div>
                                                                ))}
                                                            </div>
                                                        </article>

                                                        <article className="rounded-xl border border-orange-200 bg-orange-50/50 p-2.5">
                                                            <p className="text-[9px] font-black text-orange-800">{loc.pledgeBoxTitle}</p>
                                                            <div className="space-y-0.5 mt-1 text-[9.5px] leading-relaxed text-slate-800 font-semibold">
                                                                {compact.pledgeLines.slice(-2).map((line, idx) => (
                                                                    <p key={idx}>{line}</p>
                                                                ))}
                                                            </div>
                                                        </article>
                                                    </div>
                                                    
                                                    <footer className="border-t border-slate-200 pt-3 text-[9px] font-bold text-slate-500 mt-auto">
                                                        <div className="flex justify-between items-center">
                                                            <span>{loc.signInstructor}</span>
                                                            <span>{compact.hiddenCount > 0 ? `+${compact.hiddenCount} 보관` : `${loc.dateLabel}: ${new Date(draft.generatedAt).toLocaleDateString('ko-KR')}`}</span>
                                                        </div>
                                                    </footer>
                                                </>
                                            );
                                        })()}
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col h-full text-slate-900">
                                    {(() => {
                                        const parsed = parseTbmTranslation(previewTranslationText);
                                        const compact = buildA4TranslationPrintContent(parsed, a4FitMode);

                                        const qLines = compact.pledgeLines.filter(line => line.startsWith('Q') || /^[qQ][0-9]/.test(line) || line.toLowerCase().includes('question') || line.includes('?'));
                                        const commitmentLines = compact.pledgeLines.filter(line => !qLines.includes(line));

                                        const loc = getTbmLocalization(previewLanguage);
                                        const nativeName = NATIVE_LANGUAGE_NAMES[normalizeLanguageCode(previewLanguage)] || previewLanguage;

                                        return (
                                            <>
                                                <header className="shrink-0 border-b-[5px] border-orange-500 pb-3">
                                                    <div className="flex items-start justify-between gap-4">
                                                        <div>
                                                            <p className="text-xs font-black text-blue-700 flex items-center gap-1.5">
                                                                <CountryFlag code={previewLanguage} width={20} />
                                                                {loc.headerTitle} ({nativeName})
                                                            </p>
                                                            <h1
                                                                className="mt-1.5 font-black leading-tight text-slate-900 break-keep"
                                                                style={{
                                                                    fontSize: a4FitMode === 'dense'
                                                                        ? '17px'
                                                                        : compact.title.length > 22
                                                                            ? '18px'
                                                                            : '21px',
                                                                }}
                                                            >
                                                                {compact.title}
                                                            </h1>
                                                        </div>
                                                        <div className="rounded-xl bg-blue-950 px-3 py-2 text-center text-white shrink-0">
                                                            <p className="text-[9px] font-bold text-blue-200">{loc.targetLabel}</p>
                                                            <p className="mt-0.5 text-xs font-black">{draft.workType}</p>
                                                        </div>
                                                    </div>
                                                    <p className="mt-2 text-xs font-semibold leading-relaxed text-slate-600">{compact.opening}</p>
                                                </header>

                                                <section className="mt-3 grid shrink-0 grid-cols-2 gap-3">
                                                    <article className={`rounded-2xl border border-blue-200 bg-blue-50/50 ${a4FitMode === 'dense' ? 'p-2.5' : 'p-3.5'}`}>
                                                        <p className="text-[9px] font-black text-blue-700">{loc.videoTitle}</p>
                                                        <h2 className="mt-0.5 text-sm font-black text-slate-800">{loc.videoTitle}</h2>
                                                        <div className="mt-2 space-y-1">
                                                            {compact.videoLines.map((line, idx) => (
                                                                <p key={idx} className="text-[10.5px] font-semibold leading-relaxed text-slate-700">• {line}</p>
                                                            ))}
                                                            {compact.videoLines.length === 0 && <p className="text-[10.5px] text-slate-400">{loc.noVideoScenes}</p>}
                                                        </div>
                                                    </article>
                                                    <article className={`rounded-2xl border border-amber-200 bg-amber-50/50 ${a4FitMode === 'dense' ? 'p-2.5' : 'p-3.5'}`}>
                                                        <p className="text-[9px] font-black text-amber-700">{loc.accidentTitle}</p>
                                                        <h2 className="mt-0.5 text-sm font-black text-slate-800">{loc.accidentTitle}</h2>
                                                        <div className="mt-2 space-y-1">
                                                            {compact.accidentLines.map((line, idx) => (
                                                                <p key={idx} className="text-[10.5px] font-semibold leading-relaxed text-slate-700">• {line}</p>
                                                            ))}
                                                            {compact.accidentLines.length === 0 && <p className="text-[10.5px] text-slate-400">{loc.noAccidents}</p>}
                                                        </div>
                                                    </article>
                                                </section>

                                                <section className="mt-3 shrink-0">
                                                    <h2 className="text-xs font-black text-rose-700">{loc.risksTitle}</h2>
                                                    <div className="mt-1.5 grid grid-cols-3 gap-3">
                                                        {compact.riskLines.map((line, idx) => (
                                                            <article key={idx} className="rounded-xl border border-rose-200 p-2.5 bg-rose-50/30 flex flex-col justify-between">
                                                                <p className="text-[10px] font-semibold leading-relaxed text-slate-700">{line}</p>
                                                            </article>
                                                        ))}
                                                        {compact.riskLines.length === 0 && (
                                                            <p className="text-[10.5px] text-slate-400 col-span-3 text-center py-2">{loc.noRisks}</p>
                                                        )}
                                                    </div>
                                                </section>

                                                <section className="mt-3 grid shrink-0 grid-cols-2 gap-3">
                                                    <div>
                                                        <h2 className="text-xs font-black text-emerald-700">{loc.focusTitle}</h2>
                                                        <ol className="mt-1.5 space-y-1">
                                                            {compact.focusLines.map((item, index) => (
                                                                <li key={index} className="flex gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[10px] font-bold leading-relaxed">
                                                                    <b className="text-emerald-700">{index + 1}</b>
                                                                    <span className="text-slate-700">{item}</span>
                                                                </li>
                                                            ))}
                                                            {compact.focusLines.length === 0 && <li className="text-[10.5px] text-slate-400">{loc.noFocus}</li>}
                                                        </ol>
                                                    </div>
                                                    <div>
                                                        <h2 className="text-xs font-black text-violet-700">{loc.noticeTitle}</h2>
                                                        <ul className="mt-1.5 space-y-1">
                                                            {compact.noticeLines.map((notice, index) => (
                                                                <li key={index} className="rounded-lg bg-violet-50 px-2.5 py-1.5 text-[10px] font-bold leading-relaxed text-slate-700">{notice}</li>
                                                            ))}
                                                            {compact.noticeLines.length === 0 && <li className="text-[10.5px] text-slate-400">{loc.noNotices}</li>}
                                                        </ul>
                                                    </div>
                                                </section>

                                                <section className="mt-3 shrink-0 rounded-xl border-2 border-dashed border-orange-300 bg-orange-50 p-2.5">
                                                    <div className="grid grid-cols-[1fr_1.2fr] gap-3">
                                                        <div>
                                                            <h2 className="text-[10.5px] font-black text-orange-900">{loc.qLabel}</h2>
                                                            {qLines.map((question, index) => (
                                                                <p key={index} className="mt-0.5 text-[10px] font-bold leading-relaxed text-orange-900">{question}</p>
                                                            ))}
                                                            {qLines.length === 0 && (
                                                                <p className="mt-0.5 text-[10px] font-bold leading-relaxed text-orange-900">{loc.qPlaceholder}</p>
                                                            )}
                                                        </div>
                                                        <div>
                                                            <h2 className="text-[10.5px] font-black text-orange-900">{loc.pledgeLabel}</h2>
                                                            {commitmentLines.map((line, index) => (
                                                                <p key={index} className="mt-0.5 text-[10px] font-bold leading-relaxed text-orange-900">{line}</p>
                                                            ))}
                                                            {commitmentLines.length === 0 && (
                                                                <p className="mt-0.5 text-[10px] font-bold leading-relaxed text-orange-900">{loc.pledgePlaceholder}</p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </section>

                                                <footer className="mt-auto flex items-end justify-between border-t border-slate-200 pt-3 text-[9px] font-semibold text-slate-400">
                                                    <div>
                                                        <p>{loc.headerTitle} ({nativeName})</p>
                                                        <p className="mt-0.5">
                                                            {loc.footerNotice}
                                                            {compact.hiddenCount > 0 && <span className="ml-2 font-black text-blue-700">+{compact.hiddenCount} stored</span>}
                                                        </p>
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2 text-center text-slate-500 shrink-0">
                                                        <span className="w-16 border-b border-slate-300 pb-0.5">{loc.signInstructor}</span>
                                                        <span className="w-16 border-b border-slate-300 pb-0.5">{loc.signConfirmer}</span>
                                                    </div>
                                                </footer>
                                            </>
                                        );
                                    })()}
                                </div>
                            )}
                        </div>
                    </article>
                    </div>

                    <div className="mt-4 grid gap-2 sm:grid-cols-4 no-print">
                        <button type="button" disabled={isExporting || currentPreviewIsStaleTranslation || isOverflowing} onClick={() => void exportImage()} className="min-h-12 rounded-xl border border-blue-200 bg-white px-4 py-3 text-sm font-black text-blue-800 disabled:opacity-50 dark:border-blue-500/40 dark:bg-slate-900 dark:text-blue-200">PNG 이미지</button>
                        <button type="button" disabled={isExporting || currentPreviewIsStaleTranslation || isOverflowing} onClick={() => void exportPdf()} className="min-h-12 rounded-xl bg-blue-700 px-4 py-3 text-sm font-black text-white disabled:opacity-50">PDF 저장</button>
                        <button type="button" disabled={isExporting || currentPreviewIsStaleTranslation || isOverflowing} onClick={() => void exportPptx()} className="min-h-12 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white disabled:opacity-50">PPTX 저장</button>
                        <button type="button" disabled={isExporting || currentPreviewIsStaleTranslation || isOverflowing} onClick={printA4} className="min-h-12 rounded-xl bg-slate-900 px-4 py-3 text-sm font-black text-white disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900">A4 요약 인쇄</button>
                    </div>
                    {isOverflowing && (
                        <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-900 no-print dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">
                            고밀도 자동 배치 후에도 일부 내용이 A4 밖으로 나갑니다. 해당 문장이나 번역을 줄이기 전에는 저장·인쇄되지 않습니다.
                        </p>
                    )}
                    {currentPreviewIsStaleTranslation && (
                        <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900 no-print dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                            이 외국어 화면은 이전 번역 대조용입니다. 현재 수정본으로 다국어를 갱신한 뒤 저장할 수 있습니다.
                        </p>
                    )}
                    {translationLanguageCodes.length > 0 && (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2 no-print border-t border-slate-200 dark:border-slate-800 pt-3">
                            <button type="button" disabled={isExporting || translationNeedsRefresh} onClick={() => void exportAllImages()} className="min-h-12 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 px-4 py-3 text-sm font-black text-blue-900 hover:bg-blue-50 disabled:opacity-50">전체 다국어 PNG · ZIP 한 파일</button>
                            <button type="button" disabled={isExporting || translationNeedsRefresh} onClick={() => void exportAllPdfs()} className="min-h-12 rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/50 px-4 py-3 text-sm font-black text-indigo-900 hover:bg-indigo-50 disabled:opacity-50">전체 다국어 PDF · 한 파일</button>
                        </div>
                    )}
                    <p className="mt-2 no-print text-xs font-semibold leading-5 text-slate-500 dark:text-slate-400">
                        다국어 출력은 ZIP 1개 또는 여러 A4 페이지를 묶은 PDF 1개로 요청됩니다. 번역 정확성·글꼴·다운로드 폴더를 확인한 뒤 배포하세요.
                    </p>
                    <section data-psi-a4-output-review="true" className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 no-print dark:border-slate-700 dark:bg-slate-900">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h3 className="text-base font-black text-slate-900 dark:text-white">출력물 현장 확인기록</h3>
                                <p className="mt-1 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">파일을 실제로 연 뒤 문자·문장·안전지시를 직접 확인했을 때만 체크하세요. 자동 판정이나 교육 완료 증명이 아닙니다.</p>
                            </div>
                            <span data-psi-a4-review-count="true" className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-black text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                                현재 자료 확인기록 {reviewedLanguageCount}/{reviewLanguageCodes.length}개 언어
                            </span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2" aria-label="언어별 기기 확인기록 현황">
                            {reviewLanguageCodes.map(code => {
                                const checked = reviewDigests[code] && validA4Review(
                                    localOutputReviews,
                                    a4ReviewKey(educationMonth, workType, code),
                                    reviewDigests[code],
                                ) && (code === 'ko-KR' || !translationNeedsRefresh);
                                return (
                                    <button
                                        type="button"
                                        key={code}
                                        disabled={isExporting}
                                        onClick={() => { setPreviewLanguage(code); setViewMode('single'); }}
                                        className={`min-h-10 rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50 ${checked
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                            : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}
                                    >
                                        {TRAINING_LANGUAGE_LABELS[code as keyof typeof TRAINING_LANGUAGE_LABELS] || code} · {checked ? '기기 기록 있음' : '확인 필요'}
                                    </button>
                                );
                            })}
                        </div>
                        <div data-psi-a4-review-ledger="true" className="mt-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-black text-slate-700 dark:text-slate-200">
                                    언어별 확인 현황 · 다시 확인 {recheckLanguageCount}개 · 미확인/계산 중 {reviewLedgerRows.length - reviewedLanguageCount - recheckLanguageCount}개
                                </p>
                                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">현재 대상월·공종·번역 기준 · 이 기기만</p>
                            </div>
                            <div className="max-w-full overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700" role="region"
                                 aria-label="다국어 출력물 검수 현황표 · 가로로 이동하여 확인" tabIndex={0}>
                                <table className="min-w-[640px] w-full text-left text-xs" data-psi-a4-review-ledger-table="true">
                                    <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                        <tr>
                                            <th scope="col" className="p-3">언어</th>
                                            <th scope="col" className="p-3">기기 확인 상태</th>
                                            <th scope="col" className="p-3">확인 역할</th>
                                            <th scope="col" className="p-3">기록 시각</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                                        {reviewLedgerRows.map(row => (
                                            <tr key={row.language} data-psi-a4-ledger-language={row.language}
                                                data-psi-a4-ledger-status={row.status}
                                                className="text-slate-700 dark:text-slate-200">
                                                <td className="p-3 font-black">{row.languageLabel}</td>
                                                <td className="p-3 font-semibold">{A4_REVIEW_LEDGER_STATUSES[row.status]}</td>
                                                <td className="p-3">{row.role ? A4_REVIEW_ROLE_LABELS[row.role] : '—'}</td>
                                                <td className="p-3 tabular-nums">{row.checkedAt ? new Date(row.checkedAt).toLocaleString('ko-KR') : '—'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2">
                                <button type="button" data-psi-a4-review-export="true" onClick={exportReviewLedgerCsv}
                                    disabled={isExporting || reviewLedgerRows.some(row => row.status === 'calculating')}
                                    className="min-h-12 rounded-xl bg-blue-700 px-4 py-3 text-sm font-black text-white disabled:opacity-45">
                                    현재 검수 현황 CSV 저장
                                </button>
                                <button type="button" data-psi-a4-review-copy="true" onClick={() => void copyReviewLedgerSummary()}
                                    disabled={isExporting || reviewLedgerRows.some(row => row.status === 'calculating')}
                                    className="min-h-12 rounded-xl border border-blue-300 bg-blue-50 px-4 py-3 text-sm font-black text-blue-900 disabled:opacity-45 dark:border-blue-800 dark:bg-slate-800 dark:text-blue-100">
                                    현황 요약 복사
                                </button>
                            </div>
                            {preparedReviewCsv && (
                                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-900 dark:border-blue-800 dark:bg-slate-800 dark:text-blue-100"
                                    data-psi-a4-review-ready-download="true">
                                    <p className="mb-2 break-all">준비한 파일: {preparedReviewCsv.filename} · {(preparedReviewCsv.blob.size / 1024).toFixed(1)}KB</p>
                                    <button type="button" onClick={() => {
                                        try {
                                            requestEducationDownload(preparedReviewCsv.blob, preparedReviewCsv.filename);
                                            setReviewSaveMessage('CSV 다운로드를 다시 요청했습니다. 파일 앱에서 실제 저장 여부를 확인해 주세요.');
                                        } catch {
                                            setReviewSaveMessage('다운로드가 차단됐습니다. 브라우저 다운로드 권한을 확인하거나 현황 요약 복사를 사용해 주세요.');
                                        }
                                    }} className="min-h-11 w-full rounded-lg border border-blue-300 bg-white px-3 py-2 font-black text-blue-800 dark:bg-slate-900 dark:text-blue-200">
                                        검수 현황 CSV 파일 다시 다운로드
                                    </button>
                                </div>
                            )}
                            <p className="text-[11px] font-semibold leading-5 text-slate-500 dark:text-slate-400">
                                CSV에는 현재 언어의 확인 상태·역할·기록 시각·문서 SHA-256만 포함합니다. 미확인과 변경 후 재확인 상태도 표시되며,
                                근로자 신원·원문·사진은 포함되지 않습니다. 파일 저장 확인과 현장 안전지시 검토는 별도로 진행하세요.
                            </p>
                        </div>
                        <div className="mt-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                            <p data-psi-a4-review-status={currentReview && !(previewLanguage !== 'ko-KR' && translationNeedsRefresh) ? 'recorded' : 'needs-review'} className="text-sm font-black text-slate-800 dark:text-slate-100">
                                현재 언어: {TRAINING_LANGUAGE_LABELS[previewLanguage as keyof typeof TRAINING_LANGUAGE_LABELS] || previewLanguage}
                                {' · '}
                                {currentReview && !(previewLanguage !== 'ko-KR' && translationNeedsRefresh)
                                    ? `이 기기의 확인기록 있음 (${new Date(currentReview.checkedAt).toLocaleString('ko-KR')})`
                                    : '확인기록 없음 또는 내용 변경으로 재확인 필요'}
                            </p>
                            <div className="mt-3 grid gap-3">
                                {([
                                    ['fileOpened', '저장한 PDF 또는 PNG 파일을 직접 열어 전체 페이지를 확인했습니다.'],
                                    ['glyphsLegible', '글자 깨짐·겹침·누락·잘림 없이 해당 언어를 읽을 수 있음을 확인했습니다.'],
                                    ['safetyMeaningCompared', '위험요소·작업중지·금지·보호구 등 안전지시를 한국어 원문과 대조했습니다.'],
                                ] as const).map(([check, label]) => (
                                    <label key={check} className="flex min-h-11 cursor-pointer items-start gap-3 text-xs font-semibold leading-5 text-slate-700 dark:text-slate-200">
                                        <input
                                            type="checkbox"
                                            data-psi-a4-review-check={check}
                                            checked={reviewChecks[check]}
                                            disabled={isExporting}
                                            onChange={event => setReviewChecks(previous => ({ ...previous, [check]: event.target.checked }))}
                                            className="mt-1 h-5 w-5 accent-blue-700"
                                        />
                                        <span>{label}</span>
                                    </label>
                                ))}
                            </div>
                            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                                <label className="flex-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                                    직접 확인한 역할
                                    <select data-psi-a4-review-role="true" value={reviewerRole} disabled={isExporting}
                                        onChange={event => setReviewerRole(event.target.value as A4ReviewerRole)}
                                        className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white">
                                        <option value="site-manager">현장 관리자</option>
                                        <option value="native-language-reviewer">모국어 확인자</option>
                                        <option value="joint-review">관리자와 모국어 확인자 공동</option>
                                    </select>
                                </label>
                                <button type="button" data-psi-a4-review-save="true" onClick={saveCurrentLocalReview}
                                    disabled={isExporting || !reviewDigests[previewLanguage] || !A4_REVIEW_CHECKS.every(check => reviewChecks[check]) || isOverflowing || (previewLanguage !== 'ko-KR' && translationNeedsRefresh)}
                                    className="min-h-11 rounded-xl bg-blue-700 px-4 py-3 text-xs font-black text-white disabled:opacity-45">
                                    {currentReview ? '현재 내용 재확인 기록' : '현재 언어 확인기록 저장'}
                                </button>
                                {currentReview && (
                                    <button type="button" onClick={clearCurrentLocalReview} disabled={isExporting}
                                        className="min-h-11 rounded-xl border border-slate-300 px-4 py-3 text-xs font-black text-slate-700 disabled:opacity-45 dark:text-slate-200">
                                        확인기록 취소
                                    </button>
                                )}
                            </div>
                            {reviewSaveMessage && <p role="status" aria-live="polite" className="mt-2 text-xs font-semibold text-blue-700 dark:text-blue-300">{reviewSaveMessage}</p>}
                        </div>
                        <p className="mt-3 text-[11px] font-semibold leading-5 text-slate-500 dark:text-slate-400">
                            이 확인은 현재 기기 브라우저에만 저장됩니다. 이름·근로자 정보·원문·사진·파일은 기록하지 않으며 서버 전송·조직 승인·산업안전 법정 교육 증빙으로 사용하지 않습니다.
                            원문 또는 번역이 달라지면 해당 언어는 자동으로 다시 확인해야 합니다.
                        </p>
                    </section>
                    {batchProgress && (
                        <p className="mt-2 no-print rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-bold text-teal-900 dark:border-teal-800 dark:bg-teal-900/30 dark:text-teal-100" role="status" aria-live="polite">
                            {batchProgress} · 완료되기 전 다른 메뉴로 이동하지 마세요.
                        </p>
                    )}
                    {preparedBundle && !isExporting && (
                        <div className="mt-2 no-print rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm font-semibold text-blue-950 dark:border-blue-700 dark:bg-blue-900/20 dark:text-blue-100" data-psi-education-ready-download="true">
                            <p className="mb-2 break-all text-xs">파일 준비 완료 · {preparedBundle.filename} · {(preparedBundle.blob.size / 1024 / 1024).toFixed(1)}MB</p>
                            <button type="button" className="min-h-12 w-full rounded-xl bg-blue-700 px-4 py-3 font-black text-white"
                                onClick={() => {
                                    try {
                                        requestEducationDownload(preparedBundle.blob, preparedBundle.filename);
                                        setNotice('파일 다운로드를 다시 요청했습니다. 기기 다운로드 폴더에서 실제 저장 여부를 확인해 주세요.');
                                    } catch (error) {
                                        setNotice(error instanceof Error ? error.message : '파일을 다운로드하지 못했습니다.');
                                    }
                                }}>파일 다시 다운로드</button>
                        </div>
                    )}
                </section>
            )}
            {isPrintMode && createPortal(
                <div className="report-print-container" aria-hidden="true">
                    <article data-report-template-root="true">
                        <div
                            data-report-page="true"
                            data-self-contained-page="true"
                            data-a4-fit-mode={a4FitMode}
                            lang={previewLanguagePolicy.lang}
                            dir={previewLanguagePolicy.dir}
                            style={{
                                fontFamily: previewLanguagePolicy.fontFamily,
                                lineHeight: previewLanguagePolicy.lineHeight,
                                wordBreak: previewLanguagePolicy.wordBreak,
                            }}
                            className="h-[297mm] w-[210mm] overflow-hidden bg-white p-0"
                        >
                            <A4SafetyPoster
                                masterPoster={masterPoster}
                                className="h-full min-h-0"
                                draft={draft}
                                languageCode={previewLanguage}
                                targetPeriodLabel={targetPeriod.label}
                                fitMode={a4FitMode}
                                videoDuration={videoDuration}
                                translation={resolvedPosterTranslation}
                            />
                        </div>
                    </article>
                </div>,
                document.body,
            )}
        </div>
    );
};

export default A4EducationMaterial;
