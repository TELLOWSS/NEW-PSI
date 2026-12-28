import type { WorkerRecord } from '../types';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import type { Evidence } from './psiEvidence';
import type { Round } from './statisticsReview';

// Only allocate absences from an intact source. A filtered list or an archive that
// discarded the non-submitted rows must not silently convert missing data to zero.
export function rosterCoverage(rounds: Round[], rows: Evidence[], records: WorkerRecord[], absent?: number) {
    const coverage = new Map<string, number>();
    if (absent === undefined || rows.length + absent !== records.length) return coverage;
    const submissions = new Set(rows.map((row) => row.id));
    const seen = new Set<string>();
    const absences = new Map<string, number>();
    const sites = new Map(rounds.map((r) => [r.day, r.sites]));
    if (
        submissions.size !== rows.length ||
        rounds.some((r) => r.size !== r.total + r.blank.length) ||
        rounds.reduce((count, r) => count + r.size, 0) !== rows.length
    )
        return coverage;
    for (const r of records) {
        const id = String(r.id ?? '').trim();
        if (!id || seen.has(id)) return coverage;
        seen.add(id);
        if (!isNonSubmittedRecord(r)) {
            if (!submissions.has(id)) return coverage;
            continue;
        }
        if (submissions.has(id)) return coverage;
        const day = String(r.date ?? '').trim();
        const source = String(r.siteId ?? '').trim();
        const meta = String(r.psiBigDataMeta?.siteId ?? '').trim();
        const active = sites.get(day);
        if (
            !active ||
            active.length !== 1 ||
            active[0] === '미지정' ||
            active[0] !== (source || meta) ||
            (source && meta && source !== meta)
        )
            return coverage;
        absences.set(day, (absences.get(day) ?? 0) + 1);
    }
    for (const r of rounds) {
        // Without a non-submission entry we cannot infer the roster from submissions alone.
        if (absences.has(r.day)) coverage.set(r.day, absences.get(r.day)!);
    }
    return coverage;
}
