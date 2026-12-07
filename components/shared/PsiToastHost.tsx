import React, { useEffect, useState } from 'react';
import { PSI_TOAST_EVENT, type PsiToastPayload, type PsiToastTone } from '../../utils/psiToast';

interface ActiveToast {
  id: string;
  title: string;
  detail?: string;
  tone: PsiToastTone;
  durationMs: number;
}

const TONE_ACCENT: Record<PsiToastTone, { ring: string; badge: string; bar: string; stroke: string }> = {
  success: {
    ring: 'border-emerald-300/80 dark:border-emerald-500/40',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    bar: 'bg-emerald-500',
    stroke: 'stroke-emerald-600 dark:stroke-emerald-300',
  },
  info: {
    ring: 'border-sky-300/80 dark:border-sky-500/40',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    bar: 'bg-sky-500',
    stroke: 'stroke-sky-600 dark:stroke-sky-300',
  },
  warning: {
    ring: 'border-amber-300/80 dark:border-amber-500/40',
    badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    bar: 'bg-amber-500',
    stroke: 'stroke-amber-600 dark:stroke-amber-300',
  },
  danger: {
    ring: 'border-rose-300/85 dark:border-rose-500/45',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    bar: 'bg-rose-500',
    stroke: 'stroke-rose-600 dark:stroke-rose-300',
  },
};

export const PsiToastHost: React.FC = () => {
  const [toasts, setToasts] = useState<ActiveToast[]>([]);

  useEffect(() => {
    const timers = new Map<string, number>();

    const handleToast = (event: Event) => {
      const custom = event as CustomEvent<PsiToastPayload>;
      const detail = custom.detail;
      if (!detail?.title) return;

      const id = detail.id || `toast-${Date.now()}`;
      const durationMs = Math.max(1800, Math.min(8000, detail.durationMs ?? 3600));
      const item: ActiveToast = {
        id,
        title: detail.title,
        detail: detail.detail,
        tone: detail.tone || 'success',
        durationMs,
      };

      setToasts(prev => [...prev.slice(-2), item]);

      const timer = window.setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
        timers.delete(id);
      }, durationMs);
      timers.set(id, timer);
    };

    window.addEventListener(PSI_TOAST_EVENT, handleToast);
    return () => {
      window.removeEventListener(PSI_TOAST_EVENT, handleToast);
      timers.forEach(timer => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="작업 알림"
      className="no-print pointer-events-none fixed bottom-20 right-4 z-[90] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2.5 lg:bottom-6 lg:right-6"
    >
      {toasts.map(toast => {
        const accent = TONE_ACCENT[toast.tone];
        return (
          <div
            key={toast.id}
            role="status"
            className={`psi-toast-card pointer-events-auto relative overflow-hidden rounded-2xl border bg-white/92 px-3.5 py-3 shadow-2xl backdrop-blur-xl dark:bg-slate-900/92 ${accent.ring}`}
          >
            <div className="flex items-start gap-2.5">
              <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${accent.badge}`}>
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  {toast.tone === 'danger' || toast.tone === 'warning' ? (
                    <path
                      className={`psi-toast-check-path ${accent.stroke}`}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 8v5m0 3.5h.01"
                    />
                  ) : (
                    <path
                      className={`psi-toast-check-path ${accent.stroke}`}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 12.5l4.2 4.2L19 7"
                    />
                  )}
                </svg>
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-extrabold leading-5 text-slate-900 dark:text-slate-100">
                  {toast.title}
                </p>
                {toast.detail ? (
                  <p className="mt-0.5 text-[11px] font-semibold leading-4 text-slate-600 dark:text-slate-300">
                    {toast.detail}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}
                className="rounded-lg px-1.5 py-0.5 text-xs font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="알림 닫기"
              >
                ✕
              </button>
            </div>
            <div
              className={`psi-toast-progress absolute inset-x-0 bottom-0 h-[2.5px] origin-left ${accent.bar}`}
              style={{ animationDuration: `${toast.durationMs}ms` }}
            />
          </div>
        );
      })}
    </div>
  );
};
