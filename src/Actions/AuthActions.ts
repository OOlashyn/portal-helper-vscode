import * as vscode from 'vscode';
import { Commands } from '../Helpers/Commands';
import { inputText, pickAuthProfile } from '../Helpers/Pickers';
import { invalidateWebsiteCache } from '../Helpers/Pac';
import { PacRunner } from '../Helpers/PacRunner';
import { validateAuthProfileName } from '../Helpers/Validation';

export class AuthActions {
    constructor(private readonly runner: PacRunner) { }

    public async ListProfiles(): Promise<void> {
        await this.runner.run(Commands.AuthList(), { title: 'List auth profiles', notifySuccess: false });
    }

    public async WhoAmI(): Promise<void> {
        await this.runner.run(Commands.AuthWho(), { title: 'Show active auth profile', notifySuccess: false });
    }

    public async CreateProfile(): Promise<void> {
        const title = 'Create New Auth Profile';

        const environment = await inputText({
            title,
            prompt: 'Environment URL, ID, unique name or partial name (optional: empty uses the default environment)',
            placeHolder: 'https://yourorg.crm.dynamics.com',
            optional: true,
        });
        if (environment === undefined) {
            return;
        }

        const name = await inputText({
            title,
            prompt: 'Profile name, up to 30 characters (optional)',
            placeHolder: 'Contoso Dev',
            validateInput: validateAuthProfileName,
        });
        if (name === undefined) {
            return;
        }

        invalidateWebsiteCache();
        await this.runner.run(
            Commands.AuthCreate({ environment: environment || undefined, name: name || undefined }),
            { title: 'Create auth profile' }
        );
    }

    public async SwitchProfile(): Promise<void> {
        const profile = await pickAuthProfile('Switch Auth Profile');
        if (!profile) {
            return;
        }

        invalidateWebsiteCache();
        await this.runner.run(Commands.AuthSelect(profile.index), { title: `Switch to auth profile [${profile.index}]` });
    }

    public async DeleteProfile(): Promise<void> {
        const profile = await pickAuthProfile('Delete Auth Profile');
        if (!profile) {
            return;
        }

        const label = profile.name || profile.environment || profile.friendlyName || profile.url || `profile ${profile.index}`;
        const confirm = await vscode.window.showWarningMessage(
            `Delete auth profile [${profile.index}] ${label}?`,
            { modal: true },
            'Delete'
        );
        if (confirm !== 'Delete') {
            return;
        }

        invalidateWebsiteCache();
        await this.runner.run(Commands.AuthDelete(profile.index), { title: `Delete auth profile [${profile.index}]` });
    }
}
