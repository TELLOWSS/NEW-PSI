import React from 'react';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BrandPhilosophyLogo } from '../components/shared/BrandPhilosophyLogo';
import { printPsiMarkSvg, PSI_BRAND, PSI_RIDGE_PATH, PSI_WORDMARK_PATH } from '../lib/brand/ridgeline.mjs';

const read = (path: string) => readFileSync(path, 'utf8');
const paths = (svg: string) => Array.from(svg.matchAll(/<path[^>]*\sd="([^"]+)"/g), match => match[1]);

describe('PSI Ridgeline public rollout', () => {
    it('keeps one approved shape across SVG, app and black-and-white print', () => {
        const expected = [PSI_RIDGE_PATH, PSI_WORDMARK_PATH];
        expect(paths(read('public/brand/wordmark.svg'))).toEqual(expected);
        expect(paths(read('public/brand/wordmark-white.svg'))).toEqual(expected);
        expect(paths(renderToStaticMarkup(React.createElement(BrandPhilosophyLogo, { lockup: true })))).toEqual(expected);
        expect(paths(printPsiMarkSvg())).toEqual([PSI_RIDGE_PATH]);
        const decorative = renderToStaticMarkup(React.createElement(BrandPhilosophyLogo, { decorative: true }));
        expect(decorative).toContain('aria-hidden="true"');
        expect(decorative).not.toContain('aria-label');
        expect(read('index.html')).toContain('href="/brand/favicon.svg"');
    });

    it('keeps the brand walkthrough separate from live records and existing operational routes', () => {
        const vercel = JSON.parse(read('vercel.json'));
        expect(vercel.rewrites).toContainEqual({ source: PSI_BRAND.experience, destination: '/brand-experience/index.html' });
        expect(vercel.rewrites).toContainEqual({ source: '/product', destination: '/product/index.html' });
        expect(vercel.rewrites).toContainEqual({ source: '/field-local/', destination: '/field-local/index.html' });
        const page = read('public/brand-experience/index.html');
        expect(page).toContain(PSI_BRAND.tagline.replace(' 현장', '<br>현장'));
        expect(page).not.toMatch(/\bautoplay\b|<form\b|\/api\//);
        const demo = read('public/brand-experience/app.js');
        expect(demo).not.toMatch(/fetch\(|XMLHttpRequest|localStorage|sessionStorage|indexedDB/);
    });

    it('publishes home screen assets without a new service worker or entry path', () => {
        const manifest = JSON.parse(read('public/brand/manifest.webmanifest'));
        expect(manifest.start_url).toBe('/');
        expect(manifest.icons.some((icon: {purpose: string}) => icon.purpose === 'maskable')).toBe(true);
        for (const icon of manifest.icons) expect(readFileSync('public' + icon.src).byteLength).toBeGreaterThan(0);
    });
});
