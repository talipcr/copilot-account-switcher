import * as vscode from 'vscode';
import { AccountManager } from './accountManager';
import { CopilotStatusBarItem } from './statusBarItem';
import { runFullSwitch } from './commands';

/**
 * Webview-based accounts panel showing every connected GitHub account with
 * its avatar (fetched from `https://github.com/<login>.png`) and a one-click
 * "Switch" button that runs the full account-switch workflow.
 *
 * Implements the singleton WebviewPanel pattern.
 */
export class AccountsPanel {
  public static readonly viewType = 'copilotSwitcher.accountsPanel';

  private static _current: AccountsPanel | undefined;

  private readonly _panel: vscode.WebviewPanel;
  private readonly _accountManager: AccountManager;
  private readonly _statusBar: CopilotStatusBarItem;
  private readonly _disposables: vscode.Disposable[] = [];

  /** Creates a new panel or reveals the existing one. */
  public static createOrShow(
    context: vscode.ExtensionContext,
    accountManager: AccountManager,
    statusBar: CopilotStatusBarItem
  ): void {
    const column = vscode.window.activeTextEditor?.viewColumn;

    if (AccountsPanel._current) {
      AccountsPanel._current._panel.reveal(column);
      void AccountsPanel._current._render();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      AccountsPanel.viewType,
      'GitHub Copilot Accounts',
      column ?? vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [context.extensionUri],
      }
    );

    AccountsPanel._current = new AccountsPanel(panel, accountManager, statusBar);
  }

  private constructor(
    panel: vscode.WebviewPanel,
    accountManager: AccountManager,
    statusBar: CopilotStatusBarItem
  ) {
    this._panel = panel;
    this._accountManager = accountManager;
    this._statusBar = statusBar;

    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    this._disposables.push(
      this._accountManager.onSessionsChanged(() => {
        void this._render();
      })
    );

    this._disposables.push(
      this._panel.webview.onDidReceiveMessage(async (message) => {
        await this._onMessage(message);
      })
    );

    void this._render();
  }

  /** Tears down the panel and all subscriptions. */
  public dispose(): void {
    AccountsPanel._current = undefined;
    this._panel.dispose();
    while (this._disposables.length) {
      const d = this._disposables.pop();
      d?.dispose();
    }
  }

  // ─── Messaging ──────────────────────────────────────────────────────────────

  private async _onMessage(message: { type: string; accountId?: string }): Promise<void> {
    switch (message.type) {
      case 'switch': {
        if (!message.accountId) {
          return;
        }
        const accounts = await this._accountManager.getGitHubAccounts();
        const target = accounts.find((a) => a.id === message.accountId);
        if (!target) {
          await vscode.window.showErrorMessage('Selected account is no longer available.');
          await this._render();
          return;
        }
        await runFullSwitch(this._accountManager, this._statusBar, target);
        await this._render();
        return;
      }
      case 'add': {
        await vscode.commands.executeCommand('copilotSwitcher.addAccount');
        await this._render();
        return;
      }
      case 'refresh': {
        await this._render();
        return;
      }
      default:
        return;
    }
  }

  // ─── Rendering ──────────────────────────────────────────────────────────────

  private async _render(): Promise<void> {
    const accounts = await this._accountManager.getGitHubAccounts();
    const preferredId = this._accountManager.getPreferredAccountId();
    this._panel.webview.html = this._html(accounts, preferredId);
  }

  private _html(
    accounts: readonly vscode.AuthenticationSessionAccountInformation[],
    preferredId: string | undefined
  ): string {
    const nonce = _nonce();
    const csp = [
      "default-src 'none'",
      "img-src https://github.com https://avatars.githubusercontent.com data:",
      "style-src 'unsafe-inline'",
      `script-src 'nonce-${nonce}'`,
    ].join('; ');

    const cards = accounts
      .map((acc) => {
        const isPreferred = acc.id === preferredId;
        return `
          <article class="card${isPreferred ? ' active' : ''}">
            <img class="avatar" src="https://github.com/${_escapeAttr(acc.label)}.png?size=80"
                 alt="" width="64" height="64" />
            <div class="meta">
              <div class="login">@${_escapeHtml(acc.label)}</div>
              <div class="badge">${isPreferred ? 'Preferred for this workspace' : 'Connected'}</div>
            </div>
            <button class="switch" data-account-id="${_escapeAttr(acc.id)}" ${isPreferred ? 'disabled' : ''}>
              ${isPreferred ? 'Current' : 'Switch'}
            </button>
          </article>`;
      })
      .join('');

    const empty = accounts.length === 0
      ? `<p class="empty">No GitHub accounts are connected to VS Code yet.</p>`
      : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <title>GitHub Copilot Accounts</title>
  <style>
    body { font-family: var(--vscode-font-family); color: var(--vscode-foreground);
           background: var(--vscode-editor-background); padding: 1.25rem; margin: 0; }
    h1 { font-size: 1.1rem; margin: 0 0 1rem 0; }
    .toolbar { display: flex; gap: .5rem; margin-bottom: 1rem; }
    button { font: inherit; padding: .35rem .75rem; cursor: pointer;
             background: var(--vscode-button-background); color: var(--vscode-button-foreground);
             border: none; border-radius: 2px; }
    button:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
    button:disabled { opacity: .5; cursor: default; }
    .grid { display: grid; gap: .75rem; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
    .card { display: grid; grid-template-columns: 64px 1fr auto; align-items: center; gap: .75rem;
            padding: .75rem; border: 1px solid var(--vscode-panel-border); border-radius: 4px;
            background: var(--vscode-editorWidget-background); }
    .card.active { border-color: #4d9de0; box-shadow: 0 0 0 1px #4d9de0 inset; }
    .avatar { border-radius: 50%; }
    .meta { min-width: 0; }
    .login { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .badge { font-size: .8em; opacity: .75; margin-top: .15rem; }
    .empty { opacity: .75; }
  </style>
</head>
<body>
  <h1>GitHub Copilot Accounts</h1>
  <div class="toolbar">
    <button id="add">Add account…</button>
    <button id="refresh">Refresh</button>
  </div>
  ${empty}
  <section class="grid">${cards}</section>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.getElementById('add').addEventListener('click', () => vscode.postMessage({ type: 'add' }));
    document.getElementById('refresh').addEventListener('click', () => vscode.postMessage({ type: 'refresh' }));
    for (const btn of document.querySelectorAll('button.switch')) {
      btn.addEventListener('click', () => {
        const accountId = btn.getAttribute('data-account-id');
        vscode.postMessage({ type: 'switch', accountId });
      });
    }
  </script>
</body>
</html>`;
  }
}

// ─── Module-private helpers ───────────────────────────────────────────────────

function _nonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 32; i++) {
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}

function _escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;'
      : c === '<' ? '&lt;'
      : c === '>' ? '&gt;'
      : c === '"' ? '&quot;'
      : '&#39;'
  );
}

function _escapeAttr(s: string): string {
  return _escapeHtml(s);
}
