import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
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

function execPac(file: string, args: string[]): Promise<string> {
    // No shell: pac is a native executable (pac.exe resolves from PATH on Windows),
    // and arguments such as the configured environment are passed through unsplit.
    return new Promise((resolve, reject) => {
        execFile(
            file,
            args,
            { windowsHide: true, timeout: 120_000, maxBuffer: 10 * 1024 * 1024 },
            (error, stdout, stderr) => {
                if (error) {
                    reject(new Error((stderr || stdout || error.message).trim()));
                } else {
                    resolve(stdout);
                }
            }
        );
    });
}

/** Runs pac (without a shell) and returns stdout. */
export async function runPac(args: string[]): Promise<string> {
    let lastError: unknown;
    for (const candidate of pacCandidates()) {
        try {
            return await execPac(candidate, args);
        } catch (error) {
            lastError = error;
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

/** Websites from `pac pages list --verbose`, which includes each site's data model. */
export async function listWebsites(environment?: string, progressTitle?: string): Promise<WebsiteInfo[]> {
    const args = ['pages', 'list', '--verbose'];
    if (environment) {
        args.push('--environment', environment);
    }
    const output = progressTitle ? await runPacWithProgress(progressTitle, args) : await runPac(args);
    return parseWebsites(output);
}
