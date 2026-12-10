import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/creatorControl';
const m=vi.hoisted(()=>({principal:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal}));
const id='e9900000-0000-4000-8000-000000000001',tenant='e9900000-0000-4000-8000-000000000002';
const base={method:'POST',headers:{},query:{resource:'creator-control'},body:{operation:'request',id,kind:'tenant',tenantId:tenant,action:'tenant_diagnose',incident:'INC-001',reason:'Synthetic incident investigation'}};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
function enable(){vi.stubEnv('PSI_CREATOR_CONTROL_ENABLED','true');m.principal.mockResolvedValue({client:{rpc:m.rpc}});}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('creator control API',()=>{
 it('defaults disabled and rejects caller role, session, MFA or arbitrary actions',async()=>{
  vi.stubEnv('PSI_CREATOR_CONTROL_ENABLED','false');const off=res();await handler(base,off);expect(off.status).toHaveBeenCalledWith(503);expect(m.principal).not.toHaveBeenCalled();
  enable();
  for(const b of [{...base.body,role:'creator'},{...base.body,mfaAt:Date.now()},{...base.body,sessionId:id},{...base.body,action:'delete_audit_log'},{...base.body,action:'maintenance_enable'}]){
   const bad=res();await handler({...base,body:b},bad);expect(bad.status).toHaveBeenCalledWith(400);
  }
  expect(m.rpc).not.toHaveBeenCalled();
 });
 it('uses only user-scoped RPC and validates operation response',async()=>{
  enable();m.rpc.mockResolvedValueOnce({data:{id,state:'request_recorded'},error:null}).mockResolvedValueOnce({data:{id,state:'executed'},error:null});
  const ok=res();await handler(base,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:{id,state:'request_recorded'}});
  expect(m.rpc).toHaveBeenCalledWith('psi_creator_control',{p_op:'request',p_id:id,p_kind:'tenant',p_tenant:tenant,p_action:'tenant_diagnose',p_incident:'INC-001',p_reason:'Synthetic incident investigation'});
  const bad=res();await handler(base,bad);expect(bad.status).toHaveBeenCalledWith(503);
 });
 it('rejects unauthorized approvals and never reports actual execution',async()=>{
  enable();const req={...base,body:{operation:'approve',id}};
  m.rpc.mockResolvedValueOnce({data:null,error:{code:'42501',message:'private detail'}}).mockResolvedValueOnce({data:{id,state:'approved_not_executed',expiresAt:'2026-12-10T10:00:00Z'},error:null});
  const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(403);expect(JSON.stringify(denied.json.mock.calls)).not.toContain('private detail');
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:{id,state:'approved_not_executed',expiresAt:'2026-12-10T10:00:00Z'}});
 });
 it('accepts only a verified execution receipt; cannot inject a target or bypass approval',async()=>{
  enable();const req={...base,body:{operation:'execute',id}};
  const bad=res();await handler({...req,body:{...req.body,target:'all_system'}},bad);expect(bad.status).toHaveBeenCalledWith(400);
  expect(m.rpc).not.toHaveBeenCalled();
  m.rpc.mockResolvedValueOnce({data:null,error:{code:'42501'}});
  const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(403);
  const ack={id,state:'control_recorded',mode:'feature',operation:'pause',executedAt:'2026-12-10T10:00:00Z',pauseUntil:'2026-12-10T10:30:00Z',commandPauses:[]};
  m.rpc.mockResolvedValueOnce({data:ack,error:null});
  const good=res();await handler(req,good);expect(good.json).toHaveBeenCalledWith({ok:true,result:ack});
 });

 it('binds target and original restriction when requesting independent approval',async()=>{
  enable();const target='e9900000-0000-4000-8000-000000000003',original='e9900000-0000-4000-8000-000000000004';
  const body={...base.body,action:'account_restore',targetKind:'account',targetId:target,restoreOf:original};
  const bad=res();await handler({...base,body:{...body,restoreOf:undefined}},bad);expect(bad.status).toHaveBeenCalledWith(400);expect(m.rpc).not.toHaveBeenCalled();
  m.rpc.mockResolvedValueOnce({data:{id,state:'request_recorded'},error:null});
  const ok=res();await handler({...base,body},ok);
  expect(m.rpc).toHaveBeenCalledWith('psi_creator_control',expect.objectContaining({p_target_kind:'account',p_target_id:target,p_restore_of:original,p_tenant:tenant}));
  expect(ok.status).toHaveBeenCalledWith(200);
 });

});
