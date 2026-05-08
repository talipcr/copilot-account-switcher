#!/usr/bin/env node
/**
 * generate-icon.js
 *
 * Converts resources/icon.svg → resources/icon.png (128×128).
 *
 * Strategy (tries in order):
 *  1. @resvg/resvg-js  (fast, no system dep, pure-wasm)
 *  2. sharp            (if already installed)
 *  3. Inkscape CLI     (inkscape --export-filename)
 *  4. rsvg-convert     (librsvg)
 *  5. ImageMagick      (magick / convert)
 *
 * Install the fastest option with:
 *   npm install --save-dev @resvg/resvg-js
 */

'use strict';
const fs   = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const SRC  = path.join(__dirname, 'resources', 'icon.svg');
const DEST = path.join(__dirname, 'resources', 'icon.png');

const svgData = fs.readFileSync(SRC);

// ── 1. @resvg/resvg-js ────────────────────────────────────────────────────────
try {
  const { Resvg } = require('@resvg/resvg-js');
  const resvg = new Resvg(svgData, { fitTo: { mode: 'width', value: 128 } });
  const png   = resvg.render().asPng();
  fs.writeFileSync(DEST, png);
  console.log(`✓  icon.png written via @resvg/resvg-js (${png.length} bytes)`);
  process.exit(0);
} catch { /* not installed */ }

// ── 2. sharp ─────────────────────────────────────────────────────────────────
try {
  const sharp = require('sharp');
  sharp(svgData).resize(128, 128).png().toFile(DEST, (err) => {
    if (err) { console.error(err); process.exit(1); }
    console.log('✓  icon.png written via sharp');
  });
  process.exit(0);
} catch { /* not installed */ }

// ── 3–5. CLI tools ─────────────────────────────────────────────────────────
const cmds = [
  `inkscape --export-filename="${DEST}" --export-width=128 --export-height=128 "${SRC}"`,
  `rsvg-convert -w 128 -h 128 -f png -o "${DEST}" "${SRC}"`,
  `magick -background none "${SRC}" -resize 128x128 "${DEST}"`,
  `convert -background none "${SRC}" -resize 128x128 "${DEST}"`,
];

for (const cmd of cmds) {
  try {
    execSync(cmd, { stdio: 'pipe' });
    console.log(`✓  icon.png written via: ${cmd.split(' ')[0]}`);
    process.exit(0);
  } catch { /* try next */ }
}

console.error(`
✗  Could not convert SVG to PNG automatically.
   Install one of these and re-run:
     npm install --save-dev @resvg/resvg-js
     npm install --save-dev sharp
     (or install Inkscape / ImageMagick on your PATH)

   Alternatively, open resources/icon.svg in a browser, screenshot it at
   128×128, and save the result as resources/icon.png.
`);
process.exit(1);
