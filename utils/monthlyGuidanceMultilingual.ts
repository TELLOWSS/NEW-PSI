import type { WorkerRecord } from '../types';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import { getWorkerUuidValues, normalizeNationality } from './workerIdentity';
import { PSI_RA_02_Q2_OPTIONS } from './psiRa02V22';
import { buildWorkerSuggestionAnalytics, type WorkerSuggestionAnalytics } from './workerSuggestionIntake';

export type GuidanceLanguageCode =
    | 'ko'
    | 'en'
    | 'vi'
    | 'zh'
    | 'km'
    | 'id'
    | 'ru'
    | 'mn'
    | 'my'
    | 'th'
    | 'kk'
    | 'uz';

export const GUIDANCE_LANGUAGE_CODES: readonly GuidanceLanguageCode[] = [
    'ko',
    'en',
    'vi',
    'zh',
    'km',
    'id',
    'ru',
    'mn',
    'my',
    'th',
    'kk',
    'uz',
] as const;

export type GuidanceHazardKey =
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
    | 'other';

export interface GuidanceLanguageSpec {
    code: GuidanceLanguageCode;
    nativeName: string;
    labelKo: string;
    locale: string;
    fontFamily: string;
    lineHeight: number;
    wordBreak: 'normal' | 'keep-all';
    overflowWrap: 'break-word' | 'anywhere';
    fontScale: number;
    reviewBadge: '사전 검증' | '자동 교차검수';
    ui: {
        sheetBadge: string;
        title: string;
        topHazardsTitle: string;
        voiceTitle: string;
        growthTitle: string;
        promiseTitle: string;
        promiseText: string;
        emergencyTitle: string;
        stop: string;
        evacuate: string;
        report: string;
        voiceSummary: (proposals: number, immediate: number, categoryLabel: string) => string;
        voiceEmpty: string;
        growthSummary: (rate: number, submitted: number) => string;
        growthPraise: string;
        footerNotice: string;
    };
    categories: Record<string, string>;
    hazards: Record<GuidanceHazardKey, { label: string; action: string }>;
}

const KO_FONT = "'Pretendard', 'Noto Sans KR', 'Malgun Gothic', sans-serif";
const LATIN_FONT = "'Noto Sans', 'Inter', Arial, sans-serif";
const CYRILLIC_FONT = "'Noto Sans', 'Segoe UI', Arial, sans-serif";

export const GUIDANCE_LANGUAGE_SPECS: Record<GuidanceLanguageCode, GuidanceLanguageSpec> = {
    ko: {
        code: 'ko',
        nativeName: '한국어',
        labelKo: '한국어',
        locale: 'ko-KR',
        fontFamily: KO_FONT,
        lineHeight: 1.46,
        wordBreak: 'keep-all',
        overflowWrap: 'break-word',
        fontScale: 1,
        reviewBadge: '사전 검증',
        ui: {
            sheetBadge: '한 장으로 보는 이달의 안전',
            title: '작업 전 이것만 꼭 확인하세요',
            topHazardsTitle: '이달의 핵심 위험 TOP 3',
            voiceTitle: '여러분의 의견 반영',
            growthTitle: '함께 만드는 안전 성장',
            promiseTitle: '이번 달 우리의 한 줄 약속',
            promiseText: '위험하면 멈추고, 고리 걸고, 바로 말합니다.',
            emergencyTitle: '위험 시 3단계 행동',
            stop: '작업 중지',
            evacuate: '안전한 곳 대피',
            report: '관리자 즉시 보고',
            voiceSummary: (p, im, cat) =>
                `제안 ${p}건 접수 · 긴급 ${im}건 우선 확인 (${cat})`,
            voiceEmpty: '불편하거나 위험한 곳은 언제든 적어 주세요.',
            growthSummary: (rate, sub) => `참여율 ${rate}% · 제출 ${sub}건`,
            growthPraise: '직접 적는 습관이 현장을 더 안전하게 만듭니다.',
            footerNotice: '개인 점수·순위 없음 · 현장 안전 교육 전용 자료',
        },
        categories: {
            '시설·가설 보강': '시설·가설 보강',
            '장비·신호·통제': '장비·신호·통제',
            '보호구·자재 지급': '보호구·자재 지급',
            '작업환경·정리정돈': '작업환경·정리정돈',
            '현장 소통·제도': '현장 소통·제도',
            '일반 안전 의견': '일반 안전 의견',
        },
        hazards: {
            fall: { label: '추락', action: '안전고리를 먼저 걸고 난간을 확인합니다.' },
            'falling-object': { label: '낙하물', action: '하부 통제선과 공구 낙하방지줄을 확인합니다.' },
            caught: { label: '끼임·말림', action: '기계 정지 확인 후 손을 넣습니다.' },
            crushed: { label: '깔림·중량물', action: '인양물 아래 서지 말고 유도원을 따릅니다.' },
            collapse: { label: '붕괴·무너짐', action: '비계·거푸집 고정 상태를 작업 전 점검합니다.' },
            electric: { label: '감전·전기', action: '젖은 손 금지, 전선 피복과 차단기를 봅니다.' },
            fire: { label: '화재·불티', action: '소화기 비치와 불티 가연물 격리를 확인합니다.' },
            cut: { label: '베임·절단', action: '베임방지 장갑과 공구 안전덮개를 착용합니다.' },
            collision: { label: '충돌·차량', action: '신호수 지시에 따르고 작업반경을 비웁니다.' },
            asphyxia: { label: '질식·밀폐', action: '환기·산소 농도 측정 전 절대 들어가지 않습니다.' },
            heat: { label: '온열·한랭', action: '물·휴식·방한/차양을 수시로 챙깁니다.' },
            'slip-trip': { label: '미끄러짐·넘어짐', action: '물기·자재를 정리하고 천천히 이동합니다.' },
            other: { label: '기타 위험', action: '작업 전 주변 위험요인을 서로 확인합니다.' },
        },
    },
    en: {
        code: 'en',
        nativeName: 'English',
        labelKo: '영어',
        locale: 'en-US',
        fontFamily: LATIN_FONT,
        lineHeight: 1.44,
        wordBreak: 'normal',
        overflowWrap: 'break-word',
        fontScale: 0.96,
        reviewBadge: '사전 검증',
        ui: {
            sheetBadge: 'ONE-PAGE SAFETY GUIDE',
            title: 'Check These Before You Start Work',
            topHazardsTitle: 'Top 3 Key Risks This Month',
            voiceTitle: 'Your Suggestions in Action',
            growthTitle: 'Growing Safer Together',
            promiseTitle: 'Our One-Line Safety Promise',
            promiseText: 'Stop if unsafe, hook your harness, speak up.',
            emergencyTitle: '3 Emergency Steps',
            stop: 'Stop Work',
            evacuate: 'Move to Safety',
            report: 'Report Now',
            voiceSummary: (p, im, cat) =>
                `${p} ideas received · ${im} urgent checked (${cat})`,
            voiceEmpty: 'Share any hazard or idea anytime on your sheet.',
            growthSummary: (rate, sub) => `Participation ${rate}% · ${sub} sheets`,
            growthPraise: 'Writing your own check keeps everyone safer.',
            footerNotice: 'No personal scores or ranking · Safety education only',
        },
        categories: {
            '시설·가설 보강': 'Scaffold & Guardrails',
            '장비·신호·통제': 'Equipment & Signal',
            '보호구·자재 지급': 'PPE & Supplies',
            '작업환경·정리정돈': 'Housekeeping & Air',
            '현장 소통·제도': 'Communication',
            '일반 안전 의견': 'General Safety',
        },
        hazards: {
            fall: { label: 'Falls', action: 'Hook your safety lanyard first and check guardrails.' },
            'falling-object': { label: 'Falling Objects', action: 'Check barricades below, stay clear, and tether tools.' },
            caught: { label: 'Caught-in', action: 'Shut off power and stay clear of rotating parts.' },
            crushed: { label: 'Crushing Load', action: 'Never stand under lifted loads and check supports.' },
            collapse: { label: 'Collapse', action: 'Check scaffold and form bracing and load limits.' },
            electric: { label: 'Electric Shock', action: 'Check cable insulation, leakage breaker, and water first.' },
            fire: { label: 'Fire & Sparks', action: 'Use fire blankets and keep an extinguisher next to you.' },
            cut: { label: 'Cuts & Sharp Tools', action: 'Wear cut-resistant gloves and check tool guards.' },
            collision: { label: 'Vehicle Collision', action: 'Follow the signalman’s directions; avoid blind spots.' },
            asphyxia: { label: 'Confined Gas', action: 'Ventilate and test for gas before entering confined spaces.' },
            heat: { label: 'Heat & Cold', action: 'Drink water, rest, and check work-area temperature often.' },
            'slip-trip': { label: 'Slips & Trips', action: 'Clean up water and materials, and walk slowly.' },
            other: { label: 'Other Hazard', action: 'Stop right away if unsafe and tell your supervisor.' },
        },
    },
    vi: {
        code: 'vi',
        nativeName: 'Tiếng Việt',
        labelKo: '베트남어',
        locale: 'vi-VN',
        fontFamily: LATIN_FONT,
        lineHeight: 1.56,
        wordBreak: 'normal',
        overflowWrap: 'break-word',
        fontScale: 0.94,
        reviewBadge: '사전 검증',
        ui: {
            sheetBadge: 'AN TOÀN 1 TRANG',
            title: 'Kiểm tra ngay trước khi làm việc',
            topHazardsTitle: '3 nguy cơ chính tháng này',
            voiceTitle: 'Ý kiến của bạn đã được lắng nghe',
            growthTitle: 'Cùng nhau an toàn hơn',
            promiseTitle: 'Lời hứa an toàn tháng này',
            promiseText: 'Thấy nguy hiểm: dừng lại, móc dây, báo ngay.',
            emergencyTitle: '3 bước khi có nguy hiểm',
            stop: 'Dừng việc',
            evacuate: 'Tránh nơi an toàn',
            report: 'Báo quản lý ngay',
            voiceSummary: (p, im, cat) =>
                `${p} đề xuất · ${im} việc khẩn ưu tiên (${cat})`,
            voiceEmpty: 'Hãy ghi rõ chỗ nguy hiểm hoặc cần hỗ trợ.',
            growthSummary: (rate, sub) => `Tham gia ${rate}% · ${sub} phiếu`,
            growthPraise: 'Tự viết phiếu giúp cả đội an toàn hơn.',
            footerNotice: 'Không chấm điểm cá nhân · Chỉ dùng đào tạo an toàn',
        },
        categories: {
            '시설·가설 보강': 'Giàn giáo & lan can',
            '장비·신호·통제': 'Thiết bị & tín hiệu',
            '보호구·자재 지급': 'Bảo hộ & vật tư',
            '작업환경·정리정돈': 'Vệ sinh & môi trường',
            '현장 소통·제도': 'Trao đổi hiện trường',
            '일반 안전 의견': 'Ý kiến an toàn chung',
        },
        hazards: {
            fall: { label: 'Ngã cao', action: 'Móc dây an toàn trước rồi kiểm tra lan can an toàn.' },
            'falling-object': { label: 'Vật rơi', action: 'Kiểm tra rào chắn phía dưới và buộc dây chống rơi dụng cụ.' },
            caught: { label: 'Kẹp, cuốn máy', action: 'Tắt máy hoàn toàn rồi mới đưa tay vào.' },
            crushed: { label: 'Đè nặng', action: 'Không vào dưới vật đang cẩu và kiểm tra thanh chống đỡ.' },
            collapse: { label: 'Sập đổ', action: 'Kiểm tra cố định giàn giáo, chống đỡ và tải trọng.' },
            electric: { label: 'Điện giật', action: 'Kiểm tra vỏ dây điện, aptomat chống giật và chỗ ẩm ướt.' },
            fire: { label: 'Cháy, tia lửa', action: 'Dùng bạt chống cháy và để bình chữa cháy ngay bên cạnh.' },
            cut: { label: 'Bị cắt / đâm', action: 'Đeo găng tay chống cắt và kiểm tra chụp bảo vệ dụng cụ.' },
            collision: { label: 'Va chạm xe', action: 'Di chuyển theo người ra hiệu (xi-nhan), tránh điểm mù.' },
            asphyxia: { label: 'Ngạt khí', action: 'Thông gió và đo khí trước khi vào không gian kín.' },
            heat: { label: 'Nắng nóng, lạnh', action: 'Uống nước, nghỉ giải lao và kiểm tra nhiệt độ nơi làm.' },
            'slip-trip': { label: 'Trơn trượt / vấp ngã', action: 'Dọn gọn vật liệu, chỗ ướt và đi chậm.' },
            other: { label: 'Nguy cơ khác', action: 'Cùng tổ kiểm tra rủi ro xung quanh trước.' },
        },
    },
    zh: {
        code: 'zh',
        nativeName: '中文(简体)',
        labelKo: '중국어',
        locale: 'zh-CN',
        fontFamily: "'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif",
        lineHeight: 1.52,
        wordBreak: 'normal',
        overflowWrap: 'break-word',
        fontScale: 1,
        reviewBadge: '사전 검증',
        ui: {
            sheetBadge: '一页安全提示',
            title: '作业前务必确认这几项',
            topHazardsTitle: '本月三大重点风险',
            voiceTitle: '大家意见已落实',
            growthTitle: '携手共同进步',
            promiseTitle: '本月一句安全承诺',
            promiseText: '遇险即停、先挂安全钩、及时报告。',
            emergencyTitle: '紧急三步法',
            stop: '停止作业',
            evacuate: '撤离至安全区',
            report: '立即报告',
            voiceSummary: (p, im, cat) =>
                `收到建议${p}条 · 紧急核查${im}条（${cat}）`,
            voiceEmpty: '发现隐患或建议请随时写在记录表上。',
            growthSummary: (rate, sub) => `参与率 ${rate}% · 提交 ${sub} 份`,
            growthPraise: '亲笔填写记录让现场更安全。',
            footerNotice: '不公开个人分数与排名 · 仅用于安全教育',
        },
        categories: {
            '시설·가설 보강': '脚手架与护栏',
            '장비·신호·통제': '设备与信号',
            '보호구·자재 지급': '劳保与物资',
            '작업환경·정리정돈': '环境与整理',
            '현장 소통·제도': '现场沟通',
            '일반 안전 의견': '一般安全建议',
        },
        hazards: {
            fall: { label: '高处坠落', action: '先挂好安全带（高挂低用），检查防护栏杆。' },
            'falling-object': { label: '物体打击', action: '吊物下严禁站人，确认警戒线并系牢工具防坠绳。' },
            caught: { label: '机械挤压', action: '停机断电，严禁靠近转动部位。' },
            crushed: { label: '重物倾压', action: '吊物下严禁进入，确认支撑稳固。' },
            collapse: { label: '坍塌失稳', action: '检查脚手架及支撑的固定与荷载。' },
            electric: { label: '触电风险', action: '先检查电缆破损、漏电保护器和积水。' },
            fire: { label: '火灾火花', action: '作业旁备好防火毯和灭火器。' },
            cut: { label: '割伤刺伤', action: '佩戴防割手套，检查工具防护罩。' },
            collision: { label: '车辆碰撞', action: '听从信号员指挥，避开视觉盲区。' },
            asphyxia: { label: '窒息缺氧', action: '通风并测气合格前严禁进入有限空间。' },
            heat: { label: '高温严寒', action: '及时补水休息，做好防暑保暖。' },
            'slip-trip': { label: '滑倒绊倒', action: '及时清理杂物，湿滑地面慢行。' },
            other: { label: '其他风险', action: '作业前与班组共同排查隐患。' },
        },
    },
    km: {
        code: 'km',
        nativeName: 'ភាសាខ្មែរ',
        labelKo: '크메르어(캄보디아)',
        locale: 'km-KH',
        fontFamily: "'Noto Sans Khmer', 'Khmer UI', 'Leelawadee UI', sans-serif",
        lineHeight: 1.72,
        wordBreak: 'normal',
        overflowWrap: 'anywhere',
        fontScale: 0.94,
        reviewBadge: '자동 교차검수',
        ui: {
            sheetBadge: 'សុវត្ថិភាព ១ ទំព័រ',
            title: 'សូមពិនិត្យមុនពេលចាប់ផ្តើមការងារ',
            topHazardsTitle: 'ហានិភ័យសំខាន់ ៣ ខែនេះ',
            voiceTitle: 'មតិរបស់អ្នកត្រូវបានស្តាប់',
            growthTitle: 'រីកចម្រើនសុវត្ថិភាពរួមគ្នា',
            promiseTitle: 'ការសន្យាសុវត្ថិភាព',
            promiseText: 'គ្រោះថ្នាក់៖ ឈប់ ភ្ជាប់ខ្សែ និងរាយការណ៍ភ្លាម។',
            emergencyTitle: '៣ ជំហានពេលមានអាសន្ន',
            stop: 'ឈប់ធ្វើការ',
            evacuate: 'ទៅកន្លែងសុវត្ថិភាព',
            report: 'រាយការណ៍ភ្លាម',
            voiceSummary: (p, im, cat) =>
                `សំណើ ${p} · បន្ទាន់ ${im} (${cat})`,
            voiceEmpty: 'សូមសរសេរចំណុចគ្រោះថ្នាក់នៅលើសន្លឹក។',
            growthSummary: (rate, sub) => `ចូលរួម ${rate}% · ${sub} សន្លឹក`,
            growthPraise: 'ការសរសេរដោយខ្លួនឯងជួយការពារក្រុម។',
            footerNotice: 'គ្មានពិន្ទុបុគ្គល · សម្រាប់បណ្តុះបណ្តាលសុវត្ថិភាព',
        },
        categories: {
            '시설·가설 보강': 'រន្ទា និងរបាំង',
            '장비·신호·통제': 'ម៉ាស៊ីន និងសញ្ញា',
            '보호구·자재 지급': 'ឧបករណ៍ការពារ',
            '작업환경·정리정돈': 'បរិស្ថាន និងសណ្តាប់ធ្នាប់',
            '현장 소통·제도': 'ការទំនាក់ទំនង',
            '일반 안전 의견': 'មតិសុវត្ថិភាពទូទៅ',
        },
        hazards: {
            fall: { label: 'ធ្លាក់ពីទីខ្ពស់', action: 'ថ្ពក់ខ្សែសុវត្ថិភាពជាមុន និងពិនិត្យបង្កាន់ដៃការពារ។' },
            'falling-object': { label: 'វត្ថុធ្លាក់', action: 'ពិនិត្យខ្សែហាមចូលខាងក្រោម និងចងខ្សែការពារឧបករណ៍ធ្លាក់។' },
            caught: { label: 'កៀប ឬរុំជាប់', action: 'បិទភ្លើងជាមុន និងនៅឱ្យឆ្ងាយពីផ្នែកកំពុងវិល។' },
            crushed: { label: 'វត្ថុធ្ងន់សង្កត់', action: 'កុំចូលក្រោមរបស់លើក និងពិនិត្យជើងទម្រ។' },
            collapse: { label: 'បាក់រលំ', action: 'ពិនិត្យការចងភ្ជាប់រន្ទា ជើងទម្រ និងទម្ងន់ផ្ទុក។' },
            electric: { label: 'ឆក់អគ្គិសនី', action: 'ពិនិត្យសំបកខ្សែភ្លើង ឌីសង់ទ័រការពារឆក់ និងកន្លែងសើម។' },
            fire: { label: 'ភ្លើងឆេះ ឬផ្ទុះ', action: 'ដាក់កម្រាលការពារផ្កាភ្លើង និងបំពង់ពន្លត់អគ្គិភ័យនៅជិត។' },
            cut: { label: 'មុត ឬត្រូវចាក់', action: 'ពាក់ស្រោមដៃការពារមុត និងពិនិត្យគម្របការពារឧបករណ៍។' },
            collision: { label: 'ប៉ះទង្គិចយាន', action: 'ធ្វើតាមអ្នកផ្ដល់សញ្ញា និងចៀសកន្លែងមើលមិនឃើញ។' },
            asphyxia: { label: 'ថប់ដង្ហើម', action: 'បង្ហូរខ្យល់ចេញចូល និងវាស់ឧស្ម័ន មុនចូលកន្លែងបិទជិត។' },
            heat: { label: 'ក្តៅ ឬត្រជាក់ខ្លាំង', action: 'ផឹកទឹក សម្រាកតាមពេល និងពិនិត្យអាកាសធាតុ។' },
            'slip-trip': { label: 'រអិល និងជំពប់', action: 'សម្អាតផ្លូវដើរ ដើរយឺតៗកន្លែងសើម។' },
            other: { label: 'ហានិភ័យផ្សេង', action: 'បើឃើញគ្រោះថ្នាក់ ឈប់ធ្វើការ និងប្រាប់ប្រធានភ្លាម។' },
        },
    },
    id: {
        code: 'id',
        nativeName: 'Bahasa Indonesia',
        labelKo: '인도네시아어',
        locale: 'id-ID',
        fontFamily: LATIN_FONT,
        lineHeight: 1.5,
        wordBreak: 'normal',
        overflowWrap: 'break-word',
        fontScale: 0.94,
        reviewBadge: '사전 검증',
        ui: {
            sheetBadge: 'PANDUAN AMAN 1 HALAMAN',
            title: 'Cek Ini Sebelum Mulai Bekerja',
            topHazardsTitle: '3 Bahaya Utama Bulan Ini',
            voiceTitle: 'Usulan Anda Ditindaklanjuti',
            growthTitle: 'Tumbuh Lebih Aman Bersama',
            promiseTitle: 'Janji Keselamatan Satu Baris',
            promiseText: 'Bahaya: berhenti, kaitkan tali, lapor segera.',
            emergencyTitle: '3 Langkah Darurat',
            stop: 'Stop Kerja',
            evacuate: 'Menuju Aman',
            report: 'Lapor Segera',
            voiceSummary: (p, im, cat) =>
                `${p} usulan · ${im} prioritas dicek (${cat})`,
            voiceEmpty: 'Tulis bahaya atau saran kapan saja di formulir.',
            growthSummary: (rate, sub) => `Partisipasi ${rate}% · ${sub} lembar`,
            growthPraise: 'Menulis sendiri membuat seluruh tim lebih aman.',
            footerNotice: 'Tanpa nilai pribadi · Khusus edukasi keselamatan',
        },
        categories: {
            '시설·가설 보강': 'Perancah & Pagar',
            '장비·신호·통제': 'Alat & Sinyal',
            '보호구·자재 지급': 'APD & Perlengkapan',
            '작업환경·정리정돈': 'Kebersihan & Udara',
            '현장 소통·제도': 'Komunikasi Lapangan',
            '일반 안전 의견': 'Saran Aman Umum',
        },
        hazards: {
            fall: { label: 'Jatuh Tinggi', action: 'Kaitkan pengait pengaman dulu lalu cek pagar pengaman.' },
            'falling-object': { label: 'Benda Jatuh', action: 'Cek barikade bawah dan ikat tali pengaman alat.' },
            caught: { label: 'Terjepit Mesin', action: 'Matikan listrik dan jauhi bagian yang berputar.' },
            crushed: { label: 'Tertimpa Beban', action: 'Jangan masuk ke bawah beban angkat dan cek penopang.' },
            collapse: { label: 'Runtuh', action: 'Cek penguncian perancah dan batas beban.' },
            electric: { label: 'Tersengat Listrik', action: 'Cek kondisi kabel, ELCB/anti-setrum, dan area basah dulu.' },
            fire: { label: 'Api & Percikan', action: 'Siapkan selimut api dan APAR di dekat area kerja.' },
            cut: { label: 'Tersayat / tertusuk', action: 'Pakai sarung tangan tahan potong dan cek pelindung alat.' },
            collision: { label: 'Tabrakan Alat', action: 'Ikuti aba-aba petugas sinyal (flagman) dan hindari titik buta.' },
            asphyxia: { label: 'Kekurangan oksigen / gas', action: 'Pastikan ventilasi dan ukur gas sebelum masuk ruang terbatas.' },
            heat: { label: 'Panas & Dingin', action: 'Minum air, istirahat, dan sering cek suhu area kerja.' },
            'slip-trip': { label: 'Terpeleset', action: 'Rapikan material, bersihkan air, dan jalan pelan.' },
            other: { label: 'Bahaya Lain', action: 'Segera berhenti jika bahaya dan lapor ke pengawas.' },
        },
    },
    ru: {
        code: 'ru',
        nativeName: 'Русский',
        labelKo: '러시아어',
        locale: 'ru-RU',
        fontFamily: CYRILLIC_FONT,
        lineHeight: 1.48,
        wordBreak: 'normal',
        overflowWrap: 'break-word',
        fontScale: 0.91,
        reviewBadge: '자동 교차검수',
        ui: {
            sheetBadge: 'ПАМЯТКА НА 1 ЛИСТ',
            title: 'Проверьте перед началом работы',
            topHazardsTitle: 'Топ-3 риска этого месяца',
            voiceTitle: 'Ваши предложения учтены',
            growthTitle: 'Растём безопаснее вместе',
            promiseTitle: 'Обещание безопасности',
            promiseText: 'Опасно — стоп, пристегнитесь и сообщите.',
            emergencyTitle: '3 шага при опасности',
            stop: 'Стоп работа',
            evacuate: 'В безопасное место',
            report: 'Срочно сообщить',
            voiceSummary: (p, im, cat) =>
                `Предложений: ${p} · срочно: ${im} (${cat})`,
            voiceEmpty: 'Сообщайте об опасностях в своём листе.',
            growthSummary: (rate, sub) => `Участие ${rate}% · ${sub} листов`,
            growthPraise: 'Личная запись делает работу безопаснее.',
            footerNotice: 'Без личных баллов · Только обучение безопасности',
        },
        categories: {
            '시설·가설 보강': 'Леса и ограждения',
            '장비·신호·통제': 'Техника и сигналы',
            '보호구·자재 지급': 'СИЗ и материалы',
            '작업환경·정리정돈': 'Порядок и воздух',
            '현장 소통·제도': 'Связь на участке',
            '일반 안전 의견': 'Общие предложения',
        },
        hazards: {
            fall: { label: 'Падение', action: 'Сначала пристегните страховочную привязь, проверьте ограждения.' },
            'falling-object': { label: 'Падение груза', action: 'Проверьте ограждение внизу и тросик для инструмента.' },
            caught: { label: 'Защемление / наматывание', action: 'Отключите питание, не приближайтесь к вращающимся частям.' },
            crushed: { label: 'Раздавливание', action: 'Не входите под груз, слушайте сигнальщика.' },
            collapse: { label: 'Обрушение', action: 'Проверьте крепления лесов, опор и нагрузку.' },
            electric: { label: 'Удар током', action: 'Сначала проверьте изоляцию кабелей, УЗО и влагу.' },
            fire: { label: 'Пожар, искры', action: 'Держите рядом огнетушитель и огнестойкое полотно.' },
            cut: { label: 'Порезы', action: 'Носите перчатки от порезов и проверяйте кожухи.' },
            collision: { label: 'Столкновение', action: 'Выполняйте команды сигнальщика, избегайте слепых зон.' },
            asphyxia: { label: 'Нехватка воздуха', action: 'Проветрите замкнутое пространство и замерьте газы до входа.' },
            heat: { label: 'Жара и холод', action: 'Пейте воду, делайте перерывы, следите за температурой.' },
            'slip-trip': { label: 'Поскальзывание / спотыкание', action: 'Уберите воду и материалы, идите медленно.' },
            other: { label: 'Другой риск', action: 'При опасности остановите работу и сообщите руководителю.' },
        },
    },
    mn: {
        code: 'mn',
        nativeName: 'Монгол',
        labelKo: '몽골어',
        locale: 'mn-MN',
        fontFamily: CYRILLIC_FONT,
        lineHeight: 1.5,
        wordBreak: 'normal',
        overflowWrap: 'break-word',
        fontScale: 0.91,
        reviewBadge: '자동 교차검수',
        ui: {
            sheetBadge: '1 ХУУДАС АЮУЛГҮЙН ЗААВАР',
            title: 'Ажил эхлэхээс өмнө шалгана уу',
            topHazardsTitle: 'Энэ сарын гол 3 эрсдэл',
            voiceTitle: 'Таны саналыг тусгалаа',
            growthTitle: 'Хамтдаа аюулгүй өсөх',
            promiseTitle: 'Нэг мөр аюулгүйн амлалт',
            promiseText: 'Аюултай бол зогсоод, оосор зүүж, мэдэгд.',
            emergencyTitle: 'Аюулын үеийн 3 алхам',
            stop: 'Ажил зогсоох',
            evacuate: 'Аюулгүй газар',
            report: 'Шууд мэдэгдэх',
            voiceSummary: (p, im, cat) =>
                `Санал ${p} · яаралтай ${im} (${cat})`,
            voiceEmpty: 'Аюултай зүйлсийг хуудсандаа чөлөөтэй бичээрэй.',
            growthSummary: (rate, sub) => `Оролцоо ${rate}% · ${sub} хуудас`,
            growthPraise: 'Өөрөө бичих нь багийн аюулгүй байдлыг нэмнэ.',
            footerNotice: 'Хувийн оноогүй · Зөвхөн аюулгүй байдлын сургалт',
        },
        categories: {
            '시설·가설 보강': 'Шат ба хашлага',
            '장비·신호·통제': 'Техник ба дохио',
            '보호구·자재 지급': 'Хамгаалах хэрэгсэл',
            '작업환경·정리정돈': 'Орчин ба цэвэрлэгээ',
            '현장 소통·제도': 'Талбайн харилцаа',
            '일반 안전 의견': 'Нийтлэг санал',
        },
        hazards: {
            fall: { label: 'Өндрөөс унах', action: 'Эхлээд аюулгүйн бүсний дэгээгээ бэхэлж, хашлагыг шалгаарай.' },
            'falling-object': { label: 'Дээрээс юм унах', action: 'Доод талын хамгаалалтын тууз, багажны оосрыг шалгаарай.' },
            caught: { label: 'Хавчуулагдах / ороогдох', action: 'Төхөөрөмжийг бүрэн зогсоосны дараа шалга.' },
            crushed: { label: 'Дарагдах', action: 'Өргөлтийн бүсээс хол байж, дохиочийг дага.' },
            collapse: { label: 'Нурах', action: 'Түр хийц, тулгуурын бэхэлгээ болон даацыг шалгаарай.' },
            electric: { label: 'Цахилгаанд цохиулах', action: 'Эхлээд утасны бүрээс, алдагдал таслагч, нойтон хэсгийг шалга.' },
            fire: { label: 'Гал, оч', action: 'Оч хаах бүтээлэг болон гал унтраагуурыг хажуудаа байлга.' },
            cut: { label: 'Зүсэх, хатгах', action: 'Зүсэлтээс хамгаалах бээлий өмсөж, багажны хаалтыг шалга.' },
            collision: { label: 'Техник, тээвэрт мөргүүлэх', action: 'Дохиочны зааврыг дагаж, эргэлтээс зайл.' },
            asphyxia: { label: 'Амьсгал боогдох / хорт хий', action: 'Агааржуулалт, хүчилтөрөгч шалгаагүй бол бүү ор.' },
            heat: { label: 'Халуун, хүйтэн', action: 'Ус ууж, амарч, ажлын орчны температурыг тогтмол шалга.' },
            'slip-trip': { label: 'Халтирах / бүдэрч унах', action: 'Ус, илүүдэл материалаа цэгцэлж, аажуухан яваарай.' },
            other: { label: 'Бусад эрсдэл', action: 'Аюултай бол ажлаа зогсоод удирдлагадаа шууд мэдэгд.' },
        },
    },
    my: {
        code: 'my',
        nativeName: 'မြန်မာ',
        labelKo: '미얀마어',
        locale: 'my-MM',
        fontFamily: "'Noto Sans Myanmar', 'Myanmar Text', sans-serif",
        lineHeight: 1.78,
        wordBreak: 'normal',
        overflowWrap: 'anywhere',
        fontScale: 0.92,
        reviewBadge: '자동 교차검수',
        ui: {
            sheetBadge: '၁ မျက်နှာ လုံခြုံရေး',
            title: 'အလုပ်မစမီ ဤအချက်များ စစ်ဆေးပါ',
            topHazardsTitle: 'ယခုလ အဓိက အန္တရာယ် ၃ မျိုး',
            voiceTitle: 'သင့်အကြံပြုချက်များ ဆောင်ရွက်မှု',
            growthTitle: 'အတူတူ လုံခြုံစွာ တိုးတက်မယ်',
            promiseTitle: 'လုံခြုံရေး ကတိတစ်ကြောင်း',
            promiseText: 'အန္တရာယ်ရှိလျှင် ရပ်ပါ၊ ကြိုးချိတ်ပါ၊ အမြန်သတင်းပို့ပါ။',
            emergencyTitle: 'အရေးပေါ် အဆင့် ၃ ဆင့်',
            stop: 'အလုပ်ရပ်ပါ',
            evacuate: 'လုံခြုံရာရွှေ့ပါ',
            report: 'ချက်ချင်းတိုင်ကြားပါ',
            voiceSummary: (p, im, cat) =>
                `အကြံပြု ${p} ခု · အရေးကြီး ${im} ခု (${cat})`,
            voiceEmpty: 'အန္တရာယ်ရှိသောနေရာကို စာရွက်တွင် ရေးပါ။',
            growthSummary: (rate, sub) => `ပါဝင်မှု ${rate}% · ${sub} ရွက်`,
            growthPraise: 'ကိုယ်တိုင်ရေးခြင်းဖြင့် အဖွဲ့လုံခြုံမည်။',
            footerNotice: 'ကိုယ်ရေးအမှတ် မပါ · သင်တန်းအတွက်သာ',
        },
        categories: {
            '시설·가설 보강': 'ငြမ်းနှင့် လက်ရန်း',
            '장비·신호·통제': 'စက်နှင့် အချက်ပြ',
            '보호구·자재 지급': 'ကာကွယ်ရေးပစ္စည်း',
            '작업환경·정리정돈': 'သန့်ရှင်းရေးနှင့် လေဝင်ထွက်',
            '현장 소통·제도': 'လုပ်ငန်းခွင် ဆက်သွယ်မှု',
            '일반 안전 의견': 'အထွေထွေ လုံခြုံရေး',
        },
        hazards: {
            fall: { label: 'ပြုတ်ကျခြင်း', action: 'ဘေးကင်းရေးခါးပတ်ချိတ်ကို အရင်ချိတ်ပြီး လက်ရန်းကို စစ်ဆေးပါ။' },
            'falling-object': { label: 'ပစ္စည်းကျခြင်း', action: 'အောက်ဘက် ကန့်သတ်မျဉ်းနှင့် ကိရိယာ ပြုတ်ကျကာကွယ်ကြိုးကို စစ်ဆေးပါ။' },
            caught: { label: 'ညပ်ခြင်း / ရစ်ပတ်ခြင်း', action: 'ပါဝါပိတ်ပြီး လည်ပတ်နေသော အစိတ်အပိုင်းမှ ဝေးဝေးနေပါ။' },
            crushed: { label: 'ပိမိခြင်း', action: 'အလေးချိန်အောက်မဝင်ဘဲ အချက်ပြသူ လမ်းညွှန်အတိုင်းလိုက်ပါ။' },
            collapse: { label: 'ပြိုကျခြင်း', action: 'ငြမ်း၊ ထောက်တိုင်များ ခိုင်ခံ့မှုနှင့် ဝန်အားကို စစ်ဆေးပါ။' },
            electric: { label: 'ဓာတ်လိုက်ခြင်း', action: 'မီးကြိုးပေါက်ပြဲမှု၊ ဘရိတ်ကာနှင့် ရေစိုနေရာကို အရင်စစ်ပါ။' },
            fire: { label: 'မီးလောင်ခြင်း', action: 'မီးပွားကာအခင်းနှင့် မီးသတ်ဆေးဘူးကို အနီးတွင်ထားပါ။' },
            cut: { label: 'ပြတ်ရှ / စူးမိခြင်း', action: 'ပြတ်ရှကာ လက်အိတ်ဝတ်ပြီး ကိရိယာအကာအဖုံးကို စစ်ပါ။' },
            collision: { label: 'ယာဉ်တိုက်ခြင်း', action: 'အချက်ပြသူ လမ်းညွှန်အတိုင်းသွားပြီး မြင်ကွင်းကွယ်ရာမှ ရှောင်ပါ။' },
            asphyxia: { label: 'အသက်ရှူကျပ်ခြင်း / ဓာတ်ငွေ့', action: 'ပိတ်လှောင်နေရာ မဝင်မီ လေဝင်ထွက်နှင့် ဓာတ်ငွေ့ကို အရင်စစ်ပါ။' },
            heat: { label: 'အပူ၊ အအေးဒဏ်', action: 'ရေသောက်၊ နားချိန်ယူပြီး လုပ်ငန်းခွင် အပူချိန်ကို မကြာခဏ စစ်ပါ။' },
            'slip-trip': { label: 'ချော်လဲခြင်း', action: 'ရေနှင့် ပစ္စည်းများရှင်းပြီး စိုနေရာတွင် ဖြည်းဖြည်းသွားပါ။' },
            other: { label: 'အခြားအန္တရာယ်', action: 'အန္တရာယ်ရှိလျှင် ချက်ချင်းရပ်ပြီး တာဝန်ခံထံ အကြောင်းကြားပါ။' },
        },
    },
    th: {
        code: 'th',
        nativeName: 'ไทย',
        labelKo: '태국어',
        locale: 'th-TH',
        fontFamily: "'Noto Sans Thai', 'Leelawadee UI', Tahoma, sans-serif",
        lineHeight: 1.72,
        wordBreak: 'normal',
        overflowWrap: 'anywhere',
        fontScale: 0.94,
        reviewBadge: '자동 교차검수',
        ui: {
            sheetBadge: 'คู่มือปลอดภัย 1 หน้า',
            title: 'ตรวจสิ่งเหล่านี้ก่อนเริ่มงาน',
            topHazardsTitle: '3 ความเสี่ยงสำคัญเดือนนี้',
            voiceTitle: 'เสียงของคุณถูกนำไปปรับใช้',
            growthTitle: 'เติบโตอย่างปลอดภัยไปด้วยกัน',
            promiseTitle: 'คำมั่นปลอดภัยหนึ่งบรรทัด',
            promiseText: 'พบอันตราย: หยุด เกี่ยวสาย แจ้งทันที',
            emergencyTitle: '3 ขั้นตอนฉุกเฉิน',
            stop: 'หยุดงาน',
            evacuate: 'ไปจุดปลอดภัย',
            report: 'แจ้งหัวหน้าทันที',
            voiceSummary: (p, im, cat) =>
                `ข้อเสนอ ${p} เรื่อง · เร่งด่วน ${im} (${cat})`,
            voiceEmpty: 'เขียนจุดเสี่ยงหรือข้อเสนอในแบบฟอร์มได้เลย',
            growthSummary: (rate, sub) => `มีส่วนร่วม ${rate}% · ${sub} แผ่น`,
            growthPraise: 'การเขียนเองช่วยให้ทั้งทีมปลอดภัยขึ้น',
            footerNotice: 'ไม่มีคะแนนรายบุคคล · เพื่อการอบรมความปลอดภัย',
        },
        categories: {
            '시설·가설 보강': 'นั่งร้านและราวกันตก',
            '장비·신호·통제': 'เครื่องจักรและสัญญาณ',
            '보호구·자재 지급': 'อุปกรณ์ป้องกัน',
            '작업환경·정리정돈': 'ความสะอาดและอากาศ',
            '현장 소통·제도': 'การสื่อสารหน้างาน',
            '일반 안전 의견': 'ข้อเสนอทั่วไป',
        },
        hazards: {
            fall: { label: 'ตกจากที่สูง', action: 'เกี่ยวสายกันตกก่อน และตรวจราวกันตก' },
            'falling-object': { label: 'ของตกหล่น', action: 'ตรวจแนวกั้นด้านล่าง และคล้องสายกันตกเครื่องมือ' },
            caught: { label: 'ถูกหนีบ / ดึงพัน', action: 'ตัดไฟก่อน และอย่าเข้าใกล้ส่วนที่หมุน' },
            crushed: { label: 'ของหนักทับ', action: 'ห้ามเข้าใต้ของที่กำลังยก และตรวจจุดค้ำยัน' },
            collapse: { label: 'พังถล่ม', action: 'ตรวจการยึดนั่งร้าน ค้ำยัน และน้ำหนักบรรทุก' },
            electric: { label: 'ไฟฟ้าดูด', action: 'ตรวจสภาพสายไฟ เบรกเกอร์กันไฟรั่ว และพื้นเปียกก่อน' },
            fire: { label: 'ไฟไหม้ สะเก็ดไฟ', action: 'วางผ้ากันสะเก็ดไฟ และถังดับเพลิงไว้ใกล้จุดทำงาน' },
            cut: { label: 'ของมีคมบาด', action: 'สวมถุงมือกันบาด และตรวจฝาครอบนิรภัยเครื่องมือ' },
            collision: { label: 'รถเฉี่ยวชน', action: 'ทำตามสัญญาณผู้ให้สัญญาณ และเลี่ยงจุดอับสายตา' },
            asphyxia: { label: 'ขาดอากาศหายใจ', action: 'ระบายอากาศและวัดก๊าซ ก่อนเข้าพื้นที่อับอากาศ' },
            heat: { label: 'ร้อนจัด หนาวจัด', action: 'ดื่มน้ำ พักเป็นระยะ ตรวจอุณหภูมิหน้างาน' },
            'slip-trip': { label: 'ลื่นล้ม สะดุด', action: 'เก็บของให้เรียบร้อย เดินช้า ๆ บนพื้นเปียก' },
            other: { label: 'ความเสี่ยงอื่น', action: 'พบอันตรายให้หยุดงาน และแจ้งหัวหน้างานทันที' },
        },
    },
    kk: {
        code: 'kk',
        nativeName: 'Қазақша',
        labelKo: '카자흐어',
        locale: 'kk-KZ',
        fontFamily: CYRILLIC_FONT,
        lineHeight: 1.5,
        wordBreak: 'normal',
        overflowWrap: 'break-word',
        fontScale: 0.91,
        reviewBadge: '자동 교차검수',
        ui: {
            sheetBadge: '1 БЕТ ҚАУІПСІЗДІК НҰСҚАУЫ',
            title: 'Жұмыс алдында осыны тексеріңіз',
            topHazardsTitle: 'Осы айдың басты 3 қаупі',
            voiceTitle: 'Ұсыныстарыңыз ескерілді',
            growthTitle: 'Бірге қауіпсіз өсеміз',
            promiseTitle: 'Бір жол қауіпсіздік уәдесі',
            promiseText: 'Қауіп болса — тоқта, белдік тақ, хабарла.',
            emergencyTitle: 'Қауіп кезіндегі 3 қадам',
            stop: 'Тоқтату',
            evacuate: 'Қауіпсіз орын',
            report: 'Дереу хабарлау',
            voiceSummary: (p, im, cat) =>
                `Ұсыныс: ${p} · шұғыл: ${im} (${cat})`,
            voiceEmpty: 'Қауіпті жерлерді параққа жазыңыз.',
            growthSummary: (rate, sub) => `Қатысу ${rate}% · ${sub} парақ`,
            growthPraise: 'Өзіңіз жазу бүкіл топты қорғайды.',
            footerNotice: 'Жеке баға жоқ · Тек қауіпсіздік оқуына',
        },
        categories: {
            '시설·가설 보강': 'Төсем және қоршау',
            '장비·신호·통제': 'Техника және белгі',
            '보호구·자재 지급': 'Қорғаныс құралдары',
            '작업환경·정리정돈': 'Тазалық және ауа',
            '현장 소통·제도': 'Алаң байланысы',
            '일반 안전 의견': 'Жалпы ұсыныстар',
        },
        hazards: {
            fall: { label: 'Биіктен құлау', action: 'Алдымен қорғаныс белдігін іліп, қоршауды тексеріңіз.' },
            'falling-object': { label: 'Заттардың құлауы', action: 'Қоршау мен құралдың сақтандыру бауын тексеріңіз.' },
            caught: { label: 'Қыстырылу / оралып қалу', action: 'Токты сөндіріп, айналмалы бөлікке жоламаңыз.' },
            crushed: { label: 'Ауыр жүк басып қалу', action: 'Көтеру аймағынан аулақ бол, белгі берушіні тыңда.' },
            collapse: { label: 'Опырылу', action: 'Тіректердің бекітілуін және жүктемені тексеріңіз.' },
            electric: { label: 'Ток соғу', action: 'Алдымен сым оқшаулауын, УЗО мен ылғалды тексеріңіз.' },
            fire: { label: 'Өрт, ұшқын', action: 'Отқа төзімді жапқыш пен өрт сөндіргішті жақын ұстаңыз.' },
            cut: { label: 'Кесілу', action: 'Кесілуден қорғайтын қолғап киіп, құрал қаптамасын тексеріңіз.' },
            collision: { label: 'Соқтығысу', action: 'Сигнал беруші нұсқауымен жүріп, көрінбейтін аймақтан сақтаныңыз.' },
            asphyxia: { label: 'Тұншығу', action: 'Жабық кеңістікке кірмес бұрын желдетіп, газды өлшеңіз.' },
            heat: { label: 'Ыстық пен суық', action: 'Су ішіп, үзіліс жасап, ауа температурасын жиі тексеріңіз.' },
            'slip-trip': { label: 'Тайып / сүрініп құлау', action: 'Су мен заттарды жинап, баяу жүріңіз.' },
            other: { label: 'Басқа қауіп', action: 'Қауіпті болса, дереу тоқтап басшыға хабарлаңыз.' },
        },
    },
    uz: {
        code: 'uz',
        nativeName: "O'zbekcha",
        labelKo: '우즈베크어',
        locale: 'uz-UZ',
        fontFamily: LATIN_FONT,
        lineHeight: 1.5,
        wordBreak: 'normal',
        overflowWrap: 'break-word',
        fontScale: 0.94,
        reviewBadge: '자동 교차검수',
        ui: {
            sheetBadge: '1 SAHIFA XAVFSIZLIK',
            title: 'Ish boshlashdan oldin tekshiring',
            topHazardsTitle: 'Shu oyning asosiy 3 xavfi',
            voiceTitle: 'Takliflaringiz inobatga olindi',
            growthTitle: 'Birga xavfsizroq o‘samiz',
            promiseTitle: 'Bir qator xavfsizlik va’dasi',
            promiseText: 'Xavf bo‘lsa: to‘xtang, kamarni iling, xabar bering.',
            emergencyTitle: 'Xavf paytida 3 qadam',
            stop: 'Ishni to‘xtat',
            evacuate: 'Xavfsiz joyga',
            report: 'Darhol xabar ber',
            voiceSummary: (p, im, cat) =>
                `${p} ta taklif · ${im} ta shoshilinch (${cat})`,
            voiceEmpty: 'Xavfli joylarni varaqda erkin yozing.',
            growthSummary: (rate, sub) => `Ishtirok ${rate}% · ${sub} varaq`,
            growthPraise: 'O‘zingiz yozish jamoani yanada xavfsiz qiladi.',
            footerNotice: 'Shaxsiy ball yo‘q · Faqat xavfsizlik ta’limi uchun',
        },
        categories: {
            '시설·가설 보강': 'Havoza va to‘siqlar',
            '장비·신호·통제': 'Texnika va signal',
            '보호구·자재 지급': 'Himoya vositalari',
            '작업환경·정리정돈': 'Tozalik va havo',
            '현장 소통·제도': 'Maydon aloqasi',
            '일반 안전 의견': 'Umumiy takliflar',
        },
        hazards: {
            fall: { label: 'Balandlikdan yiqilish', action: 'Avval xavfsizlik kamarini iling va to‘siqni tekshiring.' },
            'falling-object': { label: 'Buyumlar tushishi', action: 'Pastki to‘siqni va asbob himoya ipini tekshiring.' },
            caught: { label: 'Qisilib / o‘ralib qolish', action: 'Tekshirishdan oldin uskunani to‘liq to‘xtating.' },
            crushed: { label: 'Bosib qolish', action: 'Ko‘tarish hududidan uzoq turing, signalchiga quloq soling.' },
            collapse: { label: 'Qulash', action: 'Havoza mahkamlanishi va yuklamani tekshiring.' },
            electric: { label: 'Elektr toki urishi', action: 'Avval sim izolyatsiyasi, UZO va namlikni tekshiring.' },
            fire: { label: 'Yong‘in, uchqun', action: 'Olovga chidamli yopqich va o‘t o‘chirgichni yaqin tuting.' },
            cut: { label: 'Kesilish', action: 'Kesilishdan himoya qo‘lqopi kiying, asbob qopqog‘ini tekshiring.' },
            collision: { label: 'To‘qnashuv', action: 'Signalchi ishorasi bilan yuring, ko‘rinmas hududga kirmang.' },
            asphyxia: { label: 'Bo‘g‘ilish', action: 'Yopiq joyga kirishdan oldin shamollating va gazni o‘lchang.' },
            heat: { label: 'Issiq va sovuq', action: 'Suv iching, tanaffus qiling, haroratni tez-tez tekshiring.' },
            'slip-trip': { label: 'Sirpanish / qoqilish', action: 'Yo‘lni tozalang, ho‘l joyda sekin yuring.' },
            other: { label: 'Boshqa xavf', action: 'Xavf bo‘lsa darhol to‘xtang va rahbarga xabar bering.' },
        },
    },
};

const HAZARD_LABEL_BY_KEY = new Map<string, string>(
    PSI_RA_02_Q2_OPTIONS.map((opt) => [opt.key, opt.labelKo]),
);

const VALID_HAZARD_KEYS = new Set<GuidanceHazardKey>([
    'fall',
    'falling-object',
    'caught',
    'crushed',
    'collapse',
    'electric',
    'fire',
    'cut',
    'collision',
    'asphyxia',
    'heat',
    'slip-trip',
    'other',
]);

const HAZARD_TEXT_RULES: readonly [GuidanceHazardKey, RegExp][] = [
    ['fall', /추락|떨어|고소|개구부|단부/],
    ['falling-object', /낙하|비래|물체/],
    ['caught', /끼임|협착|말림/],
    ['crushed', /깔림|중량물|압사/],
    ['collapse', /붕괴|무너|도괴/],
    ['electric', /감전|누전|전기/],
    ['fire', /화재|폭발|불티|용접/],
    ['cut', /베임|찔림|절단/],
    ['collision', /충돌|부딪|차량/],
    ['asphyxia', /질식|밀폐|유해가스/],
    ['heat', /온열|혹서|한랭|열사|동상/],
    ['slip-trip', /미끄러|넘어|전도/],
];

export interface StandardizedHazardStat {
    key: GuidanceHazardKey;
    riskName: string;
    count: number;
    relatedWorkTypes: string[];
    guidanceMessage: string;
}

export interface NationalityGrowthRow {
    nationality: string;
    isMinorityGroup: boolean;
    rosterTotal: number;
    submitted: number;
    notSubmitted: number;
    participationRate: number;
    completionRate: number | null;
    level3Rate: number | null;
    prevParticipationRate: number | null;
    deltaParticipation: number | null;
    proposals: number;
}

export interface MonthlyGuidanceInsights {
    uniqueWorkerCount: number;
    submittedCount: number;
    notSubmittedCount: number;
    rosterTotal: number;
    participationRate: number;
    prevParticipationRate: number | null;
    deltaParticipation: number | null;
    topHazards: StandardizedHazardStat[];
    nationalityRows: NationalityGrowthRow[];
    minorityNationalitiesCount: number;
    voice: WorkerSuggestionAnalytics;
}

function extractRecordHazards(record: WorkerRecord): GuidanceHazardKey[] {
    const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
    const found = new Set<GuidanceHazardKey>();

    const pushIfValid = (raw: unknown) => {
        const k = String(raw || '').trim().toLowerCase() as GuidanceHazardKey;
        if (VALID_HAZARD_KEYS.has(k)) found.add(k);
    };

    if (Array.isArray(record.ra02Metadata?.q2SelectedHazards)) {
        for (const h of record.ra02Metadata.q2SelectedHazards) pushIfValid(h);
    }
    if (Array.isArray(meta.standardHazards)) {
        for (const h of meta.standardHazards) pushIfValid(h);
    }

    // Fallback strictly to Q2 handwritten answer text — NEVER OCR review metadata (`weakAreas` / `suggestions`).
    if (found.size === 0 && Array.isArray(record.handwrittenAnswers)) {
        const q2 = record.handwrittenAnswers
            .filter((a) => String(a?.questionNumber ?? '').match(/[1-5]/)?.[0] === '2')
            .map((a) => `${a.koreanTranslation || ''} ${a.answerText || ''}`)
            .join(' ');
        if (q2.trim()) {
            for (const [k, re] of HAZARD_TEXT_RULES) {
                if (re.test(q2)) found.add(k);
            }
        }
    }
    return Array.from(found);
}

/**
 * Count unique workers without merging homonyms by name alone.
 */
export function countUniqueWorkersSafely(records: readonly WorkerRecord[]): number {
    const keys = new Set<string>();
    for (const r of records) {
        const uuids = getWorkerUuidValues(r);
        if (uuids.length === 1) {
            keys.add(`u:${uuids[0]}`);
            continue;
        }
        const meta = (r.psiBigDataMeta || {}) as Record<string, unknown>;
        const rosterNo = String(meta.rosterNo || '').trim();
        const site = String(r.siteId || meta.siteId || '').trim();
        const trade = String(r.jobField || '').trim();
        if (rosterNo && site) {
            keys.add(`r:${site}:${String(r.date || '').slice(0, 7)}:${trade}:${rosterNo}`);
            continue;
        }
        keys.add(`rec:${String(r.id || Math.random())}`);
    }
    return keys.size;
}

export function buildStandardHazardTop(records: readonly WorkerRecord[], limit = 5): StandardizedHazardStat[] {
    const map = new Map<GuidanceHazardKey, { count: number; workTypes: Set<string> }>();
    for (const record of records) {
        if (isNonSubmittedRecord(record)) continue;
        const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
        if (String(meta.submissionCompleteness || '') === 'full_blank') continue;
        for (const key of extractRecordHazards(record)) {
            if (key === 'other') continue;
            const entry = map.get(key) || { count: 0, workTypes: new Set<string>() };
            entry.count += 1;
            entry.workTypes.add(String(record.jobField || '미분류 공종').trim() || '미분류 공종');
            map.set(key, entry);
        }
    }
    return Array.from(map.entries())
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, limit)
        .map(([key, info]) => {
            const label = HAZARD_LABEL_BY_KEY.get(key) || GUIDANCE_LANGUAGE_SPECS.ko.hazards[key].label;
            return {
                key,
                riskName: label,
                count: info.count,
                relatedWorkTypes: Array.from(info.workTypes).slice(0, 4),
                guidanceMessage: GUIDANCE_LANGUAGE_SPECS.ko.hazards[key].action,
            };
        });
}

function normalizeDisplayNationality(raw?: string | null): string {
    const clean = String(raw || '').trim();
    if (!clean || clean === '미확인' || clean === '미상' || clean.toUpperCase() === 'UNKNOWN') return '미확인';
    return normalizeNationality(clean);
}

/**
 * Group nationalities with fewer than 5 records into `기타·소수 국적` to prevent
 * re-identification in comparison tables while keeping individual language cards printable.
 */
export function buildNationalityGrowthRows(
    records: readonly WorkerRecord[],
    previousRecords: readonly WorkerRecord[],
    voice: WorkerSuggestionAnalytics,
    minorityThreshold = 5,
): { rows: NationalityGrowthRow[]; minorityNationalitiesCount: number } {
    const proposalsByNat = new Map<string, number>();
    for (const item of voice.items) {
        const nat = normalizeDisplayNationality(item.nationality);
        proposalsByNat.set(nat, (proposalsByNat.get(nat) || 0) + 1);
    }

    type Bucket = {
        submitted: number;
        notSubmitted: number;
        completionSum: number;
        completionCount: number;
        level3Positive: number;
        level3Valid: number;
        proposals: number;
    };
    const emptyBucket = (): Bucket => ({
        submitted: 0,
        notSubmitted: 0,
        completionSum: 0,
        completionCount: 0,
        level3Positive: 0,
        level3Valid: 0,
        proposals: 0,
    });

    const accumulate = (list: readonly WorkerRecord[], includeProposals: boolean) => {
        const map = new Map<string, Bucket>();
        for (const r of list) {
            const nat = normalizeDisplayNationality(r.nationality);
            const b = map.get(nat) || emptyBucket();
            if (isNonSubmittedRecord(r)) {
                b.notSubmitted += 1;
            } else {
                b.submitted += 1;
                const meta = (r.psiBigDataMeta || {}) as Record<string, unknown>;
                const comp = meta.completionRate;
                if (typeof comp === 'number' && Number.isFinite(comp)) {
                    b.completionSum += comp > 1 ? comp : comp * 100;
                    b.completionCount += 1;
                }
                const sp = meta.specificityLevel;
                if (typeof sp === 'number' && [1, 2, 3].includes(sp)) {
                    b.level3Valid += 1;
                    if (sp === 3) b.level3Positive += 1;
                }
            }
            map.set(nat, b);
        }
        if (includeProposals) {
            for (const [nat, count] of proposalsByNat) {
                const b = map.get(nat) || emptyBucket();
                b.proposals = count;
                map.set(nat, b);
            }
        }
        return map;
    };

    const curMap = accumulate(records, true);
    const prevMap = accumulate(previousRecords, false);

    const majorRows: NationalityGrowthRow[] = [];
    const minority = emptyBucket();
    let prevMinoritySub = 0;
    let prevMinorityTotal = 0;
    let minorityNationalitiesCount = 0;

    for (const [nat, b] of curMap.entries()) {
        const rosterTotal = b.submitted + b.notSubmitted;
        if (rosterTotal === 0) continue;
        const p = prevMap.get(nat);
        const pTotal = p ? p.submitted + p.notSubmitted : 0;

        if (nat === '미확인' || rosterTotal < minorityThreshold) {
            minorityNationalitiesCount += 1;
            minority.submitted += b.submitted;
            minority.notSubmitted += b.notSubmitted;
            minority.completionSum += b.completionSum;
            minority.completionCount += b.completionCount;
            minority.level3Positive += b.level3Positive;
            minority.level3Valid += b.level3Valid;
            minority.proposals += b.proposals;
            if (p) {
                prevMinoritySub += p.submitted;
                prevMinorityTotal += pTotal;
            }
            continue;
        }

        const participationRate = Math.round((1000 * b.submitted) / rosterTotal) / 10;
        const prevParticipationRate = pTotal > 0 ? Math.round((1000 * p!.submitted) / pTotal) / 10 : null;
        majorRows.push({
            nationality: nat,
            isMinorityGroup: false,
            rosterTotal,
            submitted: b.submitted,
            notSubmitted: b.notSubmitted,
            participationRate,
            completionRate: b.completionCount > 0 ? Math.round((10 * b.completionSum) / b.completionCount) / 10 : null,
            level3Rate: b.level3Valid > 0 ? Math.round((1000 * b.level3Positive) / b.level3Valid) / 10 : null,
            prevParticipationRate,
            deltaParticipation:
                prevParticipationRate === null ? null : Math.round((participationRate - prevParticipationRate) * 10) / 10,
            proposals: b.proposals,
        });
    }

    majorRows.sort((a, b) => b.rosterTotal - a.rosterTotal);

    const minTotal = minority.submitted + minority.notSubmitted;
    if (minTotal > 0) {
        const rate = Math.round((1000 * minority.submitted) / minTotal) / 10;
        const prevRate = prevMinorityTotal > 0 ? Math.round((1000 * prevMinoritySub) / prevMinorityTotal) / 10 : null;
        majorRows.push({
            nationality: '기타·소수 국적',
            isMinorityGroup: true,
            rosterTotal: minTotal,
            submitted: minority.submitted,
            notSubmitted: minority.notSubmitted,
            participationRate: rate,
            completionRate:
                minority.completionCount > 0 ? Math.round((10 * minority.completionSum) / minority.completionCount) / 10 : null,
            level3Rate:
                minority.level3Valid > 0 ? Math.round((1000 * minority.level3Positive) / minority.level3Valid) / 10 : null,
            prevParticipationRate: prevRate,
            deltaParticipation: prevRate === null ? null : Math.round((rate - prevRate) * 10) / 10,
            proposals: minority.proposals,
        });
    }

    return { rows: majorRows, minorityNationalitiesCount };
}

export function buildMonthlyGuidanceInsights(
    records: readonly WorkerRecord[],
    previousRecords: readonly WorkerRecord[] = [],
): MonthlyGuidanceInsights {
    const submittedCount = records.filter((r) => !isNonSubmittedRecord(r)).length;
    const notSubmittedCount = records.length - submittedCount;
    const rosterTotal = records.length;
    const participationRate = rosterTotal > 0 ? Math.round((1000 * submittedCount) / rosterTotal) / 10 : 0;
    const prevSubmittedCount = previousRecords.filter((r) => !isNonSubmittedRecord(r)).length;
    const prevParticipationRate = previousRecords.length > 0
        ? Math.round((1000 * prevSubmittedCount) / previousRecords.length) / 10
        : null;
    const deltaParticipation = prevParticipationRate === null
        ? null
        : Math.round((participationRate - prevParticipationRate) * 10) / 10;
    const voice = buildWorkerSuggestionAnalytics(records);
    const topHazards = buildStandardHazardTop(records, 5);
    const { rows: nationalityRows, minorityNationalitiesCount } = buildNationalityGrowthRows(
        records,
        previousRecords,
        voice,
    );
    return {
        uniqueWorkerCount: countUniqueWorkersSafely(records),
        submittedCount,
        notSubmittedCount,
        rosterTotal,
        participationRate,
        prevParticipationRate,
        deltaParticipation,
        topHazards,
        nationalityRows,
        minorityNationalitiesCount,
        voice,
    };
}
