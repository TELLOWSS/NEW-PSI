import '../styles.css';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import CreatorControlAccess from '../components/CreatorControlAccess';
import TenantEquipmentCommandPanel from '../components/TenantEquipmentCommandPanel';
import TenantEquipmentReceiptPanel from '../components/TenantEquipmentReceiptPanel';
import TenantSiteAdminPanel from '../components/TenantSiteAdminPanel';
import TenantWorkersPanel from '../components/TenantWorkersPanel';
import TenantTrainingDraftsPanel from '../components/TenantTrainingDraftsPanel';
import TenantRoleHandoffPanel from '../components/TenantRoleHandoffPanel';
import TenantSafetyActionsPanel from '../components/TenantSafetyActionsPanel';
import { requestTenantWorkspace, TenantWorkspaceRequestError } from '../utils/tenantWorkspaceRequest';

type Membership = { tenant_id: string; role: string; psi_tenants: { name: string } | null };
const roleNames: Record<string, string> = { owner: '기업 책임자', admin: '관리자', reviewer: '검토자', viewer: '조회자' };

export default function TenantAccess() {
    return new URLSearchParams(window.location.search).get('workspace') === 'creator' ? <CreatorControlAccess/> : <TenantAccessWorkspace/>;
}
function TenantAccessWorkspace() {
    const handoffOnly = new URLSearchParams(window.location.search).get('workspace') === 'handoff';
    const siteAdminOnly = new URLSearchParams(window.location.search).get('workspace') === 'site-admin';
    const scopedOnly = new URLSearchParams(window.location.search).get('workspace') === 'scoped';
    const [scopedSites,setScopedSites]=useState<{tenant_id:string;tenant_name:string;site_id:string;site_name:string;work_role:string}[]>([]);
    const [scopedSelection,setScopedSelection]=useState('');
    const [scopedUserId,setScopedUserId]=useState('');
    const inviteOnly = new URLSearchParams(window.location.search).get('workspace') === 'invite';
    const [inviteToken, setInviteToken] = useState('');
    const [inviteAccepted, setInviteAccepted] = useState(false);
    const clientRef = useRef<SupabaseClient | null>(null);
    const generation = useRef(0);
    const exitGuard = useRef<(() => boolean) | null>(null);
    const registerExitGuard = useCallback((guard: () => boolean) => {
        exitGuard.current = guard;
        return () => { if (exitGuard.current === guard) exitGuard.current = null; };
    }, []);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [memberships, setMemberships] = useState<Membership[]>([]);
    const [signedIn, setSignedIn] = useState(false);
    const [selected, setSelected] = useState<{ name: string; role: string; tenantId: string; userId: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const url = import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (!url || !key) { setError('기업 계정 서비스가 아직 준비되지 않았습니다. 운영 관리자에게 문의해 주세요.'); return; }
        // Separate in-memory session; no legacy browser records or shared administrator state.
        const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false } });
        clientRef.current = client;
        setReady(true);
        return () => {
            generation.current += 1;
            client.auth.stopAutoRefresh();
            clientRef.current = null;
        };
    }, []);

    const getAccessToken = async () => {
        const client = clientRef.current;
        if (!client) return null;
        const { data } = await client.auth.getSession();
        return data.session?.access_token || null;
    };
    const requestAccess = (tenantId?: string) => requestTenantWorkspace(getAccessToken, () => generation.current, tenantId);

    const loseAccess = (cause: TenantWorkspaceRequestError) => {
        generation.current += 1; setSelected(null); setError(cause.message); setBusy(false);
        if (cause.status === 401) {
            setMemberships([]); setSignedIn(false); setPassword(''); setScopedUserId('');
            void clientRef.current?.auth.signOut({ scope: 'local' }).catch(() => undefined);
        }
    };

    const signOut = async () => {
        if ((handoffOnly || scopedOnly) && exitGuard.current && !exitGuard.current()) return;
        generation.current += 1;
        setMemberships([]); setSelected(null); setPassword(''); setSignedIn(false); setError(''); setBusy(false); setInviteToken(''); setInviteAccepted(false); setScopedSites([]); setScopedSelection(''); setScopedUserId('');
        await clientRef.current?.auth.signOut({ scope: 'local' }).catch(() => undefined);
    };

    const signIn = async (event: React.FormEvent) => {
        event.preventDefault();
        if (busy) return;
        const ticket = ++generation.current;
        setBusy(true); setError(''); setSelected(null); setMemberships([]);
        try {
            const client = clientRef.current;
            if (!client) throw new Error('기업 계정 서비스를 사용할 수 없습니다.');
            const { data: loginData, error: loginError } = await client.auth.signInWithPassword({ email: email.trim(), password });
            setPassword('');
            if (loginError) throw new Error('로그인 정보를 확인해 주세요.');
            if (generation.current !== ticket) return;
            if(scopedOnly){
                const data=await requestTenantWorkspace(getAccessToken,()=>generation.current,undefined,{resource:'scoped-directory'});
                if(generation.current!==ticket)return;
                if(!loginData.user?.id)throw new Error('계정 식별자를 확인할 수 없습니다.');
                setScopedUserId(loginData.user.id);
                const rows=data.result.assignments;
                setScopedSites(rows);setScopedSelection(rows.length===1?rows[0].tenant_id+':'+rows[0].site_id:'');setSignedIn(true);
                return;
            }
            const data = await requestAccess();
            if (generation.current !== ticket) return;
            setMemberships(data.memberships); setSignedIn(true);
        } catch (cause) {
            if (generation.current === ticket) {
                await clientRef.current?.auth.signOut({ scope: 'local' }).catch(() => undefined);
                setPassword(''); setSignedIn(false); setError(cause instanceof Error ? cause.message : '로그인할 수 없습니다.');
            }
        } finally { if (generation.current === ticket) setBusy(false); }
    };

    const refreshScoped = async () => {
        if(busy || (exitGuard.current && !exitGuard.current()))return;
        const ticket=++generation.current;setBusy(true);setError('');setScopedSites([]);setScopedSelection('');
        try{const data=await requestTenantWorkspace(getAccessToken,()=>generation.current,undefined,{resource:'scoped-directory'});if(generation.current===ticket){setScopedSites(data.result.assignments);if(data.result.assignments.length===1){const row=data.result.assignments[0];setScopedSelection(row.tenant_id+':'+row.site_id);}}}
        catch(e){if(generation.current===ticket){if(e instanceof TenantWorkspaceRequestError&&e.status===401)loseAccess(e);else setError(e instanceof Error?e.message:'현장 소속을 확인할 수 없습니다.');}}
        finally{if(generation.current===ticket)setBusy(false);}
    };
    const acceptInvite = async (event: React.FormEvent) => {
        event.preventDefault(); if (busy || inviteAccepted || !signedIn) return;
        const ticket = generation.current; setBusy(true); setError('');
        try {
            await requestTenantWorkspace(getAccessToken, () => generation.current, undefined, {resource:'account-invite-accept',method:'POST',body:{token:inviteToken.trim()}});
            if (generation.current === ticket) {setInviteToken('');setInviteAccepted(true);}
        } catch (cause) {
            if (generation.current === ticket) {if (cause instanceof TenantWorkspaceRequestError && cause.status===401) loseAccess(cause);else setError(cause instanceof Error?cause.message:'초대 수락을 확인하지 못했습니다.');}
        } finally {if(generation.current===ticket)setBusy(false);}
    };

    const selectTenant = async (membership: Membership) => {
        if (handoffOnly && (selected?.tenantId === membership.tenant_id || (exitGuard.current && !exitGuard.current()))) return;
        const ticket = ++generation.current;
        setBusy(true); setSelected(null); setError('');
        try {
            const data = await requestAccess(membership.tenant_id);
            if (generation.current === ticket) setSelected({ name: membership.psi_tenants?.name || '등록된 기업', role: data.role, tenantId: data.tenantId, userId: data.userId });
        } catch (cause) {
            if (generation.current === ticket) setError(cause instanceof Error ? cause.message : '기업 소속을 확인할 수 없습니다.');
        } finally { if (generation.current === ticket) setBusy(false); }
    };

    const scopedSite=scopedSites.find(row=>row.tenant_id+':'+row.site_id===scopedSelection);
    const scopedAccessLost=(cause:TenantWorkspaceRequestError)=>{setScopedSites([]);setScopedSelection('');loseAccess(cause);};
    const scopedToken=async()=>{const client=clientRef.current;if(!client)return null;const {data}=await client.auth.getSession();return data.session?.user.id===scopedUserId?data.session.access_token:null;};
    const openScopedSite=(key:string)=>{if(!scopedSites.some(row=>row.tenant_id+':'+row.site_id===key))return;if(scopedSelection!==key){if(exitGuard.current&&!exitGuard.current())return;generation.current+=1;setScopedSelection(key);}window.requestAnimationFrame(()=>document.getElementById('scoped-equipment-workspace')?.scrollIntoView({block:'start',behavior:'smooth'}));};
    return <main className="min-h-screen bg-slate-100 px-4 py-12 text-slate-900">
        <section className={`mx-auto ${selected || (scopedOnly&&signedIn&&scopedSites.some(s=>s.work_role!=='field')) ? 'max-w-4xl' : 'max-w-lg'} rounded-2xl bg-white p-6 shadow-sm sm:p-8`} aria-labelledby="tenant-access-title">
            <p className="text-sm font-bold text-indigo-700">PSI</p>
            <h1 id="tenant-access-title" className="mt-2 text-2xl font-bold">{scopedOnly ? 'PSI 현장 전용 업무환경' : inviteOnly ? '개인계정 초대 수락' : siteAdminOnly ? '본사 현장·계정 관리' : handoffOnly ? '역할별 증빙 업무함' : '기업 계정 확인'}</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">{scopedOnly ? '개인 계정의 승인된 기업·현장·역할만 서버에서 확인합니다. 장비점검 서버 업무함은 별도 시험 기능입니다.' : inviteOnly ? '이메일 인증을 완료한 개인 계정으로 로그인한 뒤 본사에서 받은 초대 코드를 입력하세요. 신규 인증 계정 생성은 운영 관리자에게 문의하세요.' : handoffOnly ? '개인 기업 계정으로 로그인하면 배정된 현장과 역할의 증빙만 볼 수 있습니다.' : '개인 계정으로 로그인하여 소속 기업과 이용 권한을 확인하세요.'}</p>
            {!signedIn ? <form onSubmit={signIn} className="mt-6 space-y-4">
                <label className="block text-sm font-semibold">이메일
                    <input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} disabled={busy} className="mt-2 block w-full rounded-lg border border-slate-300 p-3" />
                </label>
                <label className="block text-sm font-semibold">비밀번호
                    <input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} disabled={busy} className="mt-2 block w-full rounded-lg border border-slate-300 p-3" />
                </label>
                <button disabled={busy || !ready} className="w-full rounded-lg bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">{busy ? '확인 중…' : '로그인'}</button>
                <p className="text-xs leading-5 text-slate-500">계정 발급과 비밀번호 재설정은 운영 관리자에게 문의해 주세요. 이 화면을 새로 열면 다시 로그인해야 합니다.</p>
            </form> : scopedOnly ? <div className="mt-6 space-y-3">
                {scopedSites.some(s=>s.work_role==='hq'||s.work_role==='executive')&&<TenantEquipmentCommandPanel key={scopedUserId} request={options=>requestTenantWorkspace(scopedToken,()=>generation.current,undefined,options)} onAccessLost={scopedAccessLost} onOpenSite={openScopedSite}/>}
                <h2 className="font-bold">배정 현장 및 역할</h2>
                <p className="text-sm text-slate-600">{scopedSites.length===0?'활성 배정이 없습니다. 본사 담당자에게 확인하세요.':'배정 현장을 선택해 서버 업무함을 확인하세요.'}</p>
                {scopedSites.map(row=>{const key=row.tenant_id+':'+row.site_id;const role:Record<string,string>={field:'현장관리자',hq:'본사',executive:'경영진'};return <button type="button" key={key} onClick={()=>openScopedSite(key)} aria-pressed={scopedSelection===key} disabled={busy} className="flex min-h-11 w-full flex-col rounded-lg border p-3 text-left"><b>{row.site_name}</b><span className="text-xs">{row.tenant_name} · {role[row.work_role]||'권한 확인 필요'}{scopedSelection===key?' · 선택됨':''}</span></button>;})}
                {scopedSite&&<div id="scoped-equipment-workspace"><TenantEquipmentReceiptPanel key={scopedSelection} siteId={scopedSite.site_id} tenantId={scopedSite.tenant_id} userId={scopedUserId} workRole={scopedSite.work_role} transferOriginal={async(operation,path,blob)=>{
                    const client=clientRef.current,ticket=generation.current;
                    if(!client||!path.startsWith(scopedSite.tenant_id.toLowerCase()+'/'+scopedSite.site_id.toLowerCase()+'/'))throw new Error('현장 저장 경로 확인 필요');
                    const {data}=await client.auth.getSession();
                    if(generation.current!==ticket||data.session?.user.id!==scopedUserId)throw new Error('계정 또는 현장이 변경되었습니다.');
                    const bucket=client.storage.from('psi-enterprise-equipment-originals');
                    if(operation==='upload'){
                        if(!blob||blob.size<=2097152||blob.size>20971520)throw new Error('원본 크기 확인 필요');
                        const result=await bucket.upload(path,blob,{contentType:blob.type,upsert:false,cacheControl:'0'});
                        if(result.error||generation.current!==ticket)throw new Error('원본 업로드 미확인');
                        return null;
                    }
                    const result=await bucket.download(path);
                    if(result.error||generation.current!==ticket||!result.data)throw new Error('원본 다운로드 미확인');
                    return result.data;
                }} request={options=>requestTenantWorkspace(scopedToken,()=>generation.current,scopedSite.tenant_id,options)} onAccessLost={scopedAccessLost} registerExitGuard={registerExitGuard}/></div>}
                <button type="button" disabled={busy} onClick={()=>void refreshScoped()} className="min-h-11 rounded border px-3">현재 권한 다시 확인</button>
                <button onClick={()=>void signOut()} className="ml-3 min-h-11 text-sm underline">로그아웃</button>
            </div> : inviteOnly ? <div className="mt-6 space-y-3">
                {inviteAccepted ? <p role="status" className="rounded-lg bg-emerald-50 p-4 text-sm font-bold text-emerald-900">이메일 확인 및 초대 수락 완료. 현장 접근권 승인 대기 상태입니다. 아직 현장 자료에 접근할 수 없습니다.</p> : <form onSubmit={acceptInvite} className="space-y-3">
                    <label className="block text-sm font-semibold">일회용 초대 코드<input type="password" autoComplete="off" required maxLength={43} value={inviteToken} onChange={e=>setInviteToken(e.target.value)} className="mt-2 min-h-11 w-full rounded-lg border p-3" /></label>
                    <button disabled={busy || inviteToken.trim().length!==43} className="min-h-11 w-full rounded-lg bg-indigo-700 p-3 font-bold text-white disabled:opacity-50">초대 수락</button>
                </form>}
                <button onClick={()=>void signOut()} disabled={busy} className="min-h-11 text-sm underline">로그아웃</button>
            </div> : <div className="mt-6 space-y-3">
                <h2 className="font-bold">소속 기업</h2>
                {memberships.length === 0 && <p className="text-sm text-slate-600">이용 가능한 기업이 없습니다. 운영 관리자에게 소속 등록을 요청해 주세요.</p>}
                {memberships.map(membership => <button key={membership.tenant_id} disabled={busy} onClick={() => void selectTenant(membership)} className="flex w-full items-center justify-between gap-4 rounded-lg border border-slate-300 p-4 text-left hover:bg-slate-50 disabled:opacity-50">
                    <span className="break-words font-semibold">{membership.psi_tenants?.name || '등록된 기업'}</span>
                    <span className="shrink-0 text-xs text-slate-600">{roleNames[membership.role] || '권한 확인 필요'}</span>
                </button>)}
                <button onClick={() => void signOut()} className="rounded-lg px-2 py-3 text-sm font-semibold text-slate-600 underline">로그아웃</button>
            </div>}
            {selected && <div role="status" className="mt-6 rounded-lg bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
                <p className="font-bold">{selected.name} · {roleNames[selected.role]}</p>
                <p>{handoffOnly ? '업무함은 기업 계정에 실제로 배정된 역할과 현장만 표시합니다.' : '현재 기업의 조치 기록·근로자 명단·교육 초안을 확인합니다.'} {handoffOnly ? '작성 중 기업을 바꾸거나 로그아웃하면 먼저 확인합니다. 나가기로 선택하면 열린 기록과 입력이 지워집니다.' : '기업을 바꾸거나 로그아웃하면 열린 기록과 입력 내용이 지워집니다.'}</p>
            </div>}
            {selected && siteAdminOnly && (['owner','admin'].includes(selected.role) ? <TenantSiteAdminPanel key={`${selected.userId}:${selected.tenantId}`} request={options => requestTenantWorkspace(getAccessToken, () => generation.current, selected.tenantId, options)} onAccessLost={loseAccess} /> : <p role="alert" className="mt-4 text-sm text-red-700">본사 관리권한이 필요한 화면입니다.</p>)}
            {selected && handoffOnly && <TenantRoleHandoffPanel key={`${selected.userId}:${selected.tenantId}`} companyRole={selected.role} registerExitGuard={registerExitGuard}
                request={options => requestTenantWorkspace(getAccessToken, () => generation.current, selected.tenantId, options)} onAccessLost={loseAccess} />}
            {selected && !handoffOnly && !siteAdminOnly && <TenantSafetyActionsPanel key={`${selected.userId}:${selected.tenantId}`} role={selected.role}
                request={options => requestTenantWorkspace(getAccessToken, () => generation.current, selected.tenantId, options)} onAccessLost={loseAccess} />}
            {selected && !handoffOnly && !siteAdminOnly && <TenantWorkersPanel key={`${selected.userId}:${selected.tenantId}`} role={selected.role}
                request={options => requestTenantWorkspace(getAccessToken, () => generation.current, selected.tenantId, options)} onAccessLost={loseAccess} />}
            {selected && !handoffOnly && !siteAdminOnly && <TenantTrainingDraftsPanel key={`${selected.userId}:${selected.tenantId}`} role={selected.role}
                request={options => requestTenantWorkspace(getAccessToken, () => generation.current, selected.tenantId, options)} onAccessLost={loseAccess} />}
            {error && <p role="alert" className="mt-4 text-sm leading-6 text-red-700">{error}</p>}
        </section>
    </main>;
}
