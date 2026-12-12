export class TenantWorkspaceRequestError extends Error {
    constructor(message: string, public status: number, public code: string) { super(message); }
}

export interface TenantWorkspaceRequestOptions {
    resource?: 'scenario-assessment-pilot' | 'scenario-worker-language-selection' | 'scenario-worker-link-admin' | 'scenario-worker-link' | 'scenario-worker-access-candidate' | 'scenario-deployment-review' | 'scenario-deployment-candidate' | 'scenario-localization-receipt-check' | 'scenario-localizations' | 'scenario-language-qualifications' | 'scenario-reviewer-qualifications' | 'scenario-receipt-check' | 'safety-scenarios' | 'quiz-review-overview' | 'quiz-comprehension' | 'quiz-receipt-check' | 'education-quizzes' | 'quiz-localizations' | 'worker-quiz' | 'risk-evidence' | 'education-translations' | 'worker-translation' | 'participation-actions' | 'participation-action-overview' | 'participation-bind' | 'worker-participation' | 'participation-summary' | 'safety-work' | 'safety-work-overview' | 'account-invite-delivery' | 'creator-control' | 'equipment-command' | 'equipment-storage' | 'equipment-receipts' | 'scoped-directory' | 'scoped-account-admin' | 'account-invites' | 'account-invite-accept' | 'site-admin' | 'role-handoff' | 'actions' | 'training-drafts' | 'workers' | 'worker-accounts' | 'education-releases' | 'worker-education';
    method?: 'GET' | 'POST' | 'PATCH';
    body?: unknown;
    query?: Record<string, string>;
    signal?: AbortSignal;
}

// Memory-only session and explicit user actions. A company/account switch invalidates pending results.
export async function requestTenantWorkspace(
    getAccessToken: () => Promise<string | null>,
    getGeneration: () => number,
    tenantId?: string,
    options: TenantWorkspaceRequestOptions = {},
) {
    const ticket = getGeneration();
    const ensureCurrent = () => {
        if (getGeneration() !== ticket || options.signal?.aborted) {
            throw new TenantWorkspaceRequestError('요청이 취소되었습니다.', 0, 'REQUEST_CANCELLED');
        }
    };
    const token = await getAccessToken();
    ensureCurrent();
    if (!token) throw new TenantWorkspaceRequestError('다시 로그인해 주세요.', 401, 'SESSION_INVALID');
    const query = new URLSearchParams(options.query);
    if (options.resource) query.set('resource', options.resource);
    const response = await fetch(`/api/saas/access${query.size ? `?${query}` : ''}`, {
        method: options.method || 'GET', credentials: 'omit', cache: 'no-store', signal: options.signal,
        headers: { Authorization: `Bearer ${token}`, ...(tenantId ? { 'X-PSI-Tenant-ID': tenantId } : {}),
            ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const body = await response.json().catch(() => null);
    ensureCurrent();
    if (!response.ok || !body?.ok) {
        throw new TenantWorkspaceRequestError(typeof body?.message === 'string' ? body.message : '요청을 처리할 수 없습니다.',
            response.status, typeof body?.code === 'string' ? body.code : 'REQUEST_FAILED');
    }
    return body;
}
