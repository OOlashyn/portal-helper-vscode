import * as vscode from 'vscode';

const TERMINAL_NAME = 'Power Pages Helper';

export class Terminal {
    private static terminal: vscode.Terminal | undefined;

    /** Forget the terminal when the user closes it, so the next command opens a new one. */
    public static register(context: vscode.ExtensionContext): void {
        context.subscriptions.push(
            vscode.window.onDidCloseTerminal((closed) => {
                if (closed === Terminal.terminal) {
                    Terminal.terminal = undefined;
                }
            })
        );
    }

    public static RunCommand(command: string): void {
        if (!Terminal.terminal || Terminal.terminal.exitStatus !== undefined) {
            Terminal.terminal = vscode.window.createTerminal({ name: TERMINAL_NAME });
        }

        Terminal.terminal.show(false);
        Terminal.terminal.sendText(command, true);
    }
}
