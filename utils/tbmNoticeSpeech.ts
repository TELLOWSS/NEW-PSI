import {
  SAFETY_NOTICE_LANGUAGES,
  getSafetyNoticeLanguageOption,
  type SafetyNotice,
} from './safetyNoticeStore';
import { resolveNoticeLocalizedContent } from './safetyNoticeTranslations';

export type VoiceSupportStatus = 'supported' | 'fallback_subtitle';

export interface VoiceSupportEntry {
  code: string;
  status: VoiceSupportStatus;
  voiceName: string;
  isLocal: boolean;
}

export interface TbmRelayStep {
  id: string;
  langCode: string;
  langLabel: string;
  flag: string;
  phase: 'lead_ko' | 'bridge_ko' | 'notice_body' | 'chant';
  speakText: string;
  speakLang: string;
  displayTitleKo: string;
  displayBodyKo: string;
  displayTitleLocalized: string;
  displayBodyLocalized: string;
  isTranslated: boolean;
  mode: 'native_tts' | 'subtitle_guidance' | 'untranslated_guard';
}

export const SAFETY_CHANT_TEXT =
  '작업 전 안전 확인 완료! 우리 모두 오늘도 안전! 안전! 안전!';

export const inspectSpeechVoiceSupport = (
  providedVoices?: ReadonlyArray<{ lang: string; name?: string; localService?: boolean }>,
): Record<string, VoiceSupportEntry> => {
  const voices =
    providedVoices ??
    (typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis.getVoices()
      : []);

  const result: Record<string, VoiceSupportEntry> = {};

  for (const langOpt of SAFETY_NOTICE_LANGUAGES) {
    const targetLower = langOpt.speechLang.toLowerCase();
    const prefix = targetLower.split('-')[0];

    const exact = voices.find(v => String(v.lang || '').toLowerCase() === targetLower);
    const partial =
      exact ||
      voices.find(v => String(v.lang || '').toLowerCase().startsWith(`${prefix}-`)) ||
      voices.find(v => String(v.lang || '').toLowerCase() === prefix);

    if (partial) {
      result[langOpt.code] = {
        code: langOpt.code,
        status: 'supported',
        voiceName: partial.name || partial.lang,
        isLocal: Boolean(partial.localService),
      };
    } else {
      result[langOpt.code] = {
        code: langOpt.code,
        status: 'fallback_subtitle',
        voiceName: '',
        isLocal: false,
      };
    }
  }

  return result;
};

export const playTbmAttentionChime = (): void => {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + startOffset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + duration + 0.02);
    };

    playTone(523.25, 0, 0.18); // C5
    playTone(659.25, 0.16, 0.24); // E5

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 650);
  } catch {
    // Ignore audio context autoplay or hardware restrictions
  }
};

export const buildTbmRelayQueue = (options: {
  notice: SafetyNotice;
  selectedLangCodes: readonly string[];
  includeKoreanLead: boolean;
  includeBridgePrompt: boolean;
  voiceSupportMap: Record<string, VoiceSupportEntry>;
}): TbmRelayStep[] => {
  const { notice, selectedLangCodes, includeKoreanLead, includeBridgePrompt, voiceSupportMap } = options;
  const steps: TbmRelayStep[] = [];
  const uniqueCodes = Array.from(new Set(selectedLangCodes.filter(Boolean)));
  if (uniqueCodes.length === 0) return steps;

  const queueCodes =
    includeKoreanLead && uniqueCodes[0] !== 'ko'
      ? ['ko', ...uniqueCodes.filter(code => code !== 'ko')]
      : uniqueCodes;

  for (const code of queueCodes) {
    const langOpt = getSafetyNoticeLanguageOption(code);
    const localized = resolveNoticeLocalizedContent(notice, code);

    if (code === 'ko') {
      steps.push({
        id: `step-ko-lead-${steps.length}`,
        langCode: 'ko',
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'lead_ko',
        speakText: `한국인 관리자 및 전 현장 근로자 안내입니다. ${notice.title}. ${notice.body}`,
        speakLang: 'ko-KR',
        displayTitleKo: notice.title,
        displayBodyKo: notice.body,
        displayTitleLocalized: notice.title,
        displayBodyLocalized: notice.body,
        isTranslated: true,
        mode: 'native_tts',
      });
      continue;
    }

    if (includeBridgePrompt) {
      steps.push({
        id: `step-bridge-${code}-${steps.length}`,
        langCode: code,
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'bridge_ko',
        speakText: langOpt.koreanLeadIn,
        speakLang: 'ko-KR',
        displayTitleKo: notice.title,
        displayBodyKo: notice.body,
        displayTitleLocalized: localized.title,
        displayBodyLocalized: localized.body,
        isTranslated: localized.isTranslated,
        mode: 'native_tts',
      });
    }

    if (!localized.isTranslated) {
      steps.push({
        id: `step-untranslated-${code}-${steps.length}`,
        langCode: code,
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'notice_body',
        speakText: `${langOpt.label} 번역본이 아직 등록되지 않아 한국어 원문과 화면 QR을 안내합니다. ${notice.title}.`,
        speakLang: 'ko-KR',
        displayTitleKo: notice.title,
        displayBodyKo: notice.body,
        displayTitleLocalized: localized.title,
        displayBodyLocalized: localized.body,
        isTranslated: false,
        mode: 'untranslated_guard',
      });
      continue;
    }

    const support = voiceSupportMap[code];
    if (support && support.status === 'supported') {
      steps.push({
        id: `step-native-${code}-${steps.length}`,
        langCode: code,
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'notice_body',
        speakText: `${localized.title}. ${localized.body}`,
        speakLang: langOpt.speechLang,
        displayTitleKo: notice.title,
        displayBodyKo: notice.body,
        displayTitleLocalized: localized.title,
        displayBodyLocalized: localized.body,
        isTranslated: true,
        mode: 'native_tts',
      });
    } else {
      steps.push({
        id: `step-fallback-${code}-${steps.length}`,
        langCode: code,
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'notice_body',
        speakText: `${langOpt.label} 근로자분들은 화면의 ${langOpt.label} 대형 자막과 스마트폰 QR을 확인해 주세요.`,
        speakLang: 'ko-KR',
        displayTitleKo: notice.title,
        displayBodyKo: notice.body,
        displayTitleLocalized: localized.title,
        displayBodyLocalized: localized.body,
        isTranslated: true,
        mode: 'subtitle_guidance',
      });
    }
  }

  return steps;
};
