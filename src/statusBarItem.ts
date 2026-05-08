import * as vscode from 'vscode';
import { COMMANDS } from './types';

/** Background color for the warning (no account) state. */
const WARNING_BG = new vscode.ThemeColor('statusBarItem.warningBackground');

/** Text color applied when a Copilot account is active (`#4d9de0` — blue). */
const ACTIVE_COLOR = '#4d9de0';

/**
 * Manages the VS Code status bar item that displays the active Copilot account.
 *
 * - **Active state:** `$(github) @<login>` in blue (`#4d9de0`).
 * - **Inactive state:** `$(github) Copilot: no account` with an orange warning
 *   background (`statusBarItem.warningBackground`).
 * - Clicking the item triggers {@link COMMANDS.SWITCH_ACCOUNT}.
 *
 * Implements `vscode.Disposable` so it can be pushed directly onto
 * `context.subscriptions`.
 */
export class CopilotStatusBarItem implements vscode.Disposable {
  private readonly _item: vscode.StatusBarItem;

  constructor() {
    this._item = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      /** Priority — appears to the left of most built-in items on the right. */
      100
    );
    this._item.command = COMMANDS.SWITCH_ACCOUNT;
    this._item.show();
    // Start in inactive state until the first `update()` call resolves.
    this._applyInactive();
  }

  // ─── Public API ──────────────────────────────────────────────────────────────

  /**
   * Refreshes the status bar item to reflect the current Copilot account.
   *
   * @param login - The GitHub login (username) of the active account, or
   *   `undefined` / empty string when no account is detected.
   */
  update(login: string | undefined): void {
    if (login) {
      this._applyActive(login);
    } else {
      this._applyInactive();
    }
  }

  /**
   * Disposes the underlying VS Code status bar item, removing it from the UI.
   */
  dispose(): void {
    this._item.dispose();
  }

  // ─── Private helpers ─────────────────────────────────────────────────────────

  private _applyActive(login: string): void {
    this._item.text = `$(github) @${login}`;
    this._item.color = ACTIVE_COLOR;
    this._item.backgroundColor = undefined;
    this._item.tooltip = new vscode.MarkdownString(
      `**GitHub Copilot** — preferred account \`@${login}\`\n\nClick to switch account`
    );
  }

  private _applyInactive(): void {
    this._item.text = '$(github) Copilot: no preferred account';
    this._item.color = undefined;
    this._item.backgroundColor = WARNING_BG;
    this._item.tooltip = new vscode.MarkdownString(
      '**GitHub Copilot** — no preferred account saved for this workspace\n\nClick to sign in or switch account'
    );
  }
}
