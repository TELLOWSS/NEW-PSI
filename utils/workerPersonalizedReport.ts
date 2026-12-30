import type { WorkerRecord } from '../types';
import {
    GUIDANCE_LANGUAGE_SPECS,
    type GuidanceHazardKey,
    type GuidanceLanguageCode,
} from './monthlyGuidanceMultilingual';
import { hasHangul, type ReportLanguageCode } from './reportLanguagePolicy';

export type QaSlotKey = 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'Q5';

export interface WorkerPersonalizedQaItem {
    slot: QaSlotKey;
    label: string;
    text: string;
}

export interface WorkerHazardActionItem {
    key: GuidanceHazardKey;
    label: string;
    action: string;
}

export interface WorkerPersonalizedReport {
    isThirdGen: boolean;
    hasPersonalAnswers: boolean;
    myAnswersTitle: string;
    hazardActionsTitle: string;
    proposalBadge: string | null;
    proposalMessage: string | null;
    workLocation: string;
    qaItems: WorkerPersonalizedQaItem[];
    hazardActions: WorkerHazardActionItem[];
    strengths: string[];
    coaching: string[];
    verdict: string;
    qualityBasis: string[];
    koreanAdminSummary: string[];
}

interface ExtraLocaleCopy {
    myAnswersTitle: string;
    hazardActionsTitle: string;
    qaLabels: Record<QaSlotKey, string>;
    proposalBadge: string;
    proposalPraise: string;
    proposalAck: string;
    proposalImmediateAck: string;
    blankSlotTip: (slots: string) => string;
    shortDetailTip: string;
    alignTip: string;
    strongDetailPraise: string;
    participatedPraise: string;
    noContentCoaching: string;
    verdictWithHazards: (workLabel: string, count: number) => string;
    verdictBasic: string;
    qualityLine: (completion: number | null, specLevel: number | null, aligned: string) => string;
    alignLabels: Record<string, string>;
    fallbackHazards: Partial<Record<GuidanceHazardKey, { label: string; action: string }>>;
}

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

const LOCALE_COPY: Record<ReportLanguageCode, ExtraLocaleCopy> = {
    ko: {
        myAnswersTitle: '내가 직접 쓴 핵심 기록',
        hazardActionsTitle: '내 작업 위험별 바로 점검',
        qaLabels: {
            Q1: '작업·위치',
            Q2: '위험요소',
            Q3: '위험 이유·경험',
            Q4: '예방행동·건의',
            Q5: '실천 약속',
        },
        proposalBadge: '현장 건의 접수',
        proposalPraise: '현장 개선 의견을 적극적으로 제안해 주었습니다.',
        proposalAck: '남겨주신 현장 개선 의견이 관리자에게 접수되었습니다. 검토 후 현장 조치로 이어가겠습니다.',
        proposalImmediateAck: '긴급 현장 개선 의견으로 접수되었습니다. 관리자가 우선 확인하고 조치합니다.',
        blankSlotTip: (slots) => `비어 있는 ${slots} 문항은 다음 회차에 작업 위치와 한 줄 행동으로 채워 보세요.`,
        shortDetailTip: '단어만 적기보다 “어디서 · 무엇을 · 어떻게” 한 줄로 적으면 실제 예방 효과가 커집니다.',
        alignTip: '선택한 위험요소에 딱 맞는 예방행동을 1가지씩 짝지어 적어 보세요.',
        strongDetailPraise: '작업 위험과 예방행동을 구체적으로 연결해 작성했습니다.',
        participatedPraise: '위험성평가 기록지를 직접 작성해 제출했습니다.',
        noContentCoaching: '다음 교육에서는 오늘 할 작업 1가지와 가장 위험한 점 1가지부터 한 줄씩 적어 보세요.',
        verdictWithHazards: (workLabel, count) =>
            `${workLabel} 작업에서 확인된 핵심 위험 ${count}가지에 맞춰 작업 전 보호조치를 직접 점검해 주세요.`,
        verdictBasic: '작업 시작 전 주변 위험요인과 보호구를 한 번 더 확인하고, 이상이 보이면 바로 멈추고 알려 주세요.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`작성률 ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`구체성 ${sp}/3단계`);
            if (aligned) parts.push(`위험-대책 연결 ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: '일치', partial: '부분 일치', mismatched: '보완 필요' },
        fallbackHazards: {},
    },
    en: {
        myAnswersTitle: 'Your Written Notes',
        hazardActionsTitle: 'Action Checklist for Your Risks',
        qaLabels: { Q1: 'Work & Area', Q2: 'Hazards', Q3: 'Why / Experience', Q4: 'Action & Idea', Q5: 'Daily Promise' },
        proposalBadge: 'Suggestion Received',
        proposalPraise: 'You actively shared a site safety suggestion.',
        proposalAck: 'Your site improvement suggestion was received for supervisor review.',
        proposalImmediateAck: 'Your urgent site suggestion was received for priority inspection.',
        blankSlotTip: (slots) => `Next time, add one short line for the blank item (${slots}).`,
        shortDetailTip: 'Add where, what, and how you will check it instead of single words.',
        alignTip: 'Match one concrete prevention action directly to each hazard you selected.',
        strongDetailPraise: 'You clearly connected work hazards with practical prevention steps.',
        participatedPraise: 'You submitted your own handwritten safety check.',
        noContentCoaching: 'Next session, start by writing one task and one main hazard on a single line.',
        verdictWithHazards: (workLabel, count) =>
            `Check protection steps before starting ${workLabel} work for the ${count} key risk(s) noted.`,
        verdictBasic: 'Check hazards and PPE before work. Stop and report right away if anything looks unsafe.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`Completion ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`Detail level ${sp}/3`);
            if (aligned) parts.push(`Match: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'aligned', partial: 'partial', mismatched: 'needs match' },
        fallbackHazards: {},
    },
    vi: {
        myAnswersTitle: 'Nội dung bạn đã tự viết',
        hazardActionsTitle: 'Kiểm tra nhanh theo nguy cơ của bạn',
        qaLabels: { Q1: 'Công việc', Q2: 'Nguy cơ', Q3: 'Lý do / Kinh nghiệm', Q4: 'Hành động / Đề xuất', Q5: 'Cam kết' },
        proposalBadge: 'Đã nhận đề xuất',
        proposalPraise: 'Bạn đã tích cực đóng góp ý kiến an toàn cho công trường.',
        proposalAck: 'Ý kiến cải thiện hiện trường của bạn đã được chuyển quản lý xem xét.',
        proposalImmediateAck: 'Ý kiến khẩn của bạn đã được ưu tiên chuyển kiểm tra tại hiện trường.',
        blankSlotTip: (slots) => `Lần sau hãy viết thêm một dòng ngắn cho mục còn trống (${slots}).`,
        shortDetailTip: 'Nên ghi rõ ở đâu, làm gì và kiểm tra thế nào thay vì chỉ ghi từ ngắn.',
        alignTip: 'Hãy ghép đúng 1 hành động phòng tránh cho mỗi nguy cơ bạn đã chọn.',
        strongDetailPraise: 'Bạn đã nối rõ nguy cơ công việc với cách phòng tránh cụ thể.',
        participatedPraise: 'Bạn đã tự tay hoàn thành và nộp phiếu an toàn.',
        noContentCoaching: 'Lần tới hãy bắt đầu bằng 1 công việc và 1 nguy cơ lớn nhất.',
        verdictWithHazards: (workLabel, count) =>
            `Hãy kiểm tra biện pháp bảo vệ cho ${count} nguy cơ chính trước khi làm ${workLabel}.`,
        verdictBasic: 'Kiểm tra nguy cơ và đồ bảo hộ trước khi làm. Thấy nguy hiểm hãy dừng lại và báo ngay.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`Điền phiếu ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`Chi tiết ${sp}/3`);
            if (aligned) parts.push(`Khớp biện pháp: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'tốt', partial: 'một phần', mismatched: 'cần bổ sung' },
        fallbackHazards: {},
    },
    zh: {
        myAnswersTitle: '本人填写的核心内容',
        hazardActionsTitle: '针对本次风险的快速检查',
        qaLabels: { Q1: '作业与位置', Q2: '危险因素', Q3: '原因/经验', Q4: '预防与建议', Q5: '践行承诺' },
        proposalBadge: '已收到建议',
        proposalPraise: '您积极提出了现场安全改进建议。',
        proposalAck: '您提交的现场改进建议已转交管理员查看。',
        proposalImmediateAck: '您的紧急改进建议已列为现场优先核查事项。',
        blankSlotTip: (slots) => `下次请为空白项（${slots}）补充一行具体内容。`,
        shortDetailTip: '请写明“在哪儿、做什么、怎么查”，比只写词语更实用。',
        alignTip: '请为每个选中的危险点对应写出1条具体预防措施。',
        strongDetailPraise: '已清晰写出作业风险与对应的具体预防措施。',
        participatedPraise: '您已亲笔填写并提交本次安全记录表。',
        noContentCoaching: '下次可先写1项今天的工作和1个最大风险。',
        verdictWithHazards: (workLabel, count) =>
            `开始${workLabel}前，请逐项确认这${count}类重点风险的防护措施。`,
        verdictBasic: '作业前请检查风险和劳保用品，发现隐患立即停工并报告。',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`填写率 ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`具体度 ${sp}/3`);
            if (aligned) parts.push(`匹配：${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: '一致', partial: '部分一致', mismatched: '需补充' },
        fallbackHazards: {},
    },
    th: {
        myAnswersTitle: 'ข้อความที่คุณเขียนเอง',
        hazardActionsTitle: 'จุดตรวจด่วนตามความเสี่ยงของคุณ',
        qaLabels: { Q1: 'งานและจุดทำ', Q2: 'อันตราย', Q3: 'เหตุผล/ประสบการณ์', Q4: 'วิธีป้องกัน/ข้อเสนอ', Q5: 'คำสัญญา' },
        proposalBadge: 'รับข้อเสนอแล้ว',
        proposalPraise: 'คุณได้เสนอแนวทางปรับปรุงความปลอดภัยอย่างกระตือรือร้น',
        proposalAck: 'ได้รับข้อเสนอปรับปรุงหน้างานของคุณแล้ว และส่งให้ผู้จัดการตรวจสอบ',
        proposalImmediateAck: 'ได้รับข้อเสนอเร่งด่วนของคุณแล้ว จะตรวจหน้างานเป็นอันดับแรก',
        blankSlotTip: (slots) => `ครั้งหน้ากรุณาเติมช่องที่ว่าง (${slots}) อีกหนึ่งบรรทัด`,
        shortDetailTip: 'เขียนให้ชัดว่าทำที่ไหน อันตรายอะไร และจะป้องกันอย่างไร',
        alignTip: 'จับคู่จุดเสี่ยงที่เลือกกับวิธีป้องกันที่ตรงกันอย่างน้อย 1 ข้อ',
        strongDetailPraise: 'คุณเชื่อมโยงความเสี่ยงกับวิธีป้องกันได้ชัดเจน',
        participatedPraise: 'คุณได้เขียนและส่งแบบประเมินความปลอดภัยด้วยตนเอง',
        noContentCoaching: 'ครั้งหน้าเริ่มจากการเขียนงาน 1 อย่าง และอันตรายหลัก 1 ข้อ',
        verdictWithHazards: (workLabel, count) =>
            `ก่อนเริ่ม${workLabel} โปรดตรวจมาตรการป้องกันสำหรับความเสี่ยงหลัก ${count} ข้อ`,
        verdictBasic: 'ตรวจความเสี่ยงและอุปกรณ์ป้องกันก่อนทำงาน หากไม่ปลอดภัยให้หยุดและแจ้งทันที',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`กรอก ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`ความละเอียด ${sp}/3`);
            if (aligned) parts.push(`ความตรงกัน: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'ตรงกัน', partial: 'บางส่วน', mismatched: 'ควรเสริม' },
        fallbackHazards: {},
    },
    my: {
        myAnswersTitle: 'သင်ကိုယ်တိုင် ရေးထားသော အချက်များ',
        hazardActionsTitle: 'သင့်အန္တရာယ်အလိုက် စစ်ဆေးရန်',
        qaLabels: { Q1: 'အလုပ်နေရာ', Q2: 'အန္တရာယ်', Q3: 'အကြောင်း/အတွေ့အကြုံ', Q4: 'ကာကွယ်/အကြံပြု', Q5: 'ကတိ' },
        proposalBadge: 'အကြံပြုချက် လက်ခံပြီး',
        proposalPraise: 'လုပ်ငန်းခွင် ဘေးကင်းရေး အကြံပြုချက်ကို တက်ကြွစွာ ပေးပို့ခဲ့ပါသည်။',
        proposalAck: 'သင့်လုပ်ငန်းခွင် အကြံပြုချက်ကို တာဝန်ခံထံ ပေးပို့ပြီးဖြစ်ပါသည်။',
        proposalImmediateAck: 'အရေးကြီး အကြံပြုချက်အဖြစ် ဦးစားပေး စစ်ဆေးပါမည်။',
        blankSlotTip: (slots) => `နောက်တစ်ကြိမ် ကွက်လပ် (${slots}) ကို တစ်ကြောင်း ထပ်ရေးပေးပါ။`,
        shortDetailTip: 'မည်သည့်နေရာတွင် မည်သို့ကာကွယ်မည်ကို တစ်ကြောင်းတိကျစွာ ရေးပါ။',
        alignTip: 'ရွေးထားသော အန္တရာယ်နှင့် ကိုက်ညီသော ကာကွယ်မှု ၁ ခုချင်း ရေးပါ။',
        strongDetailPraise: 'အန္တရာယ်နှင့် ကာကွယ်မှုကို တိကျစွာ ချိတ်ဆက်ရေးသားထားပါသည်။',
        participatedPraise: 'လက်ရေးဖြင့် လုံခြုံရေးမှတ်တမ်းကို ကိုယ်တိုင်တင်သွင်းပြီးပါသည်။',
        noContentCoaching: 'နောက်တစ်ကြိမ် အလုပ် ၁ ခုနှင့် အဓိကအန္တရာယ် ၁ ခုမှ စရေးပါ။',
        verdictWithHazards: (workLabel, count) =>
            `${workLabel} မစမီ အဓိကအန္တရာယ် ${count} ခုအတွက် ကာကွယ်မှုများကို စစ်ဆေးပါ။`,
        verdictBasic: 'အလုပ်မစမီ ကာကွယ်ရေးပစ္စည်းများ စစ်ပြီး အန္တရာယ်ရှိလျှင် ချက်ချင်းရပ်ပါ။',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`ဖြည့်စွက် ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`အသေးစိတ် ${sp}/3`);
            if (aligned) parts.push(`ကိုက်ညီမှု: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'ကိုက်ညီ', partial: 'တစ်စိတ်တစ်ပိုင်း', mismatched: 'ထပ်ဖြည့်ရန်' },
        fallbackHazards: {},
    },
    uz: {
        myAnswersTitle: 'Oʻzingiz yozgan asosiy yozuvlar',
        hazardActionsTitle: 'Xavflaringiz boʻyicha tekshiruv',
        qaLabels: { Q1: 'Ish va joy', Q2: 'Xavflar', Q3: 'Sabab/Tajriba', Q4: 'Chora/Taklif', Q5: 'Vaʼda' },
        proposalBadge: 'Taklif qabul qilindi',
        proposalPraise: 'Siz maydon xavfsizligi boʻyicha foydali taklif bildirdingiz.',
        proposalAck: 'Maydonni yaxshilash boʻyicha taklifingiz rahbarga yetkazildi.',
        proposalImmediateAck: 'Shoshilinch taklifingiz birinchi navbatda tekshiriladi.',
        blankSlotTip: (slots) => `Keyingi safar boʻsh qolgan (${slots}) qismga bir qator yozing.`,
        shortDetailTip: 'Qayerda, nima xavf va qanday tekshirishni qisqa gap bilan yozing.',
        alignTip: 'Tanlagan har bir xavfga mos 1 ta aniq oldini olish chorasini yozing.',
        strongDetailPraise: 'Xavf va himoya chorasini aniq bogʻlab yozgansiz.',
        participatedPraise: 'Xavfsizlik varaqasini oʻzingiz toʻldirib topshirdingiz.',
        noContentCoaching: 'Keyingi safar 1 ta ish va 1 ta asosiy xavfdan boshlang.',
        verdictWithHazards: (workLabel, count) =>
            `${workLabel} ishini boshlashdan oldin ${count} ta asosiy xavf chorasini tekshiring.`,
        verdictBasic: 'Ishdan oldin xavf va himoya vositalarini tekshiring, xavf boʻlsa darhol toʻxtang.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`Toʻldirish ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`Batafsillik ${sp}/3`);
            if (aligned) parts.push(`Moslik: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'mos', partial: 'qisman', mismatched: 'toʻldirish kerak' },
        fallbackHazards: {},
    },
    km: {
        myAnswersTitle: 'អត្ថបទដែលអ្នកបានសរសេរ',
        hazardActionsTitle: 'បញ្ជីត្រួតពិនិត្យតាមហានិភ័យ',
        qaLabels: { Q1: 'ការងារ/ទីតាំង', Q2: 'ហានិភ័យ', Q3: 'មូលហេតុ/បទពិសោធន៍', Q4: 'វិធានការ/សំណើ', Q5: 'ការសន្យា' },
        proposalBadge: 'បានទទួលសំណើ',
        proposalPraise: 'អ្នកបានផ្តល់យោបល់កែលម្អសុវត្ថិភាពការដ្ឋានដោយសកម្ម។',
        proposalAck: 'សំណើកែលម្អការដ្ឋានរបស់អ្នកត្រូវបានបញ្ជូនទៅអ្នកគ្រប់គ្រង។',
        proposalImmediateAck: 'សំណើបន្ទាន់របស់អ្នកនឹងត្រូវពិនិត្យជាអាទិភាព។',
        blankSlotTip: (slots) => `លើកក្រោយ សូមសរសេរ ១ បន្ទាត់សម្រាប់ចំណុចទំនេរ (${slots})។`,
        shortDetailTip: 'សូមសរសេរឱ្យច្បាស់ពីទីតាំង ហានិភ័យ និងវិធីការពារ។',
        alignTip: 'សូមផ្គូផ្គងហានិភ័យនីមួយៗជាមួយវិធានការការពារ ១ ចំណុច។',
        strongDetailPraise: 'អ្នកបានភ្ជាប់ហានិភ័យជាមួយវិធានការការពារបានច្បាស់។',
        participatedPraise: 'អ្នកបានសរសេរ និងដាក់ស្នើសន្លឹកសុវត្ថិភាពដោយខ្លួនឯង។',
        noContentCoaching: 'លើកក្រោយ សូមចាប់ផ្តើមពីការងារ ១ និងហានិភ័យធំ ១។',
        verdictWithHazards: (workLabel, count) =>
            `មុនចាប់ផ្តើម${workLabel} សូមពិនិត្យវិធានការការពារសម្រាប់ហានិភ័យសំខាន់ ${count}។`,
        verdictBasic: 'សូមពិនិត្យឧបករណ៍ការពារមុនធ្វើការ បើគ្រោះថ្នាក់សូមឈប់ភ្លាម។',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`បំពេញ ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`លម្អិត ${sp}/3`);
            if (aligned) parts.push(`ស៊ីគ្នា: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'ស៊ីគ្នា', partial: 'មួយផ្នែក', mismatched: 'ត្រូវបន្ថែម' },
        fallbackHazards: {},
    },
    id: {
        myAnswersTitle: 'Catatan yang Anda Tulis',
        hazardActionsTitle: 'Cek Cepat Sesuai Risiko Anda',
        qaLabels: { Q1: 'Kerja & Lokasi', Q2: 'Bahaya', Q3: 'Alasan/Pengalaman', Q4: 'Tindakan/Usulan', Q5: 'Janji' },
        proposalBadge: 'Usulan Diterima',
        proposalPraise: 'Anda aktif memberikan usulan perbaikan keselamatan lapangan.',
        proposalAck: 'Usulan perbaikan lapangan Anda sudah diterima untuk ditinjau pengawas.',
        proposalImmediateAck: 'Usulan mendesak Anda sudah masuk prioritas pemeriksaan lapangan.',
        blankSlotTip: (slots) => `Lain kali isi satu baris singkat untuk bagian kosong (${slots}).`,
        shortDetailTip: 'Tulis di mana, bahaya apa, dan cara mengeceknya, bukan hanya satu kata.',
        alignTip: 'Pasangkan 1 tindakan pencegahan yang tepat untuk setiap bahaya yang dipilih.',
        strongDetailPraise: 'Anda sudah menghubungkan bahaya kerja dengan tindakan pencegahan yang jelas.',
        participatedPraise: 'Anda telah menulis dan mengumpulkan lembar keselamatan sendiri.',
        noContentCoaching: 'Sesi berikutnya, mulai dengan menulis 1 tugas dan 1 bahaya utama.',
        verdictWithHazards: (workLabel, count) =>
            `Periksa langkah pengamanan untuk ${count} risiko utama sebelum bekerja (${workLabel}).`,
        verdictBasic: 'Periksa bahaya dan APD sebelum kerja. Hentikan kerja dan lapor bila tidak aman.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`Kelengkapan ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`Rincian ${sp}/3`);
            if (aligned) parts.push(`Kesesuaian: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'sesuai', partial: 'sebagian', mismatched: 'perlu dilengkapi' },
        fallbackHazards: {},
    },
    ms: {
        myAnswersTitle: 'Nota yang Anda Tulis',
        hazardActionsTitle: 'Semakan Pantas Mengikut Risiko Anda',
        qaLabels: { Q1: 'Kerja & Lokasi', Q2: 'Bahaya', Q3: 'Sebab/Pengalaman', Q4: 'Tindakan/Cadangan', Q5: 'Janji' },
        proposalBadge: 'Cadangan Diterima',
        proposalPraise: 'Anda aktif memberi cadangan keselamatan untuk tapak kerja.',
        proposalAck: 'Cadangan penambahbaikan tapak anda telah diterima untuk semakan penyelia.',
        proposalImmediateAck: 'Cadangan segera anda telah diberi keutamaan untuk pemeriksaan.',
        blankSlotTip: (slots) => `Lain kali isi satu baris ringkas untuk bahagian kosong (${slots}).`,
        shortDetailTip: 'Nyatakan di mana, apakah bahaya dan cara semakan dalam satu ayat ringkas.',
        alignTip: 'Padankan 1 tindakan pencegahan yang tepat bagi setiap bahaya yang dipilih.',
        strongDetailPraise: 'Anda telah mengaitkan bahaya kerja dengan langkah pencegahan yang jelas.',
        participatedPraise: 'Anda telah melengkapkan dan menghantar borang keselamatan sendiri.',
        noContentCoaching: 'Sesi seterusnya, mulakan dengan 1 kerja dan 1 bahaya utama.',
        verdictWithHazards: (workLabel, count) =>
            `Semak langkah perlindungan bagi ${count} risiko utama sebelum memulakan ${workLabel}.`,
        verdictBasic: 'Semak bahaya dan PPE sebelum kerja. Berhenti dan lapor segera jika tidak selamat.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`Kelengkapan ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`Butiran ${sp}/3`);
            if (aligned) parts.push(`Padanan: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'sepadan', partial: 'sebahagian', mismatched: 'perlu lengkap' },
        fallbackHazards: {},
    },
    mn: {
        myAnswersTitle: 'Таны бичсэн гол тэмдэглэл',
        hazardActionsTitle: 'Эрсдэлээр шуурхай шалгах',
        qaLabels: { Q1: 'Ажил, байршил', Q2: 'Аюул', Q3: 'Шалтгаан/Туршлага', Q4: 'Арга хэмжээ/Санал', Q5: 'Амлалт' },
        proposalBadge: 'Санал хүлээн авлаа',
        proposalPraise: 'Та талбайн аюулгүй байдлыг сайжруулах санал идэвхтэй өглөө.',
        proposalAck: 'Таны талбайг сайжруулах саналыг удирдлага хянан үзэхээр авлаа.',
        proposalImmediateAck: 'Таны яаралтай саналыг тэргүүн ээлжинд шалгана.',
        blankSlotTip: (slots) => `Дараагийн удаа хоосон үлдсэн (${slots}) хэсэгт нэг мөр нэмж бичээрэй.`,
        shortDetailTip: 'Зөвхөн ганц үг биш, хаана, юу, хэрхэн шалгахаа тодорхой бичээрэй.',
        alignTip: 'Сонгосон аюул бүрт тохирох 1 урьдчилан сэргийлэх үйлдлийг бичээрэй.',
        strongDetailPraise: 'Ажлын аюул ба хамгаалах арга хэмжээг тодорхой холбон бичсэн байна.',
        participatedPraise: 'Аюулгүйн хуудсыг өөрөө бөглөж ирүүлсэн байна.',
        noContentCoaching: 'Дараагийн удаа 1 ажил, 1 гол аюулаас эхлэн бичээрэй.',
        verdictWithHazards: (workLabel, count) =>
            `${workLabel} ажил эхлэхээс өмнө ${count} гол эрсдэлийн хамгаалалтыг шалгаарай.`,
        verdictBasic: 'Ажлын өмнө хамгаалах хэрэгсэл шалгаж, аюултай бол шууд зогсоож мэдэгд.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`Бөглөлт ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`Тодорхой ${sp}/3`);
            if (aligned) parts.push(`Уялдаа: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'таарсан', partial: 'хэсэгчлэн', mismatched: 'нэмэх шаардлагатай' },
        fallbackHazards: {},
    },
    ru: {
        myAnswersTitle: 'Ваши собственные записи',
        hazardActionsTitle: 'Быстрая проверка по вашим рискам',
        qaLabels: { Q1: 'Работа и место', Q2: 'Опасности', Q3: 'Причина/Опыт', Q4: 'Меры/Предложение', Q5: 'Обещание' },
        proposalBadge: 'Предложение принято',
        proposalPraise: 'Вы активно внесли предложение по безопасности участка.',
        proposalAck: 'Ваше предложение по улучшению участка передано на проверку руководителю.',
        proposalImmediateAck: 'Ваше срочное предложение поставлено на приоритетную проверку.',
        blankSlotTip: (slots) => `В следующий раз добавьте одну строку в пустой пункт (${slots}).`,
        shortDetailTip: 'Пишите короткой фразой: где, какая опасность и как проверить.',
        alignTip: 'К каждой выбранной опасности запишите 1 конкретную меру защиты.',
        strongDetailPraise: 'Вы чётко связали опасности работы с практическими мерами защиты.',
        participatedPraise: 'Вы лично заполнили и сдали лист оценки рисков.',
        noContentCoaching: 'В следующий раз начните с 1 задачи и 1 главной опасности.',
        verdictWithHazards: (workLabel, count) =>
            `Перед началом работы (${workLabel}) проверьте защиту от ${count} основных рисков.`,
        verdictBasic: 'Проверьте риски и СИЗ перед работой. При опасности сразу остановитесь и сообщите.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`Заполнение ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`Детализация ${sp}/3`);
            if (aligned) parts.push(`Связь: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'совпадает', partial: 'частично', mismatched: 'уточнить' },
        fallbackHazards: {},
    },
    kk: {
        myAnswersTitle: 'Өзіңіз жазған негізгі жазбалар',
        hazardActionsTitle: 'Тәуекелдер бойынша жедел тексеру',
        qaLabels: { Q1: 'Жұмыс/Орын', Q2: 'Қауіптер', Q3: 'Себеп/Тәжірибе', Q4: 'Шара/Ұсыныс', Q5: 'Уәде' },
        proposalBadge: 'Ұсыныс қабылданды',
        proposalPraise: 'Сіз алаң қауіпсіздігін жақсартуға белсенді ұсыныс бердіңіз.',
        proposalAck: 'Алаңды жақсарту туралы ұсынысыңыз басшыға жолданды.',
        proposalImmediateAck: 'Шұғыл ұсынысыңыз бірінші кезекте тексеріледі.',
        blankSlotTip: (slots) => `Келесі жолы бос қалған (${slots}) бөлімге бір жол жазыңыз.`,
        shortDetailTip: 'Бір сөз ғана емес, қайда, не қауіп және қалай тексеретініңізді жазыңыз.',
        alignTip: 'Таңдаған әр қауіпке сай 1 нақты алдын алу шарасын жазыңыз.',
        strongDetailPraise: 'Жұмыс қаупі мен қорғау шарасын нақты байланыстырып жазғансыз.',
        participatedPraise: 'Қауіпсіздік парағын өзіңіз толтырып тапсырдыңыз.',
        noContentCoaching: 'Келесі жолы 1 жұмыс пен 1 басты қауіптен бастаңыз.',
        verdictWithHazards: (workLabel, count) =>
            `${workLabel} жұмысын бастамас бұрын ${count} негізгі қауіп шарасын тексеріңіз.`,
        verdictBasic: 'Жұмыс алдында қорғаныс құралдарын тексеріп, қауіп болса дереу тоқтатыңыз.',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`Толтыру ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`Нақтылық ${sp}/3`);
            if (aligned) parts.push(`Сәйкестік: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'сәйкес', partial: 'ішінара', mismatched: 'толықтыру керек' },
        fallbackHazards: {},
    },
    ne: {
        myAnswersTitle: 'तपाईंले लेख्नुभएका मुख्य बुँदा',
        hazardActionsTitle: 'तपाईंको जोखिम अनुसार जाँच',
        qaLabels: { Q1: 'काम र स्थान', Q2: 'जोखिम', Q3: 'कारण/अनुभव', Q4: 'रोकथाम/सुझाव', Q5: 'वाचा' },
        proposalBadge: 'सुझाव प्राप्त भयो',
        proposalPraise: 'तपाईंले कार्यस्थल सुरक्षा सुधारका लागि सक्रिय सुझाव दिनुभयो।',
        proposalAck: 'कार्यस्थल सुधारको तपाईंको सुझाव पर्यवेक्षकलाई पठाइएको छ।',
        proposalImmediateAck: 'तपाईंको जरुरी सुझावलाई प्राथमिकतामा राखेर जाँच गरिनेछ।',
        blankSlotTip: (slots) => `अर्को पटक खाली रहेको (${slots}) भागमा एक लाइन लेख्नुहोस्।`,
        shortDetailTip: 'एउटै शब्द मात्र नभई कहाँ, के जोखिम र कसरी जाँच्ने भनेर लेख्नुहोस्।',
        alignTip: 'छानिएको प्रत्येक जोखिमसँग मिल्ने १ ठोस सुरक्षा उपाय लेख्नुहोस्।',
        strongDetailPraise: 'तपाईंले कामको जोखिम र रोकथाम उपाय स्पष्ट रूपमा जोड्नुभएको छ।',
        participatedPraise: 'तपाईंले सुरक्षा फारम आफैं भरेर बुझाउनुभएको छ।',
        noContentCoaching: 'अर्को पटक १ काम र १ मुख्य जोखिमबाट लेख्न सुरु गर्नुहोस्।',
        verdictWithHazards: (workLabel, count) =>
            `${workLabel} काम सुरु गर्नुअघि ${count} मुख्य जोखिमको सुरक्षा उपाय जाँच्नुहोस्।`,
        verdictBasic: 'काम अघि जोखिम र सुरक्षा सामग्री जाँच्नुहोस्, असुरक्षित भए तुरुन्त रोक्नुहोस्।',
        qualityLine: (comp, sp, aligned) => {
            const parts: string[] = [];
            if (comp !== null) parts.push(`पूर्णता ${Math.round(comp)}%`);
            if (sp !== null) parts.push(`विस्तृत ${sp}/3`);
            if (aligned) parts.push(`मेल: ${aligned}`);
            return parts.join(' · ');
        },
        alignLabels: { aligned: 'मिल्दो', partial: 'आंशिक', mismatched: 'थप आवश्यक' },
        fallbackHazards: {},
    },
};

const INTERNAL_BOILERPLATE_RE = /원본\s*이미지와\s*대조해\s*성명|빅데이터\s*확정|^\[PSI-RA-0[12]\b/i;

export function isInternalReviewBoilerplate(value?: string): boolean {
    const clean = String(value || '').trim();
    if (!clean) return false;
    return INTERNAL_BOILERPLATE_RE.test(clean);
}

const mapToGuidanceLang = (code: ReportLanguageCode): GuidanceLanguageCode => {
    if (code === 'ms') return 'id';
    if (code === 'ne') return 'en';
    return code as GuidanceLanguageCode;
};

const toQaSlot = (raw: string): QaSlotKey | null => {
    const m = String(raw || '').trim().match(/^(?:Q(?:UESTION)?[\s-]*)?([1-5])(?:[.)\s]|$)/i);
    if (!m) return null;
    return `Q${m[1]}` as QaSlotKey;
};

const cleanText = (v: unknown): string => String(v || '').replace(/\s+/g, ' ').trim();

const HAZARD_TEXT_RULES: readonly [GuidanceHazardKey, RegExp][] = [
    ['fall', /추락|떨어|고소|개구부|단부|발판|우마|사다리/],
    ['falling-object', /낙하|비래|물체|낙하물|떨어지/],
    ['caught', /끼임|협착|말림|눌림|절단기/],
    ['crushed', /깔림|중량물|압사|전복/],
    ['collapse', /붕괴|무너|도괴|거푸집.*무너/],
    ['electric', /감전|누전|전기|피복|분전반|전선/],
    ['fire', /화재|폭발|불티|용접|인화/],
    ['cut', /베임|찔림|절단|못|철근.*찔|날카/],
    ['collision', /충돌|부딪|차량|장비|지게차|굴삭기|크레인/],
    ['asphyxia', /질식|밀폐|유해가스|환기|산소/],
    ['heat', /온열|혹서|한랭|열사|동상|더위|추위/],
    ['slip-trip', /미끄러|넘어|전도|걸려|물기|결빙|눈|빙판/],
];

const extractHazardKeys = (record: WorkerRecord): GuidanceHazardKey[] => {
    const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
    const set = new Set<GuidanceHazardKey>();
    const push = (raw: unknown) => {
        const k = String(raw || '').trim().toLowerCase() as GuidanceHazardKey;
        if (VALID_HAZARD_KEYS.has(k) && k !== 'other') set.add(k);
    };
    if (Array.isArray(record.ra02Metadata?.q2SelectedHazards)) {
        for (const h of record.ra02Metadata.q2SelectedHazards) push(h);
    }
    if (Array.isArray(meta.standardHazards)) {
        for (const h of meta.standardHazards) push(h);
    }
    // Fallback to Q2 written text (including Korean translation) so Gen 1-2 records
    // without structured tags still deliver localized native-language hazard checklists.
    if (set.size === 0 && Array.isArray(record.handwrittenAnswers)) {
        const q2Text = record.handwrittenAnswers
            .filter((a) => toQaSlot(String(a?.questionNumber || '')) === 'Q2')
            .map((a) => `${a?.koreanTranslation || ''} ${a?.answerText || ''}`)
            .join(' ');
        if (q2Text.trim()) {
            for (const [k, re] of HAZARD_TEXT_RULES) {
                if (re.test(q2Text)) set.add(k);
            }
        }
    }
    return Array.from(set);
};

export function buildWorkerPersonalizedReport(
    record: WorkerRecord,
    langCode: ReportLanguageCode,
    workLabelFallback: string,
): WorkerPersonalizedReport {
    const isKorean = langCode === 'ko';
    const copy = LOCALE_COPY[langCode] || LOCALE_COPY.en;
    const gSpec = GUIDANCE_LANGUAGE_SPECS[mapToGuidanceLang(langCode)];
    const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
    const formCode = cleanText(meta.formCode || record.ocrDocumentValidation?.formCode || record.ra02Metadata?.formCode);
    const isThirdGen = formCode === 'PSI-RA-02' || Boolean(record.ra02Metadata);

    const hazardKeys = extractHazardKeys(record).slice(0, 3);
    const hazardActions: WorkerHazardActionItem[] = hazardKeys.map((key) => {
        const localized = copy.fallbackHazards[key] || gSpec.hazards[key];
        return { key, label: localized.label, action: localized.action };
    });

    // Extract clean handwritten answers without mixing Korean onto foreign worker pages.
    const answers = Array.isArray(record.handwrittenAnswers) ? record.handwrittenAnswers : [];
    const qaMap = new Map<QaSlotKey, string>();
    for (const ans of answers) {
        const slot = toQaSlot(ans?.questionNumber);
        if (!slot) continue;
        if (isThirdGen && slot === 'Q5') continue;
        const orig = cleanText(ans?.answerText);
        const ko = cleanText(ans?.koreanTranslation);
        const chosen = isKorean ? (ko || orig) : orig;
        if (!chosen) continue;
        if (!isKorean && hasHangul(chosen)) continue;
        qaMap.set(slot, chosen);
    }

    // If Q2 was only checked (no free text or Hangul-only), surface localized checked hazard names.
    if (!qaMap.has('Q2') && hazardActions.length > 0) {
        qaMap.set('Q2', hazardActions.map((h) => h.label).join(' · '));
    }

    const rawWorkLocation = cleanText(record.ra02Metadata?.q1WorkLocation || meta.workLocation);
    const workLocation = !isKorean && hasHangul(rawWorkLocation) ? '' : rawWorkLocation;
    if (workLocation && qaMap.has('Q1') && !qaMap.get('Q1')!.includes(workLocation)) {
        qaMap.set('Q1', `${qaMap.get('Q1')} (${workLocation})`);
    } else if (workLocation && !qaMap.has('Q1')) {
        qaMap.set('Q1', workLocation);
    }

    // Supplement Q4 from structured ra02 fields when clean.
    if (isThirdGen && !qaMap.has('Q4')) {
        const parts = [
            cleanText(record.ra02Metadata?.q4PersonalAction),
            cleanText(record.ra02Metadata?.q4SiteRequest || meta.siteImprovementRequest),
        ].filter((p) => p && (isKorean || !hasHangul(p)));
        if (parts.length > 0) qaMap.set('Q4', parts.join(' / '));
    }

    const order: QaSlotKey[] = isThirdGen ? ['Q1', 'Q2', 'Q3', 'Q4'] : ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'];
    const qaItems: WorkerPersonalizedQaItem[] = order
        .filter((slot) => qaMap.has(slot))
        .map((slot) => ({ slot, label: copy.qaLabels[slot], text: qaMap.get(slot)! }));

    // Proposal acknowledgement
    const intake = (meta.workerOpinionIntake || {}) as Record<string, unknown>;
    const hasProposal = Boolean(intake.isProposal === true || intake.kind === 'proposal');
    const isImmediate = intake.urgency === 'immediate';
    const koProposalSummary = cleanText(intake.summary);
    const proposalBadge = hasProposal ? copy.proposalBadge : null;
    const proposalMessage = hasProposal
        ? isKorean
            ? `${isImmediate ? copy.proposalImmediateAck : copy.proposalAck}${koProposalSummary ? ` — “${koProposalSummary}”` : ''}`
            : (isImmediate ? copy.proposalImmediateAck : copy.proposalAck)
        : null;

    // Metrics metadata
    const completionRate = typeof meta.completionRate === 'number' && Number.isFinite(meta.completionRate)
        ? (meta.completionRate > 1 ? meta.completionRate : meta.completionRate * 100)
        : null;
    const specificityLevel = typeof meta.specificityLevel === 'number' && [1, 2, 3].includes(meta.specificityLevel)
        ? meta.specificityLevel
        : null;
    const alignmentRaw = cleanText(meta.hazardActionAlignment);
    const alignmentLabel = alignmentRaw ? (copy.alignLabels[alignmentRaw] || '') : '';
    const blankSlots = Array.isArray(meta.blankQuestions)
        ? meta.blankQuestions.map((n) => `Q${String(n).replace(/\D/g, '')}`).filter((s) => /^Q[1-5]$/.test(s) && (!isThirdGen || s !== 'Q5'))
        : [];

    // Strengths (genuine, non-boilerplate)
    const strengths: string[] = [];
    if (qaItems.length > 0 && specificityLevel !== null && specificityLevel >= 2) {
        strengths.push(copy.strongDetailPraise);
    } else if (qaItems.length > 0) {
        strengths.push(copy.participatedPraise);
    }
    if (hasProposal) strengths.push(copy.proposalPraise);
    if (hazardActions.length >= 2 && isKorean) {
        strengths.push(`주요 위험 ${hazardActions.map((h) => h.label).join('·')}을 스스로 점검함`);
    }

    // Coaching (individualized!)
    const coaching: string[] = [];
    if (blankSlots.length > 0) {
        coaching.push(copy.blankSlotTip(blankSlots.join(', ')));
    }
    if (specificityLevel === 1) {
        coaching.push(copy.shortDetailTip);
    }
    if (alignmentRaw === 'partial' || alignmentRaw === 'mismatched') {
        coaching.push(copy.alignTip);
    }
    if (coaching.length === 0 && qaItems.length === 0) {
        coaching.push(copy.noContentCoaching);
    }
    if (coaching.length === 0 && hazardActions.length > 0) {
        coaching.push(hazardActions[0].action);
    }

    const verdict = hazardActions.length > 0
        ? copy.verdictWithHazards(workLabelFallback, hazardActions.length)
        : copy.verdictBasic;

    const qualityLine = copy.qualityLine(completionRate, specificityLevel, alignmentLabel);
    const qualityBasis = qualityLine ? [qualityLine] : [];

    // Korean admin-only summary for Page 2 appendix
    const koreanAdminSummary: string[] = [];
    if (formCode) koreanAdminSummary.push(`양식: ${formCode}${meta.projectPhase ? ` (${cleanText(meta.projectPhase)})` : ''}`);
    if (completionRate !== null) koreanAdminSummary.push(`작성률 ${Math.round(completionRate)}%`);
    if (specificityLevel !== null) koreanAdminSummary.push(`인지 구체성 ${specificityLevel}/3단계`);
    if (alignmentRaw) koreanAdminSummary.push(`위험-대책 연결: ${LOCALE_COPY.ko.alignLabels[alignmentRaw] || alignmentRaw}`);
    if (hasProposal) koreanAdminSummary.push(`근로자 건의 접수${isImmediate ? '(긴급)' : ''}: ${koProposalSummary || '요약 확인 필요'}`);
    if (rawWorkLocation) koreanAdminSummary.push(`작업 위치: ${rawWorkLocation}`);

    return {
        isThirdGen,
        hasPersonalAnswers: qaItems.length > 0,
        myAnswersTitle: copy.myAnswersTitle,
        hazardActionsTitle: copy.hazardActionsTitle,
        proposalBadge,
        proposalMessage,
        workLocation,
        qaItems,
        hazardActions,
        strengths,
        coaching,
        verdict,
        qualityBasis,
        koreanAdminSummary,
    };
}
