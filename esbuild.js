// @ts-check
'use strict';

const esbuild = require('esbuild');

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const buildOptions = {
  entryPoints: ['./src/extension.ts'],
  bundle: true,
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  target: 'node16',
  outfile: './dist/extension.js',
  minify: production,
  sourcemap: !production,
  logLevel: 'info',
  metafile: false,
};

async function main() {
  if (watch) {
    const ctx = await esbuild.context(buildOptions);
    await ctx.watch();
    console.log('[esbuild] Watching for changes...');
  } else {
    const result = await esbuild.build(buildOptions);
    if (result.errors.length > 0) {
      process.exit(1);
    }
    console.log(`[esbuild] Build complete (${production ? 'production' : 'dev'})`);
  }
}

main().catch((err) => {
  console.error('[esbuild] Build failed:', err);
  process.exit(1);
});
