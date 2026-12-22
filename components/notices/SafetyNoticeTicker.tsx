import React, { useEffect, useMemo, useState } from 'react';
import {
  PSI_SAFETY_NOTICES_UPDATED_EVENT,
  SAFETY_NOTICE_PRIORITY_META,
  getActiveSafetyNotices,
  getNoticeReadStats,
  type SafetyNotice,
} from '../../utils/safetyNoticeStore';

interface SafetyNoticeTickerProps {
  onOpenNoticeDrawer: (tab?: 'list' | 'compose' | 'kiosk', focusNoticeId?: string) => void;
}

export const SafetyNoticeTicker: React.FC<SafetyNoticeTickerProps> = ({ onOpenNoticeDrawer }) => {
  const [notices, setNotices] = useState<SafetyNotice[]>(() => getActiveSafetyNotices());
  const [cursor, setCursor] = useState(0);
  const [dismissedNonEmergency, setDismissedNonEmergency] = useState(false);

  useEffect(() => {
    const sync = () => {
      setNotices(getActiveSafetyNotices());
    };
    window.addEventListener(PSI_SAFETY_NOTICES_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PSI_SAFETY_NOTICES_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const emergencyNotices = useMemo(
    () => notices.filter(item => item.priority === 'emergency'),
    [notices],
  );

  const visibleList = emergencyNotices.length > 0 ? emergencyNotices : notices;

  useEffect(() => {
    if (visibleList.length <= 1) return;
    const timer = window.setInterval(() => {
      setCursor(prev => (prev + 1) % visibleList.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [visibleList.length]);

  if (visibleList.length === 0) return null;
  if (emergencyNotices.length === 0 && dismissedNonEmergency) return null;

  const activeIndex = cursor % visibleList.length;
  const active = visibleList[activeIndex];
  const meta = SAFETY_NOTICE_PRIORITY_META[active.priority];
  const stats = getNoticeReadStats(active);
  const isEmergency = active.priority === 'emergency';

  return (
    <section
      aria-label="현장 안전 공지 전광판"
      className={`psi-notice-ticker no-print mb-1.5 flex flex-wrap items-center justify-between gap-1 rounded-2xl border px-3 py-1 min-[520px]:mb-2.5 min-[520px]:gap-2 min-[520px]:py-2 shadow-sm backdrop-blur-md transition-colors ${
        isEmergency
          ? 'psi-notice-urgent-pulse border-rose-300/90 bg-gradient-to-r from-rose-600/95 via-rose-600/90 to-red-700/95 text-white dark:border-rose-400/50'
          : 'border-amber-200/90 bg-white/88 text-slate-900 dark:border-amber-500/30 dark:bg-slate-900/88 dark:text-slate-100'
      }`}
    >
      <div className="flex min-w-0 basis-full min-[520px]:flex-1 items-center gap-2.5">
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
            isEmergency
              ? 'bg-white text-rose-700'
              : active.priority === 'priority'
                ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200'
                : 'bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200'
          }`}
        >
          <span aria-hidden="true">{meta.emoji}</span>
          <span>{meta.shortLabel}</span>
        </span>

        <button
          type="button"
          key={active.id}
          onClick={() => onOpenNoticeDrawer('list', active.id)}
          className="psi-notice-roll-enter min-w-0 flex-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500"
          title={`${active.title} — ${active.body}`}
        >
          <span className="block [overflow-wrap:anywhere] min-[520px]:truncate text-xs font-extrabold sm:text-[13px]">
            {active.title}
          </span>
        </button>
      </div>

      <div className="ml-auto flex max-w-full flex-wrap items-center gap-1.5">
        <span
          className={`hidden rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums md:inline-flex ${
            isEmergency
              ? 'bg-white/20 text-white'
              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {active.scopeLabel} · 확인 {stats.ackCount}/{stats.targetHeadcount} ({stats.readRatePercent}%)
        </span>

        {visibleList.length > 1 && (
          <button
            type="button"
            onClick={() => setCursor(prev => (prev + 1) % visibleList.length)}
            className={`rounded-lg px-2 py-1 text-[11px] font-extrabold transition-colors ${
              isEmergency
                ? 'bg-white/15 text-white hover:bg-white/25'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
            aria-label="다음 안전 공지 보기"
            title="다음 공지"
          >
            {activeIndex + 1}/{visibleList.length} ↻
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenNoticeDrawer('kiosk', active.id)}
          className={`rounded-lg px-2.5 py-1 text-[11px] font-black transition-colors ${
            isEmergency
              ? 'bg-white text-rose-700 hover:bg-rose-50'
              : 'bg-indigo-600 text-white hover:bg-indigo-700'
          }`}
        >
          QR · 전파
        </button>

        {!isEmergency && (
          <button
            type="button"
            onClick={() => setDismissedNonEmergency(true)}
            className="rounded-lg px-1.5 py-1 text-[11px] font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="상단 공지 바 임시 접기"
            title="오늘 세션에서 티커 숨기기 (우측 상단 종 아이콘에서 언제든 확인 가능)"
          >
            ✕
          </button>
        )}
      </div>
    </section>
  );
};
