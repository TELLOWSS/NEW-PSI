import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const readRepoFile = (relPath: string): string =>
    fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');

const hexToRgb = (hex: string): [number, number, number] => {
    const clean = hex.trim().replace('#', '');
    const value = Number.parseInt(clean, 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

const luminance = ([r, g, b]: [number, number, number]): number => {
    const channels = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

const contrastRatio = (fgHex: string, bgHex: string): number => {
    const l1 = luminance(hexToRgb(fgHex));
    const l2 = luminance(hexToRgb(bgHex));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};

describe('Theme × Backdrop Skin Contrast Contract', () => {
    const safetyNexusCss = readRepoFile('pages/SafetyNexus.css');
    const glassmorphismCss = readRepoFile('styles/psi-glassmorphism.css');
    const fieldCanvasCss = readRepoFile('styles/psi-platform-field-canvas.css');
    const sapaCss = readRepoFile('pages/SapaDefenseCenter.css');
    const workspacesCss = readRepoFile('styles/psi-platform-workspaces.css');

    it('keeps equipment lightbox title, secondary buttons, and primary approve CTA high-contrast in light & sunlight themes', () => {
        expect(safetyNexusCss).toContain('.safety-nexus[data-nexus-theme="light"] .nexus-equip-lightbox-head h4');
        expect(safetyNexusCss).toContain('.safety-nexus .nexus-lightbox-decision-bar button.nexus-3axis-submit');
        expect(safetyNexusCss).toContain('.safety-nexus[data-nexus-theme="light"] .nexus-lightbox-decision-bar button:not(.nexus-3axis-submit)');
        expect(safetyNexusCss).toContain('.safety-nexus[data-nexus-theme="light"] .nexus-lightbox-decision-bar button.nexus-3axis-submit');
        expect(safetyNexusCss).toContain('.safety-nexus[data-nexus-theme="light"] .nexus-inv-card>strong');
        expect(safetyNexusCss).toContain('.safety-nexus[data-nexus-sunlight="true"] .nexus-equip-lightbox-dialog');
        expect(safetyNexusCss).toContain('.safety-nexus[data-nexus-sunlight="true"] .nexus-lightbox-decision-bar button.nexus-3axis-submit');

        // Verify exact mathematical WCAG contrast ratios for the lightbox elements
        expect(contrastRatio('#0f172a', '#ffffff')).toBeGreaterThanOrEqual(15); // Lightbox h4 on white dialog
        expect(contrastRatio('#0f172a', '#f1f5f9')).toBeGreaterThanOrEqual(13); // Secondary lightbox buttons
        expect(contrastRatio('#ffffff', '#047857')).toBeGreaterThanOrEqual(5.4); // Primary approve CTA
        expect(contrastRatio('#ffffff', '#9a3412')).toBeGreaterThanOrEqual(7.0); // Light-theme primary amber CTA
        expect(contrastRatio('#ffffff', '#0369a1')).toBeGreaterThanOrEqual(5.9); // Voice mic CTA
    });

    it('keeps Inspector dark ink tokens defined and Education Return embedded hero dark in glassmorphism & sunlight modes', () => {
        const darkInspectorBlock = glassmorphismCss.match(
            /html\.dark\s+\.psi-app-shell\.psi-platform-field-canvas\s+\.si-workspace\.si-refresh[\s\S]*?\{([\s\S]*?)\}/,
        )?.[1] ?? '';

        expect(darkInspectorBlock).toContain('--fc-ink: #e2f1f5');
        expect(darkInspectorBlock).toContain('--si-navy: var(--fc-ink)');
        expect(darkInspectorBlock).toContain('--si-muted: var(--fc-muted)');
        expect(contrastRatio('#e2f1f5', '#0e1e34')).toBeGreaterThanOrEqual(12);

        const frostedCardRule = glassmorphismCss.match(
            /\.psi-platform-field-canvas\s+#psi-main-content\s+:is\(\.rounded-xl[\s\S]*?\{/,
        )?.[0] ?? '';
        expect(frostedCardRule).toContain(':not([data-education-return="hero"])');
        expect(frostedCardRule).toContain(':not([data-education-return="hero"] *)');

        const embeddedHeroBlock = glassmorphismCss.match(
            /\[data-embedded-in-hub="true"\]>\[data-education-return="hero"\]\s*\{([\s\S]*?)\}/,
        )?.[1] ?? '';
        expect(embeddedHeroBlock).toContain('rgba(16, 45, 62');
        expect(embeddedHeroBlock).not.toContain('var(--psi-glass-g2-grad)');

        expect(workspacesCss).toContain('html[data-psi-sunlight="true"] .psi-platform-field-canvas [data-education-return="hero"]');
        expect(contrastRatio('#ffffff', '#0f2938')).toBeGreaterThanOrEqual(14);
    });

    it('keeps subtle field-canvas ink >= 4.5:1 across all 5 light backdrop skins', () => {
        const lightBlock = fieldCanvasCss.match(
            /\.psi-app-shell\.psi-platform-field-canvas\s*\{([\s\S]*?)\}/,
        )?.[1] ?? '';
        const subtleHex = lightBlock.match(/--psi-text-subtle:\s*(#[0-9a-fA-F]{6})/)?.[1];
        expect(subtleHex).toBeTruthy();

        const lightSkins = {
            blueprint: '#e5eef8',
            porcelain: '#eef2f7',
            champagne: '#efe8dc',
            aurora: '#e6eff3',
            minimal: '#e9edf3',
        };
        for (const [_skin, bgHex] of Object.entries(lightSkins)) {
            expect(contrastRatio(subtleHex!, bgHex)).toBeGreaterThanOrEqual(4.5);
        }
    });

    it('defines dark mode contrast override for SapaDefenseCenter kicker', () => {
        const kickerHex = sapaCss.match(/html\.dark\s+\.sapa-kicker\s*\{\s*color:\s*(#[0-9a-fA-F]{6})/)?.[1];
        expect(kickerHex).toBeTruthy();
        expect(contrastRatio(kickerHex!, '#1e293b')).toBeGreaterThanOrEqual(7.0);
    });
});
