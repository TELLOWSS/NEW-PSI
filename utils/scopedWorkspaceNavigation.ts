// UI presentation is derived only from the authenticated directory, never a local role preset.
export const WORKSPACE_ROLES=['field','hq','executive'] as const;
export type WorkspaceRole=typeof WORKSPACE_ROLES[number];
export type WorkspaceAssignment={tenant_id:string;tenant_name:string;site_id:string;site_name:string;work_role:WorkspaceRole};
export const WORKSPACE_LABELS:Record<WorkspaceRole,string>={field:'현장관리자',hq:'본사 안전보건실',executive:'경영진'};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const assignmentKey=(a:Pick<WorkspaceAssignment,'tenant_id'|'site_id'>)=>a.tenant_id+':'+a.site_id;
export function parseWorkspaceAssignments(value:unknown):WorkspaceAssignment[]{
 if(!Array.isArray(value)||value.length>200)throw new Error('배정 현장 목록을 확인할 수 없습니다.');
 const seen=new Set<string>();
 return value.map(a=>{
  if(!a||typeof a.tenant_id!=='string'||!uuid.test(a.tenant_id)||typeof a.site_id!=='string'||!uuid.test(a.site_id)||typeof a.tenant_name!=='string'||!a.tenant_name.trim()||typeof a.site_name!=='string'||!a.site_name.trim()||!WORKSPACE_ROLES.includes(a.work_role))throw new Error('배정 현장 및 역할을 확인할 수 없습니다.');
  const row:WorkspaceAssignment={tenant_id:a.tenant_id.toLowerCase(),tenant_name:a.tenant_name,site_id:a.site_id.toLowerCase(),site_name:a.site_name,work_role:a.work_role};
  const key=assignmentKey(row);if(seen.has(key))throw new Error('중복 현장 권한을 확인하세요.');seen.add(key);return row;
 });
}
export function availableWorkspaceRoles(rows:WorkspaceAssignment[]):WorkspaceRole[]{
 return WORKSPACE_ROLES.filter(role=>rows.some(row=>row.work_role===role));
}
export function resolveWorkspaceRole(rows:WorkspaceAssignment[],requested:string):WorkspaceRole|''{
 const roles=availableWorkspaceRoles(rows);
 return roles.includes(requested as WorkspaceRole)?requested as WorkspaceRole:roles.length===1?roles[0]:'';
}
export function workspaceSites(rows:WorkspaceAssignment[],role:WorkspaceRole|''):WorkspaceAssignment[]{
 return role?rows.filter(row=>row.work_role===role):[];
}
export function selectWorkspaceSite(rows:WorkspaceAssignment[],role:WorkspaceRole|'',key:string):WorkspaceAssignment|undefined{
 return workspaceSites(rows,role).find(row=>assignmentKey(row)===key);
}
