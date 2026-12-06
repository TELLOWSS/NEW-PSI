import React from 'react';
import type { ThemeMode } from '../../utils/themeUtils';
import { StatusPill } from '../common/StatusPill';

interface TopBarProps {
    siteName: string;
    currentPageTitle: string;
    todayLabel: string;
    analysisModeLabel: string;
    isMobileMenuOpen: boolean;
    onOpenMobileMenu: () => void;
    isDark: boolean;
    themeMode: ThemeMode;
    onToggleTheme: () => void;
    sunlightMode?: boolean;
    onToggleSunlightMode?: () => void;
    motionPaused?: boolean;
    onToggleMotionPaused?: () => void;
    onOpenQuickJump?: () => void;
    patentBadge?: React.ReactNode;
    skinSwitcher?: React.ReactNode;
    controls?: React.ReactNode;
    statusLabel?: string;
    onGoToDashboard?: () => void;
    returnAction?: React.ReactNode;
}

export const TopBar: React.FC<TopBarProps> = ({
    siteName,
    currentPageTitle,
    todayLabel,
    analysisModeLabel,
    isMobileMenuOpen,
    onOpenMobileMenu,
    isDark,
    themeMode,
    onToggleTheme,
    sunlightMode = false,
    onToggleSunlightMode,
    motionPaused = false,
    onToggleMotionPaused,
    onOpenQuickJump,
    patentBadge,
    skinSwitcher,
    controls,
    statusLabel = '관리자 확인 기준',
    onGoToDashboard,
    returnAction,
}) => {
    const themeLabel =
        themeMode === 'system'
            ? `시스템/${isDark ? '다크' : '라이트'}`
            : themeMode === 'dark'
                ? '다크'
                : '라이트';
    const mobileTitleMap: Record<string, string> = {
        'PSI 브랜드 스토리 / 상품 소개': 'PSI 소개',
        '근로자 리포트 (관리자 분석)': '리포트',
        '위험성평가 교육자료': '교육자료',
        '전파교육 · 서명': '교육·서명',
        '근로자 안전 프로파일': '근로자 프로파일',
        '근로자 명부 · 이력': '근로자 이력',
        '선행 위험신호 분석': '위험신호 분석',
        '현장 위험 이슈 관리': '현장 이슈',
        '월별 계도 리포트': '월별 계도',
        '사고 빅데이터 허브': '사고 빅데이터',
        '동종재해 · 증빙리포트': '동종재해·증빙',
        '안전조치 통합 허브': '안전조치 허브',
        '사진점검 · 지적조치': '사진점검',
        'A4 교육자료 제작': '교육자료 제작',
        '사진점검 · 개선관리': '사진점검',
        '환경 · ERP · 권한': '환경설정',
        '위험성평가 · OCR': '위험성평가',
    };
    const mobilePageTitle = mobileTitleMap[currentPageTitle]
        || (currentPageTitle.endsWith('계도 리포트') ? currentPageTitle.replace(' 리포트', '') : currentPageTitle);

    return (
        <header className="psi-topbar z-40 shrink-0 border-b text-slate-900 backdrop-blur transition-colors dark:text-slate-100 no-print">
            <div className="mx-auto px-3 sm:px-6 lg:px-8">
                <div className="flex min-h-16 items-center gap-1.5 py-2 sm:gap-2">
                    {!onGoToDashboard ? (
                        <button
                            onClick={onOpenMobileMenu}
                            className="mr-1 flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white sm:mr-2 lg:hidden"
                            aria-label="메뉴 열기"
                            aria-expanded={isMobileMenuOpen}
                        >
                            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                            </svg>
                        </button>
                    ) : null}

                    <div className="min-w-0 flex-1 flex items-center gap-2 sm:gap-3">
                        {onGoToDashboard && (
                            <button
                                type="button"
                                onClick={onGoToDashboard}
                                className="group flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition-colors hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-500 dark:hover:bg-sky-500/10 dark:hover:text-sky-300 lg:hidden"
                                aria-label="메인 화면으로 돌아가기"
                                title="메인 화면(대시보드)으로 돌아가기"
                            >
                                <svg className="h-4.5 w-4.5 transition-transform duration-200 group-hover:-translate-x-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                                </svg>
                            </button>
                        )}
                        <div className="min-w-0 sm:shrink-0 lg:max-w-none">
                            <p className="psi-meta-label hidden truncate dark:text-slate-300 sm:block">{siteName}</p>
                            <h2 className="psi-card-title whitespace-normal break-keep text-[0.92rem] leading-tight sm:whitespace-nowrap sm:text-base sm:leading-[1.38]">
                                <span className="sm:hidden">{mobilePageTitle}</span>
                                <span className="hidden sm:inline">{currentPageTitle}</span>
                            </h2>
                        </div>
                        {returnAction && <div className="hidden min-w-0 lg:flex lg:items-center">{returnAction}</div>}
                    </div>

                    <div className="hidden items-center gap-2 xl:flex">
                        <span className="hidden h-8 items-center rounded-full border border-sky-200 bg-sky-50 px-3 text-xs font-bold text-sky-700 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200 2xl:inline-flex">
                            {todayLabel}
                        </span>
                        <StatusPill variant="normal" label={statusLabel} size="md" />
                        <span className="hidden h-8 items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-200 2xl:inline-flex">
                            {analysisModeLabel}
                        </span>
                    </div>

                    {patentBadge}

                    {onOpenQuickJump && (
                        <button
                            type="button"
                            onClick={onOpenQuickJump}
                            className="psi-quickjump-trigger inline-flex min-h-11 w-11 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-0 text-xs font-bold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 sm:min-h-10 sm:w-auto sm:px-2.5"
                            aria-label="빠른 찾기 열기"
                            title="화면·점검 기능 빠른 찾기 (Ctrl+K)"
                        >
                            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 4.5 4.5" strokeLinecap="round" /></svg>
                            <span className="hidden sm:inline">빠른 찾기</span>
                            <kbd className="hidden rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300 xl:inline">Ctrl K</kbd>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onToggleTheme}
                        className="ml-1 flex min-h-11 w-11 min-w-11 shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-0 text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-blue-500/60 dark:hover:bg-blue-500/10 sm:min-h-10 sm:w-auto sm:min-w-10 sm:px-3"
                        aria-label={`테마 전환 (현재: ${themeLabel})`}
                        title={`테마: ${themeLabel} (클릭: 라이트→다크→시스템 순환)`}
                    >
                        {isDark ? (
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <circle cx="12" cy="12" r="5" strokeWidth={2} />
                                <path strokeLinecap="round" strokeWidth={2} d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                            </svg>
                        ) : (
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
                            </svg>
                        )}
                        <span className="hidden text-xs font-bold md:inline">{themeLabel}</span>
                    </button>

                    {skinSwitcher}

                    {onToggleMotionPaused && (
                        <button
                            type="button"
                            onClick={onToggleMotionPaused}
                            aria-pressed={!motionPaused}
                            className={`psi-motion-toggle-btn hidden sm:flex min-h-10 shrink-0 whitespace-nowrap items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition-colors ${
                                motionPaused
                                    ? 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                            }`}
                            aria-label={motionPaused ? '화면 모션 켜기' : '화면 모션 일시정지'}
                            title={motionPaused ? '실시간 모션 다시 재생' : '실시간 모션 일시정지'}
                        >
                            <span aria-hidden="true">{motionPaused ? '⏸' : '✦'}</span>
                            <span className="hidden xl:inline">{motionPaused ? '모션 정지' : '모션 ON'}</span>
                        </button>
                    )}

                    {onToggleSunlightMode && (
                        <button
                            type="button"
                            onClick={onToggleSunlightMode}
                            aria-pressed={sunlightMode}
                            className={`psi-sunlight-toggle-btn flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-bold transition-colors sm:min-h-10 ${
                                sunlightMode
                                    ? 'border-slate-950 bg-slate-950 text-amber-300'
                                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                            }`}
                            aria-label={sunlightMode ? '야외 고대비 모드 끄기' : '야외 직사광선 고대비 모드 켜기'}
                            title="야외 직사광선 고대비 모드 전환"
                        >
                            <span aria-hidden="true">{sunlightMode ? '☀️' : '🔆'}</span>
                            <span className="hidden sm:inline">{sunlightMode ? '고대비 ON' : '야외 고대비'}</span>
                        </button>
                    )}

                    {controls}
                </div>
            </div>
        </header>
    );
};
