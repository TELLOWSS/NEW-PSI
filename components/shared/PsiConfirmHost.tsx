import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  PSI_CONFIRM_EVENT,
  type PsiConfirmOptions,
  type PsiConfirmRequestDetail,
  type PsiConfirmTone,
} from '../../utils/psiConfirm';

interface PendingConfirm {
  id: string;
  options: PsiConfirmOptions;
  resolve: (confirmed: boolean) => void;
}

const TONE_STYLES: Record<
  PsiConfirmTone,
  {
    badge: string;
    ring: string;
    confirmButton: string;
    iconPath: string;
  }
> = {
  default: {
    badge: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
    ring: 'border-indigo-200/80 dark:border-indigo-500/35',
    confirmButton: 'bg-indigo-600 text-white hover:bg-indigo-700 focus-visible:ring-indigo-500',
    iconPath: 'M12 9v4m0 3.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  },
  warning: {
    badge: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    ring: 'border-amber-200/90 dark:border-amber-500/40',
    confirmButton: 'bg-amber-600 text-white hover:bg-amber-700 focus-visible:ring-amber-500',
    iconPath: 'M12 9v4m0 3.5h.01M10.3 3.9 2.4 17.6A1.8 1.8 0 0 0 4 20.3h16a1.8 1.8 0 0 0 1.6-2.7L13.7 3.9a2 2 0 0 0-3.4 0Z',
  },
  danger: {
    badge: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    ring: 'border-rose-200/90 dark:border-rose-500/40',
    confirmButton: 'bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-500',
    iconPath: 'M12 9v4m0 3.5h.01M10.3 3.9 2.4 17.6A1.8 1.8 0 0 0 4 20.3h16a1.8 1.8 0 0 0 1.6-2.7L13.7 3.9a2 2 0 0 0-3.4 0Z',
  },
};

export const PsiConfirmHost: React.FC = () => {
  const [queue, setQueue] = useState<PendingConfirm[]>([]);
  const queueRef = useRef<PendingConfirm[]>([]);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  const active = queue[0] ?? null;

  const resolveActive = useCallback((confirmed: boolean) => {
    setQueue((prev) => {
      if (prev.length === 0) return prev;
      const [head, ...rest] = prev;
      head.resolve(confirmed);
      return rest;
    });
  }, []);

  useEffect(() => {
    const handleRequest = (event: Event) => {
      const custom = event as CustomEvent<PsiConfirmRequestDetail>;
      const detail = custom.detail;
      if (!detail?.options || typeof detail.resolve !== 'function') return;

      detail.handled = true;
      setQueue((prev) => [
        ...prev,
        {
          id: detail.id,
          options: detail.options,
          resolve: detail.resolve,
        },
      ]);
    };

    window.addEventListener(PSI_CONFIRM_EVENT, handleRequest);
    return () => {
      window.removeEventListener(PSI_CONFIRM_EVENT, handleRequest);
      queueRef.current.forEach((item) => item.resolve(false));
      queueRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (!active) return;

    const tone: PsiConfirmTone = active.options.tone || 'default';
    const focusTimer = window.setTimeout(() => {
      if (tone === 'danger') {
        cancelButtonRef.current?.focus();
      } else {
        confirmButtonRef.current?.focus();
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        resolveActive(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, resolveActive]);

  if (!active) return null;

  const tone: PsiConfirmTone = active.options.tone || 'default';
  const style = TONE_STYLES[tone];

  return (
    <div
      className="no-print fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      onClick={() => resolveActive(false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="psi-confirm-title"
        aria-describedby="psi-confirm-message"
        className={`w-full max-w-md rounded-2xl border bg-white/95 p-6 shadow-2xl backdrop-blur-xl dark:bg-slate-900/95 ${style.ring}`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3.5">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.badge}`}>
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={style.iconPath} />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id="psi-confirm-title"
              className="text-base font-extrabold leading-6 text-slate-900 dark:text-slate-100"
            >
              {active.options.title}
            </h2>
            <p
              id="psi-confirm-message"
              className="mt-2 max-h-[55vh] overflow-y-auto whitespace-pre-line text-sm leading-6 text-slate-600 dark:text-slate-300"
            >
              {active.options.message}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={() => resolveActive(false)}
            className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {active.options.cancelLabel || '취소'}
          </button>
          <button
            ref={confirmButtonRef}
            type="button"
            onClick={() => resolveActive(true)}
            className={`min-h-[42px] rounded-xl px-4 py-2 text-sm font-extrabold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 ${style.confirmButton}`}
          >
            {active.options.confirmLabel || '확인'}
          </button>
        </div>
      </div>
    </div>
  );
};
