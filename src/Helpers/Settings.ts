import * as vscode from 'vscode';
import type { ModelVersion } from './Commands';
import { normalizeEntityList } from './Validation';

const SECTION = 'portalHelper';

function config(): vscode.WorkspaceConfiguration {
    return vscode.workspace.getConfiguration(SECTION);
}

function toModelVersion(value: unknown): ModelVersion | undefined {
    const text = String(value ?? '').trim().toLowerCase();
    if (text === '2' || text === 'enhanced') {
        return '2';
    }
    if (text === '1' || text === 'standard') {
        return '1';
    }
    return undefined;
}

function isExplicitlySet(key: string): boolean {
    const inspected = config().inspect(key);
    return (
        inspected?.globalValue !== undefined ||
        inspected?.workspaceValue !== undefined ||
        inspected?.workspaceFolderValue !== undefined
    );
}

export class Settings {
    public static pacPath(): string {
        return config().get<string>('pacPath')?.trim() || 'pac';
    }

    public static environment(): string | undefined {
        return config().get<string>('environment')?.trim() || undefined;
    }

    /** Opt-in: off ('never') unless the user turns it on. */
    public static confirmUploadEnvironment(): 'whenChanged' | 'always' | 'never' {
        const value = config().get<string>('confirmUploadEnvironment');
        return value === 'always' || value === 'whenChanged' ? value : 'never';
    }

    public static detectModelVersion(): boolean {
        return config().get<boolean>('detectModelVersion') ?? true;
    }

    public static skipIncludedEntities(): boolean {
        return config().get<boolean>('downloadPortal.skipIncludedEntities') ?? false;
    }

    public static skipExcludedEntities(): boolean {
        return config().get<boolean>('downloadPortal.skipExcludedEntities') ?? false;
    }

    public static latestIncludeEntities(): string {
        return normalizeEntityList(config().get<string>('downloadLatest.includeEntities'));
    }

    public static latestExcludeEntities(): string {
        return normalizeEntityList(config().get<string>('downloadLatest.excludeEntities'));
    }

    /**
     * Default model version: `portalHelper.modelVersion` when set explicitly,
     * else the deprecated `portalHelper.downloadLatest.modelVersion`, else Enhanced (2).
     */
    public static defaultModelVersion(): ModelVersion {
        if (isExplicitlySet('modelVersion')) {
            return toModelVersion(config().get('modelVersion')) ?? '2';
        }
        return toModelVersion(config().get('downloadLatest.modelVersion')) ?? '2';
    }

    public static async setDefaultModelVersion(version: ModelVersion): Promise<void> {
        await config().update('modelVersion', version, vscode.ConfigurationTarget.Global);
    }
}

/**
 * Remembers the data model version per website ID in the extension's global
 * state, so it survives `pac pages download` replacing the site folder.
 */
export class SiteState {
    constructor(private readonly memento: vscode.Memento) { }

    private static key(websiteId: string): string {
        return `modelVersion:${websiteId.toLowerCase()}`;
    }

    public getModelVersion(websiteId: string | undefined): ModelVersion | undefined {
        return websiteId ? toModelVersion(this.memento.get<string>(SiteState.key(websiteId))) : undefined;
    }

    public async setModelVersion(websiteId: string, version: ModelVersion): Promise<void> {
        await this.memento.update(SiteState.key(websiteId), version);
    }
}
