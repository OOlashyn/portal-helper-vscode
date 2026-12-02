import * as assert from 'assert';
import { analyzePacOutput, errorMessage, parseAuthWho, stripAnsi } from '../Helpers/PacOutput';

describe('analyzePacOutput', () => {
    it('treats exit code 0 without errors as success', () => {
        assert.deepStrictEqual(
            analyzePacOutput('Power Pages website download succeeded in 5.7 secs.\n', 0),
            { kind: 'success' }
        );
    });

    it('treats an unknown exit code without errors as success', () => {
        assert.deepStrictEqual(analyzePacOutput('Done\n', undefined), { kind: 'success' });
    });

    it('detects a wrong data model and the version pac asks for', () => {
        const output =
            "\nError: The website record 23903e0d-8ffe-ed11-8f6d-000d3ab37fd0 was not found in the Standard Data Model " +
            "but exists in the Enhanced Data Model. Pass the '-mv Enhanced' parameter and retry.\n";
        const outcome = analyzePacOutput(output, 1);
        assert.strictEqual(outcome.kind, 'wrongModel');
        assert.strictEqual(outcome.kind === 'wrongModel' && outcome.modelVersion, '2');
    });

    it('detects the reverse case (Standard)', () => {
        const output =
            "Error: The website record x was not found in the Enhanced Data Model but exists in the Standard Data Model. Pass the '-mv Standard' parameter and retry.";
        const outcome = analyzePacOutput(output, 1);
        assert.strictEqual(outcome.kind === 'wrongModel' && outcome.modelVersion, '1');
    });

    it('detects a missing auth profile', () => {
        const outcome = analyzePacOutput(
            "Error: No profiles were found on this computer. Please run 'pac auth create' to create one.",
            1
        );
        assert.strictEqual(outcome.kind, 'noAuth');
    });

    it('reports other failures with the error line', () => {
        const output =
            '\nError: The upload path provided doesn\'t contain Power Pages website data, please provide the path of the directory which contains website.yml\n';
        assert.deepStrictEqual(analyzePacOutput(output, 1), {
            kind: 'failed',
            message:
                "The upload path provided doesn't contain Power Pages website data, please provide the path of the directory which contains website.yml",
        });
    });

    it('trusts exit code 0 even when a line starts with "Error"', () => {
        assert.strictEqual(analyzePacOutput('Error page template unchanged\nUpload succeeded', 0).kind, 'success');
    });

    it('uses error lines when the exit code is unknown', () => {
        assert.strictEqual(analyzePacOutput('Error: something broke', undefined).kind, 'failed');
    });
});

describe('errorMessage', () => {
    it('falls back to the last non-empty line', () => {
        assert.strictEqual(errorMessage('first\nlast line\n\n'), 'last line');
        assert.strictEqual(errorMessage(''), 'The command failed.');
    });
});

describe('parseAuthWho', () => {
    it('reads the environment from pac auth who', () => {
        const output = [
            'Connected as user@contoso.example.com',
            '',
            'Type:                       User',
            'User:                       user@contoso.example.com',
            'Token Expires:              12/1/2026 5:06:43 AM +00:00',
            'Environment Id:             7CF27144-3151-4E0D-9CBE-1FA930356AA7',
            'Environment Type:           Production',
            'Organization Friendly Name: Contoso Prod',
        ].join('\r\n');

        assert.deepStrictEqual(parseAuthWho(output), {
            environmentId: '7cf27144-3151-4e0d-9cbe-1fa930356aa7',
            environmentName: 'Contoso Prod',
            environmentUrl: undefined,
            environmentType: 'Production',
            user: 'user@contoso.example.com',
        });
    });
});

describe('stripAnsi', () => {
    it('removes colour codes and shell integration sequences', () => {
        assert.strictEqual(stripAnsi('\x1b[31mError:\x1b[0m bad\x1b]633;D;1\x07'), 'Error: bad');
    });
});
