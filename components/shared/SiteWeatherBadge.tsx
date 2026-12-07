import React, { useCallback, useEffect, useState } from 'react';
import {
  fetchSiteWeather,
  getCachedSiteWeather,
  resolveSiteRegion,
  type SiteWeatherSnapshot,
  type StructuralWeatherRiskLevel,
} from '../../utils/siteWeatherService';

interface SiteWeatherBadgeProps {
  regionCode?: string;
  siteName?: string;
  snapshot?: SiteWeatherSnapshot | null;
  variant?: 'chip' | 'panel';
  showRefresh?: boolean;
  refreshNonce?: number;
  onWeatherLoaded?: (snapshot: SiteWeatherSnapshot) => void;
  onTriggerWeatherNotice?: (snapshot: SiteWeatherSnapshot) => void;
  className?: string;
}

const LEVEL_TONE_CLASSES: Record<StructuralWeatherRiskLevel, string> = {
  safe: 'border-emerald-200 bg-emerald-50/90 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200',
  caution: 'border-amber-300 bg-amber-50/95 text-amber-950 dark:border-amber-600/70 dark:bg-amber-950/45 dark:text-amber-200',
  stop_work: 'border-rose-300 bg-rose-50/95 text-rose-950 dark:border-rose-600/70 dark:bg-rose-950/50 dark:text-rose-200',
};

const ADVISORY_BADGE_CLASSES: Record<StructuralWeatherRiskLevel, string> = {
  safe: 'border-emerald-200 bg-white/80 text-emerald-800 dark:border-emerald-700/50 dark:bg-slate-900/70 dark:text-emerald-300',
  caution: 'border-amber-300 bg-amber-100/80 text-amber-900 dark:border-amber-600/60 dark:bg-amber-900/50 dark:text-amber-200',
  stop_work: 'border-rose-300 bg-rose-100/90 text-rose-900 dark:border-rose-600/60 dark:bg-rose-900/50 dark:text-rose-200',
};

export const SiteWeatherBadge: React.FC<SiteWeatherBadgeProps> = ({
  regionCode,
  siteName,
  snapshot: fixedSnapshot,
  variant = 'chip',
  showRefresh = false,
  refreshNonce = 0,
  onWeatherLoaded,
  onTriggerWeatherNotice,
  className = '',
}) => {
  const region = resolveSiteRegion(regionCode, siteName);
  const [liveSnapshot, setLiveSnapshot] = useState<SiteWeatherSnapshot | null>(
    () => fixedSnapshot ?? getCachedSiteWeather(region.code),
  );
  const [loading, setLoading] = useState(false);

  const loadWeather = useCallback(
    async (forceRefresh: boolean) => {
      if (fixedSnapshot) return;
      setLoading(true);
      try {
        const next = await fetchSiteWeather(region, { forceRefresh });
        setLiveSnapshot(next);
        onWeatherLoaded?.(next);
      } finally {
        setLoading(false);
      }
    },
    [fixedSnapshot, region, onWeatherLoaded],
  );

  useEffect(() => {
    if (fixedSnapshot) {
      setLiveSnapshot(fixedSnapshot);
      return;
    }
    void loadWeather(refreshNonce > 0);
  }, [fixedSnapshot, region.code, refreshNonce, loadWeather]);

  const data = fixedSnapshot ?? liveSnapshot;

  if (variant === 'chip') {
    const level: StructuralWeatherRiskLevel =
      data && data.source !== 'offline_fallback' ? data.risk.level : 'safe';
    return (
      <span
        data-psi-weather-chip="true"
        data-weather-level={level}
        className={`inline-flex flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold leading-tight ${
          data && data.source === 'offline_fallback'
            ? 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            : LEVEL_TONE_CLASSES[level]
        } ${className}`}
        title={data ? data.risk.headline : `${region.label} 실시간 기상 조회 중`}
      >
        <span>📍 {data ? data.regionShortLabel : region.shortLabel}</span>
        {data && data.source !== 'offline_fallback' ? (
          <>
            <span>· {data.weatherIcon} {data.weatherLabel} {data.temperatureC.toFixed(1)}℃</span>
            <span>· 💨 {data.windSpeedMs.toFixed(1)}m/s</span>
            {data.precipitationMm > 0 && <span>· 🌧️ {data.precipitationMm.toFixed(1)}mm</span>}
            {data.snowfallCm > 0 && <span>· ❄️ {data.snowfallCm.toFixed(1)}cm</span>}
            <span className="font-black">{data.risk.badgeText}</span>
          </>
        ) : (
          <span className="opacity-80">{loading ? '기상 불러오는 중…' : '실시간 기상 대기'}</span>
        )}
      </span>
    );
  }

  const level: StructuralWeatherRiskLevel =
    data && data.source !== 'offline_fallback' ? data.risk.level : 'safe';

  return (
    <div
      data-psi-weather-panel="true"
      data-weather-level={level}
      className={`rounded-2xl border p-3.5 transition-colors ${
        data && data.source === 'offline_fallback'
          ? 'border-slate-200 bg-slate-50/90 text-slate-800 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200'
          : LEVEL_TONE_CLASSES[level]
      } ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-black">
            <span>📍 {data ? data.regionLabel : region.label}</span>
            {data && data.source !== 'offline_fallback' ? (
              <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-black text-slate-900 dark:bg-slate-900/80 dark:text-white">
                {data.risk.badgeText}
              </span>
            ) : (
              <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {loading ? '조회 중' : '오프라인 대기'}
              </span>
            )}
            {fixedSnapshot && (
              <span className="rounded-full bg-indigo-600/15 px-2 py-0.5 text-[10px] font-black text-indigo-800 dark:text-indigo-200">
                증빙 시점 기상 고정
              </span>
            )}
          </div>
          <p className="mt-1 text-xs font-bold leading-snug">
            {data && data.source !== 'offline_fallback'
              ? `${data.weatherIcon} ${data.weatherLabel} · 기온 ${data.temperatureC.toFixed(1)}℃ (체감 ${data.apparentTempC.toFixed(1)}℃) · 풍속 ${data.windSpeedMs.toFixed(1)}m/s (돌풍 ${data.windGustMs.toFixed(1)}m/s) · 강수 ${data.precipitationMm.toFixed(1)}mm`
              : data?.risk.headline || '현장 지역 기상 정보를 확인하고 있습니다.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {showRefresh && !fixedSnapshot && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadWeather(true)}
              className="rounded-xl border border-current/25 bg-white/75 px-2.5 py-1 text-[11px] font-black hover:bg-white dark:bg-slate-900/75 dark:hover:bg-slate-900"
            >
              {loading ? '갱신 중…' : '🔄 기상 갱신'}
            </button>
          )}
          {data && data.source !== 'offline_fallback' && data.risk.level !== 'safe' && onTriggerWeatherNotice && (
            <button
              type="button"
              onClick={() => onTriggerWeatherNotice(data)}
              className="rounded-xl bg-rose-600 px-3 py-1 text-[11px] font-black text-white shadow-sm hover:bg-rose-700"
            >
              🔔 기상 안전공지 발송
            </button>
          )}
        </div>
      </div>

      {data && data.source !== 'offline_fallback' && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-current/15 pt-2">
          <div className="flex flex-wrap gap-1.5">
            {data.risk.processAdvisories.map(item => (
              <span
                key={item.process}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${ADVISORY_BADGE_CLASSES[item.status]}`}
              >
                <span>{item.status === 'stop_work' ? '🔴' : item.status === 'caution' ? '🟡' : '🟢'}</span>
                <span>{item.process}:</span>
                <span className="font-black">{item.note}</span>
              </span>
            ))}
          </div>
          <span className="text-[10px] font-bold opacity-75">
            기준: {data.observedAtIso.replace('T', ' ').slice(0, 16)}
          </span>
        </div>
      )}
    </div>
  );
};
