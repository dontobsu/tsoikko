/* Copyright 2005 - 2010 Harri Pitkänen (hatapitk@iki.fi)
 * Ported to TypeScript from tools/pylib/voikkoinfl.py.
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

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { DEFAULT_DATA_DIR } from "./compiler.ts";
import { getDefaultClassmap } from "./generate-lex.ts";
import { getMalagaInflectionClass } from "./generate-lex-common.ts";
import { MODERN_CLASSMAP } from "./hfconv.ts";
import {
    capitalCharRegexp,
    getWordformInflVowelType,
    GradationType,
    type GradationTypeValue,
    isConsonant,
    removeComments,
    VowelType,
    type VowelTypeValue,
} from "./voikkoutils.ts";

export const MAX_AFFIX_PRIORITY = 2;

const CHARACTERISTIC_FORMS = new Set([
    "nominatiivi",
    "genetiivi",
    "partitiivi",
    "illatiivi",
    "nominatiivi_mon",
    "genetiivi_mon",
    "partitiivi_mon",
    "illatiivi_mon",
    "infinitiivi_1",
    "preesens_yks_1",
    "imperfekti_yks_3",
    "kondit_yks_3",
    "imperatiivi_yks_3",
    "partisiippi_2",
    "imperfekti_pass",
]);

const DERIVS_VOWEL_HARMONY_SPECIAL_CLASS_1 = new Set(["subst_tO", "subst_Os"]);
const DERIVS_VOWEL_HARMONY_SPECIAL_CLASS_2 = new Set([
    "verbi_AjAA",
    "verbi_AhtAA",
    "verbi_AUttAA",
    "verbi_AUtellA",
]);

export interface InflectionRule {
    name: string;
    isCharacteristic: boolean;
    rulePriority: number;
    delSuffix: string;
    addSuffix: string;
    gradation: GradationTypeValue;
}

export interface InflectedWord {
    formName: string;
    inflectedWord: string;
    isCharacteristic: boolean;
    priority: number;
}

export interface InflectionType {
    kotusClasses: string[];
    joukahainenClasses: string[];
    rmsfx: string;
    matchWord: string;
    gradation: GradationTypeValue;
    note: string;
    inflectionRules: InflectionRule[];
}

export function removeSuffix(infType: InflectionType, word: string): string {
    const l = infType.rmsfx.length;
    if (l === 0) return word;
    if (word.length <= l) return "";
    return word.slice(0, word.length - l);
}

export function kotusGradClass(
    infType: InflectionType,
    rawWord: string,
    gradType: string,
): string {
    if (
        gradType !== "av1" &&
        gradType !== "av2" &&
        gradType !== "av3" &&
        gradType !== "av4" &&
        gradType !== "av5" &&
        gradType !== "av6"
    ) {
        return "";
    }
    const word = removeSuffix(infType, rawWord);
    if (word.length === 0) return "";
    const len = word.length;
    const cLast = word[len - 1] ?? "";
    const cPrev = word[len - 2] ?? "";
    const cM3 = word[len - 3] ?? "";
    const sM4M2 = word.slice(-4, -2);
    const sM3M1 = word.slice(-3, -1);

    if (isConsonant(cLast) && !isConsonant(cPrev)) {
        if (sM4M2 === "ng") return "G";
        if (sM4M2 === "mm") return "H";
        if (sM4M2 === "nn") return "J";
        if (sM4M2 === "ll") return "I";
        if (sM4M2 === "rr") return "K";
        if (cM3 === "d") return "F";
        if (cM3 === "t") return "C";
        if (cM3 === "k") return "A";
        if (cM3 === "p") return "B";
        if (cM3 === "v") return "E";
    }
    if (gradType === "av1") {
        if (sM3M1 === "tt") return "C";
        if (sM3M1 === "kk") return "A";
        if (sM3M1 === "pp") return "B";
        if (sM3M1 === "mp") return "H";
        if (cPrev === "p" && !isConsonant(cLast)) return "E";
        if (sM3M1 === "nt") return "J";
        if (sM3M1 === "lt") return "I";
        if (sM3M1 === "rt") return "K";
        if (cPrev === "t") return "F";
        if (sM3M1 === "nk") return "G";
        if (word.endsWith("uku") || word.endsWith("yky")) return "M";
    }
    if (gradType === "av2") {
        if (sM4M2 === "ng") return "G";
        if (sM4M2 === "mm") return "H";
        if (sM4M2 === "nn") return "J";
        if (sM4M2 === "ll") return "I";
        if (sM4M2 === "rr") return "K";
        if (cM3 === "d") return "F";
        if (cM3 === "t") return "C";
        if (cM3 === "k") return "A";
        if (cM3 === "p") return "B";
        if (cM3 === "b") return "O";
        if (cM3 === "g") return "P";
        if (cM3 === "v") return "E";
    }
    if (gradType === "av3") {
        if (cPrev === "k") return "L";
    }
    if (gradType === "av4") {
        if (cPrev === "j" || cM3 === "j") return "L";
    }
    if (gradType === "av5") {
        if (cPrev === "k") return "D";
    }
    if (gradType === "av6") {
        return "D";
    }
    return "";
}

function convertTvEv(text: string): string {
    return text.replaceAll("a", "ä").replaceAll("o", "ö").replaceAll("u", "y");
}

function applyGradation(
    word: string,
    gradType: string,
): readonly [string, string] | null {
    if (gradType === "-") {
        return [word, word];
    }

    const len = word.length;
    if (len === 0) return null;

    const cLast = word[len - 1]!;
    const cPrev = len >= 2 ? word[len - 2]! : "";
    const cM3 = len >= 3 ? word[len - 3]! : "";

    if (len >= 3 && isConsonant(cLast) && !isConsonant(cPrev)) {
        const sM4M2 = word.slice(-4, -2);
        if (sM4M2 === "ng") return [word.slice(0, -4) + "nk" + word.slice(-2), word];
        if (sM4M2 === "mm") return [word.slice(0, -4) + "mp" + word.slice(-2), word];
        if (sM4M2 === "nn") return [word.slice(0, -4) + "nt" + word.slice(-2), word];
        if (sM4M2 === "ll") return [word.slice(0, -4) + "lt" + word.slice(-2), word];
        if (sM4M2 === "rr") return [word.slice(0, -4) + "rt" + word.slice(-2), word];
        if (cM3 === "d") return [word.slice(0, -3) + "t" + word.slice(-2), word];
        if (cM3 === "t" || cM3 === "k" || cM3 === "p") {
            return [word.slice(0, -2) + word.slice(-3), word];
        }
        if (cM3 === "v") return [word.slice(0, -3) + "p" + word.slice(-2), word];
    }

    if (gradType === "av1" && len >= 3) {
        const sM3M1 = word.slice(-3, -1);
        if (sM3M1 === "tt" || sM3M1 === "kk" || sM3M1 === "pp") {
            return [word, word.slice(0, -2) + cLast];
        }
        if (sM3M1 === "mp") return [word, word.slice(0, -3) + "mm" + cLast];
        if (cPrev === "p" && !isConsonant(cLast)) {
            return [word, word.slice(0, -2) + "v" + cLast];
        }
        if (sM3M1 === "nt") return [word, word.slice(0, -3) + "nn" + cLast];
        if (sM3M1 === "lt") return [word, word.slice(0, -3) + "ll" + cLast];
        if (sM3M1 === "rt") return [word, word.slice(0, -3) + "rr" + cLast];
        if (cPrev === "t") return [word, word.slice(0, -2) + "d" + cLast];
        if (sM3M1 === "nk") return [word, word.slice(0, -3) + "ng" + cLast];
        if (word.endsWith("uku")) return [word, word.slice(0, -3) + "uvu"];
        if (word.endsWith("yky")) return [word, word.slice(0, -3) + "yvy"];
    }

    if (gradType === "av2" && len >= 2) {
        const sM3M1 = word.slice(-3, -1);
        if (sM3M1 === "ng") return [word.slice(0, -3) + "nk" + cLast, word];
        if (sM3M1 === "mm") return [word.slice(0, -3) + "mp" + cLast, word];
        if (sM3M1 === "nn") return [word.slice(0, -3) + "nt" + cLast, word];
        if (sM3M1 === "ll") return [word.slice(0, -3) + "lt" + cLast, word];
        if (sM3M1 === "rr") return [word.slice(0, -3) + "rt" + cLast, word];
        if (cPrev === "d") return [word.slice(0, -2) + "t" + cLast, word];
        if ("tkpbg".includes(cPrev)) {
            return [word.slice(0, -1) + word.slice(-2), word];
        }
        if (cPrev === "v") return [word.slice(0, -2) + "p" + cLast, word];
    }

    if (gradType === "av3" && len >= 3) {
        if (cPrev === "k") {
            if (isConsonant(cM3)) {
                return [word, word.slice(0, -2) + "j" + cLast];
            }
            return [word, word.slice(0, -3) + "j" + cLast];
        }
    }

    if (gradType === "av4" && len >= 3) {
        if (cPrev === "j") return [word.slice(0, -2) + "k" + cLast, word];
        if (cM3 === "j") return [word.slice(0, -3) + "k" + cPrev + cLast, word];
    }

    if (gradType === "av5" && len >= 2) {
        if (cPrev === "k") return [word, word.slice(0, -2) + "$" + cLast];
    }

    if (gradType === "av6" && len >= 1) {
        if (isConsonant(cLast)) {
            return [word.slice(0, -2) + "k" + word.slice(-2), word];
        }
        return [word.slice(0, -1) + "k" + cLast, word];
    }

    return null;
}

function readOption(options: string, name: string, defaultVal: string): string {
    for (const part of options.split(",")) {
        const eq = part.indexOf("=");
        if (eq !== -1) {
            if (part.slice(0, eq) === name) return part.slice(eq + 1);
        } else if (part === name) {
            return "1";
        }
    }
    return defaultVal;
}

export function parseInflectionTypes(content: string): InflectionType[] {
    const lines = content.split(/\r?\n/);
    let cursor = 0;

    const readHeader = (): readonly [string, string] | null => {
        while (cursor < lines.length) {
            const line = removeComments(lines[cursor++]!).trim();
            if (line.length === 0) continue;
            const valStart = line.indexOf(":");
            if (valStart < 1) return null;
            return [line.slice(0, valStart).trim(), line.slice(valStart + 1).trim()];
        }
        return null;
    };

    const readRule = (): InflectionRule | null => {
        while (cursor < lines.length) {
            const line = removeComments(lines[cursor++]!).trim();
            if (line.length === 0) continue;
            const cols = line.split(/\s+/);
            if (cols[0] === "end:") return null;

            const rawName = cols[0]!;
            let name: string;
            let isCharacteristic: boolean;
            if (rawName.startsWith("!")) {
                name = rawName.slice(1);
                isCharacteristic = true;
            } else {
                name = rawName;
                isCharacteristic = CHARACTERISTIC_FORMS.has(rawName);
            }

            const delSuffix = cols[1] !== "0" ? cols[1]! : "";
            const addSuffix = cols[2] !== "0" ? cols[2]! : "";
            const gradation =
                cols[3] === "s" ? GradationType.STRONG : GradationType.WEAK;
            let rulePriority = 1;
            if (cols.length > 4) {
                if (readOption(cols[4]!, "ps", "") === "r") {
                    continue;
                }
                rulePriority = Number.parseInt(
                    readOption(cols[4]!, "prio", "1"),
                    10,
                );
            }
            return {
                name,
                isCharacteristic,
                rulePriority,
                delSuffix,
                addSuffix,
                gradation,
            };
        }
        return null;
    };

    const types: InflectionType[] = [];
    for (;;) {
        const header = readHeader();
        if (header === null) break;
        if (header[0] !== "class" || header[1].length === 0) break;

        const t: InflectionType = {
            kotusClasses: header[1].split(","),
            joukahainenClasses: [],
            rmsfx: "",
            matchWord: "",
            gradation: GradationType.NONE,
            note: "",
            inflectionRules: [],
        };

        for (;;) {
            const h = readHeader();
            if (h === null) break;
            if (h[0] === "sm-class") t.joukahainenClasses = h[1].split(" ");
            else if (h[0] === "rmsfx") t.rmsfx = h[1];
            else if (h[0] === "match-word") t.matchWord = h[1];
            else if (h[0] === "consonant-gradation") {
                if (h[1] === "-") t.gradation = GradationType.NONE;
                else if (h[1] === "sw") t.gradation = GradationType.SW;
                else if (h[1] === "ws") t.gradation = GradationType.WS;
            } else if (h[0] === "note") {
                t.note = h[1];
            } else if (h[0] === "rules") {
                let rule = readRule();
                while (rule !== null) {
                    t.inflectionRules.push(rule);
                    rule = readRule();
                }
            } else if (h[0] === "end" && h[1] === "class") {
                types.push(t);
                break;
            }
        }
    }

    return types;
}

const WCHARS = "[a-zäöé]";
const RE_PLAIN_LETTERS = new RegExp(`^(?:${WCHARS})+$`);
const RE_CAPTURE_ALT = new RegExp(
    `^((?:${WCHARS})*)\\(\\[((?:${WCHARS})*)\\]\\)((?:${WCHARS})*)$`,
);
const RE_CHAR_CLASS = new RegExp(
    `^((?:${WCHARS})*)\\[((?:${WCHARS})*)\\]((?:${WCHARS})*)$`,
);

interface HunspellRule {
    readonly strip: string;
    readonly affix: string;
    readonly condition: string;
}

function regexToHunspell(exp: string, repl: string): HunspellRule[] {
    const e = exp === "" ? "0" : exp;
    const r = repl === "" ? "0" : repl;
    if (e === "0") {
        return [{ strip: "0", affix: r, condition: "." }];
    }
    if (RE_PLAIN_LETTERS.test(e)) {
        return [{ strip: e, affix: r, condition: e }];
    }
    const m1 = RE_CAPTURE_ALT.exec(e);
    if (m1 !== null) {
        const startLetters = m1[1]!;
        const altLetters = m1[2]!;
        const endLetters = m1[3]!;
        const out: HunspellRule[] = [];
        for (const altChar of altLetters) {
            const full = startLetters + altChar + endLetters;
            out.push({
                strip: full,
                affix: r.replaceAll("(1)", altChar),
                condition: full,
            });
        }
        return out;
    }
    const m2 = RE_CHAR_CLASS.exec(e);
    if (m2 !== null) {
        const startLetters = m2[1]!;
        const altLetters = m2[2]!;
        const endLetters = m2[3]!;
        const out: HunspellRule[] = [];
        for (const altChar of altLetters) {
            const full = startLetters + altChar + endLetters;
            out.push({ strip: full, affix: r, condition: full });
        }
        return out;
    }
    return [];
}

function replaceConditionalApostrophe(word: string): string {
    const ind = word.indexOf("$");
    if (ind === -1) return word;
    if (ind === 0 || ind === word.length - 1) return word.replaceAll("$", "");
    const prev = word[ind - 1]!;
    const next = word[ind + 1]!;
    if (prev === next) {
        if ("iouyö".includes(prev)) {
            return word.replaceAll("$", "'");
        }
        if ((prev === "a" || prev === "ä") && ind > 1 && word[ind - 2] === prev) {
            return word.replaceAll("$", "'");
        }
    }
    return word.replaceAll("$", "");
}

function normalizeBase(base: string): string {
    const eq = base.indexOf("=");
    return (eq !== -1 ? base.slice(eq + 1) : base).toLowerCase();
}

function vtypeSpecialClass1(rawBase: string): VowelTypeValue {
    const base = normalizeBase(rawBase);
    const lastBack = Math.max(
        base.lastIndexOf("a"),
        base.lastIndexOf("o"),
        base.lastIndexOf("å"),
        base.lastIndexOf("u"),
    );
    const lastFront = Math.max(
        base.lastIndexOf("ä"),
        base.lastIndexOf("ö"),
        base.lastIndexOf("y"),
    );
    return lastFront > lastBack ? VowelType.FRONT : VowelType.BACK;
}

function vtypeSpecialClass2(rawBase: string): VowelTypeValue {
    const base = normalizeBase(rawBase);
    const lastBack = Math.max(
        base.lastIndexOf("a"),
        base.lastIndexOf("o"),
        base.lastIndexOf("å"),
        base.lastIndexOf("u"),
    );
    const lastFront = Math.max(
        base.lastIndexOf("ä"),
        base.lastIndexOf("ö"),
        base.lastIndexOf("y"),
    );
    if (lastFront > lastBack) return VowelType.FRONT;
    if (lastFront < lastBack) return VowelType.BACK;
    return base.lastIndexOf("e") >= 0 ? VowelType.FRONT : VowelType.BACK;
}

interface CompiledHunspellRule {
    readonly stripLen: number;
    readonly affix: string;
    readonly affixFront: string;
    readonly pattern: string;
    readonly patternFront: string;
}

interface CompiledInflectionRule {
    readonly rule: InflectionRule;
    readonly specialKind: 0 | 1 | 2 | 3; // 0=normal, 1=special1, 2=special2, 3=partitiivi(meri)
    readonly hunspellRules: readonly CompiledHunspellRule[];
}

interface CompiledInflectionType {
    readonly classSet: ReadonlySet<string>;
    readonly matchWordRe: RegExp;
    readonly compiledRules: readonly CompiledInflectionRule[];
}

const COMPILED_TYPE_CACHE = new WeakMap<InflectionType, CompiledInflectionType>();

function getCompiledInflectionType(infType: InflectionType): CompiledInflectionType {
    let compiled = COMPILED_TYPE_CACHE.get(infType);
    if (compiled !== undefined) return compiled;

    const matchWordRe = new RegExp(
        `^.*${capitalCharRegexp(infType.matchWord)}$`,
        "i",
    );
    const classSet = new Set<string>(infType.joukahainenClasses);
    const compiledRules: CompiledInflectionRule[] = new Array(
        infType.inflectionRules.length,
    );
    for (let i = 0; i < infType.inflectionRules.length; i++) {
        const rule = infType.inflectionRules[i]!;
        let specialKind: 0 | 1 | 2 | 3 = 0;
        if (DERIVS_VOWEL_HARMONY_SPECIAL_CLASS_1.has(rule.name)) {
            specialKind = 1;
        } else if (DERIVS_VOWEL_HARMONY_SPECIAL_CLASS_2.has(rule.name)) {
            specialKind = 2;
        } else if (rule.name === "partitiivi") {
            specialKind = 3;
        }
        const rawHrs = regexToHunspell(rule.delSuffix, rule.addSuffix);
        const hrs: CompiledHunspellRule[] = new Array(rawHrs.length);
        for (let k = 0; k < rawHrs.length; k++) {
            const hr = rawHrs[k]!;
            const affix = hr.affix === "0" ? "" : hr.affix;
            const pattern = hr.condition === "." ? "" : hr.condition;
            hrs[k] = {
                stripLen: hr.strip === "0" ? 0 : hr.strip.length,
                affix,
                affixFront: convertTvEv(affix),
                pattern,
                patternFront: convertTvEv(pattern),
            };
        }
        compiledRules[i] = { rule, specialKind, hunspellRules: hrs };
    }

    compiled = { classSet, matchWordRe, compiledRules };
    COMPILED_TYPE_CACHE.set(infType, compiled);
    return compiled;
}

const TYPE_LIST_INDEX_CACHE = new WeakMap<
    readonly InflectionType[],
    Map<string, InflectionType[]>
>();

function getTypeListByClass(
    types: readonly InflectionType[],
): Map<string, InflectionType[]> {
    let idx = TYPE_LIST_INDEX_CACHE.get(types);
    if (idx !== undefined) return idx;
    idx = new Map<string, InflectionType[]>();
    for (let i = 0; i < types.length; i++) {
        const t = types[i]!;
        getCompiledInflectionType(t);
        for (let c = 0; c < t.joukahainenClasses.length; c++) {
            const cls = t.joukahainenClasses[c]!;
            let list = idx.get(cls);
            if (list === undefined) {
                list = [];
                idx.set(cls, list);
            }
            list.push(t);
        }
    }
    TYPE_LIST_INDEX_CACHE.set(types, idx);
    return idx;
}

function removeStructureMarkers(word: string): string {
    if (!word.includes("=") && !word.includes("|")) return word;
    return word.replaceAll("=", "").replaceAll("|", "");
}

export function inflectWordWithType(
    word: string,
    inflectionType: InflectionType,
    infclass: string,
    gradclass: string,
    vowelType: VowelTypeValue = VowelType.DEFAULT,
): InflectedWord[] {
    const compiled = getCompiledInflectionType(inflectionType);
    if (!compiled.classSet.has(infclass)) return [];

    let gradType: GradationTypeValue = GradationType.NONE;
    if (gradclass === "av1" || gradclass === "av3" || gradclass === "av5") {
        gradType = GradationType.SW;
    } else if (gradclass === "av2" || gradclass === "av4" || gradclass === "av6") {
        gradType = GradationType.WS;
    }
    if (gradType !== GradationType.NONE && gradType !== inflectionType.gradation) {
        return [];
    }

    if (!compiled.matchWordRe.test(word)) return [];

    const wordNoSfx = removeSuffix(inflectionType, word);
    const wordGrad = applyGradation(wordNoSfx, gradclass);
    if (wordGrad === null) return [];

    const effectiveVowelType =
        vowelType === VowelType.DEFAULT
            ? getWordformInflVowelType(word)
            : vowelType;

    const result: InflectedWord[] = [];
    const compiledRules = compiled.compiledRules;
    const isBack =
        effectiveVowelType === VowelType.BACK ||
        effectiveVowelType === VowelType.BOTH;
    const isFront =
        effectiveVowelType === VowelType.FRONT ||
        effectiveVowelType === VowelType.BOTH;

    for (let ri = 0; ri < compiledRules.length; ri++) {
        const cr = compiledRules[ri]!;
        const rule = cr.rule;
        const wordBase =
            rule.gradation === GradationType.STRONG ? wordGrad[0] : wordGrad[1];
        const wordBaseLen = wordBase.length;
        const hrs = cr.hunspellRules;
        for (let hi = 0; hi < hrs.length; hi++) {
            const hr = hrs[hi]!;
            const wordStrippedBase =
                hr.stripLen === 0
                    ? wordBase
                    : wordBase.slice(0, wordBaseLen - hr.stripLen);

            if (cr.specialKind !== 0) {
                let specialVtype: VowelTypeValue | null = null;
                if (cr.specialKind === 1) {
                    specialVtype = vtypeSpecialClass1(wordStrippedBase);
                } else if (cr.specialKind === 2) {
                    specialVtype = vtypeSpecialClass2(wordStrippedBase);
                } else if (infclass === "meri") {
                    specialVtype = VowelType.BACK;
                }
                if (specialVtype !== null) {
                    const finalBase = removeStructureMarkers(wordStrippedBase);
                    result.push({
                        formName: rule.name,
                        inflectedWord:
                            finalBase +
                            (specialVtype === VowelType.FRONT
                                ? hr.affixFront
                                : hr.affix),
                        isCharacteristic: rule.isCharacteristic,
                        priority: rule.rulePriority,
                    });
                    continue;
                }
            }

            const matchBack =
                isBack && (hr.pattern.length === 0 || wordBase.endsWith(hr.pattern));
            const matchFront =
                isFront &&
                (hr.patternFront.length === 0 ||
                    wordBase.endsWith(hr.patternFront));
            if (!matchBack && !matchFront) continue;

            const finalBase = removeStructureMarkers(wordStrippedBase);
            if (matchBack) {
                result.push({
                    formName: rule.name,
                    inflectedWord: replaceConditionalApostrophe(finalBase + hr.affix),
                    isCharacteristic: rule.isCharacteristic,
                    priority: rule.rulePriority,
                });
            }
            if (matchFront) {
                result.push({
                    formName: rule.name,
                    inflectedWord: replaceConditionalApostrophe(
                        finalBase + hr.affixFront,
                    ),
                    isCharacteristic: rule.isCharacteristic,
                    priority: rule.rulePriority,
                });
            }
        }
    }

    return result;
}

export function inflectWord(
    word: string,
    joInfclass: string,
    inflectionTypes: readonly InflectionType[],
    vowelType: VowelTypeValue = VowelType.DEFAULT,
): InflectedWord[] {
    const dash = joInfclass.indexOf("-");
    let infclass: string;
    let gradclass: string;
    if (dash === -1) {
        infclass = joInfclass;
        gradclass = "-";
    } else {
        infclass = joInfclass.slice(0, dash);
        gradclass = joInfclass.slice(dash + 1);
        if (
            gradclass !== "av1" &&
            gradclass !== "av2" &&
            gradclass !== "av3" &&
            gradclass !== "av4" &&
            gradclass !== "av5" &&
            gradclass !== "av6" &&
            gradclass !== "-"
        ) {
            return [];
        }
    }

    const candidates = getTypeListByClass(inflectionTypes).get(infclass);
    if (candidates === undefined) return [];
    for (let i = 0; i < candidates.length; i++) {
        const forms = inflectWordWithType(
            word,
            candidates[i]!,
            infclass,
            gradclass,
            vowelType,
        );
        if (forms.length > 0) return forms;
    }
    return [];
}

interface CandidateSpec {
    readonly baseInfclass: string;
    readonly joInfclass: string;
    readonly gradclass: string;
}

const ALL_CLASSMAP_CANDIDATES: readonly CandidateSpec[] = (() => {
    const out: CandidateSpec[] = [];
    for (const [baseInfclass, gradDir] of MODERN_CLASSMAP) {
        out.push({ baseInfclass, joInfclass: baseInfclass, gradclass: "-" });
        if (gradDir === "sw") {
            out.push(
                { baseInfclass, joInfclass: `${baseInfclass}-av1`, gradclass: "av1" },
                { baseInfclass, joInfclass: `${baseInfclass}-av3`, gradclass: "av3" },
                { baseInfclass, joInfclass: `${baseInfclass}-av5`, gradclass: "av5" },
            );
        } else if (gradDir === "ws") {
            out.push(
                { baseInfclass, joInfclass: `${baseInfclass}-av2`, gradclass: "av2" },
                { baseInfclass, joInfclass: `${baseInfclass}-av4`, gradclass: "av4" },
                { baseInfclass, joInfclass: `${baseInfclass}-av6`, gradclass: "av6" },
            );
        }
    }
    return out;
})();

export type InflectionWordClass = "subst" | "verbi";

const SUBST_WORD_CLASSES = new Set([
    "adjective",
    "noun",
    "pnoun_firstname",
    "pnoun_lastname",
    "pnoun_place",
    "pnoun_misc",
]);

function resolveInflectionWordClass(
    wordClasses: readonly string[],
): InflectionWordClass | null {
    for (let i = 0; i < wordClasses.length; i++) {
        if (SUBST_WORD_CLASSES.has(wordClasses[i]!)) {
            return "subst";
        }
    }
    if (wordClasses.includes("verb")) {
        return "verbi";
    }
    return null;
}

export interface DefaultInflectionTables {
    readonly subst: readonly InflectionType[];
    readonly verb: readonly InflectionType[];
}

export function loadDefaultInflectionTypes(
    dataDir: string = DEFAULT_DATA_DIR,
): DefaultInflectionTables {
    const substContent = readFileSync(resolve(dataDir, "aff", "subst.aff"), "utf8");
    const verbContent = readFileSync(resolve(dataDir, "aff", "verb.aff"), "utf8");
    const subst = parseInflectionTypes(substContent);
    const verb = parseInflectionTypes(verbContent);
    // Warm compiled regexes and class indices at load time
    getTypeListByClass(subst);
    getTypeListByClass(verb);
    return { subst, verb };
}

export interface InflectionSuggestion {
    readonly infclass: string;
    readonly wordClass: InflectionWordClass;
    readonly kotusClasses: readonly string[];
    readonly kotusGradClass: string;
    readonly forms: readonly InflectedWord[];
}

export interface SuggestInflectionsOptions {
    dataDir?: string;
    tables?: DefaultInflectionTables;
    vowelType?: VowelTypeValue;
    characteristicOnly?: boolean;
}

/**
 * Suggests all valid Joukahainen inflection classes and preview inflected forms
 * for a given Finnish word and word classes (e.g. `["noun"]`, `["adjective"]`, `["verb"]`).
 */
export function suggestInflections(
    word: string,
    wordClasses: readonly string[],
    options: SuggestInflectionsOptions = {},
): InflectionSuggestion[] {
    const wordClass = resolveInflectionWordClass(wordClasses);
    if (wordClass === null) {
        return [];
    }

    const tables = options.tables ?? loadDefaultInflectionTypes(options.dataDir);
    const affTypes = wordClass === "verbi" ? tables.verb : tables.subst;
    const byClass = getTypeListByClass(affTypes);
    const classmap = getDefaultClassmap();
    const vowelType = options.vowelType ?? VowelType.DEFAULT;
    const characteristicOnly = options.characteristicOnly ?? false;
    const wordform =
        word.includes("|") || word.includes("=")
            ? word.replaceAll("|", "").replaceAll("=", "")
            : word;

    const suggestions: InflectionSuggestion[] = [];

    for (let ci = 0; ci < ALL_CLASSMAP_CANDIDATES.length; ci++) {
        const cand = ALL_CLASSMAP_CANDIDATES[ci]!;
        const matchingAffTypes = byClass.get(cand.baseInfclass);
        if (matchingAffTypes === undefined) continue;

        const matched = getMalagaInflectionClass(
            wordform,
            cand.joInfclass,
            wordClasses,
            classmap,
        );
        if (matched.alku === null) continue;

        for (let ai = 0; ai < matchingAffTypes.length; ai++) {
            const infType = matchingAffTypes[ai]!;
            const forms = inflectWordWithType(
                word,
                infType,
                cand.baseInfclass,
                cand.gradclass,
                vowelType,
            );
            if (forms.length > 0) {
                suggestions.push({
                    infclass: cand.joInfclass,
                    wordClass,
                    kotusClasses: infType.kotusClasses,
                    kotusGradClass: kotusGradClass(infType, word, cand.gradclass),
                    forms: characteristicOnly
                        ? forms.filter((f) => f.isCharacteristic)
                        : forms,
                });
                break;
            }
        }
    }

    return suggestions;
}
