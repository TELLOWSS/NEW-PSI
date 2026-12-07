import { describe, expect, it, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { getDefaultUiCompositionConfig, applySidebarComposition } from '../utils/uiCompositionConfig';
import { getProductGroupLabel, getRouteMeta, shouldShowPageHeader } from '../config/routeMeta';
import { getStoredTheme } from '../utils/themeUtils';
import { getStoredBackdropSkin } from '../utils/backdropSkinUtils';
import type { Page } from '../types';

afterEach(() => {
    vi.unstubAllGlobals();
});

const readSource = (relPath: string) => readFileSync(relPath, 'utf8');

describe('PSI 2.0 Rebuild Architecture: 4 Groups · 8 Core Menus & Glassmorphism', () => {
    it('reduces default visible sidebar navigation to exactly 8 core menus across 4 product groups', () => {
        const defaults = getDefaultUiCompositionConfig();
        const visiblePages = applySidebarComposition(
            defaults.sidebarOrder.map((id) => ({ id })),
            defaults,
        ).map((item) => item.id);

        const expectedEightCorePages: Page[] = [
            'safety-nexus',
            'sapa-defense-center',
            'ocr-analysis',
            'education-return',
            'safety-compliance-hub',
            'worker-management',
            'accident-bigdata',
            'settings',
        ];

        expect(visiblePages).toEqual(expectedEightCorePages);

        const groupLabels = Array.from(
            new Set(visiblePages.map((page) => getProductGroupLabel(getRouteMeta(page).productGroup))),
        );
        expect(groupLabels).toEqual([
            '경영 · 안전보건 거버넌스',
            '현장 핵심 업무',
            '인원 · 사례 · 증빙',
            '시스템',
        ]);
    });

    it('hides redundant default page headers for the unified education and inspection hubs', () => {
        expect(shouldShowPageHeader('safety-nexus')).toBe(false);
        expect(shouldShowPageHeader('education-return')).toBe(false);
        expect(shouldShowPageHeader('safety-compliance-hub')).toBe(false);
        expect(shouldShowPageHeader('accident-bigdata')).toBe(false);
    });

    it('loads offline-safe glassmorphism layer in OperationalApp with dark, sunlight, and print fallbacks', () => {
        const operator = readSource('pages/OperationalApp.tsx');
        const glassCss = readSource('styles/psi-glassmorphism.css');

        expect(operator).toContain("import '../styles/psi-glassmorphism.css';");
        expect(operator.indexOf('psi-glassmorphism.css')).toBeGreaterThan(
            operator.indexOf('psi-platform-field-canvas.css'),
        );
        expect(glassCss).not.toMatch(/@import\s|https?:\/\//);
        expect(glassCss).toContain('border-radius: 24px');
        expect(glassCss).toContain('--psi-glass-rim-top');
        expect(glassCss).toContain('url(#psi-liquid-glass-lens)');
        expect(glassCss).toContain('.psi-mobile-nav');
        expect(glassCss).toContain('html.dark .psi-app-shell.psi-platform-field-canvas');
        expect(glassCss).toContain('html.psi-sunlight');
        expect(glassCss).toContain('@media (prefers-reduced-transparency: reduce)');
        expect(glassCss).toContain('@media print');
    });

    it('provides crisp SVG prism refraction backdrop, optical lens filter, cursor specular light, and harmonized UX rules', () => {
        const bgSource = readSource('components/shell/ShellBackground.tsx');
        const shellSource = readSource('components/shell/AppShell.tsx');
        const topBarSource = readSource('components/shell/TopBar.tsx');
        const glassCss = readSource('styles/psi-glassmorphism.css');

        expect(bgSource).toContain('id="psi-liquid-glass-lens"');
        expect(bgSource).toContain('feDisplacementMap');
        expect(bgSource).toContain('psi-prism-svg');

        expect(shellSource).toContain("setProperty('--gx'");
        expect(shellSource).toContain("setProperty('--gy'");
        expect(shellSource).toContain('data-glass-lit');

        expect(topBarSource).toContain('z-40');
        expect(glassCss).toContain('[role="dialog"][aria-label="전체 메뉴"] .psi-sidebar-surface');
        expect(glassCss).toContain('.psi-connected-decision-shell');
        expect(glassCss).toContain('.safety-nexus[data-nexus-theme="light"]');
        expect(glassCss).toContain('.si-workspace.si-refresh');
    });

    it('defaults first-time visitors to light theme and blueprint backdrop skin with FOUC and studio UI controls', () => {
        vi.stubGlobal('localStorage', { getItem: () => null });
        expect(getStoredTheme()).toBe('light');
        expect(getStoredBackdropSkin()).toBe('blueprint');

        const htmlSource = readSource('index.html');
        const popoverSource = readSource('components/shell/BackdropSkinPopover.tsx');
        const studioSource = readSource('components/settings/BackdropSkinStudio.tsx');

        expect(htmlSource).toContain('psi_backdrop_skin_v1');
        expect(htmlSource).toContain("dataset.psiBackdropSkin = skin");
        expect(popoverSource).toContain('BACKDROP_SKINS');
        expect(studioSource).toContain('data-psi-hq-backdrop-panel="true"');
        expect(studioSource).toContain('data-psi-field-backdrop-readonly="true"');
    });

    it('wires Option A unified home and 3 glassmorphism hubs in App.tsx and exposes role switching in Sidebar/Layout', () => {
        const appSource = readSource('App.tsx');
        const sidebarSource = readSource('components/Sidebar.tsx');
        const layoutSource = readSource('components/Layout.tsx');

        expect(appSource).toContain("nexusFeatureFlags.uiEnabled ? 'safety-nexus' : 'dashboard'");
        expect(appSource).toContain("useState<Page>(defaultOperationsPage)");
        expect(appSource).toContain('<UnifiedHomeHub');
        expect(appSource).toContain('<UnifiedEducationHub');
        expect(appSource).toContain('<UnifiedInspectionHub');
        expect(appSource).toContain('<UnifiedEvidenceReportHub');

        expect(sidebarSource).toContain('psi-glass-role-switch');
        expect(sidebarSource).toContain('본사 · 대표이사');
        expect(sidebarSource).toContain('현장 관리자');

        expect(layoutSource).toContain("nexusAuthority === 'field'");
        expect(layoutSource).toContain("label: '이행체계'");
        expect(layoutSource).toContain("label: '교육자료'");

        const nexusSource = readSource('pages/SafetyNexus.tsx');
        const brandLogoSource = readSource('components/shared/BrandPhilosophyLogo.tsx');
        const complianceSource = readSource('pages/FieldSafetyComplianceHub.tsx');

        expect(nexusSource).toContain('nexus-hud-leader');
        expect(nexusSource).toContain('<BrandPhilosophyLogo decorative className="nexus-symbol"');
        expect(brandLogoSource).toContain('PsiBrandMarkVariant');
        expect(complianceSource).toContain('readUnifiedInspectionIssues');
    });

    it('keeps Introduction brand copy & bottom emblem aligned, consolidates HQ register in Hub Tab 2, upgrades motion, and places OCR capture before utility drawers', () => {
        const introSource = readSource('pages/Introduction.tsx');
        const workerMgmtSource = readSource('pages/WorkerManagement.tsx');
        const inspectionHubSource = readSource('components/workspaces/UnifiedInspectionHub.tsx');
        const motionCss = readSource('styles/psi-living-motion.css');
        const ocrSource = readSource('pages/OcrAnalysis.tsx');

        expect(introSource).toContain('PSI 브랜드 스토리 · 능선');
        expect(introSource).toContain('한 현장의 한 달 체험하기');
        expect(introSource).toContain('<BrandPhilosophyLogo lockup decorative variant="reverse"');
        expect(introSource).not.toContain('건축 육각 실드');
        expect(introSource).not.toContain('transparenttextures.com');
        expect(workerMgmtSource).not.toContain('transparenttextures.com');

        expect(inspectionHubSource).toContain('본사 · 전현장 사진조치 SLA 관제');
        expect(inspectionHubSource).toContain('InspectorGlobalActionRegister');
        expect(inspectionHubSource).toContain('embeddedInHub={true}');

        expect(motionCss).toContain('psi-glass-rise');
        expect(motionCss).toContain('psi-popover-spring');
        expect(motionCss).toContain('psi-hud-pin-pulse');
        expect(motionCss).not.toMatch(/@import\s|https?:\/\//);

        expect(ocrSource.indexOf('id="new-ocr-capture-section"')).toBeGreaterThan(-1);
        expect(ocrSource.indexOf('id="new-ocr-capture-section"')).toBeLessThan(
            ocrSource.indexOf('id="ocr-operation-tools"'),
        );
    });

    it('enforces Master Plan Phase 1-3 refinements: slim decision banner, compact hubs, SAPA ERP accordion, 4-tab Settings, and V2.2->A4 feedback bridge', () => {
        const bannerSource = readSource('components/shell/ConnectedPageDecisionBanner.tsx');
        const evidenceHubSource = readSource('components/workspaces/UnifiedEvidenceReportHub.tsx');
        const educationHubSource = readSource('components/workspaces/UnifiedEducationHub.tsx');
        const sapaSource = readSource('pages/SapaDefenseCenter.tsx');
        const settingsSource = readSource('pages/Settings.tsx');
        const a4Source = readSource('pages/A4EducationMaterial.tsx');
        const quickJumpSource = readSource('components/shell/PsiGlobalQuickJump.tsx');

        expect(bannerSource).toContain("'sapa-defense-center'");
        expect(bannerSource).toContain("'ocr-analysis'");
        expect(bannerSource).toContain("'worker-management'");
        expect(bannerSource).toContain("'settings'");

        expect(evidenceHubSource).toContain('안전보건 이행 증빙 ZIP →');
        expect(evidenceHubSource).toContain('embeddedInHub={true}');
        expect(educationHubSource).toContain('embeddedInHub={true}');
        expect(educationHubSource).toContain('psi-storage-scope-pill');

        expect(sapaSource).toContain('sapa-erp-details');
        expect(settingsSource).toContain('08 · 환경 · ERP · 권한');
        expect(settingsSource).toContain('activeSettingsTab');
        expect(a4Source).toContain('data-v22-feedback-banner="true"');
        expect(quickJumpSource).toContain('08 · 환경 · ERP · 권한');

        const nexusVoiceSource = readSource('pages/SafetyNexus.tsx');
        const vercelSource = readSource('vercel.json');
        expect(nexusVoiceSource).toContain('NexusVoiceOrbConsole');
        expect(nexusVoiceSource).toContain('handleExecuteVoiceIntent');
        expect(vercelSource).toContain('microphone=(self)');

        // Phase 1+2 UX improvements & Footer Option A
        const sidebarSource = readSource('components/Sidebar.tsx');
        const inspectionHubSrc = readSource('components/workspaces/UnifiedInspectionHub.tsx');
        const educationHubSrc = readSource('components/workspaces/UnifiedEducationHub.tsx');
        expect(sidebarSource).toContain('© 2026 PSI');
        expect(shouldShowPageHeader('settings')).toBe(false);
        expect(shouldShowPageHeader('safety-behavior-management')).toBe(false);
        expect(shouldShowPageHeader('site-issue-management')).toBe(false);
        expect(educationHubSrc).toContain('embeddedInHub={true}');
        expect(inspectionHubSrc).toMatch(/<FieldSafetyComplianceHub[\s\S]*?embeddedInHub=\{true\}/);

        const behaviorSrc = readSource('pages/SafetyBehaviorManagement.tsx');
        const siteIssueSrc = readSource('pages/SiteIssueManagement.tsx');
        expect(behaviorSrc).toContain('psi-glass-hub');
        expect(behaviorSrc).toContain('xl:grid-cols-');
        expect(behaviorSrc).not.toContain('Harness priority');
        expect(siteIssueSrc).toContain('xl:grid-cols-');

        // Phase 1-3 Safety Notice Closed-Loop + Kinetic Motion V3.0 + Compact Hub Unification
        const layoutSrc = readSource('components/Layout.tsx');
        const topBarSrc = readSource('components/shell/TopBar.tsx');
        const appSrc = readSource('App.tsx');
        const a4Src = readSource('pages/A4EducationMaterial.tsx');
        const sapaSrc = readSource('pages/SapaDefenseCenter.tsx');
        const motionCssSrc = readSource('styles/psi-living-motion.css');
        expect(motionCssSrc).toContain('psi-luxury-reveal');
        expect(motionCssSrc).toContain('psi-toast-check-draw');
        expect(layoutSrc).toContain('<SafetyNoticeTicker');
        expect(layoutSrc).toContain('<SafetyNoticeDrawer');
        expect(layoutSrc).toContain('<PsiToastHost');
        expect(topBarSrc).toContain('onOpenNoticeDrawer');
        expect(appSrc).toContain('WorkerNoticeConfirm');
        expect(a4Src).toContain('importActiveSafetyNotices');
        expect(sapaSrc).toContain('readSafetyNotices()');
        expect(educationHubSrc).toContain('is-compact-home-bar');
        expect(evidenceHubSource).toContain('is-compact-home-bar');
        expect(shouldShowPageHeader('worker-management')).toBe(false);

        // V4.0 Enterprise UI/UX Upgrade contracts
        const a4FullSrc = readSource('pages/A4EducationMaterial.tsx');
        const bigdataSrc = readSource('pages/AccidentBigDataHub.tsx');
        const nexusSrc = readSource('pages/SafetyNexus.tsx');
        const workerSrc = readSource('pages/WorkerManagement.tsx');
        const ocrSrc = readSource('pages/OcrAnalysis.tsx');
        const noticeDrawerSrc = readSource('components/notices/SafetyNoticeDrawer.tsx');
        const beforeAfterSrc = readSource('components/shared/BeforeAfterPhotoSlider.tsx');

        expect(bannerSource).toContain('psi:toggle-decision-banner');
        expect(bannerSource).toContain('userPinnedOpen');
        expect(topBarSrc).toContain('psi:toggle-decision-banner');
        expect(a4FullSrc).toContain('{!embeddedInHub && (');
        expect(bigdataSrc).toContain('{embeddedInHub ? (');
        expect(nexusSrc).toMatch(/\{immersive && \([\s\S]*?nexus-theme-toggle/);
        expect(workerSrc).toContain('isWorkerRegisterDrawerOpen');
        expect(sapaSrc).toContain('matrix.sites.length === 0');
        expect(settingsSource).toContain('hasUnsavedChanges');
        expect(siteIssueSrc).toContain('BeforeAfterPhotoSlider');
        expect(siteIssueSrc).not.toContain('window.confirm("삭제하시겠습니까?")');
        expect(beforeAfterSrc).toContain('조치 전');
        expect(ocrSrc).toContain('psi-ocr-action-card psi-specular-card');
        expect(noticeDrawerSrc).toContain('Microsoft Edge 12개국어 자연음성 준비 완료');
        expect(noticeDrawerSrc).toContain("e.code === 'Space'");
        expect(noticeDrawerSrc).toContain("e.code === 'KeyB'");

        // V4.1 Hardening & Polish contracts
        expect(bannerSource).toContain("vm.signalLevel === 'stable'");
        expect(beforeAfterSrc).toContain('clipPath');
        expect(beforeAfterSrc).toContain('onPointerDown');
        expect(noticeDrawerSrc).toContain('/Edg(?:A|iOS)?\\//');
        expect(workerSrc).toContain("event.key === 'Escape'");
        expect(settingsSource).toContain('normalizedJobFieldsInput');

        // V4.2 Site-level regional weather & legal defense integration
        const weatherServiceSrc = readSource('utils/siteWeatherService.ts');
        const weatherBadgeSrc = readSource('components/shared/SiteWeatherBadge.tsx');
        const ledgerSrc = readSource('utils/sapaDefenseLedger.ts');
        const reportSrc = readSource('utils/sapaDefenseReport.ts');
        const workbenchSrc = readSource('components/inspector/NexusHqCommandWorkbench.tsx');

        expect(weatherServiceSrc).toContain('api.open-meteo.com');
        expect(weatherServiceSrc).toContain('evaluateStructuralWeatherRisk');
        expect(weatherBadgeSrc).toContain('data-psi-weather-panel');
        expect(sapaSource).toContain('SiteWeatherBadge');
        expect(sapaSource).toContain('현장별 골조 실시간 기상');
        expect(ledgerSrc).toContain('weatherSnapshot?: SiteWeatherSnapshot');
        expect(reportSrc).toContain('formatWeatherSnapshotSummary');
        expect(siteIssueSrc).toContain('SiteWeatherBadge');
        expect(workbenchSrc).toContain('현장 소재 지역 선택');
        expect(settingsSource).toContain('siteRegionCode');
    });
});
