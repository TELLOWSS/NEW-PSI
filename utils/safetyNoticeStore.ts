import { normalizeNationality } from './workerIdentity';
import type { SafetyNoticeTranslation } from './safetyNoticeTranslations';

export type SafetyNoticePriority = 'emergency' | 'priority' | 'info';
export type SafetyNoticeScope = 'all' | 'trade' | 'team' | 'admin';
export type SafetyNoticeAckChannel = 'qr_mobile' | 'tbm_kiosk' | 'admin_panel';

export interface SafetyNoticeAck {
  id: string;
  workerName: string;
  teamName: string;
  tradeName: string;
  languageCode: string;
  acknowledgedAt: string;
  channel: SafetyNoticeAckChannel;
}

export interface SafetyNotice {
  id: string;
  title: string;
  body: string;
  priority: SafetyNoticePriority;
  scope: SafetyNoticeScope;
  scopeLabel: string;
  authorName: string;
  siteName: string;
  createdAt: string;
  expiresAt?: string;
  pinned: boolean;
  targetHeadcount: number;
  archived?: boolean;
  templateId?: string;
  translations?: Record<string, SafetyNoticeTranslation>;
  acks: SafetyNoticeAck[];
}

export interface CreateSafetyNoticeInput {
  title: string;
  body: string;
  priority: SafetyNoticePriority;
  scope: SafetyNoticeScope;
  scopeLabel?: string;
  authorName?: string;
  siteName?: string;
  expiresAt?: string;
  pinned?: boolean;
  targetHeadcount?: number;
  templateId?: string;
  translations?: Record<string, SafetyNoticeTranslation>;
}

export interface SafetyNoticeLanguageOption {
  code: string;
  flag: string;
  label: string;
  nativeLabel: string;
  speechLang: string;
  koreanLeadIn: string;
  urgentBadge: string;
  priorityBadge: string;
  infoBadge: string;
  screenTitle: string;
  speakLabel: string;
  stopSpeakLabel: string;
  nameLabel: string;
  namePlaceholder: string;
  teamLabel: string;
  teamPlaceholder: string;
  confirmButton: string;
  confirmedHeading: string;
  confirmedDetail: string;
  receiptCodeLabel: string;
  targetLabel: string;
  siteLabel: string;
}

export const SAFETY_NOTICE_STORAGE_KEY = 'psi_field_safety_notices_v1';
export const SAFETY_NOTICE_SEEDED_KEY = 'psi_field_safety_notices_seeded_v1';
export const PSI_SAFETY_NOTICES_UPDATED_EVENT = 'psi:safety-notices-updated';
export const PSI_OPEN_SAFETY_NOTICE_DRAWER_EVENT = 'psi:open-safety-notice-drawer';

export const SAFETY_NOTICE_PRIORITY_META: Record<
  SafetyNoticePriority,
  { label: string; shortLabel: string; emoji: string; order: number }
> = {
  emergency: { label: '긴급 · 작업중지', shortLabel: '긴급', emoji: '🔴', order: 0 },
  priority: { label: '중요 · 당일 핵심', shortLabel: '중요', emoji: '🟠', order: 1 },
  info: { label: '일반 안전안내', shortLabel: '일반', emoji: '🔵', order: 2 },
};

export const SAFETY_NOTICE_SCOPE_LABELS: Record<SafetyNoticeScope, string> = {
  all: '전 현장 근로자',
  trade: '공종별 지정',
  team: '팀·반별 지정',
  admin: '현장 관리자 전용',
};

export const SAFETY_NOTICE_TEMPLATES: ReadonlyArray<{
  id: string;
  label: string;
  priority: SafetyNoticePriority;
  scope: SafetyNoticeScope;
  scopeLabel: string;
  title: string;
  body: string;
  targetHeadcount: number;
}> = [
  {
    id: 'high_wind',
    label: '강풍 양중주의',
    priority: 'emergency',
    scope: 'trade',
    scopeLabel: '타워크레인·철골·갱폼',
    title: '순간풍속 10m/s 초과 시 양중·외부 인양 즉시 중지',
    body: '오후 강풍 예보에 따라 타워크레인 및 고소작업대 상부 작업을 수시 점검하고, 돌풍 감지 시 작업중지 후 지상 대피하십시오.',
    targetHeadcount: 35,
  },
  {
    id: 'fall_prevention',
    label: '고소작업 추락예방',
    priority: 'priority',
    scope: 'all',
    scopeLabel: '전 현장 고소·개구부',
    title: '비계·작업발판 안전대 2중 걸이 체결 및 하부 출입통제 철저',
    body: '2m 이상 고소작업 시 반드시 안전대 훅 2중 체결을 확인하고, 하부 낙하물 위험 구역은 2인 1조로 출입통제를 유지하십시오.',
    targetHeadcount: 50,
  },
  {
    id: 'weather_care',
    label: '혹서·혹한기 보건',
    priority: 'priority',
    scope: 'all',
    scopeLabel: '전 현장 근로자',
    title: '기상 급변 대비 휴게·수분섭취 및 2인 1조 상호 관찰 실시',
    body: '어지러움·호흡곤란 등 이상 징후 발생 시 즉시 작업을 멈추고 팀장 및 보건관리자에게 알린 뒤 그늘/온열 휴게실로 이동하십시오.',
    targetHeadcount: 60,
  },
  {
    id: 'fire_watch',
    label: '화기·용접 감시',
    priority: 'info',
    scope: 'trade',
    scopeLabel: '용접·용단·방수 공종',
    title: '화기작업 허가서 확인 및 작업 종료 후 30분 잔불 감시',
    body: '용접·절단 주변 가연물 제거, 불티비산방지포 설치 및 소화기 2대 이상 근접 비치 후 작업을 개시하십시오.',
    targetHeadcount: 24,
  },
];

export const SAFETY_NOTICE_LANGUAGES: readonly SafetyNoticeLanguageOption[] = [
  {
    code: 'ko',
    flag: '🇰🇷',
    label: '한국어',
    nativeLabel: '한국어',
    speechLang: 'ko-KR',
    koreanLeadIn: '한국인 관리자 및 전 현장 근로자 안내입니다.',
    urgentBadge: '긴급 안전 지시',
    priorityBadge: '당일 핵심 공지',
    infoBadge: '현장 안전 안내',
    screenTitle: '현장 안전 공지 확인',
    speakLabel: '음성으로 듣기',
    stopSpeakLabel: '음성 정지',
    nameLabel: '성명 (필수)',
    namePlaceholder: '예: 김안전',
    teamLabel: '소속 팀 / 공종 (선택)',
    teamPlaceholder: '예: 철근 1팀',
    confirmButton: '안전 공지 내용을 확인했습니다',
    confirmedHeading: '안전 공지 확인 완료',
    confirmedDetail: '확인 기록이 안전관리 이력에 정상 반영되었습니다.',
    receiptCodeLabel: '확인 번호',
    targetLabel: '대상',
    siteLabel: '현장',
  },
  {
    code: 'en',
    flag: '🇺🇸',
    label: '영어',
    nativeLabel: 'English',
    speechLang: 'en-US',
    koreanLeadIn: '다음은 영어 안전 공지 안내입니다.',
    urgentBadge: 'URGENT STOP-WORK NOTICE',
    priorityBadge: 'KEY DAILY SAFETY NOTICE',
    infoBadge: 'SITE SAFETY NOTICE',
    screenTitle: 'Site Safety Notice Confirmation',
    speakLabel: 'Listen by Voice',
    stopSpeakLabel: 'Stop Voice',
    nameLabel: 'Full Name (Required)',
    namePlaceholder: 'e.g. John Kim',
    teamLabel: 'Team / Trade (Optional)',
    teamPlaceholder: 'e.g. Rebar Team 1',
    confirmButton: 'I Have Read and Confirmed This Notice',
    confirmedHeading: 'Confirmation Completed',
    confirmedDetail: 'Your acknowledgment has been logged for site safety compliance.',
    receiptCodeLabel: 'Confirmation Code',
    targetLabel: 'Target',
    siteLabel: 'Site',
  },
  {
    code: 'vi',
    flag: '🇻🇳',
    label: '베트남어',
    nativeLabel: 'Tiếng Việt',
    speechLang: 'vi-VN',
    koreanLeadIn: '다음은 베트남어 안전 공지 안내입니다.',
    urgentBadge: 'THÔNG BÁO KHẨN CẤP',
    priorityBadge: 'THÔNG BÁO AN TOÀN QUAN TRỌNG',
    infoBadge: 'HƯỚNG DẪN AN TOÀN',
    screenTitle: 'Xác Nhận Thông Báo An Toàn',
    speakLabel: 'Nghe giọng nói',
    stopSpeakLabel: 'Dừng đọc',
    nameLabel: 'Họ và tên (Bắt buộc)',
    namePlaceholder: 'VD: Nguyen Van A',
    teamLabel: 'Tổ / Hạng mục (Tùy chọn)',
    teamPlaceholder: 'VD: Tổ cốt thép 1',
    confirmButton: 'Tôi đã đọc và xác nhận thông báo này',
    confirmedHeading: 'Đã hoàn tất xác nhận',
    confirmedDetail: 'Lịch sử xác nhận của bạn đã được lưu an toàn.',
    receiptCodeLabel: 'Mã xác nhận',
    targetLabel: 'Đối tượng',
    siteLabel: 'Công trường',
  },
  {
    code: 'zh',
    flag: '🇨🇳',
    label: '중국어',
    nativeLabel: '中文',
    speechLang: 'zh-CN',
    koreanLeadIn: '다음은 중국어 안전 공지 안내입니다.',
    urgentBadge: '紧急安全通知',
    priorityBadge: '今日重点安全通知',
    infoBadge: '现场安全提示',
    screenTitle: '现场安全公告确认',
    speakLabel: '语音播报',
    stopSpeakLabel: '停止播报',
    nameLabel: '姓名 (必填)',
    namePlaceholder: '例: 张安全',
    teamLabel: '班组 / 工种 (选填)',
    teamPlaceholder: '例: 钢筋1组',
    confirmButton: '我已阅读并确认本安全公告',
    confirmedHeading: '已完成安全确认',
    confirmedDetail: '您的确认记录已安全保存至现场管理台账。',
    receiptCodeLabel: '确认编号',
    targetLabel: '对象',
    siteLabel: '工地',
  },
  {
    code: 'th',
    flag: '🇹🇭',
    label: '태국어',
    nativeLabel: 'ไทย',
    speechLang: 'th-TH',
    koreanLeadIn: '다음은 태국어 안전 공지 안내입니다.',
    urgentBadge: 'ประกาศความปลอดภัยฉุกเฉิน',
    priorityBadge: 'ประกาศสำคัญประจำวัน',
    infoBadge: 'คำแนะนำความปลอดภัย',
    screenTitle: 'ยืนยันการรับทราบประกาศความปลอดภัย',
    speakLabel: 'ฟังเสียงอ่าน',
    stopSpeakLabel: 'หยุดเสียง',
    nameLabel: 'ชื่อ-นามสกุล (จำเป็น)',
    namePlaceholder: 'เช่น Somchai',
    teamLabel: 'ทีม / ประเภทงาน',
    teamPlaceholder: 'เช่น ทีมเหล็ก',
    confirmButton: 'รับทราบและยืนยันประกาศนี้แล้ว',
    confirmedHeading: 'ยืนยันเรียบร้อยแล้ว',
    confirmedDetail: 'บันทึกการรับทราบของคุณเข้าสู่ระบบความปลอดภัยแล้ว',
    receiptCodeLabel: 'รหัสยืนยัน',
    targetLabel: 'กลุ่มเป้าหมาย',
    siteLabel: 'หน้างาน',
  },
  {
    code: 'id',
    flag: '🇮🇩',
    label: '인도네시아어',
    nativeLabel: 'Bahasa Indonesia',
    speechLang: 'id-ID',
    koreanLeadIn: '다음은 인도네시아어 안전 공지 안내입니다.',
    urgentBadge: 'PEMBERITAHUAN DARURAT',
    priorityBadge: 'INFO KESELAMATAN PENTING',
    infoBadge: 'PANDUAN KESELAMATAN',
    screenTitle: 'Konfirmasi Pengumuman Keselamatan',
    speakLabel: 'Dengarkan Suara',
    stopSpeakLabel: 'Hentikan Suara',
    nameLabel: 'Nama Lengkap (Wajib)',
    namePlaceholder: 'Contoh: Budi Santoso',
    teamLabel: 'Tim / Pekerjaan',
    teamPlaceholder: 'Contoh: Tim Besi 1',
    confirmButton: 'Saya Sudah Membaca & Menyetujui',
    confirmedHeading: 'Konfirmasi Selesai',
    confirmedDetail: 'Catatan konfirmasi Anda telah tersimpan.',
    receiptCodeLabel: 'Kode Konfirmasi',
    targetLabel: 'Target',
    siteLabel: 'Lokasi',
  },
  {
    code: 'km',
    flag: '🇰🇭',
    label: '캄보디아어',
    nativeLabel: 'ខ្មែរ',
    speechLang: 'km-KH',
    koreanLeadIn: '다음은 캄보디아어 안전 공지 안내입니다.',
    urgentBadge: 'សេចក្តីជូនដំណឹងបន្ទាន់',
    priorityBadge: 'សេចក្តីជូនដំណឹងសុវត្ថិភាពសំខាន់',
    infoBadge: 'ការណែនាំសុវត្ថិភាព',
    screenTitle: 'បញ្ជាក់ការអានសេចក្តីជូនដំណឹងសុវត្ថិភាព',
    speakLabel: 'ស្តាប់សំឡេង',
    stopSpeakLabel: 'បញ្ឈប់សំឡេង',
    nameLabel: 'ឈ្មោះ (ចាំបាច់)',
    namePlaceholder: 'ឧ. Sokha',
    teamLabel: 'ក្រុម / ការងារ',
    teamPlaceholder: 'ឧ. ក្រុមដែក',
    confirmButton: 'ខ្ញុំបានអាន និងបញ្ជាក់រួចរាល់',
    confirmedHeading: 'បានបញ្ជាក់រួចរាល់',
    confirmedDetail: 'កំណត់ត្រារបស់អ្នកត្រូវបានរក្សាទុកដោយជោគជ័យ។',
    receiptCodeLabel: 'លេខកូដបញ្ជាក់',
    targetLabel: 'គោលដៅ',
    siteLabel: 'ការដ្ឋាន',
  },
  {
    code: 'my',
    flag: '🇲🇲',
    label: '미얀마어',
    nativeLabel: 'မြန်မာ',
    speechLang: 'my-MM',
    koreanLeadIn: '다음은 미얀마어 안전 공지 안내입니다.',
    urgentBadge: 'အရေးပေါ် ဘေးကင်းရေး အသိပေးချက်',
    priorityBadge: 'ယနေ့ အရေးကြီး သတိပေးချက်',
    infoBadge: 'ဘေးကင်းရေး လမ်းညွှန်',
    screenTitle: 'ဘေးကင်းရေး အသိပေးချက် အတည်ပြုခြင်း',
    speakLabel: 'အသံဖြင့် နားထောင်ရန်',
    stopSpeakLabel: 'အသံရပ်ရန်',
    nameLabel: 'အမည် (လိုအပ်)',
    namePlaceholder: 'ဥပမာ: Kyaw Min',
    teamLabel: 'အဖွဲ့ / လုပ်ငန်း',
    teamPlaceholder: 'ဥပမာ: သံချည်အဖွဲ့',
    confirmButton: 'ဖတ်ရှုပြီး အတည်ပြုပါသည်',
    confirmedHeading: 'အတည်ပြုပြီးပါပြီ',
    confirmedDetail: 'သင်၏ အတည်ပြုမှတ်တမ်းကို သိမ်းဆည်းပြီးပါပြီ။',
    receiptCodeLabel: 'အတည်ပြုကုဒ်',
    targetLabel: 'ပစ်မှတ်',
    siteLabel: 'လုပ်ငန်းခွင်',
  },
  {
    code: 'uz',
    flag: '🇺🇿',
    label: '우즈베크어',
    nativeLabel: "O'zbekcha",
    speechLang: 'uz-UZ',
    koreanLeadIn: '다음은 우즈베크어 안전 공지 안내입니다.',
    urgentBadge: 'FAVQULODDA XAVFSIZLIK XABARI',
    priorityBadge: 'MUHIM XAVFSIZLIK YOʻRIQNOMASI',
    infoBadge: 'XAVFSIZLIK ESLATMASI',
    screenTitle: "Xavfsizlik e'lonini tasdiqlash",
    speakLabel: 'Ovozli eshitish',
    stopSpeakLabel: "Ovozni to'xtatish",
    nameLabel: 'F.I.Sh. (Majburiy)',
    namePlaceholder: 'Masalan: Alisher',
    teamLabel: 'Jamoa / Ish turi',
    teamPlaceholder: 'Masalan: Armatura 1',
    confirmButton: "O'qib chiqdim va tasdiqlayman",
    confirmedHeading: 'Tasdiqlash yakunlandi',
    confirmedDetail: 'Tasdiqlash yozuvingiz saqlandi.',
    receiptCodeLabel: 'Tasdiq kodi',
    targetLabel: 'Hudud',
    siteLabel: 'Obyekt',
  },
  {
    code: 'ru',
    flag: '🇷🇺',
    label: '러시아어',
    nativeLabel: 'Русский',
    speechLang: 'ru-RU',
    koreanLeadIn: '다음은 러시아어 안전 공지 안내입니다.',
    urgentBadge: 'ЭКСТРЕННОЕ УВЕДОМЛЕНИЕ',
    priorityBadge: 'ВАЖНЫЙ ИНСТРУКТАЖ',
    infoBadge: 'ПРАВИЛА БЕЗОПАСНОСТИ',
    screenTitle: 'Подтверждение уведомления',
    speakLabel: 'Прослушать',
    stopSpeakLabel: 'Остановить',
    nameLabel: 'ФИО (Обязательно)',
    namePlaceholder: 'Например: Иван',
    teamLabel: 'Бригада / Вид работ',
    teamPlaceholder: 'Например: Арматурщики',
    confirmButton: 'Ознакомлен(а) и подтверждаю',
    confirmedHeading: 'Подтверждение сохранено',
    confirmedDetail: 'Ваша отметка об ознакомлении записана в журнал.',
    receiptCodeLabel: 'Код',
    targetLabel: 'Кому',
    siteLabel: 'Объект',
  },
  {
    code: 'ne',
    flag: '🇳🇵',
    label: '네팔어',
    nativeLabel: 'नेपाली',
    speechLang: 'ne-NP',
    koreanLeadIn: '다음은 네팔어 안전 공지 안내입니다.',
    urgentBadge: 'आपत्कालीन सुरक्षा सूचना',
    priorityBadge: 'आजको मुख्य सुरक्षा सूचना',
    infoBadge: 'सुरक्षा जानकारी',
    screenTitle: 'सुरक्षा सूचना प्रमाणीकरण',
    speakLabel: 'आवाज सुन्नुहोस्',
    stopSpeakLabel: 'आवाज रोक्नुहोस्',
    nameLabel: 'पूरा नाम (अनिवार्य)',
    namePlaceholder: 'उदा: राम बहादुर',
    teamLabel: 'समूह / काम',
    teamPlaceholder: 'उदा: रड बाइन्डिङ',
    confirmButton: 'मैले सूचना पढेँ र पुष्टि गरेँ',
    confirmedHeading: 'पुष्टि सम्पन्न भयो',
    confirmedDetail: 'तपाईंको स्वीकृति सुरक्षित रूपमा दर्ता भयो।',
    receiptCodeLabel: 'पुष्टि कोड',
    targetLabel: 'लक्षित समूह',
    siteLabel: 'कार्यस्थल',
  },
  {
    code: 'mn',
    flag: '🇲🇳',
    label: '몽골어',
    nativeLabel: 'Монгол',
    speechLang: 'mn-MN',
    koreanLeadIn: '다음은 몽골어 안전 공지 안내입니다.',
    urgentBadge: 'ЯАРАЛТАЙ АЮУЛГҮЙН МЭДЭГДЭЛ',
    priorityBadge: 'ЧУХАЛ АЮУЛГҮЙН ЗААВАР',
    infoBadge: 'АЮУЛГҮЙ АЖИЛЛАГААНЫ МЭДЭЭ',
    screenTitle: 'Аюулгүйн мэдэгдэл баталгаажуулалт',
    speakLabel: 'Дуугаар сонсох',
    stopSpeakLabel: 'Зогсоох',
    nameLabel: 'Овог нэр (Заавал)',
    namePlaceholder: 'Ж: Бат',
    teamLabel: 'Баг / Ажил',
    teamPlaceholder: 'Ж: Арматурчин',
    confirmButton: 'Танилцаж баталгаажууллаа',
    confirmedHeading: 'Баталгаажуулалт амжилттай',
    confirmedDetail: 'Таны танилцсан бүртгэл амжилттай хадгалагдлаа.',
    receiptCodeLabel: 'Баталгааны код',
    targetLabel: 'Хамрах хүрээ',
    siteLabel: 'Талбай',
  },
];

const getStorage = (): Storage | null => {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const dispatchNoticesUpdated = (): void => {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PSI_SAFETY_NOTICES_UPDATED_EVENT));
};

const createSeedNotices = (): SafetyNotice[] => {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const plus7 = new Date(now.getTime() + 7 * 86400_000).toISOString().slice(0, 10);
  return [
    {
      id: 'notice-seed-fall-01',
      title: '고소작업대·비계 상부 안전대 2중 체결 및 하부 출입통제 철저',
      body: '2m 이상 고소작업 시 안전대 훅 2중 체결 여부를 TBM 직후 상호 확인하고, 하부 낙하물 위험 구간은 출입통제선 및 유도원을 배치하십시오.',
      priority: 'priority',
      scope: 'all',
      scopeLabel: '전 현장 근로자',
      authorName: '현장 안전보건관리자',
      siteName: '전 현장 공통',
      createdAt: `${today}T07:10:00+09:00`,
      expiresAt: plus7,
      pinned: true,
      targetHeadcount: 45,
      acks: [
        {
          id: 'ack-seed-1',
          workerName: '박반장',
          teamName: '형틀 1팀',
          tradeName: '형틀',
          languageCode: 'ko',
          acknowledgedAt: `${today}T07:18:00+09:00`,
          channel: 'tbm_kiosk',
        },
        {
          id: 'ack-seed-2',
          workerName: 'Nguyen Minh',
          teamName: '철근 2팀',
          tradeName: '철근',
          languageCode: 'vi',
          acknowledgedAt: `${today}T07:22:00+09:00`,
          channel: 'qr_mobile',
        },
      ],
    },
    {
      id: 'notice-seed-wind-02',
      title: '오후 강풍 예보 대비 타워크레인 양중 및 자재 결속 사전 점검',
      body: '순간풍속 10m/s 이상 관측 시 즉시 양중을 대기하고 옥외 가설재·거푸집 적재물의 결속 상태를 추가 확인하십시오.',
      priority: 'info',
      scope: 'trade',
      scopeLabel: '타워·양중·철골',
      authorName: '안전보건총괄',
      siteName: '전 현장 공통',
      createdAt: `${today}T07:00:00+09:00`,
      expiresAt: plus7,
      pinned: false,
      targetHeadcount: 25,
      acks: [
        {
          id: 'ack-seed-3',
          workerName: '이신호수',
          teamName: '양중지원반',
          tradeName: '신호수',
          languageCode: 'ko',
          acknowledgedAt: `${today}T07:25:00+09:00`,
          channel: 'admin_panel',
        },
      ],
    },
  ];
};

export const sortSafetyNotices = (items: readonly SafetyNotice[]): SafetyNotice[] =>
  [...items].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    const pDiff = SAFETY_NOTICE_PRIORITY_META[a.priority].order - SAFETY_NOTICE_PRIORITY_META[b.priority].order;
    if (pDiff !== 0) return pDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });

export const readSafetyNotices = (): SafetyNotice[] => {
  const storage = getStorage();
  if (!storage) return createSeedNotices();

  const raw = storage.getItem(SAFETY_NOTICE_STORAGE_KEY);
  const seeded = storage.getItem(SAFETY_NOTICE_SEEDED_KEY) === '1';

  if (raw === null) {
    if (seeded) return [];
    const initial = createSeedNotices();
    try {
      storage.setItem(SAFETY_NOTICE_STORAGE_KEY, JSON.stringify(initial));
      storage.setItem(SAFETY_NOTICE_SEEDED_KEY, '1');
    } catch {
      // ignore storage quota error
    }
    return sortSafetyNotices(initial);
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortSafetyNotices(parsed as SafetyNotice[]);
  } catch {
    return [];
  }
};

export const writeSafetyNotices = (notices: readonly SafetyNotice[]): SafetyNotice[] => {
  const sorted = sortSafetyNotices(notices);
  const storage = getStorage();
  if (storage) {
    storage.setItem(SAFETY_NOTICE_STORAGE_KEY, JSON.stringify(sorted));
    storage.setItem(SAFETY_NOTICE_SEEDED_KEY, '1');
  }
  dispatchNoticesUpdated();
  return sorted;
};

export const isNoticeExpired = (notice: SafetyNotice, todayYmd = new Date().toISOString().slice(0, 10)): boolean => {
  if (!notice.expiresAt) return false;
  return notice.expiresAt < todayYmd;
};

export const getActiveSafetyNotices = (todayYmd = new Date().toISOString().slice(0, 10)): SafetyNotice[] =>
  readSafetyNotices().filter(notice => !notice.archived && !isNoticeExpired(notice, todayYmd));

export const createSafetyNotice = (input: CreateSafetyNoticeInput): SafetyNotice => {
  const created: SafetyNotice = {
    id: `notice-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title.trim(),
    body: input.body.trim(),
    priority: input.priority,
    scope: input.scope,
    scopeLabel: (input.scopeLabel || SAFETY_NOTICE_SCOPE_LABELS[input.scope]).trim(),
    authorName: (input.authorName || '현장 안전관리자').trim(),
    siteName: (input.siteName || '현장 전체').trim(),
    createdAt: new Date().toISOString(),
    expiresAt: input.expiresAt?.trim() || undefined,
    pinned: Boolean(input.pinned) || input.priority === 'emergency',
    targetHeadcount: Math.max(1, Math.round(input.targetHeadcount ?? 40)),
    archived: false,
    templateId: input.templateId,
    translations: input.translations,
    acks: [],
  };
  const current = readSafetyNotices();
  writeSafetyNotices([created, ...current]);
  return created;
};

export const updateSafetyNoticeTranslations = (
  id: string,
  translations: Record<string, SafetyNoticeTranslation>,
): SafetyNotice | null => {
  const current = readSafetyNotices();
  let updated: SafetyNotice | null = null;
  const next = current.map(item => {
    if (item.id !== id) return item;
    updated = {
      ...item,
      translations: {
        ...(item.translations || {}),
        ...translations,
      },
    };
    return updated;
  });
  if (!updated) return null;
  writeSafetyNotices(next);
  return updated;
};

const NATIONALITY_TO_NOTICE_LANG: Record<string, string> = {
  한국: 'ko',
  대한민국: 'ko',
  미국: 'en',
  영어: 'en',
  영국: 'en',
  베트남: 'vi',
  중국: 'zh',
  태국: 'th',
  인도네시아: 'id',
  캄보디아: 'km',
  미얀마: 'my',
  우즈베키스탄: 'uz',
  러시아: 'ru',
  네팔: 'ne',
  몽골: 'mn',
};

export const extractSiteRecommendedLanguages = (
  workerRecords: readonly { nationality?: string }[],
): Array<{ code: string; count: number }> => {
  if (!workerRecords || workerRecords.length === 0) return [];
  const counts = new Map<string, number>();

  for (const record of workerRecords) {
    const normalized = normalizeNationality(String(record.nationality || ''));
    const code = NATIONALITY_TO_NOTICE_LANG[normalized];
    if (code) {
      counts.set(code, (counts.get(code) || 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([code, count]) => ({ code, count }))
    .sort((a, b) => {
      if (a.code === 'ko') return -1;
      if (b.code === 'ko') return 1;
      return b.count - a.count;
    });
};

export const togglePinSafetyNotice = (id: string): SafetyNotice[] => {
  const next = readSafetyNotices().map(n => (n.id === id ? { ...n, pinned: !n.pinned } : n));
  return writeSafetyNotices(next);
};

export const archiveSafetyNotice = (id: string): SafetyNotice[] => {
  const next = readSafetyNotices().map(n => (n.id === id ? { ...n, archived: !n.archived } : n));
  return writeSafetyNotices(next);
};

export const deleteSafetyNotice = (id: string): SafetyNotice[] => {
  const next = readSafetyNotices().filter(n => n.id !== id);
  return writeSafetyNotices(next);
};

export const acknowledgeSafetyNotice = (
  noticeId: string,
  ackInput: Omit<SafetyNoticeAck, 'id' | 'acknowledgedAt'> & { snapshotNotice?: SafetyNotice },
): SafetyNotice | null => {
  const workerName = ackInput.workerName.trim();
  if (!workerName) return null;

  const list = readSafetyNotices();
  let target = list.find(n => n.id === noticeId);
  if (!target && ackInput.snapshotNotice) {
    target = { ...ackInput.snapshotNotice, acks: [] };
    list.unshift(target);
  }
  if (!target) return null;

  const teamNorm = ackInput.teamName.trim();
  const nextAck: SafetyNoticeAck = {
    id: `ack-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    workerName,
    teamName: teamNorm || '미지정',
    tradeName: ackInput.tradeName.trim() || teamNorm || '일반',
    languageCode: ackInput.languageCode || 'ko',
    acknowledgedAt: new Date().toISOString(),
    channel: ackInput.channel,
  };

  const updatedNotice: SafetyNotice = {
    ...target,
    acks: [
      nextAck,
      ...target.acks.filter(
        a => !(a.workerName.trim() === workerName && a.teamName.trim() === nextAck.teamName),
      ),
    ],
  };

  writeSafetyNotices(list.map(n => (n.id === target!.id ? updatedNotice : n)));
  return updatedNotice;
};

export const getNoticeReadStats = (notice: Pick<SafetyNotice, 'acks' | 'targetHeadcount'>) => {
  const ackCount = notice.acks.length;
  const targetHeadcount = Math.max(1, notice.targetHeadcount || 1);
  const readRatePercent = Math.min(100, Math.round((ackCount / targetHeadcount) * 100));
  const unreadCount = Math.max(0, targetHeadcount - ackCount);
  return { ackCount, targetHeadcount, readRatePercent, unreadCount };
};

export const buildNoticeBroadcastText = (notice: SafetyNotice, confirmUrl?: string): string => {
  const meta = SAFETY_NOTICE_PRIORITY_META[notice.priority];
  const stats = getNoticeReadStats(notice);
  const lines = [
    `[PSI ${meta.emoji} ${meta.label}]`,
    `• 제목: ${notice.title}`,
    `• 대상: ${notice.scopeLabel} (${notice.siteName})`,
    `• 내용: ${notice.body}`,
    `• 현재 확인: ${stats.ackCount}/${stats.targetHeadcount}명 (${stats.readRatePercent}%)`,
  ];
  if (confirmUrl) {
    lines.push(`• 확인 링크: ${confirmUrl}`);
  }
  return lines.join('\n');
};

interface ShareNoticeEnvelope {
  id: string;
  t: string;
  b: string;
  p: SafetyNoticePriority;
  s: SafetyNoticeScope;
  sl: string;
  sn: string;
  an: string;
  c: string;
  th: number;
  tid?: string;
}

const bytesToBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const base64UrlToBytes = (value: string): Uint8Array => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};

export const encodeSafetyNoticeShareParam = (notice: SafetyNotice): string => {
  const compact: ShareNoticeEnvelope = {
    id: notice.id,
    t: notice.title,
    b: notice.body,
    p: notice.priority,
    s: notice.scope,
    sl: notice.scopeLabel,
    sn: notice.siteName,
    an: notice.authorName,
    c: notice.createdAt,
    th: notice.targetHeadcount,
    ...(notice.templateId ? { tid: notice.templateId } : {}),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  return bytesToBase64Url(bytes);
};

export const encodeSafetyNoticeShareUrl = (notice: SafetyNotice, originOverride?: string): string => {
  const origin =
    originOverride ||
    (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : 'https://psi-field.app');
  const encoded = encodeSafetyNoticeShareParam(notice);
  return `${origin.replace(/\/$/, '')}/?safetyNotice=${encoded}`;
};

export const decodeSafetyNoticeShareParam = (rawParam: string): SafetyNotice | null => {
  if (!rawParam) return null;
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(rawParam.trim()));
    const parsed = JSON.parse(json) as Partial<ShareNoticeEnvelope>;
    if (!parsed.id || !parsed.t) return null;
    const priority: SafetyNoticePriority =
      parsed.p === 'emergency' || parsed.p === 'priority' || parsed.p === 'info' ? parsed.p : 'priority';
    const scope: SafetyNoticeScope =
      parsed.s === 'all' || parsed.s === 'trade' || parsed.s === 'team' || parsed.s === 'admin' ? parsed.s : 'all';
    const localMatch = readSafetyNotices().find(item => item.id === parsed.id);
    return {
      id: parsed.id,
      title: parsed.t,
      body: parsed.b || '',
      priority,
      scope,
      scopeLabel: parsed.sl || SAFETY_NOTICE_SCOPE_LABELS[scope],
      siteName: parsed.sn || '현장 전체',
      authorName: parsed.an || '현장 안전관리자',
      createdAt: parsed.c || new Date().toISOString(),
      pinned: priority === 'emergency',
      targetHeadcount: Math.max(1, Number(parsed.th || 40)),
      templateId: parsed.tid || localMatch?.templateId,
      translations: localMatch?.translations,
      acks: [],
    };
  } catch {
    return null;
  }
};

export const getSafetyNoticeLanguageOption = (code: string): SafetyNoticeLanguageOption =>
  SAFETY_NOTICE_LANGUAGES.find(item => item.code === code) || SAFETY_NOTICE_LANGUAGES[0];

export const openSafetyNoticeDrawer = (tab: 'list' | 'compose' | 'kiosk' = 'list'): void => {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  window.dispatchEvent(new CustomEvent(PSI_OPEN_SAFETY_NOTICE_DRAWER_EVENT, { detail: { tab } }));
};
