import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantInviteDelivery';
const m=vi.hoisted(()=>({context:vi.fn(),create:vi.fn(),rpc:vi.fn(),invite:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),requireTenantContext:m.context}));
vi.mock('@supabase/supabase-js',()=>({createClient:m.create}));
const id=(n:number)=>'e9300000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),actor=id(2),inviteId=id(3);
const req={method:'POST',query:{resource:'account-invite-delivery'},body:{inviteId}};
const enable=()=>{for(const k of ['PSI_ENTERPRISE_AUTH_INVITES_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');vi.stubEnv('VITE_SUPABASE_URL','https://synthetic.supabase.co');vi.stubEnv('PSI_ENTERPRISE_AUTH_SERVICE_KEY','sb_secret_synthetic_not_real');vi.stubEnv('PSI_ENTERPRISE_SETUP_ORIGIN','https://synthetic.invalid');m.context.mockResolvedValue({tenantId:tenant,userId:actor,role:'owner',client:{rpc:m.rpc}});m.create.mockReturnValue({rpc:m.rpc,auth:{admin:{inviteUserByEmail:m.invite}}});};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('new identity invitation delivery',()=>{
 it('defaults off and disallows caller supplied email or redirect',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_AUTH_INVITES_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  enable();for(const body of [{inviteId,email:'wrong@example.test'},{inviteId,redirectTo:'https://wrong.invalid'},{inviteId,actorId:actor}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.invite).not.toHaveBeenCalled();expect(m.rpc).not.toHaveBeenCalled();
 });
 it('does not contact provider if DB claim denied',async()=>{
  enable();m.rpc.mockResolvedValue({error:{code:'42501'},data:null});const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(403);expect(m.invite).not.toHaveBeenCalled();
 });
 it('uses only claimed email and records provider acceptance without returning identity or tokens',async()=>{
  enable();m.rpc.mockImplementation(async(name,p)=>name.endsWith('_claim')?{data:{inviteId,attemptId:p.p_attempt,email:'new@example.test'},error:null}:{data:{inviteId,state:p.p_state},error:null});
  m.invite.mockResolvedValue({data:{user:{id:id(4),email:'new@example.test'}},error:null});
  const ok=res();await handler(req,ok);
  expect(m.invite).toHaveBeenCalledWith('new@example.test',{redirectTo:'https://synthetic.invalid/saas/access?workspace=setup'});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_invite_delivery_finish',expect.objectContaining({p_tenant:tenant,p_actor:actor,p_invite:inviteId,p_state:'provider_accepted'}));
  expect(ok.json).toHaveBeenCalledWith({ok:true,result:{inviteId,state:'provider_accepted'}});
 });
 it('records unconfirmed external outcome without retry',async()=>{
  enable();m.rpc.mockImplementation(async(name,p)=>name.endsWith('_claim')?{data:{inviteId,attemptId:p.p_attempt,email:'new@example.test'},error:null}:{data:{inviteId,state:p.p_state},error:null});
  m.invite.mockRejectedValue(Error('provider timeout with sensitive data'));const bad=res();await handler(req,bad);
  expect(m.invite).toHaveBeenCalledTimes(1);expect(bad.status).toHaveBeenCalledWith(503);expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_invite_delivery_finish',expect.objectContaining({p_state:'unconfirmed'}));expect(JSON.stringify(bad.json.mock.calls)).not.toContain('sensitive data');
 });
});
