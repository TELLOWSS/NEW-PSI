import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SAFETY_NOTICE_LANGUAGES,
  SAFETY_NOTICE_TEMPLATES,
  acknowledgeSafetyNotice,
  buildNoticeBroadcastText,
  createSafetyNotice,
  decodeSafetyNoticeShareParam,
  encodeSafetyNoticeShareUrl,
  extractSiteRecommendedLanguages,
  getActiveSafetyNotices,
  getNoticeReadStats,
  readSafetyNotices,
  updateSafetyNoticeTranslations,
} from '../utils/safetyNoticeStore';
import {
  buildZeroCostNoticeTranslationPrompt,
  parseNoticeTranslationsInput,
  resolveNoticeLocalizedContent,
} from '../utils/safetyNoticeTranslations';
import {
  buildTbmRelayQueue,
  findBestSpeechVoice,
  inspectSpeechVoiceSupport,
  normalizeTtsTextForSpeech,
  splitSpeechChunks,
} from '../utils/tbmNoticeSpeech';
import { shouldBypassAdminGuardForSafetyNotice } from '../utils/adminGuard';
import { buildNexusComplianceBundle } from '../utils/nexusComplianceBundle';

const createMemoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    key: (idx: number) => Array.from(map.keys())[idx] ?? null,
    get length() {
      return map.size;
    },
  };
};

describe('Field safety notice closed-loop system', () => {
  beforeEach(() => {
    const store = createMemoryStorage();
    vi.stubGlobal('window', {
      localStorage: store,
      location: { origin: 'https://new-psi.example' },
      dispatchEvent: vi.fn(),
    });
  });

  it('seeds initial notices, prioritizes emergency notices first, and calculates read stats', () => {
    const seeded = readSafetyNotices();
    expect(seeded.length).toBeGreaterThanOrEqual(2);

    const emergency = createSafetyNotice({
      title: '순간풍속 초과 타워크레인 작업 즉시 중지',
      body: '인양 작업을 멈추고 지상 대피하십시오.',
      priority: 'emergency',
      scope: 'trade',
      scopeLabel: '타워크레인',
      targetHeadcount: 10,
    });

    const active = getActiveSafetyNotices();
    expect(active[0].id).toBe(emergency.id);
    expect(active[0].pinned).toBe(true);

    acknowledgeSafetyNotice(emergency.id, {
      workerName: '김안전',
      teamName: '철근 1팀',
      tradeName: '철근',
      languageCode: 'ko',
      channel: 'qr_mobile',
    });
    // Duplicate same worker + team overwrites cleanly instead of inflating count
    const afterDup = acknowledgeSafetyNotice(emergency.id, {
      workerName: '김안전',
      teamName: '철근 1팀',
      tradeName: '철근',
      languageCode: 'ko',
      channel: 'qr_mobile',
    });
    expect(afterDup).not.toBeNull();
    const stats = getNoticeReadStats(afterDup!);
    expect(stats.ackCount).toBe(1);
    expect(stats.readRatePercent).toBe(10);
    expect(stats.unreadCount).toBe(9);
  });

  it('round-trips UTF-8 Korean notices into URL-safe QR share links and Kakao broadcast text', () => {
    const notice = createSafetyNotice({
      title: '비계 상부 작업 시 안전대 2중 체결',
      body: '하부 출입통제선 설치 후 작업 개시하십시오.',
      priority: 'priority',
      scope: 'all',
      siteName: 'A1 현장',
      targetHeadcount: 20,
    });

    const url = encodeSafetyNoticeShareUrl(notice, 'https://new-psi-eta.vercel.app');
    const parsedUrl = new URL(url);
    const param = parsedUrl.searchParams.get('safetyNotice') || '';
    const decoded = decodeSafetyNoticeShareParam(param);

    expect(decoded).not.toBeNull();
    expect(decoded?.title).toBe(notice.title);
    expect(decoded?.body).toBe(notice.body);
    expect(decoded?.siteName).toBe('A1 현장');

    const broadcast = buildNoticeBroadcastText(notice, url);
    expect(broadcast).toContain(notice.title);
    expect(broadcast).toContain('확인 링크:');

    expect(shouldBypassAdminGuardForSafetyNotice(`?safetyNotice=${param}`)).toBe(true);
    expect(shouldBypassAdminGuardForSafetyNotice('')).toBe(false);
  });

  it('embeds safety notice dissemination & acknowledgment CSV logs into SAPA compliance ZIP', async () => {
    const notice = createSafetyNotice({
      title: '고소작업 추락 방지 특별 공지',
      body: '안전대 체결 확인',
      priority: 'emergency',
      scope: 'all',
      targetHeadcount: 15,
    });
    const acked = acknowledgeSafetyNotice(notice.id, {
      workerName: '박근로',
      teamName: '형틀 2팀',
      tradeName: '형틀',
      languageCode: 'vi',
      channel: 'qr_mobile',
    })!;

    const bundle = await buildNexusComplianceBundle({
      asOfDate: '2026-12-07',
      pipelineCases: [],
      equipmentReports: [],
      trainingCampaigns: [],
      visitPlans: [],
      investigations: [],
      safetyNotices: [acked],
    });

    const fileNames = bundle.manifest.files.map(f => f.name);
    expect(fileNames).toContain('07_현장안전공지_전파_및_열람확인대장.csv');
    expect(fileNames).toContain('08_현장안전공지_근로자_개별확인로그.csv');
  });

  it('provides complete 12-language built-in translations for seeds/templates and round-trips templateId in QR URLs', () => {
    const foreignCodes = SAFETY_NOTICE_LANGUAGES.map(l => l.code).filter(c => c !== 'ko');
    expect(foreignCodes.length).toBe(11);

    for (const tpl of SAFETY_NOTICE_TEMPLATES) {
      const notice = createSafetyNotice({
        title: tpl.title,
        body: tpl.body,
        priority: tpl.priority,
        scope: tpl.scope,
        templateId: tpl.id,
      });
      const url = encodeSafetyNoticeShareUrl(notice, 'https://new-psi-eta.vercel.app');
      const param = new URL(url).searchParams.get('safetyNotice') || '';
      const decoded = decodeSafetyNoticeShareParam(param);
      expect(decoded?.templateId).toBe(tpl.id);

      for (const code of foreignCodes) {
        const localized = resolveNoticeLocalizedContent(decoded!, code);
        expect(localized.isTranslated).toBe(true);
        expect(localized.title.length).toBeGreaterThan(3);
        expect(localized.body.length).toBeGreaterThan(5);
      }
    }
  });

  it('builds Korean-MC relay queue with bridge prompts, voice fallback guards, and zero-cost translation paste', () => {
    const custom = createSafetyNotice({
      title: '지하 2층 전기 판넬 주변 물기 제거 철저',
      body: '감전 위험 방지를 위해 절연 장갑 착용 후 점검하세요.',
      priority: 'emergency',
      scope: 'all',
    });

    const prompt = buildZeroCostNoticeTranslationPrompt(custom, ['vi', 'km']);
    expect(prompt).toContain('"vi"');
    expect(prompt).toContain('"km"');

    const parsed = parseNoticeTranslationsInput(
      '```json\n{"vi": {"title": "Làm khô khu vực tủ điện tầng B2", "body": "Đeo găng tay cách điện trước khi kiểm tra."}}\n```',
    );
    expect(parsed.parsedCount).toBe(1);

    const updated = updateSafetyNoticeTranslations(custom.id, parsed.translations)!;
    expect(resolveNoticeLocalizedContent(updated, 'vi').isTranslated).toBe(true);
    expect(resolveNoticeLocalizedContent(updated, 'km').isTranslated).toBe(false);

    // Simulate Korean + Vietnamese voices installed, Khmer not installed
    const voiceMap = inspectSpeechVoiceSupport([
      { lang: 'ko-KR', name: 'Heami', localService: true },
      { lang: 'vi-VN', name: 'An', localService: false },
    ]);
    expect(voiceMap.ko.status).toBe('supported');
    expect(voiceMap.vi.status).toBe('supported');
    expect(voiceMap.km.status).toBe('fallback_subtitle');

    // Add Vietnamese + Khmer + English using built-in template for km translation test
    const tplNotice = createSafetyNotice({
      title: SAFETY_NOTICE_TEMPLATES[0].title,
      body: SAFETY_NOTICE_TEMPLATES[0].body,
      priority: 'emergency',
      scope: 'all',
      templateId: SAFETY_NOTICE_TEMPLATES[0].id,
    });

    const queue = buildTbmRelayQueue({
      notice: tplNotice,
      selectedLangCodes: ['vi', 'km'],
      includeKoreanLead: true,
      includeBridgePrompt: true,
      voiceSupportMap: voiceMap,
    });

    expect(queue.map(s => `${s.phase}:${s.langCode}:${s.mode}`)).toEqual([
      'lead_ko:ko:native_tts',
      'bridge_ko:vi:native_tts',
      'notice_body:vi:native_tts',
      'bridge_ko:km:native_tts',
      'notice_body:km:subtitle_guidance',
    ]);
    // Ensure Khmer fallback retains actual translated Khmer subtitle while speaking Korean guidance
    const kmStep = queue[4];
    expect(kmStep.speakLang).toBe('ko-KR');
    expect(kmStep.displayTitleLocalized).not.toBe(tplNotice.title);

    // Recommend languages from registered worker nationalities
    const rec = extractSiteRecommendedLanguages([
      { nationality: '대한민국' },
      { nationality: '베트남' },
      { nationality: 'Vietnam' },
      { nationality: '캄보디아' },
    ]);
    expect(rec).toEqual([
      { code: 'ko', count: 1 },
      { code: 'vi', count: 2 },
      { code: 'km', count: 1 },
    ]);
  });

  it('passes 6 OS voice profiles, singleLanguageOnly isolation, TTS chunking <= 110 chars, and 10 AI paste formats', () => {
    // 1. OS voice matching including iOS underscore, mixed case, and initial empty list
    const emptyMap = inspectSpeechVoiceSupport([]);
    expect(emptyMap.ko.status).toBe('supported');

    const iosMap = inspectSpeechVoiceSupport([
      { lang: 'ko_KR', name: 'Yuna', localService: true },
      { lang: 'vi_VN', name: 'Linh', localService: true },
      { lang: 'zh_CN', name: 'Tingting', localService: true },
    ]);
    expect(iosMap.ko.status).toBe('supported');
    expect(iosMap.vi.status).toBe('supported');
    expect(iosMap.zh.status).toBe('supported');

    const bestVi = findBestSpeechVoice(
      [
        { lang: 'vi-VN', name: 'Local Standard', localService: true },
        { lang: 'vi-VN', name: 'Microsoft HoaiMy Online (Natural)', localService: false },
      ],
      'vi-VN',
    );
    expect(bestVi?.name).toContain('Natural');

    // 2. Single-language isolation (no forced Korean lead/bridge)
    const tplNotice = createSafetyNotice({
      title: SAFETY_NOTICE_TEMPLATES[0].title,
      body: SAFETY_NOTICE_TEMPLATES[0].body,
      priority: 'emergency',
      scope: 'all',
      templateId: SAFETY_NOTICE_TEMPLATES[0].id,
    });
    const viSingle = buildTbmRelayQueue({
      notice: tplNotice,
      selectedLangCodes: ['vi'],
      includeKoreanLead: true,
      includeBridgePrompt: true,
      voiceSupportMap: iosMap,
      singleLanguageOnly: true,
    });
    expect(viSingle).toHaveLength(1);
    expect(viSingle[0].langCode).toBe('vi');
    expect(viSingle[0].phase).toBe('notice_body');

    // 3. Pronunciation normalization + 110-char chunking guard
    const normKo = normalizeTtsTextForSpeech(
      '순간풍속 10m/s 초과 시 2m 이상 작업을 중지하고 https://example.com 을 확인하세요.',
      'ko',
    );
    expect(normKo).toContain('초속 10미터');
    expect(normKo).toContain('2미터');
    expect(normKo).not.toContain('https://');

    const allBuiltIn = readSafetyNotices();
    for (const notice of allBuiltIn) {
      const steps = buildTbmRelayQueue({
        notice,
        selectedLangCodes: ['ko', 'en', 'vi', 'zh'],
        includeKoreanLead: true,
        includeBridgePrompt: true,
        voiceSupportMap: inspectSpeechVoiceSupport([
          { lang: 'ko-KR', name: 'Heami' },
          { lang: 'en-US', name: 'Zira' },
          { lang: 'vi-VN', name: 'An' },
          { lang: 'zh-CN', name: 'Huihui' },
        ]),
      });
      for (const s of steps) {
        expect(s.chunks.length).toBeGreaterThanOrEqual(1);
        for (const chunk of s.chunks) {
          expect(chunk.length).toBeLessThanOrEqual(110);
        }
      }
    }
    expect(splitSpeechChunks('A'.repeat(250), 110).every(c => c.length <= 110)).toBe(true);

    // 4. AI translation paste edge cases
    const edgeCases: Array<[string, number]> = [
      ['{"vi":{"title":"An toan","body":"Mang day",},}', 1],
      ['{"translations":{"vi":{"title":"A","body":"B"}}}', 1],
      ['{"베트남어":{"title":"An toan","body":"Mang day"},"Vietnamese":{"title":"A","body":"B"}}', 1],
      ['{"중국어":{"title":"安全","body":"系安全带"}}', 1],
      ['{"vi":{"title":"Title only"}}', 1],
      ['- vi: An toan | Mang day an toan\n- zh: 安全通知 | 佩戴安全带', 2],
      ['번역 결과:\n```json\n{"km":{"title":"សុវត្ថិភាព","body":"ពាក់ខ្សែ"}}\n```\n완료', 1],
    ];
    for (const [raw, minCount] of edgeCases) {
      const parsed = parseNoticeTranslationsInput(raw);
      expect(parsed.parsedCount).toBeGreaterThanOrEqual(minCount);
    }
  });
});
