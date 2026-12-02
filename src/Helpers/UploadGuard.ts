import * as vscode from 'vscode';
import { listWebsites, runPac, whoAmI } from './Pac';
import { environmentHost, parseAuthProfiles } from './PacParser';
import { Settings } from './Settings';
import { PortalSite, syncedEnvironments } from './Workspace';

interface TargetEnvironment {
    /** Environment host (e.g. org.crm.dynamics.com) when known; compared with .portalconfig manifests. */
    host?: string;
    name: string;
    detail?: string;
}

/**
 * Opt-in check of the target environment before an upload
 * (`portalHelper.confirmUploadEnvironment`, off by default). Uses only pac
 * commands and the site folder's own `.portalconfig`; it never reads pac's
 * private files.
 */
/** The --environment value the upload command for this site uses (none for code sites). */
export function uploadEnvironment(site: PortalSite): string | undefined {
    return site.kind === 'code' ? undefined : Settings.environment();
}

export class UploadGuard {
    /**
     * The environment the upload command will target, or a reason it couldn't
     * be determined. `upload-code-site` has no --environment option, so for code
     * sites the setting is ignored and the active auth profile decides.
     */
    private async targetEnvironment(site: PortalSite): Promise<TargetEnvironment | { error: string }> {
        const configured = uploadEnvironment(site);
        if (configured) {
            return {
                host: environmentHost(configured),
                name: configured,
                detail: 'From the portalHelper.environment setting',
            };
        }

        try {
            const profiles = parseAuthProfiles(await runPac(['auth', 'list']));
            const active = profiles.find((profile) => profile.active);
            if (!active) {
                return { error: 'No active auth profile.' };
            }
            const label = active.name || active.environment || active.friendlyName;
            return {
                host: environmentHost(active.url),
                name: active.environment ?? active.friendlyName ?? active.url ?? `profile ${active.index}`,
                detail: [
                    active.url,
                    active.user ? `Signed in as ${active.user}` : undefined,
                    `Auth profile [${active.index}]${label ? ` ${label}` : ''}`,
                ]
                    .filter(Boolean)
                    .join('\n'),
            };
        } catch (error) {
            return { error: (error as Error).message || 'pac auth list failed.' };
        }
    }

    /** Resolves to true when the upload should go ahead. */
    public async confirm(site: PortalSite): Promise<boolean> {
        const mode = Settings.confirmUploadEnvironment();
        if (mode === 'never') {
            return true;
        }

        const target = await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Window, title: 'Power Pages Helper: Checking target environment' },
            () => this.targetEnvironment(site)
        );

        if ('error' in target) {
            // Don't skip the check silently: say why the environment is unknown.
            const choice = await vscode.window.showWarningMessage(
                `Upload "${site.name}" without checking the target environment?`,
                {
                    modal: true,
                    detail: `The target environment couldn't be determined: ${target.error}`,
                },
                'Upload Anyway',
                'Switch Auth Profile'
            );
            if (choice === 'Switch Auth Profile') {
                void vscode.commands.executeCommand('portal-helper-vscode.switchProfile');
            }
            return choice === 'Upload Anyway';
        }

        // pac records every environment it synced this folder with in .portalconfig;
        // the newest manifest is the environment the folder was last downloaded from or uploaded to.
        const synced = await syncedEnvironments(site);
        const lastSynced = synced[0]?.host;
        if (mode === 'whenChanged' && target.host && target.host === lastSynced) {
            return true;
        }

        const lines: string[] = [];
        if (target.detail) {
            lines.push(target.detail, '');
        }
        if (site.kind === 'code' && Settings.environment()) {
            lines.push("portalHelper.environment doesn't apply: pac pages upload-code-site always uses the active auth profile.");
        }
        if (!lastSynced) {
            lines.push('This folder has no sync record in .portalconfig.');
        } else if (target.host && !synced.some((env) => env.host === target.host)) {
            lines.push(`This folder was never synced with this environment. Last synced with: ${lastSynced}`);
        } else if (target.host !== lastSynced) {
            lines.push(`Last synced with: ${lastSynced}`);
        }
        if (!target.host && mode === 'whenChanged') {
            // .portalconfig manifests are named by host, so an ID or name can't be matched.
            lines.push(
                "The target has no environment URL, so it can't be compared with .portalconfig and this check asks every time. " +
                    'Set portalHelper.environment to the environment URL to avoid that.'
            );
        }

        // Only now (the prompt is shown anyway) spend the extra pac calls on details.
        const [who, sites] = await Promise.all([
            uploadEnvironment(site) ? Promise.resolve(undefined) : whoAmI().catch(() => undefined),
            site.websiteId ? listWebsites(uploadEnvironment(site)).catch(() => undefined) : Promise.resolve(undefined),
        ]);
        if (who?.environmentType) {
            lines.push(`Environment type: ${who.environmentType}`);
        }
        if (sites) {
            lines.push(
                sites.some((s) => s.id === site.websiteId)
                    ? 'The site exists in this environment.'
                    : 'The site was not found in this environment. Uploading will create it there.'
            );
        }

        const choice = await vscode.window.showWarningMessage(
            `Upload "${site.name}" to ${target.name}?`,
            { modal: true, detail: lines.join('\n') },
            'Upload',
            'Switch Auth Profile'
        );

        if (choice === 'Switch Auth Profile') {
            void vscode.commands.executeCommand('portal-helper-vscode.switchProfile');
        }
        return choice === 'Upload';
    }
}
