import {createHash} from 'node:crypto';
import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantEducationTranslations';
const m=vi.hoisted(()=>({principal:vi.fn(),context:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal,requireTenantContext:m.context}));
const id=(n:number)=>'e9900000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),releaseId=id(3),workerId=id(4),candidate=id(5),source='합성 교육 원문',body='Synthetic translation';
const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
const sourceHash=hash(source),bodyHash=hash(body);
const req={method:'POST',headers:{'x-psi-tenant-id':tenant},query:{resource:'education-translations',site,releaseId},body:{id:candidate,action:'submit',sourceHash,language:'vi',body}};
const enable=()=>{for(const k of ['PSI_ENTERPRISE_TRANSLATIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');m.principal.mockResolvedValue({client:{rpc:m.rpc}});m.context.mockResolvedValue({tenantId:tenant,client:{rpc:m.rpc}});};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('approved education translations API',()=>{
 it('defaults off and refuses forged approval fields, Korean replacements and invalid source hashes',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_TRANSLATIONS_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  enable();for(const body of [{...req.body,approved:true},{...req.body,actorId:id(7)},{...req.body,language:'ko'},{...req.body,sourceHash:'wrong'}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
 });
 it('binds a submission to exact source and independently checks body receipt hash',async()=>{
  enable();const ack={id:candidate,state:'submitted',bodyHash};
  m.rpc.mockResolvedValueOnce({data:ack,error:null}).mockResolvedValueOnce({data:{...ack,bodyHash:'0'.repeat(64)},error:null}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_translation_admin',expect.objectContaining({p_tenant:tenant,p_site:site,p_release:releaseId,p_action:'submit',p_source_hash:sourceHash,p_body:body}));
  const bad=res();await handler(req,bad);expect(bad.status).toHaveBeenCalledWith(503);
  const denied=res();await handler({...req,body:{id:candidate,action:'approve',sourceHash,reason:'Synthetic review notes'}},denied);expect(denied.status).toHaveBeenCalledWith(403);
 });
 it('only delivers verified approved worker material, rejects altered body and tenant override',async()=>{
  enable();const get={method:'GET',headers:{},query:{resource:'worker-translation',releaseId,workerId,language:'vi'}};
  const approved={state:'approved',id:candidate,language:'vi',sourceHash,bodyHash,body};
  m.rpc.mockResolvedValueOnce({data:{...approved,author_id:id(9)},error:null}).mockResolvedValueOnce({data:{...approved,body:'Changed'},error:null}).mockResolvedValueOnce({data:{state:'unavailable',body},error:null});
  const ok=res();await handler(get,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:approved});
  const changed=res();await handler(get,changed);expect(changed.status).toHaveBeenCalledWith(503);
  const none=res();await handler(get,none);expect(none.json).toHaveBeenCalledWith({ok:true,result:{state:'unavailable'}});
  const override=res();await handler({...get,headers:{'x-psi-tenant-id':tenant}},override);expect(override.status).toHaveBeenCalledWith(400);
 });
});