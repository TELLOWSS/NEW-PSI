import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { WorkerRecord } from '../../types';
import {
    buildRiskTopographyModel,
    type RiskTopographyModel,
    type TopographyAxisMode,
    type TopographyCell,
    type TopographyPeak,
} from '../../utils/riskTopographyMath';
import { resolveRecordVerificationState } from '../../utils/analyticsVerificationScope';
import type { Verdict } from '../../utils/psiPaperReview';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

export interface TopographyHitTarget {
    x: number;
    y: number;
    radius: number;
    xLabel: string;
    yLabel: string;
    count: number;
    shadowCount: number;
    records: WorkerRecord[];
    isPeak: boolean;
    rank?: number;
}

interface RiskTopographyBlueprintProps {
    records: readonly WorkerRecord[];
    paperDecisions?: Record<string, Verdict>;
    paperKeyByRecordId?: Record<string, string>;
    scopeLabel?: string;
    onOpenRecord?: (record: WorkerRecord) => void;
    compact?: boolean;
}

const MODE_OPTIONS: Array<{ id: TopographyAxisMode; label: string }> = [
    { id: 'trade-hazard', label: '공종 × 위험유형' },
    { id: 'trade-nationality', label: '공종 × 국적·언어' },
    { id: 'trade-month', label: '공종 × 월별 추이' },
];

function lerpColor(t: number, isDark: boolean): string {
    const v = Math.max(0, Math.min(1, t));
    // Cool slate-blue -> steel blue -> warm amber -> safety orange peak
    const stops = isDark
        ? [
            { at: 0.0, r: 71, g: 98, b: 122 },
            { at: 0.35, r: 79, g: 132, b: 168 },
            { at: 0.62, r: 217, g: 155, b: 84 },
            { at: 0.82, r: 249, g: 115, b: 22 },
            { at: 1.0, r: 234, g: 88, b: 12 },
        ]
        : [
            { at: 0.0, r: 120, g: 144, b: 164 },
            { at: 0.35, r: 64, g: 108, b: 140 },
            { at: 0.62, r: 224, g: 149, b: 78 },
            { at: 0.82, r: 239, g: 98, b: 36 },
            { at: 1.0, r: 220, g: 68, b: 12 },
        ];
    for (let i = 0; i < stops.length - 1; i += 1) {
        const a = stops[i];
        const b = stops[i + 1];
        if (v >= a.at && v <= b.at) {
            const f = (v - a.at) / Math.max(1e-6, b.at - a.at);
            const r = Math.round(a.r + (b.r - a.r) * f);
            const g = Math.round(a.g + (b.g - a.g) * f);
            const bl = Math.round(a.b + (b.b - a.b) * f);
            return `rgb(${r},${g},${bl})`;
        }
    }
    return 'rgb(234,88,12)';
}

export function renderRiskTopographyCanvas(
    canvas: HTMLCanvasElement,
    model: RiskTopographyModel,
    isDark: boolean,
): TopographyHitTarget[] {
    const hitTargets: TopographyHitTarget[] = [];
    const W = 920;
    const H = 560;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 2;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return hitTargets;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 1) Blueprint drafting background
    ctx.fillStyle = isDark ? '#0f172a' : '#f7f9fc';
    ctx.fillRect(0, 0, W, H);

    const minorGrid = isDark ? 'rgba(148,163,184,0.08)' : 'rgba(100,116,139,0.09)';
    const majorGrid = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(100,116,139,0.18)';
    for (let x = 0; x <= W; x += 24) {
        ctx.strokeStyle = x % 96 === 0 ? majorGrid : minorGrid;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += 24) {
        ctx.strokeStyle = y % 96 === 0 ? majorGrid : minorGrid;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Isometric projection helper (u, v in [0..1], z in [0..1])
    const cx = 438;
    const cy = 328;
    const scaleX = 292;
    const scaleY = 148;
    const elevScale = 128;
    const project = (u: number, v: number, z = 0) => {
        const du = u - 0.5;
        const dv = v - 0.5;
        return {
            x: cx + (du - dv) * scaleX,
            y: cy + (du + dv) * scaleY - z * elevScale,
        };
    };

    // 2) Architectural slab base + subtle blueprint floor-plan walls
    const c00 = project(0, 0, 0);
    const c10 = project(1, 0, 0);
    const c11 = project(1, 1, 0);
    const c01 = project(0, 1, 0);

    // Base shadow slab
    ctx.fillStyle = isDark ? 'rgba(2,6,23,0.55)' : 'rgba(15,23,42,0.06)';
    ctx.beginPath();
    ctx.moveTo(c00.x, c00.y + 12);
    ctx.lineTo(c10.x, c10.y + 12);
    ctx.lineTo(c11.x, c11.y + 12);
    ctx.lineTo(c01.x, c01.y + 12);
    ctx.closePath();
    ctx.fill();

    // Base surface
    ctx.fillStyle = isDark ? 'rgba(30,41,59,0.78)' : 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = isDark ? '#475569' : '#64748b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(c00.x, c00.y);
    ctx.lineTo(c10.x, c10.y);
    ctx.lineTo(c11.x, c11.y);
    ctx.lineTo(c01.x, c01.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Internal blueprint grid lines
    const subLines = 6;
    ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.22)' : 'rgba(100,116,139,0.24)';
    ctx.lineWidth = 0.85;
    for (let i = 1; i < subLines; i += 1) {
        const f = i / subLines;
        const a1 = project(f, 0, 0), a2 = project(f, 1, 0);
        ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.stroke();
        const b1 = project(0, f, 0), b2 = project(1, f, 0);
        ctx.beginPath(); ctx.moveTo(b1.x, b1.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
    }

    // Architectural partition wall outlines (decorative CAD cues)
    const wallStroke = isDark ? '#64748b' : '#475569';
    const drawWallBox = (u0: number, v0: number, u1: number, v1: number) => {
        const p0 = project(u0, v0, 0);
        const p1 = project(u1, v0, 0);
        const p2 = project(u1, v1, 0);
        const p3 = project(u0, v1, 0);
        ctx.strokeStyle = wallStroke;
        ctx.lineWidth = 1.4;
        ctx.fillStyle = isDark ? 'rgba(71,85,105,0.25)' : 'rgba(203,213,225,0.35)';
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
        ctx.closePath(); ctx.fill(); ctx.stroke();
    };
    drawWallBox(0.06, 0.08, 0.24, 0.26);
    drawWallBox(0.76, 0.08, 0.94, 0.22);
    drawWallBox(0.06, 0.72, 0.22, 0.92);
    drawWallBox(0.78, 0.74, 0.94, 0.90);

    // Axis dimension extension lines
    const tickCol = isDark ? '#94a3b8' : '#475569';
    ctx.strokeStyle = tickCol;
    ctx.lineWidth = 0.9;
    const drawDimLine = (pA: { x: number; y: number }, pB: { x: number; y: number }, offX: number, offY: number, label: string) => {
        ctx.beginPath();
        ctx.moveTo(pA.x + offX, pA.y + offY);
        ctx.lineTo(pB.x + offX, pB.y + offY);
        ctx.stroke();
        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, (pA.x + pB.x) / 2 + offX * 1.35, (pA.y + pB.y) / 2 + offY * 1.35 + 3);
    };
    drawDimLine(c01, c11, -18, 22, `AXIS X · ${model.xLabels.length} TRADES`);
    drawDimLine(c10, c11, 22, 18, model.mode === 'trade-hazard' ? 'AXIS Y · HAZARDS' : model.mode === 'trade-nationality' ? 'AXIS Y · NATIONALITY' : 'AXIS Y · MONTHS');

    // Axis labels around edges
    ctx.font = '700 11px "Pretendard", "Malgun Gothic", sans-serif';
    ctx.fillStyle = isDark ? '#cbd5e1' : '#1e293b';
    model.xLabels.forEach((lbl, xi) => {
        const u = model.xLabels.length === 1 ? 0.5 : 0.13 + (xi / (model.xLabels.length - 1)) * 0.74;
        const p = project(u, 1.03, 0);
        ctx.textAlign = 'right';
        ctx.fillText(lbl, p.x - 2, p.y + 12);
    });
    model.yLabels.forEach((lbl, yi) => {
        const v = model.yLabels.length === 1 ? 0.5 : 0.15 + (yi / (model.yLabels.length - 1)) * 0.70;
        const p = project(1.03, v, 0);
        ctx.textAlign = 'left';
        ctx.fillText(lbl, p.x + 6, p.y + 10);
    });

    // 3) Render back-to-front topographic contour lines & dot matrix (or clear empty-state caption)
    const { gridW, gridH, surface } = model;
    if (model.totalSubmitted === 0) {
        const center = project(0.5, 0.5, 0);
        ctx.textAlign = 'center';
        ctx.font = '800 18px "Pretendard", "Malgun Gothic", sans-serif';
        ctx.fillStyle = isDark ? '#e2e8f0' : '#0f172a';
        ctx.fillText('표시할 제출 기록이 없습니다', center.x, center.y - 6);
        ctx.font = '600 12px "Pretendard", "Malgun Gothic", sans-serif';
        ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
        ctx.fillText('검증 범위 필터 또는 월별 자료를 확인하세요', center.x, center.y + 18);
    } else {
        for (let gy = 0; gy < gridH; gy += 1) {
            const v = gy / (gridH - 1);
            // Subtle elevated wireframe contour row
            ctx.beginPath();
            let started = false;
            for (let gx = 0; gx < gridW; gx += 1) {
                const u = gx / (gridW - 1);
                const z = surface[gy][gx];
                const p = project(u, v, z);
                if (!started) { ctx.moveTo(p.x, p.y); started = true; }
                else ctx.lineTo(p.x, p.y);
            }
            const rowMax = Math.max(...surface[gy]);
            ctx.strokeStyle = rowMax > 0.55
                ? (isDark ? 'rgba(251,146,60,0.42)' : 'rgba(234,88,12,0.34)')
                : (isDark ? 'rgba(148,163,184,0.20)' : 'rgba(71,85,105,0.18)');
            ctx.lineWidth = rowMax > 0.65 ? 1.2 : 0.75;
            ctx.stroke();

            // Stipple dots scaled & colored by density height
            for (let gx = 0; gx < gridW; gx += 1) {
                const z = surface[gy][gx];
                if (z < 0.04) continue;
                const u = gx / (gridW - 1);
                const p = project(u, v, z);
                const radius = 1.0 + z * 3.1;
                ctx.fillStyle = lerpColor(z, isDark);
                ctx.globalAlpha = Math.min(0.95, 0.25 + z * 0.75);
                ctx.beginPath();
                ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.globalAlpha = 1;
        }
    }

    // 4) Architectural callout leader lines
    const calloutStroke = isDark ? '#94a3b8' : '#334155';
    const drawCallout = (
        anchor: { x: number; y: number },
        elbow: { x: number; y: number },
        endX: number,
        title: string,
        sub: string,
        align: CanvasTextAlign,
        accent: boolean,
    ) => {
        ctx.strokeStyle = accent ? '#ea580c' : calloutStroke;
        ctx.lineWidth = accent ? 1.5 : 1.1;
        ctx.beginPath();
        ctx.moveTo(anchor.x, anchor.y);
        ctx.lineTo(elbow.x, elbow.y);
        ctx.lineTo(endX, elbow.y);
        ctx.stroke();

        ctx.fillStyle = accent ? '#ea580c' : (isDark ? '#cbd5e1' : '#0f172a');
        ctx.beginPath(); ctx.arc(anchor.x, anchor.y, accent ? 4.2 : 3, 0, Math.PI * 2); ctx.fill();

        const tx = align === 'left' ? endX + 8 : endX - 8;
        ctx.textAlign = align;
        ctx.font = accent ? '800 11px ui-monospace, "Malgun Gothic", sans-serif' : '700 11px ui-monospace, "Malgun Gothic", sans-serif';
        ctx.fillStyle = accent ? (isDark ? '#fdba74' : '#c2410c') : (isDark ? '#e2e8f0' : '#0f172a');
        ctx.fillText(title, tx, elbow.y - 3, 210);
        ctx.font = '600 11px "Pretendard", "Malgun Gothic", sans-serif';
        ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
        ctx.fillText(sub, tx, elbow.y + 13, 210);
    };

    let peak0ElbowY = -999;
    if (model.peaks[0]) {
        const pk = model.peaks[0];
        const ap = project(pk.nx, pk.ny, pk.nz);
        peak0ElbowY = Math.max(54, Math.min(220, ap.y - 46));
        drawCallout(
            ap,
            { x: Math.min(W - 230, ap.x + 68), y: peak0ElbowY },
            Math.min(W - 220, Math.max(560, ap.x + 115)),
            '[ DENSE RISK CONCENTRATION ]',
            `1위 · ${pk.xLabel} × ${pk.yLabel} (${pk.count}건)`,
            'left',
            true,
        );
    }
    if (model.peaks[1]) {
        const pk = model.peaks[1];
        const ap = project(pk.nx, pk.ny, pk.nz);
        let elbowY = Math.max(90, ap.y - 40);
        if (Math.abs(elbowY - peak0ElbowY) < 48) {
            elbowY = peak0ElbowY + 56;
        }
        drawCallout(
            ap,
            { x: Math.max(210, ap.x - 62), y: elbowY },
            Math.max(195, ap.x - 108),
            '[ SECONDARY CLUSTER ]',
            `2위 · ${pk.xLabel} × ${pk.yLabel} (${pk.count}건)`,
            'right',
            false,
        );
    }

    // Populate interactive hit targets for direct canvas hover & click drilldown
    for (const c of model.cells) {
        if (c.count === 0) continue;
        const u = model.xLabels.length === 1 ? 0.5 : 0.13 + (c.xi / (model.xLabels.length - 1)) * 0.74;
        const v = model.yLabels.length === 1 ? 0.5 : 0.15 + (c.yi / (model.yLabels.length - 1)) * 0.70;
        const gx = Math.min(gridW - 1, Math.max(0, Math.round(u * (gridW - 1))));
        const gy = Math.min(gridH - 1, Math.max(0, Math.round(v * (gridH - 1))));
        const pt = project(u, v, surface[gy][gx]);
        const matchedPeak = model.peaks.find((pk) => pk.xi === c.xi && pk.yi === c.yi);
        hitTargets.push({
            x: pt.x,
            y: pt.y,
            radius: matchedPeak ? 26 : 18,
            xLabel: c.xLabel,
            yLabel: c.yLabel,
            count: c.count,
            shadowCount: c.shadowCount,
            records: c.records,
            isPeak: Boolean(matchedPeak),
            rank: matchedPeak?.rank,
        });
    }

    // Left-top blueprint title stamp
    ctx.textAlign = 'left';
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
    ctx.fillText('RISK DEMOGRAPHICS TOPOGRAPHY', 26, 30);
    ctx.fillText(`SAMPLES: ${model.totalSubmitted.toLocaleString()} | SHADOW RISK: ${model.shadowRiskCount.toLocaleString()}`, 26, 46);

    // Bottom-right stamp
    ctx.textAlign = 'right';
    ctx.fillText('TOPOGRAPHY: 2D GAUSSIAN KDE DENSITY', W - 26, H - 22);
    ctx.fillText(`TRADES: ${model.tradeCount} | FOREIGN: ${model.foreignRate}%`, W - 26, H - 38);
    return hitTargets;
}

export function renderRiskTopographyPngDataUrl(
    records: readonly WorkerRecord[],
    mode: TopographyAxisMode = 'trade-hazard',
    options?: {
        paperDecisions?: Record<string, Verdict>;
        paperKeyByRecordId?: Record<string, string>;
        scopeLabel?: string;
        isDark?: boolean;
    },
): { dataUrl: string; model: RiskTopographyModel } | null {
    if (typeof document === 'undefined') return null;
    const model = buildRiskTopographyModel(records, mode, options);
    const canvas = document.createElement('canvas');
    renderRiskTopographyCanvas(canvas, model, Boolean(options?.isDark));
    return { dataUrl: canvas.toDataURL('image/png'), model };
}

export const RiskTopographyBlueprint: React.FC<RiskTopographyBlueprintProps> = ({
    records,
    paperDecisions,
    paperKeyByRecordId,
    scopeLabel,
    onOpenRecord,
    compact = false,
}) => {
    const [mode, setMode] = useState<TopographyAxisMode>('trade-hazard');
    const [selectedCell, setSelectedCell] = useState<{ xLabel: string; yLabel: string; records: WorkerRecord[] } | null>(null);
    const [hoverTarget, setHoverTarget] = useState<TopographyHitTarget | null>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const hitTargetsRef = useRef<TopographyHitTarget[]>([]);
    const resolvedTheme = useResolvedTheme();
    const isDark = resolvedTheme === 'dark';

    const model = useMemo(
        () => buildRiskTopographyModel(records, mode, { paperDecisions, paperKeyByRecordId, scopeLabel }),
        [records, mode, paperDecisions, paperKeyByRecordId, scopeLabel],
    );

    useEffect(() => {
        if (canvasRef.current) {
            hitTargetsRef.current = renderRiskTopographyCanvas(canvasRef.current, model, isDark);
        }
    }, [model, isDark]);

    useEffect(() => {
        setSelectedCell(null);
        setHoverTarget(null);
    }, [mode]);

    const findCanvasHit = (e: React.MouseEvent<HTMLCanvasElement>): TopographyHitTarget | null => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        const lx = ((e.clientX - rect.left) / rect.width) * 920;
        const ly = ((e.clientY - rect.top) / rect.height) * 560;
        let best: TopographyHitTarget | null = null;
        let bestDist = Infinity;
        for (const t of hitTargetsRef.current) {
            const d = Math.hypot(lx - t.x, ly - t.y);
            if (d <= t.radius && d < bestDist) {
                best = t;
                bestDist = d;
            }
        }
        return best;
    };

    const handleDownloadPng = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const link = document.createElement('a');
        link.href = canvas.toDataURL('image/png');
        link.download = `PSI_위험밀도지형도_${mode}_${new Date().toISOString().slice(0, 10)}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    const openPeakDrilldown = (pk: TopographyPeak) => {
        setSelectedCell({ xLabel: pk.xLabel, yLabel: pk.yLabel, records: pk.records });
    };

    const openCellDrilldown = (cell: TopographyCell) => {
        if (cell.count === 0) return;
        setSelectedCell({ xLabel: cell.xLabel, yLabel: cell.yLabel, records: cell.records });
    };

    const maxCellCount = Math.max(1, ...model.cells.map((c) => c.count));

    return (
        <section
            data-psi-risk-topography="true"
            className="overflow-hidden rounded-3xl border border-slate-300/90 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
            {/* Blueprint top bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-800/70">
                <div className="min-w-0">
                    <p className="text-[11px] font-black uppercase tracking-[0.14em] text-orange-600 dark:text-orange-400">
                        Blueprint Risk Topography · 실데이터 3D 위험 밀도 지형도
                    </p>
                    <h3 className="mt-0.5 text-lg font-black tracking-tight text-slate-900 dark:text-white sm:text-xl">
                        {model.title}
                    </h3>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{model.subtitle}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {MODE_OPTIONS.map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => setMode(opt.id)}
                            className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-black transition-colors ${
                                mode === opt.id
                                    ? 'bg-slate-900 text-white dark:bg-orange-500 dark:text-white'
                                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                        >
                            {opt.label}
                        </button>
                    ))}
                    <button
                        type="button"
                        disabled={model.totalSubmitted === 0}
                        onClick={handleDownloadPng}
                        className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    >
                        PNG 저장
                    </button>
                </div>
            </div>

            {/* Main 2-column layout mirroring executive blueprint slide */}
            <div className={`grid grid-cols-1 gap-4 p-4 ${compact ? '' : 'lg:grid-cols-12'} sm:p-5`}>
                {/* Left: 3D Isometric Topography Canvas */}
                <div className={compact ? '' : 'lg:col-span-8'}>
                    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950">
                        <canvas
                            ref={canvasRef}
                            className={`block h-auto w-full ${hoverTarget ? 'cursor-pointer' : 'cursor-default'}`}
                            aria-label={model.title}
                            onMouseMove={(e) => setHoverTarget(findCanvasHit(e))}
                            onMouseLeave={() => setHoverTarget(null)}
                            onClick={(e) => {
                                const hit = findCanvasHit(e);
                                if (hit) setSelectedCell({ xLabel: hit.xLabel, yLabel: hit.yLabel, records: hit.records });
                            }}
                        />
                        {hoverTarget && (
                            <div
                                className="pointer-events-none absolute max-w-[min(240px,calc(100%-16px))] rounded-xl border border-orange-300 bg-slate-900/92 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg"
                                style={
                                    hoverTarget.x > 520
                                        ? {
                                            right: `${Math.min(72, Math.max(2, ((920 - hoverTarget.x) / 920) * 100))}%`,
                                            top: `${Math.max(4, (hoverTarget.y / 560) * 100 - 12)}%`,
                                        }
                                        : {
                                            left: `${Math.min(72, Math.max(2, (hoverTarget.x / 920) * 100))}%`,
                                            top: `${Math.max(4, (hoverTarget.y / 560) * 100 - 12)}%`,
                                        }
                                }
                            >
                                <p className="font-black text-orange-300">
                                    {hoverTarget.isPeak ? `${hoverTarget.rank}위 밀집 피크 · ` : ''}{hoverTarget.xLabel} × {hoverTarget.yLabel}
                                </p>
                                <p>{hoverTarget.count}건 (그림자 리스크 {hoverTarget.shadowCount}건) · 클릭하여 원문 확인</p>
                            </div>
                        )}
                    </div>
                    {/* Peak quick-drilldown buttons */}
                    {model.peaks.length > 0 && (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-black text-slate-500">고밀도 피크 바로 확인:</span>
                            {model.peaks.map((pk) => (
                                <button
                                    key={`${pk.xi}-${pk.yi}`}
                                    type="button"
                                    onClick={() => openPeakDrilldown(pk)}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold transition-colors ${
                                        pk.rank === 1
                                            ? 'border border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100 dark:border-orange-700 dark:bg-orange-950/40 dark:text-orange-200'
                                            : 'border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                                    }`}
                                >
                                    <span>{pk.rank}위 · {pk.xLabel} × {pk.yLabel}</span>
                                    <span className="rounded-full bg-white/80 px-1.5 text-[10px] font-black text-slate-900">{pk.count}건</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Right: 3-card Executive Narrative */}
                <div className={`${compact ? 'grid grid-cols-1 gap-3 sm:grid-cols-3' : 'flex flex-col justify-between gap-3 lg:col-span-4'}`}>
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                        <p className="text-xs font-black text-orange-600 dark:text-orange-400">{model.narrative.scopeTitle}</p>
                        <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-700 dark:text-slate-200">
                            {model.narrative.scopeText}
                        </p>
                    </div>
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                        <p className="text-xs font-black text-sky-700 dark:text-sky-400">{model.narrative.volumeTitle}</p>
                        <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-700 dark:text-slate-200">
                            {model.narrative.volumeText}
                        </p>
                    </div>
                    <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-700 dark:bg-amber-950/30">
                        <p className="text-xs font-black text-amber-800 dark:text-amber-300">{model.narrative.shadowTitle}</p>
                        <p className="mt-1.5 text-sm font-semibold leading-relaxed text-slate-800 dark:text-slate-100">
                            {model.narrative.shadowText}
                        </p>
                    </div>
                </div>
            </div>

            {/* Interactive Matrix Grid for Exact Cell Drilldown */}
            {model.xLabels.length > 0 && model.yLabels.length > 0 && (
                <details className="border-t border-slate-200 px-5 py-3 dark:border-slate-700">
                    <summary className="cursor-pointer text-xs font-black text-slate-600 dark:text-slate-300">
                        정확한 셀별 건수 매트릭스 보기 (클릭 시 원문 드릴다운)
                    </summary>
                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full min-w-[520px] border-collapse text-center text-xs">
                            <thead>
                                <tr>
                                    <th className="border border-slate-200 bg-slate-100 px-2 py-1.5 text-left font-black dark:border-slate-700 dark:bg-slate-800">구분</th>
                                    {model.xLabels.map((xl) => (
                                        <th key={xl} className="border border-slate-200 bg-slate-100 px-2 py-1.5 font-black dark:border-slate-700 dark:bg-slate-800">{xl}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {model.yLabels.map((yl, yi) => (
                                    <tr key={yl}>
                                        <td className="border border-slate-200 bg-slate-50 px-2 py-1.5 text-left font-bold dark:border-slate-700 dark:bg-slate-800/50">{yl}</td>
                                        {model.xLabels.map((xl, xi) => {
                                            const cell = model.cells.find((c) => c.xi === xi && c.yi === yi);
                                            const cnt = cell?.count || 0;
                                            const ratio = cnt / maxCellCount;
                                            return (
                                                <td key={`${xi}-${yi}`} className="border border-slate-200 p-0 dark:border-slate-700">
                                                    <button
                                                        type="button"
                                                        disabled={cnt === 0}
                                                        onClick={() => cell && openCellDrilldown(cell)}
                                                        className="w-full px-2 py-1.5 font-bold disabled:text-slate-300"
                                                        style={{
                                                            backgroundColor: cnt > 0
                                                                ? (ratio > 0.65 ? 'rgba(234,88,12,0.22)' : ratio > 0.3 ? 'rgba(245,158,11,0.16)' : 'rgba(56,189,248,0.14)')
                                                                : 'transparent',
                                                        }}
                                                    >
                                                        {cnt || '-'}
                                                    </button>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </details>
            )}

            {/* Drilldown panel */}
            {selectedCell && (
                <div className="border-t border-orange-200 bg-orange-50/50 px-5 py-4 dark:border-orange-800/60 dark:bg-orange-950/20">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-black text-slate-900 dark:text-white">
                            밀집 구역 원문 확인: {selectedCell.xLabel} × {selectedCell.yLabel} ({selectedCell.records.length}건)
                        </h4>
                        <button
                            type="button"
                            onClick={() => setSelectedCell(null)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                            닫기
                        </button>
                    </div>
                    <ul className="mt-2.5 max-h-60 divide-y divide-orange-200/70 overflow-y-auto rounded-xl border border-orange-200 bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
                        {selectedCell.records.slice(0, 20).map((r) => {
                            const state = resolveRecordVerificationState(r, paperDecisions, paperKeyByRecordId);
                            const q2 = (r.handwrittenAnswers || []).find((a) => String(a.questionNumber) === '2');
                            return (
                                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                                    <div className="min-w-0">
                                        <p className="font-black text-slate-900 dark:text-white">
                                            {r.name || '성명 미확인'} · {r.jobField || '미확인'} · {r.nationality || r.language || '미확인'}
                                            <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                                                state === 'verified'
                                                    ? 'bg-emerald-100 text-emerald-800'
                                                    : 'bg-amber-100 text-amber-800'
                                            }`}>
                                                {state === 'verified' ? '대조 확정' : '대조 전'}
                                            </span>
                                        </p>
                                        <p className="truncate text-[11px] text-slate-500">
                                            {r.date || '일자 미확인'} · {(q2?.koreanTranslation || q2?.answerText || r.koreanTranslation || r.fullText || '원문 요약 없음').slice(0, 90)}
                                        </p>
                                    </div>
                                    {onOpenRecord && (
                                        <button
                                            type="button"
                                            onClick={() => onOpenRecord(r)}
                                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-black text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                                        >
                                            원문 열기
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}
        </section>
    );
};
