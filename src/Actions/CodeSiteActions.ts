import * as path from 'path';
import * as vscode from 'vscode';
import { Commands, MigrationMode } from '../Helpers/Commands';
import { inputText, pickFolder, pickWebsite, pickYesNo } from '../Helpers/Pickers';
import { DataModelService } from '../Helpers/DataModel';
import { Settings } from '../Helpers/Settings';
import { Terminal } from '../Helpers/Terminal';

type MigrationAction = 'migrate' | 'status' | 'reset' | 'revert';

export class CodeSiteActions {
    constructor(private readonly dataModel: DataModelService) { }

    public async DownloadCodeSite(): Promise<void> {
        const title = 'Download Code Site';
        const environment = Settings.environment();

        const targetPath = await pickFolder(`${title}: folder to download the site into`);
        if (!targetPath) {
            return;
        }

        const website = await pickWebsite(`${title}: website`, environment);
        if (!website) {
            return;
        }

        const overwrite = await pickYesNo(title, 'Overwrite existing local files?');
        if (overwrite === undefined) {
            return;
        }

        Terminal.RunCommand(
            Commands.DownloadCodeSite({ path: targetPath, websiteId: website.id, overwrite, environment })
        );
    }

    public async UploadCodeSite(): Promise<void> {
        const title = 'Upload Code Site';

        const rootPath = await pickFolder(`${title}: project root folder`);
        if (!rootPath) {
            return;
        }

        const compiled = await inputText({
            title,
            prompt: 'Compiled output folder, absolute or relative to the project root (optional)',
            placeHolder: 'dist',
            optional: true,
        });
        if (compiled === undefined) {
            return;
        }

        const siteName = await inputText({
            title,
            prompt: 'Site name (optional)',
            optional: true,
        });
        if (siteName === undefined) {
            return;
        }

        Terminal.RunCommand(
            Commands.UploadCodeSite({
                rootPath,
                compiledPath: compiled ? path.resolve(rootPath, compiled) : undefined,
                siteName: siteName || undefined,
            })
        );
    }

    public async MigrateDataModel(): Promise<void> {
        const title = 'Migrate Data Model';
        const environment = Settings.environment();

        const action = await vscode.window.showQuickPick<vscode.QuickPickItem & { value: MigrationAction }>(
            [
                { label: 'Migrate to Enhanced Data Model', value: 'migrate' },
                { label: 'Check migration status', value: 'status' },
                { label: 'Reset migration', value: 'reset' },
                { label: 'Revert to Standard Data Model', value: 'revert' },
            ],
            { title, placeHolder: 'Action', ignoreFocusOut: true }
        );
        if (!action) {
            return;
        }

        const website = await pickWebsite(`${title}: website`, environment);
        if (!website) {
            return;
        }

        if (action.value !== 'migrate') {
            if (action.value === 'revert') {
                await this.dataModel.expect(website.id, '1');
            }
            Terminal.RunCommand(Commands.MigrateDataModel({ action: action.value, websiteId: website.id, environment }));
            return;
        }

        const mode = await vscode.window.showQuickPick<vscode.QuickPickItem & { value: MigrationMode }>(
            [
                { label: 'all', description: 'Configuration data and references', value: 'all' },
                { label: 'configurationData', description: 'Configuration data only', value: 'configurationData' },
                { label: 'configurationDataReferences', description: 'References only', value: 'configurationDataReferences' },
            ],
            { title, placeHolder: 'Migration mode (--mode)', ignoreFocusOut: true }
        );
        if (!mode) {
            return;
        }

        const updateDataModelVersion = await pickYesNo(
            title,
            'Switch the site to the Enhanced Data Model once data is migrated? (--updateDataModelVersion)',
            true
        );
        if (updateDataModelVersion === undefined) {
            return;
        }

        if (updateDataModelVersion) {
            await this.dataModel.expect(website.id, '2');
        }

        Terminal.RunCommand(
            Commands.MigrateDataModel({
                action: 'migrate',
                websiteId: website.id,
                mode: mode.value,
                updateDataModelVersion,
                environment,
            })
        );
    }
}
