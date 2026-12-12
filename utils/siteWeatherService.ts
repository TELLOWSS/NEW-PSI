export type StructuralWeatherRiskLevel = 'safe' | 'caution' | 'stop_work';

export interface SiteWeatherRegion {
  code: string;
  label: string;
  shortLabel: string;
  lat: number;
  lon: number;
  keywords: readonly string[];
}

export interface StructuralWeatherAdvisory {
  process: string;
  status: StructuralWeatherRiskLevel;
  note: string;
}

export interface StructuralWeatherRiskAssessment {
  level: StructuralWeatherRiskLevel;
  badgeText: string;
  headline: string;
  recommendedAction: string;
  processAdvisories: readonly StructuralWeatherAdvisory[];
}

export interface SiteWeatherSnapshot {
  regionCode: string;
  regionLabel: string;
  regionShortLabel: string;
  observedAtIso: string;
  fetchedAtMs: number;
  temperatureC: number;
  apparentTempC: number;
  precipitationMm: number;
  snowfallCm: number;
  windSpeedMs: number;
  windGustMs: number;
  weatherCode: number;
  weatherIcon: string;
  weatherLabel: string;
  risk: StructuralWeatherRiskAssessment;
  source: 'open_meteo_live' | 'cache' | 'offline_fallback';
}

export const SITE_WEATHER_CACHE_KEY = 'psi_site_weather_cache_v1';
export const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;

export const KOREA_SITE_WEATHER_REGIONS: readonly SiteWeatherRegion[] = [
  { code: 'yongin-cheoin', label: '경기 용인시 처인구', shortLabel: '용인 처인구', lat: 37.2343, lon: 127.2013, keywords: ['용인', '원클러스터', '처인', '기흥', '수지', '푸르지오'] },
  { code: 'pyeongtaek-godeok', label: '경기 평택시 고덕동', shortLabel: '평택 고덕', lat: 37.0439, lon: 127.0485, keywords: ['평택', '고덕', '반도체', 'p4', '송탄'] },
  { code: 'hwaseong-dongtan', label: '경기 화성시 동탄', shortLabel: '화성 동탄', lat: 37.2003, lon: 127.0957, keywords: ['화성', '동탄', '봉담', '남양'] },
  { code: 'suwon-gwanggyo', label: '경기 수원시 영통구', shortLabel: '수원 영통·광교', lat: 37.2892, lon: 127.0535, keywords: ['수원', '광교', '영통', '팔달', '장안'] },
  { code: 'seongnam-bundang', label: '경기 성남시 분당구', shortLabel: '성남 분당', lat: 37.3827, lon: 127.1189, keywords: ['성남', '분당', '판교', '위례'] },
  { code: 'seoul-gangnam', label: '서울특별시 강남구', shortLabel: '서울 강남', lat: 37.5172, lon: 127.0473, keywords: ['강남', '서초', '송파', '잠실', '삼성'] },
  { code: 'seoul-gangseo', label: '서울특별시 강서구', shortLabel: '서울 강서', lat: 37.5509, lon: 126.8495, keywords: ['서울', '강서', '마곡', '여의도', '용산', '성수', '영등포'] },
  { code: 'incheon-songdo', label: '인천광역시 연수구 송도', shortLabel: '인천 송도', lat: 37.3924, lon: 126.6392, keywords: ['송도', '연수', '인천'] },
  { code: 'incheon-geomdan', label: '인천광역시 서구 검단', shortLabel: '인천 검단', lat: 37.5955, lon: 126.7016, keywords: ['검단', '청라', '부평'] },
  { code: 'goyang-ilsan', label: '경기 고양시 일산동구', shortLabel: '고양 일산', lat: 37.6584, lon: 126.7745, keywords: ['고양', '일산', '덕양', '창릉'] },
  { code: 'namyangju', label: '경기 남양주시 다산동', shortLabel: '남양주 다산', lat: 37.6249, lon: 127.1503, keywords: ['남양주', '왕숙', '다산', '하남', '구리'] },
  { code: 'ansan', label: '경기 안산시 단원구', shortLabel: '안산 단원', lat: 37.3219, lon: 126.8309, keywords: ['안산', '반월', '시화', '단원'] },
  { code: 'siheung', label: '경기 시흥시 배곧동', shortLabel: '시흥 배곧', lat: 37.3679, lon: 126.7277, keywords: ['시흥', '배곧', '은계', '광명'] },
  { code: 'paju', label: '경기 파주시 운정동', shortLabel: '파주 운정', lat: 37.7176, lon: 126.7436, keywords: ['파주', '운정', '문산'] },
  { code: 'icheon', label: '경기 이천시 부발읍', shortLabel: '이천 부발', lat: 37.2722, lon: 127.435, keywords: ['이천', '여주', '부발'] },
  { code: 'osan', label: '경기 오산시 세교동', shortLabel: '오산 세교', lat: 37.1699, lon: 127.0558, keywords: ['오산', '세교', '안성'] },
  { code: 'gimpo', label: '경기 김포시 고촌읍', shortLabel: '김포 고촌', lat: 37.6022, lon: 126.7689, keywords: ['김포', '한강', '검암'] },
  { code: 'cheongju', label: '충북 청주시 흥덕구', shortLabel: '충북 청주', lat: 36.6424, lon: 127.429, keywords: ['청주', '오창', '충북', '진천', '음성'] },
  { code: 'cheonan-asan', label: '충남 천안·아산시', shortLabel: '천안·아산', lat: 36.8151, lon: 127.1139, keywords: ['천안', '아산', '탕정', '충남', '서산', '당진'] },
  { code: 'daejeon', label: '대전광역시 유성구', shortLabel: '대전 유성', lat: 36.3622, lon: 127.3561, keywords: ['대전', '유성', '도안'] },
  { code: 'sejong', label: '세종특별자치시', shortLabel: '세종시', lat: 36.48, lon: 127.289, keywords: ['세종', '행복도시'] },
  { code: 'busan', label: '부산광역시 해운대구', shortLabel: '부산 해운대', lat: 35.1631, lon: 129.1635, keywords: ['부산', '해운대', '명지', '녹산', '기장'] },
  { code: 'daegu', label: '대구광역시 수성구', shortLabel: '대구 수성', lat: 35.8581, lon: 128.6307, keywords: ['대구', '수성', '구미', '경북', '포항'] },
  { code: 'ulsan', label: '울산광역시 남구', shortLabel: '울산 남구', lat: 35.5384, lon: 129.3114, keywords: ['울산', '온산', '경주'] },
  { code: 'gwangju', label: '광주광역시 광산구', shortLabel: '광주 광산', lat: 35.1396, lon: 126.7937, keywords: ['광주', '전남', '나주', '여수', '전주', '전북'] },
  { code: 'changwon', label: '경남 창원시 성산구', shortLabel: '경남 창원', lat: 35.228, lon: 128.6811, keywords: ['창원', '김해', '양산', '거제', '진주', '경남'] },
  { code: 'jeju', label: '제주특별자치도 제주시', shortLabel: '제주시', lat: 33.4996, lon: 126.5312, keywords: ['제주', '서귀포'] },
];

export const DEFAULT_WEATHER_REGION = KOREA_SITE_WEATHER_REGIONS[0];

export const getSiteWeatherRegionByCode = (code?: string): SiteWeatherRegion => {
  if (!code) return DEFAULT_WEATHER_REGION;
  return (
    KOREA_SITE_WEATHER_REGIONS.find(item => item.code === code) ?? DEFAULT_WEATHER_REGION
  );
};

export const inferSiteWeatherRegion = (text?: string): SiteWeatherRegion => {
  const normalized = String(text || '').trim().toLowerCase();
  if (!normalized) return DEFAULT_WEATHER_REGION;
  for (const region of KOREA_SITE_WEATHER_REGIONS) {
    if (region.keywords.some(kw => normalized.includes(kw.toLowerCase()))) {
      return region;
    }
  }
  return DEFAULT_WEATHER_REGION;
};

export const resolveSiteRegion = (
  regionCode?: string,
  siteNameOrText?: string,
): SiteWeatherRegion => {
  if (regionCode) {
    const found = KOREA_SITE_WEATHER_REGIONS.find(r => r.code === regionCode);
    if (found) return found;
  }
  return inferSiteWeatherRegion(siteNameOrText);
};

export const describeWmoWeatherCode = (
  code: number,
): { icon: string; label: string } => {
  if (code === 0) return { icon: '☀️', label: '맑음' };
  if (code === 1) return { icon: '🌤️', label: '대체로 맑음' };
  if (code === 2) return { icon: '⛅', label: '구름 조금' };
  if (code === 3) return { icon: '☁️', label: '흐림' };
  if (code === 45 || code === 48) return { icon: '🌫️', label: '안개' };
  if ((code >= 51 && code <= 57) || (code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { icon: '🌧️', label: code >= 65 || code === 82 ? '강한 비' : '비' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { icon: '❄️', label: '눈' };
  }
  if (code >= 95) return { icon: '⛈️', label: '뇌우·돌풍' };
  return { icon: '🌤️', label: '기상 보통' };
};

export const evaluateStructuralWeatherRisk = (input: {
  temperatureC: number;
  apparentTempC: number;
  precipitationMm: number;
  snowfallCm: number;
  windSpeedMs: number;
  windGustMs?: number;
}): StructuralWeatherRiskAssessment => {
  const effectiveWind = Math.max(input.windSpeedMs, (input.windGustMs ?? 0) * 0.72);
  const reasons: { level: StructuralWeatherRiskLevel; badge: string; headline: string; action: string }[] = [];

  if (effectiveWind >= 15 || input.windSpeedMs >= 15) {
    reasons.push({
      level: 'stop_work',
      badge: '🔴 강풍 경보',
      headline: `풍속 ${input.windSpeedMs.toFixed(1)}m/s — 타워크레인·갱폼 인양·고소작업 즉시 중지 권고`,
      action: '타워크레인 선회 풀림·자재 결속 상태 확인 후 인양 및 외부 비계 출입을 통제하십시오.',
    });
  } else if (effectiveWind >= 10 || input.windSpeedMs >= 10) {
    reasons.push({
      level: 'caution',
      badge: '🟡 강풍 주의',
      headline: `풍속 ${input.windSpeedMs.toFixed(1)}m/s — 타워크레인·갱폼 인양 풍속 상시 점검`,
      action: '순간풍속 10m/s 초과 시 자재 인양 속도를 낮추고 풍속계 확인을 병행하십시오.',
    });
  }

  if (input.precipitationMm >= 10 || input.snowfallCm >= 2) {
    reasons.push({
      level: 'stop_work',
      badge: '🔴 호우·대설 경보',
      headline: `강수 ${input.precipitationMm.toFixed(1)}mm · 적설 ${input.snowfallCm.toFixed(1)}cm — 외부 골조·타설 중지 권고`,
      action: '슬래브 타설 품질 저하 및 감전·미끄럼 위험이 커 작업을 중지하고 배수·보양을 점검하십시오.',
    });
  } else if (input.precipitationMm >= 0.2 || input.snowfallCm > 0) {
    reasons.push({
      level: 'caution',
      badge: '🟡 강우·강설 주의',
      headline: `강수 ${input.precipitationMm.toFixed(1)}mm 관측 — 타설 보양·누전차단기 점검`,
      action: '콘크리트 타설면 비가림 보양 및 가설 분전반 누전·발판 미끄럼 방지 조치를 확인하십시오.',
    });
  }

  if (input.temperatureC <= -5) {
    reasons.push({
      level: 'stop_work',
      badge: '🔴 혹한·결빙 경보',
      headline: `기온 ${input.temperatureC.toFixed(1)}℃ — 한중 콘크리트 보온 양생·결빙 제빙 필수`,
      action: '거푸집·동바리 존치기간 준수 및 열풍기·천막 보온 양생과 작업발판 결빙 제거를 우선 시행하십시오.',
    });
  } else if (input.temperatureC <= 0) {
    reasons.push({
      level: 'caution',
      badge: '🟡 영하 결빙 주의',
      headline: `기온 ${input.temperatureC.toFixed(1)}℃ — 아침 발판 결빙 제거 및 양생 온도 확인`,
      action: '작업 전 비계·개구부 결빙 상태를 점검하고 초기 동해 방지 조치를 유지하십시오.',
    });
  } else if (input.apparentTempC >= 35 || input.temperatureC >= 35) {
    reasons.push({
      level: 'stop_work',
      badge: '🔴 폭염 경보',
      headline: `체감온도 ${input.apparentTempC.toFixed(1)}℃ — 옥외 철근·타설 무더위 작업중지 권고`,
      action: '오후 2~5시 옥외 중작업 조정, 의무 휴식 및 아이스팩·식염포도당 지급 상태를 확인하십시오.',
    });
  } else if (input.apparentTempC >= 33 || input.temperatureC >= 33) {
    reasons.push({
      level: 'caution',
      badge: '🟡 폭염 주의',
      headline: `체감온도 ${input.apparentTempC.toFixed(1)}℃ — 매시간 수분·그늘 휴식 보장`,
      action: '철근·거푸집 직사광선 작업자 온열질환 징후와 급수·차광막 구비 여부를 확인하십시오.',
    });
  }

  const maxLevel: StructuralWeatherRiskLevel = reasons.some(r => r.level === 'stop_work')
    ? 'stop_work'
    : reasons.some(r => r.level === 'caution')
      ? 'caution'
      : 'safe';

  const topReason =
    reasons.find(r => r.level === maxLevel) ?? reasons[0];

  const pourStatus: StructuralWeatherRiskLevel =
    input.precipitationMm >= 10 || input.temperatureC <= -5 || input.apparentTempC >= 35
      ? 'stop_work'
      : input.precipitationMm >= 0.2 || input.temperatureC <= 0 || input.apparentTempC >= 33
        ? 'caution'
        : 'safe';
  const craneStatus: StructuralWeatherRiskLevel =
    effectiveWind >= 15 || input.windSpeedMs >= 15 || input.precipitationMm >= 10
      ? 'stop_work'
      : effectiveWind >= 10 || input.windSpeedMs >= 10 || input.precipitationMm >= 0.2
        ? 'caution'
        : 'safe';
  const scaffoldStatus: StructuralWeatherRiskLevel =
    maxLevel === 'stop_work' ? 'stop_work' : maxLevel === 'caution' ? 'caution' : 'safe';

  const processAdvisories: StructuralWeatherAdvisory[] = [
    {
      process: '타설·양생',
      status: pourStatus,
      note:
        pourStatus === 'stop_work'
          ? '작업 보류·보온/보양'
          : pourStatus === 'caution'
            ? '양생·비가림 확인'
            : '정상 타설 가능',
    },
    {
      process: '타워크레인·양중',
      status: craneStatus,
      note:
        craneStatus === 'stop_work'
          ? '양중 중지 권고'
          : craneStatus === 'caution'
            ? '풍속 상시 점검'
            : '정상 인양 가능',
    },
    {
      process: '외부 고소·비계',
      status: scaffoldStatus,
      note:
        scaffoldStatus === 'stop_work'
          ? '출입 통제 권고'
          : scaffoldStatus === 'caution'
            ? '안전대·발판 점검'
            : '정상 작업 가능',
    },
  ];

  return {
    level: maxLevel,
    badgeText: topReason ? topReason.badge : '🟢 골조 양호',
    headline: topReason
      ? topReason.headline
      : '기온·풍속·강수 안정 — 타설·갱폼·양중 전 공정 정상 추진 가능',
    recommendedAction: topReason
      ? topReason.action
      : '일상 안전점검 및 작업 전 안전 수칙을 준수하여 정상 공정을 진행하십시오.',
    processAdvisories,
  };
};

const memoryWeatherCache = new Map<string, SiteWeatherSnapshot>();

const readCacheRecord = (regionCode: string): SiteWeatherSnapshot | null => {
  const mem = memoryWeatherCache.get(regionCode);
  if (mem) return mem;
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SITE_WEATHER_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SiteWeatherSnapshot>;
    const hit = map?.[regionCode];
    if (hit && typeof hit.fetchedAtMs === 'number') {
      memoryWeatherCache.set(regionCode, hit);
      return hit;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
};

const writeCacheRecord = (snapshot: SiteWeatherSnapshot): void => {
  memoryWeatherCache.set(snapshot.regionCode, snapshot);
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(SITE_WEATHER_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, SiteWeatherSnapshot>) : {};
    map[snapshot.regionCode] = snapshot;
    window.localStorage.setItem(SITE_WEATHER_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage write errors
  }
};

export const getCachedSiteWeather = (regionCode: string): SiteWeatherSnapshot | null =>
  readCacheRecord(regionCode);

export const fetchSiteWeather = async (
  region: SiteWeatherRegion,
  opts: { forceRefresh?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<SiteWeatherSnapshot> => {
  const cached = readCacheRecord(region.code);
  const nowMs = Date.now();
  if (cached && !opts.forceRefresh && nowMs - cached.fetchedAtMs < WEATHER_CACHE_TTL_MS) {
    return cached.source === 'open_meteo_live' ? { ...cached, source: 'cache' } : cached;
  }

  const doFetch = opts.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : null);
  if (!doFetch) {
    return buildOfflineFallbackSnapshot(region, cached);
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller ? setTimeout(() => controller.abort(), 6000) : null;

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${region.lat}&longitude=${region.lon}` +
      `&current=temperature_2m,apparent_temperature,precipitation,rain,snowfall,weather_code,wind_speed_10m,wind_gusts_10m` +
      `&wind_speed_unit=ms&timezone=Asia%2FSeoul`;
    const res = await doFetch(url, { signal: controller?.signal });
    if (!res.ok) {
      throw new Error(`Weather API status ${res.status}`);
    }
    const json = (await res.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        apparent_temperature?: number;
        precipitation?: number;
        snowfall?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        wind_gusts_10m?: number;
      };
    };
    const cur = json.current;
    if (!cur || typeof cur.temperature_2m !== 'number') {
      throw new Error('Malformed Open-Meteo response');
    }

    const temp = Number(cur.temperature_2m ?? 0);
    const apparent = Number(cur.apparent_temperature ?? temp);
    const precip = Number(cur.precipitation ?? 0);
    const snow = Number(cur.snowfall ?? 0);
    const wind = Number(cur.wind_speed_10m ?? 0);
    const gust = Number(cur.wind_gusts_10m ?? wind);
    const wmoCode = Number(cur.weather_code ?? 0);
    const wmoDesc = describeWmoWeatherCode(wmoCode);
    const risk = evaluateStructuralWeatherRisk({
      temperatureC: temp,
      apparentTempC: apparent,
      precipitationMm: precip,
      snowfallCm: snow,
      windSpeedMs: wind,
      windGustMs: gust,
    });

    const snapshot: SiteWeatherSnapshot = {
      regionCode: region.code,
      regionLabel: region.label,
      regionShortLabel: region.shortLabel,
      observedAtIso: cur.time || new Date(nowMs).toISOString(),
      fetchedAtMs: nowMs,
      temperatureC: temp,
      apparentTempC: apparent,
      precipitationMm: precip,
      snowfallCm: snow,
      windSpeedMs: wind,
      windGustMs: gust,
      weatherCode: wmoCode,
      weatherIcon: wmoDesc.icon,
      weatherLabel: wmoDesc.label,
      risk,
      source: 'open_meteo_live',
    };

    writeCacheRecord(snapshot);
    return snapshot;
  } catch {
    return buildOfflineFallbackSnapshot(region, cached);
  } finally {
    if (timerId !== null) clearTimeout(timerId);
  }
};

const buildOfflineFallbackSnapshot = (
  region: SiteWeatherRegion,
  cached: SiteWeatherSnapshot | null,
): SiteWeatherSnapshot => {
  if (cached && cached.source !== 'offline_fallback') {
    return { ...cached, source: 'cache' };
  }
  const fallbackRisk = evaluateStructuralWeatherRisk({
    temperatureC: 12,
    apparentTempC: 12,
    precipitationMm: 0,
    snowfallCm: 0,
    windSpeedMs: 2.0,
    windGustMs: 3.5,
  });
  return {
    regionCode: region.code,
    regionLabel: region.label,
    regionShortLabel: region.shortLabel,
    observedAtIso: new Date().toISOString(),
    fetchedAtMs: Date.now(),
    temperatureC: 0,
    apparentTempC: 0,
    precipitationMm: 0,
    snowfallCm: 0,
    windSpeedMs: 0,
    windGustMs: 0,
    weatherCode: -1,
    weatherIcon: '📡',
    weatherLabel: '기상 연결 대기',
    risk: {
      ...fallbackRisk,
      badgeText: '⚪ 기상 수신 대기',
      headline: '실시간 기상청·Open-Meteo 데이터를 불러오는 중이거나 오프라인 상태입니다.',
    },
    source: 'offline_fallback',
  };
};

export const formatWeatherSnapshotSummary = (snapshot?: SiteWeatherSnapshot | null): string => {
  if (!snapshot) return '';
  if (snapshot.source === 'offline_fallback') {
    return `📍 ${snapshot.regionShortLabel} · ${snapshot.weatherLabel}`;
  }
  const rainPart =
    snapshot.precipitationMm > 0
      ? ` · 강수 ${snapshot.precipitationMm.toFixed(1)}mm`
      : snapshot.snowfallCm > 0
        ? ` · 적설 ${snapshot.snowfallCm.toFixed(1)}cm`
        : '';
  return `📍 ${snapshot.regionShortLabel} · ${snapshot.weatherIcon} ${snapshot.weatherLabel} ${snapshot.temperatureC.toFixed(1)}℃ · 💨 ${snapshot.windSpeedMs.toFixed(1)}m/s${rainPart} (${snapshot.risk.badgeText})`;
};
