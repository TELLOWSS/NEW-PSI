import React, { useMemo } from 'react';
import {
    Cell,
    Legend,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
} from 'recharts';
import type { SafetyCheckRecord } from '../../types';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

interface ChartProps {
    records: SafetyCheckRecord[];
}

export const SafetyCheckDonutChart: React.FC<ChartProps> = ({ records }) => {
    const theme = useResolvedTheme();
    const isDark = theme === 'dark';

    const { chartData, total } = useMemo(() => {
        const twoWeeksAgo = new Date();
        twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);
        const recent = records.filter((r) => new Date(r.date) >= twoWeeksAgo);

        const counts = recent.reduce(
            (acc, record) => {
                if (record.type === 'unsafe_action') acc.unsafe_action++;
                else if (record.type === 'unsafe_condition') acc.unsafe_condition++;
                return acc;
            },
            { unsafe_action: 0, unsafe_condition: 0 },
        );

        const sum = counts.unsafe_action + counts.unsafe_condition;
        return {
            total: sum,
            chartData: [
                { name: '불안전한 상태', value: counts.unsafe_condition, color: '#f97316' },
                { name: '불안전한 행동', value: counts.unsafe_action, color: '#ef4444' },
            ],
        };
    }, [records]);

    if (total === 0) {
        return (
            <div className="flex h-full min-h-[200px] w-full flex-col items-center justify-center gap-2 text-center">
                <div className={`h-24 w-24 rounded-full border-[10px] ${isDark ? 'border-slate-700' : 'border-slate-200'}`} />
                <p className="text-xs font-semibold text-slate-400">최근 14일 점검 기록 없음</p>
            </div>
        );
    }

    return (
        <div className="h-full min-h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                    <Pie
                        data={chartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="46%"
                        innerRadius="58%"
                        outerRadius="82%"
                        paddingAngle={3}
                        stroke={isDark ? '#111827' : '#ffffff'}
                        strokeWidth={3}
                    >
                        {chartData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                        ))}
                    </Pie>
                    <Tooltip
                        contentStyle={{
                            backgroundColor: isDark ? 'rgba(17, 24, 39, 0.95)' : 'rgba(15, 23, 42, 0.92)',
                            border: 'none',
                            borderRadius: 8,
                            color: '#f8fafc',
                            fontSize: 12,
                        }}
                        formatter={(value: unknown, name: unknown) => {
                            const num = Number(value ?? 0);
                            const pct = total > 0 ? ((num / total) * 100).toFixed(1) : '0.0';
                            return [`${num}건 (${pct}%)`, String(name || '')];
                        }}
                    />
                    <Legend
                        verticalAlign="bottom"
                        iconType="circle"
                        wrapperStyle={{ fontSize: 12, color: isDark ? '#94a3b8' : '#475569' }}
                    />
                </PieChart>
            </ResponsiveContainer>
        </div>
    );
};
