import { playAetherAudioCue } from './aetherAudioHaptics';
import type { AetherActId, AetherPhysicsTelemetry } from './aetherSafetyMath';
import { findBestSpeechVoice } from './tbmNoticeSpeech';

export type AetherBriefingVoicePersona = 'Charon' | 'Kore';
export type AetherBriefingMode = 'neural_studio' | 'natural_browser' | 'subtitle_only';

export interface AetherBriefingLine {
  actId: AetherActId;
  headline: string;
  spokenText: string;
}

const sessionTtsCache = new Map<string, { audioBase64: string; mimeType: string }>();
const inFlightTtsRequests = new Map<string, Promise<{ audioBase64: string; mimeType: string } | null>>();
let briefingAudioCtx: AudioContext | null = null;

const fetchStudioTts = async (
  text: string,
  voiceName: AetherBriefingVoicePersona,
  signal?: AbortSignal,
): Promise<{ audioBase64: string; mimeType: string } | null> => {
  const cleanText = text.trim().slice(0, 410);
  if (!cleanText) return null;
  const cacheKey = `${voiceName}\u0000${cleanText}`;
  const cached = sessionTtsCache.get(cacheKey);
  if (cached) return cached;

  const existingInFlight = inFlightTtsRequests.get(cacheKey);
  if (existingInFlight && !signal) {
    return existingInFlight;
  }

  const reqPromise = (async (): Promise<{ audioBase64: string; mimeType: string } | null> => {
    try {
      const res = await fetch('/api/gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          action: 'briefing.tts',
          text: cleanText,
          voiceName,
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { ok?: boolean; audioBase64?: string; mimeType?: string };
      if (!json?.ok || !json.audioBase64) return null;
      const payload = {
        audioBase64: json.audioBase64,
        mimeType: json.mimeType || 'audio/L16;codec=pcm;rate=24000',
      };
      if (sessionTtsCache.size >= 30) {
        const oldest = sessionTtsCache.keys().next().value;
        if (oldest) sessionTtsCache.delete(oldest);
      }
      sessionTtsCache.set(cacheKey, payload);
      return payload;
    } catch {
      return null;
    } finally {
      inFlightTtsRequests.delete(cacheKey);
    }
  })();

  if (!signal) {
    inFlightTtsRequests.set(cacheKey, reqPromise);
  }
  return reqPromise;
};

/** Pre-warms Gemini Studio Neural TTS for upcoming Act N+1 so scene transitions play smoothly without 4s gaps. */
export const prefetchExecutiveBriefingLine = (
  text: string,
  voiceName: AetherBriefingVoicePersona,
): void => {
  if (typeof fetch === 'undefined' || !text.trim()) return;
  void fetchStudioTts(text, voiceName);
};

const getBriefingAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!briefingAudioCtx) {
    try {
      briefingAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (briefingAudioCtx.state === 'suspended') {
    briefingAudioCtx.resume().catch(() => {});
  }
  return briefingAudioCtx;
};

const cleanSymbolForSpeech = (raw: string): string =>
  raw
    .replace(/#0*(\d+)/g, '$1번 ')
    .replace(/(\d+(?:\.\d+)?)\s*m\/s\s*(?:≥|>=)\s*\d+(?:\.\d+)?\s*m\/s/gi, '초속 $1미터 기준 초과')
    .replace(/(\d+(?:\.\d+)?)\s*m\/s/gi, '초속 $1미터')
    .replace(/(\d+(?:\.\d+)?)\s*Pa/gi, '$1파스칼')
    .replace(/->|→|≥|≤|>=|<=/g, ' ')
    .replace(/ΔT/g, '양생 온도 편차')
    .replace(/\s+/g, ' ')
    .trim();

/** Converts mathematical telemetry into natural spoken Korean broadcast sentences (0% robotic math symbols). */
export const buildExecutiveBriefingScript = (
  telemetry: AetherPhysicsTelemetry,
  orbitLayerLabel = '골조 공정',
): Record<AetherActId, AetherBriefingLine> => {
  const leadSite = telemetry.rankedSites[0];
  const scoreStr = telemetry.safetyIndex.toFixed(1);
  const spokenReasons = telemetry.vetoReasons.map(cleanSymbolForSpeech).join(' 및 ');
  const vetoNote = telemetry.vetoTriggered
    ? `특히 ${spokenReasons} 상황이 감지되어 안전 상한 경보가 발령 중입니다.`
    : '이 지수는 참고용입니다. 작업 가능 여부는 현장 담당자가 확인해 주세요.';

  const pendingCount = telemetry.pendingPhotoCount;
  const photoLead = telemetry.photoUnreported
    ? '접수된 장비 안전 사진이 아직 없어 현장 확인이 필요합니다.'
    : pendingCount > 0
      ? `본사 검토를 기다리는 장비 사진이 ${pendingCount}건 있습니다.`
      : '현재 본사 검토 대기 중인 장비 사진이 없습니다.';

  const peakNode = cleanSymbolForSpeech(telemetry.peakSpectrumNodeLabel);
  const peakPct = Math.round(telemetry.peakSpectrumValue * 100);

  const windGust = telemetry.peakWindGustMs.toFixed(1);
  const windSite = telemetry.peakWindSiteLabel || leadSite?.shortLabel || '주요 현장';
  const windGuidance =
    telemetry.peakWindGustMs >= 15
      ? '초속 15미터 강풍 기준을 넘어 양중과 고소 작업 통제가 필요합니다.'
      : telemetry.peakWindGustMs >= 10
        ? '고소 작업 및 크레인 인양 전 풍속 재점검을 권장합니다.'
        : '작업 전 현장 풍속과 작업 조건을 확인해 주세요.';

  const closurePct = telemetry.closureRatePct.toFixed(0);
  const closureNote =
    telemetry.closureRatePct >= 80
      ? '대부분의 지적 사항이 신속히 종결되며 안정 궤도에 수렴하고 있습니다.'
      : '미결 시정 조치와 보완 이행 확인에 본사 집중 지원이 필요합니다.';

  return {
    0: {
      actId: 0,
      headline: `참고 지수 ${scoreStr}점 · ${telemetry.vetoTriggered ? '상한 경보 발령' : '현장 확인 필요'}`,
      spokenText: `선택 범위의 참고 지수는 ${scoreStr}점입니다. ${vetoNote}`,
    },
    1: {
      actId: 1,
      headline: `3D 공종·현장 부하 · 대기 사진 ${pendingCount}건`,
      spokenText: `두 번째 화면은 여덟 개 핵심 공종과 현장별 안전 사진 부하입니다. ${photoLead}`,
    },
    2: {
      actId: 2,
      headline: `${orbitLayerLabel} 집중 스펙트럼 · ${peakNode}`,
      spokenText: `세 번째 ${orbitLayerLabel} 입체 스펙트럼에서는 ${peakNode} 항목의 위험 신호가 ${peakPct}퍼센트로 가장 높게 포착되었습니다.`,
    },
    3: {
      actId: 3,
      headline: telemetry.missingWeatherCount ? `기상 미수신 ${telemetry.missingWeatherCount}곳` : `${windSite} 순간풍속 초속 ${windGust}미터`,
      spokenText: (telemetry.missingWeatherCount ? `기상 자료를 받지 못한 현장이 ${telemetry.missingWeatherCount}곳 있습니다. ` : '') +
        (windSite === '기상 미수신' ? '현장 기상 상태를 직접 확인해 주세요.' :
          `수신한 자료 중 ${windSite} 구간의 최대 순간풍속이 초속 ${windGust}미터이며, ${windGuidance}`),
    },
    4: {
      actId: 4,
      headline: `시정조치 수렴률 ${closurePct}퍼센트`,
      spokenText: `마지막으로 시정 조치 수렴률은 ${closurePct}퍼센트입니다. ${closureNote}`,
    },
  };
};

const isTrueNaturalVoice = (name: string | undefined, localService: boolean | undefined): boolean => {
  const lower = String(name || '').toLowerCase();
  if (lower.includes('heami') || lower.includes('espeak') || lower.includes('festival')) {
    return false;
  }
  return (
    lower.includes('natural') ||
    lower.includes('online') ||
    lower.includes('neural') ||
    lower.includes('google') ||
    localService === false
  );
};

/** Decodes base64 WAV or raw Gemini 24kHz signed 16-bit PCM into a playable Web AudioBuffer. */
export const decodePcm16ToAudioBuffer = async (
  ctx: AudioContext,
  base64: string,
  mimeType = 'audio/L16;codec=pcm;rate=24000',
): Promise<AudioBuffer> => {
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }

  const lowerMime = mimeType.toLowerCase();
  if (lowerMime.includes('wav') || lowerMime.includes('mpeg') || lowerMime.includes('mp3') || lowerMime.includes('ogg')) {
    const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return await ctx.decodeAudioData(copy);
  }

  const rateMatch = mimeType.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Math.max(8000, Math.min(96000, Number(rateMatch[1]))) : 24000;
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const buffer = ctx.createBuffer(1, Math.max(1, sampleCount), sampleRate);
  const channel = buffer.getChannelData(0);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < sampleCount; i++) {
    channel[i] = view.getInt16(i * 2, true) / 32768;
  }
  return buffer;
};

export interface PlayBriefingLineOptions {
  text: string;
  voiceName: AetherBriefingVoicePersona;
  audioEnabled: boolean;
  durationFallbackMs?: number;
  onMode: (mode: AetherBriefingMode) => void;
  onLoading?: (loading: boolean) => void;
  onVoiceEnergy: (energy: number) => void;
  onDone: () => void;
}

/**
 * 3-Tier Executive Briefing Speech Controller:
 * Tier 1: Server Gemini Studio Neural TTS (/api/gateway action='briefing.tts') + real AnalyserNode lip-sync
 * Tier 2: Browser Natural Online voice only (excludes Windows Heami / robotic voices)
 * Tier 3: Zero-robotic fallback — quiet harmonic chime + teleprompter subtitle progression
 */
export const playExecutiveBriefingLine = (opts: PlayBriefingLineOptions): { cancel: () => void } => {
  const fallbackMs = opts.durationFallbackMs ?? 6000;
  let cancelled = false;
  let stepTimer: number | null = null;
  let energyRaf = 0;
  let activeSource: AudioBufferSourceNode | null = null;
  const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;

  const stopSpeechSynthesis = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  };

  const cleanup = () => {
    cancelled = true;
    opts.onLoading?.(false);
    if (stepTimer !== null) globalThis.clearTimeout(stepTimer);
    if (energyRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(energyRaf);
    abortCtrl?.abort();
    if (activeSource) {
      try {
        activeSource.onended = null;
        activeSource.stop();
        activeSource.disconnect();
      } catch {
        // ignore
      }
      activeSource = null;
    }
    stopSpeechSynthesis();
    opts.onVoiceEnergy(0);
  };

  if (!opts.audioEnabled) {
    opts.onLoading?.(false);
    opts.onMode('subtitle_only');
    opts.onVoiceEnergy(0);
    stepTimer = globalThis.setTimeout(() => {
      if (!cancelled) opts.onDone();
    }, fallbackMs) as unknown as number;
    return { cancel: cleanup };
  }

  const runTier2OrTier3 = () => {
    opts.onLoading?.(false);
    if (cancelled) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const voices = window.speechSynthesis.getVoices();
        const best = findBestSpeechVoice(voices, 'ko');
        if (best && isTrueNaturalVoice(best.name, best.localService)) {
          opts.onMode('natural_browser');
          stopSpeechSynthesis();
          const utter = new SpeechSynthesisUtterance(opts.text);
          utter.voice = best;
          utter.lang = best.lang || 'ko-KR';
          utter.rate = 0.98;
          utter.pitch = 1.0;

          const startMs = performance.now();
          const pulse = () => {
            if (cancelled) return;
            const elapsed = (performance.now() - startMs) * 0.006;
            const env = 0.35 + 0.32 * Math.abs(Math.sin(elapsed)) + 0.14 * Math.sin(elapsed * 2.7);
            opts.onVoiceEnergy(Math.min(0.88, env));
            energyRaf = requestAnimationFrame(pulse);
          };
          energyRaf = requestAnimationFrame(pulse);

          let finished = false;
          const finishUtter = () => {
            if (finished || cancelled) return;
            finished = true;
            if (energyRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(energyRaf);
            opts.onVoiceEnergy(0);
            stepTimer = globalThis.setTimeout(() => {
              if (!cancelled) opts.onDone();
            }, 700) as unknown as number;
          };
          utter.onend = finishUtter;
          utter.onerror = () => {
            if (cancelled) return;
            if (energyRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(energyRaf);
            opts.onVoiceEnergy(0);
            opts.onMode('subtitle_only');
            stepTimer = globalThis.setTimeout(() => {
              if (!cancelled) opts.onDone();
            }, fallbackMs) as unknown as number;
          };
          // Safety upper cap in case browser misses onend
          stepTimer = globalThis.setTimeout(finishUtter, 16_000) as unknown as number;
          window.speechSynthesis.speak(utter);
          return;
        }
      } catch {
        // Fall through to Tier 3
      }
    }

    // Tier 3: Robotic voices banned — play calm harmonic pulse & show studio subtitle
    opts.onMode('subtitle_only');
    opts.onVoiceEnergy(0);
    playAetherAudioCue('pulse', true);
    stepTimer = globalThis.setTimeout(() => {
      if (!cancelled) opts.onDone();
    }, fallbackMs) as unknown as number;
  };

  const playBuffer = (ctx: AudioContext, audioBuf: AudioBuffer) => {
    if (cancelled) return;
    opts.onMode('neural_studio');
    const source = ctx.createBufferSource();
    source.buffer = audioBuf;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const gain = ctx.createGain();
    gain.gain.value = 1.0;
    source.connect(analyser);
    analyser.connect(gain);
    gain.connect(ctx.destination);
    activeSource = source;

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const tickEnergy = () => {
      if (cancelled || !activeSource) return;
      analyser.getByteTimeDomainData(dataArray);
      let sumSq = 0;
      for (let i = 0; i < dataArray.length; i++) {
        const norm = (dataArray[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / dataArray.length);
      opts.onVoiceEnergy(Math.min(1.0, rms * 3.8));
      energyRaf = requestAnimationFrame(tickEnergy);
    };
    energyRaf = requestAnimationFrame(tickEnergy);

    source.onended = () => {
      if (energyRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(energyRaf);
      opts.onVoiceEnergy(0);
      activeSource = null;
      if (!cancelled) {
        stepTimer = globalThis.setTimeout(() => {
          if (!cancelled) opts.onDone();
        }, 900) as unknown as number;
      }
    };
    source.start(0);
  };

  void (async () => {
    try {
      const ctx = getBriefingAudioContext();
      if (!ctx) {
        runTier2OrTier3();
        return;
      }
      const cleanText = opts.text.trim().slice(0, 410);
      const cacheKey = `${opts.voiceName}\u0000${cleanText}`;
      const cached = sessionTtsCache.get(cacheKey);
      if (!cached) {
        opts.onLoading?.(true);
      }
      const payload = cached || (await fetchStudioTts(cleanText, opts.voiceName, abortCtrl?.signal));
      opts.onLoading?.(false);
      if (!payload) {
        runTier2OrTier3();
        return;
      }
      if (cancelled) return;
      const decoded = await decodePcm16ToAudioBuffer(ctx, payload.audioBase64, payload.mimeType);
      if (!cancelled) {
        playBuffer(ctx, decoded);
      }
    } catch {
      opts.onLoading?.(false);
      if (!cancelled) runTier2OrTier3();
    }
  })();

  return { cancel: cleanup };
};
