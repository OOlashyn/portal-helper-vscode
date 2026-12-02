import * as vscode from 'vscode';
import type { ModelVersion } from './Commands';
import { DataModelService, modelLabel } from './DataModel';
import { analyzePacOutput, PacOutcome } from './PacOutput';
import { Terminal } from './Terminal';

export interface RunOptions {
    /** Short description for progress and notifications, e.g. 'Upload "Contoso"'. */
    title: string;
    /** Show a notification when the command succeeds (default true). */
    notifySuccess?: boolean;
    websiteId?: string;
    siteName?: string;
    /** Rebuilds the command with another data model version; enables "Retry" on a wrong data model error. */
    withModelVersion?: (version: ModelVersion) => string;
    /** Clean-up before a retry, e.g. files the failed attempt left behind. */
    beforeRetry?: () => Promise<void>;
}

/**
 * Runs pac commands in the helper terminal and reacts to the result: reports
 * success or failure, fixes the saved data model when pac reports the other
 * one, and offers the auth commands when no profile is set up.
 */
export class PacRunner {
    constructor(private readonly dataModel: DataModelService) { }

    public async run(command: string, options: RunOptions): Promise<PacOutcome | undefined> {
        const started = Date.now();
        const result = await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Window, title: `Power Pages Helper: ${options.title}` },
            () => Terminal.Execute(command)
        );

        // No shell integration: the command was typed into the terminal and its result is unknown.
        if (!result) {
            return undefined;
        }

        const outcome = analyzePacOutput(result.output, result.exitCode);
        const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));

        switch (outcome.kind) {
            case 'success':
                if (options.notifySuccess !== false) {
                    vscode.window.showInformationMessage(`Power Pages Helper: ${options.title} finished in ${seconds}s.`);
                }
                break;

            case 'wrongModel':
                return (await this.handleWrongModel(outcome.modelVersion, options)) ?? outcome;

            case 'noAuth':
                void this.offerActions(`${options.title} failed: ${outcome.message}`, {
                    'Create Auth Profile': 'portal-helper-vscode.createProfile',
                    'Switch Auth Profile': 'portal-helper-vscode.switchProfile',
                });
                break;

            case 'failed':
                void vscode.window
                    .showErrorMessage(`Power Pages Helper: ${options.title} failed: ${outcome.message}`, 'Show Terminal')
                    .then((choice) => {
                        if (choice) {
                            Terminal.Show();
                        }
                    });
                break;
        }

        return outcome;
    }

    private async handleWrongModel(version: ModelVersion, options: RunOptions): Promise<PacOutcome | undefined> {
        if (options.websiteId) {
            await this.dataModel.remember(options.websiteId, version);
        }

        const site = options.siteName ?? 'This site';
        const message =
            `Power Pages Helper: ${site} uses the ${modelLabel(version)} Data Model.` +
            (options.websiteId ? ` Saved --modelVersion ${version} for this site.` : '');

        if (!options.withModelVersion) {
            vscode.window.showWarningMessage(message);
            return undefined;
        }

        const choice = await vscode.window.showWarningMessage(message, `Retry with --modelVersion ${version}`);
        if (!choice) {
            return undefined;
        }
        await options.beforeRetry?.();
        // Retry once; don't offer another retry if pac still disagrees.
        return this.run(options.withModelVersion(version), { ...options, withModelVersion: undefined });
    }

    private async offerActions(message: string, actions: Record<string, string>): Promise<void> {
        const choice = await vscode.window.showErrorMessage(`Power Pages Helper: ${message}`, ...Object.keys(actions));
        if (choice) {
            await vscode.commands.executeCommand(actions[choice]);
        }
    }
}
