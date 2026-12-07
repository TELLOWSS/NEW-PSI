import {
  SAFETY_NOTICE_LANGUAGES,
  getSafetyNoticeLanguageOption,
  type SafetyNotice,
} from './safetyNoticeStore';
import { resolveNoticeLocalizedContent } from './safetyNoticeTranslations';

export type VoiceSupportStatus = 'supported' | 'fallback_subtitle';

export interface SpeechVoiceLike {
  lang: string;
  name?: string;
  localService?: boolean;
}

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
  chunks: string[];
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

export const normalizeLocaleTag = (rawLang: string): string =>
  String(rawLang || '')
    .trim()
    .replace(/_/g, '-')
    .toLowerCase();

const isNaturalOnlineVoice = (voice: SpeechVoiceLike): boolean => {
  const name = String(voice.name || '').toLowerCase();
  return (
    name.includes('natural') ||
    name.includes('online') ||
    name.includes('google') ||
    voice.localService === false
  );
};

export const findBestSpeechVoice = <T extends SpeechVoiceLike>(
  voices: readonly T[],
  speechLang: string,
): T | null => {
  if (!voices || voices.length === 0) return null;
  const target = normalizeLocaleTag(speechLang);
  const targetPrefix = target.split('-')[0];
  if (!targetPrefix) return null;

  const exactMatches = voices.filter(v => normalizeLocaleTag(v.lang) === target);
  if (exactMatches.length > 0) {
    return exactMatches.find(isNaturalOnlineVoice) || exactMatches[0];
  }

  const prefixMatches = voices.filter(v => {
    const norm = normalizeLocaleTag(v.lang);
    return norm === targetPrefix || norm.startsWith(`${targetPrefix}-`);
  });
  if (prefixMatches.length > 0) {
    return prefixMatches.find(isNaturalOnlineVoice) || prefixMatches[0];
  }

  return null;
};

export const inspectSpeechVoiceSupport = (
  providedVoices?: ReadonlyArray<SpeechVoiceLike>,
): Record<string, VoiceSupportEntry> => {
  const voices =
    providedVoices ??
    (typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis.getVoices()
      : []);

  const result: Record<string, VoiceSupportEntry> = {};
  const voicesUnloaded = voices.length === 0;

  for (const langOpt of SAFETY_NOTICE_LANGUAGES) {
    const matched = findBestSpeechVoice(voices, langOpt.speechLang);

    if (matched) {
      result[langOpt.code] = {
        code: langOpt.code,
        status: 'supported',
        voiceName: matched.name || matched.lang,
        isLocal: Boolean(matched.localService),
      };
    } else if (voicesUnloaded && langOpt.code === 'ko') {
      // Initial empty getVoices() before browser voiceschanged fires still speaks Korean cleanly via OS default
      result[langOpt.code] = {
        code: langOpt.code,
        status: 'supported',
        voiceName: '시스템 기본 한국어',
        isLocal: true,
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

export const summarizeBrowserVoiceDiagnostics = (
  providedVoices?: ReadonlyArray<SpeechVoiceLike>,
): {
  totalVoices: number;
  supportedCodes: string[];
  supportedLabels: string[];
  recommendationText: string;
} => {
  const voices =
    providedVoices ??
    (typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis.getVoices()
      : []);
  const supportMap = inspectSpeechVoiceSupport(voices);
  const supportedOpts = SAFETY_NOTICE_LANGUAGES.filter(
    opt => supportMap[opt.code]?.status === 'supported',
  );
  const supportedCodes = supportedOpts.map(o => o.code);
  const supportedLabels = supportedOpts.map(o => o.label);

  const recommendationText =
    voices.length === 0
      ? '브라우저 음성 목록을 불러오는 중이거나 미지원 환경입니다. 🔊 음성 테스트로 스피커 출력을 먼저 확인하세요.'
      : supportedOpts.length <= 2
        ? `현재 이 브라우저에서 ${supportedLabels.join('·')} 음성만 지원됩니다. 나머지 언어는 Microsoft Edge 브라우저에서 Natural 음성이 자동 활성화되며 화면 대형 자막·QR로 함께 안내됩니다.`
        : `현재 ${supportedOpts.length}개 언어(${supportedLabels.join('·')})의 직접 음성 재생을 지원합니다.`;

  return {
    totalVoices: voices.length,
    supportedCodes,
    supportedLabels,
    recommendationText,
  };
};

export const normalizeTtsTextForSpeech = (rawText: string, langCode: string): string => {
  let text = String(rawText || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (langCode === 'ko') {
    text = text
      .replace(/(\d+(?:\.\d+)?)\s*m\/s/gi, '초속 $1미터')
      .replace(/(\d+(?:\.\d+)?)\s*km\/h/gi, '시속 $1킬로미터')
      .replace(/(\d+(?:\.\d+)?)\s*m(?![a-zA-Z])/g, '$1미터')
      .replace(/·/g, ', ');
  }

  return text.replace(/\s+/g, ' ').trim();
};

export const splitSpeechChunks = (rawText: string, maxChars = 110): string[] => {
  const text = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  const sentenceParts = text
    .split(/(?<=[.!?。？！\n])\s+/)
    .map(p => p.trim())
    .filter(Boolean);

  const rawSegments = sentenceParts.length > 0 ? sentenceParts : [text];
  const chunks: string[] = [];

  for (const segment of rawSegments) {
    if (segment.length <= maxChars) {
      chunks.push(segment);
      continue;
    }

    // Sub-split long single sentences on commas/semicolons first, then words
    const subParts = segment.split(/(?<=[,;،、])\s*/).filter(Boolean);
    let buffer = '';

    const flushWordSplit = (longStr: string) => {
      const words = longStr.split(/\s+/).filter(Boolean);
      let line = '';
      for (const word of words) {
        if (word.length > maxChars) {
          if (line) {
            chunks.push(line);
            line = '';
          }
          for (let i = 0; i < word.length; i += maxChars) {
            chunks.push(word.slice(i, i + maxChars));
          }
          continue;
        }
        const candidate = line ? `${line} ${word}` : word;
        if (candidate.length <= maxChars) {
          line = candidate;
        } else {
          if (line) chunks.push(line);
          line = word;
        }
      }
      if (line) chunks.push(line);
    };

    for (const part of subParts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (trimmed.length > maxChars) {
        if (buffer) {
          chunks.push(buffer);
          buffer = '';
        }
        flushWordSplit(trimmed);
        continue;
      }
      const next = buffer ? `${buffer} ${trimmed}` : trimmed;
      if (next.length <= maxChars) {
        buffer = next;
      } else {
        if (buffer) chunks.push(buffer);
        buffer = trimmed;
      }
    }
    if (buffer) chunks.push(buffer);
  }

  return chunks.filter(Boolean);
};

export const unlockSpeechSynthesisSync = (): void => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    window.speechSynthesis.resume();
    // Minimal silent utterance within user gesture context to unlock iOS/Safari audio pipeline
    const primer = new SpeechSynthesisUtterance(' ');
    primer.volume = 0;
    primer.rate = 2;
    window.speechSynthesis.speak(primer);
  } catch {
    // Ignore environments blocking primer speech
  }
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
  singleLanguageOnly?: boolean;
}): TbmRelayStep[] => {
  const {
    notice,
    selectedLangCodes,
    includeKoreanLead,
    includeBridgePrompt,
    voiceSupportMap,
    singleLanguageOnly = false,
  } = options;
  const steps: TbmRelayStep[] = [];
  const uniqueCodes = Array.from(new Set(selectedLangCodes.filter(Boolean)));
  if (uniqueCodes.length === 0) return steps;

  const queueCodes = singleLanguageOnly
    ? [uniqueCodes[0]]
    : includeKoreanLead && uniqueCodes[0] !== 'ko'
      ? ['ko', ...uniqueCodes.filter(code => code !== 'ko')]
      : uniqueCodes;

  const pushStep = (raw: Omit<TbmRelayStep, 'speakText' | 'chunks'> & { rawSpeakText: string }) => {
    const speechNormLang = raw.speakLang.split('-')[0].toLowerCase() === 'ko' ? 'ko' : raw.langCode;
    const speakText = normalizeTtsTextForSpeech(raw.rawSpeakText, speechNormLang);
    const chunks = splitSpeechChunks(speakText, 110);
    steps.push({
      id: raw.id,
      langCode: raw.langCode,
      langLabel: raw.langLabel,
      flag: raw.flag,
      phase: raw.phase,
      speakText,
      chunks: chunks.length > 0 ? chunks : [speakText],
      speakLang: raw.speakLang,
      displayTitleKo: raw.displayTitleKo,
      displayBodyKo: raw.displayBodyKo,
      displayTitleLocalized: raw.displayTitleLocalized,
      displayBodyLocalized: raw.displayBodyLocalized,
      isTranslated: raw.isTranslated,
      mode: raw.mode,
    });
  };

  for (const code of queueCodes) {
    const langOpt = getSafetyNoticeLanguageOption(code);
    const localized = resolveNoticeLocalizedContent(notice, code);

    if (code === 'ko') {
      pushStep({
        id: `step-ko-lead-${steps.length}`,
        langCode: 'ko',
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'lead_ko',
        rawSpeakText: singleLanguageOnly
          ? `${notice.title}. ${notice.body}`
          : `한국인 관리자 및 전 현장 근로자 안내입니다. ${notice.title}. ${notice.body}`,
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

    if (!singleLanguageOnly && includeBridgePrompt) {
      pushStep({
        id: `step-bridge-${code}-${steps.length}`,
        langCode: code,
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'bridge_ko',
        rawSpeakText: langOpt.koreanLeadIn,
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
      pushStep({
        id: `step-untranslated-${code}-${steps.length}`,
        langCode: code,
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'notice_body',
        rawSpeakText: `${langOpt.label} 번역본이 아직 등록되지 않아 한국어 원문과 화면 QR을 안내합니다. ${notice.title}.`,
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
      pushStep({
        id: `step-native-${code}-${steps.length}`,
        langCode: code,
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'notice_body',
        rawSpeakText: `${localized.title}. ${localized.body}`,
        speakLang: langOpt.speechLang,
        displayTitleKo: notice.title,
        displayBodyKo: notice.body,
        displayTitleLocalized: localized.title,
        displayBodyLocalized: localized.body,
        isTranslated: true,
        mode: 'native_tts',
      });
    } else {
      pushStep({
        id: `step-fallback-${code}-${steps.length}`,
        langCode: code,
        langLabel: langOpt.label,
        flag: langOpt.flag,
        phase: 'notice_body',
        rawSpeakText: `${langOpt.label} 근로자분들은 화면의 ${langOpt.label} 대형 자막과 스마트폰 QR을 확인해 주세요.`,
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
