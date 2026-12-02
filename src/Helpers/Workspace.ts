import * as yaml from 'js-yaml';
import * as path from 'path';
import * as vscode from 'vscode';
import { manifestHost } from './PacParser';

export type SiteKind = 'portal' | 'code';

export interface PortalSite {
    /** Folder passed to pac: the site folder, or the code-site project root. */
    root: vscode.Uri;
    /** Folder holding website.yml and .portalconfig (`<root>/.powerpages-site` for code sites). */
    metadataRoot: vscode.Uri;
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

/** Absolute path of a code site's build output (compiledPath may be absolute or relative to the project). */
export function compiledFolder(site: PortalSite): string | undefined {
    return site.compiledPath ? path.resolve(site.root.fsPath, site.compiledPath) : undefined;
}

const WEBSITE_FILE = 'website.yml';
const CODE_SITE_FOLDER = '.powerpages-site';
const CODE_SITE_CONFIG = 'powerpages.config.json';
// Design studio downloads use adx_*/mspp_* keys; code-site downloads use plain id/name.
const WEBSITE_ID_KEYS = ['adx_websiteid', 'mspp_websiteid', 'powerpagesiteid', 'id'];
const WEBSITE_NAME_KEYS = ['adx_name', 'mspp_name', 'name'];

export async function exists(uri: vscode.Uri): Promise<boolean> {
    try {
        await vscode.workspace.fs.stat(uri);
        return true;
    } catch {
        return false;
    }
}

export function baseName(uri: vscode.Uri): string {
    return path.posix.basename(uri.path);
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === 'string' && value.trim()) {
            return value.trim();
        }
    }
    return undefined;
}

async function readYaml(file: vscode.Uri): Promise<Record<string, unknown>> {
    try {
        const parsed = yaml.load(new TextDecoder().decode(await vscode.workspace.fs.readFile(file)));
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
        // Unreadable file: still a site folder, just without metadata.
        return {};
    }
}

type JsonResult = { missing: true } | { value: Record<string, unknown> } | { error: string };

async function readJson(file: vscode.Uri): Promise<JsonResult> {
    let text: string;
    try {
        text = new TextDecoder().decode(await vscode.workspace.fs.readFile(file));
    } catch {
        return { missing: true };
    }
    try {
        const parsed = JSON.parse(text);
        return { value: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {} };
    } catch (error) {
        return { error: (error as Error).message };
    }
}

/**
 * Reads a site folder. Recognises a design studio download (website.yml in the
 * folder) and a code-site project (powerpages.config.json and/or
 * .powerpages-site/website.yml). Returns undefined for any other folder.
 */
export async function readSite(root: vscode.Uri): Promise<PortalSite | undefined> {
    const portalFile = vscode.Uri.joinPath(root, WEBSITE_FILE);
    if (await exists(portalFile)) {
        const record = await readYaml(portalFile);
        return {
            root,
            metadataRoot: root,
            kind: 'portal',
            websiteId: firstString(record, WEBSITE_ID_KEYS)?.toLowerCase(),
            name: firstString(record, WEBSITE_NAME_KEYS) ?? baseName(root),
        };
    }

    const metadataRoot = vscode.Uri.joinPath(root, CODE_SITE_FOLDER);
    const codeFile = vscode.Uri.joinPath(metadataRoot, WEBSITE_FILE);
    const configFile = await readJson(vscode.Uri.joinPath(root, CODE_SITE_CONFIG));
    const hasConfig = !('missing' in configFile);
    const config = 'value' in configFile ? configFile.value : undefined;
    const hasMetadata = await exists(codeFile);
    if (!hasMetadata && !hasConfig) {
        return undefined;
    }

    const record = hasMetadata ? await readYaml(codeFile) : {};
    const configName = typeof config?.siteName === 'string' ? config.siteName.trim() : undefined;
    return {
        root,
        metadataRoot,
        kind: 'code',
        websiteId: firstString(record, WEBSITE_ID_KEYS)?.toLowerCase(),
        name: firstString(record, WEBSITE_NAME_KEYS) ?? (configName || baseName(root)),
        hasConfig,
        configError: 'error' in configFile ? configFile.error : undefined,
        compiledPath: typeof config?.compiledPath === 'string' ? config.compiledPath : undefined,
        includeSource: config?.includeSource === true,
    };
}

/**
 * Finds sites: each workspace folder that is a site folder or code-site
 * project, otherwise its immediate subfolders that are (e.g. a workspace
 * opened on the parent folder that pac downloads into).
 */
export async function findPortalSites(): Promise<PortalSite[]> {
    const sites: PortalSite[] = [];

    for (const folder of vscode.workspace.workspaceFolders ?? []) {
        const own = await readSite(folder.uri);
        if (own) {
            sites.push(own);
            continue;
        }

        let entries: [string, vscode.FileType][] = [];
        try {
            entries = await vscode.workspace.fs.readDirectory(folder.uri);
        } catch {
            continue;
        }

        for (const [name, type] of entries) {
            if (type === vscode.FileType.Directory && !name.startsWith('.') && name !== 'node_modules') {
                const site = await readSite(vscode.Uri.joinPath(folder.uri, name));
                if (site) {
                    sites.push(site);
                }
            }
        }
    }

    return sites;
}

/** Deployment profile names found in `<site>/deployment-profiles/*.deployment.yml`. */
export async function listDeploymentProfiles(siteRoot: vscode.Uri): Promise<string[]> {
    const folder = vscode.Uri.joinPath(siteRoot, 'deployment-profiles');
    try {
        const entries = await vscode.workspace.fs.readDirectory(folder);
        return entries
            .filter(([name, type]) => type === vscode.FileType.File && name.toLowerCase().endsWith('.deployment.yml'))
            .map(([name]) => name.slice(0, -'.deployment.yml'.length))
            .sort();
    } catch {
        return [];
    }
}

export interface SyncedEnvironment {
    host: string;
    modified: number;
}

/**
 * Environments pac has synced this site folder with, newest first, from the
 * `<host>-manifest.yml` files in `.portalconfig`. Only the user's own site
 * folder is read.
 */
export async function syncedEnvironments(site: PortalSite): Promise<SyncedEnvironment[]> {
    const folder = vscode.Uri.joinPath(site.metadataRoot, '.portalconfig');
    let entries: [string, vscode.FileType][] = [];
    try {
        entries = await vscode.workspace.fs.readDirectory(folder);
    } catch {
        return [];
    }

    const result: SyncedEnvironment[] = [];
    for (const [name, type] of entries) {
        const host = type === vscode.FileType.File ? manifestHost(name) : undefined;
        if (host) {
            const stat = await vscode.workspace.fs.stat(vscode.Uri.joinPath(folder, name));
            result.push({ host, modified: stat.mtime });
        }
    }
    return result.sort((a, b) => b.modified - a.modified);
}
