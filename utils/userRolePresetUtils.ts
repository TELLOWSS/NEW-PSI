import type { DashboardAudience } from './roleViewModel';

export type UserRolePreset = 'field-practitioner' | 'manager' | 'site-chief' | 'hq';

const USER_ROLE_PRESET_KEY = 'psi_user_role_preset_v1';
export const USER_ROLE_PRESET_CHANGED_EVENT = 'psi:userRolePresetChanged';

const parseUserRolePreset = (value: string | null): UserRolePreset => {
    if (value === 'field-worker') return 'field-practitioner';
    if (value === 'field-practitioner' || value === 'manager' || value === 'site-chief' || value === 'hq') {
        return value;
    }
    return 'manager';
};

export const getUserRolePreset = (): UserRolePreset => {
    try {
        return parseUserRolePreset(localStorage.getItem(USER_ROLE_PRESET_KEY));
    } catch {
        return 'manager';
    }
};

export const setUserRolePreset = (preset: UserRolePreset): void => {
    try {
        localStorage.setItem(USER_ROLE_PRESET_KEY, preset);
        window.dispatchEvent(new CustomEvent(USER_ROLE_PRESET_CHANGED_EVENT));
    } catch {
        // ignore storage errors
    }
};

export const cycleUserRolePreset = (): UserRolePreset => {
    const current = getUserRolePreset();
    const next: UserRolePreset = current === 'field-practitioner'
        ? 'manager'
        : current === 'manager'
            ? 'hq'
            : 'field-practitioner';
    setUserRolePreset(next);
    return next;
};

export const getUserRolePresetLabel = (preset: UserRolePreset): string => {
    if (preset === 'field-practitioner') return '현장 실무자';
    if (preset === 'hq') return '경영진·본사';
    return '현장소장·관리자';
};

export const mapUserRolePresetToDashboardAudience = (preset: UserRolePreset): DashboardAudience => {
    if (preset === 'field-practitioner') return 'worker';
    if (preset === 'hq') return 'executive';
    return 'manager';
};
