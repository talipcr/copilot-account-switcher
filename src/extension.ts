import * as vscode from 'vscode';
import { AccountManager } from './accountManager';
import { CopilotStatusBarItem } from './statusBarItem';
import { registerCommands } from './commands';

/**
 * Extension activation entry point.
 *
 * Sets up the AccountManager, StatusBarItem, commands, and session watcher,
 * then initialises the status bar from the persisted preference.
 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const accountManager = new AccountManager(context);
  const statusBar = new CopilotStatusBarItem();

  const commandDisposables = registerCommands(accountManager, statusBar, context);

  // Refresh the status bar whenever GitHub sessions change (e.g. the
  // preferred account is signed out elsewhere).
  const sessionWatcher = accountManager.onSessionsChanged(async () => {
    const preferred = await accountManager.getPreferredAccount();
    statusBar.update(preferred?.label);
  });

  context.subscriptions.push(statusBar, sessionWatcher, ...commandDisposables);

  const preferred = await accountManager.getPreferredAccount();
  statusBar.update(preferred?.label);
}

/**
 * Extension deactivation entry point.
 *
 * All resources are disposed via `context.subscriptions`; nothing extra needed.
 */
export function deactivate(): void {
  // Intentionally empty — VS Code disposes context.subscriptions automatically.
}
