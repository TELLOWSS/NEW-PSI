import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantEquipmentCommand';
const m=vi.hoisted(()=>({principal:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal}));
const id=(n:number)=>'e9800000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),check=id(3),requestId=id(4),actor=id(5),asOf='2026-12-10T08:00:00Z';
const row={tenant_id:tenant,site_id:site,tenant_name:'Synthetic tenant',site_name:'Synthetic site',work_role:'hq',submitted:1,returned:0,reviewed:0,unread:1};
const notice={tenant_id:tenant,site_id:site,check_id:check,request_id:requestId,revision:1,received_at:asOf};
const req={method:'GET',query:{resource:'equipment-command'},headers:{}};
const enable=()=>{for(const k of ['PSI_ENTERPRISE_EQUIPMENT_COMMAND_ENABLED','PSI_ENTERPRISE_EQUIPMENT_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');m.principal.mockResolvedValue({userId:actor,client:{rpc:m.rpc}})};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('equipment command API',()=>{
 it('defaults disabled and forbids caller-defined scope',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_EQUIPMENT_COMMAND_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);expect(m.principal).not.toHaveBeenCalled();
  enable();const bad=res();await handler({...req,query:{...req.query,tenantId:tenant}},bad);expect(bad.status).toHaveBeenCalledWith(400);expect(m.rpc).not.toHaveBeenCalled();
 });
 it('returns only projected fields and rejects executive detail or inconsistent count',async()=>{
  enable();const expected={asOf,sites:[row],notices:[notice],unreadTotal:1};
  m.rpc.mockResolvedValueOnce({data:{...expected,sites:[{...row,secret:'hidden'}],notices:[{...notice,original:'hidden'}]},error:null});
  const good=res();await handler(req,good);expect(good.json).toHaveBeenCalledWith({ok:true,result:expected});
  m.rpc.mockResolvedValueOnce({data:{...expected,sites:[{...row,work_role:'executive',unread:0}],unreadTotal:1},error:null});
  const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);
 });
 it('requires exact acknowledgement response and preserves denied status',async()=>{
  enable();const post={...req,method:'POST',body:{tenantId:tenant,siteId:site,requestId}};
  m.rpc.mockResolvedValueOnce({data:{tenantId:tenant,siteId:site,requestId,readAt:asOf},error:null});
  const good=res();await handler(post,good);expect(good.json).toHaveBeenCalledWith({ok:true,result:{tenantId:tenant,siteId:site,requestId,readAt:asOf}});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_equipment_notice_ack',{p_tenant:tenant,p_site:site,p_request:requestId});
  m.rpc.mockResolvedValueOnce({data:null,error:{code:'42501'}});
  const forbidden=res();await handler(post,forbidden);expect(forbidden.status).toHaveBeenCalledWith(403);
 });
});
