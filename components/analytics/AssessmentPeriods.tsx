import React, { useState } from 'react';
import {compute,metrics as paperMetrics,type Evidence} from '../../utils/psiEvidence';
import {
    type Plan,
    type assessmentScope,
    compareTwoRoundsCrossForm,
    composition,
    distinct,
    initialPlan,
    indicators, sessionKey,
} from '../../utils/assessmentRounds';
import { formName, type reviewIndex } from '../../utils/statisticsReview';
import { compareWindow } from '../../utils/statisticsOverview';
import './AssessmentPeriods.css';

type Props = {
    ready: Evidence[];
    plan: Plan;
    change: (value: Plan) => void;
    scope: ReturnType<typeof assessmentScope>;
    review: ReturnType<typeof reviewIndex>;
    view: (period: string) => void;
};
function LinkDates({ ready, plan, change }: Pick<Props, 'plan' | 'change' | 'ready'>) {
    const sites = distinct(ready.map((r) => r.site));
    const site = plan.site || (sites.length === 1 ? sites[0] : '');
    const days = distinct(ready.filter((r) => r.site === site && r.day !== '미확인').map((r) => r.day));
    const here = plan.links.filter((x) => x.site === site);
    const candidates = days.filter((d, i) => i > 0 && !here.some((x) => x.from === d || x.to === d));
    const [source, pick] = useState('');
    const from = candidates.includes(source) ? source : candidates.at(-1);
    const choices = days.filter((d) => from && d < from && !here.some((x) => x.from === d));
    const [target, choose] = useState('');
    const to = choices.includes(target) ? target : choices.at(-1);
    const [reason, why] = useState('강설·기상');
    return (
        <details className="ap-link">
            <summary>보충 작성일 연결 · {plan.links.length}건</summary>
            <p>
                같은 달의 보충분은 자동 합산합니다. 다음 달로 넘어간 보충분은 본작성일에 연결하세요. 작성일별로 볼 때도
                연결이 유지됩니다. 한 현장의 해당 날짜 전체에 적용됩니다.
            </p>
            {!site ? (
                <b>먼저 현장을 하나 선택하세요.</b>
            ) : !from || !to ? (
                <b>연결할 작성일이 더 없습니다.</b>
            ) : (
                <div className="ap-pick">
                    <label>
                        보충 작성일
                        <select
                            value={from}
                            onChange={(e) => {
                                pick(e.target.value);
                                choose('');
                            }}
                        >
                            {candidates.map((d) => (
                                <option key={d}>{d}</option>
                            ))}
                        </select>
                    </label>
                    <label>
                        본작성일
                        <select value={to} onChange={(e) => choose(e.target.value)}>
                            {choices.map((d) => (
                                <option key={d}>{d}</option>
                            ))}
                        </select>
                    </label>
                    <label>
                        사유
                        <select value={reason} onChange={(e) => why(e.target.value)}>
                            {['강설·기상', '공종별 분산', '휴무·교대', '추가 참석', '기타'].map((d) => (
                                <option key={d}>{d}</option>
                            ))}
                        </select>
                    </label>
                    <button
                        type="button"
                        className="ap-go"
                        onClick={() =>
                            change({ ...plan, months: [], links: [...plan.links, { from, to, site, reason }] })
                        }
                    >
                        한 회차로 연결
                    </button>
                </div>
            )}
            {plan.links.map((l) => (
                <div className="ap-tools" key={JSON.stringify([l.site, l.from])}>
                    <span>
                        {l.site} · {l.from} → {l.to} · {l.reason}
                    </span>
                    <button
                        type="button"
                        onClick={() => change({ ...plan, months: [], links: plan.links.filter((x) => x !== l) })}
                    >
                        연결 해제
                    </button>
                </div>
            ))}
            <p>연결을 바꾸면 전체 월로 돌아갑니다. 현재 분석에서만 적용하며 원본은 수정하지 않습니다.</p>
        </details>
    );
}
export default function AssessmentPeriods({ ready, plan, change, review, scope, view }: Props) {
    const { rounds, writing } = review;
    const [axis, setAxis] = useState<'trade' | 'form' | 'language'>('trade');
    const [pairBase, setPairBase] = useState('');
    const [pairTarget, setPairTarget] = useState('');
    const groups = composition(scope.rows, axis);
    const { cal, dayCounts, unknown, duplicate, withheld, reconciled } = scope;
    const selected = plan.months;
    const fields = [
        ['site', '현장'],
        ['form', '양식'],
        ['trade', '공종'],
        ['language', '언어'],
    ] as const;
    const pooled = [...dayCounts.values()].filter((d) => [...d.values()].filter((n) => n > 0).length > 1).length;
    const sessions=new Map<string,Set<string>>();
    const byPeriod=new Map<string,Evidence[]>();
    for(const r of ready){
        const id=sessionKey(r);
        if(!id || (plan.site && plan.site!==r.site))continue;
        if(!sessions.has(id))sessions.set(id,new Set());
        sessions.get(id)!.add(r.day);
    }
    for(const r of scope.rows){
        if(!byPeriod.has(r.day))byPeriod.set(r.day,[]);
        byPeriod.get(r.day)!.push(r);
    }
    const metrics = rounds.map(r=>{
        const w=writing.get(r.day)!;
        const base=indicators(r,w);
        const share=(label:string,n:number,d:number)=>({label,n,d,rate:d?100*n/d:undefined});
        const decided=compute(byPeriod.get(r.day)??[],paperMetrics.find(m=>m.key==='request')!);
        return [base[0],share('체크만',r.checkOnly,r.total),share('직접 작성만',r.wordOnly,r.total),
            share('체크와 작성',r.both,r.total),share('표현 미확인',r.total-r.yes,r.total),...base.slice(1),
            share('건의 확정 / 판정 완료',decided.yes,decided.total)];
    });
    const dates = new Set([...scope.original.values()].map((r) => r.day).filter((d) => d !== '미확인'));
    const comparable = rounds.map((r, i) => i > 0 && !!compareWindow([rounds[i - 1], r])?.comparable);
    const warning = comparable.slice(1).includes(false);
    const missing = selected.filter((m) => !rounds.some((r) => r.day.slice(0, 7) === m));

    const lastThirdIdx = [...rounds].map((r) => r.forms).lastIndexOf('3차');
    const lastLegacyIdx = (() => {
        for (let i = rounds.length - 1; i >= 0; i -= 1) {
            if (rounds[i].forms === '2차' || rounds[i].forms === '1차') return i;
        }
        return -1;
    })();
    const defaultTarget =
        rounds.length >= 2
            ? lastThirdIdx >= 0
                ? rounds[lastThirdIdx].day
                : rounds[rounds.length - 1].day
            : '';
    const defaultBase =
        rounds.length >= 2
            ? lastThirdIdx >= 0 && lastLegacyIdx >= 0 && rounds[lastLegacyIdx].day !== defaultTarget
                ? rounds[lastLegacyIdx].day
                : rounds[Math.max(0, rounds.length - 2)].day
            : '';
    const effectiveBase = rounds.some((r) => r.day === pairBase) ? pairBase : defaultBase;
    const effectiveTarget = rounds.some((r) => r.day === pairTarget) ? pairTarget : defaultTarget;
    const baseRound = rounds.find((r) => r.day === effectiveBase);
    const targetRound = rounds.find((r) => r.day === effectiveTarget);
    const pairResult =
        rounds.length >= 2 && baseRound && targetRound && baseRound.day !== targetRound.day
            ? compareTwoRoundsCrossForm(
                  baseRound,
                  targetRound,
                  writing.get(baseRound.day),
                  writing.get(targetRound.day),
                  byPeriod.get(baseRound.day) ?? [],
                  byPeriod.get(targetRound.day) ?? [],
              )
            : null;
    return (
        <section className="ap" aria-label="월 선택과 회차 설정">
            <div className="ap-hero" role="status">
                <div>
                    <small>
                        {plan.unit === 'month' ? '월 단위 합산' : '작성일 기준'}　/　날짜 확인분{' '}
                        {rounds.reduce((n, r) => n + r.size, 0)}건
                    </small>
                    <h2>
                        작성일 {dates.size}개 · 분석 {rounds.length}회차
                    </h2>
                    <span>
                        {pooled
                            ? pooled + '개 회차에 여러 작성일이 포함됩니다. 회차 안의 날짜끼리는 비교하지 않습니다.'
                            : rounds.length === 1
                              ? '한 회차의 집계만 표시합니다. 비교하려면 다른 회차 자료가 필요합니다.'
                              : '선택한 회차를 시간순으로 비교합니다.'}
                    </span>
                </div>
                <button type="button" onClick={() => change(initialPlan)}>
                    전체 초기화
                </button>
            </div>
            <div className="ap-card">
                <div className="ap-tools">
                    <strong>분석 단위</strong>
                    <div>
                        {(['month', 'day'] as const).map((u) => (
                            <button
                                key={u}
                                type="button"
                                aria-pressed={u === plan.unit}
                                onClick={() => change({ ...plan, unit: u })}
                            >
                                {u === 'month' ? '월별 합산' : '작성일별'}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="ap-months" aria-label="비교할 월">
                    <button
                        type="button"
                        aria-pressed={!selected.length}
                        onClick={() => change({ ...plan, months: [] })}
                    >
                        전체 월
                    </button>
                    {cal.months.map((m) => (
                        <button
                            type="button"
                            key={m}
                            aria-pressed={selected.includes(m)}
                            onClick={() =>
                                change({
                                    ...plan,
                                    months: selected.includes(m) ? selected.filter((v) => v !== m) : [...selected, m],
                                })
                            }
                        >
                            {m}
                        </button>
                    ))}
                </div>
                <small>
                    여러 달을 선택할 수 있습니다. 직전은 선택 범위 안의 이전 회차입니다. 같은 달의 별도 교육은
                    작성일별을 선택하세요.
                </small>
                {sessions.size>1&&!plan.session&&<p>등록된 회차 ID가 {sessions.size}개입니다. 같은 달에 별도 평가가 있었다면 현장과 등록 회차를 선택해 구분하세요.</p>}
                <div className="ap-pick">
                    {(sessions.size>0||plan.session)&&<label>등록된 회차
                        <select aria-label="등록 회차 선택" value={plan.session||''} onChange={e=>change({...plan,session:e.target.value})}>
                            <option value="">전체 · 월별 또는 작성일별</option>
                            {plan.session&&!sessions.has(plan.session)&&<option value={plan.session}>대상 없음</option>}
                            {[...sessions].map(([id,days])=><option key={id} value={id}>{JSON.parse(id).join(' · ')} / {[...days].sort().join(', ')}</option>)}
                        </select>
                    </label>}
                    {fields.map(([k, label]) => (
                        <label key={k}>
                            {label}
                            <select
                                aria-label={'통계 ' + label}
                                value={plan[k]}
                                onChange={(e) => change({ ...plan, [k]: e.target.value, session:k==='site'?'':plan.session })}
                            >
                                <option value="">전체</option>
                                {plan[k]&&!ready.some(r=>r[k]===plan[k])&&<option value={plan[k]}>{plan[k]} · 자료 없음</option>}
                                {distinct(ready.map((r) => r[k])).map((v) => (
                                    <option key={v} value={v}>
                                        {k === 'form' ? formName(v) : v}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ))}
                </div>
                <LinkDates ready={ready} plan={plan} change={change} />
            </div>
            {!!missing.length && (
                <p className="ap-note">
                    {missing.join(', ')}에 해당 조건의 기록이 없어 비교에서 빠졌습니다. 빠진 달은 0으로 계산하지
                    않습니다.
                </p>
            )}
            {rounds.length === 0 ? (
                <p>해당 조건에 작성일이 확인된 기록이 없습니다. 월이나 필터를 다시 선택하세요.</p>
            ) : (
                <>
                    {rounds.length >= 2 && (
                        <div className="ap-card ap-pair" data-psi-cross-form-pair="true">
                            <div className="ap-tools">
                                <strong>원하는 두 달 직접 비교 (1·2차 ↔ 3차 포함)</strong>
                                {pairResult && (
                                    <span className={pairResult.isCrossForm || pairResult.isCrossSite ? 'ap-pair-badge is-warn' : 'ap-pair-badge is-same'}>
                                        {pairResult.isCrossSite
                                            ? '현장·범위 상이 · 참고 비교'
                                            : pairResult.isCrossForm
                                              ? `양식 전환 참고 비교 (${pairResult.baseForm} → ${pairResult.targetForm})`
                                              : `동일 양식 직접 비교 (${pairResult.baseForm})`}
                                    </span>
                                )}
                            </div>
                            <div className="ap-pair-picks">
                                <label>
                                    기준 회차 (과거 월)
                                    <select
                                        aria-label="직접 비교 기준 회차"
                                        value={effectiveBase}
                                        onChange={(e) => setPairBase(e.target.value)}
                                    >
                                        {rounds.map((r) => (
                                            <option key={r.day} value={r.day}>
                                                {r.day} ({r.forms} · {r.size}건)
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <span className="ap-pair-vs" aria-hidden="true">↔</span>
                                <label>
                                    비교 회차 (3차 포함)
                                    <select
                                        aria-label="직접 비교 대상 회차"
                                        value={effectiveTarget}
                                        onChange={(e) => setPairTarget(e.target.value)}
                                    >
                                        {rounds.map((r) => (
                                            <option key={r.day} value={r.day}>
                                                {r.day} ({r.forms} · {r.size}건)
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                            {pairResult ? (
                                <div className="ap-scroll" role="region" tabIndex={0} aria-label="두 회차 직접 비교표">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>비교 항목</th>
                                                <th>
                                                    {pairResult.baseDay}
                                                    <small>{pairResult.baseForm} · 제출 {baseRound?.size ?? 0}건</small>
                                                </th>
                                                <th>
                                                    {pairResult.targetDay}
                                                    <small>{pairResult.targetForm} · 제출 {targetRound?.size ?? 0}건</small>
                                                </th>
                                                <th>증감 (참고 %p)</th>
                                                <th style={{ textAlign: 'left' }}>집계 기준 안내</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {pairResult.metrics.map((m) => (
                                                <tr key={m.key}>
                                                    <th>{m.label}</th>
                                                    <td>
                                                        {m.base.rate === undefined ? (
                                                            '—'
                                                        ) : (
                                                            <>
                                                                <b>{m.base.rate.toFixed(1)}%</b>
                                                                <small>{m.base.n} / {m.base.d}</small>
                                                            </>
                                                        )}
                                                    </td>
                                                    <td>
                                                        {m.target.rate === undefined ? (
                                                            '—'
                                                        ) : (
                                                            <>
                                                                <b>{m.target.rate.toFixed(1)}%</b>
                                                                <small>{m.target.n} / {m.target.d}</small>
                                                            </>
                                                        )}
                                                    </td>
                                                    <td>
                                                        {m.delta === undefined ? (
                                                            '—'
                                                        ) : (
                                                            <b className={m.delta > 0 ? 'ap-pair-up' : m.delta < 0 ? 'ap-pair-down' : ''}>
                                                                {m.delta > 0 ? '+' : ''}
                                                                {m.delta.toFixed(1)}%p
                                                            </b>
                                                        )}
                                                    </td>
                                                    <td style={{ textAlign: 'left', whiteSpace: 'normal', fontSize: '12px' }}>
                                                        {m.basisNote}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <small>서로 다른 두 회차를 선택하면 나란히 비교합니다.</small>
                            )}
                            <small>
                                아래 전체 회차표의 엄격한 동일 양식 보호 기준은 그대로 유지됩니다. 위 직접 비교는 양식 차이를 배지로 명시한 상태에서 원하는 두 달을 참고 비교할 수 있도록 별도로 제공합니다.
                            </small>
                        </div>
                    )}
                    <div className="ap-tools">
                        <strong>{rounds.length === 1 ? '회차 요약' : '선택 회차 비교'}</strong>
                        <small>직전 선택 회차 대비 %p · 회차를 누르면 한눈에 보기</small>
                    </div>
                    {warning && (
                        <p className="ap-note">
                            현장이나 양식이 다르거나 불명확합니다. 각 회차의 값만 확인하고 효과 해석은 보류하세요.
                        </p>
                    )}
                    <div className="ap-scroll" role="region" tabIndex={0} aria-label="회차별 비교표">
                        <table>
                            <thead>
                                <tr>
                                    <th>분석 회차</th>
                                    {rounds.map((r) => (
                                        <th key={r.day}>
                                            <button type="button" onClick={() => view(r.day)}>
                                                {r.day} ↗
                                            </button>
                                            <small>
                                                {r.forms} · {r.size}건
                                            </small>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {metrics[0].map(({ label }, i) => (
                                    <tr key={label}>
                                        <th>{label}</th>
                                        {metrics.map((data, j) => {
                                            const { rate, n, d } = data[i];
                                            const before = metrics[j - 1]?.[i].rate;
                                            const diff =
                                                comparable[j] && rate !== undefined && before !== undefined
                                                    ? rate - before
                                                    : undefined;
                                            return (
                                                <td key={rounds[j].day}>
                                                    {rate === undefined ? (
                                                        '—'
                                                    ) : (
                                                        <>
                                                            <b>{rate.toFixed(1)}%</b>
                                                            {diff !== undefined && (
                                                                <small className="ap-delta">
                                                                    {Math.abs(diff) < 0.05 && diff !== 0
                                                                        ? (diff > 0 ? '+' : '−') + '<0.05'
                                                                        : (diff > 0 ? '+' : '') + diff.toFixed(1)}
                                                                    %p
                                                                </small>
                                                            )}
                                                            <small>
                                                                {n} / {d}
                                                            </small>
                                                            <div className="ap-bar">
                                                                <i style={{ width: rate + '%' }} />
                                                            </div>
                                                        </>
                                                    )}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                                <tr>
                                    <th>개선 요청 확인</th>
                                    {rounds.map((r) => {
                                        const w = writing.get(r.day)!;
                                        return (
                                            <td key={r.day}>
                                                {w.third ? (
                                                    <>
                                                        {w.confirmed}건
                                                        <small>
                                                            대기 {w.pending} · 재확인 {w.unresolved}
                                                        </small>
                                                    </>
                                                ) : (
                                                    '—'
                                                )}
                                            </td>
                                        );
                                    })}
                                </tr>
                            </tbody>
                        </table>
                    </div>
                    <small>
                        — 는 해당 양식 또는 판독 가능한 기록이 없는 경우입니다. 개선란은 3차 판독분만 집계합니다. 1차는 단어,
                        2차는 체크·단어, 3차는 체크로 위험표현을 확인합니다.
                    </small>
                    <div className="ap-tools">
                        <strong>회차별 작성 구성</strong>
                        <div>
                            {(['trade', 'form', 'language'] as const).map((k, i) => (
                                <button type="button" key={k} aria-pressed={axis === k} onClick={() => setAxis(k)}>
                                    {['공종', '양식', '언어'][i]}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="ap-scroll" role="region" tabIndex={0} aria-label="회차별 작성 구성표">
                        <table>
                            <thead>
                                <tr>
                                    <th>구분</th>
                                    {rounds.map((r) => (
                                        <th key={r.day}>
                                            {r.day}
                                            <small>제출 {r.size}건</small>
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {groups.map(([label, counts]) => (
                                    <tr key={label}>
                                        <th>{axis === 'form' ? formName(label) : label}</th>
                                        {rounds.map((r) => {
                                            const n = counts.get(r.day) ?? 0;
                                            const share = (100 * n) / r.size;
                                            return (
                                                <td key={r.day}>
                                                    <b>{n}건</b> · {share.toFixed(1)}%
                                                    <div className="ap-bar">
                                                        <i style={{ width: share + '%' }} />
                                                    </div>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <small>
                        백지를 포함한 회차별 제출 건수 중 비중입니다. 강설이나 교대로 공종 구성이 달라졌다면 상단 공종
                        필터로 같은 공종끼리 확인하세요.
                    </small>
                    <div className="ap-card">
                        <strong>원래 작성일과 구성</strong>
                        {rounds.map((r) => (
                            <div className="ap-days" key={r.day}>
                                <b>{r.day}</b>
                                <span>
                                    {[...dayCounts.get(r.day)!]
                                        .sort(([a], [b]) => a.localeCompare(b))
                                        .filter(([, n]) => n)
                                        .map(([d, n]) => d + '  ' + n + '건')
                                        .join('  +  ')}
                                </span>
                            </div>
                        ))}
                        <small>
                            동일 회차 내 작성자 ID 중복분 {duplicate}건 · 현장 또는 ID 미확인 {unknown}건. 기록 건수에는
                            포함하며 중복된 회차의 개인 비교는 제외합니다.
                        </small>
                        {withheld && (
                            <p>명부의 범위 또는 중복 여부를 확인할 수 없어 전체 대상 기준 비율은 표시하지 않습니다.</p>
                        )}
                        {!!reconciled && (
                            <p>제출과 겹치거나 반복된 미제출 {reconciled}건을 명부 집계에서 제외했습니다.</p>
                        )}
                    </div>
                </>
            )}
        </section>
    );
}
