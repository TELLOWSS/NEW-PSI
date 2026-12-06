import { requireTenantContext, sendTenantError, TenantAccessError } from './tenantAuth.js';

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inputs = new Set(['site','id','revision','action','note','category','priority','title','dueOn','media','base64']);
const media = new Set(['image/jpeg','image/png','application/pdf']);
const invalid = (): never => { throw new TenantAccessError(400,'HANDOFF_INPUT','현장, 기록과 첨부 내용을 확인하세요.'); };
function objectBody(value: unknown): Record<string, unknown> {
    const raw = typeof value === 'string' ? value : JSON.stringify(value);
    if (!raw || Buffer.byteLength(raw) > 2_900_000) throw new TenantAccessError(413,'HANDOFF_SIZE','원본 파일은 2MB 이하여야 합니다.');
    let parsed;
    try { parsed=JSON.parse(raw); } catch { return invalid(); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).some(key=>!inputs.has(key))) invalid();
    return parsed;
}
const key = (value: unknown): string => typeof value==='string'&&id.test(value) ? value : invalid();
const text = (value:unknown,max:number):string => typeof value==='string'&&value.trim().length>=2&&value.length<=max ? value.trim() : invalid();
const rev = (value:unknown): number => typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<2147483647 ? value : invalid();

export default async function tenantRoleHandoff(req:any,res:any) {
    if (process.env.PSI_ROLE_HANDOFF_ENABLED !== 'true') return res.status(503).json({ok:false,code:'HANDOFF_NOT_READY',message:'역할별 업무함이 아직 열리지 않았습니다. 운영 관리자에게 문의해 주세요.'});
    if (req.method!=='GET'&&req.method!=='POST') {
        res.setHeader('Allow','GET, POST');
        return res.status(405).json({ok:false,code:'METHOD_NOT_ALLOWED'});
    }
    try {
        const c=await requireTenantContext(req);
        let rpc;
        if (req.method==='GET') {
            if (Object.keys(req.query||{}).some(x=>!['resource','site','id','revision'].includes(x))) return invalid();
            const site=req.query?.site===undefined?null:key(req.query.site);
            const row=req.query?.id===undefined?null:key(req.query.id);
            const revision=req.query?.revision;
            if (revision!==undefined && (typeof revision!=='string'||!/^\d{1,10}$/.test(revision)||!site||!row)) return invalid();
            rpc=await c.client.rpc('psi_role_handoff_read',{p_tenant:c.tenantId,p_site:site,p_case:row,p_revision:revision===undefined?null:rev(Number(revision))});
        } else {
            const b=objectBody(req.body);
            const action=text(b.action,24);
            if (!['submit','return','resubmit','confirm','submit_recheck','confirm_recheck','report'].includes(action)) invalid();
            const withFile=['submit','resubmit','submit_recheck'].includes(action);
            if (!withFile && (b.media!==undefined||b.base64!==undefined)) invalid();
            if (withFile && (typeof b.base64!=='string'||b.base64.length>2796204||typeof b.media!=='string'||!media.has(b.media))) invalid();
            if (action!=='submit' && ['title','dueOn','category','priority'].some(k=>b[k]!==undefined)) invalid();
            if (action==='submit' && (typeof b.dueOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.dueOn))) invalid();
            rpc=await c.client.rpc('psi_role_handoff_write',{p_tenant:c.tenantId,p_site:key(b.site),p_case:key(b.id),p_expected:rev(b.revision),p_action:action,p_note:text(b.note,1500),p_category:action==='submit'?text(b.category,20):null,p_priority:action==='submit'?text(b.priority,20):null,p_title:action==='submit'?text(b.title,160):null,p_due:action==='submit'?b.dueOn:null,p_media:withFile?b.media:null,p_original:withFile?b.base64:null});
        }
        if(rpc.error){
            const status=rpc.error.code;
            if(status==='42501')throw new TenantAccessError(403,'HANDOFF_FORBIDDEN','이 현장 또는 업무에 접근할 수 없습니다.');
            if(['23505','23514','40001'].includes(status))throw new TenantAccessError(409,'HANDOFF_CONFLICT','기록 상태가 바뀌었거나 처리 조건이 맞지 않습니다. 새로고침하고 다시 확인하세요.');
            if(['22023','22007','22008','23502'].includes(status))return invalid();
            throw new TenantAccessError(503,'HANDOFF_UNAVAILABLE','증빙 저장소를 확인할 수 없습니다.');
        }
        if(!rpc.data||typeof rpc.data!=='object')throw new TenantAccessError(404,'HANDOFF_NOT_FOUND','해당 자료를 찾을 수 없습니다.');
        return res.status(200).json({ok:true,result:rpc.data});
    }catch(error){return sendTenantError(res,error);}
}
