// Plain-language prompts for facilitated conversations. Do not coach the answer during assessment.
export const fieldQuestions:Record<string,readonly [string,string,string,string]>={
    KO:['한국어','작업 전에 위험성평가를 왜 하나요?','이 장면에서 어디가 왜 위험한가요?','어떻게 위험을 줄일 수 있나요? 누구의 도움이 필요한가요?'],
    VI:['베트남어','Vì sao chúng ta đánh giá rủi ro trước khi làm việc?','Trong cảnh này, chỗ nào nguy hiểm? Vì sao?','Bạn có thể làm gì để giảm rủi ro? Bạn cần ai giúp?'],
    ZH:['중국어','为什么要在作业前评估风险？','这个场景中，哪里有危险？为什么？','你可以怎样降低风险？需要谁的帮助？'],
    KM:['크메르어','ហេតុអ្វីបានជាយើងវាយតម្លៃហានិភ័យមុនពេលធ្វើការ?','ក្នុងរូបភាពនេះ តើកន្លែងណាមានគ្រោះថ្នាក់? ហេតុអ្វី?','តើអ្នកអាចធ្វើអ្វីដើម្បីកាត់បន្ថយហានិភ័យ? តើអ្នកត្រូវការជំនួយពីអ្នកណា?'],
    ID:['인도네시아어','Mengapa kita menilai risiko sebelum bekerja?','Di bagian mana dalam situasi ini ada bahaya? Mengapa?','Apa yang dapat Anda lakukan untuk mengurangi risiko? Bantuan siapa yang Anda perlukan?'],
    MN:['몽골어','Ажил эхлэхээс өмнө яагаад эрсдэлийг үнэлдэг вэ?','Энэ зурагт хаана, яагаад аюултай байна вэ?','Эрсдэлийг яаж бууруулах вэ? Хэний тусламж хэрэгтэй вэ?'],
    RU:['러시아어','Зачем мы оцениваем риски перед началом работы?','Где здесь опасность и почему?','Как можно снизить риск? Чья помощь нужна?'],
    TH:['태국어','ทำไมเราต้องประเมินความเสี่ยงก่อนเริ่มงาน','ในภาพนี้ ตรงไหนมีอันตราย เพราะอะไร','คุณจะลดความเสี่ยงได้อย่างไร ต้องการความช่วยเหลือจากใคร'],
    MY:['미얀마어','အလုပ်မစမီ အန္တရာယ်ဖြစ်နိုင်ခြေကို ဘာကြောင့် အကဲဖြတ်ရပါသလဲ။','ဒီပုံထဲမှာ ဘယ်နေရာက အန္တရာယ်ရှိပါသလဲ။ ဘာကြောင့်လဲ။','အန္တရာယ်လျော့နည်းအောင် ဘာလုပ်နိုင်ပါသလဲ။ ဘယ်သူ့အကူအညီ လိုပါသလဲ။'],
    UZ:['우즈베크어','Ish boshlashdan oldin nima uchun xavflarni baholaymiz?','Bu vaziyatda qayer xavfli va nima uchun?','Xavfni qanday kamaytirish mumkin? Kimning yordami kerak?'],
    KK:['카자흐어','Жұмыс басталар алдында тәуекелді не үшін бағалаймыз?','Мына көріністе қай жер қауіпті және неліктен?','Қауіпті қалай азайтуға болады? Кімнің көмегі қажет?'],
    HI:['힌디어','काम शुरू करने से पहले हम जोखिम का आकलन क्यों करते हैं?','इस दृश्य में कहाँ और क्यों ख़तरा है?','आप जोखिम कैसे कम कर सकते हैं? किसकी मदद चाहिए?'],
};
export const languageLabel=(code:string)=>fieldQuestions[code]?.[0] || (code==='OTHER'?'기타 언어':code==='UNKNOWN'?'언어 미확인':code);
export const promptsGuide=['작업 전에 위험을 찾고 대책을 정하는 이유를 자기 말로 설명했나요?',
    '구체적인 위치와 그곳에서 위험이 생기는 이유를 짚었나요?',
    '위험에 맞는 행동이나 필요한 현장 지원을 제안했나요?'];
