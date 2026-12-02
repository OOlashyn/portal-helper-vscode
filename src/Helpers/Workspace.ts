import * as path from 'path';
import * as vscode from 'vscode';
import { manifestHost } from './PacParser';
import { classifySite, FolderFiles, hasSiteMarker, SiteInfo, SiteKind } from './SiteClassifier';

export type { SiteKind };

export interface PortalSite extends SiteInfo {
    /** Folder passed to pac: the site folder, or the code-site project root. */
    root: vscode.Uri;
    /** Folder holding website.yml and .portalconfig (`<root>/.powerpages-site` for code sites). */
    metadataRoot: vscode.Uri;
}

/** Absolute path of a code site's build output (compiledPath may be absolute or relative to the project). */
export function compiledFolder(site: PortalSite): string | undefined {
    return site.compiledPath ? path.resolve(site.root.fsPath, site.compiledPath) : undefined;
}

const WEBSITE_FILE = 'website.yml';
const CODE_SITE_FOLDER = '.powerpages-site';
const CODE_SITE_CONFIG = 'powerpages.config.json';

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

type ReadResult = { text: string } | { error: string };

async function readText(uri: vscode.Uri): Promise<ReadResult> {
    try {
        return { text: new TextDecoder().decode(await vscode.workspace.fs.readFile(uri)) };
    } catch (error) {
        return { error: (error as Error).message || 'unknown error' };
    }
}

/**
 * Reads a site folder: a design studio download (website.yml) or a code-site
 * project (powerpages.config.json and/or .powerpages-site/website.yml).
 * Returns undefined for any other folder. One directory listing decides
 * whether anything is read at all; see classifySite for the rules.
 */
export async function readSite(root: vscode.Uri): Promise<PortalSite | undefined> {
    let names: string[];
    try {
        names = (await vscode.workspace.fs.readDirectory(root)).map(([name]) => name);
    } catch {
        return undefined;
    }
    if (!hasSiteMarker(names)) {
        return undefined;
    }
    // Markers match without case; read each entry by the name it actually has
    // (case-sensitive file systems).
    const entry = (name: string) => names.find((candidate) => candidate.toLowerCase() === name);

    const websiteEntry = entry(WEBSITE_FILE);
    const codeFolderEntry = entry(CODE_SITE_FOLDER);
    const configEntry = entry(CODE_SITE_CONFIG);
    const metadataRoot = vscode.Uri.joinPath(root, codeFolderEntry ?? CODE_SITE_FOLDER);

    let files: FolderFiles;
    if (websiteEntry) {
        // An existing but unreadable website.yml still marks a design studio site.
        const website = await readText(vscode.Uri.joinPath(root, websiteEntry));
        files = { websiteYml: 'text' in website ? website.text : '' };
    } else {
        const codeWebsite = codeFolderEntry ? await readText(vscode.Uri.joinPath(metadataRoot, WEBSITE_FILE)) : undefined;
        const config = configEntry ? await readText(vscode.Uri.joinPath(root, configEntry)) : undefined;
        files = {
            codeWebsiteYml: codeWebsite && 'text' in codeWebsite ? codeWebsite.text : undefined,
            configJson: config && 'text' in config ? config.text : undefined,
            configReadError: config && 'error' in config ? config.error : undefined,
        };
    }

    const info = classifySite(baseName(root), files);
    if (!info) {
        return undefined;
    }
    return { ...info, root, metadataRoot: info.kind === 'code' ? metadataRoot : root };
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
