import * as assert from 'assert';
import {
    isGuid,
    normalizeEntityList,
    validateAuthProfileName,
    validateDeploymentProfileName,
    validateProfileIndex,
    validateTerminalArg,
} from '../Helpers/Validation';

describe('Validation', () => {
    it('recognises GUIDs', () => {
        assert.ok(isGuid('f88b70cc-580b-4f1a-87c3-41debefeb902'));
        assert.ok(isGuid(' F88B70CC-580B-4F1A-87C3-41DEBEFEB902 '));
        assert.ok(!isGuid('c'));
        assert.ok(!isGuid('f88b70cc580b4f1a87c341debefeb902'));
    });

    it('rejects characters that break terminal quoting', () => {
        assert.strictEqual(validateTerminalArg('C:\\My Sites\\site (1)'), undefined);
        for (const bad of ['a"b', 'a`b', '$env:PATH', 'a\nb']) {
            assert.ok(validateTerminalArg(bad), bad);
        }
    });

    it('validates profile inputs', () => {
        assert.strictEqual(validateProfileIndex('2'), undefined);
        assert.ok(validateProfileIndex('0'));
        assert.ok(validateProfileIndex('x'));
        assert.strictEqual(validateAuthProfileName(''), undefined);
        assert.ok(validateAuthProfileName('x'.repeat(31)));
        assert.strictEqual(validateDeploymentProfileName('dev-01'), undefined);
        assert.ok(validateDeploymentProfileName('dev/01'));
    });

    it('normalizes entity lists', () => {
        assert.strictEqual(normalizeEntityList(' adx_webpage, ,adx_webfile ,'), 'adx_webpage,adx_webfile');
        assert.strictEqual(normalizeEntityList(undefined), '');
    });
});
