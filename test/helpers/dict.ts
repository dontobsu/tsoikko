/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { compileFinnishDictionary } from "../../packages/fi/src/index.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = resolve(__dirname, "..", "..", ".cache", "fi-dict");

export interface TestDictionary {
    readonly label: string;
    readonly morVfst: Uint8Array;
    readonly autocorrVfst: Uint8Array | null;
}

let cachedInMemory: TestDictionary | null = null;

function writeFileAtomic(targetPath: string, data: Uint8Array): void {
    const tmpPath = `${targetPath}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    writeFileSync(tmpPath, data);
    renameSync(tmpPath, targetPath);
}

/**
 * Loads a Finnish VFST dictionary for tests and benchmarks.
 * Uses `VOIKKO_DICT_PATH` (and optional `VOIKKO_AUTOCORR_PATH`) when provided;
 * otherwise compiles from `@tsoikko/fi` and caches under `.cache/fi-dict/`.
 */
export function loadTestDictionary(): TestDictionary {
    if (cachedInMemory !== null) {
        return cachedInMemory;
    }

    const envDictPath = process.env["VOIKKO_DICT_PATH"];
    if (envDictPath && existsSync(envDictPath)) {
        const envAutocorr =
            process.env["VOIKKO_AUTOCORR_PATH"] ??
            resolve(dirname(envDictPath), "autocorr.vfst");
        cachedInMemory = {
            label: envDictPath,
            morVfst: readFileSync(envDictPath),
            autocorrVfst: existsSync(envAutocorr) ? readFileSync(envAutocorr) : null,
        };
        return cachedInMemory;
    }

    const morPath = resolve(CACHE_DIR, "mor.vfst");
    const autocorrPath = resolve(CACHE_DIR, "autocorr.vfst");
    if (existsSync(morPath) && existsSync(autocorrPath)) {
        cachedInMemory = {
            label: "built-in fi",
            morVfst: readFileSync(morPath),
            autocorrVfst: readFileSync(autocorrPath),
        };
        return cachedInMemory;
    }

    const compiled = compileFinnishDictionary({
        includeAutocorrect: true,
        genLexOptions: { sourceid: true },
    });
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileAtomic(morPath, compiled.morVfst);
    if (compiled.autocorrVfst !== null) {
        writeFileAtomic(autocorrPath, compiled.autocorrVfst);
    }

    cachedInMemory = {
        label: "built-in fi",
        morVfst: compiled.morVfst,
        autocorrVfst: compiled.autocorrVfst,
    };
    return cachedInMemory;
}
