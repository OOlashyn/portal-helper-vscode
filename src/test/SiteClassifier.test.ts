import * as assert from 'assert';
import * as path from 'path';
import { classifySite, hasSiteMarker, siteIndexForFile } from '../Helpers/SiteClassifier';

// website.yml contents as written by pac (design studio and code-site downloads).
const DESIGN_STUDIO_WEBSITE = [
    'adx_defaultlanguage: 4df9ac67-73ec-4bc8-951e-f4ae49ff4cc4',
    'adx_name: EcoFlux',
    'adx_websiteid: 8F7BF824-BA20-4D0D-9A86-B2CAFA3C34A6',
].join('\n');
const CODE_SITE_WEBSITE = ['id: 8f7bf824-ba20-4d0d-9a86-b2cafa3c34a6', 'name: EcoFlux', 'website_language: 1033'].join('\n');
const CONFIG = JSON.stringify({ siteName: 'EcoFlux App', compiledPath: 'dist', defaultLandingPage: 'index.html' });

describe('classifySite', () => {
    it('recognises a design studio download', () => {
        assert.deepStrictEqual(classifySite('ecoflux', { websiteYml: DESIGN_STUDIO_WEBSITE }), {
            kind: 'portal',
            websiteId: '8f7bf824-ba20-4d0d-9a86-b2cafa3c34a6',
            name: 'EcoFlux',
        });
    });

    it('prefers website.yml over code-site markers', () => {
        const site = classifySite('x', { websiteYml: DESIGN_STUDIO_WEBSITE, configJson: CONFIG, codeWebsiteYml: CODE_SITE_WEBSITE });
        assert.strictEqual(site?.kind, 'portal');
    });

    it('recognises a downloaded code site (plain id/name keys) with a config', () => {
        assert.deepStrictEqual(classifySite('ecoflux', { codeWebsiteYml: CODE_SITE_WEBSITE, configJson: CONFIG }), {
            kind: 'code',
            websiteId: '8f7bf824-ba20-4d0d-9a86-b2cafa3c34a6',
            name: 'EcoFlux',
            hasConfig: true,
            configError: undefined,
            compiledPath: 'dist',
            includeSource: false,
        });
    });

    it('recognises a new project with only powerpages.config.json', () => {
        const site = classifySite('app', { configJson: JSON.stringify({ siteName: 'New Site', compiledPath: 'build', includeSource: true }) });
        assert.strictEqual(site?.kind, 'code');
        assert.strictEqual(site?.websiteId, undefined);
        assert.strictEqual(site?.name, 'New Site');
        assert.strictEqual(site?.includeSource, true);
    });

    it('recognises a code-site download without a config', () => {
        const site = classifySite('ecoflux', { codeWebsiteYml: CODE_SITE_WEBSITE });
        assert.strictEqual(site?.kind, 'code');
        assert.strictEqual(site?.hasConfig, false);
        assert.strictEqual(site?.websiteId, '8f7bf824-ba20-4d0d-9a86-b2cafa3c34a6');
    });

    it('reports an invalid config instead of treating it as missing', () => {
        const site = classifySite('app', { configJson: '{ "compiledPath": "dist", }' });
        assert.strictEqual(site?.kind, 'code');
        assert.strictEqual(site?.hasConfig, true);
        assert.match(site?.configError ?? '', /^isn't valid JSON: /);
        assert.strictEqual(site?.name, 'app');
    });

    it('reports an unreadable config as unreadable, not as invalid JSON', () => {
        const site = classifySite('app', { configReadError: 'EBUSY: resource busy or locked' });
        assert.strictEqual(site?.kind, 'code');
        assert.strictEqual(site?.hasConfig, true);
        assert.strictEqual(site?.configError, "couldn't be read: EBUSY: resource busy or locked");
    });

    it('ignores folders without site markers', () => {
        assert.strictEqual(classifySite('src', {}), undefined);
    });

    it('falls back to the folder name for unreadable metadata', () => {
        const site = classifySite('broken', { websiteYml: ': : not yaml [' });
        assert.deepStrictEqual(site, { kind: 'portal', websiteId: undefined, name: 'broken' });
    });
});

describe('siteIndexForFile', () => {
    const base = path.resolve('/work');
    const roots = [path.join(base, 'portal-a'), path.join(base, 'spa-app'), path.join(base, 'spa-app', 'nested')];

    it('finds the site containing the file, preferring the deepest root', () => {
        assert.strictEqual(siteIndexForFile(roots, path.join(base, 'portal-a', 'web-pages', 'home', 'Home.webpage.yml')), 0);
        assert.strictEqual(siteIndexForFile(roots, path.join(base, 'spa-app', 'src', 'App.tsx')), 1);
        assert.strictEqual(siteIndexForFile(roots, path.join(base, 'spa-app', 'nested', 'file.ts')), 2);
    });

    it('compares case only where the file system does', () => {
        const mixed = [path.join(base, 'Contoso'), path.join(base, 'contoso')];
        const file = path.join(base, 'contoso', 'website.yml');
        assert.strictEqual(siteIndexForFile(mixed, file, false), 1);
        assert.strictEqual(siteIndexForFile([path.join(base, 'Contoso')], file, true), 0);
        assert.strictEqual(siteIndexForFile([path.join(base, 'Contoso')], file, false), -1);
    });

    it("doesn't match sibling folders with a common prefix or files outside", () => {
        assert.strictEqual(siteIndexForFile(roots, path.join(base, 'portal-ab', 'x.yml')), -1);
        assert.strictEqual(siteIndexForFile(roots, path.join(base, 'README.md')), -1);
    });
});

describe('hasSiteMarker', () => {
    it('spots site folders and code-site projects from a folder listing', () => {
        assert.ok(hasSiteMarker(['web-pages', 'website.yml']));
        assert.ok(hasSiteMarker(['src', 'powerpages.config.json', 'package.json']));
        assert.ok(hasSiteMarker(['.powerpages-site']));
        assert.ok(!hasSiteMarker(['src', 'package.json', 'README.md']));
    });
});
