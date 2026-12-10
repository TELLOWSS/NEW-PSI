import { compressImage } from './imageCompression';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  clearSyncedOfflineQueue,
  detectOfflineSyncConflicts,
  flushNexusOfflineQueue,
  isNexusOnline,
  readNexusOfflineQueue,
  writeNexusOfflineQueue,
  type NexusOfflineMutationEntry,
  type NexusOfflineSyncConflict,
  type NexusSyncServerSnapshot,
} from './nexusOfflineQueue';

export interface NexusSyncOptions {
  serverSnapshot?: NexusSyncServerSnapshot;
  serverSender?: (entry: NexusOfflineMutationEntry) => Promise<void>;
}

export interface NexusSyncTelemetry {
  online: boolean;
  supabaseConnected: boolean;
  modeLabel: string;
  pendingCount: number;
  syncedCount: number;
  conflictCount: number;
  conflicts: NexusOfflineSyncConflict[];
  message: string;
}

export const compressFieldPhotoForNexus = async (file: File): Promise<string> => {
  try {
    const base64Data = await compressImage(file);
    return `data:image/jpeg;base64,${base64Data}`;
  } catch {
    if (typeof FileReader === 'undefined') {
      return '';
    }
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('사진 파일을 읽지 못했습니다.'));
      reader.readAsDataURL(file);
    });
  }
};

export const syncNexusOfflineQueueWithServer = async (
  options?: NexusSyncOptions,
): Promise<NexusSyncTelemetry> => {
  const online = isNexusOnline();
  const queueBefore = readNexusOfflineQueue();
  const pendingBefore = queueBefore.filter(item => item.status !== 'synced').length;

  if (!online) {
    return {
      online: false,
      supabaseConnected: false,
      modeLabel: '지하·오프라인 임시저장 모드',
      pendingCount: pendingBefore,
      syncedCount: 0,
      conflictCount: 0,
      conflicts: [],
      message: `오프라인 상태입니다. 대기 중인 ${pendingBefore}건은 서버 전송 연결 및 접수 확인이 필요합니다.`,
    };
  }

  let hasSession = false;
  if (isSupabaseConfigured) {
    try {
      const { data } = await supabase.auth.getSession();
      hasSession = Boolean(data?.session?.access_token);
    } catch {
      hasSession = false;
    }
  }

  const conflicts = options?.serverSnapshot
    ? detectOfflineSyncConflicts(queueBefore, options.serverSnapshot)
    : [];

  if (conflicts.length > 0) {
    const conflictQueueIds = new Set(conflicts.map(c => c.queueId));
    const marked = queueBefore.map(item =>
      conflictQueueIds.has(item.queueId) && item.status !== 'synced'
        ? { ...item, status: 'conflict' as const }
        : item,
    );
    writeNexusOfflineQueue(marked);
  }

  if (!isSupabaseConfigured || !hasSession || !options?.serverSender) {
    const remainingPendingCount = readNexusOfflineQueue().filter(item => item.status !== 'synced').length;
    return {
      online: true,
      supabaseConnected: isSupabaseConfigured && hasSession,
      modeLabel: '로컬 보관(서버 미접수)',
      pendingCount: remainingPendingCount,
      syncedCount: 0,
      conflictCount: conflicts.length,
      conflicts,
      message: remainingPendingCount > 0
        ? `서버 동기화 어댑터가 연결되지 않아 현장 대기 기록 ${remainingPendingCount}건을 삭제하지 않고 로컬에 안전하게 보관했습니다.`
        : '기기 전송대기 기록이 없습니다. 본사 서버 최신 상태는 확인하지 않았습니다.',
    };
  }

  const sender = options.serverSender;
  const result = await flushNexusOfflineQueue(async (entry) => {
    await sender(entry);
  });

  if (result.flushedCount > 0) {
    clearSyncedOfflineQueue();
  }

  const targetLabel = isSupabaseConfigured && hasSession ? '본사 서버' : '로컬 저장소';
  const message =
    conflicts.length > 0
      ? result.flushedCount > 0
        ? `정상 기록 ${result.flushedCount}건을 동기화했으며, 본사 지시·보완과 겹치는 ${conflicts.length}건은 충돌·변경 비교 서랍에서 선택이 필요합니다.`
        : `현장 오프라인 기록과 본사 최신 지시·보완 간 ${conflicts.length}건의 충돌이 감지되었습니다. 비교 서랍에서 반영 방식을 선택해 주세요.`
      : result.flushedCount > 0
        ? `대기 중이던 현장 기록 ${result.flushedCount}건을 ${targetLabel}에 동기화했습니다.`
        : '모든 현장·본사 기록이 최신 상태로 동기화되어 있습니다.';

  return {
    online: true,
    supabaseConnected: isSupabaseConfigured && hasSession,
    modeLabel: isSupabaseConfigured && hasSession ? '실시간 서버 RLS 동기화' : '로컬 하이브리드 동기화',
    pendingCount: result.remainingPendingCount,
    syncedCount: result.flushedCount,
    conflictCount: conflicts.length,
    conflicts,
    message,
  };
};
