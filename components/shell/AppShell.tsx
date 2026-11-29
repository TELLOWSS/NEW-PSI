import React, { useCallback, useEffect, useRef } from 'react';
import { ShellBackground } from './ShellBackground';

interface AppShellProps {
    desktopSidebar: React.ReactNode;
    mobileSidebarOverlay?: React.ReactNode;
    topBar: React.ReactNode;
    content: React.ReactNode;
    mobileBottomNav?: React.ReactNode;
    scrollTopButton?: React.ReactNode;
    footer?: React.ReactNode;
}

const LIT_SURFACE_SELECTOR = [
    '.psi-sidebar-surface',
    '.psi-topbar',
    '.psi-glass-hub-bar',
    '.sapa-hero-header',
    '.sapa-kpi-card',
    '.sapa-matrix-panel',
    '.psi-enterprise-panel',
].join(', ');

export const AppShell: React.FC<AppShellProps> = ({
    desktopSidebar,
    mobileSidebarOverlay,
    topBar,
    content,
    mobileBottomNav,
    scrollTopButton,
    footer,
}) => {
    const shellRef = useRef<HTMLDivElement | null>(null);
    const rafRef = useRef<number | null>(null);
    const lastLitRef = useRef<HTMLElement | null>(null);

    const clearLastLit = useCallback(() => {
        if (lastLitRef.current) {
            lastLitRef.current.removeAttribute('data-glass-lit');
            lastLitRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
            }
            clearLastLit();
        };
    }, [clearLastLit]);

    const handlePointerMove = useCallback(
        (event: React.PointerEvent<HTMLDivElement>) => {
            if (typeof window === 'undefined') return;
            if (window.matchMedia && (!window.matchMedia('(pointer: fine)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
                return;
            }
            if (document.documentElement.dataset.psiMotionPaused === 'true') {
                return;
            }

            const clientX = event.clientX;
            const clientY = event.clientY;
            const target = event.target instanceof HTMLElement ? event.target : null;

            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
            }

            rafRef.current = requestAnimationFrame(() => {
                const shell = shellRef.current;
                if (shell && window.innerWidth > 0 && window.innerHeight > 0) {
                    shell.style.setProperty('--psi-mx', `${((clientX / window.innerWidth) * 100).toFixed(2)}%`);
                    shell.style.setProperty('--psi-my', `${((clientY / window.innerHeight) * 100).toFixed(2)}%`);
                }

                const surface = target ? (target.closest(LIT_SURFACE_SELECTOR) as HTMLElement | null) : null;
                if (lastLitRef.current && lastLitRef.current !== surface) {
                    lastLitRef.current.removeAttribute('data-glass-lit');
                }
                if (surface) {
                    const rect = surface.getBoundingClientRect();
                    if (rect.width > 0 && rect.height > 0) {
                        const gx = (((clientX - rect.left) / rect.width) * 100).toFixed(2);
                        const gy = (((clientY - rect.top) / rect.height) * 100).toFixed(2);
                        surface.style.setProperty('--gx', `${gx}%`);
                        surface.style.setProperty('--gy', `${gy}%`);
                        surface.setAttribute('data-glass-lit', 'true');
                        lastLitRef.current = surface;
                    }
                } else {
                    lastLitRef.current = null;
                }
            });
        },
        [],
    );

    return (
        <div
            ref={shellRef}
            onPointerMove={handlePointerMove}
            onPointerLeave={clearLastLit}
            className="psi-app-shell psi-platform-field-canvas relative flex h-screen transition-colors duration-200"
        >
            <ShellBackground />
            <a
                href="#psi-main-content"
                className="fixed left-4 top-3 z-[500] -translate-y-20 rounded-lg bg-slate-950 px-4 py-3 text-sm font-bold text-white shadow-xl transition-transform focus:translate-y-0"
            >
                본문으로 바로가기
            </a>
            <div className="no-print relative z-10 hidden h-full lg:block">{desktopSidebar}</div>
            {mobileSidebarOverlay}

            <div className="relative z-10 flex w-full flex-1 flex-col overflow-hidden">
                {topBar}
                {content}
                {mobileBottomNav}
                {scrollTopButton}
            </div>

            {footer}
        </div>
    );
};
