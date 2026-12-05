import type { FieldFlowPurpose } from '../config/psiFieldFlow';
import type { NexusViewState } from '../pages/SafetyNexus';

export function nextNexusEntryView(previous: NexusViewState | null, trade: string, purpose?: FieldFlowPurpose): NexusViewState | null {
    const scoped = previous?.trade === trade ? previous : null;
    if (purpose !== 'recheck') return scoped;
    return scoped
        ? { ...scoped, priority: 'recheck-all' }
        : { trade, month: '', active: 0, flat: false, question: null, priority: 'recheck-all' };
}
