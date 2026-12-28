import React from 'react';
import type { Round } from '../../utils/statisticsReview';
import type { WritingDay } from '../../utils/writingProgress';
import { mountBoard } from './PsiBoard.mjs';
import css from './PsiBoard.css?raw';

// Project only counts into the view. No worker IDs, site names or response text.
export function PsiBoardButton({
    rounds,
    writing,
    day,
}: {
    rounds: Round[];
    writing: Map<string, WritingDay>;
    day: string;
}) {
    const host = React.useRef<HTMLDivElement>(null);
    const dialog = React.useRef<HTMLDialogElement>(null);
    const [opened, setOpened] = React.useState(false);
    React.useEffect(() => {
        if (!opened || !host.current || !dialog.current) return;
        const root = host.current.shadowRoot ?? host.current.attachShadow({ mode: 'open' });
        const styles = document.createElement('style');
        styles.textContent = css;
        root.replaceChildren(styles);
        const sites = new Map<string, number>();
        const points = rounds.map((r) => {
            const w = writing.get(r.day);
            const site = r.sites[0];
            if (!sites.has(site)) sites.set(site, sites.size);
            const valid = r.sites.length === 1 && site && site !== '미지정';
            const depth = w?.measures[0],
                joint = w?.measures[2];
            return {
                day: r.day,
                form: ['1차', '2차', '3차'].includes(r.forms) ? r.forms : '혼합',
                other: r.size - r.total - r.blank.length,
                absent: r.nonSubmitted,
                block: !valid,
                site: sites.get(site),
                n: r.total,
                yes: r.yes,
                co: r.checkOnly,
                wo: r.wordOnly,
                both: r.both,
                blank: r.blank.length,
                depth: depth?.positive,
                depthN: depth?.valid ?? 0,
                joint: joint?.positive,
                jointN: joint?.valid ?? 0,
                w,
            };
        });
        const modal = dialog.current;
        const dispose = mountBoard(root, points, () => modal.close(), day);
        if (!modal.open) modal.showModal();
        return () => {
            dispose?.();
            root.replaceChildren();
        };
    }, [opened, rounds, writing, day]);
    return (
        <>
            <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => setOpened(true)}
                style={{ background: '#155bc0', borderRadius: 9, color: 'white', fontWeight: 700, padding: '8px 12px' }}
            >
                그래프·교차분석
            </button>
            <dialog
                ref={dialog}
                onClose={() => setOpened(false)}
                aria-label="위험성평가 기록 분석"
                style={{
                    width: '100vw',
                    height: '100dvh',
                    maxWidth: '100vw',
                    maxHeight: '100dvh',
                    padding: 0,
                    border: 0,
                    margin: 0,
                    background: '#090f20',
                }}
            >
                <div ref={host} />
            </dialog>
        </>
    );
}
