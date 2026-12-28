import React from 'react';
import type { Round } from '../../utils/statisticsReview';
import type { StoryStats } from '../../utils/statisticsStory';
import { compareWindow, pendingAtWeek } from '../../utils/statisticsOverview';
import type { Inspect } from './StatisticsReview';
import './StatisticsOverview.css';

type WindowData = NonNullable<ReturnType<typeof compareWindow>>;
const pct = (v?: number) => (v === undefined ? '—' : (v * 100).toFixed(2) + '%');
const date = (d: string) => d.slice(2).replaceAll('-', '.');
const change = (d?: number) =>
    d === undefined
        ? '—'
        : d === 0
          ? '0.00'
          : (d > 0 ? '+' : '−') + (Math.abs(d) < 0.005 ? '<0.01' : Math.abs(d).toFixed(2));

function Trend({ series }: { series: WindowData['series'] }) {
    const last = series.at(-1);
    const x = (i: number) => 6 + (188 * i) / Math.max(1, series.length - 1);
    const y = (v: number) => 6 + 54 * (1 - v);
    return (
        <>
            <div className="so-label">
                위험표현율 추세 <span>↗</span>
            </div>
            <strong>
                {last?.average === undefined ? (series.length ? '3회 미만' : '산출 보류') : pct(last.average)}
            </strong>
            <small>
                {last?.average === undefined ? '동일 현장·양식 필요' : '3회 가중평균 · ' + last.n + '/' + last.d}
            </small>
            {series.length > 1 && (
                <>
                    <svg aria-hidden="true" viewBox="0 0 200 66" preserveAspectRatio="none">
                        {[6, 33, 60].map((v) => (
                            <path key={v} d={'M6 ' + v + 'H194'} stroke="#57718d" strokeDasharray="3 4" />
                        ))}
                        <polyline
                            points={series.map((r, i) => x(i) + ',' + y(r.raw)).join(' ')}
                            fill="none"
                            stroke="#bae1ff"
                            strokeWidth="1.6"
                        />
                        {series.map((r, i) => (
                            <circle key={r.day} cx={x(i)} cy={y(r.raw)} r="2.7" fill="#bae1ff" />
                        ))}
                        <polyline
                            points={series
                                .flatMap((r, i) => (r.average === undefined ? [] : [x(i) + ',' + y(r.average)]))
                                .join(' ')}
                            fill="none"
                            stroke="var(--sun)"
                            strokeWidth="3"
                        />
                        {series.map(
                            (r, i) =>
                                r.average !== undefined && (
                                    <rect
                                        key={r.day}
                                        x={x(i) - 2.6}
                                        y={y(r.average) - 2.6}
                                        width="5.2"
                                        height="5.2"
                                        fill="var(--sun)"
                                    />
                                ),
                        )}
                    </svg>
                    <small>● 실측 {series.length >= 3 && <em>■ 3회 평균</em>} · 0~100%</small>
                </>
            )}
        </>
    );
}

function Sources({ r }: { r: Round }) {
    const counts = [r.checkOnly, r.wordOnly, r.both, r.missing.length];
    const applicable = [r.forms !== '1차', r.forms !== '3차', r.forms !== '1차' && r.forms !== '3차', true];
    return (
        <>
            <div className="so-label">
                표현 구성 · {r.forms} <span>↗</span>
            </div>
            <div className="so-track" aria-hidden="true">
                {counts.map((v, i) => (
                    <i key={i} style={{ flex: v }} />
                ))}
            </div>
            {['체크만', '단어만', '체크와 단어', '미확인'].map((name, i) => (
                <div key={name} className="so-category">
                    <i />
                    {name}
                    <b>{!r.total ? '—' : applicable[i] ? counts[i] + '건' : '해당 없음'}</b>
                </div>
            ))}
        </>
    );
}

function Duration({ cases: c }: { cases: StoryStats['cases'] }) {
    const week = pendingAtWeek(c);
    const end = c.curve.at(-1)?.days ?? 0;
    const path =
        'M1 2' +
        c.curve
            .map((step) => ' H' + (1 + (198 * step.days) / Math.max(1, end)) + ' V' + (2 + 38 * (1 - step.probability)))
            .join('');
    return (
        <>
            <div className="so-label">
                조치 기간 · 전 회차 {c.total}건 <span>↗</span>
            </div>
            {c.total ? (
                <>
                    <div className="so-time">
                        <div>
                            최초 완료 중앙값
                            <b>
                                {c.medianDays === undefined
                                    ? '미도달'
                                    : c.medianDays === 0
                                      ? '1일 미만'
                                      : c.medianDays + '일대'}
                            </b>
                        </div>
                        <div>
                            7일 미완료 추정<b>{week === undefined ? '관찰 부족' : pct(week)}</b>
                        </div>
                    </div>
                    {end > 0 && c.events > 0 && (
                        <div className="so-km">
                            <svg viewBox="0 0 200 43" preserveAspectRatio="none" aria-hidden="true">
                                <path d="M1 21H199" stroke="currentColor" strokeDasharray="3 4" opacity=".45" />
                                <path d={path + ' V42 H1Z'} fill="currentColor" opacity=".09" />
                                <path d={path} stroke="currentColor" strokeWidth="2" fill="none" />
                            </svg>
                            <small>등록일 · 미완료 추정(0~100%) · {end}일</small>
                        </div>
                    )}
                    <small>
                        최초 완료 {c.events} · 관찰 중 {c.total - c.events} · 현재 완료 {c.completed}건
                    </small>
                </>
            ) : (
                <small>조치 이력이 필요합니다</small>
            )}
        </>
    );
}

export function StatisticsOverview({
    day,
    setDay,
    rounds,
    cases,
    inspect,
    detail,
    undated,
    excluded,
}: {
    day?: string;
    setDay: (day: string) => void;
    rounds: Round[];
    cases: StoryStats['cases'];
    inspect: Inspect;
    detail: (i: number) => void;
    undated: number;
    excluded: number;
}) {
    const data = compareWindow(rounds, day);
    const duration = (
        <button type="button" className="so-duration" onClick={() => detail(7)}>
            <Duration cases={cases} />
        </button>
    );
    if (!data)
        return (
            <div className="so-view">
                <h2>작성일이 확인된 기록이 필요합니다</h2>
                <div>
                    날짜 미확인 {undated}건 · 제외·보류 {excluded}건
                </div>
                {duration}
            </div>
        );
    const { current: r, prior, metrics, headline, series } = data;
    return (
        <div className="so-view">
            <div className="so-heading">
                <h2>위험표현율 비교</h2>
                <select aria-label="분석 작성일" value={r.day} onChange={(e) => setDay(e.target.value)}>
                    {rounds.map((v) => (
                        <option key={v.day} value={v.day}>
                            {v.day}
                        </option>
                    ))}
                </select>
            </div>
            <section className="so-summary" aria-label="작성일별 분모 비교">
                <div className="so-headline" role="status">
                    {headline}
                </div>
                <table>
                    <thead>
                        <tr>
                            <th>집계 기준</th>
                            <th>{prior ? date(prior.day) : '직전 없음'}</th>
                            <th>{date(r.day)}</th>
                            <th>차이(%p)</th>
                        </tr>
                    </thead>
                    <tbody>
                        {metrics.map(({ name, a, b, delta }) => (
                            <tr key={name}>
                                <th scope="row">{name}</th>
                                {[a, b].map((p, i) => (
                                    <td key={i}>
                                        <b>{pct(p?.value)}</b>
                                        <small>{p ? p.n + ' / ' + p.d : '—'}</small>
                                    </td>
                                ))}
                                <td>
                                    <b>{change(delta)}</b>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </section>
            <div className="so-panels">
                <button type="button" className="so-trend" onClick={() => detail(2)}>
                    <Trend series={series} />
                </button>
                <button type="button" className="so-sources" onClick={() => detail(1)}>
                    <Sources r={r} />
                </button>
                {duration}
            </div>
            <div className="so-review">
                <button type="button" disabled={!r.missing.length} onClick={() => inspect('missing', r.day)}>
                    당일 미확인 {r.missing.length}건 ↗
                </button>
                <button type="button" disabled={!r.blank.length} onClick={() => inspect('blank', r.day)}>
                    당일 백지 {r.blank.length}건 ↗
                </button>
            </div>
            <details>
                <summary>계산 기준과 추세 원자료</summary>
                <p>
                    같은 작성일을 한 회차로 봅니다. 직전과 선택 회차의 현장·양식이 하나로 일치할 때만 반올림 전 비율
                    차이를 냅니다. — 표시는 비교 불가 또는 분모 없음입니다. 작성일 미확인 {undated}건, 분석 제외·보류{' '}
                    {excluded}건은 회차 비교에서 빠집니다.
                </p>
                <p>
                    분자는 직접 체크나 위험 단어가 있는 기록을 한 번씩 셉니다. 내용 기준은 양식·내용 확인분 중 오역
                    의심을 뺀 건수, 백지 포함은 여기에 백지만 더한 건수입니다. 백지 비율은 해당일 집계 전체가
                    분모입니다. 기타 제외분은 직전 {prior ? prior.size - prior.total - prior.blank.length : '—'}건,
                    선택일 {r.size - r.total - r.blank.length}건입니다. 1차는 단어만, 2차는 체크와 단어, 3차는 체크만
                    집계합니다. 미확인은 원문 대조가 필요합니다.
                </p>
                <p>
                    추세는 선택일까지 같은 현장·양식의 연속된 유효 회차를 최대 8개 표시합니다. 점 간격은 회차 순서이며
                    3회 가중평균은 해당 회차와 직전 두 회차의 표현 건수 합을 내용 건수 합으로 나눕니다. 공종·인원 구성에
                    따라 달라질 수 있습니다.
                </p>
                {series.length > 0 && (
                    <table>
                        <thead>
                            <tr>
                                <th>작성일</th>
                                <th>실측</th>
                                <th>3회 합산</th>
                                <th>가중평균</th>
                            </tr>
                        </thead>
                        <tbody>
                            {series.map((v) => (
                                <tr key={v.day}>
                                    <th>{date(v.day)}</th>
                                    <td>{pct(v.raw)}</td>
                                    <td>{v.average === undefined ? '—' : v.n + '/' + v.d}</td>
                                    <td>{pct(v.average)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
                <p>
                    조치 기간과 심층분석은 검수 범위 전체를 사용합니다. 조치 오류 {cases.excluded}건 제외. 최초 증빙
                    완료까지 카플란–마이어 방식으로 계산합니다. 점선은 미완료 추정 비율 50%입니다. 1일은 24시간이며
                    2일대는 48시간 이상 72시간 미만입니다. 168시간 전까지 미완료 비율을 추정하며 관찰이 일찍 끝나면
                    추정을 보류합니다. 재조치로 현재 완료 수는 달라질 수 있습니다.
                </p>
            </details>
        </div>
    );
}
