import {describe,it,expect} from 'vitest';
import {assignmentKey,availableWorkspaceRoles,parseWorkspaceAssignments,resolveWorkspaceRole,selectWorkspaceSite,workspaceSites} from '../utils/scopedWorkspaceNavigation';
const id=(n:number)=>'ee200000-0000-4000-8000-'+String(n).padStart(12,'0');
const field={tenant_id:id(1),tenant_name:'Synthetic A',site_id:id(2),site_name:'Field site',work_role:'field'};
const hq={tenant_id:id(1),tenant_name:'Synthetic A',site_id:id(3),site_name:'HQ site',work_role:'hq'};
const executive={tenant_id:id(4),tenant_name:'Synthetic B',site_id:id(5),site_name:'Executive site',work_role:'executive'};
describe('authenticated workspace presentation',()=>{
 it('selects only a server-granted role; no role escalation through a local preset',()=>{
  const rows=parseWorkspaceAssignments([field]);
  expect(availableWorkspaceRoles(rows)).toEqual(['field']);
  expect(resolveWorkspaceRole(rows,'creator')).toBe('field');
  expect(resolveWorkspaceRole(rows,'hq')).toBe('field');
  expect(workspaceSites(rows,'hq')).toEqual([]);
  expect(resolveWorkspaceRole([], 'field')).toBe('');
 });
 it('requires explicit selection for multiple roles and prevents cross-role site selection',()=>{
  const rows=parseWorkspaceAssignments([field,hq,executive]);
  expect(resolveWorkspaceRole(rows,'')).toBe('');
  expect(resolveWorkspaceRole(rows,'creator')).toBe('');
  expect(resolveWorkspaceRole(rows,'executive')).toBe('executive');
  expect(selectWorkspaceSite(rows,'executive',assignmentKey(hq))).toBeUndefined();
  expect(selectWorkspaceSite(rows,'executive',assignmentKey(executive))).toEqual(executive);
  expect(workspaceSites(rows,'hq')).toEqual([hq]);
 });
 it('rejects malformed, duplicate and unrecognized directory entries, projecting only intended fields',()=>{
  expect(()=>parseWorkspaceAssignments([{...field,work_role:'creator'}])).toThrow();
  expect(()=>parseWorkspaceAssignments([field,{...field,work_role:'hq'}])).toThrow();
  expect(()=>parseWorkspaceAssignments([{...field,site_id:'other'}])).toThrow();
  expect(parseWorkspaceAssignments([{...hq,internal:'hidden'}])).toEqual([hq]);
 });
});