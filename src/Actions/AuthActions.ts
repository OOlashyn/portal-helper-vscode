import * as vscode from 'vscode';
import { Commands } from '../Helpers/Commands';
import { inputText, pickAuthProfile } from '../Helpers/Pickers';
import { Terminal } from '../Helpers/Terminal';
import { validateAuthProfileName } from '../Helpers/Validation';

export class AuthActions {
    public ListProfiles(): void {
        Terminal.RunCommand(Commands.AuthList());
    }

    public WhoAmI(): void {
        Terminal.RunCommand(Commands.AuthWho());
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

        Terminal.RunCommand(
            Commands.AuthCreate({ environment: environment || undefined, name: name || undefined })
        );
    }

    public async SwitchProfile(): Promise<void> {
        const profile = await pickAuthProfile('Switch Auth Profile');
        if (!profile) {
            return;
        }

        Terminal.RunCommand(Commands.AuthSelect(profile.index));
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

        Terminal.RunCommand(Commands.AuthDelete(profile.index));
    }
}
