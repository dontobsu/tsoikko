/* Copyright 2007 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Ported to TypeScript from voikko-fi/vvfst/generate_lex.py.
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

import {
    type GenLexOptions,
    getMalagaInflectionClass,
    parseVowelTypeAttr,
    resolveGenLexOptions,
} from "./generate-lex-common.ts";
import {
    type CompiledClassEntry,
    compileClassmapREs,
    MODERN_CLASSMAP,
} from "./hfconv.ts";
import { getWordformInflVowelType, VowelType } from "./voikkoutils.ts";
import type { WordEntry } from "./xml-wordlist.ts";

export const VOCABULARY_SUFFIXES = [
    "ee",
    "em",
    "ep",
    "es",
    "h",
    "l",
    "n",
    "nl",
    "t",
    "p",
    "a",
    "s",
    "c",
] as const;

export type VocabularySuffix = (typeof VOCABULARY_SUFFIXES)[number];

const HISTORICAL_ALLOWED_SUKIJA = new Set([
    "aavistaa-av1",
    "antautua",
    "arvelu",
    "arvelu-av1",
    "asema",
    "asema-av1",
    "askel",
    "autio",
    "edam",
    "haastaa",
    "haravoida",
    "haravoida-av2",
    "heittää-av1",
    "huuli",
    "kantaja",
    "karahka",
    "karahka-av1",
    "kiiski",
    "koiras",
    "matala",
    "paperi",
    "paperi-av1",
    "peruna",
]);

const DERIVED_VERB_JATKO = new Set([
    "Heittää",
    "Muistaa",
    "Juontaa",
    "Hohtaa",
    "Murtaa",
    "Nousta",
    "Loistaa",
    "Jättää",
    "Kihistä",
    "Kyntää2",
]);

const NON_INFCLASS_CLASSES = new Set([
    "interjection",
    "prefix",
    "abbreviation",
    "conjunction",
    "adverb",
]);

let cachedClassmap: CompiledClassEntry[] | null = null;

export function getDefaultClassmap(): readonly CompiledClassEntry[] {
    if (cachedClassmap === null) {
        cachedClassmap = compileClassmapREs(MODERN_CLASSMAP);
    }
    return cachedClassmap;
}

/**
 * Matches Python `str.title()` on Unicode words (including `_`-separated tokens).
 */
export function pyTitle(str: string): string {
    return str.replace(/\p{L}+/gu, (seg) => {
        const first = seg[0]!.toUpperCase();
        return seg.length === 1 ? first : first + seg.slice(1).toLowerCase();
    });
}

function getFrequency(word: WordEntry): number {
    return word.fclass === null ? 7 : word.fclass;
}

function checkStyle(word: WordEntry, options: GenLexOptions): boolean {
    for (const style of word.styleFlags) {
        if (style === "foreignloan") continue;
        if (!options.style.includes(style)) return false;
    }
    return true;
}

function checkUsage(word: WordEntry, options: GenLexOptions): boolean {
    if (word.usageFlags.length === 0) return true;
    for (const usage of word.usageFlags) {
        if (options.extraUsage.includes(usage)) return true;
    }
    return false;
}

export function getVfstWordClass(jWordclasses: readonly string[]): string | null {
    if (jWordclasses.includes("pnoun_place")) return "[Lep]";
    if (jWordclasses.includes("pnoun_firstname")) return "[Lee]";
    if (jWordclasses.includes("pnoun_lastname")) return "[Les]";
    if (jWordclasses.includes("pnoun_misc")) return "[Lem]";
    if (jWordclasses.includes("verb")) return "[Lt]";
    if (jWordclasses.includes("adjective") && jWordclasses.includes("noun")) {
        return "[Lnl]";
    }
    if (jWordclasses.includes("adjective")) return "[Ll]";
    if (jWordclasses.includes("noun")) return "[Ln]";
    if (jWordclasses.includes("interjection")) return "[Lh]";
    if (jWordclasses.includes("prefix")) return "[Lp]";
    if (jWordclasses.includes("abbreviation")) return "[La]";
    if (jWordclasses.includes("adverb")) return "[Ls]";
    if (jWordclasses.includes("conjunction")) return "[Lc]";
    return null;
}

function isUnicodeUpper(ch: string): boolean {
    return ch !== ch.toLowerCase();
}

function getStructure(
    wordform: string,
    vfstWordClass: string,
    alku: string,
): { rakenne: string; alkuWithTags: string } {
    let needstructure = false;
    const ispropernoun = vfstWordClass.startsWith("[Le");
    let structstr = "[Xr]";
    let oldAlkuPos = 0;
    let newAlku = "";
    const iChar = vfstWordClass === "[La]" ? "j" : "i";
    const pChar = vfstWordClass === "[La]" ? "q" : "p";

    for (let idx = 0; idx < wordform.length; idx++) {
        const c = wordform[idx]!;
        if (c === "-") {
            structstr += "-=";
            if (oldAlkuPos < alku.length) {
                newAlku += "-[Bm]";
                oldAlkuPos++;
            }
        } else if (c === "|") {
            // noop
        } else if (c === "=") {
            structstr += "=";
            newAlku += "[Bm]";
        } else if (c === ":") {
            structstr += ":";
            needstructure = true;
            if (oldAlkuPos < alku.length) {
                newAlku += ":";
                oldAlkuPos++;
            }
        } else if (isUnicodeUpper(c)) {
            structstr += iChar;
            if (!(ispropernoun && idx === 0)) {
                needstructure = true;
            }
            if (oldAlkuPos < alku.length) {
                newAlku += alku[oldAlkuPos++]!;
            }
        } else {
            structstr += pChar;
            if (ispropernoun && idx === 0) {
                needstructure = true;
            }
            if (oldAlkuPos < alku.length) {
                newAlku += alku[oldAlkuPos++]!;
            }
        }
    }

    if (needstructure) {
        let returnedLength = structstr.length;
        while (returnedLength > 0 && structstr[returnedLength - 1] === pChar) {
            returnedLength--;
        }
        return {
            rakenne: structstr.slice(0, returnedLength) + "[X]",
            alkuWithTags: alku,
        };
    }
    return { rakenne: "", alkuWithTags: newAlku };
}

function getDiacritics(
    word: WordEntry,
    altforms: readonly string[],
    vfstWordClass: string,
): string {
    let diacritics = "";
    for (const flagName of word.allFlags) {
        switch (flagName) {
            case "ei_yks":
                diacritics += "@P.EI_YKS.ON@";
                break;
            case "ysj":
                diacritics += "@R.YS_ALKANUT@";
                break;
            case "inen":
                diacritics += "@P.INEN_SALLITTU.ON@";
                break;
            case "ei_inen":
                diacritics += "@P.INEN_KIELLETTY.ON@";
                break;
            case "ei_mainen":
                diacritics += "@P.EI_MAINEN.ON@";
                break;
            case "ei_lainen":
                diacritics += "@P.EI_LAINEN.ON@";
                break;
            case "ei_vertm":
                diacritics += "@P.EI_VERTM.ON@";
                break;
            case "ym3":
                diacritics += "@P.VAIN_YM3.ON@";
                break;
            case "yt":
                diacritics += "@P.YKSITEKIJÄINEN.ON@";
                break;
            case "geo_suffix":
                diacritics += "@C.PAIKANNIMEN_JL@";
                break;
            default:
                break;
        }
        if (flagName === "ei_ys" || flagName === "ei_ysa") {
            diacritics += "@P.YS_EI_JATKOA.ON@";
        }
        if (flagName === "ei_ys" || flagName === "ei_ysj") {
            diacritics += "@D.YS_ALKANUT@";
        }
    }
    if (
        (vfstWordClass === "[Ln]" || vfstWordClass === "[Lnl]") &&
        altforms.length > 0 &&
        (altforms[0]!.endsWith("lainen") || altforms[0]!.endsWith("läinen"))
    ) {
        diacritics += "@P.LAINEN.ON@@C.LAINEN_VAADITTU@@C.VAIN_NIMISANA@";
    }
    return diacritics;
}

function getInfoFlags(word: WordEntry): string {
    let flags = "";
    for (const flagName of word.allFlags) {
        switch (flagName) {
            case "paikannimi_ulkopaikallissijat":
                flags += "[Ipu]";
                break;
            case "paikannimi_sisäpaikallissijat":
                flags += "[Ips]";
                break;
            case "foreignloan":
                flags += "[Isf]";
                break;
            case "el_altark":
                flags += "[De]";
                break;
            case "geo_suffix":
                flags += "[Ica]";
                break;
            case "org_suffix":
                flags += "[Ion]";
                break;
            case "free_suffix":
                flags += "[Ivj]";
                break;
            case "require_following_a":
                flags += "[Ira]";
                break;
            case "require_following_ma":
                flags += "[Irm]";
                break;
            default:
                break;
        }
    }
    return flags;
}

function getVfstClassPrefix(vfstClass: string): string {
    switch (vfstClass) {
        case "[Ln]":
            return "Nimisana";
        case "[Lee]":
            return "Etunimi";
        case "[Lep]":
            return "Paikannimi";
        case "[Les]":
            return "Sukunimi";
        case "[Lem]":
            return "Nimi";
        case "[Ll]":
            return "Laatusana";
        case "[Lnl]":
            return "NimiLaatusana";
        default:
            return "";
    }
}

function vowelTypeForDerivedVerb(wordform: string): string {
    for (let i = wordform.length - 1; i >= 0; i--) {
        const ch = wordform[i]!;
        if (ch === "y" || ch === "ä" || ch === "ö") {
            return "@P.V_SALLITTU.E@";
        }
        if (ch === "u" || ch === "a" || ch === "o") {
            return "@P.V_SALLITTU.T@";
        }
        if (ch === "]") {
            break;
        }
    }
    return "@P.V_SALLITTU.T@";
}

function getPrefixJatko(word: WordEntry, altform: string): string {
    const flags = [...word.compoundingFlags].sort();
    let prefixJatko = "";
    for (const flag of flags) {
        if (flag === "eln" || flag === "ell" || flag === "elt" || flag === "eltj") {
            prefixJatko += flag;
        }
    }
    if (altform.endsWith("-")) {
        prefixJatko += "H";
    }
    return prefixJatko;
}

function getAdverbJatko(word: WordEntry, altform: string): string {
    const flags = [...word.inflectionFlags].sort();
    let loppu = true;
    let adverbJatko = "";
    for (const flag of flags) {
        if (flag === "liitesana" || flag === "ulkopaikallissijat_yks") {
            adverbJatko += pyTitle(flag);
        } else if (flag === "omistusliite") {
            const last = altform[altform.length - 1];
            const prev = altform[altform.length - 2];
            if (
                last !== undefined &&
                (last === "a" || last === "ä" || last === "e") &&
                last !== prev
            ) {
                adverbJatko += "OlV";
            } else {
                adverbJatko += "Omistusliite";
            }
        } else if (flag === "required") {
            loppu = false;
        }
    }
    if (loppu) {
        adverbJatko = "Loppu" + adverbJatko;
    }
    return adverbJatko;
}

function getAbbreviationJatko(word: WordEntry, wordform: string): string {
    if (wordform.endsWith(".") || word.inflectionFlags.includes("none")) {
        return "PisteellisenLyhenteenJatko";
    }
    return "Lyhenne";
}

function injectBaseformToStructure(baseform: string, structure: string): string {
    if (baseform.length === 0) {
        return structure;
    }
    return `[Xp]${baseform}[X]${structure}`;
}

export type WordlistWarningCode =
    | "missing_forms"
    | "missing_wclass"
    | "unknown_wclass"
    | "missing_infclass"
    | "poikkeava_skipped"
    | "filtered_flag"
    | "filtered_style"
    | "filtered_usage"
    | "filtered_frequency";

export interface WordlistWarning {
    readonly code: WordlistWarningCode;
    readonly word: string;
    readonly wordId?: string;
    readonly message: string;
}

export interface GenerateLexResult {
    /** Map from suffix ("ee", "em", ..., "c") to array of LEXC entry lines. */
    readonly entriesBySuffix: Map<VocabularySuffix, string[]>;
    /** Structured warnings for skipped or malformed word entries when `collectWarnings` is enabled. */
    readonly warnings: readonly WordlistWarning[];
}

export interface GenerateVocabularyOptions {
    readonly genLexOptions?: Partial<GenLexOptions>;
    readonly classmap?: readonly CompiledClassEntry[];
    /** If true, record structured warnings for every entry that is skipped instead of compiled. */
    readonly collectWarnings?: boolean;
    /** Optional existing suffix map to append into. */
    readonly targetEntriesBySuffix?: Map<VocabularySuffix, string[]>;
}

/**
 * Generates LEXC lexicon lines for all 13 `Joukahainen_<suffix>` lexicons
 * from parsed `WordEntry` objects.
 */
export function generateVocabularyEntries(
    words: readonly WordEntry[],
    rawOptions?: Partial<GenLexOptions>,
    classmap: readonly CompiledClassEntry[] = getDefaultClassmap(),
    extra?: {
        readonly collectWarnings?: boolean;
        readonly targetEntriesBySuffix?: Map<VocabularySuffix, string[]>;
    },
): GenerateLexResult {
    const options = resolveGenLexOptions(rawOptions);
    const collectWarnings = extra?.collectWarnings ?? false;
    const warnings: WordlistWarning[] = [];
    const entriesBySuffix =
        extra?.targetEntriesBySuffix ?? new Map<VocabularySuffix, string[]>();
    for (const suffix of VOCABULARY_SUFFIXES) {
        if (!entriesBySuffix.has(suffix)) {
            entriesBySuffix.set(suffix, []);
        }
    }

    const warn = (
        word: WordEntry,
        code: WordlistWarningCode,
        message: string,
    ): void => {
        if (!collectWarnings) return;
        const label = word.forms[0] ?? word.baseforms[0] ?? word.id ?? "(unnamed)";
        const entry: WordlistWarning =
            word.id.length > 0
                ? { code, word: label, wordId: word.id, message }
                : { code, word: label, message };
        warnings.push(entry);
    };

    for (const word of words) {
        if (word.allFlags.includes("not_voikko") && !options.sukija) {
            warn(word, "filtered_flag", 'Skipped because entry carries "not_voikko" flag.');
            continue;
        }
        if (!checkStyle(word, options)) {
            warn(
                word,
                "filtered_style",
                `Skipped due to style flags (${word.styleFlags.join(", ")}).`,
            );
            continue;
        }
        if (!checkUsage(word, options)) {
            warn(
                word,
                "filtered_usage",
                `Skipped due to usage flags (${word.usageFlags.join(", ")}).`,
            );
            continue;
        }
        const freq = getFrequency(word);
        if (freq >= options.frequency + 1) {
            warn(
                word,
                "filtered_frequency",
                `Skipped because frequency class ${freq} exceeds cutoff ${options.frequency}.`,
            );
            continue;
        }
        if (freq === options.frequency && word.allFlags.includes("confusing")) {
            warn(
                word,
                "filtered_frequency",
                `Skipped because entry is marked "confusing" at cutoff frequency ${freq}.`,
            );
            continue;
        }

        let voikkoInfclass: string | null = null;
        if (options.sukija && word.historicalInfclass !== null) {
            let hist = word.historicalInfclass;
            if (hist === "banaali") hist = "paperi";
            else if (hist === "pasuuna") hist = "peruna";
            voikkoInfclass = HISTORICAL_ALLOWED_SUKIJA.has(hist) ? hist : null;
        }
        if (voikkoInfclass === null) {
            voikkoInfclass = word.infclass;
        }
        if (voikkoInfclass === "poikkeava") {
            warn(
                word,
                "poikkeava_skipped",
                'Skipped because inflection class "poikkeava" requires manual irregular lexicon rules.',
            );
            continue;
        }

        const wordclasses = word.classes;
        if (wordclasses.length === 0) {
            warn(word, "missing_wclass", "Skipped because <wclass> is missing.");
            continue;
        }
        const vfstWordClass = getVfstWordClass(wordclasses);
        if (vfstWordClass === null) {
            warn(
                word,
                "unknown_wclass",
                `Skipped due to unsupported <wclass> (${wordclasses.join(", ")}).`,
            );
            continue;
        }

        if (
            !NON_INFCLASS_CLASSES.has(wordclasses[0]!) &&
            voikkoInfclass === null
        ) {
            warn(
                word,
                "missing_infclass",
                `Skipped because word class "${wordclasses[0]}" requires an <infclass>.`,
            );
            continue;
        }

        const altforms = word.forms;
        if (altforms.length === 0) {
            warn(word, "missing_forms", "Skipped because <forms> contains no <form> elements.");
            continue;
        }
        let diacritics = getDiacritics(word, altforms, vfstWordClass);

        const forcedInflectionVtype =
            voikkoInfclass === null && vfstWordClass !== "[La]"
                ? VowelType.DEFAULT
                : parseVowelTypeAttr(word.vtype);

        let debugInfo = "";
        if (options.sourceid && word.id.length > 1) {
            debugInfo = `[Xs]${word.id.slice(1).replaceAll("0", "%0")}[X]`;
        }

        const infoFlags = getInfoFlags(word);
        const suffixKey = vfstWordClass.slice(2, -1) as VocabularySuffix;
        const targetList = entriesBySuffix.get(suffixKey)!;

        const singlePartForms: string[] = [];
        const multiPartForms: string[] = [];

        for (const altform of altforms) {
            let outputBaseform = altform.replaceAll("|", "");
            let wordform = outputBaseform.replaceAll("=", "");
            if (altform.length === wordform.replaceAll("-", "").length) {
                singlePartForms.push(altform);
            } else {
                multiPartForms.push(altform);
            }

            const matched = getMalagaInflectionClass(
                wordform,
                voikkoInfclass,
                wordclasses,
                classmap,
            );
            if (matched.alku === null || matched.jatko === null) {
                throw new Error(
                    `VFST inflection class not found for (${wordform}, ${String(voikkoInfclass)})`,
                );
            }

            let jatko: string;
            if (vfstWordClass === "[La]") {
                jatko = getAbbreviationJatko(word, altform);
            } else if (vfstWordClass === "[Ls]") {
                jatko = getAdverbJatko(word, altform);
            } else {
                jatko = pyTitle(matched.jatko);
            }

            if (
                vfstWordClass === "[Ls]" ||
                vfstWordClass === "[Lc]" ||
                vfstWordClass === "[Lh]"
            ) {
                for (const bf of word.baseforms) {
                    wordform = bf;
                    outputBaseform = bf.replaceAll("|", "");
                }
            }

            const vtype =
                forcedInflectionVtype === VowelType.DEFAULT
                    ? getWordformInflVowelType(altform)
                    : forcedInflectionVtype;
            const vfstVtype =
                vtype === VowelType.FRONT
                    ? "ä"
                    : vtype === VowelType.BACK
                      ? "a"
                      : "aä";

            const alku = matched.alku.toLowerCase();
            const { rakenne, alkuWithTags } = getStructure(
                altform,
                vfstWordClass,
                alku,
            );

            if (options.noBaseform) {
                outputBaseform = "";
            }

            if (vfstWordClass === "[Lh]") {
                targetList.push(
                    `${vfstWordClass}${debugInfo}${rakenne}${injectBaseformToStructure(outputBaseform, alkuWithTags)}:${alku} # ;`,
                );
                continue;
            }

            const vfstClassPrefix = getVfstClassPrefix(vfstWordClass);

            if (DERIVED_VERB_JATKO.has(jatko)) {
                diacritics += vowelTypeForDerivedVerb(alkuWithTags);
                if (
                    jatko === "Kihistä" &&
                    vtype === VowelType.FRONT &&
                    !alku.includes("y") &&
                    !alku.includes("ä") &&
                    !alku.includes("ö") &&
                    alku.includes("e")
                ) {
                    jatko = "Helistä";
                }
            }

            if (
                jatko === "Nainen" &&
                (vfstClassPrefix === "Laatusana" ||
                    vfstClassPrefix === "NimiLaatusana") &&
                altform.endsWith("inen")
            ) {
                jatko = "NainenInen";
            }

            if (vfstWordClass === "[Lp]") {
                targetList.push(
                    `[Lp]${debugInfo}${rakenne}${alkuWithTags}${diacritics}${infoFlags}:${alku}${diacritics} EtuliitteenJatko_${getPrefixJatko(word, altform)};`,
                );
            } else {
                targetList.push(
                    `${vfstWordClass}${debugInfo}${rakenne}${infoFlags}${injectBaseformToStructure(outputBaseform, alkuWithTags)}${diacritics}:${alku}${diacritics} ${vfstClassPrefix}${jatko}_${vfstVtype} ;`,
                );
            }
        }

        if (singlePartForms.length > 0) {
            for (const multiPartForm of multiPartForms) {
                const splitIdx = Math.max(
                    multiPartForm.lastIndexOf("="),
                    multiPartForm.lastIndexOf("|"),
                    multiPartForm.lastIndexOf("-"),
                );
                const lastPart = multiPartForm.slice(splitIdx + 1);
                if (!singlePartForms.includes(lastPart)) {
                    throw new Error(`Suspicious alternative spelling: ${multiPartForm}`);
                }
            }
        }
    }

    return { entriesBySuffix, warnings };
}

export function formatVocabularyLexc(entriesBySuffix: Map<VocabularySuffix, string[]>): string {
    const chunks: string[] = [];
    for (const suffix of VOCABULARY_SUFFIXES) {
        chunks.push(`LEXICON Joukahainen_${suffix}\n`);
        const entries = entriesBySuffix.get(suffix);
        if (entries && entries.length > 0) {
            chunks.push(entries.join("\n") + "\n");
        }
    }
    return chunks.join("");
}
