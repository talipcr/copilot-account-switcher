import * as vscode from 'vscode';
import {
  COPILOT_SCOPES,
  GITHUB_AUTH_PROVIDER_ID,
  PREFERRED_ACCOUNT_STATE_KEY,
  SwitchResult,
} from './types';

/** Canonical Copilot extension IDs, used as a fallback if none are installed. */
const DEFAULT_COPILOT_EXTENSION_IDS = ['GitHub.copilot', 'GitHub.copilot-chat'] as const;

/** Regex used to discover any locally-installed Copilot-family extension. */
const COPILOT_EXTENSION_ID_RE = /^github\.copilot(?:[-.].+)?$/i;

/**
 * Extra scope sets pre-warmed before writing the Copilot preference.
 *
 * VS Code's `doGetSession` only returns the preferred account if a session
 * exists for the requested scope set; otherwise it silently falls back to
 * the first valid session (typically the previous account). Pre-warming
 * these scope sets makes sure Copilot's probe — whatever scopes it uses —
 * resolves to the chosen account.
 */
const PREWARM_SCOPE_SETS: ReadonlyArray<readonly string[]> = [
  [...COPILOT_SCOPES],
  [],
  ['read:user'],
];

/**
 * Manages GitHub authentication sessions for GitHub Copilot.
 *
 * Wraps `vscode.authentication` to list connected accounts, persist a
 * per-workspace preferred account, and drive VS Code's targeted
 * "Manage Extension Account Preferences" QuickPick — the only supported
 * mechanism that actually changes which account Copilot uses.
 */
export class AccountManager {
  private readonly _context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this._context = context;
  }

  // ─── Public API ─────────────────────────────────────────────────────────────

  /**
   * Returns all GitHub accounts currently connected to VS Code.
   */
  async getGitHubAccounts(): Promise<vscode.AuthenticationSessionAccountInformation[]> {
    try {
      const accounts = await vscode.authentication.getAccounts(GITHUB_AUTH_PROVIDER_ID);
      return [...accounts];
    } catch (err) {
      vscode.window.showErrorMessage(
        `Failed to retrieve GitHub accounts: ${this._formatError(err)}`
      );
      return [];
    }
  }

  /**
   * Returns the account previously chosen as the preferred Copilot account
   * for this workspace, **iff** that account is still connected to VS Code.
   *
   * Replaces the older `getActiveCopilotAccount` silent-probe flow. That
   * approach read OUR own session and presented it as "Copilot's active
   * account", which was misleading: VS Code stores account preferences per
   * extension ID, so an extension cannot observe Copilot's runtime choice.
   * The status bar now reflects the user's *preference* — the only value
   * we can honestly know.
   */
  async getPreferredAccount(): Promise<
    vscode.AuthenticationSessionAccountInformation | undefined
  > {
    const preferredId = this.getPreferredAccountId();
    if (!preferredId) {
      return undefined;
    }
    const accounts = await this.getGitHubAccounts();
    return accounts.find((a) => a.id === preferredId);
  }

  /**
   * Returns the preferred Copilot account ID saved for this workspace, or
   * `undefined` if no preference has been stored yet.
   */
  getPreferredAccountId(): string | undefined {
    return this._context.workspaceState.get<string>(PREFERRED_ACCOUNT_STATE_KEY);
  }

  /**
   * Subscribes to GitHub authentication session changes.
   * Returns a `vscode.Disposable` that stops the subscription when disposed.
   */
  onSessionsChanged(callback: () => void): vscode.Disposable {
    return vscode.authentication.onDidChangeSessions((e) => {
      if (e.provider.id === GITHUB_AUTH_PROVIDER_ID) {
        callback();
      }
    });
  }

  // ─── Account lifecycle ─────────────────────────────────────────────────────

  /**
   * Validates (or creates) a Copilot-scoped session for the given account
   * and persists the account as the workspace preference.
   *
   * **Does NOT change Copilot's account preference**; callers must follow
   * up with {@link applyCopilotPreference}.
   */
  async ensureSessionForAccount(
    account: vscode.AuthenticationSessionAccountInformation
  ): Promise<SwitchResult> {
    try {
      const existing = await vscode.authentication.getSession(
        GITHUB_AUTH_PROVIDER_ID,
        [...COPILOT_SCOPES],
        { account, silent: true }
      );

      const session =
        existing ??
        (await vscode.authentication.getSession(
          GITHUB_AUTH_PROVIDER_ID,
          [...COPILOT_SCOPES],
          { account, createIfNone: true }
        ));

      if (!session) {
        // `createIfNone` returned undefined → user dismissed the consent UI.
        return { success: false, reason: 'cancelled' };
      }

      await this._context.workspaceState.update(PREFERRED_ACCOUNT_STATE_KEY, account.id);
      return { success: true, session };
    } catch (err) {
      return this._isCancellation(err)
        ? { success: false, reason: 'cancelled' }
        : { success: false, reason: 'error', error: err };
    }
  }

  /**
   * Opens the GitHub OAuth flow to add a new account to VS Code.
   * Returns the new session, or `undefined` if the user cancelled.
   */
  async addNewAccount(): Promise<vscode.AuthenticationSession | undefined> {
    try {
      return await vscode.authentication.getSession(
        GITHUB_AUTH_PROVIDER_ID,
        [...COPILOT_SCOPES],
        { forceNewSession: true }
      );
    } catch (err) {
      if (!this._isCancellation(err)) {
        vscode.window.showErrorMessage(
          `Failed to add GitHub account: ${this._formatError(err)}`
        );
      }
      return undefined;
    }
  }

  // ─── Copilot preference application ────────────────────────────────────────

  /**
   * Returns the IDs of every Copilot-family extension currently installed,
   * with the canonical pair (`GitHub.copilot`, `GitHub.copilot-chat`) used
   * as a fallback if none are detected.
   *
   * Detection is case-insensitive and tolerates future suffixes
   * (e.g. `GitHub.copilot-labs`).
   */
  getCopilotExtensionIds(): readonly string[] {
    const installed = vscode.extensions.all
      .map((e) => e.id)
      .filter((id) => COPILOT_EXTENSION_ID_RE.test(id));

    return installed.length > 0 ? installed : DEFAULT_COPILOT_EXTENSION_IDS;
  }

  /**
   * Full account-switch workflow.
   *
   * Pipeline:
   *  1. Pre-warm sessions for the target account across every plausible
   *     scope set — guarantees VS Code's "match preferred account" branch
   *     resolves successfully later.
   *  2. Persist the chosen account ID in `workspaceState`.
   *  3. For each installed Copilot extension, open the targeted
   *     `_manageAccountPreferencesForExtension` QuickPick. The user picks
   *     the account once per extension; VS Code writes the preference into
   *     its own storage (which extension hosts cannot write directly).
   *  4. Optionally reload the window so Copilot picks up the new preference
   *     immediately.
   *
   * Returns `true` if the preference flow completed (regardless of reload),
   * `false` if pre-warming was cancelled by the user.
   */
  async applyCopilotPreference(
    account: vscode.AuthenticationSessionAccountInformation,
    options: { autoReload?: boolean } = {}
  ): Promise<boolean> {
    // 1. Pre-warm every plausible scope set.
    const warmed = await this._prewarmSessions(account);
    if (!warmed) {
      return false;
    }

    // 2. Persist the choice.
    await this._context.workspaceState.update(PREFERRED_ACCOUNT_STATE_KEY, account.id);

    // 3. Drive the targeted QuickPick(s).
    const extensionIds = this.getCopilotExtensionIds();
    const opened = await this._openPreferencePickers(extensionIds, account.label);

    // 4. Offer / perform the reload.
    if (options.autoReload !== false) {
      const message = opened
        ? `Selected @${account.label} for Copilot. Reload the window so Copilot picks up the new account?`
        : `Couldn't open the Account Preferences picker automatically. ` +
          `Open it manually, choose @${account.label}, then reload.`;

      const action = await vscode.window.showInformationMessage(
        message,
        'Reload window',
        'Later'
      );
      if (action === 'Reload window') {
        await vscode.commands.executeCommand('workbench.action.reloadWindow');
      }
    }
    return true;
  }

  /**
   * Opens VS Code's "Manage Extension Account Preferences" UI directly on
   * GitHub Copilot. Returns `true` if the targeted command succeeded,
   * `false` if a generic fallback was used.
   */
  async openCopilotAccountPreferences(): Promise<boolean> {
    const extId = this.getCopilotExtensionIds()[0] ?? 'GitHub.copilot';
    try {
      await vscode.commands.executeCommand(
        '_manageAccountPreferencesForExtension',
        extId,
        GITHUB_AUTH_PROVIDER_ID
      );
      return true;
    } catch {
      try {
        await vscode.commands.executeCommand('workbench.action.openAccountPreferences');
      } catch {
        // No-op — caller is responsible for any user-facing fallback message.
      }
      return false;
    }
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  /**
   * Pre-warms every {@link PREWARM_SCOPE_SETS} entry. The first scope set is
   * mandatory (`COPILOT_SCOPES`); cancelling its consent prompt aborts the
   * whole switch. Remaining scope sets are best-effort — failures are
   * swallowed because some accounts/tiers don't expose every scope.
   */
  private async _prewarmSessions(
    account: vscode.AuthenticationSessionAccountInformation
  ): Promise<boolean> {
    for (let i = 0; i < PREWARM_SCOPE_SETS.length; i++) {
      const scopes = PREWARM_SCOPE_SETS[i];
      try {
        const silent = await vscode.authentication.getSession(
          GITHUB_AUTH_PROVIDER_ID,
          [...scopes],
          { account, silent: true }
        );
        if (silent) {
          continue;
        }
        const created = await vscode.authentication.getSession(
          GITHUB_AUTH_PROVIDER_ID,
          [...scopes],
          { account, createIfNone: true }
        );
        if (!created && i === 0) {
          // User dismissed the consent dialog for the canonical scope set.
          return false;
        }
      } catch (err) {
        if (i === 0 && this._isCancellation(err)) {
          return false;
        }
        // Best-effort: scope unavailable for this account tier — skip.
      }
    }
    return true;
  }

  /**
   * Sequentially opens the targeted preferences QuickPick for each Copilot
   * extension ID. Skips IDs that the targeted command rejects (e.g. an
   * extension that isn't actually installed).
   *
   * Returns `true` if at least one picker opened successfully.
   */
  private async _openPreferencePickers(
    extensionIds: readonly string[],
    accountLabel: string
  ): Promise<boolean> {
    let openedAny = false;
    for (const id of extensionIds) {
      try {
        await vscode.commands.executeCommand(
          '_manageAccountPreferencesForExtension',
          id,
          GITHUB_AUTH_PROVIDER_ID
        );
        openedAny = true;
        // Surface a hint per picker — two pickers in a row can be disorienting.
        vscode.window.setStatusBarMessage(
          `$(github) Pick @${accountLabel} for ${id}`,
          5000
        );
      } catch {
        // Extension not installed or command unavailable — skip silently.
      }
    }
    return openedAny;
  }

  private _isCancellation(err: unknown): boolean {
    if (!(err instanceof Error)) {
      return false;
    }
    const m = err.message.toLowerCase();
    return (
      m.includes('cancelled') ||
      m.includes('canceled') ||
      m.includes('did not consent')
    );
  }

  private _formatError(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
  }
}
