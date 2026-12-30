import React, { useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
    GUIDANCE_LANGUAGE_SPECS,
    type GuidanceHazardKey,
    type GuidanceLanguageCode,
    type MonthlyGuidanceInsights,
} from '../../utils/monthlyGuidanceMultilingual';
import './MonthlyOnePageCard.css';

interface Props {
    language: GuidanceLanguageCode;
    siteName: string;
    periodLabel: string;
    insights: MonthlyGuidanceInsights;
    completedActionNote?: string;
    qrValue?: string;
    showQr?: boolean;
    paperSize?: 'a4' | 'a3';
    forBatchPrint?: boolean;
    cardRef?: React.RefObject<HTMLElement | null>;
    onFitStatus?: (fitsOnePage: boolean) => void;
}

const DEFAULT_HAZARD_KEYS: readonly GuidanceHazardKey[] = ['fall', 'falling-object', 'caught'];

const HazardPictogram: React.FC<{ hazardKey: GuidanceHazardKey }> = ({ hazardKey }) => {
    const common = {
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round' as const,
        strokeLinejoin: 'round' as const,
        className: 'mg-a4-hazard-svg',
        'aria-hidden': true,
    };

    switch (hazardKey) {
        case 'fall':
            return (
                <svg {...common}>
                    <path d="M3 19h10" />
                    <path d="M13 19v-8" />
                    <circle cx="17" cy="6" r="1.8" />
                    <path d="M17 8v3l2.5 2M17 10l-3 1.5M17 11l-1.5 3.5" />
                    <path d="M15.5 16.5 15.5 20M18.5 17.5 18.5 20" strokeDasharray="1.5 2" />
                </svg>
            );
        case 'falling-object':
            return (
                <svg {...common}>
                    <path d="M12 3v8" />
                    <path d="m9 8 3 3 3-3" />
                    <rect x="6" y="13" width="12" height="5" rx="1" />
                    <path d="M4 21h16" />
                </svg>
            );
        case 'caught':
            return (
                <svg {...common}>
                    <circle cx="8" cy="12" r="3.5" />
                    <circle cx="16" cy="12" r="3.5" />
                    <path d="M12 4v4M12 16v4" />
                    <path d="M10.8 6.8 12 8l1.2-1.2M10.8 17.2 12 16l1.2 1.2" />
                </svg>
            );
        case 'crushed':
            return (
                <svg {...common}>
                    <rect x="5" y="4" width="14" height="6" rx="1" />
                    <path d="M12 10v5m-2.5-2.5L12 15l2.5-2.5" />
                    <path d="M4 19h16" />
                    <path d="M8 19v-2h8v2" />
                </svg>
            );
        case 'collapse':
            return (
                <svg {...common}>
                    <path d="M4 20h16" />
                    <path d="M5 10 9 5l4 4-3 5-5-4Z" />
                    <path d="M15 8l4 3-2 6-4-2 2-7Z" />
                    <path d="M10 19h4" />
                </svg>
            );
        case 'electric':
            return (
                <svg {...common}>
                    <path d="M13 2 5 13h6l-1 9 9-12h-6l0-8Z" />
                </svg>
            );
        case 'fire':
            return (
                <svg {...common}>
                    <path d="M12 3c2.5 3.5 5 6 5 9.5a5 5 0 0 1-10 0c0-2 1-3.8 2.4-5.4.1 1.7 1 2.8 2 2.8 1.4 0 1.4-2.5.6-6.9Z" />
                    <path d="M6 21h12" />
                </svg>
            );
        case 'cut':
            return (
                <svg {...common}>
                    <path d="M4 19 19 4" />
                    <path d="M14 4h5v5" />
                    <path d="M5 10l4 4m-6 1 6 6" />
                </svg>
            );
        case 'collision':
            return (
                <svg {...common}>
                    <path d="M3 15V9a2 2 0 0 1 2-2h7l3 4h4a2 2 0 0 1 2 2v2" />
                    <circle cx="7" cy="16.5" r="2" />
                    <circle cx="17" cy="16.5" r="2" />
                    <path d="M9 16.5h6M3 15h2" />
                </svg>
            );
        case 'asphyxia':
            return (
                <svg {...common}>
                    <path d="M4 10c2-2 4-2 6 0s4 2 6 0 4-2 4 0" />
                    <path d="M4 15c2-2 4-2 6 0s4 2 6 0 4-2 4 0" />
                    <circle cx="12" cy="5.5" r="1.5" />
                </svg>
            );
        case 'heat':
            return (
                <svg {...common}>
                    <path d="M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0Z" />
                    <path d="M12 10v6" />
                </svg>
            );
        case 'slip-trip':
            return (
                <svg {...common}>
                    <circle cx="14" cy="5" r="1.7" />
                    <path d="M13 7.5 10 11l4 2-2 5" />
                    <path d="M10 11 6 12.5" />
                    <path d="M14 13l4-1" />
                    <path d="M3 20c2-1 4 1 6 0s4 1 6 0 4 1 6 0" />
                </svg>
            );
        default:
            return (
                <svg {...common}>
                    <path d="M12 3 2.5 19.5h19L12 3Z" />
                    <path d="M12 9v5" />
                    <circle cx="12" cy="16.8" r="0.7" fill="currentColor" stroke="none" />
                </svg>
            );
    }
};

const formatDeltaPill = (delta: number | null): { text: string; toneClass: string } | null => {
    if (delta === null || !Number.isFinite(delta)) return null;
    if (delta > 0) return { text: `▲ +${delta.toFixed(1)}%p`, toneClass: 'is-up' };
    if (delta < 0) return { text: `▼ ${delta.toFixed(1)}%p`, toneClass: 'is-down' };
    return { text: '= 0.0%p', toneClass: 'is-flat' };
};

export const MonthlyOnePageCard: React.FC<Props> = ({
    language,
    siteName,
    periodLabel,
    insights,
    completedActionNote = '',
    qrValue,
    showQr = true,
    paperSize = 'a4',
    forBatchPrint = false,
    cardRef,
    onFitStatus,
}) => {
    const spec = GUIDANCE_LANGUAGE_SPECS[language];
    const koSpec = GUIDANCE_LANGUAGE_SPECS.ko;
    const isForeign = language !== 'ko';
    const internalRef = useRef<HTMLElement>(null);
    const sheetRef = cardRef ?? internalRef;
    const [fitsOnePage, setFitsOnePage] = useState(true);

    // Strictly cap at 3 core hazards so every language fits cleanly on ONE readable A4/A3 page.
    const topThreeKeys: GuidanceHazardKey[] = insights.topHazards.length
        ? insights.topHazards.slice(0, 3).map((h) => h.key)
        : [...DEFAULT_HAZARD_KEYS];

    const topCategoryKo = insights.voice.byCategory[0]?.label || '일반 안전 의견';
    const localizedCategory = spec.categories[topCategoryKo] || topCategoryKo;
    const voiceLine =
        insights.voice.opinionTotal > 0
            ? spec.ui.voiceSummary(insights.voice.opinionTotal, insights.voice.immediateTotal, localizedCategory)
            : spec.ui.voiceEmpty;
    const trimmedActionNote = completedActionNote.trim();
    const deltaPill = formatDeltaPill(insights.deltaParticipation ?? null);

    useEffect(() => {
        if (forBatchPrint || !sheetRef.current) return;
        const el = sheetRef.current;
        // 273mm printable A4 height at 96dpi ≈ 1031px; keep a clear margin buffer so print never spills.
        const fits = el.scrollHeight <= 1031;
        setFitsOnePage(fits);
        onFitStatus?.(fits);
    }, [language, siteName, periodLabel, insights, trimmedActionNote, showQr, paperSize, forBatchPrint, onFitStatus, sheetRef]);

    return (
        <article
            ref={sheetRef}
            lang={spec.locale}
            data-mg-a4-sheet={language}
            data-mg-paper={paperSize}
            data-mg-a4-fits={fitsOnePage ? '1' : '0'}
            className={`mg-a4-sheet ${paperSize === 'a3' ? 'is-a3' : ''}`}
            style={{
                fontFamily: spec.fontFamily,
                lineHeight: spec.lineHeight,
                wordBreak: spec.wordBreak,
                overflowWrap: spec.overflowWrap,
                ['--mg-lang-scale' as string]: spec.fontScale,
            }}
        >
            <header className="mg-a4-header">
                <div style={{ minWidth: 0 }}>
                    <span className="mg-a4-kicker">{spec.ui.sheetBadge}</span>
                    <h3 className="mg-a4-title">{spec.ui.title}</h3>
                    {isForeign && (
                        <small className="mg-a4-hazard-ko" lang="ko-KR">
                            관리자 확인용: {koSpec.ui.title} ({spec.reviewBadge})
                        </small>
                    )}
                </div>
                <div className="mg-a4-meta">
                    <div>{siteName}</div>
                    <div>{periodLabel}</div>
                    <span className="mg-a4-lang-pill">
                        {spec.nativeName} · {spec.code.toUpperCase()}
                    </span>
                </div>
            </header>

            <section>
                <h4 className="mg-a4-section-title">
                    <span>▲</span>
                    <span>{spec.ui.topHazardsTitle}</span>
                </h4>
                <div className="mg-a4-hazards">
                    {topThreeKeys.map((key, idx) => {
                        const hz = spec.hazards[key];
                        const koHz = koSpec.hazards[key];
                        return (
                            <div key={key} className="mg-a4-hazard-row">
                                <div className="mg-a4-hazard-badge" aria-hidden="true">
                                    <span className="mg-a4-hazard-num">{idx + 1}</span>
                                    <HazardPictogram hazardKey={key} />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                    <p className="mg-a4-hazard-label">{hz.label}</p>
                                    <p className="mg-a4-hazard-action">{hz.action}</p>
                                    {isForeign && (
                                        <span className="mg-a4-hazard-ko" lang="ko-KR">
                                            [{koHz.label}] {koHz.action}
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </section>

            <section className="mg-a4-pair">
                <div className="mg-a4-box is-voice">
                    <h4 className="mg-a4-section-title">{spec.ui.voiceTitle}</h4>
                    <p>{voiceLine}</p>
                    {isForeign && (
                        <small className="mg-a4-hazard-ko" lang="ko-KR">
                            {insights.voice.opinionTotal > 0
                                ? koSpec.ui.voiceSummary(
                                      insights.voice.opinionTotal,
                                      insights.voice.immediateTotal,
                                      topCategoryKo,
                                  )
                                : koSpec.ui.voiceEmpty}
                        </small>
                    )}
                    {trimmedActionNote && (
                        <div className="mg-a4-action-done" lang="ko-KR">
                            <span className="mg-a4-action-done-tag">✓ 대표 조치 완료</span>
                            <span>{trimmedActionNote}</span>
                        </div>
                    )}
                </div>
                <div className="mg-a4-box is-growth">
                    <h4 className="mg-a4-section-title">{spec.ui.growthTitle}</h4>
                    <p className="mg-a4-growth-line">
                        <span>{spec.ui.growthSummary(insights.participationRate, insights.submittedCount)}</span>
                        {deltaPill && (
                            <span className={`mg-a4-delta-pill ${deltaPill.toneClass}`} lang="ko-KR">
                                {deltaPill.text}
                            </span>
                        )}
                    </p>
                    <small>{spec.ui.growthPraise}</small>
                    {isForeign && (
                        <small className="mg-a4-hazard-ko" lang="ko-KR">
                            관리자 확인용: {koSpec.ui.growthSummary(insights.participationRate, insights.submittedCount)}
                            {deltaPill ? (
                                <>
                                    {' '}
                                    <span style={{ whiteSpace: 'nowrap' }}>(전월 대비 {deltaPill.text})</span>
                                </>
                            ) : null}
                        </small>
                    )}
                </div>
            </section>

            <section className="mg-a4-promise">
                <small>{spec.ui.promiseTitle}</small>
                <strong>{spec.ui.promiseText}</strong>
                {isForeign && (
                    <span className="mg-a4-promise-ko" lang="ko-KR">
                        {koSpec.ui.promiseText}
                    </span>
                )}
            </section>

            <section>
                <h4 className="mg-a4-section-title">{spec.ui.emergencyTitle}</h4>
                <div className="mg-a4-emergency">
                    <div className="mg-a4-step">
                        <span>1</span>
                        {spec.ui.stop}
                    </div>
                    <div className="mg-a4-step">
                        <span>2</span>
                        {spec.ui.evacuate}
                    </div>
                    <div className="mg-a4-step">
                        <span>3</span>
                        {spec.ui.report}
                    </div>
                </div>
            </section>

            <footer className="mg-a4-footer">
                <div>
                    <div>{spec.ui.footerNotice}</div>
                    {isForeign && <div lang="ko-KR">{koSpec.ui.footerNotice}</div>}
                </div>
                {showQr && qrValue && (
                    <div className="mg-a4-qr-box">
                        <QRCodeCanvas value={qrValue} size={paperSize === 'a3' ? 78 : 58} includeMargin={false} />
                        <span className="mg-a4-qr-label" lang="ko-KR">
                            관리자 권한용
                        </span>
                    </div>
                )}
            </footer>
        </article>
    );
};
