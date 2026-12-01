/**
 * Parsers for the tabular text printed by `pac pages list` and `pac auth list`.
 * Pure functions (no VS Code dependency) so they can be unit tested.
 */

import type { ModelVersion } from './Commands';

export interface WebsiteInfo {
    index: number;
    id: string;
    name: string;
    /** Extra columns printed after the name (e.g. URL or data model), joined. */
    details?: string;
    modelVersion?: ModelVersion;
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

function detectModelVersion(text: string): ModelVersion | undefined {
    if (/\benhanced\b/i.test(text)) {
        return '2';
    }
    if (/\bstandard\b/i.test(text)) {
        return '1';
    }
    return undefined;
}

export function parseWebsites(output: string): WebsiteInfo[] {
    const result: WebsiteInfo[] = [];

    for (const line of output.split(/\r?\n/)) {
        const row = ROW_REGEX.exec(line);
        if (!row) {
            continue;
        }
        const guid = GUID_REGEX.exec(row[2]);
        if (!guid) {
            continue;
        }

        const rest = row[2].slice(guid.index + guid[0].length).trim();
        // Columns are padded with two or more spaces; single spaces belong to the name.
        const [name, ...extra] = rest.split(/\s{2,}/).filter((part) => part.length > 0);
        const details = extra.join(' · ') || undefined;

        result.push({
            index: Number(row[1]),
            id: guid[0].toLowerCase(),
            name: name ?? '',
            details,
            modelVersion: details ? detectModelVersion(details) : undefined,
        });
    }

    return result;
}

interface Column {
    key: keyof AuthProfileInfo | 'ignored';
    start: number;
}

// Multi-word labels come first so their words are masked before single-word
// labels are searched. Older pac versions print "Friendly Name" and "Url";
// newer ones print "Environment", "Environment Url" and "ERP URL".
const AUTH_HEADER_COLUMNS: { label: string; key: keyof AuthProfileInfo | 'ignored' }[] = [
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

function parseAuthHeader(header: string): Column[] {
    const columns: Column[] = [];
    let masked = header;

    for (const { label, key } of AUTH_HEADER_COLUMNS) {
        const match = new RegExp(`(^|\\s)${label}(?=\\s|$)`).exec(masked);
        if (!match) {
            continue;
        }
        const start = match.index + match[1].length;
        columns.push({ key, start });
        // Blank out the match so "Name" doesn't hit inside "Friendly Name".
        masked = masked.slice(0, start) + ' '.repeat(label.length) + masked.slice(start + label.length);
    }

    return columns.sort((a, b) => a.start - b.start);
}

export function parseAuthProfiles(output: string): AuthProfileInfo[] {
    const lines = output.split(/\r?\n/);
    const header = lines.find((line) => /^\s*Index\s+Active\b/.test(line));
    const columns = header ? parseAuthHeader(header) : [];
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
            columns.forEach((column, i) => {
                if (column.key === 'index' || column.key === 'active' || column.key === 'ignored') {
                    return;
                }
                const end = i + 1 < columns.length ? columns[i + 1].start : undefined;
                const value = line.slice(column.start, end).trim();
                if (value) {
                    (profile as unknown as Record<string, string>)[column.key] = value;
                }
            });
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
