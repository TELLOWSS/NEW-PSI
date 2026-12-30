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
    qrValue?: string;
    showQr?: boolean;
    forBatchPrint?: boolean;
    onFitStatus?: (fitsOnePage: boolean) => void;
}

const DEFAULT_HAZARD_KEYS: readonly GuidanceHazardKey[] = ['fall', 'falling-object', 'caught'];

export const MonthlyOnePageCard: React.FC<Props> = ({
    language,
    siteName,
    periodLabel,
    insights,
    qrValue,
    showQr = false,
    forBatchPrint = false,
    onFitStatus,
}) => {
    const spec = GUIDANCE_LANGUAGE_SPECS[language];
    const koSpec = GUIDANCE_LANGUAGE_SPECS.ko;
    const isForeign = language !== 'ko';
    const sheetRef = useRef<HTMLElement>(null);
    const [fitsOnePage, setFitsOnePage] = useState(true);

    // Strictly cap at 3 core hazards so every language fits cleanly on ONE readable A4 page.
    const topThreeKeys: GuidanceHazardKey[] = insights.topHazards.length
        ? insights.topHazards.slice(0, 3).map((h) => h.key)
        : [...DEFAULT_HAZARD_KEYS];

    const topCategoryKo = insights.voice.byCategory[0]?.label || '일반 안전 의견';
    const localizedCategory = spec.categories[topCategoryKo] || topCategoryKo;
    const voiceLine =
        insights.voice.opinionTotal > 0
            ? spec.ui.voiceSummary(insights.voice.opinionTotal, insights.voice.immediateTotal, localizedCategory)
            : spec.ui.voiceEmpty;

    useEffect(() => {
        if (forBatchPrint || !sheetRef.current) return;
        const el = sheetRef.current;
        // 277mm print height at 96dpi ≈ 1046px; allow a comfortable layout buffer on screen.
        const fits = el.scrollHeight <= 1046;
        setFitsOnePage(fits);
        onFitStatus?.(fits);
    }, [language, siteName, periodLabel, insights, showQr, forBatchPrint, onFitStatus]);

    return (
        <article
            ref={sheetRef}
            lang={spec.locale}
            data-mg-a4-sheet={language}
            data-mg-a4-fits={fitsOnePage ? '1' : '0'}
            className="mg-a4-sheet"
            style={{
                fontFamily: spec.fontFamily,
                lineHeight: spec.lineHeight,
                wordBreak: spec.wordBreak,
                overflowWrap: spec.overflowWrap,
                fontSize: `${Math.round(spec.fontScale * 100)}%`,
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
                                <div className="mg-a4-hazard-num" aria-hidden="true">
                                    {idx + 1}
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
                        <small lang="ko-KR">
                            {insights.voice.opinionTotal > 0
                                ? koSpec.ui.voiceSummary(
                                      insights.voice.opinionTotal,
                                      insights.voice.immediateTotal,
                                      topCategoryKo,
                                  )
                                : koSpec.ui.voiceEmpty}
                        </small>
                    )}
                </div>
                <div className="mg-a4-box is-growth">
                    <h4 className="mg-a4-section-title">{spec.ui.growthTitle}</h4>
                    <p>{spec.ui.growthSummary(insights.participationRate, insights.submittedCount)}</p>
                    <small>{spec.ui.growthPraise}</small>
                </div>
            </section>

            <section className="mg-a4-promise">
                <small>{spec.ui.promiseTitle}</small>
                <strong>{spec.ui.promiseText}</strong>
                {isForeign && (
                    <span lang="ko-KR" style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2 }}>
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
                    <div style={{ flexShrink: 0, textAlign: 'center' }}>
                        <QRCodeCanvas value={qrValue} size={56} includeMargin={false} />
                    </div>
                )}
            </footer>
        </article>
    );
};
