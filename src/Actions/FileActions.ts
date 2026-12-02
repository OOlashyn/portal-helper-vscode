import * as vscode from 'vscode';
import { inputText, pickPortalSite } from '../Helpers/Pickers';
import { validateDeploymentProfileName } from '../Helpers/Validation';
import { baseName, exists } from '../Helpers/Workspace';

const CUSTOM_CODE_SOURCE = /\.(webpage|basicform|advancedformstep)\.yml$/i;

function deploymentProfileTemplate(name: string): string {
    return [
        `# Deployment profile "${name}"`,
        `# Used by: pac pages upload --path <site> --deploymentProfile ${name}`,
        '# Values in this file replace the matching values in the site files during upload.',
        '# https://learn.microsoft.com/power-pages/configure/power-platform-cli#use-deployment-profile',
        '',
    ].join('\n');
}

async function createAndOpen(uri: vscode.Uri, content = ''): Promise<void> {
    if (!(await exists(uri))) {
        await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(content));
    }
    await vscode.window.showTextDocument(uri);
}

export class FileActions {
    public async CreateCustomCode(selectedUri: vscode.Uri | undefined, kind: 'js' | 'css'): Promise<void> {
        const source = selectedUri ?? vscode.window.activeTextEditor?.document.uri;
        if (!source) {
            return;
        }

        const fileName = baseName(source);
        if (!CUSTOM_CODE_SOURCE.test(fileName)) {
            vscode.window.showErrorMessage(
                'Power Pages Helper: Select a .webpage.yml, .basicform.yml or .advancedformstep.yml file'
            );
            return;
        }

        const stem = fileName.slice(0, -'.yml'.length);
        const target = vscode.Uri.joinPath(
            source,
            '..',
            kind === 'css' ? `${stem}.custom_css.css` : `${stem}.custom_javascript.js`
        );

        await createAndOpen(target);
    }

    public async CreateDeploymentProfile(): Promise<void> {
        const title = 'Create Deployment Profile';

        const site = await pickPortalSite({ title, autoSelectSingle: true, allowBrowse: true });
        if (!site) {
            return;
        }

        const name = await inputText({
            title,
            prompt: 'Profile name',
            placeHolder: 'dev | test | prod',
            validateInput: validateDeploymentProfileName,
        });
        if (!name) {
            return;
        }

        const folder = vscode.Uri.joinPath(site.root, 'deployment-profiles');
        await vscode.workspace.fs.createDirectory(folder);
        await createAndOpen(vscode.Uri.joinPath(folder, `${name}.deployment.yml`), deploymentProfileTemplate(name));
    }
}
