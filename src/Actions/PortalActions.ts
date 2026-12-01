import * as vscode from 'vscode';
import { Commands, ModelVersion } from '../Helpers/Commands';
import {
    inputText,
    pickEntities,
    pickFolder,
    pickModelVersion,
    pickPortalSite,
    pickWebsite,
    pickYesNo,
} from '../Helpers/Pickers';
import { DataModelService, modelLabel } from '../Helpers/DataModel';
import { Settings, SiteState } from '../Helpers/Settings';
import { Terminal } from '../Helpers/Terminal';
import { listDeploymentProfiles, PortalSite } from '../Helpers/Workspace';

const NO_PROFILE = 'No deployment profile';

export class PortalActions {
    constructor(
        private readonly state: SiteState,
        private readonly dataModel: DataModelService
    ) { }

    public ListPortals(): void {
        Terminal.RunCommand(Commands.PagesList(Settings.environment()));
    }

    public async DownloadPortal(): Promise<void> {
        const title = 'Download Portal';
        const environment = Settings.environment();

        const targetPath = await pickFolder(`${title}: folder to download the site into`);
        if (!targetPath) {
            return;
        }

        const website = await pickWebsite(`${title}: website`, environment);
        if (!website) {
            return;
        }

        let includeEntities = '';
        if (!Settings.skipIncludedEntities()) {
            const picked = await pickEntities(`${title}: entities to include (optional)`);
            if (picked === undefined) {
                return;
            }
            includeEntities = picked;
        }

        let excludeEntities = '';
        if (!Settings.skipExcludedEntities()) {
            const picked = await pickEntities(`${title}: entities to exclude (optional)`);
            if (picked === undefined) {
                return;
            }
            excludeEntities = picked;
        }

        // The website list reports the data model of active sites; use it when available.
        const saved = this.state.getModelVersion(website.id);
        const modelVersion = await pickModelVersion(
            website.modelVersion ?? saved ?? Settings.defaultModelVersion(),
            `${title}: data model`,
            website.modelVersion ? 'detected' : saved ? 'saved' : 'default'
        );
        if (!modelVersion) {
            return;
        }

        const overwrite = await pickYesNo(title, 'Overwrite existing local files?');
        if (overwrite === undefined) {
            return;
        }

        await this.dataModel.remember(website.id, modelVersion);

        Terminal.RunCommand(
            Commands.Download({
                path: targetPath,
                websiteId: website.id,
                overwrite,
                includeEntities,
                excludeEntities,
                modelVersion,
                environment,
            })
        );
    }

    public async DownloadLatestPortal(): Promise<void> {
        const site = await pickPortalSite({ title: 'Download Latest', autoSelectSingle: true });
        if (!site || !this.requireWebsiteId(site)) {
            return;
        }

        // pac creates the site folder inside --path, so download into the parent folder.
        const parentPath = vscode.Uri.joinPath(site.root, '..').fsPath;

        Terminal.RunCommand(
            Commands.Download({
                path: parentPath,
                websiteId: site.websiteId!,
                overwrite: true,
                includeEntities: Settings.latestIncludeEntities(),
                excludeEntities: Settings.latestExcludeEntities(),
                modelVersion: (await this.dataModel.resolve(site.websiteId, site.name)).version,
                environment: Settings.environment(),
            })
        );
    }

    public async UploadPortal(currentPortal = false): Promise<void> {
        const title = currentPortal ? 'Upload Current Portal' : 'Upload Portal';

        const site = await pickPortalSite({
            title,
            autoSelectSingle: currentPortal,
            allowBrowse: !currentPortal,
        });
        if (!site) {
            return;
        }

        const resolved = await this.dataModel.resolve(site.websiteId, site.name);
        let modelVersion: ModelVersion | undefined = resolved.version;
        let deploymentProfile: string | undefined;
        let forceUploadAll = false;

        if (!currentPortal) {
            const profiles = await listDeploymentProfiles(site.root);
            if (profiles.length > 0) {
                const choice = await vscode.window.showQuickPick([NO_PROFILE, ...profiles], {
                    title,
                    placeHolder: 'Deployment profile (--deploymentProfile)',
                    ignoreFocusOut: true,
                });
                if (!choice) {
                    return;
                }
                deploymentProfile = choice === NO_PROFILE ? undefined : choice;
            }

            modelVersion = await pickModelVersion(modelVersion, `${title}: data model`, resolved.source);
            if (!modelVersion) {
                return;
            }

            const force = await vscode.window.showQuickPick(
                [
                    { label: 'Changed content only', value: false },
                    { label: 'All content', description: '--forceUploadAll', value: true },
                ],
                { title, placeHolder: 'What to upload', ignoreFocusOut: true }
            );
            if (!force) {
                return;
            }
            forceUploadAll = force.value;

            if (site.websiteId) {
                await this.dataModel.remember(site.websiteId, modelVersion);
            }
        }

        Terminal.RunCommand(
            Commands.Upload({
                path: site.root.fsPath,
                deploymentProfile,
                modelVersion,
                forceUploadAll,
                environment: Settings.environment(),
            })
        );
    }

    public async SetModelVersion(): Promise<void> {
        const title = 'Set Data Model Version';
        const site = await pickPortalSite({ title, autoSelectSingle: true, allowBrowse: true });
        if (!site || !this.requireWebsiteId(site)) {
            return;
        }

        // Always ask the server here, even if the site was checked earlier this session.
        const detected = await this.dataModel.detect(site.websiteId!, site.name);
        const saved = this.state.getModelVersion(site.websiteId);
        const version = await pickModelVersion(
            detected ?? saved ?? Settings.defaultModelVersion(),
            `${title}: ${site.name}`,
            detected ? 'detected' : saved ? 'saved' : 'default'
        );
        if (!version) {
            return;
        }

        await this.dataModel.remember(site.websiteId!, version);
        vscode.window.showInformationMessage(
            `Power Pages Helper: ${site.name} will use data model version ${version} (${modelLabel(version)}).`
        );
    }

    public async BootstrapMigrate(): Promise<void> {
        const site = await pickPortalSite({ title: 'Migrate to Bootstrap 5', autoSelectSingle: false, allowBrowse: true });
        if (!site) {
            return;
        }

        Terminal.RunCommand(Commands.BootstrapMigrate(site.root.fsPath));
    }

    public async ClonePortal(): Promise<void> {
        const title = 'Clone Portal';

        const site = await pickPortalSite({ title: `${title}: source site`, allowBrowse: true });
        if (!site) {
            return;
        }

        const outputDirectory = await pickFolder(`${title}: folder to save the clone into`);
        if (!outputDirectory) {
            return;
        }

        const name = await inputText({
            title,
            prompt: 'Name for the cloned site (optional)',
            placeHolder: `Copy of ${site.name}`,
            optional: true,
        });
        if (name === undefined) {
            return;
        }

        const overwrite = await pickYesNo(title, 'Overwrite the existing folder at the output path?');
        if (overwrite === undefined) {
            return;
        }

        Terminal.RunCommand(
            Commands.Clone({ path: site.root.fsPath, outputDirectory, name: name || undefined, overwrite })
        );
    }

    private requireWebsiteId(site: PortalSite): boolean {
        if (!site.websiteId) {
            vscode.window.showErrorMessage(
                `Power Pages Helper: No website ID found in ${vscode.Uri.joinPath(site.root, 'website.yml').fsPath}`
            );
            return false;
        }
        return true;
    }
}
