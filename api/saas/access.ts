import { authenticateTenantUser, requireTenantContext, sendTenantError, TenantAccessError } from '../../lib/server/tenantAuth.js';
import { tenantWorkerAccounts, tenantEducationReleases, workerEducation } from '../../lib/server/tenantEducation.js';
import tenantWorkers from '../../lib/server/tenantWorkers.js';
import tenantTrainingDrafts from '../../lib/server/tenantTrainingDrafts.js';
import tenantSafetyActions from '../../lib/server/tenantSafetyActions.js';
import tenantEvidenceReceipts from '../../lib/server/tenantEvidenceReceipts.js';
import tenantRoleHandoff from '../../lib/server/tenantRoleHandoff.js';
import tenantNexusSiteRead from '../../lib/server/tenantNexusSiteRead.js';
import creatorControl from '../../lib/server/creatorControl.js';
import tenantEquipmentCommand from '../../lib/server/tenantEquipmentCommand.js';
import tenantEquipmentStorage from '../../lib/server/tenantEquipmentStorage.js';
import tenantEquipmentReceipts from '../../lib/server/tenantEquipmentReceipts.js';
import tenantScopedAccounts from '../../lib/server/tenantScopedAccounts.js';
import tenantRiskEvidence from '../../lib/server/tenantRiskEvidence.js';
import tenantEducationQuiz from '../../lib/server/tenantEducationQuiz.js';
import tenantEducationTranslations from '../../lib/server/tenantEducationTranslations.js';
import tenantParticipationActions from '../../lib/server/tenantParticipationActions.js';
import tenantParticipation from '../../lib/server/tenantParticipation.js';
import tenantSafetyWork from '../../lib/server/tenantSafetyWork.js';
import tenantInviteDelivery from '../../lib/server/tenantInviteDelivery.js';
import tenantAccountInvites from '../../lib/server/tenantAccountInvites.js';
import tenantSiteAdmin from '../../lib/server/tenantSiteAdmin.js';

import tenantAssessmentPilot from '../../lib/server/tenantAssessmentPilot.js';

export default async function handler(req: any, res: any) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vary', 'Authorization, X-PSI-Tenant-ID');
    if (req.query?.resource === 'scenario-assessment-pilot') return tenantAssessmentPilot(req,res);
    if (req.query?.resource === 'risk-evidence') return tenantRiskEvidence(req,res);
    if (['education-quizzes','quiz-localizations','worker-quiz','quiz-receipt-check','quiz-comprehension','quiz-review-overview','safety-scenarios','scenario-receipt-check','scenario-reviewer-qualifications','scenario-language-qualifications','scenario-localizations','scenario-localization-receipt-check','scenario-deployment-candidate','scenario-deployment-review','scenario-worker-access-candidate','scenario-worker-link-admin','scenario-worker-link','scenario-worker-language-selection'].includes(req.query?.resource)) return tenantEducationQuiz(req,res);
    if (['education-translations','worker-translation'].includes(req.query?.resource)) return tenantEducationTranslations(req,res);
    if (['participation-actions','participation-action-overview'].includes(req.query?.resource)) return tenantParticipationActions(req,res);
    if (['participation-bind','worker-participation','participation-summary'].includes(req.query?.resource)) return tenantParticipation(req,res);
    if (req.query?.resource === 'worker-education') return workerEducation(req, res);
    if (req.query?.resource === 'worker-accounts') return tenantWorkerAccounts(req, res);
    if (req.query?.resource === 'education-releases') return tenantEducationReleases(req, res);
    if (req.query?.resource === 'workers') return tenantWorkers(req, res);
    if (req.query?.resource === 'training-drafts') return tenantTrainingDrafts(req, res);
    if (req.query?.resource === 'creator-control') return creatorControl(req, res);
    if (req.query?.resource === 'equipment-command') return tenantEquipmentCommand(req, res);
    if (req.query?.resource === 'equipment-storage') return tenantEquipmentStorage(req, res);
    if (req.query?.resource === 'safety-work' || req.query?.resource === 'safety-work-overview') return tenantSafetyWork(req,res);
    if (req.query?.resource === 'equipment-receipts') return tenantEquipmentReceipts(req, res);
    if (req.query?.resource === 'scoped-directory' || req.query?.resource === 'scoped-account-admin') return tenantScopedAccounts(req, res);
    if (req.query?.resource === 'account-invite-delivery') return tenantInviteDelivery(req,res);
    if (req.query?.resource === 'account-invites' || req.query?.resource === 'account-invite-accept') return tenantAccountInvites(req, res);
    if (req.query?.resource === 'site-admin') return tenantSiteAdmin(req, res);
    if (req.query?.resource === 'role-handoff') return tenantRoleHandoff(req, res);
    if (req.query?.resource === 'actions') return tenantSafetyActions(req, res);
    if (req.query?.resource === 'evidence-receipts') return tenantEvidenceReceipts(req, res);
    if (req.query?.resource === 'nexus-site-aggregates') return tenantNexusSiteRead(req, res);
    if (req.query?.resource !== undefined) {
        return res.status(404).json({ ok: false, code: 'SAAS_RESOURCE_NOT_FOUND' });
    }
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED' });
    }
    try {
        if (req.headers?.['x-psi-tenant-id']) {
            const { userId, tenantId, role } = await requireTenantContext(req);
            return res.status(200).json({ ok: true, userId, tenantId, role });
        }
        const { client, userId } = await authenticateTenantUser(req);
        const { data, error } = await client.from('psi_tenant_memberships')
            .select('tenant_id,role,psi_tenants(name)').eq('user_id', userId).eq('status', 'active')
            .order('tenant_id').limit(100);
        if (error) throw new TenantAccessError(503, 'MEMBERSHIP_UNAVAILABLE', '기업 소속을 확인할 수 없습니다.');
        return res.status(200).json({ ok: true, userId, memberships: data || [] });
    } catch (error) { return sendTenantError(res, error); }
}
