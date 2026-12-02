import * as vscode from 'vscode';
import { stripAnsi } from './PacOutput';

const TERMINAL_NAME = 'Power Pages Helper';
const SHELL_INTEGRATION_TIMEOUT_MS = 4000;

export interface TerminalResult {
    /** Undefined when the shell didn't report it. */
    exitCode: number | undefined;
    /** Command output with ANSI escape sequences removed. */
    output: string;
}

export class Terminal {
    private static terminal: vscode.Terminal | undefined;
    private static busy = new Set<vscode.Terminal>();
    /** Terminals whose shell never activated shell integration (e.g. cmd.exe): don't wait again. */
    private static withoutIntegration = new WeakSet<vscode.Terminal>();
    /**
     * Terminals a command was typed into without shell integration. There's no
     * way to tell when that command ends, so the next command gets a fresh
     * terminal instead of being typed into a possibly still running pac.
     */
    private static sentWithoutIntegration = new WeakSet<vscode.Terminal>();

    /** Forget the terminal when the user closes it, so the next command opens a new one. */
    public static register(context: vscode.ExtensionContext): void {
        context.subscriptions.push(
            vscode.window.onDidCloseTerminal((closed) => {
                Terminal.busy.delete(closed);
                if (closed === Terminal.terminal) {
                    Terminal.terminal = undefined;
                }
            })
        );
    }

    /** Reuses the helper terminal, or opens a new one when it's closed or still running a command. */
    private static acquire(): vscode.Terminal {
        const current = Terminal.terminal;
        if (
            !current ||
            current.exitStatus !== undefined ||
            Terminal.busy.has(current) ||
            Terminal.sentWithoutIntegration.has(current)
        ) {
            Terminal.terminal = vscode.window.createTerminal({ name: TERMINAL_NAME });
        }
        return Terminal.terminal!;
    }

    private static waitForShellIntegration(
        terminal: vscode.Terminal
    ): Promise<vscode.TerminalShellIntegration | undefined> {
        if (terminal.shellIntegration) {
            return Promise.resolve(terminal.shellIntegration);
        }
        if (Terminal.withoutIntegration.has(terminal)) {
            return Promise.resolve(undefined);
        }

        return new Promise((resolve) => {
            const timer = setTimeout(() => {
                listener.dispose();
                Terminal.withoutIntegration.add(terminal);
                resolve(undefined);
            }, SHELL_INTEGRATION_TIMEOUT_MS);
            const listener = vscode.window.onDidChangeTerminalShellIntegration((event) => {
                if (event.terminal === terminal) {
                    clearTimeout(timer);
                    listener.dispose();
                    resolve(event.shellIntegration);
                }
            });
        });
    }

    public static Show(): void {
        (Terminal.terminal ?? Terminal.acquire()).show(false);
    }

    /**
     * Runs the command in the helper terminal and waits for it to finish.
     * Resolves to undefined when the shell has no VS Code shell integration:
     * the command is then sent as plain text and its result isn't known.
     */
    public static async Execute(command: string): Promise<TerminalResult | undefined> {
        const terminal = Terminal.acquire();
        terminal.show(false);

        const shellIntegration = await Terminal.waitForShellIntegration(terminal);
        if (!shellIntegration) {
            terminal.sendText(command, true);
            Terminal.sentWithoutIntegration.add(terminal);
            return undefined;
        }

        Terminal.busy.add(terminal);
        try {
            let execution: vscode.TerminalShellExecution | undefined;
            let resolveEnd: (code: number | undefined) => void = () => undefined;
            const ended = new Promise<number | undefined>((resolve) => (resolveEnd = resolve));
            const endListener = vscode.window.onDidEndTerminalShellExecution((event) => {
                if (event.execution === execution) {
                    resolveEnd(event.exitCode);
                }
            });

            try {
                execution = shellIntegration.executeCommand(command);
                let output = '';
                for await (const data of execution.read()) {
                    output += data;
                }
                const exitCode = await Promise.race([
                    ended,
                    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 5000)),
                ]);
                return { exitCode, output: stripAnsi(output) };
            } finally {
                endListener.dispose();
            }
        } finally {
            Terminal.busy.delete(terminal);
        }
    }
}
