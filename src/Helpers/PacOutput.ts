/**
 * Interprets the output of a finished pac command. Pure functions (no VS Code
 * dependency) so they can be unit tested.
 */

import type { ModelVersion } from './Commands';
import { parseModelVersion } from './PacParser';

const ANSI_REGEX = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g;

export function stripAnsi(text: string): string {
    return text.replace(ANSI_REGEX, '');
}

export type PacOutcome =
    | { kind: 'success' }
    | { kind: 'wrongModel'; modelVersion: ModelVersion; message: string }
    | { kind: 'noAuth'; message: string }
    | { kind: 'failed'; message: string };

/** e.g. "...exists in the Enhanced Data Model. Pass the '-mv Enhanced' parameter and retry." */
const WRONG_MODEL_REGEXES = [
    /pass the '?(?:-mv|--modelVersion)\s+(enhanced|standard|1|2)'?\s+parameter/i,
    /exists in the (enhanced|standard) data model/i,
];

const NO_AUTH_REGEX =
    /no (?:auth(?:entication)? )?profiles? (?:were |was )?found|no active auth(?:entication)? profile|run 'pac auth create'|please create an auth(?:entication)? profile/i;

/** Last line that starts with "Error:", or the last non-empty line. */
export function errorMessage(output: string): string {
    const lines = output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
    const errors = lines.filter((line) => /^error\b/i.test(line));
    const line = errors[errors.length - 1] ?? lines[lines.length - 1] ?? 'The command failed.';
    return line.replace(/^error:?\s*/i, '');
}

export function analyzePacOutput(output: string, exitCode: number | undefined): PacOutcome {
    // pac exits with 1 on errors, so a 0 exit code is trusted even if a line
    // happens to start with "Error". The text check is only for unknown exit codes.
    if (exitCode === 0) {
        return { kind: 'success' };
    }
    if (exitCode === undefined && !/^\s*error\b/im.test(output)) {
        return { kind: 'success' };
    }

    const message = errorMessage(output);

    for (const regex of WRONG_MODEL_REGEXES) {
        const match = regex.exec(output);
        const modelVersion = parseModelVersion(match?.[1]);
        if (modelVersion) {
            return { kind: 'wrongModel', modelVersion, message };
        }
    }

    if (NO_AUTH_REGEX.test(output)) {
        return { kind: 'noAuth', message };
    }

    return { kind: 'failed', message };
}

export interface AuthWhoInfo {
    environmentId?: string;
    environmentName?: string;
    environmentUrl?: string;
    environmentType?: string;
    user?: string;
}

/** Parses the "Key: Value" lines printed by `pac auth who`. */
export function parseAuthWho(output: string): AuthWhoInfo {
    const values = new Map<string, string>();
    for (const line of output.split(/\r?\n/)) {
        const match = /^\s*([^:]+?):\s+(.+?)\s*$/.exec(line);
        if (match) {
            values.set(match[1].trim().toLowerCase(), match[2]);
        }
    }

    const first = (...keys: string[]): string | undefined => {
        for (const key of keys) {
            const value = values.get(key);
            if (value) {
                return value;
            }
        }
        return undefined;
    };

    return {
        environmentId: first('environment id')?.toLowerCase(),
        environmentName: first('organization friendly name', 'environment', 'environment name'),
        environmentUrl: first('environment url', 'organization url', 'url'),
        environmentType: first('environment type'),
        user: first('user'),
    };
}
