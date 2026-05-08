import * as assert from 'assert';
import * as vscode from 'vscode';

/**
 * Smoke tests verifying that the extension activates and contributes every
 * command declared in `package.json`. We intentionally avoid exercising the
 * `vscode.authentication` flow because the test host has no signed-in user.
 */
suite('copilot-account-switcher extension', () => {
  const EXTENSION_ID = 'your-publisher-id.copilot-account-switcher';
  const EXPECTED_COMMANDS = [
    'copilotSwitcher.switchAccount',
    'copilotSwitcher.addAccount',
    'copilotSwitcher.showCurrentAccount',
    'copilotSwitcher.refreshAccounts',
    'copilotSwitcher.manageAccountPreferences',
    'copilotSwitcher.showAccountsPanel',
  ];

  suiteSetup(async () => {
    const ext = vscode.extensions.getExtension(EXTENSION_ID);
    assert.ok(ext, `Extension ${EXTENSION_ID} not found in test host`);
    if (!ext.isActive) {
      await ext.activate();
    }
  });

  test('extension is present and active', () => {
    const ext = vscode.extensions.getExtension(EXTENSION_ID);
    assert.ok(ext);
    assert.strictEqual(ext.isActive, true);
  });

  test('all declared commands are registered', async () => {
    const all = await vscode.commands.getCommands(true);
    for (const cmd of EXPECTED_COMMANDS) {
      assert.ok(all.includes(cmd), `Command not registered: ${cmd}`);
    }
  });
});
