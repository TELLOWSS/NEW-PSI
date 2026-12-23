import {clearPaperWorkspaceSession} from './paperWorkspaceSession';

export const ADMIN_AUTH_STORAGE_KEY = 'isAdminAuthenticated';

export const shouldBypassAdminGuardForWorkerTraining = (options: {
    currentPage: string;
    isWorkerKioskMode: boolean;
    requestedMode: string;
    sessionId: string;
}): boolean => (
    options.currentPage === 'worker-training'
    && options.isWorkerKioskMode
    && options.requestedMode === 'worker-kiosk'
    && Boolean(options.sessionId)
);

export const shouldBypassAdminGuardForSafetyNotice = (search: string): boolean => {
    if (!search) return false;
    try {
        const params = new URLSearchParams(search);
        return Boolean(params.get('safetyNotice')?.trim());
    } catch {
        return false;
    }
};

const setCachedAdminState = (authenticated: boolean): void => {
    if (typeof window === 'undefined') return;
    if (authenticated) {
        window.sessionStorage.setItem(ADMIN_AUTH_STORAGE_KEY, 'true');
    } else {
        clearPaperWorkspaceSession();
        window.sessionStorage.removeItem(ADMIN_AUTH_STORAGE_KEY);
    }
};

export const isAdminAuthenticated = (): boolean => {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(ADMIN_AUTH_STORAGE_KEY) === 'true';
};

export const clearAdminAuthentication = (): void => {
    setCachedAdminState(false);
};

const requestAdminAuth = async (payload: Record<string, unknown>) => {
    const response = await fetch('/api/admin/auth', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => null);
    return { response, data };
};

export const refreshAdminAuthentication = async (): Promise<boolean> => {
    const isLocalDev = import.meta.env.DEV;
    
    try {
        const bypassUi = localStorage.getItem('psi_admin_bypass_ui') === 'true';
        if (isLocalDev && bypassUi) {
            setCachedAdminState(true);
            return true;
        }
    } catch {}

    try {
        const { response, data } = await requestAdminAuth({ action: 'status' });
        if (response.ok && data) {
            const authenticated = Boolean(data.authenticated);
            setCachedAdminState(authenticated);
            return authenticated;
        }
    } catch {
        // Keep the client locked when server-side auth cannot be verified.
    }

    setCachedAdminState(false);
    return false;
};

export const loginAdmin = async (password: string, bypass = false): Promise<void> => {
    const normalized = String(password || '').trim();
    if (!bypass && !normalized) throw new Error('관리자 비밀번호를 입력해 주세요.');

    try {
        const { response, data } = await requestAdminAuth({
            action: 'login',
            password: bypass ? '' : normalized,
            bypass,
        });
        if (response.ok && data?.authenticated) {
            setCachedAdminState(true);
            return;
        }
        throw new Error(data?.message || '관리자 인증에 실패했습니다.');
    } catch (error) {
        setCachedAdminState(false);
        if (error instanceof Error) {
            throw error;
        }
        throw new Error('관리자 인증 서버에 연결하지 못했습니다.');
    }
};

export const logoutAdmin = async (): Promise<void> => {
    try {
        await requestAdminAuth({ action: 'logout' });
    } finally {
        setCachedAdminState(false);
    }
};

export const assertAdminAuthenticated = (): void => {
    if (!isAdminAuthenticated()) {
        throw new Error('관리자 로그인이 필요합니다.');
    }
};
