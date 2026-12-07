import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import type { WorkerRecord } from '../../types';
import {
  PSI_SAFETY_NOTICES_UPDATED_EVENT,
  SAFETY_NOTICE_LANGUAGES,
  SAFETY_NOTICE_PRIORITY_META,
  SAFETY_NOTICE_SCOPE_LABELS,
  SAFETY_NOTICE_TEMPLATES,
  acknowledgeSafetyNotice,
  archiveSafetyNotice,
  buildNoticeBroadcastText,
  createSafetyNotice,
  deleteSafetyNotice,
  encodeSafetyNoticeShareUrl,
  extractSiteRecommendedLanguages,
  getNoticeReadStats,
  getSafetyNoticeLanguageOption,
  readSafetyNotices,
  togglePinSafetyNotice,
  updateSafetyNoticeTranslations,
  type SafetyNotice,
  type SafetyNoticePriority,
  type SafetyNoticeScope,
} from '../../utils/safetyNoticeStore';
import {
  buildZeroCostNoticeTranslationPrompt,
  parseNoticeTranslationsInput,
  resolveNoticeLocalizedContent,
} from '../../utils/safetyNoticeTranslations';
import {
  SAFETY_CHANT_TEXT,
  buildTbmRelayQueue,
  findBestSpeechVoice,
  inspectSpeechVoiceSupport,
  playTbmAttentionChime,
  summarizeBrowserVoiceDiagnostics,
  unlockSpeechSynthesisSync,
  type TbmRelayStep,
} from '../../utils/tbmNoticeSpeech';
import { emitPsiToast } from '../../utils/psiToast';
import { AnimatedNumber } from '../shared/AnimatedNumber';

export type SafetyNoticeDrawerTab = 'list' | 'compose' | 'kiosk';

interface SafetyNoticeDrawerProps {
  open: boolean;
  initialTab?: SafetyNoticeDrawerTab;
  initialNoticeId?: string;
  onClose: () => void;
  defaultSiteName?: string;
  workerRecords?: readonly WorkerRecord[];
}

const DEFAULT_FALLBACK_QUEUE = ['ko', 'vi', 'zh', 'en'];
const TBM_MC_PREFS_KEY = 'psi_tbm_mc_prefs_v1';

interface SavedTbmMcPrefs {
  queueLangs?: string[];
  speechRate?: number;
  includeKoreanLead?: boolean;
  includeBridgePrompt?: boolean;
  playChimeOnStart?: boolean;
}

const readSavedMcPrefs = (): SavedTbmMcPrefs => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(TBM_MC_PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedTbmMcPrefs;
  } catch {
    return {};
  }
};

export const SafetyNoticeDrawer: React.FC<SafetyNoticeDrawerProps> = ({
  open,
  initialTab = 'list',
  initialNoticeId,
  onClose,
  defaultSiteName = '전 현장',
  workerRecords = [],
}) => {
  const [tab, setTab] = useState<SafetyNoticeDrawerTab>(initialTab);
  const [notices, setNotices] = useState<SafetyNotice[]>(() => readSafetyNotices());
  const [priorityFilter, setPriorityFilter] = useState<SafetyNoticePriority | 'all'>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [selectedNoticeId, setSelectedNoticeId] = useState<string>(initialNoticeId || '');
  const [justCreatedNoticeId, setJustCreatedNoticeId] = useState<string>('');
  const isEdgeBrowser = useMemo(
    () => typeof navigator !== 'undefined' && /Edg(?:A|iOS)?\//.test(navigator.userAgent),
    [],
  );
  const kioskShortcutHandlersRef = useRef<{
    togglePlay: () => void;
    speakChant: () => void;
    stepLang: (dir: -1 | 1) => void;
  }>({
    togglePlay: () => {},
    speakChant: () => {},
    stepLang: () => {},
  });

  // Kiosk & TBM Korean MC state
  const [savedPrefs] = useState<SavedTbmMcPrefs>(() => readSavedMcPrefs());
  const [kioskLanguage, setKioskLanguage] = useState<string>('ko');
  const [queueLangs, setQueueLangs] = useState<string[]>(() =>
    Array.isArray(savedPrefs.queueLangs) ? savedPrefs.queueLangs : ['ko', 'vi', 'zh'],
  );
  const [includeKoreanLead, setIncludeKoreanLead] = useState<boolean>(
    savedPrefs.includeKoreanLead ?? true,
  );
  const [includeBridgePrompt, setIncludeBridgePrompt] = useState<boolean>(
    savedPrefs.includeBridgePrompt ?? true,
  );
  const [playChimeOnStart, setPlayChimeOnStart] = useState<boolean>(
    savedPrefs.playChimeOnStart ?? true,
  );
  const [speechRate, setSpeechRate] = useState<number>(savedPrefs.speechRate ?? 0.95);
  const [isKioskFullscreen, setIsKioskFullscreen] = useState(false);
  const [voiceSupportMap, setVoiceSupportMap] = useState(() => inspectSpeechVoiceSupport());
  const [voiceDiagnosticText, setVoiceDiagnosticText] = useState<string>('');
  const [speechErrorNote, setSpeechErrorNote] = useState<string>('');

  // Relay playback engine state & GC/race/watchdog refs
  const [relayQueue, setRelayQueue] = useState<TbmRelayStep[]>([]);
  const [relayIndex, setRelayIndex] = useState<number>(-1);
  const [isRelayPlaying, setIsRelayPlaying] = useState(false);
  const [isRelayPaused, setIsRelayPaused] = useState(false);
  const relayRunIdRef = useRef(0);
  const relayChunkIdxRef = useRef(0);
  const isManualCancelRef = useRef(false);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const watchdogTimerRef = useRef<number | null>(null);
  const speechRateRef = useRef(speechRate);
  speechRateRef.current = speechRate;

  // Zero-cost AI translation paste state
  const [translationPasteInput, setTranslationPasteInput] = useState('');

  // Compose state
  const [draftPriority, setDraftPriority] = useState<SafetyNoticePriority>('priority');
  const [draftScope, setDraftScope] = useState<SafetyNoticeScope>('all');
  const [draftScopeLabel, setDraftScopeLabel] = useState('전 현장 근로자');
  const [draftSiteName, setDraftSiteName] = useState(defaultSiteName);
  const [draftHeadcount, setDraftHeadcount] = useState('40');
  const [draftExpiresAt, setDraftExpiresAt] = useState(() =>
    new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
  );
  const [draftPinned, setDraftPinned] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftTemplateId, setDraftTemplateId] = useState<string | undefined>(undefined);
  const [draftTranslationsInput, setDraftTranslationsInput] = useState('');

  const clearWatchdog = useCallback(() => {
    if (watchdogTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  }, []);

  const stopRelayPlayback = useCallback(() => {
    relayRunIdRef.current += 1;
    relayChunkIdxRef.current = 0;
    isManualCancelRef.current = true;
    clearWatchdog();
    activeUtteranceRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsRelayPlaying(false);
    setIsRelayPaused(false);
    setRelayIndex(-1);
    setRelayQueue([]);
  }, [clearWatchdog]);

  useEffect(() => {
    const sync = () => setNotices(readSafetyNotices());
    window.addEventListener(PSI_SAFETY_NOTICES_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PSI_SAFETY_NOTICES_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refreshVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setVoiceSupportMap(inspectSpeechVoiceSupport(voices));
      setVoiceDiagnosticText(summarizeBrowserVoiceDiagnostics(voices).recommendationText);
    };
    refreshVoices();
    const t1 = window.setTimeout(refreshVoices, 250);
    const t2 = window.setTimeout(refreshVoices, 800);
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
    };
  }, []);

  // Persist manager TBM MC preferences locally
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const next: SavedTbmMcPrefs = {
        queueLangs,
        speechRate,
        includeKoreanLead,
        includeBridgePrompt,
        playChimeOnStart,
      };
      window.localStorage.setItem(TBM_MC_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, [queueLangs, speechRate, includeKoreanLead, includeBridgePrompt, playChimeOnStart]);

  const siteRecommendedLangs = useMemo(
    () => extractSiteRecommendedLanguages(workerRecords),
    [workerRecords],
  );

  // Sync default queue only if user has no saved preference yet
  const didInitSiteQueueRef = useRef(false);
  useEffect(() => {
    if (didInitSiteQueueRef.current) return;
    if (savedPrefs.queueLangs) {
      didInitSiteQueueRef.current = true;
      return;
    }
    if (siteRecommendedLangs.length > 0) {
      didInitSiteQueueRef.current = true;
      setQueueLangs(siteRecommendedLangs.slice(0, 6).map(item => item.code));
    }
  }, [siteRecommendedLangs, savedPrefs.queueLangs]);

  // Reset tab ONLY when drawer opens/closes (never when toggling fullscreen!)
  useEffect(() => {
    if (!open) {
      stopRelayPlayback();
      setIsKioskFullscreen(false);
      setSpeechErrorNote('');
      setJustCreatedNoticeId('');
      return;
    }
    setTab(initialTab);
    if (initialNoticeId) setSelectedNoticeId(initialNoticeId);
  }, [open, initialTab, initialNoticeId, stopRelayPlayback]);

  // Separate keyboard effect so toggling fullscreen never resets background tab
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isKioskFullscreen) {
          setIsKioskFullscreen(false);
        } else {
          onClose();
        }
        return;
      }
      if (!isKioskFullscreen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        kioskShortcutHandlersRef.current.togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        kioskShortcutHandlersRef.current.stepLang(-1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        kioskShortcutHandlersRef.current.stepLang(1);
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        kioskShortcutHandlersRef.current.speakChant();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isKioskFullscreen, onClose]);

  const filteredNotices = useMemo(() => {
    return notices.filter(item => {
      if (!showArchived && item.archived) return false;
      if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false;
      return true;
    });
  }, [notices, showArchived, priorityFilter]);

  const activeKioskNotice = useMemo(() => {
    return (
      notices.find(n => n.id === selectedNoticeId && !n.archived) ||
      notices.find(n => !n.archived) ||
      notices[0] ||
      null
    );
  }, [notices, selectedNoticeId]);

  const totalStats = useMemo(() => {
    const active = notices.filter(n => !n.archived);
    const totalAcks = active.reduce((sum, n) => sum + n.acks.length, 0);
    const totalTarget = active.reduce((sum, n) => sum + Math.max(1, n.targetHeadcount), 0);
    const rate = totalTarget > 0 ? Math.min(100, Math.round((totalAcks / totalTarget) * 100)) : 0;
    return { activeCount: active.length, totalAcks, rate };
  }, [notices]);

  const shareUrl = useMemo(() => {
    if (!activeKioskNotice) return '';
    return encodeSafetyNoticeShareUrl(activeKioskNotice);
  }, [activeKioskNotice]);

  const previewLocalized = useMemo(() => {
    if (!activeKioskNotice) {
      return { title: '', body: '', isTranslated: false, source: 'untranslated_fallback' as const };
    }
    return resolveNoticeLocalizedContent(activeKioskNotice, kioskLanguage);
  }, [activeKioskNotice, kioskLanguage]);

  const speakRelayAtIndex = useCallback(
    (steps: readonly TbmRelayStep[], idx: number, runId: number, initialChunkIdx = 0) => {
      if (relayRunIdRef.current !== runId) return;
      clearWatchdog();

      if (idx < 0 || idx >= steps.length) {
        activeUtteranceRef.current = null;
        setIsRelayPlaying(false);
        setIsRelayPaused(false);
        setRelayIndex(-1);
        relayChunkIdxRef.current = 0;
        emitPsiToast({ title: 'TBM 다국어 음성 안내를 모두 마쳤습니다', tone: 'success' });
        return;
      }

      const step = steps[idx];
      setRelayIndex(idx);
      setKioskLanguage(step.langCode);
      setIsRelayPaused(false);
      setSpeechErrorNote('');

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setIsRelayPlaying(false);
        setSpeechErrorNote('이 브라우저는 Web Speech 음성 출력을 지원하지 않습니다.');
        return;
      }

      const chunks = step.chunks && step.chunks.length > 0 ? step.chunks : [step.speakText];
      const voices = window.speechSynthesis.getVoices();
      const matchedVoice = findBestSpeechVoice(voices, step.speakLang);

      const speakChunk = (chunkIdx: number) => {
        if (relayRunIdRef.current !== runId) return;
        clearWatchdog();

        if (chunkIdx >= chunks.length) {
          relayChunkIdxRef.current = 0;
          speakRelayAtIndex(steps, idx + 1, runId, 0);
          return;
        }

        relayChunkIdxRef.current = chunkIdx;
        const text = chunks[chunkIdx];
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = step.speakLang;
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }
        utterance.rate = speechRateRef.current;
        activeUtteranceRef.current = utterance;

        const finishChunk = () => {
          clearWatchdog();
          if (relayRunIdRef.current !== runId) return;
          speakChunk(chunkIdx + 1);
        };

        utterance.onend = finishChunk;
        utterance.onerror = event => {
          clearWatchdog();
          if (relayRunIdRef.current !== runId) return;
          const errCode = String(event?.error || '');
          // Ignore intentional cancel()/interrupted events so we never skip steps accidentally
          if (isManualCancelRef.current || errCode === 'canceled' || errCode === 'interrupted') {
            return;
          }
          if (errCode === 'not-allowed') {
            setSpeechErrorNote('브라우저 자동재생이 차단되었습니다. 버튼을 직접 눌러 다시 시작해 주세요.');
            setIsRelayPlaying(false);
            return;
          }
          setSpeechErrorNote(`${step.langLabel} 음성 재생 중 브라우저 응답 지연(${errCode || 'unknown'})이 있어 다음 순서로 이어집니다.`);
          finishChunk();
        };

        const timeoutMs = Math.max(10000, Math.round((text.length * 190) / Math.max(0.7, speechRateRef.current)));
        watchdogTimerRef.current = window.setTimeout(() => {
          if (relayRunIdRef.current !== runId) return;
          isManualCancelRef.current = true;
          window.speechSynthesis.cancel();
          window.setTimeout(() => {
            isManualCancelRef.current = false;
            speakChunk(chunkIdx + 1);
          }, 70);
        }, timeoutMs);

        isManualCancelRef.current = false;
        window.speechSynthesis.speak(utterance);
      };

      // Cancel active queue safely with 60ms settle delay to avoid cancel->onerror race
      isManualCancelRef.current = true;
      window.speechSynthesis.cancel();
      window.setTimeout(() => {
        if (relayRunIdRef.current !== runId) return;
        isManualCancelRef.current = false;
        speakChunk(initialChunkIdx);
      }, 60);
    },
    [clearWatchdog],
  );

  if (!open) return null;

  kioskShortcutHandlersRef.current = {
    togglePlay: () => {
      if (isRelayPlaying) {
        stopRelayPlayback();
      } else if (queueLangs.length === 0) {
        handleStartRelayBroadcast([kioskLanguage], { singleLanguageOnly: true });
      } else {
        handleStartRelayBroadcast();
      }
    },
    speakChant: () => handleSpeakSafetyChant(),
    stepLang: (dir: -1 | 1) => {
      const idx = SAFETY_NOTICE_LANGUAGES.findIndex(l => l.code === kioskLanguage);
      const nextIdx =
        idx < 0
          ? 0
          : (idx + dir + SAFETY_NOTICE_LANGUAGES.length) % SAFETY_NOTICE_LANGUAGES.length;
      setKioskLanguage(SAFETY_NOTICE_LANGUAGES[nextIdx].code);
    },
  };

  const handleCopyBroadcast = async (notice: SafetyNotice) => {
    const url = encodeSafetyNoticeShareUrl(notice);
    const text = buildNoticeBroadcastText(notice, url);
    try {
      await navigator.clipboard.writeText(text);
      emitPsiToast({
        title: '카톡·밴드 전파 문구를 복사했습니다',
        detail: `확인 링크 포함 (${notice.title.slice(0, 22)}…)`,
        tone: 'success',
      });
    } catch {
      emitPsiToast({ title: '브라우저 클립보드 접근을 허용해 주세요', tone: 'warning' });
    }
  };

  const handleQuickAdminAck = (notice: SafetyNotice) => {
    acknowledgeSafetyNotice(notice.id, {
      workerName: '현장 관리자 확인',
      teamName: '안전관리팀',
      tradeName: '관리',
      languageCode: 'ko',
      channel: 'admin_panel',
    });
    emitPsiToast({
      title: '관리자 확인 이력을 기록했습니다',
      detail: notice.title,
      tone: 'success',
    });
  };

  const handleCreateNotice = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draftTitle.trim() || !draftBody.trim()) {
      emitPsiToast({ title: '공지 제목과 전달 내용을 모두 입력해 주세요', tone: 'warning' });
      return;
    }

    let parsedTranslations: Record<string, { title: string; body: string }> | undefined;
    if (draftTranslationsInput.trim()) {
      const parsed = parseNoticeTranslationsInput(draftTranslationsInput);
      if (parsed.parsedCount === 0 && parsed.error) {
        emitPsiToast({ title: parsed.error, tone: 'warning' });
        return;
      }
      parsedTranslations = parsed.translations;
    }

    const created = createSafetyNotice({
      title: draftTitle,
      body: draftBody,
      priority: draftPriority,
      scope: draftScope,
      scopeLabel: draftScopeLabel,
      siteName: draftSiteName,
      expiresAt: draftExpiresAt,
      pinned: draftPinned,
      targetHeadcount: Number(draftHeadcount) || 40,
      templateId: draftTemplateId,
      translations: parsedTranslations,
    });

    setSelectedNoticeId(created.id);
    setDraftTitle('');
    setDraftBody('');
    setDraftTemplateId(undefined);
    setDraftTranslationsInput('');
    setJustCreatedNoticeId(created.id);
    setTab('list');
    emitPsiToast({
      title: '현장 안전 공지를 즉시 등록·송출했습니다',
      detail: `${SAFETY_NOTICE_PRIORITY_META[created.priority].emoji} ${created.title}`,
      tone: created.priority === 'emergency' ? 'danger' : 'success',
    });
  };

  const handleApplyTemplate = (templateId: string) => {
    const found = SAFETY_NOTICE_TEMPLATES.find(t => t.id === templateId);
    if (!found) return;
    setDraftPriority(found.priority);
    setDraftScope(found.scope);
    setDraftScopeLabel(found.scopeLabel);
    setDraftTitle(found.title);
    setDraftBody(found.body);
    setDraftHeadcount(String(found.targetHeadcount));
    setDraftPinned(found.priority === 'emergency');
    setDraftTemplateId(found.id);
  };

  const handleToggleQueueLang = (code: string) => {
    setQueueLangs(prev =>
      prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code],
    );
  };

  const handleSelectAllLangs = () => {
    setQueueLangs(SAFETY_NOTICE_LANGUAGES.map(l => l.code));
    emitPsiToast({ title: `전체 ${SAFETY_NOTICE_LANGUAGES.length}개 언어를 선택했습니다`, tone: 'info' });
  };

  const handleClearAllLangs = () => {
    stopRelayPlayback();
    setQueueLangs([]);
    emitPsiToast({ title: '방송 언어 선택을 모두 해제했습니다', tone: 'info' });
  };

  const handleMoveQueueLang = (code: string, delta: -1 | 1) => {
    setQueueLangs(prev => {
      const idx = prev.indexOf(code);
      if (idx < 0) return prev;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleApplyQuickGroup = (codes: string[], label: string) => {
    setQueueLangs(codes);
    if (codes[0]) setKioskLanguage(codes[0]);
    emitPsiToast({ title: `${label} (${codes.length}개국) 선택 완료`, tone: 'info' });
  };

  const handleApplyRecommendedQueue = () => {
    const recommended =
      siteRecommendedLangs.length > 0
        ? siteRecommendedLangs.slice(0, 6).map(item => item.code)
        : DEFAULT_FALLBACK_QUEUE;
    setQueueLangs(recommended);
    setKioskLanguage(recommended[0] || 'ko');
    emitPsiToast({
      title: `현장 맞춤형 ${recommended.length}개국 방송 순서를 선택했습니다`,
      tone: 'info',
    });
  };

  const handleTestVoiceSpeaker = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      emitPsiToast({ title: '이 브라우저는 음성 출력을 지원하지 않습니다', tone: 'warning' });
      return;
    }
    stopRelayPlayback();
    unlockSpeechSynthesisSync();
    const latestVoices = window.speechSynthesis.getVoices();
    const diag = summarizeBrowserVoiceDiagnostics(latestVoices);
    setVoiceSupportMap(inspectSpeechVoiceSupport(latestVoices));
    setVoiceDiagnosticText(diag.recommendationText);

    const matchedKo = findBestSpeechVoice(latestVoices, 'ko-KR');
    window.setTimeout(() => {
      const u = new SpeechSynthesisUtterance('현장 안전 공지 음성 안내 테스트입니다. 소리가 정상 출력됩니다.');
      u.lang = 'ko-KR';
      if (matchedKo) u.voice = matchedKo;
      u.rate = speechRateRef.current;
      u.onerror = e => {
        if (e.error !== 'canceled' && e.error !== 'interrupted') {
          setSpeechErrorNote(`스피커 출력 오류(${e.error}): PC 음소거 또는 브라우저 권한을 확인하세요.`);
        }
      };
      activeUtteranceRef.current = u;
      window.speechSynthesis.speak(u);
    }, 60);

    emitPsiToast({
      title: `설치된 브라우저 음성 ${diag.totalVoices}개 확인`,
      detail: diag.recommendationText,
      tone: 'info',
      durationMs: 4800,
    });
  };

  const handleStartRelayBroadcast = (
    customLangCodes?: string[],
    options?: { singleLanguageOnly?: boolean },
  ) => {
    if (!activeKioskNotice) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      emitPsiToast({ title: '이 브라우저는 음성 안내를 지원하지 않습니다', tone: 'warning' });
      return;
    }

    const latestVoices = window.speechSynthesis.getVoices();
    const latestSupportMap = inspectSpeechVoiceSupport(latestVoices);
    setVoiceSupportMap(latestSupportMap);

    const isSingle = Boolean(options?.singleLanguageOnly);
    const targets = customLangCodes && customLangCodes.length > 0 ? customLangCodes : queueLangs;
    const steps = buildTbmRelayQueue({
      notice: activeKioskNotice,
      selectedLangCodes: targets,
      includeKoreanLead,
      includeBridgePrompt,
      voiceSupportMap: latestSupportMap,
      singleLanguageOnly: isSingle,
    });

    if (steps.length === 0) {
      emitPsiToast({ title: '방송할 언어를 1개 이상 선택해 주세요', tone: 'warning' });
      return;
    }

    // Unlock SpeechSynthesis synchronously inside click gesture before optional chime delay
    unlockSpeechSynthesisSync();
    if (playChimeOnStart && !isSingle) {
      playTbmAttentionChime();
    }

    const runId = relayRunIdRef.current + 1;
    relayRunIdRef.current = runId;
    relayChunkIdxRef.current = 0;
    setRelayQueue(steps);
    setIsRelayPlaying(true);
    setIsRelayPaused(false);
    setSpeechErrorNote('');

    const startDelay = playChimeOnStart && !isSingle ? 360 : 70;
    window.setTimeout(() => {
      speakRelayAtIndex(steps, 0, runId, 0);
    }, startDelay);
  };

  const handleTogglePauseRelay = () => {
    if (!isRelayPlaying || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (isRelayPaused) {
      setIsRelayPaused(false);
      speakRelayAtIndex(relayQueue, Math.max(0, relayIndex), relayRunIdRef.current, relayChunkIdxRef.current);
    } else {
      clearWatchdog();
      isManualCancelRef.current = true;
      window.speechSynthesis.cancel();
      setIsRelayPaused(true);
    }
  };

  const handleJumpRelayStep = (delta: number) => {
    if (!isRelayPlaying || relayQueue.length === 0) return;
    const nextIdx = Math.max(0, Math.min(relayQueue.length - 1, relayIndex + delta));
    relayChunkIdxRef.current = 0;
    speakRelayAtIndex(relayQueue, nextIdx, relayRunIdRef.current, 0);
  };

  const handleSpeakSafetyChant = () => {
    stopRelayPlayback();
    unlockSpeechSynthesisSync();
    playTbmAttentionChime();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const latestVoices = window.speechSynthesis.getVoices();
    const koVoice = findBestSpeechVoice(latestVoices, 'ko-KR');
    window.setTimeout(() => {
      const u = new SpeechSynthesisUtterance(SAFETY_CHANT_TEXT);
      u.lang = 'ko-KR';
      if (koVoice) u.voice = koVoice;
      u.rate = speechRateRef.current;
      activeUtteranceRef.current = u;
      window.speechSynthesis.speak(u);
    }, 340);
  };

  const handleCopyTranslationPrompt = async (noticeToTranslate: {
    title: string;
    body: string;
    siteName?: string;
    scopeLabel?: string;
  }) => {
    const prompt = buildZeroCostNoticeTranslationPrompt(noticeToTranslate);
    try {
      await navigator.clipboard.writeText(prompt);
      emitPsiToast({
        title: '0원 Gemini · ChatGPT 다국어 번역 지시문을 복사했습니다',
        detail: '생성된 JSON 답변을 아래 입력칸에 붙여넣으세요.',
        tone: 'success',
      });
    } catch {
      emitPsiToast({ title: '클립보드 복사에 실패했습니다', tone: 'warning' });
    }
  };

  const handleApplyPastedTranslations = () => {
    if (!activeKioskNotice) return;
    const parsed = parseNoticeTranslationsInput(translationPasteInput);
    if (parsed.parsedCount === 0) {
      emitPsiToast({ title: parsed.error || '번역 결과를 확인해 주세요', tone: 'warning' });
      return;
    }
    updateSafetyNoticeTranslations(activeKioskNotice.id, parsed.translations);
    setTranslationPasteInput('');
    emitPsiToast({
      title: `${parsed.parsedCount}개국어 안전 공지 번역을 반영했습니다`,
      detail: '이제 TBM 음성안내와 QR 화면에서 해당 모국어로 안내됩니다.',
      tone: 'success',
    });
  };

  const currentRelayStep = relayIndex >= 0 && relayIndex < relayQueue.length ? relayQueue[relayIndex] : null;
  const activeLangOpt = getSafetyNoticeLanguageOption(kioskLanguage);
  const currentPriorityBadge = activeKioskNotice
    ? activeKioskNotice.priority === 'emergency'
      ? activeLangOpt.urgentBadge
      : activeKioskNotice.priority === 'priority'
        ? activeLangOpt.priorityBadge
        : activeLangOpt.infoBadge
    : '';

  const renderDualScriptBoard = (fullscreen: boolean) => {
    if (!activeKioskNotice) return null;
    return (
      <div
        className={`rounded-3xl border border-slate-800 bg-slate-950 text-white shadow-2xl ${
          fullscreen ? 'mx-auto w-full max-w-5xl p-6 sm:p-8' : 'p-4 sm:p-5'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-amber-400 px-3 py-1 text-[11px] font-black text-slate-950">
              {activeLangOpt.flag} {activeLangOpt.label} ({activeLangOpt.nativeLabel})
            </span>
            <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-extrabold text-amber-200">
              {currentPriorityBadge}
            </span>
          </div>
          <span className="text-[11px] font-bold text-slate-300">
            {activeKioskNotice.siteName} · {activeKioskNotice.scopeLabel}
          </span>
        </div>

        {/* 한국인 관리자 진행 가이드 대본 (항상 한국어 원문 유지) */}
        <div className="mt-3 rounded-2xl border border-indigo-400/35 bg-indigo-950/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-black text-indigo-300">
              🇰🇷 한국인 관리자 진행 대본 (원문)
            </span>
            {currentRelayStep ? (
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-black text-emerald-300">
                진행 {relayIndex + 1}/{relayQueue.length} · {currentRelayStep.flag} {currentRelayStep.langLabel}{' '}
                {currentRelayStep.phase === 'bridge_ko'
                  ? '안내 멘트'
                  : currentRelayStep.mode === 'subtitle_guidance'
                    ? '자막·QR 안내 중'
                    : '음성 송출 중'}
              </span>
            ) : null}
          </div>
          <p className={`mt-1 font-black text-white ${fullscreen ? 'text-lg' : 'text-xs sm:text-sm'}`}>
            {activeKioskNotice.title}
          </p>
          <p className={`mt-1 leading-relaxed text-slate-200 ${fullscreen ? 'text-sm' : 'text-[11px]'}`}>
            {activeKioskNotice.body}
          </p>
        </div>

        {/* 근로자용 선택 외국어 대형 자막 (실제 번역본) */}
        {kioskLanguage !== 'ko' && (
          <div className="mt-3 rounded-2xl border border-amber-400/35 bg-slate-900/95 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-black text-amber-300">
                {activeLangOpt.flag} {activeLangOpt.label} ({activeLangOpt.nativeLabel}) 근로자 대형 자막
              </span>
              {!previewLocalized.isTranslated ? (
                <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-black text-rose-200">
                  번역 미등록 · 아래 0원 AI 번역으로 추가 가능
                </span>
              ) : voiceSupportMap[kioskLanguage]?.status === 'supported' ? (
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                  🟢 이 기기 {activeLangOpt.label} 음성 지원
                </span>
              ) : (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-black text-amber-200">
                  🟡 PC 음성 미설치 (한국어 안내 + 자막·QR 표시)
                </span>
              )}
            </div>
            <h3 className={`mt-2 font-black leading-snug text-white ${fullscreen ? 'text-2xl sm:text-3xl' : 'text-base sm:text-lg'}`}>
              {previewLocalized.title}
            </h3>
            <p className={`mt-1.5 leading-relaxed text-slate-100 ${fullscreen ? 'text-base sm:text-lg' : 'text-xs sm:text-sm'}`}>
              {previewLocalized.body}
            </p>
          </div>
        )}

        {/* 하단 QR 확인 코드 카드 */}
        <div className="mt-4 flex flex-col items-center gap-3 rounded-2xl bg-white p-3.5 text-slate-900 sm:flex-row">
          <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-1.5">
            <QRCodeCanvas value={shareUrl} size={fullscreen ? 164 : 124} />
          </div>
          <div className="min-w-0 flex-1 text-left">
            <p className="text-xs font-black text-indigo-700">{activeLangOpt.screenTitle}</p>
            <p className="mt-1 text-[11px] font-semibold leading-5 text-slate-600">
              근로자가 스마트폰으로 QR을 찍으면 로그인 없이 자기 모국어 화면·음성으로 공지를 읽고 1탭 확인 서명을 제출합니다.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(shareUrl);
                    emitPsiToast({ title: '근로자 확인 QR 링크를 복사했습니다', tone: 'success' });
                  } catch {
                    emitPsiToast({ title: '복사에 실패했습니다', tone: 'warning' });
                  }
                }}
                className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-black text-white hover:bg-slate-800"
              >
                확인 링크 복사
              </button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-black text-slate-800 hover:bg-slate-100"
              >
                모바일 화면 미리보기 ↗
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="psi-universal-drawer-backdrop fixed inset-0 z-[80] flex justify-end bg-slate-950/45 backdrop-blur-sm no-print"
      onClick={e => {
        if (e.target === e.currentTarget && !isKioskFullscreen) onClose();
      }}
    >
      {/* TBM 전체화면 전광판 오버레이 */}
      {isKioskFullscreen && activeKioskNotice ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="TBM 다국어 안전 공지 전체화면 전광판"
          className="fixed inset-0 z-[90] flex flex-col justify-between overflow-y-auto bg-slate-950/95 p-4 sm:p-6"
        >
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-black text-white">
                TBM 전체화면 전광판 · 한국인 관리자 진행 모드
              </span>
              <button
                type="button"
                disabled={!isRelayPlaying && queueLangs.length === 0}
                onClick={() =>
                  isRelayPlaying ? stopRelayPlayback() : handleStartRelayBroadcast()
                }
                className={`rounded-xl px-4 py-2 text-xs font-black text-white disabled:opacity-45 ${
                  isRelayPlaying ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isRelayPlaying ? '⏹ 연속 방송 정지' : `▶ 선택 ${queueLangs.length}개국 연속 방송`}
              </button>
              <button
                type="button"
                onClick={() => handleStartRelayBroadcast([kioskLanguage], { singleLanguageOnly: true })}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-black text-white hover:bg-slate-700"
              >
                🔊 {activeLangOpt.label}만 듣기
              </button>
              {isRelayPlaying && (
                <>
                  <button
                    type="button"
                    onClick={() => handleJumpRelayStep(-1)}
                    disabled={relayIndex <= 0}
                    className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-black text-white hover:bg-slate-700 disabled:opacity-40"
                  >
                    ⏮ 이전
                  </button>
                  <button
                    type="button"
                    onClick={handleTogglePauseRelay}
                    className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-black text-white hover:bg-slate-700"
                  >
                    {isRelayPaused ? '▶ 재개' : '⏸ 일시정지'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleJumpRelayStep(1)}
                    disabled={relayIndex >= relayQueue.length - 1}
                    className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-black text-white hover:bg-slate-700 disabled:opacity-40"
                  >
                    ⏭ 다음
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={playTbmAttentionChime}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-black text-white hover:bg-slate-800"
              >
                🔔 차임벨
              </button>
              <button
                type="button"
                onClick={handleSpeakSafetyChant}
                className="rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                📣 안전 구호
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsKioskFullscreen(false)}
              className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800"
            >
              전체화면 닫기 (ESC)
            </button>
          </div>

          {renderDualScriptBoard(true)}

          <div className="mx-auto mt-4 flex w-full max-w-5xl flex-wrap justify-center gap-1.5">
            {SAFETY_NOTICE_LANGUAGES.map(lang => (
              <button
                key={lang.code}
                type="button"
                onClick={() => setKioskLanguage(lang.code)}
                className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition-colors ${
                  kioskLanguage === lang.code
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {lang.flag} {lang.label} · {lang.nativeLabel}
              </button>
            ))}
          </div>
          <p className="mt-2.5 text-center text-[11px] font-bold text-slate-400">
            ⌨️ 단축키: <span className="text-slate-200">Space</span> 방송 시작/정지 ·{' '}
            <span className="text-slate-200">← / →</span> 언어 전환 ·{' '}
            <span className="text-slate-200">B</span> 안전 구호 ·{' '}
            <span className="text-slate-200">ESC</span> 닫기
          </p>
        </div>
      ) : null}

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="현장 안전 공지센터"
        className="psi-universal-drawer flex h-full w-full max-w-[560px] flex-col border-l border-slate-200/80 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-slate-700/80 dark:bg-slate-900/95"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <div>
            <p className="text-[11px] font-black tracking-wide text-indigo-600 dark:text-indigo-300">
              PSI FIELD NOTICE · 다국어 QR 전파 · 열람 증빙
            </p>
            <h2 className="mt-0.5 text-lg font-black text-slate-900 dark:text-white">
              현장 안전 공지센터
            </h2>
            <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
              활성 공지 <AnimatedNumber value={totalStats.activeCount} suffix="건" /> · 누적 확인{' '}
              <AnimatedNumber value={totalStats.totalAcks} suffix="명" /> (평균 열람률{' '}
              <AnimatedNumber value={totalStats.rate} suffix="%" />)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            닫기
          </button>
        </header>

        <nav className="grid grid-cols-3 gap-1.5 border-b border-slate-200/70 bg-slate-50/80 p-2 dark:border-slate-800 dark:bg-slate-950/50">
          {[
            { id: 'list' as const, label: '활성 공지·열람률' },
            { id: 'compose' as const, label: '+ 새 공지 발송' },
            { id: 'kiosk' as const, label: 'TBM 전광판·QR' },
          ].map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-9 rounded-xl px-2 text-xs font-black transition-all ${
                tab === item.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {tab === 'list' && (
            <div className="space-y-3">
              {justCreatedNoticeId && (() => {
                const createdItem = notices.find(n => n.id === justCreatedNoticeId);
                if (!createdItem) return null;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50/95 px-3.5 py-2.5 dark:border-emerald-700 dark:bg-emerald-950/50">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-emerald-900 dark:text-emerald-200">
                        ✅ 새 공지가 전 현장 상단 공지 바에 즉시 반영되었습니다
                      </p>
                      <p className="truncate text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        {createdItem.title}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedNoticeId(createdItem.id);
                          setTab('kiosk');
                          setJustCreatedNoticeId('');
                        }}
                        className="rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-black text-white shadow-sm hover:bg-emerald-700"
                      >
                        📢 바로 TBM 음성·전광판 송출 →
                      </button>
                      <button
                        type="button"
                        onClick={() => setJustCreatedNoticeId('')}
                        className="rounded-lg px-2 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300"
                        aria-label="새 공지 안내 배너 닫기"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })()}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['all', '전체'],
                      ['emergency', '🔴 긴급'],
                      ['priority', '🟠 중요'],
                      ['info', '🔵 일반'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPriorityFilter(key)}
                      className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                        priorityFilter === key
                          ? 'bg-slate-900 text-white dark:bg-indigo-500'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={e => setShowArchived(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  보관함 포함
                </label>
              </div>

              {filteredNotices.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-slate-700 dark:bg-slate-800/40">
                  <p className="text-sm font-extrabold text-slate-700 dark:text-slate-200">
                    표시할 안전 공지가 없습니다.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('compose')}
                    className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
                  >
                    + 첫 현장 안전 공지 발송하기
                  </button>
                </div>
              ) : (
                filteredNotices.map(notice => {
                  const meta = SAFETY_NOTICE_PRIORITY_META[notice.priority];
                  const stats = getNoticeReadStats(notice);
                  return (
                    <article
                      key={notice.id}
                      className={`psi-specular-card rounded-2xl border p-4 shadow-sm ${
                        notice.priority === 'emergency'
                          ? 'border-rose-200 bg-rose-50/60 dark:border-rose-500/35 dark:bg-rose-950/25'
                          : 'border-slate-200/90 bg-white dark:border-slate-700/80 dark:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full bg-slate-900/90 px-2.5 py-0.5 text-[10px] font-black text-white dark:bg-slate-700">
                            {meta.emoji} {meta.label}
                          </span>
                          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200">
                            {notice.scopeLabel}
                          </span>
                          {notice.pinned && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                              📌 상단 고정
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePinSafetyNotice(notice.id)}
                          className="text-[11px] font-bold text-slate-500 hover:text-indigo-600"
                        >
                          {notice.pinned ? '고정 해제' : '상단 고정'}
                        </button>
                      </div>

                      <h3 className="mt-2 text-sm font-black leading-snug text-slate-900 dark:text-white">
                        {notice.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {notice.body}
                      </p>

                      <div className="mt-3 rounded-xl bg-slate-50/90 p-2.5 dark:bg-slate-900/70">
                        <div className="flex items-center justify-between text-[11px] font-extrabold">
                          <span className="text-slate-600 dark:text-slate-300">
                            근로자 열람·확인 현황 ({stats.ackCount}/{stats.targetHeadcount}명)
                          </span>
                          <span className="text-indigo-600 dark:text-indigo-300">
                            {stats.readRatePercent}% (미확인 {stats.unreadCount}명)
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              stats.readRatePercent >= 80
                                ? 'bg-emerald-500'
                                : stats.readRatePercent >= 40
                                  ? 'bg-indigo-500'
                                  : 'bg-amber-500'
                            }`}
                            style={{ width: `${stats.readRatePercent}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedNoticeId(notice.id);
                            setTab('kiosk');
                          }}
                          className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-black text-white hover:bg-indigo-700"
                        >
                          📱 QR·전광판
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyBroadcast(notice)}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          📋 카톡·밴드 복사
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAdminAck(notice)}
                          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200"
                        >
                          ✓ 확인 체크
                        </button>
                        <button
                          type="button"
                          onClick={() => archiveSafetyNotice(notice.id)}
                          className="rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700"
                        >
                          {notice.archived ? '복구' : '보관'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSafetyNotice(notice.id)}
                          className="rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          삭제
                        </button>
                      </div>

                      {notice.acks.length > 0 && (
                        <details className="psi-smooth-details mt-2.5 rounded-xl border border-slate-200/80 px-3 py-2 text-[11px] dark:border-slate-700">
                          <summary className="cursor-pointer font-extrabold text-slate-700 dark:text-slate-300">
                            확인자 서명·열람 이력 ({notice.acks.length}명)
                          </summary>
                          <ul className="mt-2 space-y-1 text-slate-600 dark:text-slate-300">
                            {notice.acks.slice(0, 12).map(ack => (
                              <li key={ack.id} className="flex items-center justify-between gap-2">
                                <span>
                                  <strong>{ack.workerName}</strong> · {ack.teamName} ({ack.languageCode.toUpperCase()})
                                </span>
                                <span className="tabular-nums text-[10px] text-slate-400">
                                  {ack.acknowledgedAt.slice(0, 16).replace('T', ' ')}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          )}

          {tab === 'compose' && (
            <form onSubmit={handleCreateNotice} className="space-y-3.5">
              <div>
                <p className="mb-1.5 text-[11px] font-black text-slate-500 dark:text-slate-400">
                  빠른 현장 공지 문구 채우기 (12개국어 번역 자동 포함)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SAFETY_NOTICE_TEMPLATES.map(tpl => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tpl.id)}
                      className="rounded-full border border-indigo-200 bg-indigo-50/80 px-2.5 py-1 text-[11px] font-extrabold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200"
                    >
                      + {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(['emergency', 'priority', 'info'] as const).map(level => {
                  const meta = SAFETY_NOTICE_PRIORITY_META[level];
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setDraftPriority(level)}
                      className={`rounded-xl border px-2 py-2 text-xs font-black transition-all ${
                        draftPriority === level
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {meta.emoji} {meta.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  전파 대상 구분
                  <select
                    value={draftScope}
                    onChange={e => {
                      const nextScope = e.target.value as SafetyNoticeScope;
                      setDraftScope(nextScope);
                      setDraftScopeLabel(SAFETY_NOTICE_SCOPE_LABELS[nextScope]);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="all">전 현장 근로자</option>
                    <option value="trade">공종별 지정</option>
                    <option value="team">팀·반별 지정</option>
                    <option value="admin">현장 관리자 전용</option>
                  </select>
                </label>

                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  대상 공종 · 팀명
                  <input
                    type="text"
                    value={draftScopeLabel}
                    onChange={e => setDraftScopeLabel(e.target.value)}
                    placeholder="예: 철근·형틀 1팀"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  현장명
                  <input
                    type="text"
                    value={draftSiteName}
                    onChange={e => setDraftSiteName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  확인 목표 인원(명)
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={draftHeadcount}
                    onChange={e => setDraftHeadcount(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                  게시 마감일
                  <input
                    type="date"
                    value={draftExpiresAt}
                    onChange={e => setDraftExpiresAt(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>

              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                공지 제목 (필수)
                <input
                  type="text"
                  value={draftTitle}
                  onChange={e => {
                    setDraftTitle(e.target.value);
                    setDraftTemplateId(undefined);
                  }}
                  placeholder="핵심 안전 지시사항을 1줄로 입력하세요"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold dark:border-slate-700 dark:bg-slate-800"
                />
              </label>

              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
                현장 전달 본문 (필수)
                <textarea
                  rows={4}
                  value={draftBody}
                  onChange={e => {
                    setDraftBody(e.target.value);
                    setDraftTemplateId(undefined);
                  }}
                  placeholder="작업 전 준수사항, 작업중지 조건, 대피/연락 절차를 구체적으로 입력하세요."
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold leading-relaxed dark:border-slate-700 dark:bg-slate-800"
                />
              </label>

              <details className="psi-smooth-details rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 dark:border-indigo-500/30 dark:bg-indigo-950/20">
                <summary className="cursor-pointer text-xs font-black text-indigo-800 dark:text-indigo-200">
                  🌐 0원 Gemini · ChatGPT 12개국어 번역 추가 (선택)
                </summary>
                <div className="mt-2.5 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    직접 입력한 새 공지도 지시문을 복사해 유료 Gemini/ChatGPT에 붙여넣은 뒤 결과 JSON을 넣으면 12개국어 음성과 자막이 즉시 활성화됩니다.
                  </p>
                  <button
                    type="button"
                    disabled={!draftTitle.trim() || !draftBody.trim()}
                    onClick={() =>
                      void handleCopyTranslationPrompt({
                        title: draftTitle,
                        body: draftBody,
                        siteName: draftSiteName,
                        scopeLabel: draftScopeLabel,
                      })
                    }
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-black text-white disabled:opacity-50"
                  >
                    📋 다국어 번역 지시문 복사
                  </button>
                  <textarea
                    rows={3}
                    value={draftTranslationsInput}
                    onChange={e => setDraftTranslationsInput(e.target.value)}
                    placeholder='{ "vi": { "title": "...", "body": "..." }, ... } 붙여넣기'
                    className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </details>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={draftPinned}
                  onChange={e => setDraftPinned(e.target.checked)}
                  className="rounded border-slate-300"
                />
                상단 공지 전광판에 최우선 고정
              </label>

              <button
                type="submit"
                className="w-full rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-black text-white shadow-lg transition-colors hover:bg-indigo-700"
              >
                현장 안전 공지 즉시 발송 · 전광판 송출
              </button>
            </form>
          )}

          {tab === 'kiosk' && (
            <div className="space-y-3.5">
              {!activeKioskNotice ? (
                <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
                  전광판에 표시할 활성 공지가 없습니다. 새 공지를 먼저 등록해 주세요.
                </p>
              ) : (
                <>
                  {/* 공지 선택 + 전체화면 전광판 버튼 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      aria-label="전광판 공지 선택"
                      value={activeKioskNotice.id}
                      onChange={e => {
                        stopRelayPlayback();
                        setSelectedNoticeId(e.target.value);
                      }}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold dark:border-slate-700 dark:bg-slate-800"
                    >
                      {notices
                        .filter(n => !n.archived)
                        .map(n => (
                          <option key={n.id} value={n.id}>
                            {SAFETY_NOTICE_PRIORITY_META[n.priority].emoji} {n.title}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setIsKioskFullscreen(true)}
                      className="shrink-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    >
                      🖥️ 전체화면 전광판
                    </button>
                  </div>

                  {/* 현장 등록 국적 + 빠른 일괄 선택/해제 툴바 */}
                  <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-3 dark:border-indigo-500/30 dark:bg-indigo-950/30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-indigo-900 dark:text-indigo-200">
                          📍 한국인 관리자 진행 · 다국어 일괄 선택 및 방송 순서
                        </p>
                        <p className="mt-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                          {siteRecommendedLangs.length > 0
                            ? siteRecommendedLangs
                                .slice(0, 6)
                                .map(item => `${getSafetyNoticeLanguageOption(item.code).label}(${item.count}명)`)
                                .join(' · ')
                            : '아래 빠른 묶음이나 일괄 선택/해제로 오늘 참석 인원만 1초 만에 구성하세요.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleTestVoiceSpeaker}
                        className="shrink-0 rounded-xl border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-black text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-200"
                        title="PC 스피커 출력 및 설치된 브라우저 음성 진단"
                      >
                        🔊 음성 테스트
                      </button>
                    </div>

                    {isEdgeBrowser ? (
                      <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3 py-1.5 text-[11px] font-extrabold text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                        <span>🟢 Microsoft Edge 12개국어 자연음성 준비 완료</span>
                        <span className="text-[10px] font-bold opacity-80">Microsoft Natural Voices</span>
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-[11px] font-bold text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                        <span className="break-keep">💡 12개국어 자연음성은 Microsoft Edge에서 무료로 즉시 재생됩니다.</span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(window.location.href);
                              emitPsiToast({
                                title: '현재 주소를 복사했습니다',
                                detail: 'Edge 주소창에 붙여넣기 하시면 바로 다국어 음성이 재생됩니다.',
                                tone: 'success',
                              });
                            } catch {
                              emitPsiToast({ title: '주소창 URL을 복사해 Edge에서 열어 주세요', tone: 'info' });
                            }
                          }}
                          className="shrink-0 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[10px] font-black text-amber-900 hover:bg-amber-100 dark:border-amber-600 dark:bg-slate-800 dark:text-amber-100"
                        >
                          Edge용 주소 복사
                        </button>
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={handleSelectAllLangs}
                        className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-black text-white hover:bg-indigo-700"
                      >
                        ✓ 전체 선택 (12)
                      </button>
                      <button
                        type="button"
                        onClick={handleClearAllLangs}
                        className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-black text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
                      >
                        ✕ 일괄 해제
                      </button>
                      <button
                        type="button"
                        onClick={handleApplyRecommendedQueue}
                        className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-black text-indigo-800 hover:bg-indigo-100 dark:border-slate-600 dark:bg-slate-900 dark:text-indigo-200"
                      >
                        📍 현장 국적
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyQuickGroup(['ko', 'vi', 'zh', 'en'], '한·베·중·영 주요 4국')}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                      >
                        한·베·중·영
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyQuickGroup(['ko', 'vi', 'th', 'id', 'km', 'my'], '한국·동남아 5국')}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                      >
                        동남아 묶음
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyQuickGroup(['ko', 'uz', 'ru', 'mn'], '한국·중앙아·러')}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                      >
                        중앙아·러
                      </button>
                    </div>
                  </div>

                  {/* 12개국어 한국어 국명 병기 원탭 그리드 + 카드 우측 단독 재생 */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <span>카드 클릭: 자막 미리보기 · 방송 선택 토글</span>
                      <span>🟢 음성지원 · 🟡 자막/QR · 🔊 단독</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {SAFETY_NOTICE_LANGUAGES.map(lang => {
                        const isPreview = kioskLanguage === lang.code;
                        const queuePos = queueLangs.indexOf(lang.code);
                        const isQueued = queuePos >= 0;
                        const support = voiceSupportMap[lang.code];
                        const voiceDot = support?.status === 'supported' ? '🟢' : '🟡';
                        return (
                          <div
                            key={lang.code}
                            className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 transition-all ${
                              isPreview
                                ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                                : isQueued
                                  ? 'border-emerald-300 bg-emerald-50/70 text-slate-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-slate-100'
                                  : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setKioskLanguage(lang.code);
                                handleToggleQueueLang(lang.code);
                              }}
                              aria-pressed={isQueued}
                              className="min-w-0 flex-1 text-left"
                              title={
                                support?.status === 'supported'
                                  ? `${lang.label} 음성 재생 가능 (${support.voiceName})`
                                  : `${lang.label} 기기 음성 미설치 · 한국어 안내 + 대형 자막/QR`
                              }
                            >
                              <span className="flex items-center gap-1 text-[11px] font-black">
                                <span aria-hidden="true">{lang.flag}</span>
                                <span className="truncate">{lang.label}</span>
                                <span className="text-[9px]" aria-hidden="true">{voiceDot}</span>
                                {isQueued && (
                                  <span
                                    className={`ml-auto inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-black ${
                                      isPreview
                                        ? 'bg-amber-400 text-slate-950'
                                        : 'bg-emerald-600 text-white'
                                    }`}
                                  >
                                    {queuePos + 1}
                                  </span>
                                )}
                              </span>
                              <span
                                className={`block truncate text-[10px] font-semibold ${
                                  isPreview ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {lang.nativeLabel}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setKioskLanguage(lang.code);
                                handleStartRelayBroadcast([lang.code], { singleLanguageOnly: true });
                              }}
                              aria-label={`${lang.label}만 즉시 재생`}
                              title={`${lang.label}만 즉시 1회 듣기`}
                              className={`shrink-0 rounded-lg px-1.5 py-1 text-[11px] font-black transition-colors ${
                                isPreview
                                  ? 'bg-white/20 text-white hover:bg-white/30'
                                  : 'bg-slate-100 text-slate-700 hover:bg-indigo-100 hover:text-indigo-700 dark:bg-slate-700 dark:text-slate-200'
                              }`}
                            >
                              🔊
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 방송 순서 큐 바 (순서 이동 · 개별 삭제 · 0개 안내) */}
                  <div className="rounded-xl border border-slate-200/90 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900/70">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                      <span>실제 방송 순서 ({queueLangs.length}개국)</span>
                      {queueLangs.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearAllLangs}
                          className="text-[10px] font-black text-rose-600 hover:underline dark:text-rose-300"
                        >
                          전체 비우기
                        </button>
                      )}
                    </div>
                    {queueLangs.length === 0 ? (
                      <p className="mt-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        선택된 언어가 모두 해제되었습니다. 위 카드 또는 빠른 묶음에서 1개 이상 선택하거나, 개별 언어의 🔊 버튼을 눌러 바로 재생하세요.
                      </p>
                    ) : (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {queueLangs.map((code, idx) => {
                          const opt = getSafetyNoticeLanguageOption(code);
                          return (
                            <span
                              key={code}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-extrabold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                            >
                              <span className="text-indigo-600 dark:text-indigo-300">{idx + 1}.</span>
                              <button
                                type="button"
                                onClick={() => setKioskLanguage(code)}
                                className="hover:underline"
                              >
                                {opt.flag} {opt.label}
                              </button>
                              {idx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleMoveQueueLang(code, -1)}
                                  aria-label={`${opt.label} 앞으로 이동`}
                                  className="rounded px-0.5 text-[10px] text-slate-500 hover:bg-slate-200"
                                >
                                  ←
                                </button>
                              )}
                              {idx < queueLangs.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleMoveQueueLang(code, 1)}
                                  aria-label={`${opt.label} 뒤로 이동`}
                                  className="rounded px-0.5 text-[10px] text-slate-500 hover:bg-slate-200"
                                >
                                  →
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleToggleQueueLang(code)}
                                aria-label={`${opt.label} 선택 해제`}
                                className="rounded px-0.5 text-[10px] font-black text-rose-500 hover:bg-rose-100"
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 한국인 관리자 TBM 진행 컨트롤 바 (MC Console) */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={includeKoreanLead}
                          onChange={e => setIncludeKoreanLead(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        한국어 먼저 안내
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={includeBridgePrompt}
                          onChange={e => setIncludeBridgePrompt(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        언어 전환 안내 멘트
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={playChimeOnStart}
                          onChange={e => setPlayChimeOnStart(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        시작 차임벨
                      </label>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] font-extrabold text-slate-500">속도</span>
                        {[
                          { val: 0.8, label: '0.8x 천천히' },
                          { val: 0.95, label: '0.95x 표준' },
                          { val: 1.1, label: '1.1x 빠르게' },
                        ].map(item => (
                          <button
                            key={item.val}
                            type="button"
                            onClick={() => setSpeechRate(item.val)}
                            className={`rounded-lg px-2 py-1 text-[10px] font-black transition-colors ${
                              speechRate === item.val
                                ? 'bg-slate-900 text-white dark:bg-indigo-600'
                                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={playTbmAttentionChime}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-black text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                        >
                          🔔 차임벨
                        </button>
                        <button
                          type="button"
                          onClick={handleSpeakSafetyChant}
                          className="rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-900 hover:bg-amber-200"
                        >
                          📣 구호
                        </button>
                      </div>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={!isRelayPlaying && queueLangs.length === 0}
                        onClick={() =>
                          isRelayPlaying ? stopRelayPlayback() : handleStartRelayBroadcast()
                        }
                        className={`min-h-10 flex-1 rounded-xl px-3 text-xs font-black text-white shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                          isRelayPlaying
                            ? 'bg-rose-600 hover:bg-rose-700'
                            : 'bg-indigo-600 hover:bg-indigo-700'
                        }`}
                      >
                        {isRelayPlaying
                          ? '⏹ 연속 방송 정지'
                          : `▶ 선택 ${queueLangs.length}개국 연속 TBM 방송`}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartRelayBroadcast([kioskLanguage], { singleLanguageOnly: true })}
                        className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-black text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                        title="한국어 선창 없이 현재 선택한 1개 언어만 즉시 1회 재생"
                      >
                        🔊 {activeLangOpt.label}만 재생
                      </button>
                    </div>

                    {speechErrorNote && (
                      <p role="alert" className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-extrabold text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/40 dark:text-rose-200">
                        {speechErrorNote}
                      </p>
                    )}

                    {voiceDiagnosticText && !speechErrorNote && (
                      <p className="mt-2 text-[10px] font-semibold leading-4 text-slate-500 dark:text-slate-400">
                        ℹ️ {voiceDiagnosticText}
                      </p>
                    )}

                    {isRelayPlaying && (
                      <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs text-white">
                        <span className="truncate font-extrabold">
                          {currentRelayStep
                            ? `[${relayIndex + 1}/${relayQueue.length}] ${currentRelayStep.flag} ${currentRelayStep.langLabel}`
                            : '준비 중'}
                        </span>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => handleJumpRelayStep(-1)}
                            disabled={relayIndex <= 0}
                            className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-black disabled:opacity-40"
                          >
                            ⏮
                          </button>
                          <button
                            type="button"
                            onClick={handleTogglePauseRelay}
                            className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-black"
                          >
                            {isRelayPaused ? '▶ 재개' : '⏸ 정지'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleJumpRelayStep(1)}
                            disabled={relayIndex >= relayQueue.length - 1}
                            className="rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-black disabled:opacity-40"
                          >
                            ⏭
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 2단 듀얼 대본 전광판 */}
                  {renderDualScriptBoard(false)}

                  {/* 0원 외부 AI 다국어 번역 추가/갱신 */}
                  <details className="psi-smooth-details rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/50">
                    <summary className="cursor-pointer text-xs font-black text-slate-800 dark:text-slate-200">
                      🌐 0원 Gemini · ChatGPT 다국어 번역 채우기 / 수정
                    </summary>
                    <div className="mt-2.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          지시문 복사 → Gemini/ChatGPT 붙여넣기 → 결과 JSON 적용 (API 비용 0원)
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCopyTranslationPrompt(activeKioskNotice)}
                          className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-black text-white dark:bg-indigo-600"
                        >
                          📋 번역 지시문 복사
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={translationPasteInput}
                        onChange={e => setTranslationPasteInput(e.target.value)}
                        placeholder='{"vi": {"title": "...", "body": "..."}, "km": {"title": "...", "body": "..."}}'
                        className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPastedTranslations}
                        className="rounded-xl bg-indigo-600 px-3 py-1.5 text-[11px] font-black text-white hover:bg-indigo-700"
                      >
                        ✓ 붙여넣은 다국어 번역 적용
                      </button>
                    </div>
                  </details>
                </>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
