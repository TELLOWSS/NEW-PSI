import React, { useMemo, useState } from 'react';
import './EvidenceStudio.css';
import type { WorkerRecord } from '../../types';
import {
    applyConfirmedWorkerUuidGroups,
    buildCandidateWorkerLinkGroups,
    buildExecutiveAnalyticsMarkdown,
    buildHierarchicalAnalyticsCsv,
    buildHierarchicalSafetyAnalysis,
    type CandidateWorkerLinkGroup,
    type IdentityLinkMode,
    type MonthlyProgressionPoint,
    type SiteVerdictTier,
    type TradeAnalyticsSummary,
    type TradeVerdictTier,
    type WorkerCohort,
    type WorkerTrajectorySummary,
} from '../../utils/hierarchicalSafetyAnalytics';
import { emitPsiToast } from '../../utils/psiToast';
import { requestPsiConfirm } from '../../utils/psiConfirm';
import { exportHierarchicalAnalyticsPptx } from '../../utils/hierarchicalAnalyticsPptx';
import { renderRiskTopographyPngDataUrl } from '../charts/RiskTopographyBlueprint';

type StudioTab = 'site' | 'trade' | 'nationality' | 'worker' | 'all';
type WorkerSortMode = 'priority' | 'recent' | 'growth';

export interface HierarchicalSafetyIntelligenceStudioProps {
    records: readonly WorkerRecord[];
    allRecordsCount?: number;
    onOpenRecord?: (record: WorkerRecord) => void;
    onCommitWorkerUuidLinks?: (updatedRecords: WorkerRecord[]) => Promise<number>;
    compact?: boolean;
}

const SITE_TIER_STYLE: Record<SiteVerdictTier, { badge: string; ring: string; border: string; bar: string }> = {
    stable: {
        badge: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200',
        ring: '#10b981',
        border: 'border-emerald-200/80 dark:border-emerald-500/30',
        bar: 'bg-emerald-500',
    },
    watch: {
        badge: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200',
        ring: '#f59e0b',
        border: 'border-amber-200/80 dark:border-amber-500/30',
        bar: 'bg-amber-500',
    },
    intervene: {
        badge: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200',
        ring: '#f43f5e',
        border: 'border-rose-200/80 dark:border-rose-500/30',
        bar: 'bg-rose-500',
    },
};

const TRADE_TIER_STYLE: Record<TradeVerdictTier, { badge: string; fill: string; stroke: string; text: string }> = {
    leveled_up: {
        badge: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200',
        fill: '#10b981',
        stroke: '#047857',
        text: 'text-emerald-700 dark:text-emerald-300',
    },
    gap_warning: {
        badge: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200',
        fill: '#f59e0b',
        stroke: '#b45309',
        text: 'text-amber-700 dark:text-amber-300',
    },
    declining: {
        badge: 'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-500/40 dark:bg-orange-950/50 dark:text-orange-200',
        fill: '#f97316',
        stroke: '#c2410c',
        text: 'text-orange-700 dark:text-orange-300',
    },
    urgent_tbm: {
        badge: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200',
        fill: '#f43f5e',
        stroke: '#be123c',
        text: 'text-rose-700 dark:text-rose-300',
    },
};

const COHORT_META: Record<WorkerCohort, { label: string; color: string; pill: string; bar: string }> = {
    immediate_care: {
        label: '즉시 보호·면담',
        color: '#f43f5e',
        pill: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200',
        bar: 'bg-rose-500',
    },
    drop_alert: {
        label: '급락 주의',
        color: '#f97316',
        pill: 'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-500/40 dark:bg-orange-950/50 dark:text-orange-200',
        bar: 'bg-orange-500',
    },
    coaching_unsubmitted: {
        label: '미제출 사유 확인',
        color: '#eab308',
        pill: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200',
        bar: 'bg-amber-400',
    },
    rising_growth: {
        label: '성장 상승형',
        color: '#10b981',
        pill: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200',
        bar: 'bg-emerald-500',
    },
    steady_stable: {
        label: '안정 정착',
        color: '#6366f1',
        pill: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-200',
        bar: 'bg-indigo-500',
    },
};

const UliRingGauge: React.FC<{ value: number; tier: SiteVerdictTier }> = ({ value, tier }) => {
    const size = 112;
    const stroke = 10;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.min(100, Math.max(0, value));
    const offset = circumference - (clamped / 100) * circumference;
    const color = SITE_TIER_STYLE[tier].ring;

    return (
        <div className="relative flex h-[112px] w-[112px] shrink-0 items-center justify-center">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
                <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-slate-200 dark:text-slate-700" />
                <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={color}
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    style={{ transition: 'stroke-dashoffset 450ms ease' }}
                />
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[10px] font-black text-slate-500 dark:text-slate-400">점수 분포 지수</span>
                <span className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">{clamped.toFixed(1)}</span>
            </div>
        </div>
    );
};

// Measure the card itself. A two-column desktop panel can be narrower than a tablet.
function useChartWidth() {
    const ref = React.useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(320);
    React.useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const resize = () => setWidth(Math.min(820, Math.max(210, el.clientWidth)));
        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);
    return {ref, width};
}

function ChartPicker({label, options, index, choose}:{
    label: string; options: string[]; index: number; choose: (index: number) => void;
}) {
    return <div className="psi-chart-picker">
        <button type="button" aria-label={'이전 '+label} disabled={index===0} onClick={()=>choose(index-1)}>‹</button>
        <div className="psi-chart-option">
            <span aria-hidden="true">{options[index]}</span>
            <small aria-hidden="true">{index+1} / {options.length}　⌄</small>
            <select aria-label={label+' 선택'} value={index} onChange={e=>choose(Number(e.target.value))}>
                {options.map((text,i)=><option key={text} value={i}>{text} ({i+1}/{options.length})</option>)}
            </select>
        </div>
        <button type="button" aria-label={'다음 '+label} disabled={index>=options.length-1} onClick={()=>choose(index+1)}>›</button>
    </div>;
}

const DualLayerProgressionChart: React.FC<{ series: MonthlyProgressionPoint[] }> = ({ series }) => {
    const {ref,width} = useChartWidth();
    const [picked, pick] = useState('');
    const [hover, setHover] = useState('');
    if (series.length === 0) {
        return <div ref={ref} className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-slate-300 text-xs font-bold text-slate-400 dark:border-slate-700">시계열 추이를 표시할 월별 기록이 없습니다.</div>;
    }

    const match = series.findIndex(p=>p.month===(hover||picked));
    const hoverIndex = match<0 ? series.length-1 : match;
    const upperHeight = 190;
    const lowerHeight = 68;
    const padL = 32;
    const padR = 24;
    const padT = 18;
    const padB = 22;
    const plotW = width - padL - padR;
    const upperPlotH = upperHeight - padT - padB;
    const xAt = (idx: number) => series.length === 1 ? padL + plotW / 2 : padL + (idx / (series.length - 1)) * plotW;
    const yScore = (score: number) => padT + upperPlotH - (Math.min(100, Math.max(0, score)) / 100) * upperPlotH;

    const meanPts = series.map((p, i) => ({ x: xAt(i), y: yScore(p.mean), p }));
    const subPts = series.map((p, i) => ({ x: xAt(i), y: yScore(p.submittedMean), p }));
    const ribbonTop = series.map((p, i) => `${xAt(i)},${yScore(p.mean + p.stdDev * 0.5)}`);
    const ribbonBottom = [...series].reverse().map((p, i) => `${xAt(series.length - 1 - i)},${yScore(p.mean - p.stdDev * 0.5)}`);
    const meanLine = meanPts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
    const subLine = subPts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
    const areaPath = meanPts.length > 1
        ? `${meanLine} L ${meanPts[meanPts.length - 1].x.toFixed(1)} ${(padT + upperPlotH).toFixed(1)} L ${meanPts[0].x.toFixed(1)} ${(padT + upperPlotH).toFixed(1)} Z`
        : '';

    const active = series[hoverIndex];
    const slot = plotW / Math.max(1,series.length-1);
    const barW = Math.min(32, slot * .6);
    const skip = Math.max(1, Math.ceil(52/slot));

    return (
        <div ref={ref} className="space-y-3 psi-month-trend">
            <ChartPicker label="분석 월" options={series.map(p=>p.month)} index={hoverIndex}
                choose={i=>{setHover('');pick(series[i].month)}}/>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 font-bold text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-indigo-600" />전체 평균</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-emerald-500" />제출자 평균</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded bg-indigo-500/20" />편차 범위 (±0.5σ)</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose-500/75" />우선지원 비중</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />참여율</span>
                </div>
                {active && (
                    <div role="status" className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 font-bold text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-200 tabular-nums">
                        {active.month} · 평균 {active.mean}점 (제출 {active.submittedMean}점) · σ={active.stdDev} · 참여율 {active.participationRate}% · 우선지원 {active.highRiskRate}%
                    </div>
                )}
            </div>

            <div>
                <svg onPointerLeave={()=>setHover('')} viewBox={`0 0 ${width} ${upperHeight + lowerHeight}`} className="psi-fit-plot" role="img" aria-label="월별 점수 분포 추이 및 참여율 그래프">
                    <defs>
                        <linearGradient id="psi-uli-area" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.02" />
                        </linearGradient>
                    </defs>

                    {[0, 25, 50, 75, 100].map((tick) => {
                        const y = yScore(tick);
                        return (
                            <g key={tick}>
                                <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="currentColor" strokeOpacity="0.1" className="text-slate-400" />
                                <text x={padL - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-bold">{tick}</text>
                            </g>
                        );
                    })}

                    {series.length > 1 && (
                        <>
                            <polygon points={[...ribbonTop, ...ribbonBottom].join(' ')} fill="#6366f1" fillOpacity="0.12" />
                            <path d={areaPath} fill="url(#psi-uli-area)" />
                            <path d={subLine} fill="none" stroke="#10b981" strokeWidth={2} strokeDasharray="5 4" />
                            <path d={meanLine} fill="none" stroke="#4f46e5" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
                        </>
                    )}

                    {meanPts.map((pt, idx) => {
                        const isHovered = hoverIndex === idx;
                        return (
                            <g
                                key={pt.p.month}
                                onPointerEnter={e=>{if(e.pointerType==='mouse')setHover(pt.p.month)}}
                                onClick={()=>{pick(pt.p.month);setHover('')}}
                                className="cursor-pointer"
                            >
                                <rect x={pt.x - Math.min(24, slot/2)} y={padT} width={Math.min(48,slot)} height={upperHeight + lowerHeight - padT} fill="transparent" />
                                {isHovered && (
                                    <line x1={pt.x} y1={padT} x2={pt.x} y2={upperHeight + lowerHeight - 18} stroke="#6366f1" strokeOpacity="0.3" strokeDasharray="3 3" />
                                )}
                                <circle cx={pt.x} cy={subPts[idx].y} r={isHovered ? 4.5 : 3} fill="#10b981" />
                                <circle cx={pt.x} cy={pt.y} r={isHovered ? 6 : 4.2} fill="#4f46e5" stroke="#fff" strokeWidth={1.8} />

                                {/* Lower synchronized bar: participation (bg) & high-risk ratio (overlay) */}
                                <rect
                                    x={pt.x - barW / 2}
                                    y={upperHeight + 4 + (38 * (1 - pt.p.participationRate / 100))}
                                    width={barW}
                                    height={Math.max(2, (38 * pt.p.participationRate) / 100)}
                                    rx={3}
                                    fill="#38bdf8"
                                    fillOpacity={isHovered ? 0.9 : 0.45}
                                />
                                <rect
                                    x={pt.x - barW / 2}
                                    y={upperHeight + 4 + (38 * (1 - pt.p.highRiskRate / 100))}
                                    width={barW * 0.42}
                                    height={Math.max(1, (38 * pt.p.highRiskRate) / 100)}
                                    rx={2}
                                    fill="#f43f5e"
                                    fillOpacity={0.85}
                                />
                                {(idx===series.length-1 || (idx%skip===0 && idx+skip<series.length)) && <text x={pt.x} y={upperHeight + 56} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-bold">
                                    {pt.p.month.slice(2)}
                                </text>}
                            </g>
                        );
                    })}
                </svg>
            </div>
        </div>
    );
};

const TradeQuadrantBubbleChart: React.FC<{
    trades: TradeAnalyticsSummary[];
    activeTradeFilter: string;
    onSelectTrade: (trade: string) => void;
    intermediateMin: number;
}> = ({ trades, activeTradeFilter, onSelectTrade, intermediateMin }) => {
    const {ref,width} = useChartWidth();
    const [picked, pick] = useState(activeTradeFilter);
    const [hover, setHover] = useState('');
    const activeIndex = Math.max(0,trades.findIndex(t=>t.trade===(hover || picked)));
    const selected = trades[activeIndex];
    if (!selected) return <div ref={ref} className="py-8 text-center text-sm">표시할 공종 데이터가 없습니다.</div>;

    const height = Math.round(Math.max(216, Math.min(366, width * .73)));
    const padL = 42, padR = 24, padT = 24, padB = 42;
    const plotW = width - padL - padR, plotH = height - padT - padB;
    const maxWorkers = Math.max(1, ...trades.map(t=>t.workerCount));
    const xAt = (mean:number) => padL + Math.min(100, Math.max(0, mean)) / 100 * plotW;
    const yAt = (stab:number) => padT + plotH - Math.min(100, Math.max(0, stab)) / 100 * plotH;
    const midX = xAt(Math.max(55, intermediateMin)), midY = yAt(52);
    const marked = TRADE_TIER_STYLE[selected.verdictTier];
    const zones: Array<[number, number, number, number, string]> = [
        [padL,padT,midX,midY,'#3b82f6'], [midX,padT,xAt(100),midY,'#10b981'],
        [padL,midY,midX,yAt(0),'#f43f5e'], [midX,midY,xAt(100),yAt(0),'#f59e0b'],
    ];
    const radius = (t:TradeAnalyticsSummary) => Math.max(5,Math.sqrt(t.workerCount/maxWorkers)*Math.min(18,width/20));
    // Paint the focused point last. Coincident points retain their real coordinates.
    const ordered = [...trades.filter(t=>t!==selected).sort((a,b)=>b.workerCount-a.workerCount),selected];
    // Labels may move to a free slot, the measured data points never move.
    const labels:{name:string;x:number;y:number;half:number;active:boolean}[]=[];
    const points=ordered.map(t=>({x:xAt(t.mean),y:yAt(t.stabilityIndex),r:radius(t)+(t===selected?5:1)}));
    for (const trade of [...ordered].reverse()) {
        const active=trade===selected;
        const half=Array.from(trade.trade).length*6.5+5;
        if(half>plotW*.37) continue; // long names are shown in full in the readout
        const x=Math.max(padL+half,Math.min(width-padR-half,xAt(trade.mean)));
        for (const dir of [-1,1]){
            const y=yAt(trade.stabilityIndex)+dir*(radius(trade)+17);
            if(y<11 || y>height-39)continue;
            if(labels.some(l=>Math.abs(x-l.x)<half+l.half && Math.abs(y-l.y)<21))continue;
            if(points.some(p=>Math.abs(p.x-x)<half+p.r && Math.abs(p.y-y)<10+p.r))continue;
            labels.push({name:trade.trade,x,y,half,active});
            break;
        }
    }
    return <div ref={ref} className="psi-matrix">
        <ChartPicker label="비교 공종" options={trades.map(t=>t.trade)} index={activeIndex}
            choose={i=>{setHover('');pick(trades[i].trade)}}/>
        <div className="psi-matrix-caption"><b>편차 안정성 ↑</b><span>원 크기 · 근로자 수</span></div>
        <svg viewBox={`0 0 ${width} ${height}`} className="psi-fit-plot" role="img"
            aria-label="공종별 평균 및 편차 안정성 4분면 버블 차트" onPointerLeave={()=>setHover('')}>
            {zones.map(([x,y,end,bottom,color])=>
                <rect key={color} x={x} y={y} width={end-x} height={bottom-y} fill={color} fillOpacity=".085"/>)}
            {[0,25,50,75,100].map(v=><g key={v}>
                <path d={`M${xAt(v)},${padT}v${plotH} M${padL},${yAt(v)}h${plotW}`} stroke="currentColor" opacity=".1"/>
                <text x={xAt(v)} y={height-13} textAnchor="middle">{v}</text>
                <text x={padL-20} y={yAt(v)+4} textAnchor="middle">{v}</text>
            </g>)}
            <path d={`M${midX},${padT}v${plotH} M${padL},${midY}h${plotW}`} stroke="currentColor" opacity=".48" strokeDasharray="4 4"/>
            <path d={`M${padL},${yAt(selected.stabilityIndex)}H${xAt(selected.mean)}V${yAt(0)}`} stroke={marked.stroke} strokeDasharray="2 3" fill="none"/>
            {ordered.map(t=>{
                const style=TRADE_TIER_STYLE[t.verdictTier], active=t===selected, r=radius(t);
                return <g key={t.trade} transform={`translate(${xAt(t.mean)} ${yAt(t.stabilityIndex)})`}
                    className="cursor-pointer" onClick={()=>{pick(t.trade);setHover('')}}
                    onPointerEnter={e=>{if(e.pointerType==='mouse')setHover(t.trade)}}>
                    {active && <circle r={r+4} fill="none" stroke="currentColor" strokeWidth="1.6" pointerEvents="none"/>}
                    <circle r={r} fill={style.fill} fillOpacity={active?1:.44} stroke={style.stroke} strokeWidth="1.4"/>
                    {active && <circle r="2.8" fill="white" pointerEvents="none"/>}
                    <title>{t.trade} · 평균 {t.mean} · 안정성 {t.stabilityIndex} · {t.workerCount}명</title>
                </g>;
            })}
            {labels.map(l=><g key={l.name} pointerEvents="none">
                {l.active && <rect x={l.x-l.half} y={l.y-10} width={l.half*2} height={20} rx={6} fill="var(--plot-text)"/>}
                <text x={l.x} y={l.y+4} textAnchor="middle" style={{fill:l.active?'var(--plot-base)':'var(--plot-muted)',fontWeight:800}}>{l.name}</text>
            </g>)}
        </svg>
        <p className="text-center text-xs font-bold">평균 위험인식 신호 (점) →</p>
        <div className="psi-matrix-readout" aria-live="polite" aria-atomic="true">
            <div><strong>{selected.trade}</strong><span>{selected.workerCount}명 · {selected.recordCount}건</span></div>
            <dl>{[['평균',selected.mean],['안정성',selected.stabilityIndex],['표준편차',selected.stdDev]].map(([label,n])=>
                <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>
            <b className={marked.text}>{selected.verdictLabel}</b>
            <p>{selected.recommendedAction}</p>
            <button type="button" onClick={()=>onSelectTrade(selected.trade)}>선택 공종 근로자 보기 →</button>
        </div>
        <details className="psi-plot-guide"><summary>그래프 읽는 법</summary>
            <p>오른쪽일수록 평균 점수가 높고, 위로 갈수록 점수가 고르게 분포합니다. 점선 기준은 평균 {Math.max(55,intermediateMin)}점과 안정성 52입니다.</p>
            <p>원이나 위 목록에서 공종을 고르세요. 같은 위치에 겹친 공종도 화살표로 하나씩 확인할 수 있습니다.</p>
        </details>
    </div>;
};

const MiniSparkline: React.FC<{ values: number[]; color: string }> = ({ values, color }) => {
    const width = 92;
    const height = 28;
    if (values.length === 0) return <span className="text-[10px] text-slate-400">-</span>;
    if (values.length === 1) {
        return (
            <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
                <circle cx={width / 2} cy={height - 4 - (Math.min(100, Math.max(0, values[0])) / 100) * (height - 8)} r={3.5} fill={color} />
            </svg>
        );
    }
    const pts = values.map((v, i) => ({
        x: 6 + (i / (values.length - 1)) * (width - 12),
        y: height - 5 - (Math.min(100, Math.max(0, v)) / 100) * (height - 10),
    }));
    const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    return (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            <circle cx={pts[0].x} cy={pts[0].y} r={2.2} fill={color} fillOpacity={0.55} />
            <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r={3.2} fill={color} />
        </svg>
    );
};

const BoxWhiskerBar: React.FC<{ trade: TradeAnalyticsSummary }> = ({ trade }) => {
    const width = 220;
    const height = 28;
    const pad = 8;
    const xAt = (v: number) => pad + (Math.min(100, Math.max(0, v)) / 100) * (width - pad * 2);
    const fill = TRADE_TIER_STYLE[trade.verdictTier].fill;
    return (
        <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="max-w-[260px]" aria-label={`${trade.trade} 점수 분포 ${trade.min}~${trade.max}`}>
            <line x1={pad} y1={14} x2={width - pad} y2={14} stroke="currentColor" strokeOpacity="0.16" strokeWidth={2} className="text-slate-400" />
            <line x1={xAt(trade.min)} y1={14} x2={xAt(trade.max)} y2={14} stroke={fill} strokeWidth={2} />
            <line x1={xAt(trade.min)} y1={9} x2={xAt(trade.min)} y2={19} stroke={fill} strokeWidth={2} />
            <line x1={xAt(trade.max)} y1={9} x2={xAt(trade.max)} y2={19} stroke={fill} strokeWidth={2} />
            <rect x={xAt(trade.p25)} y={7} width={Math.max(3, xAt(trade.p75) - xAt(trade.p25))} height={14} rx={3} fill={fill} fillOpacity={0.35} stroke={fill} strokeWidth={1.5} />
            <line x1={xAt(trade.median)} y1={6} x2={xAt(trade.median)} y2={22} stroke="#0f172a" strokeWidth={2} />
            <polygon points={`${xAt(trade.mean)},5 ${xAt(trade.mean) + 4},14 ${xAt(trade.mean)},23 ${xAt(trade.mean) - 4},14`} fill={fill} stroke="#fff" strokeWidth={0.8} />
        </svg>
    );
};

export const HierarchicalSafetyIntelligenceStudio: React.FC<HierarchicalSafetyIntelligenceStudioProps> = ({
    records,
    allRecordsCount,
    onOpenRecord,
    onCommitWorkerUuidLinks,
    compact = false,
}) => {
    const [activeTab, setActiveTab] = useState<StudioTab>('all');
    const [siteFilter, setSiteFilter] = useState<string>('all');
    const [tradeFilter, setTradeFilter] = useState<string>('all');
    const [cohortFilter, setCohortFilter] = useState<WorkerCohort | 'all'>('all');
    const [identityLinkMode, setIdentityLinkMode] = useState<IdentityLinkMode>('confirmed');
    const [isReconcileOpen, setIsReconcileOpen] = useState(false);
    const [selectedCandidateKeys, setSelectedCandidateKeys] = useState<string[]>([]);
    const [isCommittingLinks, setIsCommittingLinks] = useState(false);
    const [isExportingPptx, setIsExportingPptx] = useState(false);
    const [showEveryTrade,setShowEveryTrade] = useState(false);
    const workerPanel = React.useRef<HTMLDivElement>(null);
    const openTrade = (name:string) => {
        setTradeFilter(name);
        setCohortFilter('all');
        setWorkerSearch('');
        setWorkerLimit(24);
        setActiveTab('worker');
        requestAnimationFrame(()=>{
            workerPanel.current?.focus({preventScroll:true});
            workerPanel.current?.scrollIntoView({block:'start'});
        });
    };
    const [workerSearch, setWorkerSearch] = useState('');
    const [workerSort, setWorkerSort] = useState<WorkerSortMode>('priority');
    const [workerLimit, setWorkerLimit] = useState(24);

    const analysis = useMemo(
        () => buildHierarchicalSafetyAnalysis(records, { siteFilter, tradeFilter, identityLinkMode }),
        [records, siteFilter, tradeFilter, identityLinkMode],
    );

    const candidateGroups = useMemo<CandidateWorkerLinkGroup[]>(
        () => buildCandidateWorkerLinkGroups(records),
        [records],
    );

    const openReconcilePanel = () => {
        if (!isReconcileOpen) {
            setSelectedCandidateKeys(
                candidateGroups.filter((g) => !g.hasTradeVariation).map((g) => g.candidateKey),
            );
        }
        setIsReconcileOpen((prev) => !prev);
    };

    const toggleCandidateKey = (key: string) => {
        setSelectedCandidateKeys((prev) =>
            prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
        );
    };

    const handleCommitReconciliation = async () => {
        if (!onCommitWorkerUuidLinks || isCommittingLinks) return;
        const chosenGroups = candidateGroups.filter((g) => selectedCandidateKeys.includes(g.candidateKey));
        if (chosenGroups.length === 0) {
            emitPsiToast({ title: '확정할 후보 그룹을 선택해 주세요', tone: 'warning' });
            return;
        }
        const multiTradeCount = chosenGroups.filter((g) => g.hasTradeVariation).length;
        const totalAffected = chosenGroups.reduce((acc, g) => acc + g.recordCount, 0);
        const confirmed = await requestPsiConfirm({
            title: '동일인 UUID 영구 확정',
            message: `선택한 ${chosenGroups.length}명(총 ${totalAffected}건)에 동일인 식별자(UUID)를 영구 저장합니다.${multiTradeCount > 0 ? `\n\n주의: 공종 변동이 포함된 후보 ${multiTradeCount}명이 선택되었습니다. 동명이인 여부를 확인해 주세요.` : ''}\n\n저장 후에는 확정 ID 기준에서도 다월 성장 궤적이 자동 연결됩니다.`,
            confirmLabel: '영구 확정 저장',
            tone: multiTradeCount > 0 ? 'warning' : 'default',
        });
        if (!confirmed) return;

        setIsCommittingLinks(true);
        try {
            const updatedRecords = applyConfirmedWorkerUuidGroups(records, chosenGroups);
            const savedCount = await onCommitWorkerUuidLinks(updatedRecords);
            setIdentityLinkMode('confirmed');
            setIsReconcileOpen(false);
            setSelectedCandidateKeys([]);
            emitPsiToast({
                title: '동일인 UUID 영구 확정 완료',
                detail: `${chosenGroups.length}명 · ${savedCount}건이 확정 ID 기준으로 영구 연결되었습니다.`,
                tone: 'success',
                durationMs: 5000,
            });
        } catch (error) {
            emitPsiToast({
                title: 'UUID 영구 확정 저장 실패',
                detail: error instanceof Error ? error.message : '저장 중 오류가 발생했습니다.',
                tone: 'danger',
                durationMs: 6000,
            });
        } finally {
            setIsCommittingLinks(false);
        }
    };

    const handleDownloadCsv = () => {
        const csv = buildHierarchicalAnalyticsCsv(analysis);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `PSI_자율판단통계_${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        emitPsiToast({ title: '통계 CSV를 저장했습니다', detail: link.download, tone: 'success' });
    };

    const handleCopyExecutiveSummary = async () => {
        const text = buildExecutiveAnalyticsMarkdown(analysis);
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                emitPsiToast({ title: '경영진 요약 보고문을 복사했습니다', detail: '회의자료나 보고서에 바로 붙여 넣을 수 있습니다.', tone: 'success' });
                return;
            }
            emitPsiToast({ title: '클립보드 복사를 지원하지 않는 환경입니다', tone: 'warning' });
        } catch {
            emitPsiToast({ title: '복사 권한을 확인해 주세요', tone: 'warning' });
        }
    };

    const handleExportPptx = async () => {
        if (isExportingPptx) return;
        setIsExportingPptx(true);
        try {
            const topo = renderRiskTopographyPngDataUrl(records, 'trade-hazard', { isDark: false });
            const peak0 = topo?.model.peaks[0];
            const fileName = await exportHierarchicalAnalyticsPptx(analysis, topo ? {
                topography: {
                    imageDataUrl: topo.dataUrl,
                    title: topo.model.title,
                    scopeText: topo.model.narrative.scopeText,
                    volumeText: topo.model.narrative.volumeText,
                    shadowRiskText: topo.model.narrative.shadowText,
                    peakLabel: peak0 ? `${peak0.xLabel} × ${peak0.yLabel} (${peak0.count}건)` : undefined,
                },
            } : undefined);
            emitPsiToast({
                title: '경영진 보고 PPTX를 저장했습니다',
                detail: `${fileName} (위험 밀도 지형도 슬라이드 포함)`,
                tone: 'success',
                durationMs: 5000,
            });
        } catch (error) {
            emitPsiToast({
                title: 'PPTX 생성 중 오류가 발생했습니다',
                detail: error instanceof Error ? error.message : '다시 시도해 주세요.',
                tone: 'danger',
                durationMs: 5500,
            });
        } finally {
            setIsExportingPptx(false);
        }
    };

    const visibleWorkers = useMemo(() => {
        const query = workerSearch.trim().toLowerCase();
        const filtered = analysis.workers.filter((worker) => {
            if (cohortFilter !== 'all' && worker.cohort !== cohortFilter) return false;
            if (!query) return true;
            return `${worker.name} ${worker.jobField} ${worker.siteName} ${worker.nationality}`.toLowerCase().includes(query);
        });
        if (workerSort === 'recent') {
            return [...filtered].sort((a, b) => b.latestDate.localeCompare(a.latestDate) || a.latestScore - b.latestScore);
        }
        if (workerSort === 'growth') {
            return [...filtered].sort((a, b) => b.deltaScore - a.deltaScore || b.assessmentCount - a.assessmentCount);
        }
        return filtered;
    }, [analysis.workers, cohortFilter, workerSearch, workerSort]);

    const { executiveVerdict: ev } = analysis;
    const overallStyle = SITE_TIER_STYLE[ev.overallTier];
    const hasActiveFilter = workerSearch!=='' || siteFilter !== 'all' || tradeFilter !== 'all' || cohortFilter !== 'all';

    const handlePriorityAction = (action: typeof ev.priorityActions[number]) => {
        if (action.targetSite) {
            setSiteFilter(action.targetSite);
            setActiveTab('site');
        } else if (action.targetTrade) {
            setTradeFilter(action.targetTrade);
            setActiveTab('trade');
        } else if (action.targetCohort) {
            setCohortFilter(action.targetCohort);
            setActiveTab('worker');
        }
    };

    const tabs: Array<{ id: StudioTab; label: string }> = [
        { id: 'all', label: '전체 통합 보기' },
        { id: 'site', label: `현장별 종합 (${analysis.sites.length})` },
        { id: 'trade', label: `공종별 편차 (${analysis.trades.length})` },
        { id: 'nationality', label: `국적별 격차 (${analysis.nationalities.length})` },
        { id: 'worker', label: `근로자별 궤적 (${analysis.workers.length})` },
    ];

    const showSite = activeTab === 'all' || activeTab === 'site';
    const showTrade = activeTab === 'all' || activeTab === 'trade';
    const showNationality = activeTab === 'all' || activeTab === 'nationality';
    const showWorker = activeTab === 'all' || activeTab === 'worker';
    const { linkageDiagnostics: ld, domesticVsForeignSummary: df } = analysis;

    return (
        <section
            data-psi-intelligence-studio="true"
            className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
            {/* Autonomous Executive Verdict Header */}
            <div className={`rounded-2xl border p-4 sm:p-6 ${overallStyle.border} bg-gradient-to-br from-slate-50 to-white dark:from-slate-800/80 dark:to-slate-900`}>
                <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center min-w-0">
                        <UliRingGauge value={ev.upwardLevelingIndex} tier={ev.overallTier} />
                        <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-black ${overallStyle.badge}`}>
                                    자율 판단 · {ev.overallLabel}
                                </span>
                                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                    표본 신뢰도: {ev.sampleConfidence} ({analysis.totalRecords.toLocaleString()}건 / {analysis.totalWorkers.toLocaleString()}명)
                                </span>
                                {typeof allRecordsCount === 'number' && allRecordsCount > analysis.totalRecords && (
                                    <span className="text-[11px] font-bold text-slate-400">
                                        전체 보유 {allRecordsCount.toLocaleString()}건 중 기간 필터 적용
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={handleDownloadCsv}
                                    className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-black text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                >
                                    통계 CSV 저장
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void handleCopyExecutiveSummary()}
                                    className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-black text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-200"
                                >
                                    경영진 요약 복사
                                </button>
                                <button
                                    type="button"
                                    disabled={isExportingPptx}
                                    onClick={() => void handleExportPptx()}
                                    className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200"
                                >
                                    {isExportingPptx ? 'PPTX 생성 중…' : '경영진 PPTX 저장'}
                                </button>
                            </div>
                            <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug">
                                {ev.headline}
                            </h3>
                            <p className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 leading-5">
                                {ev.subheadline}
                                <span className="block mt-1">점수 분포 지수는 평균과 편차의 요약입니다. 같은 사람의 변화와 실제 행동은 별도로 확인하세요.</span>
                            </p>
                        </div>
                    </div>

                    {/* Key Metrics Mini Strip */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 shrink-0">
                        <div className="rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-center dark:border-slate-700 dark:bg-slate-800/80">
                            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">평균 / 제출자</p>
                            <p className="mt-0.5 text-sm font-black text-slate-900 dark:text-white tabular-nums">{ev.averageScore} / {ev.submittedAverageScore}</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-center dark:border-slate-700 dark:bg-slate-800/80">
                            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">편차 (σ)</p>
                            <p className="mt-0.5 text-sm font-black text-indigo-700 dark:text-indigo-300 tabular-nums">{ev.stdDev}</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-center dark:border-slate-700 dark:bg-slate-800/80">
                            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">참여율</p>
                            <p className="mt-0.5 text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">{ev.participationRate}%</p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white/90 px-3 py-2 text-center dark:border-slate-700 dark:bg-slate-800/80">
                            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">우선지원 비중</p>
                            <p className="mt-0.5 text-sm font-black text-rose-600 dark:text-rose-300 tabular-nums">{ev.highRiskRate}%</p>
                        </div>
                    </div>
                </div>

                {/* Key Findings */}
                {!compact && ev.keyFindings.length > 0 && (
                    <ul className="mt-4 flex flex-wrap gap-2">
                        {ev.keyFindings.map((finding, idx) => (
                            <li key={idx} className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                                {finding}
                            </li>
                        ))}
                    </ul>
                )}

                {/* Priority Action Cards */}
                {ev.priorityActions.length > 0 && (
                    <div className="mt-4 grid gap-2.5 md:grid-cols-3">
                        {ev.priorityActions.map((action) => {
                            const toneClass = action.tone === 'rose'
                                ? 'border-rose-200 bg-rose-50/80 text-rose-900 hover:bg-rose-100/80 dark:border-rose-500/40 dark:bg-rose-950/35 dark:text-rose-100'
                                : action.tone === 'amber'
                                    ? 'border-amber-200 bg-amber-50/80 text-amber-900 hover:bg-amber-100/80 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100'
                                    : 'border-emerald-200 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100/80 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-100';
                            return (
                                <button
                                    key={action.id}
                                    type="button"
                                    onClick={() => handlePriorityAction(action)}
                                    className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${toneClass}`}
                                >
                                    <p className="text-xs font-black">{action.title} →</p>
                                    <p className="mt-0.5 text-[11px] font-semibold opacity-90 leading-4">{action.detail}</p>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Candidate Multi-Month Linkage Banner */}
            {(ld.hasUnlinkedMultiMonthPotential || ld.mode === 'candidate_name_nationality') && (
                <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
                    ld.mode === 'candidate_name_nationality'
                        ? 'border-indigo-300 bg-indigo-50/85 text-indigo-950 dark:border-indigo-500/40 dark:bg-indigo-950/35 dark:text-indigo-100'
                        : 'border-amber-300 bg-amber-50/85 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100'
                }`}>
                    <p className="font-bold leading-5">
                        {ld.mode === 'candidate_name_nationality'
                            ? `다월 추적 후보 연결 켜짐: 이름·국적 기준 ${ld.candidateMultiMonthWorkerCount}명의 연속 궤적을 연결했습니다. (동명이인 가능성이 있어 확정 신원은 관리자 확인이 필요합니다.)`
                            : `구형 기록지(확정 ID 미부여)에서 다월 추적 후보 ${ld.candidateMultiMonthWorkerCount}명이 감지되었습니다.`}
                    </p>
                    <div className="psi-link-actions">
                        <button
                            type="button"
                            onClick={() => setIdentityLinkMode((prev) => (prev === 'confirmed' ? 'candidate_name_nationality' : 'confirmed'))}
                            className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-black transition-colors ${
                                ld.mode === 'candidate_name_nationality'
                                    ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                                    : 'bg-amber-600 text-white hover:bg-amber-700'
                            }`}
                        >
                            {ld.mode === 'candidate_name_nationality' ? '확정 ID 기준으로 돌아가기' : '다월 추적 후보 연결 켜기 (이름·국적)'}
                        </button>
                        {onCommitWorkerUuidLinks && candidateGroups.length > 0 && (
                            <button
                                type="button"
                                onClick={openReconcilePanel}
                                className="shrink-0 rounded-xl border border-emerald-600 bg-emerald-600 px-3.5 py-2 text-xs font-black text-white transition-colors hover:bg-emerald-700"
                            >
                                {isReconcileOpen ? '검수 패널 닫기' : `후보 검수 · UUID 영구 확정 (${candidateGroups.length}명)`}
                            </button>
                        )}
                    </div>
                </div>
            )}

            {isReconcileOpen && onCommitWorkerUuidLinks && candidateGroups.length > 0 && (
                <section
                    aria-label="다월 추적 후보 UUID 영구 확정 검수"
                    className="rounded-2xl border border-emerald-300/80 bg-white p-4 shadow-sm sm:p-5 dark:border-emerald-500/40 dark:bg-slate-900"
                >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                                동일인 후보 검수 및 UUID 영구 확정
                            </h3>
                            <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                단일 공종·다월 일치 후보는 자동 선택됩니다. 공종 변동 후보는 동명이인 여부를 확인 후 체크해 주세요.
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setSelectedCandidateKeys(candidateGroups.filter((g) => !g.hasTradeVariation).map((g) => g.candidateKey))}
                                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                            >
                                단일 공종 자동 선택
                            </button>
                            <button
                                type="button"
                                onClick={() => setSelectedCandidateKeys(candidateGroups.map((g) => g.candidateKey))}
                                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                            >
                                전체 선택
                            </button>
                            <button
                                type="button"
                                onClick={() => setSelectedCandidateKeys([])}
                                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                            >
                                선택 해제
                            </button>
                            <button
                                type="button"
                                disabled={selectedCandidateKeys.length === 0 || isCommittingLinks}
                                onClick={() => { void handleCommitReconciliation(); }}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-black text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {isCommittingLinks ? '저장 중...' : `선택 ${selectedCandidateKeys.length}명 UUID 영구 확정`}
                            </button>
                        </div>
                    </div>

                    <div className="mt-3 grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
                        {candidateGroups.map((group) => {
                            const checked = selectedCandidateKeys.includes(group.candidateKey);
                            return (
                                <label
                                    key={group.candidateKey}
                                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                                        checked
                                            ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-500/60 dark:bg-emerald-950/30'
                                            : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/50'
                                    }`}
                                >
                                    <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleCandidateKey(group.candidateKey)}
                                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="block w-full text-xs font-black text-slate-900 dark:text-slate-100">{group.name}</span>
                                            <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">{group.nationality}</span>
                                            {group.hasTradeVariation && (
                                                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                                                    공종 변동 · 동명이인 확인
                                                </span>
                                            )}
                                        </div>
                                        <p className="mt-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                            {group.jobFields.join(' → ') || '미분류'} · {group.recordCount}건 ({group.monthCount}개월)
                                        </p>
                                        <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                            {group.months.join(', ')}
                                        </p>
                                    </div>
                                </label>
                            );
                        })}
                    </div>
                </section>
            )}

            {/* Scope Filter Bar + Tabs */}
            <div className="psi-studio-scope">
                <div role="tablist" aria-label="통계 분석 축 선택" className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1 sm:inline-flex dark:border-slate-700 dark:bg-slate-800">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            role="tab"
                            type="button"
                            aria-selected={activeTab === tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`rounded-xl px-3 py-2 text-xs font-black transition-all ${activeTab === tab.id
                                ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-950 dark:text-indigo-300'
                                : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-900/50'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <select
                        aria-label="현장 필터"
                        value={siteFilter}
                        onChange={(e) => setSiteFilter(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                        <option value="all">전체 현장 ({analysis.availableSites.length})</option>
                        {analysis.availableSites.map((site) => (
                            <option key={site} value={site}>{site}</option>
                        ))}
                    </select>
                    <select
                        aria-label="공종 필터"
                        value={tradeFilter}
                        onChange={(e) => setTradeFilter(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                        <option value="all">전체 공종 ({analysis.availableTrades.length})</option>
                        {analysis.availableTrades.map((trade) => (
                            <option key={trade} value={trade}>{trade}</option>
                        ))}
                    </select>
                    {hasActiveFilter && (
                        <button
                            type="button"
                            onClick={() => { setSiteFilter('all'); setTradeFilter('all'); setCohortFilter('all'); setWorkerSearch(''); setWorkerLimit(24); }}
                            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                            필터 초기화
                        </button>
                    )}
                </div>
                {(tradeFilter !== 'all' || siteFilter !== 'all') && <p className="w-full text-sm font-bold text-indigo-700 dark:text-indigo-200" role="status">
                    선택 범위　{siteFilter==='all'?'전체 현장':siteFilter} · {tradeFilter==='all'?'전체 공종':tradeFilter}
                </p>}
            </div>

            {/* 1. SITE PANEL */}
            {showSite && (
                <div className="psi-studio-block space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-700 dark:bg-slate-800/40">
                    <div>
                        <h4 className="text-base font-black text-slate-900 dark:text-white">1. 현장별 자율 진단 · 장기 추이</h4>
                        <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            전체 평균과 제출자 평균, 편차 범위, 참여율과 우선지원 비중을 한 화면에서 겹쳐서 판단합니다.
                        </p>
                    </div>

                    {analysis.sites.length > 0 && (
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                            {analysis.sites.map((site) => {
                                const style = SITE_TIER_STYLE[site.verdictTier];
                                const selected = siteFilter === site.siteName;
                                return (
                                    <button
                                        key={site.siteName}
                                        type="button"
                                        onClick={() => setSiteFilter(selected ? 'all' : site.siteName)}
                                        className={`rounded-2xl border bg-white p-4 text-left transition-all hover:shadow-md dark:bg-slate-900 ${selected ? 'ring-2 ring-indigo-500 border-indigo-400' : style.border}`}
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-sm font-black text-slate-900 dark:text-white">{site.siteName}</p>
                                                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                                    {site.recordCount.toLocaleString()}건 · {site.workerCount.toLocaleString()}명 · {site.monthCount}개월 · {site.tradeCount}개 공종
                                                </p>
                                            </div>
                                            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-black ${style.badge}`}>
                                                {site.verdictLabel}
                                            </span>
                                        </div>
                                        <div className="mt-3">
                                            <div className="flex items-center justify-between text-[11px] font-bold">
                                                <span className="text-slate-500 dark:text-slate-400">점수 분포 지수</span>
                                                <span className="text-slate-900 dark:text-white tabular-nums">{site.upwardLevelingIndex}점</span>
                                            </div>
                                            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                                <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${Math.min(100, Math.max(2, site.upwardLevelingIndex))}%` }} />
                                            </div>
                                        </div>
                                        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] font-bold">
                                            <div className="rounded-lg bg-slate-50 py-1.5 dark:bg-slate-800">
                                                <span className="block text-[10px] text-slate-400">평균</span>
                                                <span className="text-slate-800 dark:text-slate-100 tabular-nums">{site.averageScore}</span>
                                            </div>
                                            <div className="rounded-lg bg-slate-50 py-1.5 dark:bg-slate-800">
                                                <span className="block text-[10px] text-slate-400">참여율</span>
                                                <span className="text-emerald-700 dark:text-emerald-300 tabular-nums">{site.participationRate}%</span>
                                            </div>
                                            <div className="rounded-lg bg-slate-50 py-1.5 dark:bg-slate-800">
                                                <span className="block text-[10px] text-slate-400">우선지원</span>
                                                <span className="text-rose-600 dark:text-rose-300 tabular-nums">{site.highRiskRate}%</span>
                                            </div>
                                        </div>
                                        <p className="mt-2.5 text-[11px] font-semibold leading-4 text-slate-600 dark:text-slate-300">{site.rationale}</p>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                        <DualLayerProgressionChart series={analysis.monthlyOverview} />
                    </div>
                </div>
            )}

            {/* 2. TRADE PANEL */}
            {showTrade && (
                <div className="psi-studio-block space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-700 dark:bg-slate-800/40">
                    <div>
                        <h4 className="text-base font-black text-slate-900 dark:text-white">2. 공종별 4분면 매트릭스 · 편차 분포</h4>
                        <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            원을 눌러 공종별 평균과 기록 점수의 편차를 비교하세요. 실제 작업 조건은 현장에서 별도로 확인합니다.
                        </p>
                    </div>

                    <div className="psi-trade-layout">
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                            <TradeQuadrantBubbleChart
                                trades={analysis.trades}
                                activeTradeFilter={tradeFilter}
                                intermediateMin={analysis.thresholds.intermediateMin}
                                onSelectTrade={openTrade}
                            />
                        </div>

                        <div className="psi-distributions" data-expanded={showEveryTrade}>
                            <h5>공종별 점수 분포</h5>
                            <p>◆ 평균　│ 중앙값　▰ 가운데 50% 범위</p>
                            {analysis.trades.map((trade) => {
                                const style = TRADE_TIER_STYLE[trade.verdictTier];
                                return (
                                    <div key={trade.trade} className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-900">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <button
                                                    type="button"
                                                    onClick={() => openTrade(trade.trade)} aria-label={trade.trade+' 근로자 보기'}
                                                    className="text-sm font-black text-slate-900 hover:text-indigo-600 dark:text-white dark:hover:text-indigo-300"
                                                >
                                                    {trade.trade}
                                                </button>
                                                <span className="text-[11px] font-bold text-slate-400">{trade.workerCount}명 · {trade.recordCount}건</span>
                                            </div>
                                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${style.badge}`}>
                                                {trade.verdictLabel}
                                            </span>
                                        </div>

                                        <div className="psi-trade-stats">
                                            <div className="flex-1">
                                                <BoxWhiskerBar trade={trade} />
                                                <p className="mt-0.5 text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                                                    평균 {trade.mean} · 중앙값 {trade.median}<br/>사분위 {trade.p25}~{trade.p75} · 표준편차 {trade.stdDev}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                {trade.monthlySeries.length>1 && <MiniSparkline values={trade.monthlySeries.map((m) => m.mean)} color={style.fill} />}
                                                <span className={`text-xs font-black tabular-nums ${style.text}`}>
                                                    {trade.recentDelta !== null ? `최근 변화 ${trade.recentDelta >= 0 ? '+' : ''}${trade.recentDelta}` : `점수 분포 지수 ${trade.upwardLevelingIndex}`}
                                                </span>
                                            </div>
                                        </div>
                                        <p className="mt-1.5 text-[11px] font-semibold leading-4 text-slate-600 dark:text-slate-300">{trade.recommendedAction}</p>
                                    </div>
                                );
                            })}
                            {analysis.trades.length>3 && <button type="button" className="psi-trade-more" aria-expanded={showEveryTrade}
                                onClick={()=>setShowEveryTrade(!showEveryTrade)}>
                                {showEveryTrade?'공종 목록 접기':`공종 ${analysis.trades.length}개 모두 보기`}
                            </button>}
                        </div>
                    </div>
                </div>
            )}

            {/* 3. NATIONALITY GAP PANEL */}
            {showNationality && (
                <div className="psi-studio-block space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-700 dark:bg-slate-800/40">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <h4 className="text-base font-black text-slate-900 dark:text-white">3. 국적별 기록 점수 차이</h4>
                            <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                                {df.verdict}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2 text-xs font-black tabular-nums">
                            <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                                내국인 {df.domesticMean}점 ({df.domesticWorkers}명)
                            </span>
                            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-indigo-800 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-200">
                                외국인 {df.foreignMean}점 ({df.foreignWorkers}명 · {df.foreignShareRate}%)
                            </span>
                            <span className={`rounded-full border px-3 py-1 ${df.gap < -5 ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200' : 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200'}`}>
                                격차 {df.gap >= 0 ? `+${df.gap}` : df.gap}점
                            </span>
                        </div>
                    </div>

                    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                        {analysis.nationalities.length === 0 ? (
                            <p className="py-6 text-center text-xs font-bold text-slate-400">표시할 국적 데이터가 없습니다.</p>
                        ) : (
                            analysis.nationalities.map((nat) => {
                                const barColor = nat.isDomestic ? 'bg-slate-700 dark:bg-slate-300' : nat.gapVsDomestic !== null && nat.gapVsDomestic < -5 ? 'bg-rose-500' : nat.gapVsDomestic !== null && nat.gapVsDomestic >= 0 ? 'bg-emerald-500' : 'bg-indigo-500';
                                return (
                                    <div key={nat.nationality} className="space-y-1">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                                            <div className="flex items-center gap-2">
                                                <span className="font-black text-slate-900 dark:text-white">{nat.nationality}</span>
                                                <span className="text-[11px] text-slate-500 dark:text-slate-400">{nat.workerCount}명 · 참여 {nat.participationRate}% · σ={nat.stdDev}</span>
                                            </div>
                                            <div className="flex items-center gap-2 tabular-nums">
                                                <span className="font-black text-slate-900 dark:text-white">{nat.mean}점</span>
                                                {!nat.isDomestic && nat.gapVsDomestic !== null && (
                                                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${nat.gapVsDomestic < -5 ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-200' : nat.gapVsDomestic >= 0 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                                                        {nat.gapVsDomestic >= 0 ? `+${nat.gapVsDomestic}` : nat.gapVsDomestic}점
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                            <div className={`h-full rounded-full transition-all duration-300 ${barColor}`} style={{ width: `${Math.min(100, Math.max(2, nat.mean))}%` }} />
                                            {df.domesticWorkers > 0 && (
                                                <div
                                                    className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-slate-900/70 dark:bg-white/80"
                                                    style={{ left: `${Math.min(99, Math.max(1, df.domesticMean))}%` }}
                                                    title={`내국인 기준선 ${df.domesticMean}점`}
                                                />
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            )}

            {/* 4. WORKER PANEL */}
            {showWorker && (
                <div ref={workerPanel} tabIndex={-1} aria-label="근로자별 궤적" className="psi-studio-block space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5 dark:border-slate-700 dark:bg-slate-800/40">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <h4 className="text-base font-black text-slate-900 dark:text-white">4. 근로자별 궤적 · 보호 코호트</h4>
                            <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                                기록 점수는 면담을 위한 참고값입니다. 원문과 작업 여건을 확인하고, 미제출 사유와 교육 필요성을 구분하세요.
                            </p>
                        </div>
                        <div className="psi-worker-search">
                            <input
                                type="search"
                                value={workerSearch}
                                onChange={(e) => { setWorkerSearch(e.target.value); setWorkerLimit(24); }}
                                aria-label="이름·공종·국적 검색" placeholder="이름·공종·국적 검색"
                                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            />
                            <select
                                aria-label="근로자 정렬 기준"
                                value={workerSort}
                                onChange={(e) => setWorkerSort(e.target.value as WorkerSortMode)}
                                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                            >
                                <option value="priority">보호 우선순</option>
                                <option value="recent">최근 평가순</option>
                                <option value="growth">성장폭순</option>
                            </select>
                        </div>
                    </div>

                    {/* 5-Cohort Stacked Bar */}
                    <div className="space-y-2.5">
                        <div className="flex h-3.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            {(Object.keys(COHORT_META) as WorkerCohort[]).map((key) => {
                                const count = analysis.cohortCounts[key];
                                if (!count || !analysis.totalWorkers) return null;
                                const pct = (count / analysis.totalWorkers) * 100;
                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        aria-label={COHORT_META[key].label+' 필터'} title={`${COHORT_META[key].label} ${count}명 (${pct.toFixed(1)}%)`}
                                        onClick={() => setCohortFilter(cohortFilter === key ? 'all' : key)}
                                        className={`h-full transition-opacity hover:opacity-85 ${COHORT_META[key].bar}`}
                                        style={{ width: `${pct}%` }}
                                    />
                                );
                            })}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            <button
                                type="button"
                                onClick={() => setCohortFilter('all')}
                                className={`rounded-full border px-2.5 py-1 text-[11px] font-black ${cohortFilter === 'all' ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'}`}
                            >
                                전체 {analysis.totalWorkers}명
                            </button>
                            {(Object.keys(COHORT_META) as WorkerCohort[]).map((key) => {
                                const meta = COHORT_META[key];
                                const selected = cohortFilter === key;
                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        onClick={() => setCohortFilter(selected ? 'all' : key)}
                                        className={`rounded-full border px-2.5 py-1 text-[11px] font-black transition-all ${selected ? `${meta.pill} ring-2 ring-offset-1 ring-indigo-400` : `${meta.pill} opacity-80 hover:opacity-100`}`}
                                    >
                                        {meta.label} {analysis.cohortCounts[key]}명
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {visibleWorkers.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-10 text-center text-xs font-bold text-slate-400 dark:border-slate-700 dark:bg-slate-900">
                            조건에 맞는 근로자 기록이 없습니다.
                        </div>
                    ) : (
                        <>
                            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                {visibleWorkers.slice(0, workerLimit).map((worker: WorkerTrajectorySummary) => {
                                    const meta = COHORT_META[worker.cohort];
                                    return (
                                        <div
                                            key={worker.workerKey}
                                            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 transition-shadow hover:shadow-md dark:border-slate-700 dark:bg-slate-900"
                                        >
                                            <div>
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-black text-slate-900 dark:text-white">{worker.name}</p>
                                                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                                            {worker.jobField} · {worker.nationality} · {worker.assessmentCount}회
                                                        </p>
                                                    </div>
                                                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-black ${meta.pill}`}>
                                                        {meta.label}
                                                    </span>
                                                </div>

                                                <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/70">
                                                    <div>
                                                        <p className="text-[10px] font-bold text-slate-400">초기 → 최신</p>
                                                        <p className="text-sm font-black text-slate-900 dark:text-white tabular-nums">
                                                            {worker.initialScore} → {worker.latestScore}
                                                            {worker.assessmentCount >= 2 && (
                                                                <span className={`ml-1.5 text-xs ${worker.deltaScore > 0 ? 'text-emerald-600 dark:text-emerald-300' : worker.deltaScore < 0 ? 'text-rose-600 dark:text-rose-300' : 'text-slate-400'}`}>
                                                                    ({worker.deltaScore > 0 ? `+${worker.deltaScore}` : worker.deltaScore})
                                                                </span>
                                                            )}
                                                        </p>
                                                    </div>
                                                    <MiniSparkline values={worker.points.map((p) => p.score)} color={meta.color} />
                                                </div>

                                                <p className="mt-2 text-[11px] font-semibold leading-4 text-slate-600 dark:text-slate-300">{worker.diagnosis}</p>
                                            </div>

                                            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                                                <span className="text-[10px] font-bold text-slate-400">최근 {worker.latestDate || '-'}</span>
                                                {onOpenRecord && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenRecord(worker.latestRecord)}
                                                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-black text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-200"
                                                    >
                                                        상세 보기
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            {visibleWorkers.length > workerLimit && (
                                <div className="text-center">
                                    <button
                                        type="button"
                                        onClick={() => setWorkerLimit((prev) => prev + 24)}
                                        className="rounded-xl border border-slate-300 bg-white px-5 py-2 text-xs font-black text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                        더 보기 ({visibleWorkers.length - workerLimit}명 남음)
                                    </button>
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}
        </section>
    );
};

export default HierarchicalSafetyIntelligenceStudio;
