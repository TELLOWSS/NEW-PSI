export type PsiConfirmTone = 'default' | 'warning' | 'danger';

export interface PsiConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: PsiConfirmTone;
}

export interface PsiConfirmRequestDetail {
  id: string;
  options: PsiConfirmOptions;
  resolve: (confirmed: boolean) => void;
  handled: boolean;
}

export const PSI_CONFIRM_EVENT = 'psi:confirm-request';

export const requestPsiConfirm = (options: PsiConfirmOptions): Promise<boolean> => {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') {
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const settle = (confirmed: boolean) => {
      if (settled) return;
      settled = true;
      resolve(confirmed);
    };

    const detail: PsiConfirmRequestDetail = {
      id: `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      options: {
        tone: 'default',
        cancelLabel: '취소',
        confirmLabel: '확인',
        ...options,
      },
      resolve: settle,
      handled: false,
    };

    window.dispatchEvent(new CustomEvent<PsiConfirmRequestDetail>(PSI_CONFIRM_EVENT, { detail }));

    if (!detail.handled) {
      const fallbackConfirmed =
        typeof window.confirm === 'function'
          ? window.confirm(`${options.title}\n\n${options.message}`)
          : false;
      settle(fallbackConfirmed);
    }
  });
};
