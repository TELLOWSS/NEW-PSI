import {createHash} from 'node:crypto';
import {afterEach,describe,expect,it,vi} from 'vitest';
import handler from '../lib/server/tenantRiskEvidence';
const m=vi.hoisted(()=>({principal:vi.fn(),rpc:vi.fn()}));
vi.mock('../lib/server/tenantAuth.js',async original=>({...await original<typeof import('../lib/server/tenantAuth')>(),authenticateTenantUser:m.principal}));
const id=(n:number)=>'e9700000-0000-4000-8000-'+String(n).padStart(12,'0');
const tenant=id(1),site=id(2),releaseId=id(3),responseId=id(4),requestId=id(5),receivedAt='2026-12-10T11:28:00Z';
const before='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XKp0AAAAASUVORK5CYII=',after='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC';
const hash=(b:string)=>createHash('sha256').update(Buffer.from(b,'base64')).digest('hex'),beforeHash=hash(before),afterHash=hash(after);
const req={method:'POST',headers:{'x-psi-tenant-id':tenant},query:{resource:'risk-evidence',site,releaseId,responseId},body:{requestId,expected:0,action:'report',note:'Synthetic actual control record',beforeMedia:'image/png',beforeBase64:before,afterMedia:'image/png',afterBase64:after}};
const enable=()=>{for(const k of ['PSI_ENTERPRISE_RISK_EVIDENCE_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ACTIONS_ENABLED','PSI_ENTERPRISE_PARTICIPATION_ENABLED','PSI_ENTERPRISE_SCOPED_ACCOUNTS_ENABLED','PSI_ENTERPRISE_INVITES_ENABLED','PSI_ENTERPRISE_SITE_ADMIN_ENABLED'])vi.stubEnv(k,'true');m.principal.mockResolvedValue({client:{rpc:m.rpc}});};
function res(){const r={status:vi.fn(),json:vi.fn(),setHeader:vi.fn()};r.status.mockReturnValue(r);return r;}
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});
describe('risk action original evidence API',()=>{
 it('defaults off and rejects missing, identical or malformed original pairs',async()=>{
  vi.stubEnv('PSI_ENTERPRISE_RISK_EVIDENCE_ENABLED','false');const off=res();await handler(req,off);expect(off.status).toHaveBeenCalledWith(503);
  enable();for(const body of [{...req.body,afterBase64:undefined},{...req.body,afterBase64:before},{...req.body,afterBase64:Buffer.from('not a PNG').toString('base64')},{...req.body,afterMedia:'image/svg+xml'},{...req.body,role:'hq'}]){const bad=res();await handler({...req,body},bad);expect(bad.status).toHaveBeenCalledWith(400);}
  expect(m.rpc).not.toHaveBeenCalled();
 });
 it('requires matching receipt of both exact byte hashes',async()=>{
  enable();const ack={responseId,requestId,revision:1,state:'reported',receivedAt,beforeHash,afterHash};
  m.rpc.mockResolvedValueOnce({data:ack,error:null}).mockResolvedValueOnce({data:{...ack,afterHash:beforeHash},error:null}).mockResolvedValueOnce({error:{code:'42501'}});
  const ok=res();await handler(req,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:ack});
  expect(m.rpc).toHaveBeenCalledWith('psi_enterprise_risk_evidence_write',expect.objectContaining({p_tenant:tenant,p_site:site,p_release:releaseId,p_response:responseId,p_before_base64:before,p_after_base64:after}));
  const mismatch=res();await handler(req,mismatch);expect(mismatch.status).toHaveBeenCalledWith(503);
  const denied=res();await handler(req,denied);expect(denied.status).toHaveBeenCalledWith(403);
 });
 it('validates scoped original download bytes and rejects incomplete evidence metadata',async()=>{
  enable();const desc={revision:1,phase:'before',media:'image/png',sha256:beforeHash,bytes:Buffer.from(before,'base64').length};
  const get={method:'GET',headers:req.headers,query:{...req.query,revision:'1',phase:'before'}};
  m.rpc.mockResolvedValueOnce({data:{role:'hq',...desc,base64:before},error:null}).mockResolvedValueOnce({data:{role:'hq',...desc,base64:after},error:null}).mockResolvedValueOnce({data:{role:'hq',rows:[desc]},error:null});
  const ok=res();await handler(get,ok);expect(ok.json).toHaveBeenCalledWith({ok:true,result:{role:'hq',...desc,base64:before}});
  const altered=res();await handler(get,altered);expect(altered.status).toHaveBeenCalledWith(503);
  const partial=res();await handler({method:'GET',headers:req.headers,query:req.query},partial);expect(partial.status).toHaveBeenCalledWith(503);
 });
});