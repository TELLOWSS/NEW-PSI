import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantSafetyWork';
const m=vi.hoisted(()=>({principal:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal}));
const id=(n:number)=>'e9600000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),record=id(3),requestId=id(4),asOf='2026-12-10T10:45:00Z';
const req={method:'POST',headers:{'x-psi-tenant-id':tenant},query:{resource:'safety-work',site},body:{id:record,requestId,expected:0,action:'submit',category:'tbm',workDate:'2026-12-10',title:'Synthetic TBM',note:'Synthetic controls'}};
const enable=()=>{for(const k of ['PSI_ENTERPRISE_SAFETY_WORK_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED','PSI_ENTERPRISE_EQUIPMENT_ENABLED'])vi.stubEnv(k,'true');m.principal.mockResolvedValue({client:{rpc:m.rpc}});};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('scoped safety work API',()=>{
 it('defaults off and rejects caller role, fabricated participation and invalid date',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_SAFETY_WORK_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  enable();for(const body of [{...req.body,role:'hq'},{...req.body,attendance:100},{...req.body,workDate:'2026-02-30'},{...req.body,category:'unknown'}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
 });
 it('only returns matching committed receipt, rejects forbidden scope',async()=>{
  enable();const ack={id:record,requestId,revision:1,state:'submitted',receivedAt:asOf};
  m.rpc.mockResolvedValueOnce({data:ack,error:null}).mockResolvedValueOnce({data:{...ack,requestId:id(5)},error:null}).mockResolvedValueOnce({data:null,error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_safety_work_write',expect.objectContaining({p_tenant:tenant,p_site:site,p_request:requestId,p_category:'tbm',p_action:'submit'}));
  const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);
  const forbidden=res();await handler(req,forbidden);expect(forbidden.status).toHaveBeenCalledWith(403);
 });
 it('projects only executive aggregates, rejects incomplete categories and tenant override',async()=>{
  enable();const get={method:'GET',query:{resource:'safety-work-overview'},headers:{}};
  const rows=['risk','tbm','education'].map(category=>({tenant_id:tenant,site_id:site,tenant_name:'Synthetic tenant',site_name:'Synthetic site',work_role:'executive',category,submitted:1,returned:0,reviewed:2}));
  m.rpc.mockResolvedValueOnce({data:{asOf,restrictedSites:0,rows:rows.map(r=>({...r,note:'private'}))},error:null}).mockResolvedValueOnce({data:{asOf,restrictedSites:0,rows:rows.slice(0,2)},error:null});
  const ok=res();await handler(get,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:{asOf,restrictedSites:0,rows}});
  const bad=res();await handler(get,bad);expect(bad.status).toHaveBeenCalledWith(503);
  const override=res();await handler({...get,headers:{'x-psi-tenant-id':tenant}},override);expect(override.status).toHaveBeenCalledWith(400);
 });
});