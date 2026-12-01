import * as vscode from 'vscode';
import type { ModelVersion } from './Commands';
import { listWebsites } from './Pac';
import { Settings, SiteState } from './Settings';

export type ModelSource = 'detected' | 'saved' | 'default';

export interface ResolvedModel {
    version: ModelVersion;
    source: ModelSource;
}

export function modelLabel(version: ModelVersion): string {
    return version === '2' ? 'Enhanced' : 'Standard';
}

/**
 * Works out which data model a site uses. The server is the source of truth:
 * `pac pages list --verbose` reports it for active sites, while the downloaded
 * files look the same for both models. The result is saved per website ID and
 * checked against the server once per VS Code session.
 */
export class DataModelService {
    private readonly verified = new Set<string>();

    constructor(private readonly state: SiteState) { }

    /** Saves a version the user chose or that came from the website list. */
    public async remember(websiteId: string, version: ModelVersion): Promise<void> {
        await this.state.setModelVersion(websiteId, version);
        this.verified.add(websiteId.toLowerCase());
    }

    /** Saves an expected version (e.g. after a migration) and re-checks the server next time. */
    public async expect(websiteId: string, version: ModelVersion): Promise<void> {
        await this.state.setModelVersion(websiteId, version);
        this.verified.delete(websiteId.toLowerCase());
    }

    /** Asks the server for the site's data model. Undefined when unknown (inactive site, other environment, pac unavailable). */
    public async detect(websiteId: string, siteName?: string): Promise<ModelVersion | undefined> {
        const id = websiteId.toLowerCase();
        try {
            const sites = await listWebsites(
                Settings.environment(),
                `Power Pages Helper: Checking the data model of ${siteName ?? id}...`
            );
            return sites.find((site) => site.id === id)?.modelVersion;
        } catch {
            return undefined;
        }
    }

    public async resolve(websiteId: string | undefined, siteName?: string): Promise<ResolvedModel> {
        if (!websiteId) {
            return { version: Settings.defaultModelVersion(), source: 'default' };
        }

        const id = websiteId.toLowerCase();
        const saved = this.state.getModelVersion(id);

        if (Settings.detectModelVersion() && !this.verified.has(id)) {
            this.verified.add(id);
            const detected = await this.detect(id, siteName);

            if (detected) {
                const previous = saved ?? Settings.defaultModelVersion();
                if (detected !== saved) {
                    await this.state.setModelVersion(id, detected);
                }
                if (detected !== previous) {
                    vscode.window.showInformationMessage(
                        `Power Pages Helper: ${siteName ?? id} uses the ${modelLabel(detected)} Data Model. ` +
                            `Saved --modelVersion ${detected} for this site (was ${previous}).`
                    );
                }
                return { version: detected, source: 'detected' };
            }
        }

        return saved
            ? { version: saved, source: 'saved' }
            : { version: Settings.defaultModelVersion(), source: 'default' };
    }
}
