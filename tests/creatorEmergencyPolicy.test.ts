import { describe, expect, it } from 'vitest';
import { evaluateCreatorEmergencyAccess, type CreatorGrant, type CreatorPolicyContext } from '../lib/server/creatorEmergencyPolicy';
const now = 1800000000000;
const ctx: CreatorPolicyContext = { enabled:true, actorId:'creator-a', sessionId:'session-a', activeCreator:true, verifiedMfaAt:now-1000, sessionActive:true, auditReady:true };
const scope = { kind:'tenant', tenantId:'tenant-a' } as const;
const grant: CreatorGrant = { id:'grant-a', actorId:'creator-a', approverId:'approver-b', sessionId:'session-a', incidentId:'incident-a', reason:'Service recovery', scope, actions:['tenant_diagnose'], issuedAt:now-1000, expiresAt:now+1000, revokedAt:null };
describe('Creator emergency policy (not wired to an endpoint)', () => {
  it('permits only explicitly scoped, approved, active grants', () => {
    expect(evaluateCreatorEmergencyAccess(ctx, grant, 'tenant_diagnose', scope, now)).toEqual({allowed:true, grantId:'grant-a'});
    expect(evaluateCreatorEmergencyAccess(ctx, grant, 'tenant_diagnose', {kind:'tenant', tenantId:'tenant-b'}, now).allowed).toBe(false);
    expect(evaluateCreatorEmergencyAccess(ctx, grant, 'account_suspend', scope, now).allowed).toBe(false);
    expect(evaluateCreatorEmergencyAccess(ctx, grant, 'delete_audit_log', scope, now).allowed).toBe(false);
  });
  it('denies disabled feature, non-creator, stale MFA, inactive session or unavailable audit', () => {
    for (const patch of [{enabled:false},{activeCreator:false},{sessionActive:false},{auditReady:false},{verifiedMfaAt:now-300001},{verifiedMfaAt:now+1}]) {
      expect(evaluateCreatorEmergencyAccess({...ctx,...patch}, grant, 'tenant_diagnose', scope, now).allowed).toBe(false);
    }
  });
  it('denies revoked, expired, overlong, self-approved and mismatched grants', () => {
    for (const patch of [{revokedAt:now},{expiresAt:now},{expiresAt:now+3600001},{approverId:ctx.actorId},{sessionId:'other'},{reason:''}]) {
      expect(evaluateCreatorEmergencyAccess(ctx,{...grant,...patch},'tenant_diagnose',scope,now).allowed).toBe(false);
    }
    expect(evaluateCreatorEmergencyAccess(ctx,null,'tenant_diagnose',scope,now).allowed).toBe(false);
  });
});
