/* Copyright 2007 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Pure TypeScript Finnish dictionary compiler derived from voikko-fi.
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin St, Fifth Floor, Boston, MA  02110-1301  USA
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
    compileLexcToVfst,
    type CompileLexcResult,
} from "@tsoikko/core/fst";

import { generateAutocorrectLexc } from "./autocorrect.ts";
import {
    formatVocabularyLexc,
    generateVocabularyEntries,
    getDefaultClassmap,
    type VocabularySuffix,
    type WordlistWarning,
} from "./generate-lex.ts";
import {
    filterVfstInput,
    type GenLexOptions,
    resolveGenLexOptions,
} from "./generate-lex-common.ts";
import { generateTaivutuskaavatLexc } from "./generate-taivutuskaavat.ts";
import { parseWordlistXml, type WordEntry } from "./xml-wordlist.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));

function resolveDefaultDataDir(): string {
    const adjacent = resolve(__dirname, "data");
    if (existsSync(resolve(adjacent, "vvfst"))) {
        return adjacent;
    }
    return resolve(__dirname, "..", "data");
}

export const DEFAULT_DATA_DIR = resolveDefaultDataDir();

const STATIC_VVFST_LEXC_FILES = [
    "suomi.lexc",
    "olla-ei.lexc",
    "poikkeavat.lexc",
    "lukusanat.lexc",
    "asemosanat.lexc",
    "seikkasanat.lexc",
    "suhdesanat.lexc",
] as const;

export interface CompileDictionaryOptions {
    /** Directory containing `vocabulary/` and `vvfst/`. Defaults to bundled `packages/fi/data`. */
    dataDir?: string;
    /** Generation options matching upstream `GENLEX_OPTS` / `VVFST_TAIVUTUSKAAVAT_OPTS`. */
    genLexOptions?: Partial<GenLexOptions>;
    /** Additional XML `<wordlist>` strings appended to the stock Joukahainen vocabulary. */
    extraWordlistXmls?: readonly string[];
    /** Additional structured `WordEntry` objects appended to the stock Joukahainen vocabulary. */
    extraWords?: readonly WordEntry[];
    /** If true, omit the bundled stock `joukahainen.xml` (compile only `extraWords` / `extraWordlistXmls`). */
    omitStockVocabulary?: boolean;
    /** Optional replacement `autocorrect/fi.xml` contents. */
    autocorrectXml?: string;
    /** Whether to compile `autocorr.vfst`. Default: `true`. */
    includeAutocorrect?: boolean;
    /** Metadata variant name for `index.txt`. Default: `"standard"`. */
    variant?: string;
    /** Metadata description for `index.txt`. Default: `"suomi (perussanasto)"`. */
    description?: string;
    /** Metadata patchinfo for `index.txt`. Default: `""`. */
    patchInfo?: string;
    /** Strip unused flag diacritics from `symOut` to reduce output size. Default: `false`. */
    stripOutputFlags?: boolean;
}

export interface CompiledDictionary {
    readonly morVfst: Uint8Array;
    readonly morStats: Omit<CompileLexcResult, "bytes" | "fst">;
    readonly autocorrVfst: Uint8Array | null;
    readonly indexTxt: string;
    /** Structured warnings emitted for skipped or malformed entries in custom wordlists. */
    readonly warnings: readonly WordlistWarning[];
}

function filterLexcText(text: string, options: GenLexOptions): string {
    const out: string[] = [];
    for (const lineOrig of text.split(/\r?\n/)) {
        const line = filterVfstInput(lineOrig, options);
        if (line !== null) {
            out.push(line);
        }
    }
    return out.join("\n") + "\n";
}

export function loadStockVocabularyXml(dataDir: string = DEFAULT_DATA_DIR): string {
    return readFileSync(resolve(dataDir, "vocabulary", "joukahainen.xml"), "utf8");
}

export function loadWords(options: CompileDictionaryOptions = {}): WordEntry[] {
    const dataDir = options.dataDir ?? DEFAULT_DATA_DIR;
    const words: WordEntry[] = [];

    if (!options.omitStockVocabulary) {
        const stockXml = loadStockVocabularyXml(dataDir);
        const stockWords = parseWordlistXml(stockXml);
        for (let i = 0; i < stockWords.length; i++) {
            words.push(stockWords[i]!);
        }
    }
    if (options.extraWordlistXmls) {
        for (const xml of options.extraWordlistXmls) {
            const extra = parseWordlistXml(xml);
            for (let i = 0; i < extra.length; i++) {
                words.push(extra[i]!);
            }
        }
    }
    if (options.extraWords) {
        for (let i = 0; i < options.extraWords.length; i++) {
            words.push(options.extraWords[i]!);
        }
    }
    return words;
}

function generateAllLexcWithWarnings(
    options: CompileDictionaryOptions = {},
): { readonly lexc: string; readonly warnings: readonly WordlistWarning[] } {
    const dataDir = options.dataDir ?? DEFAULT_DATA_DIR;
    const vvfstDir = resolve(dataDir, "vvfst");
    const genOpts = resolveGenLexOptions(options.genLexOptions);

    const rootRaw = readFileSync(resolve(vvfstDir, "root.lexc"), "utf8");
    const taivutusTemplate = readFileSync(
        resolve(vvfstDir, "taivutuskaavat.lexc.in"),
        "utf8",
    );

    const taivutusLexc = generateTaivutuskaavatLexc(taivutusTemplate, genOpts);
    const classmap = getDefaultClassmap();
    const entriesBySuffix = new Map<VocabularySuffix, string[]>();

    if (!options.omitStockVocabulary) {
        const stockWords = parseWordlistXml(loadStockVocabularyXml(dataDir));
        generateVocabularyEntries(stockWords, genOpts, classmap, {
            collectWarnings: false,
            targetEntriesBySuffix: entriesBySuffix,
        });
    }

    const customWords: WordEntry[] = [];
    if (options.extraWordlistXmls) {
        for (const xml of options.extraWordlistXmls) {
            const extra = parseWordlistXml(xml);
            for (let i = 0; i < extra.length; i++) {
                customWords.push(extra[i]!);
            }
        }
    }
    if (options.extraWords) {
        for (let i = 0; i < options.extraWords.length; i++) {
            customWords.push(options.extraWords[i]!);
        }
    }

    const { warnings } = generateVocabularyEntries(
        customWords,
        genOpts,
        classmap,
        {
            collectWarnings: true,
            targetEntriesBySuffix: entriesBySuffix,
        },
    );
    const vocabLexc = formatVocabularyLexc(entriesBySuffix);

    const parts: string[] = [
        filterLexcText(rootRaw, genOpts),
        filterLexcText(taivutusLexc, genOpts),
        filterLexcText(vocabLexc, genOpts),
    ];

    for (const filename of STATIC_VVFST_LEXC_FILES) {
        const raw = readFileSync(resolve(vvfstDir, filename), "utf8");
        parts.push(filterLexcText(raw, genOpts));
    }

    return { lexc: parts.join(""), warnings };
}

/**
 * Generates the concatenated, filtered `all.lexc` source identical to upstream `make vvfst`.
 */
export function generateAllLexc(options: CompileDictionaryOptions = {}): string {
    return generateAllLexcWithWarnings(options).lexc;
}

export function generateIndexTxt(options: CompileDictionaryOptions = {}): string {
    const dataDir = options.dataDir ?? DEFAULT_DATA_DIR;
    const template = readFileSync(
        resolve(dataDir, "vvfst", "index.txt.in"),
        "utf8",
    );
    const variant = options.variant ?? "standard";
    const description = options.description ?? "suomi (perussanasto)";
    const patchInfo = options.patchInfo ?? "";
    const buildDate = new Date().toUTCString();

    return template
        .replace("SM_VOIKKO_VARIANT", variant)
        .replace("SM_VOIKKO_DESCRIPTION", description)
        .replace("SM_VERSION", "2.6")
        .replace("SM_PATCHINFO", patchInfo)
        .replace("SM_BUILDCONFIG", "GENLEX_OPTS=")
        .replace("SM_BUILDDATE", buildDate);
}

/**
 * Compiles a complete Finnish Voikko VFST dictionary (`mor.vfst`, optional `autocorr.vfst`,
 * and `index.txt`) entirely in pure TypeScript without external binaries.
 */
export function compileFinnishDictionary(
    options: CompileDictionaryOptions = {},
): CompiledDictionary {
    const dataDir = options.dataDir ?? DEFAULT_DATA_DIR;
    const { lexc: allLexc, warnings } = generateAllLexcWithWarnings(options);
    const morResult = compileLexcToVfst(allLexc, {
        invert: true,
        applyRewriteRules: true,
        stripOutputFlags: options.stripOutputFlags ?? false,
    });

    let autocorrVfst: Uint8Array | null = null;
    if (options.includeAutocorrect ?? true) {
        const acXml =
            options.autocorrectXml ??
            readFileSync(
                resolve(dataDir, "vocabulary", "autocorrect", "fi.xml"),
                "utf8",
            );
        const acLexc = generateAutocorrectLexc(acXml);
        autocorrVfst = compileLexcToVfst(acLexc, {
            invert: false,
            applyRewriteRules: false,
        }).bytes;
    }

    const indexTxt = generateIndexTxt(options);

    return {
        morVfst: morResult.bytes,
        morStats: {
            symbolCount: morResult.symbolCount,
            stateCount: morResult.stateCount,
            transitionCount: morResult.transitionCount,
            finalStateCount: morResult.finalStateCount,
            overflowCellCount: morResult.overflowCellCount,
        },
        autocorrVfst,
        indexTxt,
        warnings,
    };
}
