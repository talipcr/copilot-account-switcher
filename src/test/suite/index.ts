import * as path from 'path';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import Mocha = require('mocha');
import { glob } from 'glob';

/**
 * Mocha test bootstrap loaded inside the VS Code Extension Test Host.
 *
 * Discovers every compiled `*.test.js` under this directory and feeds them to
 * a Mocha instance configured for the TDD-friendly BDD interface.
 */
export async function run(): Promise<void> {
  const mocha = new Mocha({
    ui: 'tdd',
    color: true,
    timeout: 20_000,
  });

  const testsRoot = path.resolve(__dirname, '.');
  const files = await glob('**/*.test.js', { cwd: testsRoot });

  for (const file of files) {
    mocha.addFile(path.resolve(testsRoot, file));
  }

  await new Promise<void>((resolve, reject) => {
    try {
      mocha.run((failures: number) => {
        if (failures > 0) {
          reject(new Error(`${failures} test(s) failed.`));
        } else {
          resolve();
        }
      });
    } catch (err) {
      reject(err);
    }
  });
}
