/**
 * Decides what kind of Power Pages folder something is, from file contents
 * already read. Pure functions (no VS Code dependency) so they can be unit
 * tested; Workspace.ts does the file reading.
 */

import * as yaml from 'js-yaml';
import * as path from 'path';

export type SiteKind = 'portal' | 'code';

/** Names that mark a folder as a site folder or code-site project. */
export const SITE_MARKERS = ['website.yml', 'powerpages.config.json', '.powerpages-site'];

/** Whether a folder listing contains any site marker (case-insensitive, as pac writes these names in lower case). */
export function hasSiteMarker(entryNames: string[]): boolean {
    return entryNames.some((name) => SITE_MARKERS.includes(name.toLowerCase()));
}

/** Contents of the files that identify a site folder; undefined when the file doesn't exist. */
export interface FolderFiles {
    /** `<folder>/website.yml`: design studio download. */
    websiteYml?: string;
    /** `<folder>/.powerpages-site/website.yml`: code-site download. */
    codeWebsiteYml?: string;
    /** `<folder>/powerpages.config.json`: code-site project. */
    configJson?: string;
    /** Set when powerpages.config.json exists but couldn't be read. */
    configReadError?: string;
}

export interface SiteInfo {
    kind: SiteKind;
    websiteId?: string;
    name: string;
    /** Code sites: whether powerpages.config.json exists, and values read from it. */
    hasConfig?: boolean;
    /** Why an existing powerpages.config.json can't be used, e.g. "isn't valid JSON: ...". */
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

    const hasConfig = files.configJson !== undefined || files.configReadError !== undefined;
    if (files.codeWebsiteYml === undefined && !hasConfig) {
        return undefined;
    }

    let config: Record<string, unknown> | undefined;
    let configError: string | undefined;
    if (files.configReadError !== undefined) {
        configError = `couldn't be read: ${files.configReadError}`;
    } else if (files.configJson !== undefined) {
        try {
            const parsed = JSON.parse(files.configJson);
            config = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
        } catch (error) {
            configError = `isn't valid JSON: ${(error as Error).message}`;
        }
    }

    const record = files.codeWebsiteYml !== undefined ? parseYaml(files.codeWebsiteYml) : {};
    const configName = typeof config?.siteName === 'string' ? config.siteName.trim() : undefined;

    return {
        kind: 'code',
        websiteId: firstString(record, WEBSITE_ID_KEYS)?.toLowerCase(),
        name: firstString(record, WEBSITE_NAME_KEYS) ?? (configName || folderName),
        hasConfig,
        configError,
        compiledPath: typeof config?.compiledPath === 'string' ? config.compiledPath : undefined,
        includeSource: config?.includeSource === true,
    };
}

/**
 * Index of the site root that contains the file (the deepest match), or -1.
 * Paths are compared without case only on Windows, whose file system ignores it.
 */
export function siteIndexForFile(
    siteRoots: string[],
    filePath: string,
    ignoreCase: boolean = process.platform === 'win32'
): number {
    const normalize = (value: string) => (ignoreCase ? path.resolve(value).toLowerCase() : path.resolve(value));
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
