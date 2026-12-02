/**
 * Decides what kind of Power Pages folder something is, from file contents
 * already read. Pure functions (no VS Code dependency) so they can be unit
 * tested; Workspace.ts does the file reading.
 */

import * as yaml from 'js-yaml';
import * as path from 'path';

export type SiteKind = 'portal' | 'code';

/** Contents of the files that identify a site folder; undefined when the file doesn't exist. */
export interface FolderFiles {
    /** `<folder>/website.yml`: design studio download. */
    websiteYml?: string;
    /** `<folder>/.powerpages-site/website.yml`: code-site download. */
    codeWebsiteYml?: string;
    /** `<folder>/powerpages.config.json`: code-site project. */
    configJson?: string;
}

export interface SiteInfo {
    kind: SiteKind;
    websiteId?: string;
    name: string;
    /** Code sites: whether powerpages.config.json exists, and values read from it. */
    hasConfig?: boolean;
    /** Set when powerpages.config.json exists but can't be parsed. */
    configError?: string;
    compiledPath?: string;
    includeSource?: boolean;
}

// Design studio downloads use adx_*/mspp_* keys; code-site downloads use plain id/name.
const WEBSITE_ID_KEYS = ['adx_websiteid', 'mspp_websiteid', 'powerpagesiteid', 'id'];
const WEBSITE_NAME_KEYS = ['adx_name', 'mspp_name', 'name'];

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    return undefined;
}

function parseYaml(text: string): Record<string, unknown> {
    try {
        const parsed = yaml.load(text);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
        // Unreadable file: still a site folder, just without metadata.
        return {};
    }
}

/**
 * Classifies a folder. A design studio download (website.yml in the folder)
 * wins over code-site markers; a code-site project has powerpages.config.json
 * and/or .powerpages-site/website.yml. Undefined for any other folder.
 */
export function classifySite(folderName: string, files: FolderFiles): SiteInfo | undefined {
    if (files.websiteYml !== undefined) {
        const record = parseYaml(files.websiteYml);
        return {
            kind: 'portal',
            websiteId: firstString(record, WEBSITE_ID_KEYS)?.toLowerCase(),
            name: firstString(record, WEBSITE_NAME_KEYS) ?? folderName,
        };
    }

    if (files.codeWebsiteYml === undefined && files.configJson === undefined) {
        return undefined;
    }

    let config: Record<string, unknown> | undefined;
    let configError: string | undefined;
    if (files.configJson !== undefined) {
        try {
            const parsed = JSON.parse(files.configJson);
            config = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
        } catch (error) {
            configError = (error as Error).message;
        }
    }

    const record = files.codeWebsiteYml !== undefined ? parseYaml(files.codeWebsiteYml) : {};
    const configName = typeof config?.siteName === 'string' ? config.siteName.trim() : undefined;

    return {
        kind: 'code',
        websiteId: firstString(record, WEBSITE_ID_KEYS)?.toLowerCase(),
        name: firstString(record, WEBSITE_NAME_KEYS) ?? (configName || folderName),
        hasConfig: files.configJson !== undefined,
        configError,
        compiledPath: typeof config?.compiledPath === 'string' ? config.compiledPath : undefined,
        includeSource: config?.includeSource === true,
    };
}

/** Index of the site root that contains the file (the deepest match), or -1. */
export function siteIndexForFile(siteRoots: string[], filePath: string): number {
    const normalize = (value: string) => path.resolve(value).toLowerCase();
    const file = normalize(filePath);
    let best = -1;
    let bestLength = -1;
    siteRoots.forEach((root, index) => {
        const normalized = normalize(root);
        if ((file === normalized || file.startsWith(normalized + path.sep)) && normalized.length > bestLength) {
            best = index;
            bestLength = normalized.length;
        }
    });
    return best;
}
