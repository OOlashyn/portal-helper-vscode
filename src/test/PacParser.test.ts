import * as assert from 'assert';
import { environmentHost, manifestHost, pacSiteFolderName, parseAuthProfiles, parseWebsites } from '../Helpers/PacParser';

describe('manifestHost', () => {
    it('reads the environment host from .portalconfig manifest names', () => {
        assert.strictEqual(manifestHost('org73fd742a.crm4.dynamics.com-manifest.yml'), 'org73fd742a.crm4.dynamics.com');
        assert.strictEqual(manifestHost('Contoso.CRM.dynamics.com-manifest.YML'), 'contoso.crm.dynamics.com');
        assert.strictEqual(manifestHost('manifest.yml'), undefined);
        assert.strictEqual(manifestHost('portallanguage.yml'), undefined);
    });
});

describe('pacSiteFolderName', () => {
    it('matches the folder names pac created for real sites', () => {
        assert.strictEqual(pacSiteFolderName('EcoFlux'), 'ecoflux');
        assert.strictEqual(pacSiteFolderName('Sample React Portal'), 'sample-react-portal');
        assert.strictEqual(pacSiteFolderName('CLI Portal - site-8xhnc'), 'cli-portal---site-8xhnc');
    });

    it("doesn't guess for names with characters whose mapping wasn't observed", () => {
        assert.strictEqual(pacSiteFolderName('Café Portal'), undefined);
        assert.strictEqual(pacSiteFolderName("Partner's site"), undefined);
    });
});

describe('environmentHost', () => {
    it('extracts the host from URLs and ignores IDs or names', () => {
        assert.strictEqual(environmentHost('https://org73fd742a.crm4.dynamics.com/'), 'org73fd742a.crm4.dynamics.com');
        assert.strictEqual(environmentHost('Contoso.crm.dynamics.com'), 'contoso.crm.dynamics.com');
        assert.strictEqual(environmentHost('7cf27144-3151-4e0d-9cbe-1fa930356aa7'), undefined);
        assert.strictEqual(environmentHost('Contoso Dev'), undefined);
        assert.strictEqual(environmentHost(undefined), undefined);
    });
});

describe('parseWebsites', () => {
    it('parses pac pages list output', () => {
        const output = [
            'Connected as user@contoso.com',
            'Connected to... Contoso Dev',
            '',
            'Completed listing Power Pages websites',
            'Index Website Id                           Friendly Name',
            '[1]   F88B70CC-580B-4F1A-87C3-41DEBEFEB902 Starter Portal',
            '[2]   076e1e6b-29b4-4d39-a4b4-4b2b4d4c4f11 Partner site - partner-abc',
            '',
        ].join('\r\n');

        assert.deepStrictEqual(parseWebsites(output), [
            {
                index: 1,
                id: 'f88b70cc-580b-4f1a-87c3-41debefeb902',
                name: 'Starter Portal',
            },
            {
                index: 2,
                id: '076e1e6b-29b4-4d39-a4b4-4b2b4d4c4f11',
                name: 'Partner site - partner-abc',
            },
        ]);
    });

    it('parses the current padded layout with leading spaces', () => {
        const output = [
            ' Index      Website Id                                         Friendly Name                     ',
            '',
            ' [1]        2177957a-4c8e-4ef5-b836-43f8403236ef               BYOC Blank Site                   ',
            ' [2]        438c0d1d-9af3-ed11-8848-000d3ab37fd0               Site V2 - site-qq64a              ',
        ].join('\r\n');

        const sites = parseWebsites(output);
        assert.deepStrictEqual(
            sites.map((s) => [s.index, s.id, s.name, s.details]),
            [
                [1, '2177957a-4c8e-4ef5-b836-43f8403236ef', 'BYOC Blank Site', undefined],
                [2, '438c0d1d-9af3-ed11-8848-000d3ab37fd0', 'Site V2 - site-qq64a', undefined],
            ]
        );
    });

    it('parses pac pages list --verbose, including the data model', () => {
        const output = [
            'Completed listing Power Pages websites',
            '',
            ' Index      Website Id                                         Portal Id                                Friendly Name                                                Portal Url                                                   Data Model Version   Single Page Application    Is Site Active  ',
            '',
            ' [1]        2177957a-4c8e-4ef5-b836-43f8403236ef               N/A                                      BYOC Blank Site                                              N/A                                                          N/A                  Yes                        No              ',
            ' [2]        c9a088bc-3409-48a4-9650-f11fe353b5b6               7673b70d-e689-46d3-bde9-77b54b020c55     Permission Test - site-43a00                                 https://site-43a00.powerappsportals.com/                     Enhanced             No                         Yes             ',
            ' [3]        0fa745c3-61d2-ed11-a7c6-000d3ab37fd0               1f2e3d4c-0000-4000-8000-000000000001     Legacy Portal                                                https://legacy.powerappsportals.com/                         Standard             No                         Yes             ',
        ].join('\r\n');

        assert.deepStrictEqual(parseWebsites(output), [
            {
                index: 1,
                id: '2177957a-4c8e-4ef5-b836-43f8403236ef',
                name: 'BYOC Blank Site',
                isSpa: true,
                isActive: false,
            },
            {
                index: 2,
                id: 'c9a088bc-3409-48a4-9650-f11fe353b5b6',
                name: 'Permission Test - site-43a00',
                portalId: '7673b70d-e689-46d3-bde9-77b54b020c55',
                url: 'https://site-43a00.powerappsportals.com/',
                modelVersion: '2',
                isSpa: false,
                isActive: true,
            },
            {
                index: 3,
                id: '0fa745c3-61d2-ed11-a7c6-000d3ab37fd0',
                name: 'Legacy Portal',
                portalId: '1f2e3d4c-0000-4000-8000-000000000001',
                url: 'https://legacy.powerappsportals.com/',
                modelVersion: '1',
                isSpa: false,
                isActive: true,
            },
        ]);
    });

    it('keeps extra columns and detects the data model', () => {
        const output =
            '[1]   f88b70cc-580b-4f1a-87c3-41debefeb902   Starter Portal   https://starter.powerappsportals.com   Enhanced';
        const [site] = parseWebsites(output);
        assert.strictEqual(site.name, 'Starter Portal');
        assert.strictEqual(site.details, 'https://starter.powerappsportals.com · Enhanced');
        assert.strictEqual(site.modelVersion, '2');
    });

    it('returns an empty list when there are no rows', () => {
        assert.deepStrictEqual(parseWebsites('Error: no profile\n'), []);
    });
});

describe('parseAuthProfiles', () => {
    it('parses the documented pac auth list output', () => {
        const output = [
            'Index Active Kind      Name Friendly Name                   Url                                 User                                     Cloud  Type',
            '[1]   *      UNIVERSAL      Personal Productivity (Default) https://x.crm.dynamics.com/         user@contoso.onmicrosoft.com             Public User',
            '[2]          UNIVERSAL Dev  Contoso Dev                     https://dev.crm.dynamics.com/       user@contoso.onmicrosoft.com             Public User',
        ].join('\n');

        const profiles = parseAuthProfiles(output);

        assert.deepStrictEqual(profiles[0], {
            index: 1,
            active: true,
            kind: 'UNIVERSAL',
            friendlyName: 'Personal Productivity (Default)',
            url: 'https://x.crm.dynamics.com/',
            user: 'user@contoso.onmicrosoft.com',
            cloud: 'Public',
            type: 'User',
        });
        assert.strictEqual(profiles[1].index, 2);
        assert.strictEqual(profiles[1].active, false);
        assert.strictEqual(profiles[1].name, 'Dev');
        assert.strictEqual(profiles[1].friendlyName, 'Contoso Dev');
    });

    it('parses the newer pac auth list columns (Environment, Environment Url, ERP URL)', () => {
        const output = [
            'Index Active Kind      Name User                     Cloud  Type Environment       Environment Url                     ERP URL',
            '[1]   *      UNIVERSAL      user@contoso.example.com Public User Contoso Sandbox   https://org1.crm4.dynamics.com/     ',
            '[2]          UNIVERSAL Dev  user@contoso.example.com Public User Contoso Dev       https://org2.crm4.dynamics.com/     ',
        ].join('\n');

        const [first, second] = parseAuthProfiles(output);

        assert.deepStrictEqual(first, {
            index: 1,
            active: true,
            kind: 'UNIVERSAL',
            user: 'user@contoso.example.com',
            cloud: 'Public',
            type: 'User',
            environment: 'Contoso Sandbox',
            url: 'https://org1.crm4.dynamics.com/',
        });
        assert.strictEqual(second.name, 'Dev');
        assert.strictEqual(second.environment, 'Contoso Dev');
        assert.strictEqual(second.active, false);
    });

    it('falls back to the raw row without a header', () => {
        const profiles = parseAuthProfiles('[3]   *      UNIVERSAL   Contoso   https://c.crm.dynamics.com/');
        assert.strictEqual(profiles[0].index, 3);
        assert.strictEqual(profiles[0].active, true);
        assert.strictEqual(profiles[0].friendlyName, 'UNIVERSAL · Contoso · https://c.crm.dynamics.com/');
    });
});
