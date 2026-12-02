/**
 * Parsers for the tabular text printed by `pac pages list` and `pac auth list`.
 * Pure functions (no VS Code dependency) so they can be unit tested.
 */

import type { ModelVersion } from './Commands';

export interface WebsiteInfo {
    index: number;
    id: string;
    name: string;
    /** Data model reported by `pac pages list --verbose` (undefined when not reported or N/A). */
    modelVersion?: ModelVersion;
    portalId?: string;
    url?: string;
    isActive?: boolean;
    isSpa?: boolean;
    /** Extra columns that weren't recognised, joined (header-less output only). */
    details?: string;
}

export interface AuthProfileInfo {
    index: number;
    active: boolean;
    kind?: string;
    name?: string;
    friendlyName?: string;
    url?: string;
    user?: string;
    cloud?: string;
    type?: string;
    environment?: string;
}

const ROW_REGEX = /^\s*\[(\d+)\]\s*(.*)$/;
const GUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function parseModelVersion(text: string | undefined): ModelVersion | undefined {
    if (!text) {
        return undefined;
    }
    if (/\benhanced\b/i.test(text) || text.trim() === '2') {
        return '2';
    }
    if (/\bstandard\b/i.test(text) || text.trim() === '1') {
        return '1';
    }
    return undefined;
}

function parseYesNo(text: string | undefined): boolean | undefined {
    if (/^yes$/i.test(text ?? '')) {
        return true;
    }
    if (/^no$/i.test(text ?? '')) {
        return false;
    }
    return undefined;
}

interface HeaderLabel<K extends string> {
    label: string;
    key: K;
}

interface Column<K extends string> {
    key: K;
    start: number;
}

/**
 * Finds the start offset of each known label in a header line. Labels must be
 * ordered so multi-word labels come before single words they contain: matches
 * are blanked out so "Name" doesn't hit inside "Friendly Name".
 */
function parseHeader<K extends string>(header: string, labels: HeaderLabel<K>[]): Column<K>[] {
    const columns: Column<K>[] = [];
    let masked = header;

    for (const { label, key } of labels) {
        const match = new RegExp(`(^|\\s)${label}(?=\\s|$)`).exec(masked);
        if (!match) {
            continue;
        }
        const start = match.index + match[1].length;
        columns.push({ key, start });
        masked = masked.slice(0, start) + ' '.repeat(label.length) + masked.slice(start + label.length);
    }

    return columns.sort((a, b) => a.start - b.start);
}

/** Slices a fixed-width row by header columns. "N/A" and empty cells are omitted. */
function sliceRow<K extends string>(line: string, columns: Column<K>[]): Partial<Record<K, string>> {
    const cells: Partial<Record<K, string>> = {};
    columns.forEach((column, i) => {
        const end = i + 1 < columns.length ? columns[i + 1].start : undefined;
        const value = line.slice(column.start, end).trim();
        if (value && value.toUpperCase() !== 'N/A') {
            cells[column.key] = value;
        }
    });
    return cells;
}

type WebsiteColumn = 'index' | 'id' | 'portalId' | 'name' | 'url' | 'model' | 'spa' | 'active';

const WEBSITE_HEADER_COLUMNS: HeaderLabel<WebsiteColumn>[] = [
    { label: 'Website Id', key: 'id' },
    { label: 'Portal Id', key: 'portalId' },
    { label: 'Friendly Name', key: 'name' },
    { label: 'Portal Url', key: 'url' },
    { label: 'Data Model Version', key: 'model' },
    { label: 'Single Page Application', key: 'spa' },
    { label: 'Is Site Active', key: 'active' },
    { label: 'Index', key: 'index' },
];

function parseWebsiteRowWithoutHeader(index: number, rest: string): WebsiteInfo | undefined {
    const guid = GUID_REGEX.exec(rest);
    if (!guid) {
        return undefined;
    }
    const after = rest.slice(guid.index + guid[0].length).trim();
    // Columns are padded with two or more spaces; single spaces belong to the name.
    const [name, ...extra] = after.split(/\s{2,}/).filter((part) => part.length > 0);
    const details = extra.join(' · ') || undefined;

    return {
        index,
        id: guid[0].toLowerCase(),
        name: name ?? '',
        details,
        modelVersion: parseModelVersion(details),
    };
}

/** Parses `pac pages list` and `pac pages list --verbose`. */
export function parseWebsites(output: string): WebsiteInfo[] {
    const lines = output.split(/\r?\n/);
    const header = lines.find((line) => /^\s*Index\s+Website Id\b/.test(line));
    const columns = header ? parseHeader(header, WEBSITE_HEADER_COLUMNS) : [];
    const result: WebsiteInfo[] = [];

    for (const line of lines) {
        const row = ROW_REGEX.exec(line);
        if (!row) {
            continue;
        }
        const index = Number(row[1]);

        if (columns.length === 0) {
            const site = parseWebsiteRowWithoutHeader(index, row[2]);
            if (site) {
                result.push(site);
            }
            continue;
        }

        const cells = sliceRow(line, columns);
        const id = cells.id && GUID_REGEX.exec(cells.id)?.[0];
        if (!id) {
            continue;
        }

        const site: WebsiteInfo = { index, id: id.toLowerCase(), name: cells.name ?? '' };
        if (cells.portalId) {
            site.portalId = cells.portalId.toLowerCase();
        }
        if (cells.url) {
            site.url = cells.url;
        }
        const modelVersion = parseModelVersion(cells.model);
        if (modelVersion) {
            site.modelVersion = modelVersion;
        }
        const isSpa = parseYesNo(cells.spa);
        if (isSpa !== undefined) {
            site.isSpa = isSpa;
        }
        const isActive = parseYesNo(cells.active);
        if (isActive !== undefined) {
            site.isActive = isActive;
        }
        result.push(site);
    }

    return result;
}

type AuthColumn = keyof AuthProfileInfo | 'ignored';

// Older pac versions print "Friendly Name" and "Url"; newer ones print
// "Environment", "Environment Url" and "ERP URL".
const AUTH_HEADER_COLUMNS: HeaderLabel<AuthColumn>[] = [
    { label: 'Friendly Name', key: 'friendlyName' },
    { label: 'Environment Url', key: 'url' },
    { label: 'ERP URL', key: 'ignored' },
    { label: 'Index', key: 'index' },
    { label: 'Active', key: 'active' },
    { label: 'Kind', key: 'kind' },
    { label: 'Name', key: 'name' },
    { label: 'Url', key: 'url' },
    { label: 'User', key: 'user' },
    { label: 'Cloud', key: 'cloud' },
    { label: 'Type', key: 'type' },
    { label: 'Environment', key: 'environment' },
];

const AUTH_TEXT_KEYS = ['kind', 'name', 'friendlyName', 'url', 'user', 'cloud', 'type', 'environment'] as const;

export function parseAuthProfiles(output: string): AuthProfileInfo[] {
    const lines = output.split(/\r?\n/);
    const header = lines.find((line) => /^\s*Index\s+Active\b/.test(line));
    const columns = header ? parseHeader(header, AUTH_HEADER_COLUMNS) : [];
    const result: AuthProfileInfo[] = [];

    for (const line of lines) {
        const row = ROW_REGEX.exec(line);
        if (!row) {
            continue;
        }

        const profile: AuthProfileInfo = {
            index: Number(row[1]),
            active: /^\*/.test(row[2].trim()),
        };

        if (columns.length > 0) {
            const cells = sliceRow(line, columns);
            for (const key of AUTH_TEXT_KEYS) {
                if (cells[key]) {
                    profile[key] = cells[key];
                }
            }
        } else {
            // No header found: keep the rest of the row as a description.
            const rest = row[2].replace(/^\*\s*/, '').trim();
            if (rest) {
                profile.friendlyName = rest.replace(/\s{2,}/g, ' · ');
            }
        }

        result.push(profile);
    }

    return result;
}

/**
 * Environment host from a `.portalconfig` manifest file name, which pac writes
 * per environment a site folder was synced with:
 * `org123.crm4.dynamics.com-manifest.yml` -> `org123.crm4.dynamics.com`.
 * The environment-independent `manifest.yml` returns undefined.
 */
export function manifestHost(fileName: string): string | undefined {
    const match = /^(.+)-manifest\.yml$/i.exec(fileName);
    return match ? match[1].toLowerCase() : undefined;
}

/** Host of an environment URL ("https://org.crm.dynamics.com/" -> "org.crm.dynamics.com"); undefined for IDs or names. */
export function environmentHost(value: string | undefined): string | undefined {
    if (!value) {
        return undefined;
    }
    try {
        const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
        return url.hostname.includes('.') ? url.hostname.toLowerCase() : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Folder name pac creates for a site inside --path (observed: "EcoFlux" ->
 * "ecoflux", "Sample React Portal" -> "sample-react-portal",
 * "CLI Portal - site-8xhnc" -> "cli-portal---site-8xhnc"). Best effort: used
 * only to warn that a download may not land in the folder the user has open.
 * Undefined for names with characters beyond letters, digits, spaces and
 * hyphens, where pac's rule hasn't been observed.
 */
export function pacSiteFolderName(siteName: string): string | undefined {
    const name = siteName.trim();
    return /^[A-Za-z0-9 -]+$/.test(name) ? name.toLowerCase().replace(/ /g, '-') : undefined;
}
