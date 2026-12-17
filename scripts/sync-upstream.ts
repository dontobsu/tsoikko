#!/usr/bin/env node
/**
 * Copies verbatim upstream data files and voikkotest fixtures from a local
 * voikko/corevoikko checkout into packages/fi/data and test/voikkotest.
 *
 * Usage: node scripts/sync-upstream.ts --from /path/to/corevoikko
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");

const args = process.argv.slice(2);
let sourceDir = process.env.COREVOIKKO_PATH ?? "";
for (let i = 0; i < args.length; i++) {
    if (args[i] === "--from" && args[i + 1]) {
        sourceDir = args[++i]!;
    }
}

if (!sourceDir) {
    console.error("Usage: node scripts/sync-upstream.ts --from /path/to/corevoikko");
    process.exit(1);
}

sourceDir = path.resolve(sourceDir);

const FILE_COPIES: ReadonlyArray<readonly [string, string]> = [
    // License & attribution files for packages/fi (GPL-2.0-or-later)
    ["voikko-fi/COPYING", "packages/fi/COPYING"],
    ["voikko-fi/CONTRIBUTORS", "packages/fi/CONTRIBUTORS"],

    // Vocabulary data
    ["voikko-fi/vocabulary/joukahainen.xml", "packages/fi/data/vocabulary/joukahainen.xml"],
    ["voikko-fi/vocabulary/flags.txt", "packages/fi/data/vocabulary/flags.txt"],
    ["voikko-fi/vocabulary/autocorrect/fi.xml", "packages/fi/data/vocabulary/autocorrect/fi.xml"],

    // Static VVFST LEXC files & templates
    ["voikko-fi/vvfst/root.lexc", "packages/fi/data/vvfst/root.lexc"],
    ["voikko-fi/vvfst/taivutuskaavat.lexc.in", "packages/fi/data/vvfst/taivutuskaavat.lexc.in"],
    ["voikko-fi/vvfst/suomi.lexc", "packages/fi/data/vvfst/suomi.lexc"],
    ["voikko-fi/vvfst/olla-ei.lexc", "packages/fi/data/vvfst/olla-ei.lexc"],
    ["voikko-fi/vvfst/poikkeavat.lexc", "packages/fi/data/vvfst/poikkeavat.lexc"],
    ["voikko-fi/vvfst/lukusanat.lexc", "packages/fi/data/vvfst/lukusanat.lexc"],
    ["voikko-fi/vvfst/asemosanat.lexc", "packages/fi/data/vvfst/asemosanat.lexc"],
    ["voikko-fi/vvfst/seikkasanat.lexc", "packages/fi/data/vvfst/seikkasanat.lexc"],
    ["voikko-fi/vvfst/suhdesanat.lexc", "packages/fi/data/vvfst/suhdesanat.lexc"],
    ["voikko-fi/vvfst/index.txt.in", "packages/fi/data/vvfst/index.txt.in"],

    // Affix tables for inflection previews
    ["data/subst.aff", "packages/fi/data/aff/subst.aff"],
    ["data/verb.aff", "packages/fi/data/aff/verb.aff"],

    // Upstream voikkotest vectors
    ["tests/voikkotest/fi-x-vfst/spell.txt", "test/voikkotest/fi-x-vfst/spell.txt"],
    ["tests/voikkotest/fi-x-vfst/morpho.txt", "test/voikkotest/fi-x-vfst/morpho.txt"],
    ["tests/voikkotest/fi-x-vfst/suggest.txt", "test/voikkotest/fi-x-vfst/suggest.txt"],
    ["tests/voikkotest/fi-x-vfst/hyphen.txt", "test/voikkotest/fi-x-vfst/hyphen.txt"],
    ["tests/voikkotest/fi-x-vfst/tokenizer.txt", "test/voikkotest/fi-x-vfst/tokenizer.txt"],
    ["tests/voikkotest/fi-x-vfst/sentence.txt", "test/voikkotest/fi-x-vfst/sentence.txt"],
    ["tests/voikkotest/fi-x-vfst/grammar.txt", "test/voikkotest/fi-x-vfst/grammar.txt"]
];

const upstreamCommitPath = path.join(REPO_ROOT, "UPSTREAM_COMMIT");
const previousCommit = fs.existsSync(upstreamCommitPath)
    ? fs.readFileSync(upstreamCommitPath, "utf8").trim()
    : null;

const newCommit = execFileSync("git", ["-C", sourceDir, "rev-parse", "HEAD"], {
    encoding: "utf8"
}).trim();

for (const [srcRel, dstRel] of FILE_COPIES) {
    const src = path.join(sourceDir, srcRel);
    const dst = path.join(REPO_ROOT, dstRel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
}

fs.writeFileSync(upstreamCommitPath, `${newCommit}\n`, "utf8");
console.log(`Synced ${FILE_COPIES.length} upstream files from corevoikko@${newCommit.slice(0, 12)}`);

if (previousCommit && previousCommit !== newCommit) {
    console.log(`\nUpstream code changes between ${previousCommit.slice(0, 12)} and ${newCommit.slice(0, 12)}:`);
    const log = execFileSync(
        "git",
        [
            "-C",
            sourceDir,
            "log",
            "--oneline",
            `${previousCommit}..${newCommit}`,
            "--",
            "libvoikko/src",
            "voikko-fi/common",
            "voikko-fi/vvfst",
            "tools/pylib/voikkoinfl.py",
            "tools/pylib/voikkoutils.py"
        ],
        { encoding: "utf8" }
    ).trim();
    console.log(log || "(none)");
}
