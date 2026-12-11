import React from 'react';
import {measurementReadiness,PSI_MEASUREMENT_DEFINITION,type ReviewState} from '../utils/psiMeasurementReadiness';
export default function PsiMeasurementReadiness({review}:{review:ReviewState|null}){
 const rows=measurementReadiness(review);
 return <section className="space-y-2 rounded-lg border p-3" data-testid="psi-measurement-readiness">
  <h3 className="font-bold">PSI 6대 안전지능 · 산정 준비상태</h3>
  <p className="text-xs">증거 준비 여부만 표시합니다. N/A는 0점이 아니며 안전 수준 또는 현장 순위를 나타내지 않습니다.</p>
  <div className="grid gap-2 md:grid-cols-2">{rows.map(r=><details key={r.id} className="min-w-0 rounded border p-2" data-testid={'psi-evidence-'+r.id}>
   <summary className="min-h-11 cursor-pointer py-2"><span className="font-bold text-sm">{r.name}</span><span className="ml-2 text-xs">N/A</span><span className="block break-words text-xs">{r.display}</span></summary>
   <div className="space-y-1 break-words text-xs"><p>필요 증거: {r.evidence}</p><p>분모 기준: {r.denominator}</p><p>{r.warning}</p></div>
  </details>)}</div>
  <p className="text-xs">측정 정의: {PSI_MEASUREMENT_DEFINITION} · 개발 후보 · 전사 총점 미산정</p>
 </section>;
}
