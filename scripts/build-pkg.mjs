#!/usr/bin/env node
/* Builds a workspace package's dist/ JavaScript and TypeScript declarations:
 *   1. Removes stale dist/ output
 *   2. Runs `tsc -p tsconfig.build.json`
 *   3. Rewrites relative `.ts` import specifiers in emitted `.d.ts` files to `.js`
 *      for compatibility across TypeScript 4.7+, 5.x, and 7.x consumers.
 */

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkgDir = process.cwd();
const distDir = resolve(pkgDir, "dist");
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tscBin = resolve(
    repoRoot,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "tsc.cmd" : "tsc",
);

rmSync(distDir, { recursive: true, force: true });

execFileSync(tscBin, ["-p", "tsconfig.build.json"], {
    cwd: pkgDir,
    stdio: "inherit",
});

const RELATIVE_TS_RE =
    /((?:from|import)\s*\(?\s*["'])(\.\.?\/[^"']+)\.ts(["'])/g;

function rewriteDeclarations(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
            rewriteDeclarations(fullPath);
        } else if (entry.name.endsWith(".d.ts")) {
            const src = readFileSync(fullPath, "utf8");
            const rewritten = src.replace(RELATIVE_TS_RE, "$1$2.js$3");
            if (rewritten !== src) {
                writeFileSync(fullPath, rewritten, "utf8");
            }
        }
    }
}

rewriteDeclarations(distDir);
