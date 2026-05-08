import * as vscode from 'vscode';
import { AccountManager } from './accountManager';
import { CopilotStatusBarItem } from './statusBarItem';
import { AccountsPanel } from './accountsPanel';
import { AccountQuickPickItem, COMMANDS } from './types';

/**
 * Registers all extension commands and returns their disposables.
 */
export function registerCommands(
  accountManager: AccountManager,
  statusBar: CopilotStatusBarItem,
  context: vscode.ExtensionContext
): vscode.Disposable[] {
  return [
    vscode.commands.registerCommand(COMMANDS.SWITCH_ACCOUNT, () =>
      cmdSwitchAccount(accountManager, statusBar)
    ),
    vscode.commands.registerCommand(COMMANDS.ADD_ACCOUNT, () =>
      cmdAddAccount(accountManager, statusBar)
    ),
    vscode.commands.registerCommand(COMMANDS.SHOW_CURRENT_ACCOUNT, () =>
      cmdShowCurrentAccount(accountManager)
    ),
    vscode.commands.registerCommand(COMMANDS.REFRESH_ACCOUNTS, () =>
      cmdRefreshAccounts(accountManager, statusBar)
    ),
    vscode.commands.registerCommand(COMMANDS.MANAGE_ACCOUNT_PREFERENCES, () =>
      accountManager.openCopilotAccountPreferences()
    ),
    vscode.commands.registerCommand(COMMANDS.SHOW_ACCOUNTS_PANEL, () =>
      AccountsPanel.createOrShow(context, accountManager, statusBar)
    ),
  ];
}

// ─── Command implementations ──────────────────────────────────────────────────

/**
 * Opens a QuickPick listing all connected GitHub accounts and applies the
 * selected one as Copilot's preference.
 */
async function cmdSwitchAccount(
  accountManager: AccountManager,
  statusBar: CopilotStatusBarItem
): Promise<void> {
  const accounts = await accountManager.getGitHubAccounts();

  if (accounts.length === 0) {
    const action = await vscode.window.showInformationMessage(
      'No GitHub accounts are connected to VS Code.',
      'Sign in to GitHub'
    );
    if (action === 'Sign in to GitHub') {
      await cmdAddAccount(accountManager, statusBar);
    }
    return;
  }

  const preferredId = accountManager.getPreferredAccountId();

  const accountItems: AccountQuickPickItem[] = accounts.map((account) => {
    const isPreferred = preferredId === account.id;
    return {
      label: isPreferred ? `$(check) @${account.label}` : `$(account) @${account.label}`,
      description: isPreferred ? 'Preferred for this workspace' : account.id,
      detail: isPreferred ? undefined : 'Click to set as Copilot preference',
      account,
    };
  });

  const addItem: AccountQuickPickItem = {
    label: '$(add) Add another GitHub account…',
    description: 'Sign in with a new GitHub account',
    isAddAction: true,
  };

  const pick = await vscode.window.showQuickPick([...accountItems, addItem], {
    title: 'Switch GitHub Account for Copilot',
    placeHolder: 'Select an account to use with GitHub Copilot',
    matchOnDescription: true,
  });

  if (!pick) {
    return; // User dismissed the picker.
  }

  if (pick.isAddAction) {
    await cmdAddAccount(accountManager, statusBar);
    return;
  }

  if (!pick.account) {
    return;
  }

  await runFullSwitch(accountManager, statusBar, pick.account);
}

/**
 * Triggers the GitHub OAuth flow to add a new account, then runs the full
 * switch flow against it.
 */
async function cmdAddAccount(
  accountManager: AccountManager,
  statusBar: CopilotStatusBarItem
): Promise<void> {
  const session = await accountManager.addNewAccount();
  if (!session) {
    return; // User cancelled or an error was already shown.
  }
  await runFullSwitch(accountManager, statusBar, session.account);
}

/**
 * Reports the current preferred account and offers to open VS Code's
 * Manage Extension Account Preferences UI for confirmation / change.
 */
async function cmdShowCurrentAccount(accountManager: AccountManager): Promise<void> {
  const preferred = await accountManager.getPreferredAccount();

  if (preferred) {
    const action = await vscode.window.showInformationMessage(
      `Preferred Copilot account for this workspace: @${preferred.label}. ` +
        `Open "Manage Extension Account Preferences" to confirm what Copilot is actually using.`,
      'Open Account Preferences',
      'OK'
    );
    if (action === 'Open Account Preferences') {
      await accountManager.openCopilotAccountPreferences();
    }
  } else {
    const action = await vscode.window.showInformationMessage(
      'No preferred Copilot account is saved for this workspace.',
      'Switch Account'
    );
    if (action === 'Switch Account') {
      await vscode.commands.executeCommand(COMMANDS.SWITCH_ACCOUNT);
    }
  }
}

/**
 * Refreshes the status bar from the persisted preference.
 */
async function cmdRefreshAccounts(
  accountManager: AccountManager,
  statusBar: CopilotStatusBarItem
): Promise<void> {
  const preferred = await accountManager.getPreferredAccount();
  statusBar.update(preferred?.label);

  vscode.window.showInformationMessage(
    preferred
      ? `Preferred Copilot account: @${preferred.label}`
      : 'No preferred Copilot account is saved for this workspace.'
  );
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

/**
 * The single entry point for switching Copilot's account.
 *
 * 1. Validates / creates a session for the target account.
 * 2. Pre-warms the canonical scope sets and writes the preference for every
 *    installed Copilot-family extension via the targeted preferences picker.
 * 3. Updates the status bar and offers a window reload.
 */
export async function runFullSwitch(
  accountManager: AccountManager,
  statusBar: CopilotStatusBarItem,
  account: vscode.AuthenticationSessionAccountInformation
): Promise<void> {
  const ensured = await accountManager.ensureSessionForAccount(account);
  if (!ensured.success) {
    if (ensured.reason === 'error') {
      vscode.window.showErrorMessage(
        `Failed to switch account: ${
          ensured.error instanceof Error ? ensured.error.message : String(ensured.error)
        }`
      );
    }
    // 'cancelled' — silent: user dismissed the OAuth prompt.
    return;
  }

  statusBar.update(account.label);
  await accountManager.applyCopilotPreference(account, { autoReload: true });
}
