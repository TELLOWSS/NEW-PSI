import React, { useRef, useState } from 'react';
import { REPORT_LANGUAGE_POLICIES, type ReportLanguageCode } from '../../utils/reportLanguagePolicy';

type WritingPrompt = { question: string; invitation: string; help: string };

const prompts: Record<ReportLanguageCode, WritingPrompt> = {
    ko: { question: '오늘 일하면서 어디가 가장 걱정됐나요?', invitation: '장소와 회사가 바꿔 주었으면 하는 점을 편한 말로 기록지에 한 줄 적어 주세요.', help: '쓰기가 어려우면 통역이나 대필을 요청하세요. 적은 내용이 내 뜻과 맞는지 함께 확인하세요.' },
    vi: { question: 'Hôm nay khi làm việc, nơi nào khiến bạn lo lắng nhất?', invitation: 'Hãy viết một dòng vào phiếu bằng lời của bạn: đó là nơi nào và bạn muốn công ty thay đổi điều gì?', help: 'Nếu khó viết, bạn có thể nhờ phiên dịch hoặc nhờ người viết hộ. Hãy cùng kiểm tra xem nội dung có đúng ý bạn không.' },
    zh: { question: '今天工作时，哪个地方最让你担心？', invitation: '请用自己的话在记录表上写一句：在哪里，希望公司改进什么？', help: '如果书写有困难，可以请人翻译或代写。请一起核对记录是否表达了你的意思。' },
    id: { question: 'Saat bekerja hari ini, lokasi mana yang paling membuat Anda khawatir?', invitation: 'Tuliskan satu kalimat di lembar kerja dengan kata-kata Anda sendiri: di mana lokasinya dan apa yang Anda ingin perusahaan ubah?', help: 'Jika sulit menulis, mintalah bantuan penerjemah atau orang yang dapat menuliskannya. Periksa bersama apakah isinya sesuai dengan maksud Anda.' },
    en: { question: 'Which place worried you most at work today?', invitation: 'Write one line on the record sheet in your own words. Where was it, and what would you like the company to change?', help: 'Ask for an interpreter or someone to write for you if needed. Check together that the words say what you meant.' },
    th: { question: 'วันนี้ขณะทำงาน จุดไหนทำให้คุณกังวลที่สุด?', invitation: 'เขียนลงในใบงานหนึ่งบรรทัดด้วยคำพูดของคุณเอง บอกสถานที่และสิ่งที่อยากให้บริษัทปรับปรุง', help: 'ถ้าเขียนลำบาก ขอให้ล่ามช่วยหรือขอให้คนอื่นเขียนให้ได้ แล้วตรวจด้วยกันว่าข้อความตรงกับสิ่งที่คุณต้องการบอก' },
    my: { question: 'ဒီနေ့ အလုပ်လုပ်ရင်း ဘယ်နေရာမှာ အစိုးရိမ်ဆုံး ဖြစ်ခဲ့ပါသလဲ။', invitation: 'နေရာနဲ့ ကုမ္ပဏီကို ပြောင်းလဲပေးစေချင်တဲ့အချက်ကို မှတ်တမ်းစာရွက်ပေါ်မှာ ကိုယ့်စကားနဲ့ တစ်ကြောင်းရေးပါ။', help: 'ရေးရခက်ရင် စကားပြန် ဒါမှမဟုတ် ရေးပေးမယ့်သူကို အကူအညီတောင်းပါ။ ရေးထားတာက ကိုယ်ဆိုလိုတဲ့အတိုင်း ဟုတ်မဟုတ် အတူစစ်ဆေးပါ။' },
    uz: { question: 'Bugun ish paytida qaysi joy sizni eng ko‘p xavotirga soldi?', invitation: 'Qayerda bo‘lganini va korxona nimani o‘zgartirishini istashingizni varaqda o‘z so‘zlaringiz bilan bir qatorda yozing.', help: 'Yozish qiyin bo‘lsa, tarjimondan yoki yozib beradigan kishidan yordam so‘rang. Yozilgan fikrni birga tekshiring.' },
    km: { question: 'ពេលធ្វើការថ្ងៃនេះ តើកន្លែងណាដែលធ្វើឱ្យអ្នកបារម្ភបំផុត?', invitation: 'សូមសរសេរមួយបន្ទាត់លើសន្លឹកកំណត់ត្រាដោយប្រើពាក្យរបស់អ្នកផ្ទាល់។ ប្រាប់ថានៅកន្លែងណា ហើយអ្នកចង់ឱ្យក្រុមហ៊ុនកែប្រែអ្វី។', help: 'បើពិបាកសរសេរ សូមសុំអ្នកបកប្រែ ឬអ្នកជួយសរសេរ។ សូមពិនិត្យជាមួយគ្នាថាអត្ថន័យត្រូវនឹងអ្វីដែលអ្នកចង់ប្រាប់។' },
    ms: { question: 'Semasa bekerja hari ini, tempat manakah yang paling membimbangkan anda?', invitation: 'Tulis satu baris pada borang dengan kata-kata sendiri. Nyatakan lokasinya dan perkara yang anda mahu syarikat ubah.', help: 'Jika sukar untuk menulis, minta bantuan jurubahasa atau seseorang untuk menulis bagi pihak anda. Semak bersama bahawa maksud anda telah dicatat dengan tepat.' },
    mn: { question: 'Өнөөдөр ажиллах үед аль газар таны санааг хамгийн их зовоосон бэ?', invitation: 'Тэр газар хаана байсныг болон компани юуг өөрчлөөсэй гэж хүсэж байгаагаа бүртгэлийн хуудсанд өөрийн үгээр нэг мөр бичээрэй.', help: 'Бичихэд хэцүү бол орчуулагч эсвэл бичиж өгөх хүнээс тусламж хүсээрэй. Бичсэн зүйл таны хэлэх гэсэн санаатай таарч байгаа эсэхийг хамт шалгаарай.' },
    ru: { question: 'Какое место сегодня на работе беспокоило вас больше всего?', invitation: 'Напишите в бланке одну строку своими словами: где это было и что вы хотели бы изменить с помощью компании?', help: 'Если вам трудно писать, попросите переводчика или того, кто может записать ваши слова. Вместе проверьте, правильно ли передан смысл.' },
    kk: { question: 'Бүгін жұмыс кезінде қай жер сізді көбірек алаңдатты?', invitation: 'Ол жерді және компанияның нені өзгерткенін қалайтыныңызды параққа өз сөзіңізбен бір жол етіп жазыңыз.', help: 'Жазу қиын болса, аудармашыдан немесе жазып беретін адамнан көмек сұраңыз. Жазылған сөздердің ойыңызға сай екенін бірге тексеріңіз.' },
    ne: { question: 'आज काम गर्दा कुन ठाउँमा तपाईंलाई सबैभन्दा बढी चिन्ता लाग्यो?', invitation: 'त्यो ठाउँ र कम्पनीले के परिवर्तन गरिदिए हुन्थ्यो भन्ने कुरा फारममा आफ्नै शब्दमा एक लाइन लेख्नुहोस्।', help: 'लेख्न गाह्रो भएमा दोभाषे वा लेखिदिने व्यक्तिको सहयोग माग्नुहोस्। लेखिएको कुरा तपाईंको भनाइसँग मिल्छ कि मिल्दैन सँगै जाँच्नुहोस्।' },
};

export function WorkerVoiceWritingPrompt() {
    const [language, setLanguage] = useState<ReportLanguageCode>('ko');
    const [printError, setPrintError] = useState(false);
    const paper = useRef<HTMLDivElement>(null);
    const { question, invitation, help } = prompts[language];

    function printPrompt() {
        if (!paper.current) return;
        const sheet = window.open('', '_blank', 'popup');
        if (!sheet) { setPrintError(true); return; }
        sheet.opener = null;
        setPrintError(false);
        sheet.document.documentElement.lang = language;
        sheet.document.title = question;
        const style = sheet.document.createElement('style');
        style.textContent = '@page { size: A4; margin: 20mm } body { margin: 0; color: #162d33; font: 14pt/1.7 system-ui, sans-serif; } h4 { font-size: 21pt; } .writing-line { height: 19mm; border-bottom: 1px solid #777; }';
        sheet.document.head.append(style);
        sheet.document.body.append(sheet.document.importNode(paper.current, true));
        sheet.addEventListener('afterprint', () => sheet.close(), { once: true });
        sheet.focus();
        sheet.print();
    }

    return (
        <details className="mt-4 rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
            <summary className="cursor-pointer font-bold">기록지 작성 질문 · 언어 선택과 인쇄</summary>
            <label className="mt-3 block font-semibold">근로자가 선택한 언어
                <select value={language} onChange={event => setLanguage(event.target.value as ReportLanguageCode)} className="ml-2 max-w-full rounded border p-2">
                    {Object.values(REPORT_LANGUAGE_POLICIES).map(policy => <option key={policy.code} value={policy.code}>{policy.languageNameKo} · {new Intl.DisplayNames([policy.locale], { type: 'language' }).of(policy.code)}</option>)}
                </select>
            </label>
            <div ref={paper} lang={language} className="my-3 rounded-lg bg-slate-50 p-4 dark:bg-slate-800">
                <h4 className="font-bold">{question}</h4>
                <p className="mt-2">{invitation}</p>
                <p className="mt-2">{help}</p>
                <div aria-hidden="true" className="writing-line" />
                <div aria-hidden="true" className="writing-line" />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">기존 1안·2안 및 V2.2 통합본(PSI-RA-02 · 12개 언어 · 4문항 Q1~Q4) 작성 질문입니다. Q4는 개인·현장 중 한 칸만 적어도 되며, 긴급 안내는 작업중지 → 안전한 곳 대피 → 즉시 보고 순서를 따릅니다.</p>
            <button type="button" onClick={printPrompt} className="mt-2 min-h-11 rounded-lg border px-3 font-bold">선택한 언어로 질문 인쇄</button>
            {printError && <p role="status">인쇄 창을 열 수 없습니다. 팝업을 허용한 뒤 다시 시도해 주세요.</p>}
        </details>
    );
}
