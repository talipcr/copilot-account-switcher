import * as vscode from 'vscode';

// ─── Constants ────────────────────────────────────────────────────────────────

/** The authentication provider ID for GitHub. */
export const GITHUB_AUTH_PROVIDER_ID = 'github' as const;

/**
 * GitHub OAuth scopes required for a GitHub Copilot session.
 * Note: the `copilot` scope may not be available on all GitHub account tiers.
 */
export const COPILOT_SCOPES = ['read:user', 'user:email', 'copilot'] as const;

/** Workspace state key used to persist the preferred Copilot account per workspace. */
export const PREFERRED_ACCOUNT_STATE_KEY = 'preferredCopilotAccount' as const;

// ─── Command IDs ──────────────────────────────────────────────────────────────

/** All command identifiers registered by this extension. */
export const COMMANDS = {
  SWITCH_ACCOUNT: 'copilotSwitcher.switchAccount',
  ADD_ACCOUNT: 'copilotSwitcher.addAccount',
  SHOW_CURRENT_ACCOUNT: 'copilotSwitcher.showCurrentAccount',
  REFRESH_ACCOUNTS: 'copilotSwitcher.refreshAccounts',
  MANAGE_ACCOUNT_PREFERENCES: 'copilotSwitcher.manageAccountPreferences',
  SHOW_ACCOUNTS_PANEL: 'copilotSwitcher.showAccountsPanel',
} as const;

// ─── Interfaces & Types ───────────────────────────────────────────────────────

/**
 * A QuickPick item representing either a connected GitHub account or an
 * "add account" action entry at the bottom of the list.
 */
export interface AccountQuickPickItem extends vscode.QuickPickItem {
  /** The underlying account information. `undefined` for action entries. */
  readonly account?: vscode.AuthenticationSessionAccountInformation;
  /** When `true`, selecting this item triggers the "add account" flow. */
  readonly isAddAction?: boolean;
}

/**
 * Discriminated union representing the outcome of a
 * {@link AccountManager.switchToCopilotAccount} call.
 */
export type SwitchResult =
  | { readonly success: true; readonly session: vscode.AuthenticationSession }
  | {
      readonly success: false;
      readonly reason: 'cancelled' | 'error';
      readonly error?: unknown;
    };
