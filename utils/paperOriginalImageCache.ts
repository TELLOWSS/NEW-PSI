import { useEffect, useState } from 'react';
import type { WorkerRecord } from '../types';
import { getPaperWorkspaceSession } from './paperWorkspaceSession';

const MAX_CACHE_ENTRIES = 36;
const imageCache = new Map<string, string>();
let indexedFilesRef: File[] | null = null;
let recordFileIndex: Map<string, number> | null = null;
let indexPromise: Promise<Map<string, number>> | null = null;

const isValidImageDataUrl = (value: unknown): value is string =>
    typeof value === 'string' && value.length > 50;

const setCache = (id: string, dataUrl: string) => {
    if (imageCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = imageCache.keys().next().value;
        if (oldestKey) imageCache.delete(oldestKey);
    }
    imageCache.set(id, dataUrl);
};

async function ensureFileIndex(files: File[]): Promise<Map<string, number>> {
    if (indexedFilesRef === files && recordFileIndex) return recordFileIndex;
    if (indexedFilesRef === files && indexPromise) return indexPromise;

    indexedFilesRef = files;
    recordFileIndex = null;
    indexPromise = (async () => {
        const map = new Map<string, number>();
        for (let i = 0; i < files.length; i += 1) {
            try {
                const parsed = JSON.parse((await files[i].text()).replace(/^\uFEFF/, '')) as {
                    records?: Array<{ id?: unknown }>;
                };
                if (!Array.isArray(parsed?.records)) continue;
                for (const r of parsed.records) {
                    const id = String(r?.id || '').trim();
                    if (id && !map.has(id)) map.set(id, i);
                }
            } catch {
                // Skip unreadable files gracefully.
            }
        }
        if (indexedFilesRef === files) {
            recordFileIndex = map;
        }
        return map;
    })();
    return indexPromise;
}

/**
 * Lazily restores `originalImage` for ONE record from the session's local File[]
 * handles without loading 500MB of base64 scans into browser memory at once.
 */
export async function resolveWorkerOriginalImage(record: Pick<WorkerRecord, 'id' | 'originalImage'>): Promise<string | null> {
    if (isValidImageDataUrl(record.originalImage)) {
        return record.originalImage.startsWith('data:')
            ? record.originalImage
            : `data:image/jpeg;base64,${record.originalImage}`;
    }
    const id = String(record.id || '').trim();
    if (!id) return null;
    if (imageCache.has(id)) return imageCache.get(id) || null;

    const sessionFiles = getPaperWorkspaceSession().files;
    if (!Array.isArray(sessionFiles) || sessionFiles.length === 0) return null;

    const idxMap = await ensureFileIndex(sessionFiles);
    const fileIndex = idxMap.get(id);
    if (fileIndex === undefined || !sessionFiles[fileIndex]) return null;

    try {
        const parsed = JSON.parse((await sessionFiles[fileIndex].text()).replace(/^\uFEFF/, '')) as {
            records?: Array<{ id?: unknown; originalImage?: unknown }>;
        };
        const found = Array.isArray(parsed?.records)
            ? parsed.records.find((item) => String(item?.id || '').trim() === id)
            : undefined;
        if (!found || !isValidImageDataUrl(found.originalImage)) return null;
        const normalized = found.originalImage.startsWith('data:')
            ? found.originalImage
            : `data:image/jpeg;base64,${found.originalImage}`;
        setCache(id, normalized);
        return normalized;
    } catch {
        return null;
    }
}

export function clearOriginalImageCache(): void {
    imageCache.clear();
    indexedFilesRef = null;
    recordFileIndex = null;
    indexPromise = null;
}

export function useLazyOriginalImage(record: Pick<WorkerRecord, 'id' | 'originalImage'>): string | null {
    const direct = isValidImageDataUrl(record.originalImage)
        ? (record.originalImage.startsWith('data:') ? record.originalImage : `data:image/jpeg;base64,${record.originalImage}`)
        : null;
    const [resolved, setResolved] = useState<string | null>(() => {
        if (direct) return direct;
        return imageCache.get(String(record.id || '').trim()) || null;
    });

    useEffect(() => {
        if (direct) {
            setResolved(direct);
            return;
        }
        const id = String(record.id || '').trim();
        if (!id) {
            setResolved(null);
            return;
        }
        if (imageCache.has(id)) {
            setResolved(imageCache.get(id) || null);
            return;
        }
        let cancelled = false;
        setResolved(null);
        void resolveWorkerOriginalImage(record).then((img) => {
            if (!cancelled) setResolved(img);
        });
        return () => {
            cancelled = true;
        };
    }, [direct, record.id, record.originalImage]);

    return direct || resolved;
}
