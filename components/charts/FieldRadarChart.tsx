import React, { useMemo } from 'react';
import {
    Legend,
    PolarAngleAxis,
    PolarGrid,
    PolarRadiusAxis,
    Radar,
    RadarChart,
    ResponsiveContainer,
    Tooltip,
} from 'recharts';
import type { WorkerRecord } from '../../types';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

interface ChartProps {
    records: WorkerRecord[];
    mode?: 'field' | 'team';
}

export const FieldRadarChart: React.FC<ChartProps> = ({ records, mode = 'field' }) => {
    const theme = useResolvedTheme();
    const isDark = theme === 'dark';

    const data = useMemo(() => {
        const metrics: Record<string, { scores: number[]; counts: number }> = {};

        for (const r of records) {
            let key = '';
            if (mode === 'team') {
                if (!r.teamLeader || r.teamLeader === '미지정') continue;
                key = `${r.teamLeader} (${r.jobField})`;
            } else {
                key = r.jobField || '미분류';
            }
            if (!metrics[key]) metrics[key] = { scores: [], counts: 0 };
            metrics[key].scores.push(Number(r.safetyScore) || 0);
            metrics[key].counts++;
        }

        const limit = mode === 'team' ? 8 : 10;
        const topItems = Object.entries(metrics)
            .sort((a, b) => b[1].counts - a[1].counts)
            .slice(0, limit);

        if (topItems.length === 0) {
            return [{ label: '데이터 없음', score: 0, consistency: 0 }];
        }

        return topItems.map(([label, item]) => {
            const mean = item.scores.length > 0
                ? item.scores.reduce((a, b) => a + b, 0) / item.scores.length
                : 0;
            const variance = item.scores.length > 0
                ? item.scores.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / item.scores.length
                : 0;
            const consistency = Math.max(0, 100 - Math.sqrt(variance) * 2.5);
            return {
                label,
                score: Number(mean.toFixed(1)),
                consistency: Number(consistency.toFixed(1)),
            };
        });
    }, [records, mode]);

    const brandColor = isDark ? '#60a5fa' : '#4f46e5';
    const accentColor = isDark ? '#2dd4bf' : '#14b8a6';
    const gridColor = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.12)';
    const textColor = isDark ? '#cbd5e1' : '#475569';

    return (
        <div className="h-full min-h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={data} outerRadius="72%">
                    <PolarGrid stroke={gridColor} />
                    <PolarAngleAxis
                        dataKey="label"
                        tick={{
                            fill: textColor,
                            fontSize: data.length > 6 ? 10 : 11,
                            fontWeight: 700,
                            fontFamily: "'Pretendard', sans-serif",
                        }}
                    />
                    <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar
                        name="평균 위험인식 신호"
                        dataKey="score"
                        stroke={brandColor}
                        fill={brandColor}
                        fillOpacity={0.22}
                        strokeWidth={2}
                    />
                    <Radar
                        name="응답 일관성 지수"
                        dataKey="consistency"
                        stroke={accentColor}
                        fill={accentColor}
                        fillOpacity={0.2}
                        strokeWidth={2}
                    />
                    <Tooltip
                        contentStyle={{
                            backgroundColor: isDark ? 'rgba(17, 24, 39, 0.95)' : 'rgba(15, 23, 42, 0.92)',
                            border: 'none',
                            borderRadius: 8,
                            color: '#f8fafc',
                            fontSize: 12,
                        }}
                    />
                    <Legend
                        verticalAlign="bottom"
                        iconType="circle"
                        wrapperStyle={{ fontSize: 11, color: isDark ? '#94a3b8' : '#475569', paddingTop: 6 }}
                    />
                </RadarChart>
            </ResponsiveContainer>
        </div>
    );
};
