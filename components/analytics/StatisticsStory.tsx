import AssessmentPeriods from './AssessmentPeriods';
import { assessmentScope, initialPlan, type Plan } from '../../utils/assessmentRounds';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkerRecord } from '../../types';
import type { Evidence } from '../../utils/psiEvidence';
import { storyStats, type StoryStats } from '../../utils/statisticsStory';
import './StatisticsStory.css';
import { StatisticsOverview } from './StatisticsOverview';
import { Compare, ReviewList, Shortcuts, type Inspect, type Selection } from './StatisticsReview';
import { pendingAtWeek } from '../../utils/statisticsOverview';
import { reviewIndex } from '../../utils/statisticsReview';

type Props = {
    currentPlan?: Plan;
    apply?: (plan:Plan, checked:boolean)=>void;
    onlyOk?:boolean;
    startAtMonths?:boolean;
    rememberPlan?: (plan: Plan) => void;
    openPaper?: (row: Evidence) => void;
    ready: Evidence[];
    checked: Evidence[];
    records?: WorkerRecord[];
    absent?: number;
    held?: number;
    excluded: number;
    title: string;
};
const num = (n: number) => n.toLocaleString('ko-KR');
const pct = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(1) + '%' : '산출 보류');
const names = [
    '기록지 참여',
    '위험표현율',
    '회차별 변화',
    '공종별 위험',
    '위험과 행동',
    '반복 작성자',
    '반복 위험',
    '개선 소요기간',
    '조치와 재점검',
];
const modes = ['대시보드', '심층분석', '스토리', '회차 비교', '한눈에'];
const add = (a: number, b: number) => a + b;

function Dots({ yes, total }: { yes: number; total: number }) {
    const units = Math.min(total, 2000);
    const cols = Math.min(64, Math.max(8, Math.ceil(Math.sqrt(units * 3))));
    const rows = Math.ceil(units / cols);
    if (!total) return null;
    return (
        <div>
            <svg className="ss-dots" viewBox={'0 0 ' + cols * 10 + ' ' + rows * 10} aria-hidden="true">
                {Array.from({ length: units }, (_, j) => (
                    <circle
                        key={j}
                        cx={5 + (j % cols) * 10}
                        cy={5 + Math.floor(j / cols) * 10}
                        r="3.55"
                        fill={j < Math.round((yes * units) / total) ? 'var(--sea)' : 'var(--sun)'}
                        style={{ animationDelay: Math.floor(j / cols) * 25 + 'ms' }}
                    />
                ))}
            </svg>
            <small>{units === total ? '점 하나 = 기록 한 건' : '비율에 따라 2,000개 점으로 환산'}</small>
        </div>
    );
}
function Bars({ data, max, unit = '건' }: { data: [string, number][]; max: number; unit?: string }) {
    return (
        <div className="ss-bars">
            {data.map(([label, n], i) => (
                <div key={label}>
                    <span>{label}</span>
                    <div>
                        <i style={{ width: (max ? (n / max) * 100 : 0) + '%', animationDelay: i * 90 + 'ms' }} />
                    </div>
                    <b>
                        {num(n)}
                        {unit}
                    </b>
                </div>
            ))}
        </div>
    );
}
function Trend({ s, inspect }: { s: StoryStats; inspect?: Inspect }) {
    const [index, pick] = useState(() =>
        s.trend.reduce((best, v, j) => (v.missing > s.trend[best].missing ? j : best), 0),
    );
    const r = s.trend[index] ?? s.trend[0];
    const n = s.trend.length;
    const track = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = track.current?.querySelector('[aria-pressed=true]');
        el?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }, [index]);
    return (
        <>
            <div className="ss-scroll">
                <div ref={track} className="ss-days" style={{ minWidth: n * 56 }}>
                    {s.trend.map((v, j) => (
                        <button
                            key={v.date}
                            type="button"
                            aria-pressed={v === r}
                            onClick={() => pick(j)}
                            aria-label={v.date + ' ' + v.yes + ' / ' + v.total + '건, 미확인 ' + v.missing + '건'}
                        >
                            <span>{pct(v.yes, v.total)}</span>
                            <i>
                                <b
                                    style={{
                                        height: (100 * v.yes) / v.total + '%',
                                        animationDelay: Math.min(j, 12) * 60 + 'ms',
                                    }}
                                />
                            </i>
                            <span>
                                {v.date.slice(2, 4)}년<br />
                                {v.date.slice(5).replace('-', '.')}
                            </span>
                        </button>
                    ))}
                </div>
            </div>
            <p role="status">
                {r.date}　{r.yes} / {r.total}건　
                {inspect && r.missing ? (
                    <button type="button" className="sr-drill" onClick={() => inspect('missing', r.date)}>
                        미확인 {r.missing}건 ↗
                    </button>
                ) : (
                    <strong>미확인 {r.missing}건</strong>
                )}
            </p>
        </>
    );
}

function Flow({ s }: { s: StoryStats }) {
    const [idx, select] = useState(0);
    const r = s.flow[idx] ?? s.flow[0];
    if (!r) return <p>위험표현이 확인된 기록이 필요합니다.</p>;
    const cut = (104 * r.withAction) / r.n;
    return (
        <>
            <label>
                위험 선택　
                <select value={idx} onChange={(e) => select(Number(e.target.value))}>
                    {s.flow.map((v, i) => (
                        <option key={v.label} value={i}>
                            {v.label} · {v.n}건
                        </option>
                    ))}
                </select>
            </label>
            <svg key={r.label} className="ss-flow" viewBox="0 0 360 160" aria-hidden="true">
                <path
                    d={
                        'M10 28 C160 28 202 8 350 8 v' +
                        cut +
                        ' C202 ' +
                        (8 + cut) +
                        ' 160 ' +
                        (28 + cut) +
                        ' 10 ' +
                        (28 + cut) +
                        'Z'
                    }
                    fill="var(--sea)"
                />
                <path
                    d={
                        'M10 ' +
                        (28 + cut) +
                        ' C160 ' +
                        (28 + cut) +
                        ' 202 ' +
                        (48 + cut) +
                        ' 350 ' +
                        (48 + cut) +
                        ' V152 C202 152 160 132 10 132Z'
                    }
                    fill="var(--sun)"
                />
            </svg>
            <div className="ss-key">
                <b>행동 기재 {r.withAction}건</b>
                <strong>미확인 {r.n - r.withAction}건</strong>
            </div>
        </>
    );
}
function Curve({ s }: { s: StoryStats }) {
    const c = s.cases;
    if (!c.events) return <p>유효한 최초 완료 증빙이 없어 추정을 보류합니다.</p>;
    const last = c.curve.at(-1)!;
    const max = Math.max(1, last.days);
    const x = (day: number) => 53 + (day / max) * 400;
    const y = (v: number) => 16 + 158 * (1 - v);
    const path = 'M53 16' + c.curve.map((r) => ' H' + x(r.days) + ' V' + y(r.probability)).join('');
    return (
        <>
            <svg viewBox="0 0 482 210" className="ss-curve" role="img" aria-label="경과일에 따른 미완료 추정 비율">
                {[1, 0.5, 0].map((v) => (
                    <g key={v}>
                        <text x="42" y={y(v) + 5} textAnchor="end">
                            {100 * v}%
                        </text>
                        <path d={'M53 ' + y(v) + 'H453'} stroke="#395370" />
                    </g>
                ))}
                <path className="ss-line" d={path} fill="none" stroke="var(--sea)" strokeWidth="4" pathLength="1" />
                {c.curve
                    .filter((r) => r.censored)
                    .map((r) => (
                        <path
                            key={r.days}
                            d={'M' + x(r.days) + ' ' + (y(r.probability) - 6) + 'v12'}
                            stroke="var(--sun)"
                            strokeWidth="3"
                        />
                    ))}
                <text x="53" y="202">
                    0일
                </text>
                {last.days > 0 && (
                    <text x="453" y="202" textAnchor="end">
                        {last.days}일
                    </text>
                )}
            </svg>
            <p>
                최초 완료 {c.events}건 · <strong>관찰 중 {c.total - c.events}건</strong>
                <br />
                7일 미완료 추정 {pendingAtWeek(c) === undefined ? '관찰 부족' : pct(pendingAtWeek(c)!, 1)} · 등록된
                조치에 한함
            </p>
        </>
    );
}
function Heat({ s }: { s: StoryStats }) {
    if (!s.hazards.length) return <p>분류할 위험표현이 없습니다.</p>;
    return (
        <div className="ss-scroll">
            <table>
                <thead>
                    <tr>
                        <th>공종</th>
                        {s.hazards.map((h) => (
                            <th key={h.label}>{h.label}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {s.matrix.map((g) => (
                        <tr key={g.trade}>
                            <th>
                                {g.trade} ({g.total})
                            </th>
                            {g.values.map((v, i) => (
                                <td key={i} style={{ background: 'rgba(30,173,158,' + (v / g.total) * 0.8 + ')' }}>
                                    {v}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
function Scene({
    i,
    s,
    submitted,
    absent,
    inspect,
}: {
    inspect?: Inspect;
    i: number;
    s: StoryStats;
    submitted: number;
    absent?: number;
}) {
    const c = s.cases;
    switch (i) {
        case 0:
            return absent === undefined ? (
                <p>현재 선택 범위에는 미제출 정보가 없습니다.</p>
            ) : (
                <>
                    <Dots yes={submitted} total={submitted + absent} />
                    <div className="ss-key">
                        <b>제출 {num(submitted)}건</b>
                        <strong>미제출 {num(absent)}건</strong>
                    </div>
                </>
            );
        case 1:
            return (
                <>
                    <Dots yes={s.yes} total={s.total} />
                    <div className="ss-key">
                        <b>표현 {num(s.yes)}건</b>
                        {inspect && s.missing ? (
                            <button type="button" className="sr-drill" onClick={() => inspect('missing')}>
                                미확인 {num(s.missing)}건 ↗
                            </button>
                        ) : (
                            <strong>미확인 {num(s.missing)}건</strong>
                        )}
                    </div>
                    <div className="ss-formula">
                        체크 {num(s.check)} + 단어 {num(s.word)} − 중복 {num(s.both)} = {num(s.yes)}건
                    </div>
                </>
            );
        case 2:
            return <Trend s={s} inspect={inspect} />;
        case 3:
            return <Heat s={s} />;
        case 4:
            return <Flow s={s} />;
        case 5:
            return (
                <Bars
                    data={['3단계 진입', '단계군 유지', '3단계 이탈'].map((k, j) => [k, s.people[j]])}
                    max={s.people.reduce(add, 0)}
                    unit="쌍"
                />
            );
        case 6:
            return (
                <Bars
                    data={s.hazards
                        .slice()
                        .sort((a, b) => b.months - a.months)
                        .map((h) => [h.label, h.months])}
                    max={new Set(s.trend.map((t) => t.date.slice(0, 7))).size}
                    unit="개월"
                />
            );
        case 7:
            return <Curve s={s} />;
        default:
            return (
                <Bars
                    data={[
                        ['등록', c.total],
                        ['현재 완료', c.completed],
                        ['재점검 확인', c.rechecked],
                    ]}
                    max={c.total}
                />
            );
    }
}
function notes(s: StoryStats, submitted: number, absent?: number) {
    const c = s.cases,
        top = s.trend.slice().sort((a, b) => b.missing - a.missing)[0];
    const repeat = s.hazards.slice().sort((a, b) => b.months - a.months)[0];
    const pairs = s.people.reduce(add, 0);
    const roster = absent !== undefined && absent > 0;
    return [
        [
            roster ? pct(submitted, submitted + absent) : num(submitted) + '건',
            roster ? '제출 기록은 얼마나 될까요?' : '제출 건수를 확인하세요',
            roster
                ? '제출 ' +
                  num(submitted) +
                  '건과 미제출 ' +
                  num(absent) +
                  '건을 합친 기록 기준입니다. 백지 제출을 포함합니다.'
                : '미제출 행이 없으면 참여율을 보류합니다. 명부와 미제출 기록을 함께 확인하세요.',
        ],
        [
            pct(s.yes, s.total),
            '위험을 표현한 기록은 얼마나 될까요?',
            '내용이 있는 ' +
                num(s.total) +
                '건 중 ' +
                num(s.yes) +
                '건입니다. 미확인 기록은 원문과 번역을 확인하세요. 개인의 인지 수준을 뜻하지 않습니다.',
        ],
        [
            s.trend.length + '회차',
            '어느 회차의 원본을 먼저 볼까요?',
            (top?.missing ? top.date + ' 미확인 ' + top.missing + '건을 먼저 확인하세요. ' : '') +
                '막대를 눌러 비율과 건수를 함께 보세요. 관측된 회차만 같은 간격으로 표시합니다.',
        ],
        [
            s.matrix.length + '개 공종',
            '어떤 위험을 함께 적었을까요?',
            '숫자는 기록 건수, 색은 공종 내 비율입니다. 복수 위험을 허용합니다. 작업 노출량과 사고 발생률은 알 수 없습니다.',
        ],
        [
            pct(s.actionCount, s.yes),
            '위험과 행동이 함께 적혔나요?',
            '위험표현 ' +
                num(s.yes) +
                '건 중 ' +
                num(s.actionCount) +
                '건에 1·2차 행동 표현 또는 3차 개인 행동이 있습니다. 실천 여부는 별도 확인하세요.',
        ],
        [
            pairs + '쌍',
            '반복 작성자의 구체성은 달라졌나요?',
            '동일 현장·단일 ID·동일 양식의 첫 회차와 마지막 회차를 비교합니다. 구체성 1·2단계를 한 그룹으로 봅니다. 회차 내 중복과 미판정은 제외합니다.',
        ],
        [
            repeat?.months ? repeat.months + '개월' : '산출 보류',
            '다시 등장한 위험은 무엇인가요?',
            (repeat?.months > 1 ? repeat.label + ' 표현이 여러 달에 걸쳐 나타났습니다. ' : '') +
                '표현이 나온 분석 월을 한 번씩 셉니다. 동일 사건의 재발 여부는 별도 확인하세요.',
        ],
        [
            c.medianDays === undefined
                ? '중앙값 미도달'
                : c.medianDays === 0
                  ? '1일 미만'
                  : c.medianDays + '일 이상 ' + (c.medianDays + 1) + '일 미만',
            '절반이 완료되는 데 얼마나 걸렸나요?',
            '미완료 추정 비율이 50% 이하가 된 첫 구간입니다. 등록 후 24시간 단위로 묶으며 주황 눈금은 완료 전 관찰 종료입니다.',
        ],
        [
            pct(c.completed, c.total),
            '조치 후 재점검까지 이어졌나요?',
            c.total
                ? '등록 ' +
                  c.total +
                  '건 중 현재 미완료 ' +
                  (c.total - c.completed) +
                  '건입니다. 완료 증빙과 이후 재점검 기록을 대조하세요.'
                : '조치 시작일과 상태 이력을 연결하면 집계가 시작됩니다.',
        ],
    ];
}

function EvidenceTable({ s, i }: { s: StoryStats; i: number }) {
    const data: (string | number)[][] =
        i === 7
            ? s.cases.curve.map((r) => [r.days, r.atRisk, r.done, r.censored, pct(r.probability, 1)])
            : i === 2
              ? s.trend.map((r) => [r.date, r.total, r.yes, r.missing, pct(r.yes, r.total)])
              : i === 4 || i === 6
                ? s.flow.map((r) => [r.label, r.n, r.withAction, r.months])
                : s.forms.map((r, j) => [j + 1 + '차', r.total, r.check, r.word, r.both, r.yes]);
    const heads =
        i === 7
            ? ['경과일', '관찰 대상', '완료', '관찰 종료', '미완료 추정']
            : i === 2
              ? ['회차', '분모', '표현', '미확인', '표현율']
              : i === 4 || i === 6
                ? ['위험', '기록', '행동 기재', '등장 월 수']
                : ['양식', '분모', '체크', '단어', '중복', '표현'];
    return (
        <details className="ss-info">
            <summary>계산 기준과 집계표</summary>
            <p>
                제출 중 백지 {s.blank}건, 내용·양식 미확인 또는 오역 의심 {s.other}건을 위험표현 분모에서 제외했습니다.
                작성일 미확인 {s.undated}건은 회차 비교에서 제외합니다.
            </p>
            <p>
                2·3차의 직접 선택과 1·2차의 2번 답변에서 찾은 한국어 위험 단어를 합칩니다. 3차 선택 오류, 모름·없음,
                수정 대기, 문맥 추정·혼합 코드는 체크에서 제외합니다. 단어는 번역·부정문에 포함될 수 있으며 자유기술률과
                다릅니다.
            </p>
            {i >= 7 && (
                <p>
                    선택된 기록의 조치 이력 기준입니다. 등록 시점·완료 증빙·순서 오류 {s.cases.excluded}건 제외. 최초
                    증빙 완료 전까지 카플란–마이어 방식으로 계산하며 미완료 건은 화면을 열었을 때까지 관찰합니다.
                    재점검은 최근 완료 이후 최종 확인이 증빙 있는 안전 관찰인 경우입니다.
                </p>
            )}
            <div className="ss-scroll">
                <table>
                    <thead>
                        <tr>
                            {heads.map((h) => (
                                <th key={h}>{h}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {data.map((r) => (
                            <tr key={r[0]}>
                                {r.map((v, j) => (
                                    <td key={j}>{v}</td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </details>
    );
}
export default function StatisticsStory({
    ready,
    currentPlan, apply, onlyOk, startAtMonths,
    rememberPlan,
    openPaper,
    checked,
    records,
    absent,
    held,
    excluded,
    title,
    close,
}: { close: () => void } & Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const [mode, setMode] = useState(startAtMonths?5:4),
        [page, setPage] = useState(1),
        [playing, play] = useState(false);
    const [filter, filterBy] = useState(onlyOk?'ok':'all');
    const [overviewDay, setOverviewDay] = useState<string>();
    const [selection, select] = useState<Selection>();
    const inspect: Inspect = (kind, day) => select({ kind, day });
    const now = useMemo(() => Date.now(), [records, ready]);
    const [plan, setPlan] = useState<Plan>(currentPlan ?? initialPlan);
    const input = filter === 'ok' ? checked : ready;
    const rosterCount = filter === 'all' && !excluded && !held ? absent : undefined;
    const scope = useMemo(
        () => assessmentScope(ready, input, records ?? [], plan, rosterCount),
        [ready, input, records, plan, rosterCount],
    );
    const { rows, absenceCount: absentRows } = scope;
    const matched = useMemo(() => checked.filter((r) => scope.original.has(r.id)), [scope, checked]);
    const review = useMemo(
        () => reviewIndex(rows, matched, records || [], now, absentRows, scope.roster),
        [rows, matched, records, now, absentRows, scope.roster],
    );
    const s = useMemo(() => storyStats(rows, review.scoped, now), [rows, review, now]);
    const submitted = rows.length;
    const combined = [...scope.dayCounts.values()].filter(
        (days) => [...days.values()].filter((n) => n > 0).length > 1,
    ).length;
    const change = (next: Plan) => {
        setPlan(next);
        if(!apply) rememberPlan?.(next);
        setOverviewDay(undefined);
        select(undefined);
        play(false);
    };
    const copy = notes(s, submitted, absentRows);
    const available = [
        filter === 'all' && (submitted > 0 || !!absentRows),
        s.total > 0,
        !!s.trend.length,
        !!s.hazards.length,
        !!s.flow.length,
        s.people.some(Boolean),
        s.hazards.some((h) => h.months),
        !!s.cases.events,
        !!s.cases.total,
    ];
    const sequence = [1, 0, 2, 3, 4, 5, 6, 8].filter((i) => available[i]);
    const i = mode === 2 && !sequence.includes(page) ? (sequence[0] ?? 1) : page;
    const pos = sequence.indexOf(i);
    const [value, question, caption] = copy[i];
    const go = (mode: number, n = i) => {
        setPage(n);
        setMode(mode);
        play(false);
    };
    useEffect(() => {
        const el = dialog.current!;
        const original = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        el.showModal();
        return () => {
            el.close();
            document.body.style.overflow = original;
        };
    }, []);
    useEffect(() => {
        body.current?.scrollTo(0, 0);
    }, [mode, i, filter]);
    useEffect(() => {
        if (!playing) return;
        const id = window.setTimeout(() => {
            if (pos === sequence.length - 1) play(false);
            else setPage(sequence[pos + 1]);
        }, 8500);
        const pause = () => {
            if (document.hidden) play(false);
        };
        document.addEventListener('visibilitychange', pause);
        return () => {
            clearTimeout(id);
            document.removeEventListener('visibilitychange', pause);
        };
    }, [playing, pos, sequence.join(',')]);
    return createPortal(
        <>
            <dialog className="ss-modal" ref={dialog} onCancel={close} aria-label="PSI 통계 분석">
                <div className="ss-shell">
                    <div className="ss-top">
                        <b className="ss-brand">PSI　통계 분석</b>
                        <button type="button" className="ap-open" aria-pressed={mode === 5} onClick={() => go(5)}>
                            월 선택·회차
                        </button>
                        {apply && <button type="button" onClick={close} aria-label="변경 취소">취소</button>}
                        <button type="button" className={apply?'ss-commit':''} onClick={()=>{apply?.(plan,filter==='ok');close()}} aria-label={apply?'비교에 적용 · 통계 닫기':'통계 닫기'}>
                            {apply?'비교에 적용':'닫기 ×'}
                        </button>
                    </div>
                    <div className="ss-tabs">
                        {[4, 0, 1, 2, 3].map((j) => (
                            <button
                                key={j}
                                type="button"
                                aria-pressed={mode === j}
                                disabled={j === 2 && !sequence.length}
                                onClick={() => go(j, j === 2 ? sequence[0] : i)}
                            >
                                {modes[j]}
                            </button>
                        ))}
                    </div>
                    <div className="ss-head">
                        <span>
                            <span title={title}>
                                {plan.unit === 'month' ? '월별' : '작성일별'} · {review.rounds.length}회차 ·{' '}
                                {num(rows.length)}건
                            </span>
                            {combined > 0 && ' · 여러 날짜 합산'}
                            {(plan.session || plan.site || plan.trade || plan.language || plan.form || plan.months.length > 0) &&
                                ' · 범위 선택'}
                            {filter === 'all' && matched.length < rows.length ? ' · 잠정' : ''}
                        </span>
                        <select
                            aria-label="검수 범위"
                            value={filter}
                            onChange={(e) => {
                                filterBy(e.target.value);
                                setOverviewDay(undefined);
                                go(mode === 5 || mode === 4 ? mode : 0, 1);
                            }}
                        >
                            <option value="all">전체 포함</option>
                            <option value="ok">대조·승인만 ({checked.length})</option>
                        </select>
                    </div>
                    {mode === 2 && (
                        <div className="ss-progress" aria-hidden="true">
                            {sequence.map((id, j) => (
                                <span key={id} data-seen={j <= pos}>
                                    <i className={j === pos && playing ? 'ss-clock' : ''} />
                                </span>
                            ))}
                        </div>
                    )}
                    <div className="ss-main" ref={body} onPointerDown={() => play(false)}>
                        {mode === 5 ? (
                            <AssessmentPeriods
                                ready={ready}
                                plan={plan}
                                change={change}
                                scope={scope}
                                review={review}
                                view={(day) => {
                                    setOverviewDay(day);
                                    go(4);
                                }}
                            />
                        ) : mode === 4 ? (
                            <StatisticsOverview
                                day={overviewDay}
                                setDay={setOverviewDay}
                                rounds={review.rounds}
                                writing={review.writing}
                                inspect={inspect}
                                undated={rows.length - review.rounds.reduce((sum, r) => sum + r.size, 0)}
                                excluded={excluded + (held ?? 0)}
                                heldCount={held ?? 0}
                                absentCount={absent ?? 0}
                                filterMode={filter}
                                totalReadyCount={ready.length}
                                checkedCount={checked.length}
                                onShowAll={() => {
                                    filterBy('all');
                                    setOverviewDay(undefined);
                                    go(4, 1);
                                }}
                                detail={(id) => go(1, id)}
                            />
                        ) : mode === 3 ? (
                            <Compare rounds={review.rounds} inspect={inspect} />
                        ) : mode === 0 ? (
                            <>
                                <h2>어떤 기록을 더 살펴볼까요?</h2>
                                <Shortcuts model={review} inspect={inspect} />
                                <div className="ss-grid">
                                    {names.map((name, j) => (
                                        <button type="button" key={name} onClick={() => go(1, j)}>
                                            <span>
                                                0{j + 1}　{name}
                                            </span>
                                            <b>{available[j] ? copy[j][0] : '산출 보류'}</b>
                                            <small>
                                                {
                                                    [
                                                        absentRows
                                                            ? '미제출 ' + num(absentRows) + '건'
                                                            : '미제출 정보 확인 필요',
                                                        num(s.yes) + ' / ' + num(s.total) + '건',
                                                        '회차별 분모와 미확인 건수',
                                                        '공종 × 위험표현',
                                                        '행동 기재 동시 확인',
                                                        '같은 현장·ID·양식',
                                                        '최다 등장 월 수',
                                                        '최초 증빙 완료 중앙값',
                                                        '현재 완료 ' +
                                                            cText(s) +
                                                            ' · 기한 초과 ' +
                                                            review.queues.overdue.length +
                                                            '건',
                                                    ][j]
                                                }
                                            </small>
                                        </button>
                                    ))}
                                </div>
                                <p>
                                    로드한 전체 자료 중 실패·수정 필요·보류·반려 {excluded}건 제외 · 대조 전{' '}
                                    {filter === 'ok' ? 0 : rows.length - matched.length}건 포함
                                    {held ? ' · ID 중복·누락 ' + held + '행 보류' : ''}
                                </p>
                                <p>
                                    선택한 기록에서만 계산합니다. 공종과 위험별 기록 건수는 개인 평가나 사고 확률로
                                    사용할 수 없습니다.
                                </p>
                            </>
                        ) : (
                            <>
                                {mode === 1 && (
                                    <select
                                        className="ss-picker"
                                        aria-label="분석 주제"
                                        value={i}
                                        onChange={(e) => go(1, Number(e.target.value))}
                                    >
                                        {names.map((n, j) => (
                                            <option key={j} value={j}>
                                                0{j + 1}　{n}
                                            </option>
                                        ))}
                                    </select>
                                )}
                                <div className="ss-scene" key={i}>
                                    <div className="ss-lead">
                                        <h2>{question}</h2>
                                        <div className={i === 7 ? 'ss-value ss-length' : 'ss-value'}>
                                            {available[i] ? value : '산출 보류'}
                                        </div>
                                        <p>{caption}</p>
                                    </div>
                                    <div className="ss-stage">
                                        <h3>{names[i]}</h3>
                                        {available[i] ? (
                                            <Scene
                                                inspect={mode === 1 ? inspect : undefined}
                                                i={i}
                                                s={s}
                                                submitted={submitted}
                                                absent={absentRows}
                                            />
                                        ) : (
                                            <p>
                                                {
                                                    [
                                                        '미제출을 포함한 전체 집계에서 확인하세요.',
                                                        '양식과 작성 내용이 확인된 기록이 필요합니다.',
                                                        '유효한 작성일이 필요합니다.',
                                                        '인식된 위험표현이 필요합니다.',
                                                        '위험표현이 포함된 기록이 필요합니다.',
                                                        '같은 현장과 양식에서 구체성 단계가 있는 두 회차의 식별 기록이 필요합니다.',
                                                        '분석 월과 위험표현을 함께 확인하세요.',
                                                        '시작 일시와 최초 완료 증빙이 필요합니다.',
                                                        '유효한 조치 이력이 필요합니다.',
                                                    ][i]
                                                }
                                            </p>
                                        )}
                                    </div>
                                </div>
                                {mode === 1 && (
                                    <div key={'table-' + i}>
                                        {i <= 2 && <Shortcuts model={review} inspect={inspect} />}
                                        {i >= 7 && (
                                            <>
                                                <Shortcuts model={review} inspect={inspect} actions />
                                                <p>
                                                    요청 확인은 관리자가 확인한 3차 개선 요청 기록입니다. 진행 중인
                                                    조치의 기한 초과·담당 미지정·재조치 상태는 겹칠 수 있습니다. 재점검
                                                    대기는 증빙 완료 후 안전 관찰이 확인되지 않은 건입니다.
                                                </p>
                                            </>
                                        )}
                                        <EvidenceTable s={s} i={i} />
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                    {mode === 2 && (
                        <div className="ss-controls">
                            <button type="button" disabled={pos < 1} onClick={() => go(2, sequence[pos - 1])}>
                                이전
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    if (!playing && pos === sequence.length - 1) setPage(sequence[0]);
                                    play(!playing);
                                }}
                            >
                                {playing ? '일시정지' : pos === sequence.length - 1 ? '처음부터' : '자동 재생'}
                            </button>
                            <span aria-live="polite">
                                {pos + 1} / {sequence.length}
                            </span>
                            <button
                                type="button"
                                disabled={pos >= sequence.length - 1}
                                onClick={() => go(2, sequence[pos + 1])}
                            >
                                다음
                            </button>
                        </div>
                    )}
                </div>
            </dialog>
            {selection && (
                <ReviewList
                    selection={selection}
                    model={review}
                    original={scope.original}
                    close={() => select(undefined)}
                    openPaper={openPaper}
                    checked={checked}
                    filter={filter}
                />
            )}
        </>,
        document.body,
    );
}
function cText(s: StoryStats) {
    return s.cases.completed + ' / ' + s.cases.total + '건';
}
