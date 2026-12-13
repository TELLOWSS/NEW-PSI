import type { NexusEquipmentPhotoSubmission } from './nexusEquipmentPhotoReport';
import type { NexusAiInvestigationRecord } from './nexusHqCommandLoop';
import type { NexusPipelineCase } from './nexusQuickPipeline';
import type { NexusManagedSite } from './nexusSiteRegistry';
import { WEATHER_CACHE_TTL_MS, type SiteWeatherSnapshot } from './siteWeatherService';

export type OrbCaseFilter = 'open' | 'stopped' | 'investigations' | 'actions' | 'history' | 'closed' | 'working' | 'recheck';

export interface OrbPriority {
  portal: 'photo' | 'weather' | 'accident' | 'sites';
  filter?: OrbCaseFilter;
  tone: 'urgent' | 'pending' | 'info';
  title: string;
  detail: string;
}

export function isCurrentWeather(w: SiteWeatherSnapshot | undefined, now: number): w is SiteWeatherSnapshot {
  return !!w && w.source !== 'offline_fallback' && now >= w.fetchedAtMs &&
    now - w.fetchedAtMs < WEATHER_CACHE_TTL_MS;
}

// Scope is resolved before ranking. Every card opens the same records used for its count.
export function buildOrbOperations(
  photos: readonly NexusEquipmentPhotoSubmission[],
  investigations: readonly NexusAiInvestigationRecord[],
  cases: readonly NexusPipelineCase[],
  sites: readonly NexusManagedSite[],
  weather: Readonly<Record<string, SiteWeatherSnapshot>>,
) {
  const pending = photos.filter(p => p.status === 'submitted_to_hq')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const reviews = investigations.filter(i => i.status !== 'hq_approved_propagated');
  const history = investigations.filter(i => i.status === 'hq_approved_propagated');
  const open = cases.filter(c => c.status !== 'closed');
  const stopped = open.filter(c => c.stopWorkFlag);
  const actions = open.filter(c => !c.stopWorkFlag);
  const closed = cases.filter(c => c.status === 'closed');
  const working = open.filter(c => c.status !== 'recheck_pending');
  const recheck = open.filter(c => c.status === 'recheck_pending');
  const revise = photos.filter(p => p.status === 'revision_requested_hq');
  const verified = photos.filter(p => p.status === 'hq_verified_for_ceo' || p.status === 'reported_to_ceo');
  const alerts = sites.filter(s => {
    const level = weather[s.siteId]?.risk.level;
    return level === 'stop_work' || level === 'caution';
  }).sort((a, b) => {
    const x = weather[a.siteId], y = weather[b.siteId];
    return Number(y.risk.level === 'stop_work') - Number(x.risk.level === 'stop_work') ||
      y.windGustMs - x.windGustMs;
  });
  const missing = sites.filter(s => !weather[s.siteId]);
  const priorities: OrbPriority[] = [];
  if (stopped.length) priorities.push({
    portal: 'accident', filter: 'stopped', tone: 'urgent',
    title: `작업중지 ${stopped.length}건`, detail: stopped[0].locationLabel,
  });
  if (alerts.length) priorities.push({
    portal: 'weather', tone: weather[alerts[0].siteId].risk.level === 'stop_work' ? 'urgent' : 'pending',
    title: `기상 경보 ${alerts.length}곳`, detail: alerts[0].siteName,
  });
  if (reviews.length) priorities.push({
    portal: 'accident', filter: 'investigations', tone: 'pending',
    title: `사고조사 미결 ${reviews.length}건`, detail: reviews[0].incidentTitle,
  });
  if (actions.length) priorities.push({
    portal: 'accident', filter: 'actions', tone: 'pending',
    title: `후속 조치 ${actions.length}건`, detail: actions[0].locationLabel,
  });
  if (pending.length) priorities.push({
    portal: 'photo', tone: 'pending', title: `사진 검토 대기 ${pending.length}건`,
    detail: `${pending[0].siteName} · ${pending[0].equipmentLabel}`,
  });
  if (missing.length) priorities.push({
    portal: 'weather', tone: 'info', title: `기상 미수신 ${missing.length}곳`,
    detail: '수신 상태 확인 및 다시 불러오기',
  });
  if (!priorities.length) priorities.push({
    portal: 'sites', tone: 'info', title: sites.length ? '대기 항목 없음' : '현장 설정 확인',
    detail: `현장 ${sites.length}곳 · 현장별 현황 보기`,
  });
  return { pending, revise, verified, reviews, history, stopped, actions, working, recheck, closed, alerts, missing, priorities };
}
