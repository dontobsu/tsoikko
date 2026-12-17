#!/usr/bin/env node
/* Bundles @tsoikko/fi CLI (including @tsoikko/core/fst) into a single
 * self-contained ESM file (`tsoikko-fi.mjs`) with zero non-builtin runtime
 * dependencies.
 *
 * Usage:
 *   node scripts/bundle.mjs                  # writes dist/tsoikko-fi.mjs
 *   node scripts/bundle.mjs --out-dir <dir>  # writes <dir>/tsoikko-fi.mjs + <dir>/data/ + license files
 */

import { chmodSync, copyFileSync, cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgDir = resolve(__dirname, "..");

let outDir = resolve(pkgDir, "dist");
let copyAssets = false;

const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--") {
        continue;
    } else if (arg === "--out-dir" && i + 1 < args.length) {
        outDir = resolve(process.cwd(), args[++i]);
        copyAssets = true;
    } else if (arg === "--copy-data") {
        copyAssets = true;
    } else {
        throw new Error(`Unknown bundle argument: ${arg}`);
    }
}

mkdirSync(outDir, { recursive: true });
const outfile = resolve(outDir, "tsoikko-fi.mjs");

await build({
    entryPoints: [resolve(pkgDir, "src/bin.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    legalComments: "inline",
    banner: {
        js: [
            "/* @tsoikko/fi standalone CLI bundle",
            " * Licensed under GNU General Public License v2.0 or later (GPL-2.0-or-later).",
            " * Contains bundled FST compiler modules from @tsoikko/core (MPL-2.0).",
            " */",
        ].join("\n"),
    },
});

chmodSync(outfile, 0o755);

if (copyAssets) {
    const targetDataDir = resolve(outDir, "data");
    rmSync(targetDataDir, { recursive: true, force: true });
    cpSync(resolve(pkgDir, "data"), targetDataDir, { recursive: true });
    copyFileSync(resolve(pkgDir, "COPYING"), resolve(outDir, "COPYING"));
    copyFileSync(resolve(pkgDir, "CONTRIBUTORS"), resolve(outDir, "CONTRIBUTORS"));
}
