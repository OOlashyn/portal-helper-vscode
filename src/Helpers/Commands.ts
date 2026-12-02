/**
 * Builders for Power Platform CLI command lines. Pure functions (no VS Code
 * dependency) so they can be unit tested. Flags follow the current
 * `pac pages` / `pac auth` reference:
 * https://learn.microsoft.com/power-platform/developer/cli/reference/pages
 */

import { validateTerminalArg } from './Validation';

export type ModelVersion = '1' | '2';

export type MigrationMode = 'all' | 'configurationData' | 'configurationDataReferences';

export interface DownloadOptions {
    path: string;
    websiteId: string;
    overwrite?: boolean;
    includeEntities?: string;
    excludeEntities?: string;
    modelVersion?: ModelVersion;
    environment?: string;
}

export interface UploadOptions {
    path: string;
    deploymentProfile?: string;
    modelVersion?: ModelVersion;
    forceUploadAll?: boolean;
    environment?: string;
}

export interface DownloadCodeSiteOptions {
    path: string;
    websiteId: string;
    overwrite?: boolean;
    environment?: string;
}

export interface UploadCodeSiteOptions {
    rootPath: string;
    compiledPath?: string;
    siteName?: string;
}

export interface CloneOptions {
    path: string;
    outputDirectory: string;
    name?: string;
    overwrite?: boolean;
}

export type MigrateDataModelOptions =
    | { action: 'migrate'; websiteId: string; mode: MigrationMode; updateDataModelVersion?: boolean; environment?: string }
    | { action: 'status' | 'reset' | 'revert'; websiteId: string; environment?: string };

export interface AuthCreateOptions {
    environment?: string;
    name?: string;
    deviceCode?: boolean;
}

/** Removes trailing path separators: `"C:\\foo\\"` would escape the closing quote in bash. */
export function normalizePath(value: string): string {
    const trimmed = value.trim();
    const stripped = trimmed.replace(/[\\/]+$/, '');
    // Keep drive / filesystem roots intact ("C:\\", "/").
    if (stripped === '' || /^[a-zA-Z]:$/.test(stripped)) {
        return trimmed;
    }
    return stripped;
}

class CommandLine {
    private readonly parts: string[];

    constructor(base: string) {
        this.parts = [base];
    }

    /**
     * Adds a quoted `--name "value"` pair when the value is non-empty. Every
     * value goes through here, so this is where characters that would break
     * the quoting or be expanded by the shell (PowerShell `$`, backtick) are
     * refused, whatever the value's source (typed, browsed, workspace, setting).
     */
    option(name: string, value: string | undefined): this {
        const trimmed = value?.trim();
        if (trimmed) {
            const problem = validateTerminalArg(trimmed);
            if (problem) {
                throw new Error(`Can't use "${trimmed}" for --${name}: ${problem}.`);
            }
            this.parts.push(`--${name} "${trimmed}"`);
        }
        return this;
    }

    pathOption(name: string, value: string | undefined): this {
        return this.option(name, value === undefined ? undefined : normalizePath(value));
    }

    /** Adds a value-less switch. */
    flag(name: string, enabled: boolean | undefined): this {
        if (enabled) {
            this.parts.push(`--${name}`);
        }
        return this;
    }

    toString(): string {
        return this.parts.join(' ');
    }
}

export class Commands {
    public static PagesList(environment?: string): string {
        return new CommandLine('pac pages list').option('environment', environment).toString();
    }

    public static Download(options: DownloadOptions): string {
        return new CommandLine('pac pages download')
            .pathOption('path', options.path)
            .option('webSiteId', options.websiteId)
            .option('modelVersion', options.modelVersion)
            .option('includeEntities', options.includeEntities)
            .option('excludeEntities', options.excludeEntities)
            .option('environment', options.environment)
            .flag('overwrite', options.overwrite)
            .toString();
    }

    public static Upload(options: UploadOptions): string {
        return new CommandLine('pac pages upload')
            .pathOption('path', options.path)
            .option('modelVersion', options.modelVersion)
            .option('deploymentProfile', options.deploymentProfile)
            .option('environment', options.environment)
            .flag('forceUploadAll', options.forceUploadAll)
            .toString();
    }

    public static DownloadCodeSite(options: DownloadCodeSiteOptions): string {
        return new CommandLine('pac pages download-code-site')
            .pathOption('path', options.path)
            .option('webSiteId', options.websiteId)
            .option('environment', options.environment)
            .flag('overwrite', options.overwrite)
            .toString();
    }

    public static UploadCodeSite(options: UploadCodeSiteOptions): string {
        return new CommandLine('pac pages upload-code-site')
            .pathOption('rootPath', options.rootPath)
            .pathOption('compiledPath', options.compiledPath)
            .option('siteName', options.siteName)
            .toString();
    }

    public static MigrateDataModel(options: MigrateDataModelOptions): string {
        const line = new CommandLine('pac pages migrate-datamodel').option('webSiteId', options.websiteId);

        switch (options.action) {
            case 'migrate':
                line.option('mode', options.mode).flag('updateDataModelVersion', options.updateDataModelVersion);
                break;
            case 'status':
                line.flag('checkMigrationStatus', true);
                break;
            case 'reset':
                line.flag('resetMigration', true);
                break;
            case 'revert':
                line.flag('revertToStandardDataModel', true);
                break;
        }

        return line.option('environment', options.environment).toString();
    }

    public static BootstrapMigrate(path: string): string {
        return new CommandLine('pac pages bootstrap-migrate').pathOption('path', path).toString();
    }

    public static Clone(options: CloneOptions): string {
        return new CommandLine('pac pages clone')
            .pathOption('path', options.path)
            .pathOption('outputDirectory', options.outputDirectory)
            .option('name', options.name)
            .flag('overwrite', options.overwrite)
            .toString();
    }

    public static AuthList(): string {
        return 'pac auth list';
    }

    public static AuthWho(): string {
        return 'pac auth who';
    }

    public static AuthCreate(options: AuthCreateOptions = {}): string {
        return new CommandLine('pac auth create')
            .option('environment', options.environment)
            .option('name', options.name)
            .flag('deviceCode', options.deviceCode)
            .toString();
    }

    public static AuthDelete(index: number): string {
        return `pac auth delete --index ${index}`;
    }

    public static AuthSelect(index: number): string {
        return `pac auth select --index ${index}`;
    }
}
