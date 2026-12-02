import * as yaml from 'js-yaml';
import * as path from 'path';
import * as vscode from 'vscode';
import { manifestHost } from './PacParser';

export interface PortalSite {
    root: vscode.Uri;
    websiteId?: string;
    name: string;
}

const WEBSITE_FILE = 'website.yml';
const WEBSITE_ID_KEYS = ['adx_websiteid', 'mspp_websiteid', 'powerpagesiteid'];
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

/** Reads website.yml in the folder. Returns undefined when the folder isn't a downloaded site. */
export async function readSite(root: vscode.Uri): Promise<PortalSite | undefined> {
    const file = vscode.Uri.joinPath(root, WEBSITE_FILE);
    if (!(await exists(file))) {
        return undefined;
    }

    let record: Record<string, unknown> = {};
    try {
        const text = new TextDecoder().decode(await vscode.workspace.fs.readFile(file));
        const parsed = yaml.load(text);
        if (parsed && typeof parsed === 'object') {
            record = parsed as Record<string, unknown>;
        }
    } catch {
        // Unreadable YAML: still a site folder, just without metadata.
    }

    return {
        root,
        websiteId: firstString(record, WEBSITE_ID_KEYS)?.toLowerCase(),
        name: firstString(record, WEBSITE_NAME_KEYS) ?? baseName(root),
    };
}

/**
 * Finds downloaded sites: each workspace folder that contains website.yml,
 * otherwise its immediate subfolders that do (e.g. a workspace opened on the
 * parent folder that pac downloads into).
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
export async function syncedEnvironments(siteRoot: vscode.Uri): Promise<SyncedEnvironment[]> {
    const folder = vscode.Uri.joinPath(siteRoot, '.portalconfig');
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
