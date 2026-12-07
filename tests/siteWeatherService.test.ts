import { describe, expect, it, vi } from 'vitest';
import {
  describeWmoWeatherCode,
  evaluateStructuralWeatherRisk,
  fetchSiteWeather,
  formatWeatherSnapshotSummary,
  getSiteWeatherRegionByCode,
  inferSiteWeatherRegion,
  KOREA_SITE_WEATHER_REGIONS,
} from '../utils/siteWeatherService';

describe('siteWeatherService (Structural Construction Regional Weather & Risk)', () => {
  it('infers regional coordinates accurately from Korean site names', () => {
    expect(inferSiteWeatherRegion('평택 반도체 P4 골조현장').code).toBe('pyeongtaek-godeok');
    expect(inferSiteWeatherRegion('수원 광교 복합시설').code).toBe('suwon-gwanggyo');
    expect(inferSiteWeatherRegion('인천 송도 B1-15F').code).toBe('incheon-songdo');
    expect(inferSiteWeatherRegion('이름없는 일반 현장').code).toBe(KOREA_SITE_WEATHER_REGIONS[0].code);
    expect(getSiteWeatherRegionByCode('busan').shortLabel).toBe('부산 해운대');
  });

  it('evaluates wind, rain, cold, heatwave, and clear conditions for structural works', () => {
    const calm = evaluateStructuralWeatherRisk({
      temperatureC: 15,
      apparentTempC: 15,
      precipitationMm: 0,
      snowfallCm: 0,
      windSpeedMs: 3.2,
      windGustMs: 5.0,
    });
    expect(calm.level).toBe('safe');
    expect(calm.badgeText).toContain('골조 양호');

    const galeCaution = evaluateStructuralWeatherRisk({
      temperatureC: 11,
      apparentTempC: 9,
      precipitationMm: 0,
      snowfallCm: 0,
      windSpeedMs: 11.4,
      windGustMs: 14.0,
    });
    expect(galeCaution.level).toBe('caution');
    expect(galeCaution.badgeText).toContain('강풍 주의');

    const galeStop = evaluateStructuralWeatherRisk({
      temperatureC: 11,
      apparentTempC: 8,
      precipitationMm: 0,
      snowfallCm: 0,
      windSpeedMs: 15.8,
      windGustMs: 21.0,
    });
    expect(galeStop.level).toBe('stop_work');
    expect(galeStop.processAdvisories.find(a => a.process === '타워크레인·양중')?.status).toBe('stop_work');

    const rainCaution = evaluateStructuralWeatherRisk({
      temperatureC: 18,
      apparentTempC: 18,
      precipitationMm: 2.5,
      snowfallCm: 0,
      windSpeedMs: 4.0,
    });
    expect(rainCaution.level).toBe('caution');
    expect(rainCaution.badgeText).toContain('강우');

    const freezeStop = evaluateStructuralWeatherRisk({
      temperatureC: -6.5,
      apparentTempC: -11.0,
      precipitationMm: 0,
      snowfallCm: 0,
      windSpeedMs: 3.0,
    });
    expect(freezeStop.level).toBe('stop_work');
    expect(freezeStop.badgeText).toContain('혹한');

    const heatStop = evaluateStructuralWeatherRisk({
      temperatureC: 35.5,
      apparentTempC: 37.2,
      precipitationMm: 0,
      snowfallCm: 0,
      windSpeedMs: 1.8,
    });
    expect(heatStop.level).toBe('stop_work');
    expect(heatStop.badgeText).toContain('폭염');
  });

  it('fetches live Open-Meteo payload cleanly and falls back safely when offline', async () => {
    const region = getSiteWeatherRegionByCode('daejeon');
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          time: '2026-12-08T08:00',
          temperature_2m: 4.5,
          apparent_temperature: 1.8,
          precipitation: 0.4,
          snowfall: 0,
          weather_code: 61,
          wind_speed_10m: 11.2,
          wind_gusts_10m: 14.5,
        },
      }),
    }) as unknown as typeof fetch;

    const live = await fetchSiteWeather(region, { forceRefresh: true, fetchImpl: mockFetch });
    expect(live.source).toBe('open_meteo_live');
    expect(live.weatherLabel).toBe('비');
    expect(live.risk.level).toBe('caution');
    expect(formatWeatherSnapshotSummary(live)).toContain('대전 유성');

    const failedFetch = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch;
    const uncachedRegion = getSiteWeatherRegionByCode('jeju');
    const fallback = await fetchSiteWeather(uncachedRegion, { forceRefresh: true, fetchImpl: failedFetch });
    expect(fallback.source).toBe('offline_fallback');
    expect(describeWmoWeatherCode(0).icon).toBe('☀️');
  });
});
