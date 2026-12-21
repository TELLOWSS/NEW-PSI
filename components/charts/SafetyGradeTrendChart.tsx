import React, { useMemo } from 'react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import type { WorkerRecord } from '../../types';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

interface ChartProps {
    records: WorkerRecord[];
}

export const SafetyGradeTrendChart: React.FC<ChartProps> = ({ records }) => {
    const theme = useResolvedTheme();
    const isDark = theme === 'dark';

    const data = useMemo(() => {
        const sortedRecords = [...records].sort(
            (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
        );
        const monthlyData: Record<string, { high: number; mid: number; low: number }> = {};
        for (const r of sortedRecords) {
            const month = String(r.date || '').substring(0, 7);
            if (!month) continue;
            if (!monthlyData[month]) monthlyData[month] = { high: 0, mid: 0, low: 0 };
            if (r.safetyLevel === '고급') monthlyData[month].high++;
            else if (r.safetyLevel === '중급') monthlyData[month].mid++;
            else monthlyData[month].low++;
        }
        return Object.keys(monthlyData)
            .sort()
            .map((month) => ({
                month,
                안정: monthlyData[month].high,
                확인: monthlyData[month].mid,
                우선지원: monthlyData[month].low,
            }));
    }, [records]);

    if (data.length === 0) {
        return (
            <div className="flex h-full min-h-[220px] w-full items-center justify-center text-xs font-semibold text-slate-400">
                표시할 월별 추이 데이터가 없습니다.
            </div>
        );
    }

    const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : '#f1f5f9';
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const legendColor = isDark ? '#cbd5e1' : '#475569';

    return (
        <div className="h-full min-h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 4 }}>
                    <CartesianGrid stroke={gridColor} vertical={false} />
                    <XAxis
                        dataKey="month"
                        tick={{ fill: textColor, fontSize: 10, fontFamily: "'Pretendard', sans-serif" }}
                        axisLine={false}
                        tickLine={false}
                    />
                    <YAxis
                        allowDecimals={false}
                        tick={{ fill: textColor, fontSize: 10, fontFamily: "'Pretendard', sans-serif" }}
                        axisLine={false}
                        tickLine={false}
                    />
                    <Tooltip
                        contentStyle={{
                            backgroundColor: isDark ? 'rgba(17, 24, 39, 0.95)' : 'rgba(15, 23, 42, 0.92)',
                            border: 'none',
                            borderRadius: 8,
                            color: '#f8fafc',
                            fontSize: 12,
                        }}
                        labelStyle={{ color: '#cbd5e1', fontWeight: 700 }}
                    />
                    <Legend
                        verticalAlign="top"
                        iconType="circle"
                        wrapperStyle={{ fontSize: 11, color: legendColor, paddingBottom: 8 }}
                    />
                    <Bar dataKey="안정" stackId="grade" fill={isDark ? 'rgba(16, 185, 129, 0.8)' : '#10b981'} radius={[0, 0, 0, 0]} />
                    <Bar dataKey="확인" stackId="grade" fill={isDark ? 'rgba(245, 158, 11, 0.8)' : '#f59e0b'} radius={[0, 0, 0, 0]} />
                    <Bar dataKey="우선지원" stackId="grade" fill={isDark ? 'rgba(239, 68, 68, 0.8)' : '#ef4444'} radius={[4, 4, 0, 0]} />
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
};
