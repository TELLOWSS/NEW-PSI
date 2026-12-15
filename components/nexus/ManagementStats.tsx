import React, { useMemo, useState } from 'react';
import { managementCategories, managementStats, type Category } from '../../utils/nexusManagementStats';
import './FieldOperations.css';

const pct = (v:number|null) => v===null ? '자료 없음' : Number(v.toFixed(1))+'%';
const change = (v:number|null) => v===null ? '비교 자료 없음' :
  Math.abs(v)<.05 ? '변동 없음' : (v>0?'＋':'−')+Math.abs(v).toFixed(1)+'%p';

export function ManagementStats({scope,sites,asOf}:{
  scope:Parameters<typeof managementStats>[0]; sites:Parameters<typeof managementStats>[1]; asOf:string;
}) {
  const [category,pick] = useState<Category>('actions');
  const [days,period] = useState<0|30|90>(30);
  const available=sites.filter(s=>!scope.effectiveSiteId||s.siteId===scope.effectiveSiteId);
  const [demo,chooseDemo]=useState(false);
  const mixed=available.some(s=>s.isDefaultSeed)&&available.some(s=>!s.isDefaultSeed);
  const example=mixed?demo:!!available[0]?.isDefaultSeed;
  const stats=useMemo(()=>managementStats(scope,sites.filter(s=>!!s.isDefaultSeed===example),category,days,asOf),
    [scope,sites,example,category,days,asOf]);
  const [,num,den,unit]=managementCategories[category];
  return <section className="psi-compare" aria-label="안전관리 우위 통계">
    <div className="psi-compare-head">
      <h2>현장별 안전관리 비교</h2>
      {mixed&&<select aria-label="현장 구분" value={String(example)} onChange={e=>chooseDemo(e.target.value==='true')}>
        <option value="false">등록 현장</option><option value="true">예시 현장</option>
      </select>}
      <select aria-label="통계 기간" value={days} onChange={e=>period(Number(e.target.value) as 0|30|90)}>
        <option value={30}>최근 30일</option><option value={90}>최근 90일</option><option value={0}>전체 기간</option>
      </select>
    </div>
    <div className="psi-compare-options" role="group" aria-label="통계 항목">
      {(Object.keys(managementCategories) as Category[]).map(k=>
        <button type="button" key={k} aria-pressed={category===k} onClick={()=>pick(k)}>{managementCategories[k][0]}</button>)}
    </div>
    <div className="psi-compare-total">
      <div><span>{example?'예시 현장':'등록 현장'} · {num} / {den}</span>
        <strong>{pct(stats.rate)}</strong>
        <span>{stats.done} / {stats.total}{unit}　{days>0 && change(stats.delta)}</span>
      </div>
      <p>{asOf} 기준 · 기간 내 등록한 기록의 현재 처리율입니다.
        {days>0 && ' 직전 같은 기간에 등록한 기록과 비교합니다.'} 처리율이 높은 순이며 표본 수와 함께 살펴보세요.</p>
    </div>
    <div key={[category,days,example,scope.effectiveSiteId].join('/')}>
      {stats.rows.map(row=><details key={row.id}>
        <summary><span>{row.name}</span><span className="psi-compare-track"><i style={{width:(row.rate??0)+'%'}}/></span>
          <span>{row.done} / {row.total}{unit}</span><b>{pct(row.rate)}</b></summary>
        {days>0 && <p>직전 기간 {row.previousDone} / {row.previous}{unit} · {pct(row.previousRate)}　{change(row.delta)}</p>}
        {row.parts.map(p=><div key={p.name} className="psi-compare-part">
          <span>{p.name}</span><span>{p.done} / {p.total}{unit} · {pct(p.rate)}</span>
          {days>0 && <small>{change(p.delta)}</small>}
        </div>)}
        {!row.parts.length && <p>이 기간에 연결된 기록이 없습니다.</p>}
      </details>)}
    </div>
    <p>현장 이름을 누르면 {category==='photos'?'장비':'공정'}별 내역이 열립니다.
      {category==='training' && ' 교육은 원래 조치의 현장이 확인된 캠페인만 포함하며 중복 참여를 포함한 연인원입니다.'}
      {stats.excluded>0 && ' 선택 범위 밖이거나 연결 정보·수량이 불명확한 기록 '+stats.excluded+'건은 제외했습니다.'}</p>
  </section>;
}
