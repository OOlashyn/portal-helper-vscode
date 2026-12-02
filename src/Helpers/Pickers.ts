import * as path from 'path';
import * as vscode from 'vscode';
import type { ModelVersion } from './Commands';
import { AuthProfileInfo, parseAuthProfiles, WebsiteInfo } from './PacParser';
import { listWebsites, runPacWithProgress } from './Pac';
import { siteIndexForFile } from './SiteClassifier';
import { findPortalSites, PortalSite, readSite, SiteKind } from './Workspace';
import {
    normalizeEntityList,
    validateGuid,
    validateProfileIndex,
    validateRequired,
    validateTerminalArg,
} from './Validation';

interface ValueItem<T> extends vscode.QuickPickItem {
    value: T;
}

const BROWSE = Symbol('browse');
const MANUAL = Symbol('manual');

async function pick<T>(items: ValueItem<T>[], options: vscode.QuickPickOptions): Promise<T | undefined> {
    const selected = await vscode.window.showQuickPick(items, { ignoreFocusOut: true, ...options });
    return selected?.value;
}

export async function inputText(options: vscode.InputBoxOptions & { optional?: boolean }): Promise<string | undefined> {
    const { optional, ...rest } = options;
    const value = await vscode.window.showInputBox({
        ignoreFocusOut: true,
        validateInput: optional ? (v) => (v.trim() ? validateTerminalArg(v) : undefined) : validateRequired,
        ...rest,
    });
    return value?.trim();
}

async function browseFolder(title: string, defaultUri?: vscode.Uri): Promise<vscode.Uri | undefined> {
    const result = await vscode.window.showOpenDialog({
        title,
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        openLabel: 'Select Folder',
        defaultUri: defaultUri ?? vscode.workspace.workspaceFolders?.[0]?.uri,
    });
    return result?.[0];
}

/** Lets the user choose a local folder: a workspace folder, browse, or a typed path. */
export async function pickFolder(title: string): Promise<string | undefined> {
    const items: ValueItem<vscode.Uri | typeof BROWSE | typeof MANUAL>[] = (vscode.workspace.workspaceFolders ?? []).map(
        (folder) => ({
            label: `$(root-folder) ${folder.name}`,
            description: folder.uri.fsPath,
            value: folder.uri,
        })
    );
    items.push(
        { label: '$(folder-opened) Browse...', value: BROWSE },
        { label: '$(edit) Enter path...', value: MANUAL }
    );

    const choice = await pick(items, { title, placeHolder: 'Select a folder' });

    if (choice === undefined) {
        return undefined;
    }
    if (choice === BROWSE) {
        return (await browseFolder(title))?.fsPath;
    }
    if (choice === MANUAL) {
        const typed = await inputText({
            title,
            prompt: 'Absolute path to the folder',
            placeHolder: process.platform === 'win32' ? 'C:\\Code\\Sites' : '/home/me/sites',
            validateInput: (v) =>
                validateRequired(v) ?? (path.isAbsolute(v.trim()) ? undefined : 'Enter an absolute path'),
        });
        return typed;
    }
    return choice.fsPath;
}

export interface PickSiteOptions {
    title: string;
    /** Use the only site found without asking. */
    autoSelectSingle?: boolean;
    /**
     * With several sites, use the one containing the active editor's file
     * without asking. Only for commands where "the current site" is the point
     * (Upload Current); others list that site first instead.
     */
    preferActiveEditor?: boolean;
    /** Offer "Browse..." for a site folder outside the workspace. */
    allowBrowse?: boolean;
    /** Site types the command works with (default: design studio sites only). */
    kinds?: SiteKind[];
}

/** Lets the user choose a downloaded site folder (one that contains website.yml). */
export async function pickPortalSite(options: PickSiteOptions): Promise<PortalSite | undefined> {
    const kinds = options.kinds ?? ['portal'];
    const sites = (await findPortalSites()).filter((site) => kinds.includes(site.kind));

    if (sites.length === 1 && options.autoSelectSingle) {
        return sites[0];
    }

    // Several candidates: the site containing the file being edited is used
    // directly (preferActiveEditor) or listed first.
    let activeIndex = -1;
    const active = vscode.window.activeTextEditor?.document.uri;
    if (sites.length > 1 && active?.scheme === 'file') {
        activeIndex = siteIndexForFile(sites.map((site) => site.root.fsPath), active.fsPath);
        if (activeIndex >= 0 && options.preferActiveEditor) {
            return sites[activeIndex];
        }
        if (activeIndex > 0) {
            sites.unshift(...sites.splice(activeIndex, 1));
            activeIndex = 0;
        }
    }

    if (sites.length === 0 && !options.allowBrowse) {
        vscode.window.showErrorMessage(
            kinds.includes('code')
                ? 'Power Pages Helper: No site found. Open a downloaded site folder (website.yml) or a code-site project (powerpages.config.json or .powerpages-site), or their parent folder.'
                : 'Power Pages Helper: No site found. Open a folder that contains website.yml, or its parent folder.'
        );
        return undefined;
    }

    const items: ValueItem<PortalSite | typeof BROWSE>[] = sites.map((site, index) => ({
        label: `${site.kind === 'code' ? '$(code)' : '$(globe)'} ${site.name}`,
        description:
            (index === activeIndex ? 'Open file · ' : '') +
            (site.kind === 'code' ? `Code site · ${site.root.fsPath}` : site.root.fsPath),
        detail: site.websiteId,
        value: site,
    }));
    if (options.allowBrowse) {
        items.push({ label: '$(folder-opened) Browse for site folder...', value: BROWSE });
    }

    const choice = await pick(items, { title: options.title, placeHolder: 'Select a site folder' });
    if (choice !== BROWSE) {
        return choice;
    }

    const folder = await browseFolder(options.title);
    if (!folder) {
        return undefined;
    }
    const site = await readSite(folder);
    if (!site) {
        vscode.window.showErrorMessage(`Power Pages Helper: ${folder.fsPath} isn't a site folder or code-site project.`);
        return undefined;
    }
    if (!kinds.includes(site.kind)) {
        vscode.window.showErrorMessage(
            `Power Pages Helper: ${site.name} is a ${site.kind === 'code' ? 'code site' : 'design studio site'}, which this command doesn't support.`
        );
        return undefined;
    }
    return site;
}

export interface PickedWebsite {
    id: string;
    name?: string;
    modelVersion?: ModelVersion;
    /** From `pac pages list --verbose`; undefined when not reported (e.g. ID typed in). */
    isSpa?: boolean;
}

async function inputWebsiteId(title: string): Promise<PickedWebsite | undefined> {
    const id = await inputText({
        title,
        prompt: 'Website ID (run "List Portals" to see the IDs)',
        placeHolder: '00000000-0000-0000-0000-000000000000',
        validateInput: validateGuid,
    });
    return id ? { id: id.toLowerCase() } : undefined;
}

function websiteDetail(site: WebsiteInfo): string | undefined {
    const parts = [
        site.modelVersion === '2' ? 'Enhanced Data Model' : site.modelVersion === '1' ? 'Standard Data Model' : undefined,
        site.isSpa ? 'Code site (SPA)' : undefined,
        site.isActive === false ? 'Inactive' : undefined,
        site.url,
        site.details,
    ];
    return parts.filter(Boolean).join(' · ') || undefined;
}

/** Lists websites with `pac pages list --verbose` and lets the user pick one; falls back to typing the ID. */
export async function pickWebsite(title: string, environment?: string): Promise<PickedWebsite | undefined> {
    let websites: WebsiteInfo[];
    try {
        websites = await listWebsites(environment, 'Power Pages Helper: Loading websites...');
    } catch (error) {
        vscode.window.showWarningMessage(
            `Power Pages Helper: Could not list websites, enter the ID instead. ${(error as Error).message}`
        );
        return inputWebsiteId(title);
    }

    const items: ValueItem<PickedWebsite | typeof MANUAL>[] = websites.map((site) => ({
        label: site.name || site.id,
        description: site.id,
        detail: websiteDetail(site),
        value: { id: site.id, name: site.name, modelVersion: site.modelVersion, isSpa: site.isSpa },
    }));
    items.push({ label: '$(edit) Enter website ID...', value: MANUAL });

    const choice = await pick(items, {
        title,
        placeHolder: websites.length ? 'Select a website' : 'No websites found in this environment',
        matchOnDescription: true,
    });

    return choice === MANUAL ? inputWebsiteId(title) : choice;
}

/** Lists auth profiles with `pac auth list`; falls back to typing the index. */
export async function pickAuthProfile(title: string): Promise<AuthProfileInfo | undefined> {
    let profiles: AuthProfileInfo[] | undefined;
    try {
        profiles = parseAuthProfiles(await runPacWithProgress('Power Pages Helper: Loading auth profiles...', ['auth', 'list']));
    } catch (error) {
        vscode.window.showWarningMessage(
            `Power Pages Helper: Could not list auth profiles, enter the index instead. ${(error as Error).message}`
        );
    }

    if (profiles && profiles.length > 0) {
        const items: ValueItem<AuthProfileInfo>[] = profiles.map((profile) => ({
            label: `${profile.active ? '$(check) ' : ''}[${profile.index}] ${profile.name || profile.environment || profile.friendlyName || profile.url || 'Profile'}`,
            description: [profile.name ? profile.environment ?? profile.friendlyName : undefined, profile.url].filter(Boolean).join(' · '),
            detail: [profile.user, profile.kind, profile.cloud].filter(Boolean).join(' · ') || undefined,
            value: profile,
        }));
        return pick(items, { title, placeHolder: 'Select an auth profile', matchOnDescription: true });
    }

    if (profiles) {
        vscode.window.showInformationMessage('Power Pages Helper: No auth profiles found. Create one first.');
        return undefined;
    }

    const index = await inputText({
        title,
        prompt: 'Profile index (run "List Auth Profiles" to see them)',
        placeHolder: '1',
        validateInput: validateProfileIndex,
    });
    return index ? { index: Number(index), active: false } : undefined;
}

export async function pickModelVersion(
    current: ModelVersion,
    title: string,
    note: 'current' | 'detected' | 'saved' | 'default' = 'current'
): Promise<ModelVersion | undefined> {
    const items: ValueItem<ModelVersion>[] = [
        { label: '2', description: 'Enhanced Data Model', value: '2' },
        { label: '1', description: 'Standard Data Model', value: '1' },
    ];
    for (const item of items) {
        if (item.value === current) {
            item.description += ` (${note})`;
        }
    }
    items.sort((a, b) => Number(b.value === current) - Number(a.value === current));

    return pick(items, { title, placeHolder: 'Data model version (--modelVersion)' });
}

export async function pickYesNo(title: string, placeHolder: string, defaultValue = false): Promise<boolean | undefined> {
    const yes: ValueItem<boolean> = { label: 'Yes', value: true };
    const no: ValueItem<boolean> = { label: 'No', value: false };
    return pick(defaultValue ? [yes, no] : [no, yes], { title, placeHolder });
}

interface EntityItem extends vscode.QuickPickItem {
    value: string;
}

const COMMON_ENTITIES: EntityItem[] = [
    { label: 'Advanced Forms', value: 'adx_webform' },
    { label: 'Basic Forms', value: 'adx_entityform' },
    { label: 'Content Snippets', value: 'adx_contentsnippet' },
    { label: 'Lists', value: 'adx_entitylist' },
    { label: 'Page Templates', value: 'adx_pagetemplate' },
    { label: 'Poll Placements', value: 'adx_pollplacement' },
    { label: 'Polls', value: 'adx_poll' },
    { label: 'Site Settings', value: 'adx_sitesetting' },
    { label: 'Table Permissions', value: 'adx_entitypermission' },
    { label: 'Web Files', value: 'adx_webfile' },
    { label: 'Web Pages', value: 'adx_webpage' },
    { label: 'Web Templates', value: 'adx_webtemplate' },
    { label: 'Weblink Sets', value: 'adx_weblinkset' },
].map((item) => ({ ...item, description: item.value }));

/**
 * Multi-select entity picker. Returns a comma separated list ('' when nothing
 * is selected) or undefined when cancelled. Typed text that isn't a listed
 * entity is accepted as extra comma separated logical names.
 */
export function pickEntities(title: string): Promise<string | undefined> {
    return new Promise((resolve) => {
        const input = vscode.window.createQuickPick<EntityItem>();
        let accepted = false;

        input.title = title;
        input.placeholder = 'Select entities or type logical names (comma separated). Press Enter to continue.';
        input.canSelectMany = true;
        input.ignoreFocusOut = true;
        input.matchOnDescription = true;
        input.items = COMMON_ENTITIES;

        input.onDidAccept(() => {
            const selected = input.selectedItems.map((item) => item.value);
            const typed = normalizeEntityList(input.value);
            const extra = typed && input.selectedItems.length === 0 && validateTerminalArg(typed) === undefined ? typed : '';
            accepted = true;
            resolve(normalizeEntityList([...selected, extra].join(',')));
            input.hide();
        });
        input.onDidHide(() => {
            if (!accepted) {
                resolve(undefined);
            }
            input.dispose();
        });
        input.show();
    });
}

