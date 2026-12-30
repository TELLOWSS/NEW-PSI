import { PsiBoardButton } from './PsiBoardButton';
import React from 'react';
import type { Round } from '../../utils/statisticsReview';
import type { WritingDay } from '../../utils/writingProgress';
import { compareWindow } from '../../utils/statisticsOverview';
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

function Writing({ w }: { w: WritingDay }) {
    const breadth = w.measures[1];
    const known = breadth.up + breadth.same + breadth.down;
    const paired = w.measures.some((m) => m.up + m.same + m.down > 0);
    return (
        <section className="so-summary so-writing" aria-label="기록지 재작성 변화">
            <div className="so-headline" role="status">
                {paired ? '같은 작성자 · 기간 내 첫 기록과 비교' : '재작성 비교 자료 부족 · 선택 회차 집계'}
            </div>
            {paired ? (
                <table>
                    <thead>
                        <tr>
                            <th>비교 항목</th>
                            <th>증가</th>
                            <th>동일</th>
                            <th>감소</th>
                        </tr>
                    </thead>
                    <tbody>
                        {w.measures.map((m) => {
                            const n = m.up + m.same + m.down;
                            return (
                                <tr key={m.label}>
                                    <th>
                                        {m.label}
                                        <small>{n ? n + '쌍' : '판독 부족'}</small>
                                    </th>
                                    {[m.up, m.same, m.down].map((value, i) => (
                                        <td key={i}>
                                            <b>{n ? value + '쌍' : '—'}</b>
                                            {n > 0 && <small>{((100 * value) / n).toFixed(1)}%</small>}
                                        </td>
                                    ))}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            ) : (
                <table>
                    <thead>
                        <tr>
                            <th>집계 항목</th>
                            <th>해당 / 판독</th>
                            <th>비율</th>
                        </tr>
                    </thead>
                    <tbody>
                        {w.measures.map((m, i) => (
                            <tr key={m.label}>
                                <th>{['구체성 3단계', '위험 2종 이상', '위험·행동 기재'][i]}</th>
                                <td>{m.valid ? m.positive + ' / ' + m.valid : '판독 부족'}</td>
                                <td>
                                    <b>{m.valid ? pct(m.positive / m.valid) : '—'}</b>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
            <div className="so-discovery">
                {known
                    ? '첫 기록에 없던 위험을 적은 경우 ' + w.introduced + ' / ' + known + '쌍'
                    : '작성자·현장·양식과 두 기록의 위험 종류를 확인해야 합니다.'}
            </div>
        </section>
    );
}

function Suggestions({ w, open }: { w: WritingDay; open: () => void }) {
    const count = w.confirmed + w.pending;
    const actions = w.measures[2];
    const content = (
        <>
            <div className="so-label">
                {w.third ? '개선 건의' : '위험과 행동'} · 선택 회차 {count > 0 && <span>원본 {count}건 ↗</span>}
            </div>
            {w.third ? (
                <>
                    <div className="so-voice-numbers">
                        <div>
                            건의란 기재 <b>{w.readable ? w.entered + '/' + w.readable : '—'}</b>
                        </div>
                        <div>
                            건의 확인 <b>{w.confirmed}건</b>
                        </div>
                        <div>
                            확인 대기 <b>{w.pending}건</b>
                        </div>
                    </div>
                    <small>
                        3차 양식 {w.third}건 · 판독 재확인 {w.unresolved}건
                    </small>
                </>
            ) : (
                <>
                    <div className="so-action">
                        함께 기재 <b>{actions.valid ? actions.positive + ' / ' + actions.valid + '건' : '판독 부족'}</b>
                    </div>
                    <small>개선 건의는 3차 양식에서 별도 집계합니다.</small>
                </>
            )}
        </>
    );
    return count ? (
        <button type="button" className="so-voice" onClick={open}>
            {content}
        </button>
    ) : (
        <div className="so-voice">{content}</div>
    );
}

export function StatisticsOverview({
    day,
    setDay,
    rounds,
    writing,
    inspect,
    detail,
    undated,
    excluded,
    heldCount,
    absentCount,
    filterMode,
    totalReadyCount,
    checkedCount,
    onShowAll,
}: {
    day?: string;
    setDay: (day: string) => void;
    rounds: Round[];
    writing: Map<string, WritingDay>;
    inspect: Inspect;
    detail: (i: number) => void;
    undated: number;
    excluded: number;
    heldCount?: number;
    absentCount?: number;
    filterMode?: string;
    totalReadyCount?: number;
    checkedCount?: number;
    onShowAll?: () => void;
}) {
    const data = compareWindow(rounds, day);
    const [focus, setFocus] = React.useState('writing');
    const w = data && writing.get(data.current.day);
    if (!data || !w) {
        const readyCount = totalReadyCount ?? 0;
        const verifiedCount = checkedCount ?? 0;
        const held = heldCount ?? 0;
        const nonSubmitted = absentCount ?? 0;
        const isUnverifiedEmpty = filterMode === 'ok' && verifiedCount === 0 && readyCount > 0;
        const isVerifiedUndated = filterMode === 'ok' && readyCount > 0;
        const isDuplicateHeldEmpty = readyCount === 0 && held > 0;
        const isOnlyNonSubmitted = readyCount === 0 && held === 0 && nonSubmitted > 0;
        const isFilterEmpty = filterMode !== 'ok' && readyCount > 0 && undated === 0 && excluded === 0;
        return (
            <div className="so-view so-empty" role="status">
                {isUnverifiedEmpty ? (
                    <>
                        <h2>대조·승인된 기록이 아직 없습니다</h2>
                        <p>
                            불러온 기록 {readyCount.toLocaleString('ko-KR')}건이 아직 원문 대조 전 상태입니다. 전체 기록을 보려면 아래 버튼을 누르거나 원본 대조를 먼저 완료하세요.
                        </p>
                        {onShowAll && (
                            <div>
                                <button type="button" className="so-empty-cta" onClick={onShowAll}>
                                    전체 포함으로 보기
                                </button>
                            </div>
                        )}
                    </>
                ) : isVerifiedUndated ? (
                    <>
                        <h2>대조·승인 기록 중 작성일이 확인된 건이 없습니다</h2>
                        <div>
                            날짜 미확인 {undated}건 · 제외·보류 {excluded}건 · 전체 불러온 기록{' '}
                            {readyCount.toLocaleString('ko-KR')}건
                        </div>
                        {onShowAll && (
                            <div>
                                <button type="button" className="so-empty-cta" onClick={onShowAll}>
                                    전체 포함으로 보기
                                </button>
                            </div>
                        )}
                    </>
                ) : isDuplicateHeldEmpty ? (
                    <>
                        <h2>중복·누락된 기록 때문에 집계할 수 없습니다</h2>
                        <p>
                            같은 기록 ID가 여러 폴더에서 중복으로 읽혀 {held.toLocaleString('ko-KR')}건이 보류되었습니다. 상위 폴더 안에 이전 복사본이 함께 있는지 확인하고, 최신 월별 폴더(예: stage3_opinion_enriched_17months)만 선택해 주세요.
                        </p>
                        <div>
                            날짜 미확인 {undated}건 · 제외·보류 {excluded.toLocaleString('ko-KR')}건
                        </div>
                    </>
                ) : isOnlyNonSubmitted ? (
                    <>
                        <h2>실제 제출된 기록지가 없습니다</h2>
                        <p>
                            미제출 {nonSubmitted.toLocaleString('ko-KR')}건만 포함되어 있어 통계 지표를 만들 수 없습니다.
                        </p>
                    </>
                ) : isFilterEmpty ? (
                    <>
                        <h2>선택한 조건에 맞는 기록이 없습니다</h2>
                        <p>
                            월 선택·회차 조건으로 불러온 기록 {readyCount.toLocaleString('ko-KR')}건이 모두 제외되었습니다. 조건을 넓혀 다시 확인하세요.
                        </p>
                    </>
                ) : (
                    <>
                        <h2>작성일이 확인된 기록이 필요합니다</h2>
                        <div>
                            날짜 미확인 {undated}건 · 제외·보류 {excluded}건
                        </div>
                    </>
                )}
            </div>
        );
    }
    const { current: r, prior, metrics, headline, series } = data;
    return (
        <div className="so-view">
            <div className="so-heading" style={{flexWrap: "wrap"}}>
                <PsiBoardButton rounds={rounds} writing={writing} day={r.day} />
                <select
                    aria-label="비교 주제"
                    className="so-focus"
                    value={focus}
                    onChange={(e) => setFocus(e.target.value)}
                >
                    <option value="writing">재작성 변화</option>
                    <option value="rate">위험표현율 비교</option>
                </select>
                <select aria-label="분석 회차" value={r.day} onChange={(e) => setDay(e.target.value)}>
                    {rounds.map((v) => (
                        <option key={v.day} value={v.day}>
                            {v.day}
                        </option>
                    ))}
                </select>
            </div>
            {focus === 'writing' ? (
                <Writing w={w} />
            ) : (
                <section className="so-summary" aria-label="회차별 기준 비교">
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
            )}
            <div className="so-panels">
                <Suggestions w={w} open={() => inspect('suggestions', r.day)} />
                <button type="button" className="so-trend" onClick={() => detail(2)}>
                    <Trend series={series} />
                </button>
                <button type="button" className="so-sources" onClick={() => detail(1)}>
                    <Sources r={r} />
                </button>
            </div>
            <div className="so-review">
                <button type="button" disabled={!r.missing.length} onClick={() => inspect('missing', r.day)}>
                    회차 미확인 {r.missing.length}건 ↗
                </button>
                <button type="button" disabled={!r.blank.length} onClick={() => inspect('blank', r.day)}>
                    회차 백지 {r.blank.length}건 ↗
                </button>
            </div>
            <details>
                <summary>재작성 비교 기준과 추세 원자료</summary>
                <p>
                    선택 회차에 쓴 기록을 검수 범위 안에서 같은 현장·작성자 ID·양식의 첫 기록과 짝지었습니다. 이름으로
                    연결하지 않습니다. 첫 회차 또는 선택 회차의 중복, 백지, 오역 의심 등은 제외합니다. 연결된 {w.pairs}쌍 중
                    두 기록 모두 판독 가능한 항목만 각각 집계합니다.
                </p>
                <p>
                    구체성은 저장된 1~3단계의 변화입니다. 위험 종류는 체크와 단어로 확인된 위험 분류를 중복 없이 셉니다.
                    첫 기록에 없던 종류는 전체 개수가 같아도 새로 적은 것으로 봅니다. 위험·행동 기재는 위험이 확인된
                    기록 중 1·2차 행동 표현이나 3차 개인 행동란 기재가 없었다가 생기면 증가, 반대는 감소입니다.
                </p>
                <p>
                    작업이나 공종이 바뀌어도 표현은 달라집니다. 기록의 변화만으로 이해도나 실천 여부를 판단할 수
                    없습니다. 개선 건의는 선택 회차 전체에서 3차 건의란 판독분 중 기재 건수와 검토 결과를 구분합니다. ‘요청
                    없음’은 확인 대기에서 제외합니다.
                </p>
                <p>
                    월 선택·회차에서 정한 기준으로 묶습니다. 직전과 선택 회차의 현장·양식이 하나로 일치할 때만 반올림 전 비율
                    차이를 냅니다. — 표시는 비교 불가 또는 집계 대상 없음입니다. 작성일 미확인 {undated}건, 분석 제외·보류{' '}
                    {excluded}건은 회차 비교에서 빠집니다.
                </p>
                <p>
                    해당 건수는 직접 체크나 위험 단어가 있는 기록을 한 번씩 셉니다. 내용 기준은 양식·내용 확인분 중 오역
                    의심을 뺀 건수, 백지 포함은 여기에 백지만 더한 건수입니다. 백지 비율은 해당 회차 집계 전체를
                    기준으로 계산합니다. 기타 제외분은 직전 {prior ? prior.size - prior.total - prior.blank.length : '—'}건,
                    선택 회차 {r.size - r.total - r.blank.length}건입니다. 1차는 단어만, 2차는 체크와 단어, 3차는 체크만
                    집계합니다. 미확인은 원문 대조가 필요합니다.
                </p>
                <p>
                    추세는 선택 회차까지 같은 현장·양식의 연속된 유효 회차를 최대 8개 표시합니다. 점 간격은 회차 순서이며
                    3회 가중평균은 해당 회차와 직전 두 회차의 표현 건수 합을 내용 건수 합으로 나눕니다. 공종·인원 구성에
                    따라 달라질 수 있습니다.
                </p>
                {series.length > 0 && (
                    <table>
                        <thead>
                            <tr>
                                <th>회차</th>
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
            </details>
        </div>
    );
}
