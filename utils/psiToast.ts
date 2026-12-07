export type PsiToastTone = 'success' | 'info' | 'warning' | 'danger';

export interface PsiToastPayload {
  id?: string;
  title: string;
  detail?: string;
  tone?: PsiToastTone;
  durationMs?: number;
}

export const PSI_TOAST_EVENT = 'psi:toast';

export const emitPsiToast = (payload: PsiToastPayload): void => {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  const detail: Required<Omit<PsiToastPayload, 'detail'>> & { detail?: string } = {
    id: payload.id || `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: payload.title,
    detail: payload.detail,
    tone: payload.tone || 'success',
    durationMs: typeof payload.durationMs === 'number' ? payload.durationMs : 3600,
  };
  window.dispatchEvent(new CustomEvent(PSI_TOAST_EVENT, { detail }));
};
