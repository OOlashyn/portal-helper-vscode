import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { AuthWhoInfo, parseAuthWho } from './PacOutput';
import { parseWebsites, WebsiteInfo } from './PacParser';
import { Settings } from './Settings';

const POWER_PLATFORM_TOOLS_ID = 'microsoft-isvexptools.powerplatform-vscode';

let globalStorageDir: string | undefined;

export function initPac(context: vscode.ExtensionContext): void {
    globalStorageDir = context.globalStorageUri.fsPath;
}

/**
 * Candidate executables, in order. The Power Platform Tools extension adds its
 * bundled pac to the integrated terminal PATH only, not to the extension host,
 * so also look for it in that extension's global storage.
 */
function pacCandidates(): string[] {
    const configured = Settings.pacPath();
    const candidates = [configured];

    if (configured === 'pac' && globalStorageDir) {
        const exe = process.platform === 'win32' ? 'pac.exe' : 'pac';
        const bundled = path.join(path.dirname(globalStorageDir), POWER_PLATFORM_TOOLS_ID, 'pac', 'tools', exe);
        if (fs.existsSync(bundled)) {
            candidates.push(bundled);
        }
    }

    return candidates;
}

interface ExecError extends Error {
    code?: string | number;
}

function execRaw(file: string, args: string[], verbatim = false): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile(
            file,
            args,
            {
                windowsHide: true,
                windowsVerbatimArguments: verbatim,
                timeout: 120_000,
                maxBuffer: 10 * 1024 * 1024,
            },
            (error, stdout, stderr) => {
                if (error) {
                    const failure: ExecError = new Error((stderr || stdout || error.message).trim());
                    failure.code = (error as ExecError).code;
                    reject(failure);
                } else {
                    resolve(stdout);
                }
            }
        );
    });
}

/**
 * Runs a pac `.cmd`/`.bat` shim (e.g. from an MSI install) through cmd.exe:
 * Node can't start those without a shell. Arguments are quoted; values that
 * cmd.exe would still interpret inside quotes are refused.
 */
function execThroughCmd(file: string, args: string[]): Promise<string> {
    for (const value of [file, ...args]) {
        if (/["%\r\n]/.test(value)) {
            return Promise.reject(new Error(`Can't pass ${value} to cmd.exe`));
        }
    }
    const line = [file, ...args].map((value) => `"${value}"`).join(' ');
    return execRaw(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${line}"`], true);
}

async function execPac(file: string, args: string[]): Promise<string> {
    // No shell first: pac.exe resolves from PATH on Windows, and arguments such
    // as the configured environment are passed through unsplit.
    try {
        return await execRaw(file, args);
    } catch (error) {
        const code = (error as ExecError).code;
        const isShim = /\.(cmd|bat)$/i.test(file);
        if (process.platform === 'win32' && (code === 'ENOENT' || code === 'EINVAL' || isShim)) {
            try {
                return await execThroughCmd(file, args);
            } catch (cmdError) {
                // cmd.exe reports a missing command as text; keep it a "not found" error.
                if (/is not recognized as an internal or external command/i.test((cmdError as Error).message)) {
                    (cmdError as ExecError).code = 'ENOENT';
                }
                throw cmdError;
            }
        }
        throw error;
    }
}

function isNotFound(error: unknown): boolean {
    const code = (error as ExecError)?.code;
    return code === 'ENOENT' || code === 'EINVAL';
}

/** Runs pac and returns stdout. */
export async function runPac(args: string[]): Promise<string> {
    let lastError: unknown;
    for (const candidate of pacCandidates()) {
        try {
            return await execPac(candidate, args);
        } catch (error) {
            lastError = error;
            // Only try the next candidate when this one doesn't exist; a real pac
            // error (no auth profile, network) would just repeat with another CLI.
            if (!isNotFound(error)) {
                break;
            }
        }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export async function runPacWithProgress(title: string, args: string[]): Promise<string> {
    return vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title, cancellable: false },
        () => runPac(args)
    );
}

/**
 * Websites from `pac pages list --verbose`, which includes each site's data
 * model. Not cached: the active auth profile can change at any time (also
 * outside the extension), and callers use this to make safety decisions.
 */
export async function listWebsites(environment?: string, progressTitle?: string): Promise<WebsiteInfo[]> {
    const args = ['pages', 'list', '--verbose'];
    if (environment) {
        args.push('--environment', environment);
    }
    const output = progressTitle ? await runPacWithProgress(progressTitle, args) : await runPac(args);
    return parseWebsites(output);
}

/** Active auth profile's environment, from `pac auth who`. */
export async function whoAmI(): Promise<AuthWhoInfo> {
    return parseAuthWho(await runPac(['auth', 'who']));
}
