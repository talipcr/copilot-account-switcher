# Copilot Account Switcher

Switch between GitHub accounts for GitHub Copilot directly from VS Code — no browser, no settings JSON required.

## Features

- **Status bar indicator** — shows the active Copilot account (`@username`) at a glance. Blue when active, orange when no account is detected.
- **Quick account switcher** — Command Palette or status bar click opens a QuickPick with all connected GitHub accounts; the current Copilot account is marked with ✓.
- **Add a new account** — Triggers the GitHub OAuth flow to add a new account without leaving the editor.
- **Per-workspace preference** — Optionally prompts you on startup when Copilot's account doesn't match the one you used in this workspace last time.
- **Live updates** — Automatically refreshes when GitHub sessions change (sign-in / sign-out events).

## Commands

| Command | Description |
|---|---|
| `Copilot: Switch GitHub Account` | Open the account switcher QuickPick |
| `Copilot: Add GitHub Account` | Sign in with a new GitHub account |
| `Copilot: Show Active Account` | Show a notification with the current account |
| `Copilot: Refresh Account List` | Force-refresh the status bar |
| `Copilot: Manage Account Preferences` | Open VS Code's native account preferences UI |
| `Copilot: Show Accounts Panel` | Open a Webview listing every connected account with avatars |

## Configuration

| Setting | Default | Description |
|---|---|---|
| `copilotSwitcher.autoSwitchPerWorkspace` | `false` | On startup, if Copilot's account differs from the one preferred for this workspace, show a one-click "Switch now" prompt. No silent switching is performed (VS Code does not allow it). |

Enable per-workspace switching:

```jsonc
// .vscode/settings.json
{
  "copilotSwitcher.autoSwitchPerWorkspace": true
}
```

## How It Works

VS Code 1.85+ supports multiple simultaneous GitHub accounts. This extension uses the `vscode.authentication` API to:

1. **List** all connected accounts via `vscode.authentication.getAccounts('github')`.
2. **Detect** the active Copilot session by silently probing each account for a session with Copilot scopes.
3. **Pre-warm** the chosen account's session with `vscode.authentication.getSession(…, { account, createIfNone: true })` so VS Code caches it.
4. **Open Copilot's account-preference QuickPick directly** by invoking the internal action `_manageAccountPreferencesForExtension` with `extensionId='GitHub.copilot'` and `providerId='github'` pre-supplied. The user lands straight on Copilot's account list (no "select an extension" step) and a single click on the desired account writes the preference to VS Code's storage. `inheritAuthAccountPreference` (declared in VS Code's `product.json`) cascades the choice to Copilot Chat automatically.

### Why we don't switch 100% silently

VS Code intentionally does not expose a public API to write another extension's account preference — it would let any extension hijack credentials of any other. The internal service method `IAuthenticationExtensionsService.updateAccountPreference` is **not** registered as a command and cannot be reached from extension host code. The closest supported path is the targeted "Manage Account Preferences" QuickPick described above, which reduces the user interaction to a single click.

### Reload behaviour

If the silent probe shows that Copilot already resolves to the target account (e.g. it's the only signed-in account), no reload is needed — the status bar updates immediately. Otherwise, after you click your account in the QuickPick, Copilot picks up the new preference on its next request. To force an immediate apply, run **Developer: Reload Window** from the Command Palette — we don't show a Reload button while the QuickPick is open because clicking it before selecting an account would cancel the picker (and trigger a reload that silently restores the previous account).

### Manual assignment (alternative)

If the automatic approach does not work for your setup, you can assign Copilot to a specific account manually:

1. Open the Command Palette → **Accounts: Manage Extension Account Preferences**.
2. Select **GitHub Copilot** from the list.
3. Choose the desired GitHub account.

See the [VS Code documentation on account preferences](https://code.visualstudio.com/docs/editor/settings-sync) for details.

## Known Limitations

1. **Cannot force Copilot's internal account choice** — The `vscode.authentication` API does not expose a way to set another extension's account preference programmatically. A window reload is the reliable workaround.

2. **`copilot` OAuth scope availability** — The `copilot` scope used in session requests may not be available on all GitHub account tiers (e.g. some enterprise configurations). The extension handles this gracefully; if the scope is rejected the session probe silently returns `undefined`.

3. **Session persistence** — Sessions are managed by VS Code's built-in GitHub authentication provider. Signing out of a GitHub account in VS Code will invalidate any session this extension stored, and the status bar will automatically switch to the inactive (orange) state.

## Development

### Prerequisites

- Node.js ≥ 18
- VS Code ≥ 1.85

### Setup

```bash
npm install
npm run build:dev   # bundle with source maps
# or
npm run build:watch # watch mode
```

### Run

Press `F5` in VS Code to launch the **Extension Development Host**.

### Type check

```bash
npm run compile   # tsc --noEmit (zero output, errors only)
```

### Test

```bash
npm test          # compiles src/test/** to ./out and runs in @vscode/test-electron
```

> The first run downloads a copy of VS Code (~150 MB) into `.vscode-test/`.

### Lint

```bash
npm run lint
```

### Packaging

```bash
npm install -g @vscode/vsce
vsce package
```

> **Note:** Replace `"publisher"` in `package.json` with your VS Code Marketplace publisher ID before packaging.

## Icon

A placeholder icon ships at `resources/icon.png` and is registered via the
`icon` field of `package.json`. Replace it with a 128×128 PNG of your choice
before publishing to the Marketplace.

## License

MIT
