import React from 'react';
import type { NexusPipelineCase } from '../../utils/nexusQuickPipeline';
import type { NexusZoneAxis } from '../../utils/nexusStructuralTaxonomy';

interface Props {
  pipelineCases: readonly NexusPipelineCase[];
  activeZoneAxis?: NexusZoneAxis | '';
  activeNodeIndex: string;
  theme?: 'dark' | 'light';
  onSelectFloor: (zoneAxis: NexusZoneAxis, structuralNodeIndex: string) => void;
}

interface ElevationFloorBand {
  id: string;
  levelCode: string;
  label: string;
  subLabel: string;
  zoneAxis: NexusZoneAxis;
  nodeIndex: string;
  y: number;
  height: number;
  tone: 'amber' | 'cyan' | 'emerald' | 'violet';
}

const ELEVATION_FLOORS: readonly ElevationFloorBand[] = [
  {
    id: 'rooftop',
    levelCode: 'RF',
    label: '옥탑 · 타워크레인',
    subLabel: '양중 · 샤클 · 풍속',
    zoneAxis: 'rooftop_special',
    nodeIndex: '09',
    y: 8,
    height: 36,
    tone: 'cyan',
  },
  {
    id: 'transfer',
    levelCode: 'TF',
    label: '전이층 · 시스템동바리',
    subLabel: '고층고 가새 · U헤드',
    zoneAxis: 'rooftop_special',
    nodeIndex: '07',
    y: 50,
    height: 36,
    tone: 'violet',
  },
  {
    id: 'superstructure',
    levelCode: 'FL',
    label: '지상 기준층 · 갱폼/AL폼',
    subLabel: '인상 · 해체 · 안전난간',
    zoneAxis: 'superstructure_std',
    nodeIndex: '03',
    y: 92,
    height: 38,
    tone: 'amber',
  },
  {
    id: 'substructure_rc',
    levelCode: 'B2',
    label: '지하 RC 외벽 · 합벽',
    subLabel: '측압 · 부력 · 개구부 · 밀폐',
    zoneAxis: 'substructure_rc',
    nodeIndex: '01',
    y: 142,
    height: 38,
    tone: 'cyan',
  },
  {
    id: 'foundation',
    levelCode: 'B3',
    label: '기초 · 흙막이 굴착',
    subLabel: '어스앵커 · 굴착장비',
    zoneAxis: 'foundation',
    nodeIndex: '02',
    y: 186,
    height: 36,
    tone: 'emerald',
  },
];

export const NexusStructuralElevationMap: React.FC<Props> = ({
  pipelineCases,
  activeZoneAxis,
  activeNodeIndex,
  theme = 'dark',
  onSelectFloor,
}) => {
  const isLight = theme === 'light';
  const totalOpen = pipelineCases.filter(c => c.status !== 'closed').length;

  return (
    <div className="nexus-elevation-map" aria-label="골조 건물 수직 단면 바로가기">
      <div className="nexus-elevation-head">
        <span>건물 수직 단면 · 구간 선택</span>
        <small>미결 {totalOpen}건</small>
      </div>
      <div className="nexus-elevation-body">
        <svg viewBox="0 0 320 232" className="nexus-elevation-svg" role="group" aria-label="골조 층별 구간 단면도">
          <defs>
            <linearGradient id="elevSlab" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={isLight ? '#f4f7fb' : '#1b3146'} stopOpacity="0.96" />
              <stop offset="100%" stopColor={isLight ? '#ffffff' : '#112233'} stopOpacity="0.98" />
            </linearGradient>
          </defs>

          {/* Dedicated Left Elevation Axis Gutter (no collision with slab boxes) */}
          <line
            x1="54"
            y1="8"
            x2="54"
            y2="222"
            stroke={isLight ? '#cbd5e1' : 'rgba(148, 163, 184, 0.25)'}
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* Clear GL ±0.00 Ground Datum Line spanning full width between 지상 and 지하 */}
          <line
            x1="4"
            y1="136"
            x2="314"
            y2="136"
            stroke={isLight ? '#b45309' : '#f0be77'}
            strokeOpacity="0.78"
            strokeWidth="1.25"
            strokeDasharray="5 3"
          />
          <rect
            x="4"
            y="128"
            width="46"
            height="16"
            rx="4"
            fill={isLight ? '#fef3c7' : '#2a1f10'}
            stroke={isLight ? '#d97706' : '#f0be77'}
            strokeOpacity="0.65"
            strokeWidth="0.8"
          />
          <text
            x="27"
            y="139"
            textAnchor="middle"
            fill={isLight ? '#92400e' : '#ffdca8'}
            fontSize="8.2"
            fontWeight="800"
          >
            GL ±0.0
          </text>

          {/* Subtle Tower Crane Silhouette */}
          <path
            d="M292 10 L292 44 M276 16 L312 16 M292 16 L282 25"
            stroke={isLight ? '#0f766e' : '#75e6ef'}
            strokeOpacity="0.65"
            strokeWidth="1.3"
            fill="none"
          />

          {ELEVATION_FLOORS.map(floor => {
            const matched = pipelineCases.filter(
              c => c.status !== 'closed' && (c.zoneAxis === floor.zoneAxis || c.structuralNodeIndex === floor.nodeIndex),
            );
            const hasStop = matched.some(c => c.stopWorkFlag);
            const isSelected =
              activeNodeIndex === floor.nodeIndex ||
              (activeZoneAxis && activeZoneAxis === floor.zoneAxis && floor.nodeIndex !== '09');
            const fill = hasStop
              ? (isLight ? '#fee2e2' : 'rgba(130, 26, 38, 0.72)')
              : isSelected
                ? (isLight ? '#fff6e0' : 'rgba(228, 168, 105, 0.24)')
                : 'url(#elevSlab)';
            const stroke = hasStop
              ? (isLight ? '#dc2626' : '#ff7880')
              : isSelected
                ? (isLight ? '#b45309' : '#ffd18e')
                : (isLight ? '#cbd5e1' : 'rgba(117, 230, 239, 0.28)');

            return (
              <g
                key={floor.id}
                role="button"
                tabIndex={0}
                aria-label={`${floor.label} (#${floor.nodeIndex}) 선택`}
                aria-pressed={Boolean(isSelected)}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectFloor(floor.zoneAxis, floor.nodeIndex)}
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectFloor(floor.zoneAxis, floor.nodeIndex);
                  }
                }}
              >
                {/* Left floor index tag cleanly in the datum gutter */}
                <text
                  x="48"
                  y={floor.y + floor.height / 2 + 3.5}
                  textAnchor="end"
                  fill={isSelected ? (isLight ? '#b45309' : '#ffd18e') : (isLight ? '#64748b' : '#94a3b8')}
                  fontSize="9"
                  fontWeight="800"
                >
                  {floor.levelCode}
                </text>

                <rect
                  x="60"
                  y={floor.y}
                  width="244"
                  height={floor.height}
                  rx="7"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isSelected || hasStop ? 1.6 : 1}
                />
                <text
                  x="72"
                  y={floor.y + 15.5}
                  fill={isLight ? '#0f172a' : '#eef6fc'}
                  fontSize="10.8"
                  fontWeight="800"
                >
                  {floor.label}
                </text>
                <text
                  x="72"
                  y={floor.y + 28.5}
                  fill={isLight ? '#475569' : '#9cb7c9'}
                  fontSize="9"
                  fontWeight="600"
                >
                  #{floor.nodeIndex} · {floor.subLabel}
                </text>

                {/* Right status badge cleanly inside the 244px slab */}
                <g transform={`translate(284, ${floor.y + floor.height / 2})`}>
                  {matched.length > 0 ? (
                    <>
                      <rect
                        x="-22"
                        y="-9"
                        width="32"
                        height="18"
                        rx="9"
                        fill={hasStop ? '#dc2626' : (isLight ? '#d97706' : '#f0be77')}
                      />
                      <text
                        x="-6"
                        y="3.5"
                        textAnchor="middle"
                        fill={hasStop || isLight ? '#ffffff' : '#09131d'}
                        fontSize="8.8"
                        fontWeight="800"
                      >
                        {hasStop ? `! ${matched.length}` : `${matched.length}건`}
                      </text>
                    </>
                  ) : (
                    <text
                      x="8"
                      y="3.5"
                      textAnchor="end"
                      fill={isSelected ? (isLight ? '#b45309' : '#ffd18e') : (isLight ? '#64748b' : '#9cb7c9')}
                      fontSize="9.2"
                      fontWeight="700"
                    >
                      #{floor.nodeIndex}
                    </text>
                  )}
                </g>
              </g>
            );
          })}
        </svg>
        <p className="nexus-elevation-hint">단면 층을 클릭하면 해당 골조 공정 노드가 황금 구체에 즉시 포커스됩니다.</p>
      </div>
    </div>
  );
};
