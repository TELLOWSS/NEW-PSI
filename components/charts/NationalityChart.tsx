import React, { useMemo } from 'react';
import {
    Bar,
    BarChart,
    Cell,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import type { WorkerRecord } from '../../types';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { selectLatestCoreMetricRecords } from '../../utils/coreMetrics';

interface ChartProps {
    records: WorkerRecord[];
}

const BAR_COLORS = [
    'rgba(239, 68, 68, 0.85)',
    'rgba(59, 130, 246, 0.85)',
    'rgba(249, 115, 22, 0.85)',
    'rgba(34, 197, 94, 0.85)',
    'rgba(219, 39, 119, 0.85)',
    'rgba(20, 184, 166, 0.85)',
    'rgba(99, 102, 241, 0.85)',
];

const getFlagEmoji = (nationality: string): string => {
    const flags: Record<string, string> = {
        '베트남': '🇻🇳',
        '한국': '🇰🇷',
        '대한민국': '🇰🇷',
        '중국': '🇨🇳',
        '태국': '🇹🇭',
        '캄보디아': '🇰🇭',
        '필리핀': '🇵🇭',
        '인도네시아': '🇮🇩',
        '우즈베키스탄': '🇺🇿',
        '네팔': '🇳🇵',
        '몽골': '🇲🇳',
        '카자흐스탄': '🇰🇿',
    };
    return flags[nationality] || '🏳️';
};

export const NationalityChart: React.FC<ChartProps> = ({ records }) => {
    const theme = useResolvedTheme();
    const isDark = theme === 'dark';

    const data = useMemo(() => {
        const counts = selectLatestCoreMetricRecords(records)
            .map((record) => record.nationality || '미상')
            .reduce<Record<string, number>>((acc, nationality) => {
                acc[nationality] = (acc[nationality] || 0) + 1;
                return acc;
            }, {});

        return Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .map(([nationality, count]) => ({
                label: `${getFlagEmoji(nationality)} ${nationality}`,
                count,
            }));
    }, [records]);

    if (data.length === 0) {
        return (
            <div className="flex h-full min-h-[200px] w-full items-center justify-center text-xs font-semibold text-slate-400">
                표시할 국적 분포 데이터가 없습니다.
            </div>
        );
    }

    return (
        <div className="h-full min-h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 12, bottom: 4 }}>
                    <XAxis type="number" hide allowDecimals={false} />
                    <YAxis
                        type="category"
                        dataKey="label"
                        width={108}
                        tick={{
                            fill: isDark ? '#94a3b8' : '#475569',
                            fontSize: 12,
                            fontWeight: 600,
                            fontFamily: "'Pretendard', sans-serif",
                        }}
                        axisLine={false}
                        tickLine={false}
                    />
                    <Tooltip
                        cursor={{ fill: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)' }}
                        contentStyle={{
                            backgroundColor: isDark ? 'rgba(17, 24, 39, 0.95)' : 'rgba(15, 23, 42, 0.92)',
                            border: 'none',
                            borderRadius: 8,
                            color: '#f8fafc',
                            fontSize: 12,
                        }}
                        formatter={(value: unknown) => [`${Number(value ?? 0)}명`, '근로자 수']}
                    />
                    <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={20}>
                        {data.map((entry, idx) => (
                            <Cell key={entry.label} fill={BAR_COLORS[idx % BAR_COLORS.length]} />
                        ))}
                    </Bar>
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
};
