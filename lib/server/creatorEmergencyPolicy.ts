/**
 * Creator emergency-control policy foundation. SERVER ONLY.
 * No route, DB grant or privileged operation is enabled by this module.
 * Inputs must be assembled from verified server-side identity, fresh MFA and
 * persisted approval records, never from client role/session claims or request body.
 * An action handler must atomically recheck current grant + append audit event
 * before acting; denial here never grants access by itself.
 */
export const CREATOR_EMERGENCY_ACTIONS = [
  'maintenance_enable', 'maintenance_disable',
  'feature_pause', 'feature_resume',
  'account_suspend', 'account_restore',
  'tenant_diagnose', 'backup_verify',
  'restore_request', 'rollback_request',
] as const;
export type CreatorEmergencyAction = typeof CREATOR_EMERGENCY_ACTIONS[number];
export type CreatorScope = { kind: 'system' } | { kind: 'tenant'; tenantId: string };
export type CreatorGrant = {
  id: string; actorId: string; approverId: string; sessionId: string;
  incidentId: string; reason: string; scope: CreatorScope;
  actions: readonly CreatorEmergencyAction[];
  issuedAt: number; expiresAt: number; revokedAt: number | null;
};
export type CreatorPolicyContext = {
  enabled: boolean; actorId: string; sessionId: string;
  activeCreator: boolean; verifiedMfaAt: number | null;
  sessionActive: boolean; auditReady: boolean;
};
const MAX_GRANT_MS = 60 * 60 * 1000;
const MAX_MFA_AGE_MS = 5 * 60 * 1000;
const validId = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0;
const isAction = (s: string): s is CreatorEmergencyAction =>
  (CREATOR_EMERGENCY_ACTIONS as readonly string[]).includes(s);

/** Fail-closed preliminary policy check. Caller MUST still enforce transactional audit and authorization. */
export function evaluateCreatorEmergencyAccess(
  ctx: CreatorPolicyContext, grant: CreatorGrant | null,
  action: string, scope: CreatorScope, now: number,
): { allowed: true; grantId: string } | { allowed: false; reason: string } {
  const deny = (reason: string) => ({ allowed: false as const, reason });
  if (!ctx.enabled || !ctx.activeCreator || !ctx.sessionActive || !ctx.auditReady) return deny('CREATOR_UNAVAILABLE');
  if (!Number.isFinite(now) || ctx.verifiedMfaAt === null || !Number.isFinite(ctx.verifiedMfaAt) ||
      ctx.verifiedMfaAt > now || now - ctx.verifiedMfaAt > MAX_MFA_AGE_MS) return deny('MFA_REQUIRED');
  if (!isAction(action)) return deny('ACTION_FORBIDDEN');
  if (!grant || !validId(grant.id) || !validId(ctx.actorId) || !validId(ctx.sessionId) ||
      grant.actorId !== ctx.actorId || grant.sessionId !== ctx.sessionId ||
      !validId(grant.approverId) || grant.approverId === grant.actorId ||
      !validId(grant.incidentId) || !validId(grant.reason) || grant.revokedAt !== null) return deny('GRANT_REQUIRED');
  if (!Number.isFinite(grant.issuedAt) || !Number.isFinite(grant.expiresAt) ||
      grant.issuedAt > now || grant.expiresAt <= now ||
      grant.expiresAt - grant.issuedAt > MAX_GRANT_MS) return deny('GRANT_EXPIRED');
  if (!grant.actions.includes(action)) return deny('ACTION_NOT_GRANTED');
  if (grant.scope.kind !== scope.kind ||
      (scope.kind === 'tenant' && (grant.scope.kind !== 'tenant' ||
        !validId(scope.tenantId) || grant.scope.tenantId !== scope.tenantId))) return deny('SCOPE_FORBIDDEN');
  // A system grant does not imply access to tenant evidence or tenant actions.
  const systemOnly = ['maintenance_enable','maintenance_disable','feature_pause','feature_resume','rollback_request'];
  if (systemOnly.includes(action) !== (scope.kind === 'system')) return deny('SCOPE_FORBIDDEN');
  return { allowed: true, grantId: grant.id };
}
