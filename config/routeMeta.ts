import type { Page } from '../types';
import {
    getAssessmentCycleCopy,
    getCycleAwareRouteDescription,
    getCycleAwareRouteLabel,
    readAssessmentCycleFromStorage,
} from '../utils/assessmentCycle';

export type ProductGroup =
    | 'dashboard'
    | 'tbm'
    | 'risk-assessment'
    | 'archive'
    | 'analytics'
    | 'reports'
    | 'worker';

export type UiAudienceMode = 'practitioner' | 'worker' | 'developer';

export interface RouteMeta {
    id: Page;
    productGroup: ProductGroup;
    practitionerLabel: string;
    workerLabel: string;
    developerLabel: string;
    description: string;
    menuVisibleInPractitionerMode: boolean;
    menuVisibleInWorkerMode: boolean;
    menuVisibleInDeveloperMode: boolean;
    forbiddenTerms: string[];
    fallbackTitle: string;
    emptyStateMessage: string;
    errorMessage: string;
}

const PRACTITIONER_FORBIDDEN_TERMS = [
    'harness',
    'workflow',
    'gateway',
    'payload',
    'trace',
    'mock',
    'API action',
    'fetch',
    'Supabase',
    'debug',
    'stack',
    'route.config',
    'adapter',
    '하네스',
    '워크플로우',
    '게이트웨이',
    '페이로드',
    '디버그',
    '모크',
    '수파베이스',
];

const createMeta = (meta: Omit<RouteMeta, 'forbiddenTerms'>): RouteMeta => ({
    ...meta,
    forbiddenTerms: PRACTITIONER_FORBIDDEN_TERMS,
});

export const routeMetaMap: Record<Page, RouteMeta> = {
    'dashboard': createMeta({
        id: 'dashboard',
        productGroup: 'dashboard',
        practitionerLabel: '현장 안전 관제센터',
        workerLabel: '오늘 현장 상태',
        developerLabel: 'Dashboard (Ops)',
        description: '오늘 위험 신호와 우선 조치 항목을 빠르게 확인합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '현장 안전 관제센터',
        emptyStateMessage: '오늘 표시할 현장 데이터가 없습니다.',
        errorMessage: '데이터를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.',
    }),
    'safety-nexus': createMeta({
        id: 'safety-nexus',
        productGroup: 'dashboard',
        practitionerLabel: '위험관리 홈',
        workerLabel: '위험관리 홈',
        developerLabel: 'Safety Nexus Home (VG-1)',
        description: '현장은 오늘 확인할 위험과 조치를, 본사는 현장별 미해결·반복 위험을 확인합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '위험관리 홈',
        emptyStateMessage: '화면에 불러온 위험성평가 기록이 없습니다.',
        errorMessage: '위험관리 홈 화면을 열지 못했습니다.',
    }),
    'sapa-defense-center': createMeta({
        id: 'sapa-defense-center',
        productGroup: 'dashboard',
        practitionerLabel: '안전보건 이행체계',
        workerLabel: '안전보건 이행체계',
        developerLabel: 'Safety Governance Center',
        description: '산업안전보건법 및 중대재해처벌법 시행령 제4조 9대 안전보건 확보의무 이행·ERP 연계·대표이사 확인 결재를 통합 관리합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '안전보건 확보의무 이행 · 결재 센터',
        emptyStateMessage: '등록된 현장 의무 이행 항목이 없습니다.',
        errorMessage: '안전보건 이행체계 센터를 열지 못했습니다.',
    }),
    'ocr-analysis': createMeta({
        id: 'ocr-analysis',
        productGroup: 'risk-assessment',
        practitionerLabel: '위험성평가 · OCR',
        workerLabel: '위험성평가 확인',
        developerLabel: 'OCR Analysis',
        description: '위험성평가 문서 분석 결과를 확인하고 관리합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '위험성평가 · OCR',
        emptyStateMessage: '분석할 문서가 없습니다.',
        errorMessage: '문서 분석에 실패했습니다. 다시 시도해 주세요.',
    }),
    'accident-bigdata': createMeta({
        id: 'accident-bigdata',
        productGroup: 'analytics',
        practitionerLabel: '동종재해 · 증빙리포트',
        workerLabel: '동종재해 예방 사례',
        developerLabel: 'Accident Big-Data & Evidence Hub',
        description: '동종재해 사례 DB, 주기별 계도 리포트, 원청·감독관 제출용 증빙 패키지를 한곳에서 생성합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '동종재해 · 증빙리포트',
        emptyStateMessage: '아직 축적된 사고 사례가 없습니다. 변환 지시문으로 첫 사례를 가져오거나 체험 예시를 불러와 보세요.',
        errorMessage: '동종재해 · 증빙리포트 화면을 불러오지 못했습니다.',
    }),
    'education-return': createMeta({
        id: 'education-return',
        productGroup: 'risk-assessment',
        practitionerLabel: '교육 환류',
        workerLabel: '전파교육 · 서명',
        developerLabel: 'Unified Education & Sign-off Hub',
        description: '원페이지 위험성평가 교육자료 작성, 다국어 QR·음성 전파, 서명 수거 및 환류 추적을 단일 흐름으로 운영합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '전파교육 · 서명',
        emptyStateMessage: '교육 환류로 연결할 분석 기록이 없습니다.',
        errorMessage: '전파교육 · 서명 화면을 불러오지 못했습니다.',
    }),
    'worker-management': createMeta({
        id: 'worker-management',
        productGroup: 'analytics',
        practitionerLabel: '근로자 명부 · 이력',
        workerLabel: '내 정보 확인',
        developerLabel: 'Worker Management',
        description: '공종·팀별 근로자 안전 프로파일, 교육 서명 및 개인별 위험·지적 이력을 확인합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '근로자 명부 · 이력',
        emptyStateMessage: '등록된 근로자 정보가 없습니다.',
        errorMessage: '근로자 정보를 불러오지 못했습니다.',
    }),
    'predictive-analysis': createMeta({
        id: 'predictive-analysis',
        productGroup: 'analytics',
        practitionerLabel: '선행 위험신호 분석',
        workerLabel: '위험신호 보기',
        developerLabel: 'Leading Risk Signal Analysis',
        description: '반복 위험신호와 조치 우선순위를 확인합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '선행 위험신호 분석',
        emptyStateMessage: '분석할 데이터가 부족합니다.',
        errorMessage: '위험신호 분석을 불러오지 못했습니다.',
    }),
    'performance-analysis': createMeta({
        id: 'performance-analysis',
        productGroup: 'analytics',
        practitionerLabel: '안전성과 분석',
        workerLabel: '성과 확인',
        developerLabel: 'Performance Analysis',
        description: '조치 성과와 개선 흐름을 확인합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '안전성과 분석',
        emptyStateMessage: '표시할 성과 데이터가 없습니다.',
        errorMessage: '성과 데이터를 불러오지 못했습니다.',
    }),
    'safety-checks': createMeta({
        id: 'safety-checks',
        productGroup: 'risk-assessment',
        practitionerLabel: '위험 인지 점검',
        workerLabel: '위험 점검',
        developerLabel: 'Safety Checks',
        description: '작업 전 위험 인지 여부를 점검합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '위험 인지 점검',
        emptyStateMessage: '점검 기록이 없습니다.',
        errorMessage: '점검 정보를 불러오지 못했습니다.',
    }),
    'site-issue-management': createMeta({
        id: 'site-issue-management',
        productGroup: 'dashboard',
        practitionerLabel: '현장 위험 이슈 관리',
        workerLabel: '위험 알림 확인',
        developerLabel: 'Site Issue Management',
        description: '현장 위험 이슈와 긴급 알림을 관리합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '현장 위험 이슈 관리',
        emptyStateMessage: '현재 위험 이슈가 없습니다.',
        errorMessage: '위험 이슈 정보를 불러오지 못했습니다.',
    }),
    'monthly-guidance-report': createMeta({
        id: 'monthly-guidance-report',
        productGroup: 'reports',
        practitionerLabel: '주기별 계도 리포트',
        workerLabel: '이전 운영주기 작성사항 계도자료',
        developerLabel: 'Monthly Guidance Report',
        description: '이전 운영주기 위험성평가 작성사항을 익명화·종합하여 다음 교육과 조치에 반영합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '주기별 계도 리포트',
        emptyStateMessage: '선택한 기준기간의 분석자료가 없습니다.',
        errorMessage: '주기별 계도자료를 불러오지 못했습니다.',
    }),
    'reports': createMeta({
        id: 'reports',
        productGroup: 'reports',
        practitionerLabel: '근로자 리포트 (관리자 분석)',
        workerLabel: '관리자 분석 리포트',
        developerLabel: 'Reports',
        description: '개인별 분석 결과를 관리자 관점에서 확인하고 운영 주기별 변화·개선이행을 추적합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '근로자 리포트 (관리자 분석)',
        emptyStateMessage: '생성된 리포트가 없습니다.',
        errorMessage: '리포트 처리 중 문제가 발생했습니다. 다시 시도해 주세요.',
    }),
    'feedback': createMeta({
        id: 'feedback',
        productGroup: 'archive',
        practitionerLabel: '운영 제안 및 알림',
        workerLabel: '안내 및 의견',
        developerLabel: '운영 진단 · 피드백',
        description: '개발·운영 진단 모드에서 개선 제안과 전송 상태를 확인합니다.',
        menuVisibleInPractitionerMode: false,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '운영 제안 및 알림',
        emptyStateMessage: '표시할 내용이 없습니다.',
        errorMessage: '정보를 불러오지 못했습니다.',
    }),
    'introduction': createMeta({
        id: 'introduction',
        productGroup: 'dashboard',
        practitionerLabel: 'PSI 브랜드 스토리 · 운영 가치',
        workerLabel: 'PSI 소개',
        developerLabel: 'PSI Brand Story',
        description: 'PSI가 왜 만들어졌고 어떤 보호 가치를 제공하는지 소개합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: 'PSI 브랜드 스토리 · 운영 가치',
        emptyStateMessage: '표시할 소개 내용이 없습니다.',
        errorMessage: '소개 정보를 불러오지 못했습니다.',
    }),
    'individual-report': createMeta({
        id: 'individual-report',
        productGroup: 'reports',
        practitionerLabel: '개인별 작성 경향 분석',
        workerLabel: '관리자용 개인 분석',
        developerLabel: 'Individual Report',
        description: '관리자가 개인별 작성 경향과 운영 주기별 개선 흐름을 확인합니다. 교육 현장에는 직접 공개하지 않습니다.',
        menuVisibleInPractitionerMode: false,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '개인별 작성 경향 분석',
        emptyStateMessage: '표시할 리포트가 없습니다.',
        errorMessage: '리포트를 불러오지 못했습니다.',
    }),
    'a4-education-material': createMeta({
        id: 'a4-education-material', productGroup: 'tbm', practitionerLabel: '위험성평가 교육자료', workerLabel: '위험성평가 교육', developerLabel: 'Risk Assessment Education Studio',
        description: '위험성평가 기록과 교육 원문을 근거로 전파교육용 한 장 자료를 만들고 PDF·PPTX로 저장합니다.', menuVisibleInPractitionerMode: true, menuVisibleInWorkerMode: false, menuVisibleInDeveloperMode: true,
        fallbackTitle: '위험성평가 교육자료', emptyStateMessage: '자료를 추가하거나 기본 보기글로 교육자료를 만들 수 있습니다.', errorMessage: '위험성평가 교육자료 스튜디오를 불러오지 못했습니다.',
    }),
    'ppt-pdf-one-page-summary': createMeta({
        id: 'ppt-pdf-one-page-summary', productGroup: 'tbm', practitionerLabel: '교육자료 통합 경로', workerLabel: '교육 한장요약', developerLabel: 'Education Studio Legacy Route',
        description: '기존 주소를 원페이지 위험성평가 교육자료 스튜디오로 연결합니다.', menuVisibleInPractitionerMode: false, menuVisibleInWorkerMode: false, menuVisibleInDeveloperMode: false,
        fallbackTitle: 'PPT/PDF 한장요약', emptyStateMessage: '요약할 교육자료를 선택해 주세요.', errorMessage: '한장요약 화면을 불러오지 못했습니다.',
    }),
    'admin-training': createMeta({
        id: 'admin-training',
        productGroup: 'tbm',
        practitionerLabel: 'QR/음성 파일럿',
        workerLabel: '교육자료 확인',
        developerLabel: 'Admin Training',
        description: '확정된 원페이지 교육자료를 보조 전달 채널로 시험 운영합니다.',
        menuVisibleInPractitionerMode: false,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '위험성평가 교육자료 관리',
        emptyStateMessage: '등록된 교육자료가 없습니다.',
        errorMessage: '교육자료를 불러오지 못했습니다.',
    }),
    'worker-training': createMeta({
        id: 'worker-training',
        productGroup: 'worker',
        practitionerLabel: '근로자 교육 확인',
        workerLabel: '교육 확인 및 서명 제출',
        developerLabel: 'Worker Training',
        description: '근로자 교육 확인과 서명 제출을 진행합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: true,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '근로자 교육 확인',
        emptyStateMessage: '진행할 교육이 없습니다.',
        errorMessage: '제출에 실패했습니다. 입력 내용을 확인해 주세요.',
    }),
    'safety-behavior-management': createMeta({
        id: 'safety-behavior-management',
        productGroup: 'risk-assessment',
        practitionerLabel: '안전조치 및 개선관리',
        workerLabel: '안전조치 확인',
        developerLabel: 'Safety Behavior Management',
        description: '불안전행동과 개선조치 현황을 관리합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '안전조치 및 개선관리',
        emptyStateMessage: '등록된 조치가 없습니다.',
        errorMessage: '조치 정보를 저장하지 못했습니다.',
    }),
    'safety-inspector': createMeta({
        id: 'safety-inspector', productGroup: 'risk-assessment',
        practitionerLabel: '사진점검 · 개선관리', workerLabel: '현장점검 확인', developerLabel: 'Safety Inspector',
        description: '사진과 설명을 근거로 관찰을 검토하고 개선·재점검을 기록합니다.',
        menuVisibleInPractitionerMode: true, menuVisibleInWorkerMode: false, menuVisibleInDeveloperMode: true,
        fallbackTitle: '사진점검 · 개선관리', emptyStateMessage: '새 점검에 사진과 설명을 등록해 주세요.',
        errorMessage: '점검 기록을 불러오지 못했습니다. 다시 확인해 주세요.',
    }),
    'safety-compliance-hub': createMeta({
        id: 'safety-compliance-hub',
        productGroup: 'risk-assessment',
        practitionerLabel: '사진점검 · 지적조치',
        workerLabel: '현장 상황 확인',
        developerLabel: 'Unified Field Inspection Hub',
        description: '사진점검·즉시개선, 원청·외부 지적사항, 불안전행동·코칭을 한 창구에서 통합 처리합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '사진점검 · 지적조치',
        emptyStateMessage: '등록된 현장 상황이 없습니다.',
        errorMessage: '현장 상황을 불러오지 못했습니다.',
    }),
    'survey-intelligence': createMeta({
        id: 'survey-intelligence',
        productGroup: 'analytics',
        practitionerLabel: '근로자 의견 분석',
        workerLabel: '의견 확인',
        developerLabel: 'Survey Intelligence',
        description: '근로자 의견과 현장 반응 데이터를 분석합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '근로자 의견 분석',
        emptyStateMessage: '분석할 의견 데이터가 없습니다.',
        errorMessage: '의견 분석을 불러오지 못했습니다.',
    }),
    'settings': createMeta({
        id: 'settings',
        productGroup: 'archive',
        practitionerLabel: '환경 · ERP · 권한',
        workerLabel: '설정',
        developerLabel: 'Settings',
        description: '현장·공종 기본정보, ERP 연계 항목 및 운영 권한 설정을 관리합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: true,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '환경 · ERP · 권한',
        emptyStateMessage: '설정 항목이 없습니다.',
        errorMessage: '설정 정보를 불러오지 못했습니다.',
    }),
    'field-context-input': createMeta({
        id: 'field-context-input',
        productGroup: 'tbm',
        practitionerLabel: '현장 상황 등록',
        workerLabel: '오늘 현장 상황 입력',
        developerLabel: 'Field Context Input',
        description: '작업 전 현장 상황을 입력합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: true,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '현장 상황 등록',
        emptyStateMessage: '아직 등록된 현장 상황이 없습니다.',
        errorMessage: '현장 상황 저장에 실패했습니다.',
    }),
    'intervention-coaching': createMeta({
        id: 'intervention-coaching',
        productGroup: 'tbm',
        practitionerLabel: '안전 코칭 관리',
        workerLabel: '코칭 확인',
        developerLabel: 'Intervention Coaching',
        description: '안전 코칭 계획과 이행 상태를 관리합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '안전 코칭 관리',
        emptyStateMessage: '진행 중인 코칭이 없습니다.',
        errorMessage: '코칭 정보를 불러오지 못했습니다.',
    }),
    'judgment-tagging-input': createMeta({
        id: 'judgment-tagging-input',
        productGroup: 'risk-assessment',
        practitionerLabel: '판단 기준 입력',
        workerLabel: '판단 입력',
        developerLabel: 'Judgment Tagging Input',
        description: '판단 기준 데이터를 입력하고 검토합니다.',
        menuVisibleInPractitionerMode: true,
        menuVisibleInWorkerMode: false,
        menuVisibleInDeveloperMode: true,
        fallbackTitle: '판단 기준 입력',
        emptyStateMessage: '입력된 판단 기준이 없습니다.',
        errorMessage: '판단 기준 저장에 실패했습니다.',
    }),
};

export const getRouteMeta = (page: Page): RouteMeta => {
    const meta = routeMetaMap[page];
    const copy = getAssessmentCycleCopy(readAssessmentCycleFromStorage());

    return {
        ...meta,
        practitionerLabel: getCycleAwareRouteLabel(page, meta.practitionerLabel, copy),
        workerLabel: page === 'monthly-guidance-report'
            ? `${copy.previousCycleLabel} 작성사항 계도자료`
            : meta.workerLabel,
        description: getCycleAwareRouteDescription(page, meta.description, copy),
        fallbackTitle: page === 'monthly-guidance-report' ? copy.reportLabel : meta.fallbackTitle,
        emptyStateMessage: page === 'monthly-guidance-report'
            ? `선택한 ${copy.basisLabel}의 분석자료가 없습니다.`
            : meta.emptyStateMessage,
        errorMessage: page === 'monthly-guidance-report'
            ? `${copy.reportLabel}를 불러오지 못했습니다.`
            : meta.errorMessage,
    };
};

export const getRouteLabel = (page: Page, mode: UiAudienceMode): string => {
    const meta = getRouteMeta(page);
    if (mode === 'developer') return meta.developerLabel;
    if (mode === 'worker') return meta.workerLabel;
    return meta.practitionerLabel;
};

export const isRouteVisibleInMode = (page: Page, mode: UiAudienceMode): boolean => {
    const meta = getRouteMeta(page);
    if (mode === 'developer') return meta.menuVisibleInDeveloperMode;
    if (mode === 'worker') return meta.menuVisibleInWorkerMode;
    return meta.menuVisibleInPractitionerMode;
};

// Contextual report links are available without adding a context-free sidebar entry.
export const isRouteAccessibleInMode = (page: Page, mode: UiAudienceMode): boolean =>
    (page === 'individual-report' && mode === 'practitioner') || isRouteVisibleInMode(page, mode);

const PRODUCT_GROUP_LABEL_MAP: Record<ProductGroup, string> = {
    'dashboard': '경영 · 안전보건 거버넌스',
    'risk-assessment': '현장 핵심 업무',
    'analytics': '인원 · 사례 · 증빙',
    'archive': '시스템',
    'tbm': '전파교육',
    'reports': '증빙 리포트',
    'worker': '근로자',
};

const PAGE_HEADER_HIDDEN_MAP: Partial<Record<Page, boolean>> = {
    'dashboard': true,
    'safety-nexus': true,
    'sapa-defense-center': true,
    'worker-training': true,
    'ocr-analysis': true,
    'accident-bigdata': true,
    'safety-inspector': true,
    'education-return': true,
    'safety-compliance-hub': true,
    'safety-behavior-management': true,
    'site-issue-management': true,
    'worker-management': true,
    'reports': true,
    'settings': true,
};

export const getProductGroupLabel = (group: ProductGroup): string =>
    PRODUCT_GROUP_LABEL_MAP[group] || '현장 관제';

export const shouldShowPageHeader = (page: Page): boolean =>
    PAGE_HEADER_HIDDEN_MAP[page] !== true;
