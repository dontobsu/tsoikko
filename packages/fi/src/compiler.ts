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

import { generateAutocorrectLexcFromEntries } from "./autocorrect.ts";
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
import {
    type AutocorrectEntry,
    parseAutocorrectXml,
    parseWordlistXml,
    type WordEntry,
} from "./xml-wordlist.ts";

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

/**
 * Selector matching stock Joukahainen vocabulary entries for exclusion.
 *
 * - A plain `string` matches any stock entry containing a form with the same
 *   normalized text (compound `=` and optional hyphenation `|` markers stripped,
 *   case-sensitive), regardless of word class.
 * - An object `{ form, classes? }` scopes the match to entries whose `classes`
 *   overlap `classes` (when `classes` is omitted or empty, matches any class).
 */
export type WordMatchRule =
    | string
    | {
          readonly form: string;
          readonly classes?: readonly string[];
      };

/**
 * Strips Joukahainen compound-boundary (`=`) and optional hyphenation (`|`)
 * markers from a `<form>` value (e.g. `"taide=talo"` -> `"taidetalo"`).
 */
export function normalizeWordForm(form: string): string {
    if (!form.includes("=") && !form.includes("|")) {
        return form;
    }
    return form.replaceAll("=", "").replaceAll("|", "");
}

export interface CompileDictionaryOptions {
    /** Directory containing `vocabulary/` and `vvfst/`. Defaults to bundled `packages/fi/data`. */
    dataDir?: string;
    /** Generation options matching upstream `GENLEX_OPTS` / `VVFST_TAIVUTUSKAAVAT_OPTS`. */
    genLexOptions?: Partial<GenLexOptions>;
    /** Additional XML `<wordlist>` strings appended to the stock Joukahainen vocabulary. */
    extraWordlistXmls?: readonly string[];
    /** Additional structured `WordEntry` objects appended to the stock Joukahainen vocabulary. */
    extraWords?: readonly WordEntry[];
    /**
     * Overlay XML `<wordlist>` strings that replace matching stock Joukahainen entries
     * (or append as new entries if no stock entry matches):
     * 1. If an override entry has a non-empty `id` present in stock vocabulary, only that
     *    stock entry is replaced (preserving homonyms with other IDs).
     * 2. Otherwise, all stock entries sharing any normalized `<form>` (ignoring `=` and `|`)
     *    and at least one `<wclass>` (or any class if the override specifies none) are replaced.
     */
    overrideWordlistXmls?: readonly string[];
    /** Structured `WordEntry` overrides applied with the same matching rules as `overrideWordlistXmls`. */
    overrideWords?: readonly WordEntry[];
    /** Stock Joukahainen word IDs (e.g. `"w517751"`) to exclude from the compiled vocabulary. */
    excludeWordIds?: readonly string[];
    /** Normalized form (and optional word class) selectors for stock entries to exclude. */
    excludeWords?: readonly WordMatchRule[];
    /** If true, omit the bundled stock `joukahainen.xml` (compile only override/extra words). */
    omitStockVocabulary?: boolean;
    /** Optional replacement `autocorrect/fi.xml` contents (replaces stock autocorrect rules). */
    autocorrectXml?: string;
    /** Additional `<autocorrect>` XML strings merged on top of base rules (deduplicated by normalized `incorrect`, last-wins). */
    extraAutocorrectXmls?: readonly string[];
    /** Additional structured `AutocorrectEntry` rules merged on top of base rules (deduplicated by normalized `incorrect`, last-wins). */
    extraAutocorrectEntries?: readonly AutocorrectEntry[];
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

function addFormClassExclusion(
    form: string,
    classes: readonly string[] | undefined,
    excludedAnyClassForms: Set<string>,
    excludedClassedForms: Map<string, Set<string>>,
): void {
    const normalized = normalizeWordForm(form);
    if (normalized.length === 0) return;
    if (classes === undefined || classes.length === 0) {
        excludedAnyClassForms.add(normalized);
        return;
    }
    let classSet = excludedClassedForms.get(normalized);
    if (classSet === undefined) {
        classSet = new Set<string>();
        excludedClassedForms.set(normalized, classSet);
    }
    for (let i = 0; i < classes.length; i++) {
        classSet.add(classes[i]!);
    }
}

function filterStockWords(
    stockWords: readonly WordEntry[],
    overrideWords: readonly WordEntry[],
    excludeWordIds?: readonly string[],
    excludeWords?: readonly WordMatchRule[],
): WordEntry[] {
    const hasExcludeIds =
        excludeWordIds !== undefined && excludeWordIds.length > 0;
    const hasExcludeWords =
        excludeWords !== undefined && excludeWords.length > 0;
    const hasOverrides = overrideWords.length > 0;

    if (!hasExcludeIds && !hasExcludeWords && !hasOverrides) {
        return stockWords as WordEntry[];
    }

    const excludedIds = new Set<string>();
    const excludedAnyClassForms = new Set<string>();
    const excludedClassedForms = new Map<string, Set<string>>();

    if (hasExcludeIds) {
        for (let i = 0; i < excludeWordIds.length; i++) {
            const id = excludeWordIds[i]!;
            if (id.length > 0) excludedIds.add(id);
        }
    }

    if (hasExcludeWords) {
        for (let i = 0; i < excludeWords.length; i++) {
            const rule = excludeWords[i]!;
            if (typeof rule === "string") {
                addFormClassExclusion(
                    rule,
                    undefined,
                    excludedAnyClassForms,
                    excludedClassedForms,
                );
            } else {
                addFormClassExclusion(
                    rule.form,
                    rule.classes,
                    excludedAnyClassForms,
                    excludedClassedForms,
                );
            }
        }
    }

    if (hasOverrides) {
        // Build stock ID index only if at least one override carries an ID.
        let stockIds: Set<string> | null = null;
        for (let i = 0; i < overrideWords.length; i++) {
            if (overrideWords[i]!.id.length > 0) {
                stockIds = new Set<string>();
                for (let j = 0; j < stockWords.length; j++) {
                    const id = stockWords[j]!.id;
                    if (id.length > 0) stockIds.add(id);
                }
                break;
            }
        }

        for (let i = 0; i < overrideWords.length; i++) {
            const ov = overrideWords[i]!;
            if (ov.id.length > 0 && stockIds !== null && stockIds.has(ov.id)) {
                excludedIds.add(ov.id);
                continue;
            }
            for (let fi = 0; fi < ov.forms.length; fi++) {
                addFormClassExclusion(
                    ov.forms[fi]!,
                    ov.classes,
                    excludedAnyClassForms,
                    excludedClassedForms,
                );
            }
        }
    }

    const checkIds = excludedIds.size > 0;
    const checkAnyClass = excludedAnyClassForms.size > 0;
    const checkClassed = excludedClassedForms.size > 0;

    if (!checkIds && !checkAnyClass && !checkClassed) {
        return stockWords as WordEntry[];
    }

    const kept: WordEntry[] = [];
    for (let i = 0; i < stockWords.length; i++) {
        const w = stockWords[i]!;
        if (checkIds && w.id.length > 0 && excludedIds.has(w.id)) {
            continue;
        }
        if (checkAnyClass || checkClassed) {
            let matched = false;
            for (let fi = 0; fi < w.forms.length; fi++) {
                const norm = normalizeWordForm(w.forms[fi]!);
                if (checkAnyClass && excludedAnyClassForms.has(norm)) {
                    matched = true;
                    break;
                }
                if (checkClassed) {
                    const classSet = excludedClassedForms.get(norm);
                    if (classSet !== undefined) {
                        for (let ci = 0; ci < w.classes.length; ci++) {
                            if (classSet.has(w.classes[ci]!)) {
                                matched = true;
                                break;
                            }
                        }
                        if (matched) break;
                    }
                }
            }
            if (matched) continue;
        }
        kept.push(w);
    }

    return kept;
}

function resolveVocabularyWords(options: CompileDictionaryOptions): {
    readonly stockWords: WordEntry[];
    readonly customWords: WordEntry[];
} {
    const dataDir = options.dataDir ?? DEFAULT_DATA_DIR;

    const overrideWords: WordEntry[] = [];
    if (options.overrideWordlistXmls) {
        for (const xml of options.overrideWordlistXmls) {
            const parsed = parseWordlistXml(xml);
            for (let i = 0; i < parsed.length; i++) {
                overrideWords.push(parsed[i]!);
            }
        }
    }
    if (options.overrideWords) {
        for (let i = 0; i < options.overrideWords.length; i++) {
            overrideWords.push(options.overrideWords[i]!);
        }
    }

    let stockWords: WordEntry[] = [];
    if (!options.omitStockVocabulary) {
        const rawStock = parseWordlistXml(loadStockVocabularyXml(dataDir));
        stockWords = filterStockWords(
            rawStock,
            overrideWords,
            options.excludeWordIds,
            options.excludeWords,
        );
    }

    const customWords: WordEntry[] = [...overrideWords];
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

    return { stockWords, customWords };
}

export function loadWords(options: CompileDictionaryOptions = {}): WordEntry[] {
    const { stockWords, customWords } = resolveVocabularyWords(options);
    if (customWords.length === 0) {
        return stockWords;
    }
    return [...stockWords, ...customWords];
}

function normalizeAutocorrectKey(incorrect: string): string {
    return incorrect.includes("=") ? incorrect.replaceAll("=", "") : incorrect;
}

/**
 * Loads and merges base and extra autocorrect rules, deduplicating by normalized
 * `incorrect` expression (compound `=` markers stripped) with last-wins semantics.
 */
export function loadAutocorrectEntries(
    options: CompileDictionaryOptions = {},
): AutocorrectEntry[] {
    const dataDir = options.dataDir ?? DEFAULT_DATA_DIR;
    const baseXml =
        options.autocorrectXml ??
        readFileSync(
            resolve(dataDir, "vocabulary", "autocorrect", "fi.xml"),
            "utf8",
        );

    const hasExtras =
        (options.extraAutocorrectXmls !== undefined &&
            options.extraAutocorrectXmls.length > 0) ||
        (options.extraAutocorrectEntries !== undefined &&
            options.extraAutocorrectEntries.length > 0);

    const baseEntries = parseAutocorrectXml(baseXml);
    if (!hasExtras) {
        return baseEntries;
    }

    const byKey = new Map<string, AutocorrectEntry>();
    for (let i = 0; i < baseEntries.length; i++) {
        const entry = baseEntries[i]!;
        byKey.set(normalizeAutocorrectKey(entry.incorrect), entry);
    }
    if (options.extraAutocorrectXmls) {
        for (const xml of options.extraAutocorrectXmls) {
            const extra = parseAutocorrectXml(xml);
            for (let i = 0; i < extra.length; i++) {
                const entry = extra[i]!;
                byKey.set(normalizeAutocorrectKey(entry.incorrect), entry);
            }
        }
    }
    if (options.extraAutocorrectEntries) {
        for (let i = 0; i < options.extraAutocorrectEntries.length; i++) {
            const entry = options.extraAutocorrectEntries[i]!;
            byKey.set(normalizeAutocorrectKey(entry.incorrect), entry);
        }
    }

    return Array.from(byKey.values());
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

    const { stockWords, customWords } = resolveVocabularyWords(options);
    if (stockWords.length > 0) {
        generateVocabularyEntries(stockWords, genOpts, classmap, {
            collectWarnings: false,
            targetEntriesBySuffix: entriesBySuffix,
        });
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
        const acEntries = loadAutocorrectEntries(options);
        const acLexc = generateAutocorrectLexcFromEntries(acEntries);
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
