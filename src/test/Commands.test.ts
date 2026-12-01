import * as assert from 'assert';
import { Commands, normalizePath } from '../Helpers/Commands';

describe('Commands', () => {
    describe('Download', () => {
        it('builds the minimal command', () => {
            assert.strictEqual(
                Commands.Download({ path: 'C:\\Sites', websiteId: 'abc' }),
                'pac pages download --path "C:\\Sites" --webSiteId "abc"'
            );
        });

        it('uses --overwrite as a switch, not "-o true"', () => {
            const command = Commands.Download({ path: '/sites', websiteId: 'abc', overwrite: true });
            assert.ok(command.endsWith(' --overwrite'));
            assert.ok(!command.includes('true'));
        });

        it('includes every optional parameter', () => {
            assert.strictEqual(
                Commands.Download({
                    path: '/sites/',
                    websiteId: 'abc',
                    modelVersion: '2',
                    includeEntities: 'adx_webpage,adx_webfile',
                    excludeEntities: 'adx_poll',
                    environment: 'https://org.crm.dynamics.com',
                    overwrite: true,
                }),
                'pac pages download --path "/sites" --webSiteId "abc" --modelVersion "2" ' +
                    '--includeEntities "adx_webpage,adx_webfile" --excludeEntities "adx_poll" ' +
                    '--environment "https://org.crm.dynamics.com" --overwrite'
            );
        });

        it('skips empty optional values', () => {
            assert.strictEqual(
                Commands.Download({ path: '/s', websiteId: 'abc', includeEntities: '', excludeEntities: '  ', overwrite: false }),
                'pac pages download --path "/s" --webSiteId "abc"'
            );
        });
    });

    describe('Upload', () => {
        it('passes the model version (issue #8)', () => {
            assert.strictEqual(
                Commands.Upload({ path: 'C:\\Sites\\site', modelVersion: '2' }),
                'pac pages upload --path "C:\\Sites\\site" --modelVersion "2"'
            );
        });

        it('supports deployment profile, environment and force upload', () => {
            assert.strictEqual(
                Commands.Upload({
                    path: '/s',
                    modelVersion: '1',
                    deploymentProfile: 'dev',
                    environment: 'env-id',
                    forceUploadAll: true,
                }),
                'pac pages upload --path "/s" --modelVersion "1" --deploymentProfile "dev" --environment "env-id" --forceUploadAll'
            );
        });
    });

    describe('code sites', () => {
        it('builds download-code-site', () => {
            assert.strictEqual(
                Commands.DownloadCodeSite({ path: '/s', websiteId: 'abc', overwrite: true }),
                'pac pages download-code-site --path "/s" --webSiteId "abc" --overwrite'
            );
        });

        it('builds upload-code-site', () => {
            assert.strictEqual(
                Commands.UploadCodeSite({ rootPath: '/app', compiledPath: '/app/dist/', siteName: 'My Site' }),
                'pac pages upload-code-site --rootPath "/app" --compiledPath "/app/dist" --siteName "My Site"'
            );
            assert.strictEqual(
                Commands.UploadCodeSite({ rootPath: '/app' }),
                'pac pages upload-code-site --rootPath "/app"'
            );
        });
    });

    describe('MigrateDataModel', () => {
        it('builds each action', () => {
            assert.strictEqual(
                Commands.MigrateDataModel({ action: 'migrate', websiteId: 'abc', mode: 'all', updateDataModelVersion: true }),
                'pac pages migrate-datamodel --webSiteId "abc" --mode "all" --updateDataModelVersion'
            );
            assert.strictEqual(
                Commands.MigrateDataModel({ action: 'status', websiteId: 'abc' }),
                'pac pages migrate-datamodel --webSiteId "abc" --checkMigrationStatus'
            );
            assert.strictEqual(
                Commands.MigrateDataModel({ action: 'reset', websiteId: 'abc' }),
                'pac pages migrate-datamodel --webSiteId "abc" --resetMigration'
            );
            assert.strictEqual(
                Commands.MigrateDataModel({ action: 'revert', websiteId: 'abc', environment: 'e' }),
                'pac pages migrate-datamodel --webSiteId "abc" --revertToStandardDataModel --environment "e"'
            );
        });
    });

    describe('other pages commands', () => {
        it('builds list, bootstrap-migrate and clone', () => {
            assert.strictEqual(Commands.PagesList(), 'pac pages list');
            assert.strictEqual(Commands.PagesList('e'), 'pac pages list --environment "e"');
            assert.strictEqual(Commands.BootstrapMigrate('/s'), 'pac pages bootstrap-migrate --path "/s"');
            assert.strictEqual(
                Commands.Clone({ path: '/s', outputDirectory: '/out', name: 'Copy', overwrite: true }),
                'pac pages clone --path "/s" --outputDirectory "/out" --name "Copy" --overwrite'
            );
        });
    });

    describe('auth', () => {
        it('uses --environment instead of the deprecated --url', () => {
            assert.strictEqual(
                Commands.AuthCreate({ environment: 'https://org.crm.dynamics.com', name: 'Dev' }),
                'pac auth create --environment "https://org.crm.dynamics.com" --name "Dev"'
            );
            assert.strictEqual(Commands.AuthCreate(), 'pac auth create');
        });

        it('selects and deletes by index', () => {
            assert.strictEqual(Commands.AuthSelect(2), 'pac auth select --index 2');
            assert.strictEqual(Commands.AuthDelete(3), 'pac auth delete --index 3');
            assert.strictEqual(Commands.AuthList(), 'pac auth list');
            assert.strictEqual(Commands.AuthWho(), 'pac auth who');
        });
    });

    describe('unsafe values', () => {
        it('refuses values the shell would expand or that break the quoting, whatever the option', () => {
            assert.throws(() => Commands.Download({ path: 'D:\\$work\\sites', websiteId: 'abc' }), /--path/);
            assert.throws(() => Commands.Upload({ path: 'C:\\a`b' }), /--path/);
            assert.throws(() => Commands.PagesList('env"x'), /--environment/);
            assert.throws(() => Commands.Clone({ path: '/s', outputDirectory: '/o', name: 'a\nb' }), /--name/);
        });

        it('accepts spaces, brackets and other ordinary path characters', () => {
            assert.doesNotThrow(() => Commands.Upload({ path: "C:\\My Sites (old)\\site-1's copy" }));
        });
    });

    describe('normalizePath', () => {
        it('strips trailing separators but keeps roots', () => {
            assert.strictEqual(normalizePath('C:\\Sites\\'), 'C:\\Sites');
            assert.strictEqual(normalizePath('/sites//'), '/sites');
            assert.strictEqual(normalizePath('C:\\'), 'C:\\');
            assert.strictEqual(normalizePath('/'), '/');
        });
    });
});
