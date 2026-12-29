import React, { Suspense, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { WorkerRecord } from '../../types';
import type { Evidence } from '../../utils/psiEvidence';
import {
    formName,
    labels,
    matchesSite,
    uniqueRecords,
    type Queue,
    type Round,
    type Task,
    type reviewIndex,
} from '../../utils/statisticsReview';
import { FOLLOWUP_STATUS_LABELS } from '../../utils/workerRiskFollowup';
import { StatisticsAccess, type ReviewTarget } from './StatisticsAccess';
import './StatisticsReview.css';

type Model = ReturnType<typeof reviewIndex>;
export type Selection = { kind: Queue; day?: string };
export type Inspect = (kind: Queue, day?: string) => void;
const keys = (Object.keys(labels) as Queue[]).filter((k) => k !== 'suggestions');
const rate = (r: Round) => (r.total ? ((100 * r.yes) / r.total).toFixed(1) + '%' : '분모 없음');

export function Shortcuts({ model, inspect, actions = false }: { model: Model; inspect: Inspect; actions?: boolean }) {
    return (
        <div className="sr-actions">
            {keys.slice(actions ? 2 : 0, actions ? undefined : 2).map((kind) => (
                <button type="button" key={kind} disabled={!model.queues[kind].length} onClick={() => inspect(kind)}>
                    {labels[kind]} <b>{model.queues[kind].length}건</b> <span aria-hidden>↗</span>
                </button>
            ))}
        </div>
    );
}

export function Compare({ rounds, inspect }: { rounds: Round[]; inspect: Inspect }) {
    const [dates, setDates] = useState(() => [rounds.at(-2)?.day, rounds.at(-1)?.day]);
    const [slide, show] = useState(-1);
    const [play, setPlay] = useState(false);
    const a = rounds.find((r) => r.day === dates[0]) || rounds.at(-2);
    const b =
        rounds.find((r) => r.day === dates[1] && r !== a) ||
        rounds
            .slice()
            .reverse()
            .find((r) => r !== a);
    useEffect(() => {
        if (!play) return;
        const timer = setTimeout(() => {
            if (slide < 2) show(slide + 1);
            else setPlay(false);
        }, 6500);
        const stop = () => {
            if (document.hidden) setPlay(false);
        };
        document.addEventListener('visibilitychange', stop);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', stop);
        };
    }, [play, slide]);
    if (!a || !b)
        return (
            <p>
                현재 {rounds.length}회차입니다. 월 선택·회차에서 다른 월을 함께 선택하세요. 작성일 미확인 기록은
                비교에서 제외합니다.
            </p>
        );
    const pair = [a, b];
    const max = Math.max(1, ...pair.flatMap((r) => [r.missing.length, r.blank.length]));
    const warnings = [
        a.forms !== b.forms ? '양식이 다릅니다.' : a.forms.includes('·') ? '여러 양식이 섞여 있습니다.' : '',
        a.checked < a.size || b.checked < b.size ? '대조 전 기록이 포함된 잠정치입니다.' : '',
        JSON.stringify(a.sites) !== JSON.stringify(b.sites) || a.sites.length !== 1 || a.sites.includes('미지정')
            ? '현장 구성이 다르거나 단일 현장을 확인할 수 없습니다.'
            : '',
    ].filter(Boolean);
    const briefing = slide >= 0;
    const switchSlide = (i: number) => {
        show(i);
        setPlay(false);
    };
    return (
        <>
            <div className="sr-title">
                <h2>{briefing ? ['01　위험표현율', '02　표현 미확인', '03　백지 제출'][slide] : '두 회차 비교'}</h2>
                <button
                    type="button"
                    onClick={() => {
                        show(briefing ? -1 : 0);
                        setPlay(!briefing);
                    }}
                >
                    {briefing ? '비교로 복귀' : '발표 재생 ▷'}
                </button>
            </div>
            <p className="sr-notice">
                {warnings.join(' ')} 월 선택·회차의 집계 기준을 따릅니다. 비율 차이만으로 교육 효과를 판단할 수
                없습니다.
            </p>
            <div className="sr-pair" key={slide}>
                {pair.map((r, i) => (
                    <article key={r.day}>
                        {briefing ? (
                            <b>{r.day}</b>
                        ) : (
                            <select
                                value={r.day}
                                aria-label={i ? '비교 회차' : '기준 회차'}
                                onChange={(e) => {
                                    const next = [a.day, b.day];
                                    next[i] = e.target.value;
                                    setDates(next);
                                }}
                            >
                                {rounds.map((day) => (
                                    <option key={day.day} value={day.day} disabled={day === pair[1 - i]}>
                                        {day.day}
                                    </option>
                                ))}
                            </select>
                        )}
                        <small>
                            {r.forms} 양식 · 대조 {r.checked}/{r.size}건
                        </small>
                        <strong>{rate(r)}</strong>
                        <span>
                            표현 {r.yes} / 분모 {r.total}건
                        </span>
                        {(['missing', 'blank'] as const).map((kind, j) => {
                            const n = r[kind].length;
                            if (briefing && slide <= j) return null;
                            const bar = (
                                <>
                                    <span>
                                        {labels[kind]}{' '}
                                        <b>
                                            {n}건{!briefing && n ? ' ↗' : ''}
                                        </b>
                                    </span>
                                    <i>
                                        <em style={{ width: (100 * n) / max + '%' }} />
                                    </i>
                                </>
                            );
                            return briefing ? (
                                <div key={kind} className={'sr-bar ' + kind}>
                                    {bar}
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    className={'sr-bar ' + kind}
                                    key={kind}
                                    disabled={!n}
                                    onClick={() => inspect(kind, r.day)}
                                >
                                    {bar}
                                </button>
                            );
                        })}
                        {(!briefing || slide === 2) && (
                            <small>그 밖의 분모 제외 {r.size - r.total - r.blank.length}건</small>
                        )}
                    </article>
                ))}
            </div>
            <p aria-live="polite">
                {slide === 0
                    ? '위험표현은 체크와 위험 단어가 함께 있어도 한 건으로 셉니다.'
                    : slide === 1
                      ? '표현 미확인 기록은 원문과 번역, 체크 판독을 함께 확인하세요.'
                      : '두 항목을 모두 살펴보면 ' +
                        pair.map((r) => r.day + ' ' + (r.missing.length + r.blank.length) + '건').join(', ') +
                        '입니다. 백지는 스캔 누락 여부를 확인하세요.'}
            </p>
            {briefing ? (
                <div className="sr-actions">
                    <button type="button" disabled={!slide} onClick={() => switchSlide(slide - 1)}>
                        이전
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            if (!play && slide === 2) show(0);
                            setPlay(!play);
                        }}
                    >
                        {play ? '일시정지' : slide === 2 ? '다시 재생' : '계속 재생'}
                    </button>
                    <button type="button" disabled={slide === 2} onClick={() => switchSlide(slide + 1)}>
                        다음
                    </button>
                </div>
            ) : (
                <p>
                    막대 길이는 두 회차에 같은 기준을 적용합니다. 막대를 선택하면 대상 목록이 열립니다. 발표에서는
                    집계만 표시합니다.
                </p>
            )}
        </>
    );
}

function Layer({ name, children, close }: { name: string; children: React.ReactNode; close?: () => void }) {
    const el = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = el.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    return (
        <dialog
            ref={el}
            className={close ? 'ss-modal sr-list' : 'sr-detail'}
            aria-label={name}
            onCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                close?.();
            }}
        >
            {children}
        </dialog>
    );
}

export function ReviewList({
    original,
    model,
    selection,
    close,
    openPaper,
    checked,
    filter,
}: {
    original: Map<string, Evidence>;
    model: Model;
    selection: Selection;
    close: () => void;
    openPaper?: (row: Evidence) => void;
    checked: Evidence[];
    filter: string;
}) {
    const access = useContext(StatisticsAccess);
    const saved = useMemo(() => uniqueRecords(access?.saved || []), [access?.saved]);
    const verified = useMemo(() => new Set(checked.map((r) => r.id)), [checked]);
    const [active, setActive] = useState<{ record: WorkerRecord; site: string; target: ReviewTarget }>();
    const { kind, day } = selection;
    const tasks = model.queues[kind]
        .filter((t) => !day || t.row.day === day)
        .map((t) => ({ ...t, row: original.get(t.row.id) ?? t.row }));
    const [initial] = useState(tasks.length);
    const [limit, more] = useState(30);
    const [changed, notify] = useState(false);
    const current = (r: WorkerRecord, site: string) =>
        !!access && saved.get(r.id) === r && model.index.get(r.id) === r && matchesSite(r, site, access.site);
    const valid = active && current(active.record, active.site) && model.scoped.includes(active.record);
    useEffect(() => {
        if (active && !valid) {
            setActive(undefined);
            notify(true);
        }
    }, [active, valid]);
    const open = (task: Task, link = false) => {
        const { row, event, request } = task;
        const r = model.index.get(row.id);
        const allowed = access && r && r.id === row.id && current(r, row.site);
        const paper = row.paper;
        const name = link ? '연결 조치 열기' : event ? '조치·재점검 열기' : request ? '요청·배정 검토' : '원본 대조';
        if (paper)
            return (
                <button
                    type="button"
                    disabled={
                        !openPaper ||
                        !access ||
                        (access.site !== undefined && (!access.site || row.site !== access.site))
                    }
                    onClick={() => openPaper?.(row)}
                >
                    {paper.hasImage ? '원본 대조' : '이미지 없음 · 판독문 확인'}
                </button>
            );
        if (!allowed)
            return (
                <small>
                    {!access
                        ? '관리자 확인이 필요합니다.'
                        : !r || r !== saved.get(row.id)
                          ? '저장본과 일치하지 않습니다. 위험성평가 분석에서 해당 원본을 확인하세요.'
                          : '현장 범위를 확인하세요.'}
                </small>
            );
        return (
            <button
                type="button"
                onClick={() =>
                    setActive({
                        record: r,
                        site: row.site,
                        target: { question: event?.questionNumber ?? (request ? 4 : undefined), caseId: event?.caseId },
                    })
                }
            >
                {name === '원본 대조' && (!r.originalImage || r.originalImage.length <= 50)
                    ? '이미지 없음 · 판독문 확인'
                    : name}{' '}
                ↗
            </button>
        );
    };
    const title = labels[kind] + ' ' + tasks.length + '건';
    return (
        <>
            <Layer name="통계 검토 목록" close={close}>
                <div className="ss-shell">
                    <div className="ss-top">
                        <b>{title}</b>
                        <button type="button" onClick={close}>
                            통계로 복귀 ×
                        </button>
                    </div>
                    <div className="ss-main">
                        <p>
                            {day || '선택 기간'} · {filter === 'ok' ? '대조·승인만' : '대조 전 포함'} · 원본에는
                            개인정보가 있습니다. 개인 화면에서 확인하세요.
                        </p>
                        {(initial !== tasks.length || changed) && (
                            <p role="status" className="sr-notice">
                                최신 기록과 접근 범위로 다시 집계했습니다. {initial}건 → {tasks.length}건
                            </p>
                        )}
                        {!tasks.length && <p>현재 조건에 해당하는 기록이 없습니다.</p>}
                        {tasks.slice(0, limit).map((t, i) => {
                            const { row, event } = t;
                            const linked = t.request ? model.links.get(row.id) : undefined;
                            return (
                                <div className="sr-item" key={i}>
                                    <div>
                                        <b>
                                            {i + 1}.　{row.day} · {formName(row.form)} 양식
                                        </b>
                                        <small>
                                            {verified.has(row.id) ? '대조·승인' : '대조 전'}
                                            {kind === 'suggestions'
                                                ? row.request === true
                                                    ? ' · 건의 확인'
                                                    : ' · 원문 확인 대기'
                                                : ''}
                                            {row.page ? ' · ' + row.page + '쪽' : ''}
                                            {event
                                                ? ' · Q' +
                                                  event.questionNumber +
                                                  ' · ' +
                                                  FOLLOWUP_STATUS_LABELS[event.status] +
                                                  ' · ' +
                                                  (String(event.owner ?? '').trim() ? '담당 지정' : '담당 미지정') +
                                                  ' · ' +
                                                  (event.dueDate || '기한 미지정')
                                                : ''}
                                        </small>
                                    </div>
                                    {linked?.length ? (
                                        <>
                                            {open({ row })}
                                            {linked.map((task, j) => (
                                                <React.Fragment key={j}>{open(task, true)}</React.Fragment>
                                            ))}
                                        </>
                                    ) : (
                                        open(t)
                                    )}
                                </div>
                            );
                        })}
                        {tasks.length > limit && (
                            <button type="button" onClick={() => more(limit + 30)}>
                                30건 더 보기
                            </button>
                        )}
                    </div>
                </div>
            </Layer>
            {active && valid && access && (
                <Layer name="기록 원본과 현장 조치">
                    <Suspense fallback={<p>기록을 불러오고 있습니다…</p>}>
                        {access.detail(
                            active.record,
                            model.scoped.filter(
                                (r) => current(r, active.site) && (active.site !== '미지정' || r === active.record),
                            ),
                            active.target,
                            () => setActive(undefined),
                        )}
                    </Suspense>
                </Layer>
            )}
        </>
    );
}
