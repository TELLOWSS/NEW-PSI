import React, { useState } from 'react';

interface BeforeAfterPhotoSliderProps {
    beforeSrc: string;
    afterSrc: string;
    beforeLabel?: string;
    afterLabel?: string;
    title?: string;
    onClose: () => void;
}

export const BeforeAfterPhotoSlider: React.FC<BeforeAfterPhotoSliderProps> = ({
    beforeSrc,
    afterSrc,
    beforeLabel = '조치 전',
    afterLabel = '조치 후',
    title = '현장 조치 전·후 비교',
    onClose,
}) => {
    const [position, setPosition] = useState(50);

    return (
        <div
            className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
                    <div>
                        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-indigo-600 dark:text-indigo-400">BEFORE · AFTER COMPARISON</p>
                        <h3 className="text-base font-black text-slate-900 dark:text-white">{title}</h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                        닫기 ✕
                    </button>
                </div>

                <div className="p-5">
                    <div className="relative h-72 sm:h-96 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 select-none dark:border-slate-800">
                        <img
                            src={afterSrc}
                            alt={afterLabel}
                            className="absolute inset-0 h-full w-full object-contain"
                        />
                        <div
                            className="absolute inset-y-0 left-0 overflow-hidden"
                            style={{ width: `${position}%` }}
                        >
                            <img
                                src={beforeSrc}
                                alt={beforeLabel}
                                className="h-full w-full max-w-none object-contain"
                                style={{ width: position > 0 ? `${(100 / position) * 100}%` : '100%' }}
                            />
                        </div>
                        <div
                            className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.65)]"
                            style={{ left: `${position}%` }}
                        >
                            <span className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-indigo-500 bg-white text-xs font-black text-indigo-700 shadow-lg">
                                ⇄
                            </span>
                        </div>
                        <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-rose-600/90 px-2.5 py-1 text-[11px] font-black text-white shadow">
                            {beforeLabel}
                        </span>
                        <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-emerald-600/90 px-2.5 py-1 text-[11px] font-black text-white shadow">
                            {afterLabel}
                        </span>
                    </div>

                    <div className="mt-4 flex items-center gap-3">
                        <span className="text-xs font-black text-rose-600 dark:text-rose-400">{beforeLabel}</span>
                        <input
                            type="range"
                            min={0}
                            max={100}
                            value={position}
                            onChange={(e) => setPosition(Number(e.target.value))}
                            aria-label="조치 전후 사진 비교 슬라이더"
                            className="h-2 flex-1 cursor-pointer accent-indigo-600"
                        />
                        <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">{afterLabel}</span>
                    </div>
                </div>
            </div>
        </div>
    );
};
