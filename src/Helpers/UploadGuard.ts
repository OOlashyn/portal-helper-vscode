import * as vscode from 'vscode';
import { listWebsites, whoAmI } from './Pac';
import { Settings } from './Settings';
import type { PortalSite } from './Workspace';

interface TargetEnvironment {
    key: string;
    name: string;
    detail?: string;
}

interface LastUpload {
    key: string;
    name: string;
}

/**
 * Confirms the target environment before an upload, so content isn't pushed
 * to the wrong environment because a different auth profile is active.
 * By default it asks only when a site is uploaded to an environment it wasn't
 * uploaded to last time.
 */
export class UploadGuard {
    constructor(private readonly memento: vscode.Memento) { }

    private static key(site: PortalSite): string {
        return `uploadEnvironment:${(site.websiteId ?? site.root.fsPath).toLowerCase()}`;
    }

    /** The upload target, or a reason it couldn't be determined. */
    private async targetEnvironment(): Promise<TargetEnvironment | { error: string }> {
        const configured = Settings.environment();
        if (configured) {
            return { key: configured.toLowerCase(), name: configured, detail: 'From the portalHelper.environment setting' };
        }

        try {
            const who = await whoAmI();
            const key = who.environmentId ?? who.environmentUrl?.toLowerCase();
            if (!key) {
                return { error: 'pac auth who did not report an environment.' };
            }
            const type = who.environmentType ? `${who.environmentType} environment` : undefined;
            return {
                key,
                name: who.environmentName ?? who.environmentUrl ?? key,
                detail: [type, who.environmentUrl, who.user ? `Signed in as ${who.user}` : undefined]
                    .filter(Boolean)
                    .join(' · '),
            };
        } catch (error) {
            return { error: (error as Error).message || 'pac auth who failed.' };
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
            () => this.targetEnvironment()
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

        const memoKey = UploadGuard.key(site);
        const last = this.memento.get<LastUpload>(memoKey);
        if (mode === 'whenChanged' && last?.key === target.key) {
            return true;
        }

        const lines: string[] = [];
        if (target.detail) {
            lines.push(target.detail);
        }
        if (last && last.key !== target.key) {
            lines.push(`Last upload of this site went to: ${last.name}`);
        }
        if (site.websiteId) {
            try {
                const sites = await listWebsites(Settings.environment());
                lines.push(
                    sites.some((s) => s.id === site.websiteId)
                        ? 'The site exists in this environment.'
                        : 'This site was not found in this environment. Uploading will create it there.'
                );
            } catch {
                // Listing failed: confirm without the existence check.
            }
        }

        const choice = await vscode.window.showWarningMessage(
            `Upload "${site.name}" to ${target.name}?`,
            { modal: true, detail: lines.join('\n') },
            'Upload',
            'Switch Auth Profile'
        );

        if (choice === 'Upload') {
            await this.memento.update(memoKey, { key: target.key, name: target.name } satisfies LastUpload);
            return true;
        }
        if (choice === 'Switch Auth Profile') {
            void vscode.commands.executeCommand('portal-helper-vscode.switchProfile');
        }
        return false;
    }
}
