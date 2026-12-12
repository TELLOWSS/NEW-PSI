import {readFile} from 'node:fs/promises';
import {describe,expect,it} from 'vitest';
// Until the existing public preview and isolated assessment candidate can be
// safely refactored together, fail closed on drift in the shared evidence body.
function extract(sql:string,name:string){
 const prefix='create function psi_enterprise_private.'+name+'(';
 const start=sql.indexOf(prefix),end=sql.indexOf('\nrevoke all on function psi_enterprise_private.'+name,start);
 expect(start).toBeGreaterThanOrEqual(0);expect(end).toBeGreaterThan(start);
 expect(sql.split(prefix)).toHaveLength(2);
 return sql.slice(start,end);
}
describe('preview / assessment candidate evidence parity',()=>{
 it('permits only the explicit time window, private signature, and disabled result-state differences',async()=>{
  const [p,a]=await Promise.all([
   readFile('supabase/proposals/psi_enterprise_education_quiz_pilot.sql','utf8'),
   readFile('supabase/proposals/psi_enterprise_scenario_assessment_access_design.sql','utf8')
  ]);
  let expected=extract(p,'scenario_worker_access_candidate');
  const replace=(before:string,after:string)=>{
   expect(expected.split(before)).toHaveLength(2);
   expected=expected.replace(before,after);
  };
  replace('scenario_worker_access_candidate(p_release uuid,p_worker uuid,p_candidate uuid,p_language text default null)','scenario_assessment_candidate_at(p_release uuid,p_worker uuid,p_candidate uuid,p_language text,p_at timestamptz)');
  replace('language plpgsql security definer','language plpgsql security invoker');
  replace(' -- This pilot deliberately exposes selection only BEFORE the proposed assessment window.',' -- Internal design-only check of the separate assessment interval [start,end).');
  replace('starts_at<=clock_timestamp()','p_at is null or not isfinite(p_at) or p_at<starts_at or p_at>=ends_at');
  replace(' checked:=clock_timestamp();\n if checked>=starts_at then return unavailable;end if;',' checked:=p_at;\n if checked<starts_at or checked>=ends_at then return unavailable;end if;');
  replace("'state','selection_only'","'state','design_only'");
  expect(extract(a,'scenario_assessment_candidate_at')).toBe(expected);
  expect(a).toContain('revoke all on function psi_enterprise_private.scenario_assessment_candidate_at(uuid,uuid,uuid,text,timestamptz) from public,anon,authenticated,service_role;');
 });
});
