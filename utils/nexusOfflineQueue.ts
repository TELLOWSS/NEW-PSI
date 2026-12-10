export const NEXUS_OFFLINE_QUEUE_STORAGE_KEY = 'psi_nexus_offline_sync_queue_v1';
export const NEXUS_OFFLINE_QUEUE_UPDATED_EVENT = 'psi-nexus-offline-queue-updated';

export type NexusOfflineMutationKind =
  | 'pipeline_case'
  | 'equipment_photo'
  | 'visit_ack'
  | 'training_signature';

export type NexusOfflineQueueStatus = 'pending' | 'synced' | 'failed' | 'conflict';

export interface NexusOfflineMutationEntry {
  queueId: string;
  kind: NexusOfflineMutationKind;
  siteId?: string;
  recordId: string;
  summary: string;
  queuedAt: string;
  syncedAt?: string;
  status: NexusOfflineQueueStatus;
  attempts: number;
  lastError?: string;
  localResolution?: { choice: NexusConflictResolutionChoice; hqUpdatedAt: string; hqSummary: string; at: string };
}

export interface NexusOfflineSyncConflict {
  conflictId: string;
  queueId: string;
  kind: NexusOfflineMutationKind;
  siteId?: string;
  recordId: string;
  title: string;
  localSummary: string;
  localUpdatedAt: string;
  hqSummary: string;
  hqUpdatedAt: string;
  hqActor: string;
}

export type NexusConflictResolutionChoice = 'keep_local' | 'accept_hq' | 'merge_both';

export interface NexusSyncServerSnapshot {
  pipelineCases?: readonly {
    caseId: string;
    siteId?: string;
    locationLabel?: string;
    hqDirectiveNote?: string;
    updatedAt?: string;
    status?: string;
  }[];
  equipmentReports?: readonly {
    reportId: string;
    siteId?: string;
    workActivity?: string;
    status?: string;
    hqReviewNote?: string;
    hqReviewer?: string;
    hqReviewedAt?: string;
  }[];
}

let memoryOfflineQueue: NexusOfflineMutationEntry[] = [];

const emitOfflineQueueUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(NEXUS_OFFLINE_QUEUE_UPDATED_EVENT));
  }
};

export const isNexusOnline = (): boolean => {
  if (typeof navigator === 'undefined') return true;
  if (typeof navigator.onLine !== 'boolean') return true;
  return navigator.onLine;
};

export const readNexusOfflineQueue = (): NexusOfflineMutationEntry[] => {
  if (typeof window === 'undefined' || !window.localStorage) return [...memoryOfflineQueue];
  try {
    const raw = window.localStorage.getItem(NEXUS_OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [...memoryOfflineQueue];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryOfflineQueue = parsed;
      return [...parsed];
    }
    return [...memoryOfflineQueue];
  } catch {
    return [...memoryOfflineQueue];
  }
};

let flushInFlightPromise: Promise<{
  flushedCount: number;
  failedCount: number;
  remainingPendingCount: number;
  queue: NexusOfflineMutationEntry[];
}> | null = null;

export const writeNexusOfflineQueue = (entries: readonly NexusOfflineMutationEntry[]): boolean => {
  // Never discard unacknowledged mutations to meet a fixed display limit.
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(NEXUS_OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(entries));
      memoryOfflineQueue = [...entries];
      emitOfflineQueueUpdated();
      return true;
    } catch (error) {
      if (typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(
          new CustomEvent('psi-nexus-offline-queue-quota', {
            detail: { error: error instanceof Error ? error.message : 'QuotaExceededError' },
          }),
        );
      }
      return false;
    }
  }
  memoryOfflineQueue = [...entries];
  return true;
};

export const enqueueNexusOfflineMutation = (
  input: {
    kind: NexusOfflineMutationKind;
    siteId?: string;
    recordId: string;
    summary: string;
  },
  nowIso = new Date().toISOString(),
): { queue: NexusOfflineMutationEntry[]; entry: NexusOfflineMutationEntry; persisted: boolean } => {
  const entry: NexusOfflineMutationEntry = {
    queueId: `NXQ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    kind: input.kind,
    siteId: input.siteId,
    recordId: String(input.recordId || '').trim(),
    summary: String(input.summary || '').trim().slice(0, 140),
    queuedAt: nowIso,
    status: 'pending',
    attempts: 0,
  };
  const current = readNexusOfflineQueue().filter(
    item => !(item.kind === entry.kind && item.siteId === entry.siteId && item.recordId === entry.recordId && item.status === 'pending' && !item.localResolution),
  );
  const next = [entry, ...current];
  const persisted = writeNexusOfflineQueue(next);
  return { queue: persisted ? next : readNexusOfflineQueue(), entry, persisted };
};

export const getPendingOfflineQueueCount = (): number =>
  readNexusOfflineQueue().filter(item => item.status !== 'synced').length;

export const clearSyncedOfflineQueue = (): NexusOfflineMutationEntry[] => {
  const next = readNexusOfflineQueue().filter(item => item.status !== 'synced');
  writeNexusOfflineQueue(next);
  return next;
};

export const resetNexusOfflineQueue = (): void => {
  memoryOfflineQueue = [];
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(NEXUS_OFFLINE_QUEUE_STORAGE_KEY);
      emitOfflineQueueUpdated();
    } catch {
      // Ignore
    }
  }
};

const executeFlushNexusOfflineQueue = async (
  sender: (entry: NexusOfflineMutationEntry) => Promise<void>,
  nowIso = new Date().toISOString(),
): Promise<{
  flushedCount: number;
  failedCount: number;
  remainingPendingCount: number;
  queue: NexusOfflineMutationEntry[];
}> => {
  if (!isNexusOnline()) {
    const queue = readNexusOfflineQueue();
    return {
      flushedCount: 0,
      failedCount: 0,
      remainingPendingCount: queue.filter(i => i.status !== 'synced').length,
      queue,
    };
  }

  const candidateIds = readNexusOfflineQueue()
    .filter(item => item.status !== 'synced' && item.status !== 'conflict')
    .map(item => item.queueId);
  let flushedCount = 0;
  let failedCount = 0;

  for (const queueId of candidateIds) {
    const latestSnapshot = readNexusOfflineQueue();
    const item = latestSnapshot.find(entry => entry.queueId === queueId);
    if (!item || item.status === 'synced' || item.status === 'conflict') {
      continue;
    }

    let nextPatch: NexusOfflineMutationEntry;
    try {
      await sender(item);
      flushedCount++;
      nextPatch = {
        ...item,
        status: 'synced',
        syncedAt: nowIso,
        attempts: item.attempts + 1,
        lastError: undefined,
      };
    } catch (error) {
      failedCount++;
      nextPatch = {
        ...item,
        status: 'failed',
        attempts: item.attempts + 1,
        lastError: error instanceof Error ? error.message : '동기화 오류',
      };
    }

    // Re-read current queue after await so items enqueued concurrently are never clobbered
    const currentAfterAwait = readNexusOfflineQueue();
    const merged = currentAfterAwait.map(entry => (entry.queueId === queueId ? nextPatch : entry));
    writeNexusOfflineQueue(merged);
  }

  const finalQueue = readNexusOfflineQueue();
  return {
    flushedCount,
    failedCount,
    remainingPendingCount: finalQueue.filter(i => i.status !== 'synced').length,
    queue: finalQueue,
  };
};

export const flushNexusOfflineQueue = async (
  sender: (entry: NexusOfflineMutationEntry) => Promise<void>,
  nowIso = new Date().toISOString(),
): Promise<{
  flushedCount: number;
  failedCount: number;
  remainingPendingCount: number;
  queue: NexusOfflineMutationEntry[];
}> => {
  if (flushInFlightPromise) {
    return flushInFlightPromise;
  }
  flushInFlightPromise = executeFlushNexusOfflineQueue(sender, nowIso).finally(() => {
    flushInFlightPromise = null;
  });
  return flushInFlightPromise;
};

export const detectOfflineSyncConflicts = (
  queue: readonly NexusOfflineMutationEntry[],
  serverSnapshot?: NexusSyncServerSnapshot,
): NexusOfflineSyncConflict[] => {
  if (!serverSnapshot) return [];
  const conflicts: NexusOfflineSyncConflict[] = [];
  const cases = serverSnapshot.pipelineCases ?? [];
  const equips = serverSnapshot.equipmentReports ?? [];

  for (const item of queue) {
    if (item.status === 'synced') continue;

    if (item.kind === 'pipeline_case') {
      const exactMatch = cases.find(
        c => c.caseId === item.recordId && Boolean(c.hqDirectiveNote?.trim()),
      );
      const siteNewerDirective =
        exactMatch ??
        cases.find(
          c =>
            Boolean(item.siteId) &&
            c.siteId === item.siteId &&
            Boolean(c.hqDirectiveNote?.trim()) &&
            Boolean(c.updatedAt && c.updatedAt >= item.queuedAt),
        );
      if (siteNewerDirective?.hqDirectiveNote && !(item.localResolution && item.localResolution.hqUpdatedAt === (siteNewerDirective.updatedAt || item.queuedAt) && item.localResolution.hqSummary === siteNewerDirective.hqDirectiveNote)) {
        conflicts.push({
          conflictId: `CFL-${item.queueId}`,
          queueId: item.queueId,
          kind: item.kind,
          siteId: item.siteId ?? siteNewerDirective.siteId,
          recordId: siteNewerDirective.caseId || item.recordId,
          title: siteNewerDirective.locationLabel || '현장 시정조치·작업중지 기록',
          localSummary: item.summary,
          localUpdatedAt: item.queuedAt,
          hqSummary: siteNewerDirective.hqDirectiveNote,
          hqUpdatedAt: siteNewerDirective.updatedAt || item.queuedAt,
          hqActor: '본사 안전보건실 긴급 지시',
        });
      }
    } else if (item.kind === 'equipment_photo') {
      const eqMatch = equips.find(
        e =>
          e.reportId === item.recordId &&
          e.status === 'revision_requested_hq' &&
          Boolean(e.hqReviewNote?.trim()),
      );
      if (eqMatch?.hqReviewNote && !(item.localResolution && item.localResolution.hqUpdatedAt === (eqMatch.hqReviewedAt || item.queuedAt) && item.localResolution.hqSummary === eqMatch.hqReviewNote)) {
        conflicts.push({
          conflictId: `CFL-${item.queueId}`,
          queueId: item.queueId,
          kind: item.kind,
          siteId: item.siteId ?? eqMatch.siteId,
          recordId: eqMatch.reportId,
          title: eqMatch.workActivity || '건설기계 사용전 점검 사진',
          localSummary: item.summary,
          localUpdatedAt: item.queuedAt,
          hqSummary: eqMatch.hqReviewNote,
          hqUpdatedAt: eqMatch.hqReviewedAt || item.queuedAt,
          hqActor: eqMatch.hqReviewer || '본사 사진 검토자 보완요청',
        });
      }
    }
  }

  return conflicts;
};

const CONFLICT_RESOLUTION_TAG: Record<NexusConflictResolutionChoice, string> = {
  keep_local: '[충돌 해결: 현장 입력 우선]',
  accept_hq: '[충돌 해결: 본사 지시 수용]',
  merge_both: '[충돌 해결: 양측 병합]',
};

export const resolveOfflineSyncConflict = (
  queueId: string,
  choice: NexusConflictResolutionChoice,
  conflict: NexusOfflineSyncConflict,
  nowIso = new Date().toISOString(),
): {
  queue: NexusOfflineMutationEntry[];
  resolvedEntry: NexusOfflineMutationEntry | null;
  remainingPendingCount: number;
  resolutionNotice: string;
} => {
  const current = readNexusOfflineQueue();
  let resolvedEntry: NexusOfflineMutationEntry | null = null;
  const tag = CONFLICT_RESOLUTION_TAG[choice];

  const next = current.map(item => {
    if (item.queueId !== queueId || item.status !== 'conflict' || conflict.queueId !== queueId) return item;
    const baseText =
      choice === 'accept_hq'
        ? conflict.hqSummary
        : choice === 'merge_both'
          ? `${conflict.localSummary} / 본사지시: ${conflict.hqSummary}`
          : conflict.localSummary;
    const nextEntry: NexusOfflineMutationEntry = {
      ...item,
      status: 'pending',
      syncedAt: undefined,
      lastError: undefined,
      localResolution: { choice, hqUpdatedAt: conflict.hqUpdatedAt, hqSummary: conflict.hqSummary, at: nowIso },
      summary: `${tag} ${baseText}`.slice(0, 140),
    };
    resolvedEntry = nextEntry;
    return nextEntry;
  });

  const persisted = writeNexusOfflineQueue(next);
  const actualQueue = persisted ? next : readNexusOfflineQueue();
  return {
    queue: actualQueue,
    resolvedEntry: persisted ? resolvedEntry : null,
    remainingPendingCount: actualQueue.filter(i => i.status !== 'synced').length,
    resolutionNotice: !resolvedEntry ? '해결할 충돌 기록이 없습니다.' : persisted ? `${tag} "${conflict.title}" 건의 해결안을 기기에 보관했습니다. 서버 접수 대기 중입니다.` : '기기 저장 실패: 해결안을 다시 확인하고 보관해 주세요.',
  };
};
