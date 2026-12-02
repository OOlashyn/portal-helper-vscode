import * as vscode from 'vscode';
import { Commands, ModelVersion } from '../Helpers/Commands';
import {
    inputText,
    pickEntities,
    pickFolder,
    pickModelVersion,
    pickPortalSite,
    pickWebsite,
    PickedWebsite,
    pickYesNo,
} from '../Helpers/Pickers';
import { DataModelService, modelLabel } from '../Helpers/DataModel';
import { PacRunner } from '../Helpers/PacRunner';
import { Settings, SiteState } from '../Helpers/Settings';
import { UploadGuard } from '../Helpers/UploadGuard';
import { baseName, exists, listDeploymentProfiles, PortalSite } from '../Helpers/Workspace';
import { pacSiteFolderName } from '../Helpers/PacParser';

const NO_PROFILE = 'No deployment profile';

interface DownloadTarget {
    targetPath: string;
    website: PickedWebsite;
}

export class PortalActions {
    constructor(
        private readonly state: SiteState,
        private readonly dataModel: DataModelService,
        private readonly runner: PacRunner,
        private readonly uploadGuard: UploadGuard
    ) { }

    public async ListPortals(): Promise<void> {
        await this.runner.run(Commands.PagesList(Settings.environment()), { title: 'List Portals', notifySuccess: false });
    }

    /**
     * Download Portal. A website reported as a code site (SPA) is downloaded
     * with `download-code-site` instead: `pac pages download` would succeed
     * but write the classic portal layout, with the compiled app as web files.
     */
    public async DownloadPortal(preset?: DownloadTarget): Promise<void> {
        const title = 'Download Portal';
        const environment = Settings.environment();

        const target = preset ?? (await this.pickDownloadTarget(title, environment));
        if (!target) {
            return;
        }
        const { targetPath, website } = target;

        if (website.isSpa === true) {
            vscode.window.showInformationMessage(
                `Power Pages Helper: ${website.name ?? website.id} is a code site (SPA), so it's downloaded with pac pages download-code-site.`
            );
            return this.downloadCodeSite(targetPath, website);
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

        const command = (version: ModelVersion) =>
            Commands.Download({
                path: targetPath,
                websiteId: website.id,
                overwrite,
                includeEntities,
                excludeEntities,
                modelVersion: version,
                environment,
            });

        // A download that fails on the data model leaves a .paportal folder behind,
        // and pac then refuses the retry unless --overwrite is passed.
        const trackingFolder = vscode.Uri.joinPath(vscode.Uri.file(targetPath), '.paportal');
        const trackingFolderExisted = await exists(trackingFolder);

        await this.runner.run(command(modelVersion), {
            title: `Download "${website.name ?? website.id}"`,
            websiteId: website.id,
            siteName: website.name,
            withModelVersion: command,
            beforeRetry: async () => {
                if (!overwrite && !trackingFolderExisted && (await exists(trackingFolder))) {
                    await vscode.workspace.fs.delete(trackingFolder, { recursive: true, useTrash: false });
                }
            },
        });
    }

    /**
     * Download Code Site. A website reported as a regular (non-SPA) site is
     * downloaded with Download Portal instead: `download-code-site` would
     * succeed but write the code-site layout for a site that isn't one.
     */
    public async DownloadCodeSite(): Promise<void> {
        const title = 'Download Code Site';
        const target = await this.pickDownloadTarget(title, Settings.environment());
        if (!target) {
            return;
        }

        if (target.website.isSpa === false) {
            vscode.window.showInformationMessage(
                `Power Pages Helper: ${target.website.name ?? target.website.id} isn't a code site, so it's downloaded with pac pages download.`
            );
            return this.DownloadPortal(target);
        }

        return this.downloadCodeSite(target.targetPath, target.website);
    }

    private async pickDownloadTarget(title: string, environment: string | undefined): Promise<DownloadTarget | undefined> {
        const targetPath = await pickFolder(`${title}: folder to download the site into`);
        if (!targetPath) {
            return undefined;
        }
        const website = await pickWebsite(`${title}: website`, environment);
        return website ? { targetPath, website } : undefined;
    }

    private async downloadCodeSite(targetPath: string, website: PickedWebsite): Promise<void> {
        const title = 'Download Code Site';
        const overwrite = await pickYesNo(title, 'Overwrite existing local files?');
        if (overwrite === undefined) {
            return;
        }

        await this.runner.run(
            Commands.DownloadCodeSite({ path: targetPath, websiteId: website.id, overwrite, environment: Settings.environment() }),
            { title: `Download code site "${website.name ?? website.id}"` }
        );
    }

    public async DownloadLatestPortal(): Promise<void> {
        const site = await pickPortalSite({ title: 'Download Latest', autoSelectSingle: true, kinds: ['portal', 'code'] });
        if (!site || !this.requireWebsiteId(site)) {
            return;
        }

        // pac creates the site folder inside --path, so download into the parent folder.
        const parentPath = vscode.Uri.joinPath(site.root, '..').fsPath;

        if (site.kind === 'code') {
            return this.downloadLatestCodeSite(site, parentPath);
        }

        const command = (version: ModelVersion) =>
            Commands.Download({
                path: parentPath,
                websiteId: site.websiteId!,
                overwrite: true,
                includeEntities: Settings.latestIncludeEntities(),
                excludeEntities: Settings.latestExcludeEntities(),
                modelVersion: version,
                environment: Settings.environment(),
            });
        const { version } = await this.dataModel.resolve(site.websiteId, site.name);

        await this.runner.run(command(version), {
            title: `Download latest "${site.name}"`,
            websiteId: site.websiteId,
            siteName: site.name,
            withModelVersion: command,
        });
    }

    public async UploadPortal(currentPortal = false): Promise<void> {
        const title = currentPortal ? 'Upload Current Portal' : 'Upload Portal';

        const site = await pickPortalSite({
            title,
            autoSelectSingle: currentPortal,
            allowBrowse: !currentPortal,
            kinds: ['portal', 'code'],
        });
        if (!site) {
            return;
        }

        if (site.kind === 'code') {
            return this.uploadCodeSiteProject(site);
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

        const command = (version: ModelVersion) =>
            Commands.Upload({
                path: site.root.fsPath,
                deploymentProfile,
                modelVersion: version,
                forceUploadAll,
                environment: Settings.environment(),
            });
        // Build first so an unusable path is reported before the environment prompt.
        const commandLine = command(modelVersion);

        if (!(await this.uploadGuard.confirm(site))) {
            return;
        }

        await this.runner.run(commandLine, {
            title: `Upload "${site.name}"`,
            websiteId: site.websiteId,
            siteName: site.name,
            withModelVersion: command,
        });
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

        await this.runner.run(Commands.BootstrapMigrate(site.root.fsPath), {
            title: `Bootstrap 5 migration of "${site.name}"`,
        });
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

        await this.runner.run(
            Commands.Clone({ path: site.root.fsPath, outputDirectory, name: name || undefined, overwrite }),
            { title: `Clone "${site.name}"` }
        );
    }

    /**
     * Download Latest for a code site. pac always writes to
     * `<path>/<site folder name>/.powerpages-site`, so this refreshes the open
     * project only when its folder has the name pac derives from the site.
     */
    private async downloadLatestCodeSite(site: PortalSite, parentPath: string): Promise<void> {
        const lines = [
            `Files in ${site.metadataRoot.fsPath} are replaced with the version from the environment.`,
            'Your source code and build output outside .powerpages-site are not part of this download.',
        ];
        const expected = pacSiteFolderName(site.name);
        if (expected && expected !== baseName(site.root).toLowerCase()) {
            lines.push(
                '',
                `pac writes the download to a folder named after the site, probably "${expected}", ` +
                    `so it may go to ${vscode.Uri.joinPath(vscode.Uri.file(parentPath), expected).fsPath} instead of this project.`
            );
        }

        const choice = await vscode.window.showWarningMessage(
            `Download the latest "${site.name}" code site from the environment?`,
            { modal: true, detail: lines.join('\n') },
            'Download'
        );
        if (choice !== 'Download') {
            return;
        }

        await this.runner.run(
            Commands.DownloadCodeSite({
                path: parentPath,
                websiteId: site.websiteId!,
                overwrite: true,
                environment: Settings.environment(),
            }),
            { title: `Download latest code site "${site.name}"` }
        );
    }

    /** Upload / Upload Current for a code-site project: `upload-code-site --rootPath`, settings from powerpages.config.json. */
    private async uploadCodeSiteProject(site: PortalSite): Promise<void> {
        if (!site.hasConfig) {
            const choice = await vscode.window.showErrorMessage(
                `Power Pages Helper: ${site.name} has no powerpages.config.json, so pac doesn't know which build output to upload. ` +
                    'Use Upload Code Site to choose it.',
                'Upload Code Site'
            );
            if (choice) {
                void vscode.commands.executeCommand('portal-helper-vscode.uploadCodeSite');
            }
            return;
        }

        if (site.compiledPath && !(await exists(vscode.Uri.joinPath(site.root, site.compiledPath)))) {
            vscode.window.showErrorMessage(
                `Power Pages Helper: Build output "${site.compiledPath}" wasn't found in ${site.root.fsPath}. Build the site first (for example npm run build).`
            );
            return;
        }

        const command = Commands.UploadCodeSite({ rootPath: site.root.fsPath });
        if (!(await this.uploadGuard.confirm(site))) {
            return;
        }

        await this.runner.run(command, { title: `Upload code site "${site.name}"` });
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
