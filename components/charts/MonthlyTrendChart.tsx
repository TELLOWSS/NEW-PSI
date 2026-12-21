import React, { useMemo } from 'react';
import {
    Area,
    AreaChart,
    CartesianGrid,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import type { WorkerRecord } from '../../types';
import { buildMonthlyCoreMetricSeries } from '../../utils/coreMetrics';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

interface ChartProps {
    records: WorkerRecord[];
}

export const MonthlyTrendChart: React.FC<ChartProps> = ({ records }) => {
    const theme = useResolvedTheme();
    const isDark = theme === 'dark';

    const data = useMemo(() => {
        const monthlySeries = buildMonthlyCoreMetricSeries(records);
        if (monthlySeries.length === 0) {
            return [{ month: new Date().toISOString().substring(0, 7), averageScore: 0 }];
        }
        return monthlySeries.map((point) => ({
            month: point.month,
            averageScore: Number.isFinite(point.averageScore) ? Number(point.averageScore.toFixed(1)) : 0,
        }));
    }, [records]);

    const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(226, 232, 240, 0.7)';
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const brandColor = isDark ? '#60a5fa' : '#4f46e5';
    const gradientId = isDark ? 'monthlyTrendGradDark' : 'monthlyTrendGradLight';

    return (
        <div className="h-full min-h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                    <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={brandColor} stopOpacity={0.35} />
                            <stop offset="95%" stopColor={brandColor} stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid stroke={gridColor} strokeDasharray="5 5" vertical={false} />
                    <XAxis
                        dataKey="month"
                        tick={{ fill: textColor, fontSize: 11, fontFamily: "'Noto Sans KR', sans-serif" }}
                        axisLine={false}
                        tickLine={false}
                    />
                    <YAxis
                        domain={[0, 100]}
                        tick={{ fill: textColor, fontSize: 11, fontFamily: "'Noto Sans KR', sans-serif" }}
                        axisLine={false}
                        tickLine={false}
                    />
                    <Tooltip
                        contentStyle={{
                            backgroundColor: isDark ? 'rgba(17, 24, 39, 0.95)' : 'rgba(15, 23, 42, 0.92)',
                            border: 'none',
                            borderRadius: 8,
                            color: '#f8fafc',
                            fontSize: 13,
                        }}
                        labelStyle={{ color: '#cbd5e1', fontWeight: 700, marginBottom: 4 }}
                        formatter={(value: unknown) => {
                            const num = typeof value === 'number' ? value : Number(value ?? 0);
                            const formatted = Number.isFinite(num) ? num.toFixed(1) : '0.0';
                            return [`위험인식 신호 ${formatted}점`, '평균'];
                        }}
                    />
                    <Area
                        type="monotone"
                        dataKey="averageScore"
                        stroke={brandColor}
                        strokeWidth={3}
                        fill={`url(#${gradientId})`}
                        dot={{ r: 5, fill: isDark ? '#111827' : '#ffffff', stroke: brandColor, strokeWidth: 2 }}
                        activeDot={{ r: 7, fill: brandColor, stroke: isDark ? '#111827' : '#ffffff', strokeWidth: 2 }}
                    />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
};
