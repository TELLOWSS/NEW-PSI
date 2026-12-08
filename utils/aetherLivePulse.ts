import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import { NEXUS_EQUIPMENT_PHOTO_UPDATED_EVENT } from './nexusEquipmentPhotoReport';
import { NEXUS_HQ_LOOP_UPDATED_EVENT } from './nexusHqCommandLoop';
import { PSI_SAFETY_NOTICES_UPDATED_EVENT } from './safetyNoticeStore';

export interface AetherLivePulseEvent {
  source: 'supabase' | 'local';
  category: 'photo' | 'notice' | 'accident' | 'weather';
  label: string;
  tone: 'emerald' | 'amber' | 'crimson' | 'cyan';
  siteId?: string;
}

/**
 * Subscribes to cross-tab storage & Supabase Realtime changes so field reports
 * trigger live meteor shockwaves on the HQ Pure Orb stage.
 */
export const subscribeAetherLivePulse = (
  onEvent: (event: AetherLivePulseEvent) => void,
): (() => void) => {
  if (typeof window === 'undefined') return () => {};

  const onLocalNotice = () =>
    onEvent({
      source: 'local',
      category: 'notice',
      label: 'LIVE PULSE · 현장 긴급 공지 동기화',
      tone: 'amber',
    });

  const onLocalPhoto = () =>
    onEvent({
      source: 'local',
      category: 'photo',
      label: 'LIVE PULSE · 장비 검측 사진 수신',
      tone: 'cyan',
    });

  const onLocalInv = () =>
    onEvent({
      source: 'local',
      category: 'accident',
      label: 'LIVE PULSE · 사고 정밀조사 업데이트',
      tone: 'crimson',
    });

  const onCustomPulse = (ev: Event) => {
    const detail = (ev as CustomEvent<AetherLivePulseEvent>)?.detail;
    if (detail?.label) onEvent(detail);
  };

  window.addEventListener(PSI_SAFETY_NOTICES_UPDATED_EVENT, onLocalNotice);
  window.addEventListener(NEXUS_EQUIPMENT_PHOTO_UPDATED_EVENT, onLocalPhoto);
  window.addEventListener(NEXUS_HQ_LOOP_UPDATED_EVENT, onLocalInv);
  window.addEventListener('psi-aether-live-pulse', onCustomPulse);

  let channel: ReturnType<typeof supabase.channel> | null = null;
  if (isSupabaseConfigured) {
    try {
      channel = supabase
        .channel('psi-aether-live-pulse')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'safety_notices' },
          payload => {
            const title = String((payload.new as Record<string, unknown>)?.title || '신규 현장 공지');
            onEvent({
              source: 'supabase',
              category: 'notice',
              label: `REALTIME · ${title.slice(0, 32)}`,
              tone: 'amber',
            });
          },
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'site_issues' },
          payload => {
            const row = (payload.new as Record<string, unknown>) || {};
            const issueTitle = String(row.title || row.issue_title || '신규 현장 위험보고');
            const siteId = typeof row.site_id === 'string' ? row.site_id : undefined;
            onEvent({
              source: 'supabase',
              category: 'accident',
              label: `REALTIME · ${issueTitle.slice(0, 32)}`,
              tone: 'crimson',
              siteId,
            });
          },
        )
        .subscribe();
    } catch {
      channel = null;
    }
  }

  return () => {
    window.removeEventListener(PSI_SAFETY_NOTICES_UPDATED_EVENT, onLocalNotice);
    window.removeEventListener(NEXUS_EQUIPMENT_PHOTO_UPDATED_EVENT, onLocalPhoto);
    window.removeEventListener(NEXUS_HQ_LOOP_UPDATED_EVENT, onLocalInv);
    window.removeEventListener('psi-aether-live-pulse', onCustomPulse);
    if (channel) {
      try {
        void supabase.removeChannel(channel);
      } catch {
        // ignore cleanup failures
      }
    }
  };
};
