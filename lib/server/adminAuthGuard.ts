import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import type { ServerApiRequest, ServerApiResponse } from './httpTypes.js';

const ADMIN_SESSION_COOKIE = 'psi_admin_session';
const ADMIN_SESSION_TTL_SECONDS = 8 * 60 * 60;
const revokedSessionTokens = new Map<string, number>();

type AdminSessionPayload = {
    exp: number;
    iat: number;
    jti?: string;
};

const pruneRevokedSessions = (nowSec: number) => {
    for (const [jti, exp] of revokedSessionTokens.entries()) {
        if (exp <= nowSec) revokedSessionTokens.delete(jti);
    }
};

const readSecret = (name: string): string => String(process.env[name] || '').trim();

const getSessionSecret = (): string => {
    // Public VITE_* values and API bearer tokens must never sign browser sessions.
    return readSecret('ADMIN_SESSION_SECRET');
};

const getLoginPassword = (): string => {
    return (
        readSecret('ADMIN_LOGIN_PASSWORD') ||
        readSecret('PSI_ADMIN_PASSWORD')
    );
};

const signValue = (value: string, secret: string): string => {
    return createHmac('sha256', secret).update(value).digest('base64url');
};

const safeEqual = (left: string, right: string): boolean => {
    const leftBuffer = Buffer.from(left);
    const rightBuffer = Buffer.from(right);
    return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
};

const parseCookies = (req: ServerApiRequest): Record<string, string> => {
    const rawCookie = String(req?.headers?.cookie || '');
    return rawCookie.split(';').reduce<Record<string, string>>((cookies, item) => {
        const separatorIndex = item.indexOf('=');
        if (separatorIndex < 0) return cookies;
        const key = item.slice(0, separatorIndex).trim();
        const value = item.slice(separatorIndex + 1).trim();
        if (key) {
            try { cookies[key] = decodeURIComponent(value); }
            catch { cookies[key] = ''; }
        }
        return cookies;
    }, {});
};

export const isAdminAuthConfigured = (): boolean => {
    if (process.env.PSI_DEPLOYMENT_MODEL === 'shared-saas') return false;
    return Boolean(getLoginPassword() && getSessionSecret());
};

export const isBypassAllowed = (): boolean => {
    const isDev = process.env.NODE_ENV === 'development';
    // A deployment must never be unlockable by an environment flag. The bypass is
    // intentionally limited to a real development runtime so a copied production
    // configuration cannot accidentally expose the administrator surface.
    return isDev;
};

export const verifyAdminLoginPassword = (providedPassword: unknown): boolean => {
    if (process.env.PSI_DEPLOYMENT_MODEL === 'shared-saas') return false;
    const expectedPassword = getLoginPassword();
    const provided = String(providedPassword || '').trim();
    if (!expectedPassword || !provided) return false;
    return safeEqual(provided, expectedPassword);
};

export const createAdminSessionToken = (): string => {
    if (process.env.PSI_DEPLOYMENT_MODEL === 'shared-saas') throw new Error('Shared administrator sessions are disabled in SaaS mode.');
    const secret = getSessionSecret();
    if (!secret) throw new Error('ADMIN_SESSION_SECRET is not configured.');

    const now = Math.floor(Date.now() / 1000);
    const payload: AdminSessionPayload = { iat: now, exp: now + ADMIN_SESSION_TTL_SECONDS, jti: randomUUID() };
    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    return `${encodedPayload}.${signValue(encodedPayload, secret)}`;
};

const isValidSessionToken = (token: string): boolean => {
    const secret = getSessionSecret();
    if (!secret || !token) return false;

    const parts = token.split('.');
    if (parts.length !== 2 || token.length > 4096) return false;
    const [encodedPayload, signature] = parts;
    if (!encodedPayload || !signature || !safeEqual(signature, signValue(encodedPayload, secret))) {
        return false;
    }

    try {
        const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as AdminSessionPayload;
        const now = Math.floor(Date.now() / 1000);
        pruneRevokedSessions(now);
        if (payload.jti && revokedSessionTokens.has(payload.jti)) {
            return false;
        }
        return Number.isInteger(payload.exp) && Number.isInteger(payload.iat)
            && payload.exp > now && payload.iat <= now + 60
            && payload.iat >= 0 && payload.exp > payload.iat
            && payload.exp - payload.iat <= ADMIN_SESSION_TTL_SECONDS;
    } catch {
        return false;
    }
};

export const revokeAdminSessionFromRequest = (req: ServerApiRequest): void => {
    const secret = getSessionSecret();
    if (!secret) return;
    const cookieToken = parseCookies(req)[ADMIN_SESSION_COOKIE] || '';
    const parts = cookieToken.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return;
    if (!safeEqual(parts[1], signValue(parts[0], secret))) return;
    try {
        const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as AdminSessionPayload;
        if (payload.jti && Number.isInteger(payload.exp)) {
            pruneRevokedSessions(Math.floor(Date.now() / 1000));
            revokedSessionTokens.set(payload.jti, payload.exp);
        }
    } catch {
        // Ignore malformed token during logout
    }
};

export const buildAdminSessionCookie = (token: string, secure: boolean): string => {
    const attributes = [
        `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
        'HttpOnly',
        'Path=/',
        'SameSite=Strict',
        `Max-Age=${ADMIN_SESSION_TTL_SECONDS}`,
    ];
    if (secure) attributes.push('Secure');
    return attributes.join('; ');
};

export const buildClearedAdminSessionCookie = (secure: boolean): string => {
    const attributes = [
        `${ADMIN_SESSION_COOKIE}=`,
        'HttpOnly',
        'Path=/',
        'SameSite=Strict',
        'Max-Age=0',
    ];
    if (secure) attributes.push('Secure');
    return attributes.join('; ');
};

export const isSecureRequest = (req: ServerApiRequest): boolean => {
    const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
    return forwardedProto === 'https' || Boolean(process.env.VERCEL);
};

export const isValidAdminAuthRequest = (req: ServerApiRequest): boolean => {
    if (process.env.PSI_DEPLOYMENT_MODEL === 'shared-saas') return false;
    const cookieToken = parseCookies(req)[ADMIN_SESSION_COOKIE] || '';
    if (isValidSessionToken(cookieToken)) return true;

    const legacyToken = readSecret('ADMIN_API_AUTH_TOKEN');
    const headerToken = String(req?.headers?.['x-admin-auth'] || '').trim();
    return Boolean(legacyToken && headerToken && safeEqual(headerToken, legacyToken));
};

export const sendUnauthorizedAdminResponse = (res: ServerApiResponse) => {
    return res.status(401).json({
        ok: false,
        error: 'Unauthorized',
        message: '관리자 로그인이 필요합니다.',
    });
};
