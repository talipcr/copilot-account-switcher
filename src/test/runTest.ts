import * as path from 'path';
import { runTests } from '@vscode/test-electron';

/**
 * Entry point invoked by `npm test`.
 *
 * Boots a clean VS Code instance (downloaded by `@vscode/test-electron` on
 * first run), points it at this extension's source, and instructs it to load
 * the Mocha runner located at `./suite/index.js`.
 */
async function main(): Promise<void> {
  try {
    const extensionDevelopmentPath = path.resolve(__dirname, '../../');
    const extensionTestsPath = path.resolve(__dirname, './suite/index');

    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      // Disable user/workspace extensions to keep the test host deterministic.
      launchArgs: ['--disable-extensions'],
    });
  } catch (err) {
    console.error('Failed to run tests:', err);
    process.exit(1);
  }
}

void main();
