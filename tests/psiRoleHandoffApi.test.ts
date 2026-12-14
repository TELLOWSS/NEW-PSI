import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../lib/server/tenantRoleHandoff';

const mocks=vi.hoisted(()=>({rpc:vi.fn(),auth:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>{
 const mod=await original<typeof import('../lib/server/tenantAuth')>();
 return {...mod,requireTenantContext:mocks.auth};
});
const id='a9000000-0000-4000-8000-000000000001';
const tenant='a9000000-0000-4000-8000-000000000002';
function response() {
 const res={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};
 res.status.mockReturnValue(res);
 return res;
}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});
describe('tenant handoff HTTP boundary',()=>{
 it('does nothing before the pilot feature is deliberately enabled',async()=>{
  vi.stubEnv('PSI_ROLE_HANDOFF_ENABLED','false');const res=response();
  await handler({method:'POST'},res);
  expect(res.status).toHaveBeenCalledWith(503);
  expect(mocks.auth).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('rejects client roles and verifies scope using a server-resolved tenant',async()=>{
  vi.stubEnv('PSI_ROLE_HANDOFF_ENABLED','true');
  mocks.auth.mockResolvedValue({tenantId:tenant,client:{rpc:mocks.rpc}});
  const res=response();
  await handler({method:'POST',body:{role:'hq',site:id}},res);
  expect(res.status).toHaveBeenCalledWith(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
  const other=response();
  mocks.rpc.mockResolvedValue({data:{role:'executive',reports:[]},error:null});
  await handler({method:'GET',query:{resource:'role-handoff',site:id}},other);
  expect(mocks.rpc).toHaveBeenCalledWith('psi_role_handoff_read',{p_tenant:tenant,p_site:id,p_case:null,p_revision:null});
  expect(other.json).toHaveBeenCalledWith({ok:true,result:{role:'executive',reports:[]}});
 });
 it('returns a conflict without leaking provider details',async()=>{
  vi.stubEnv('PSI_ROLE_HANDOFF_ENABLED','true');
  mocks.auth.mockResolvedValue({tenantId:tenant,client:{rpc:mocks.rpc}});
  mocks.rpc.mockResolvedValue({data:null,error:{code:'40001',message:'do not expose this'}});
  const res=response();
  await handler({method:'POST',body:{site:id,id,action:'confirm',revision:1,note:'점검 완료 근거'}},res);
  expect(res.status).toHaveBeenCalledWith(409);
  expect(JSON.stringify(res.json.mock.calls)).not.toContain('do not expose this');
 });
});

import siteReplies from '../lib/server/tenantSiteReplies';

it('scopes replies by server membership and refuses field-supplied overrides',async()=>{
 vi.stubEnv('PSI_ROLE_HANDOFF_ENABLED','true');
 vi.stubEnv('PSI_SITE_REPLIES_ENABLED','false');
 const res=response();
 await siteReplies({method:'GET'},res);
 expect(res.status).toHaveBeenCalledWith(503);
 expect(mocks.auth).not.toHaveBeenCalled();
 vi.stubEnv('PSI_SITE_REPLIES_ENABLED','true');
 mocks.auth.mockResolvedValue({tenantId:tenant,client:{rpc:mocks.rpc}});
 const body={action:'remind',site:id,id,version:0,note:'위치 확인 요청'};
 for(const extra of [{role:'hq'},{tenant},{version:-1},{source:id},{action:'submit'},{note:' '}]) {
   const denied=response();
   await siteReplies({method:'POST',body:{...body,...extra}},denied);
   expect(denied.status).toHaveBeenCalledWith(400);
 }
 expect(mocks.rpc).not.toHaveBeenCalled();
 mocks.rpc.mockResolvedValue({data:{id},error:null});
 await siteReplies({method:'POST',body},res);
 expect(mocks.rpc).toHaveBeenCalledWith('psi_site_replies',{p_tenant:tenant,p_action:'remind',p_id:id,p_site:id,p_expected:0,p_note:body.note});
 mocks.rpc.mockResolvedValue({data:null,error:{code:'42501',message:'private details'}});
 await siteReplies({method:'GET'},res);
 expect(res.status).toHaveBeenCalledWith(403);
 expect(JSON.stringify(res.json.mock.calls)).not.toContain('private details');
});
