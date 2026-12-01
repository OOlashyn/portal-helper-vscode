import * as vscode from 'vscode';
import { AuthActions } from './Actions/AuthActions';
import { CodeSiteActions } from './Actions/CodeSiteActions';
import { FileActions } from './Actions/FileActions';
import { PortalActions } from './Actions/PortalActions';
import { initPac } from './Helpers/Pac';
import { DataModelService } from './Helpers/DataModel';
import { PacRunner } from './Helpers/PacRunner';
import { SiteState } from './Helpers/Settings';
import { Terminal } from './Helpers/Terminal';
import { UploadGuard } from './Helpers/UploadGuard';

export function activate(context: vscode.ExtensionContext): void {
    Terminal.register(context);
    initPac(context);

    const state = new SiteState(context.globalState);
    const dataModel = new DataModelService(state);
    const runner = new PacRunner(dataModel);
    const uploadGuard = new UploadGuard(context.globalState);
    const portal = new PortalActions(state, dataModel, runner, uploadGuard);
    const codeSite = new CodeSiteActions(dataModel, runner);
    const files = new FileActions();
    const auth = new AuthActions(runner);

    const commands: Record<string, (...args: never[]) => unknown> = {
        'portal-helper-vscode.list': () => portal.ListPortals(),
        'portal-helper-vscode.download': () => portal.DownloadPortal(),
        'portal-helper-vscode.downloadLatestPortal': () => portal.DownloadLatestPortal(),
        'portal-helper-vscode.upload': () => portal.UploadPortal(false),
        'portal-helper-vscode.uploadCurrent': () => portal.UploadPortal(true),
        'portal-helper-vscode.setModelVersion': () => portal.SetModelVersion(),
        'portal-helper-vscode.bootstrapMigrate': () => portal.BootstrapMigrate(),
        'portal-helper-vscode.clone': () => portal.ClonePortal(),
        'portal-helper-vscode.migrateDataModel': () => codeSite.MigrateDataModel(),
        'portal-helper-vscode.downloadCodeSite': () => codeSite.DownloadCodeSite(),
        'portal-helper-vscode.uploadCodeSite': () => codeSite.UploadCodeSite(),
        'portal-helper-vscode.CreateDeploymentProfile': () => files.CreateDeploymentProfile(),
        'portal-helper-vscode.createCustomJS': (uri?: vscode.Uri) => files.CreateCustomCode(uri, 'js'),
        'portal-helper-vscode.createCustomCSS': (uri?: vscode.Uri) => files.CreateCustomCode(uri, 'css'),
        'portal-helper-vscode.listProfiles': () => auth.ListProfiles(),
        'portal-helper-vscode.whoAmI': () => auth.WhoAmI(),
        'portal-helper-vscode.createProfile': () => auth.CreateProfile(),
        'portal-helper-vscode.switchProfile': () => auth.SwitchProfile(),
        'portal-helper-vscode.deleteProfile': () => auth.DeleteProfile(),
    };

    for (const [id, handler] of Object.entries(commands)) {
        context.subscriptions.push(
            vscode.commands.registerCommand(id, async (...args: never[]) => {
                try {
                    await handler(...args);
                } catch (error) {
                    vscode.window.showErrorMessage(`Power Pages Helper: ${(error as Error).message ?? String(error)}`);
                }
            })
        );
    }
}

export function deactivate(): void { }
