/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Test runner executing upstream corevoikko voikkotest suites against @tsoikko/core.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
    type Analysis,
    type GrammarError,
    type GrammarErrorCode,
    UnweightedTransducer,
    Voikko,
    type VoikkoOptions,
} from "../../packages/core/src/index.ts";
import { loadTestDictionary } from "../helpers/dict.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SUITE_DIR = resolve(__dirname, "fi-x-vfst");

const GRAMMAR_CODE_TO_UPSTREAM_ID: Record<GrammarErrorCode, number> = {
    invalid_spelling: 1,
    extra_whitespace: 2,
    space_before_punctuation: 3,
    extra_comma: 4,
    invalid_sentence_starter: 5,
    write_first_lowercase: 6,
    write_first_uppercase: 7,
    repeating_word: 8,
    terminating_punctuation_missing: 9,
    invalid_punctuation_at_end_of_quotation: 10,
    foreign_quotation_mark: 11,
    misplaced_closing_parenthesis: 12,
    negative_verb_mismatch: 13,
    a_infinitive_required: 14,
    ma_infinitive_required: 15,
    misplaced_sidesana: 16,
    missing_main_verb: 17,
    extra_main_verb: 18,
};

function stripWhitespaceAndComments(line: string): string {
    if (line.startsWith("#")) {
        return "";
    }
    const commentStart = line.indexOf(" #");
    if (commentStart !== -1) {
        line = line.slice(0, commentStart);
    }
    return line.trim();
}

function parseSectionOptions(section: string): VoikkoOptions {
    const trimmed = section.trim();
    if (trimmed.length === 0) return {};
    const opts: Record<string, unknown> = {};
    for (const expr of trimmed.split(/\s+/)) {
        if (expr.length === 0) continue;
        const m = /^voikko\.(\w+)\((.+)\)$/.exec(expr);
        if (!m) {
            throw new Error(`Unsupported voikkotest option expression: ${expr}`);
        }
        const method = m[1]!;
        const argStr = m[2]!;
        if (method === "setSuggestionStrategy") {
            if (argStr === "SuggestionStrategy.OCR") {
                opts.suggestionStrategy = "ocr";
            } else if (argStr === "SuggestionStrategy.TYPO") {
                opts.suggestionStrategy = "typo";
            } else {
                throw new Error(`Unknown strategy: ${argStr}`);
            }
            continue;
        }
        const boolVal =
            argStr === "True" ? true : argStr === "False" ? false : null;
        const numVal = boolVal === null ? Number(argStr) : null;
        switch (method) {
            case "setIgnoreDot":
                opts.ignoreDot = boolVal!;
                break;
            case "setIgnoreNumbers":
                opts.ignoreNumbers = boolVal!;
                break;
            case "setIgnoreUppercase":
                opts.ignoreUppercase = boolVal!;
                break;
            case "setAcceptFirstUppercase":
                opts.acceptFirstUppercase = boolVal!;
                break;
            case "setAcceptAllUppercase":
                opts.acceptAllUppercase = boolVal!;
                break;
            case "setAcceptExtraHyphens":
                opts.acceptExtraHyphens = boolVal!;
                break;
            case "setAcceptMissingHyphens":
                opts.acceptMissingHyphens = boolVal!;
                break;
            case "setNoUglyHyphenation":
                opts.noUglyHyphenation = boolVal!;
                break;
            case "setHyphenateUnknownWords":
                opts.hyphenateUnknownWords = boolVal!;
                break;
            case "setMinHyphenatedWordLength":
                opts.minHyphenatedWordLength = numVal!;
                break;
            case "setAcceptTitlesInGc":
                opts.acceptTitlesInGc = boolVal!;
                break;
            case "setAcceptUnfinishedParagraphsInGc":
                opts.acceptUnfinishedParagraphsInGc = boolVal!;
                break;
            case "setAcceptBulletedListsInGc":
                opts.acceptBulletedListsInGc = boolVal!;
                break;
            default:
                throw new Error(`Unhandled voikkotest option method: ${method}`);
        }
    }
    return opts as VoikkoOptions;
}

export function runVoikkoTestSuites(
    label: string,
    getVoikkoForSection: (section: string) => Voikko,
): void {
    describe(`voikkotest (${label})`, () => {
        it("passes all spell.txt cases", () => {
            let voikko = getVoikkoForSection("");
            const lines = readFileSync(resolve(SUITE_DIR, "spell.txt"), "utf8").split(/\r?\n/);
            let section = "";
            let testCount = 0;
            const failures: string[] = [];

            for (const rawLine of lines) {
                const line = stripWhitespaceAndComments(rawLine);
                if (line.length === 0) continue;
                if (line.startsWith("[") && line.endsWith("]")) {
                    section = line.slice(1, -1);
                    voikko = getVoikkoForSection(section);
                    continue;
                }
                testCount++;
                const expected = !line.startsWith("!");
                const word = expected ? line : line.slice(1);
                const actual = voikko.spell(word);
                if (actual !== expected) {
                    failures.push(
                        `[${section}] word="${word}" expected=${expected} actual=${actual}`,
                    );
                }
            }
            assert.equal(
                failures.length,
                0,
                `${failures.length}/${testCount} spell tests failed:\n${failures.slice(0, 25).join("\n")}`,
            );
            assert.ok(testCount > 3000, `Expected >3000 spell tests, ran ${testCount}`);
        });

        it("passes all morpho.txt cases", () => {
            const voikko = getVoikkoForSection("");
            const lines = readFileSync(resolve(SUITE_DIR, "morpho.txt"), "utf8").split(/\r?\n/);

            type ExpectedSpec = Record<string, string | readonly [number, number]>;
            let word: string | null = null;
            let expectedCount: number | null = null;
            let expectedAnalyses: ExpectedSpec[] = [];
            let forbiddenKeys: string[] = [];
            let forbiddenValues: string[] = [];
            let currentExpected: ExpectedSpec = {};
            let actualAnalyses: Analysis[] = [];
            let testCount = 0;
            const failures: string[] = [];

            const checkCurrent = (): void => {
                if (word === null) return;
                if (Object.keys(currentExpected).length > 0) {
                    expectedAnalyses.push(currentExpected);
                }
                if (expectedCount !== null && actualAnalyses.length !== expectedCount) {
                    failures.push(
                        `word="${word}": expected ${expectedCount} analyses, got ${actualAnalyses.length}`,
                    );
                    return;
                }
                for (const exp of expectedAnalyses) {
                    const matched = actualAnalyses.some((actual) => {
                        for (const [k, v] of Object.entries(exp)) {
                            const actualVal = actual[k as keyof Analysis];
                            if (actualVal === undefined) return false;
                            if (Array.isArray(v)) {
                                const num = Number(actualVal);
                                if (num < v[0] || num > v[1]) return false;
                            } else if (actualVal !== v) {
                                return false;
                            }
                        }
                        return true;
                    });
                    if (!matched) {
                        failures.push(
                            `word="${word}": missing expected analysis ${JSON.stringify(exp)}\n  actual=${JSON.stringify(actualAnalyses)}`,
                        );
                        return;
                    }
                }
                for (const fk of forbiddenKeys) {
                    if (actualAnalyses.some((a) => fk in a)) {
                        failures.push(`word="${word}": contained forbidden key ${fk}`);
                        return;
                    }
                }
                for (const fv of forbiddenValues) {
                    if (actualAnalyses.some((a) => Object.values(a).includes(fv))) {
                        failures.push(`word="${word}": contained forbidden value ${fv}`);
                        return;
                    }
                }
            };

            for (const rawLine of lines) {
                const line = stripWhitespaceAndComments(rawLine);
                if (line.length === 0) continue;
                if (line.startsWith("word:")) {
                    checkCurrent();
                    testCount++;
                    word = line.slice(5);
                    actualAnalyses = voikko.analyze(word);
                    expectedAnalyses = [];
                    forbiddenKeys = [];
                    forbiddenValues = [];
                    expectedCount = null;
                    currentExpected = {};
                } else if (line.startsWith("expected:")) {
                    expectedCount = Number(line.slice(9));
                } else if (line.startsWith("!=")) {
                    forbiddenValues.push(line.slice(2));
                } else if (line.startsWith("!")) {
                    forbiddenKeys.push(line.slice(1));
                } else if (line.startsWith("analysis")) {
                    if (Object.keys(currentExpected).length > 0) {
                        expectedAnalyses.push(currentExpected);
                    }
                    currentExpected = {};
                } else if (line.includes("=")) {
                    const eq = line.indexOf("=");
                    currentExpected[line.slice(0, eq)] = line.slice(eq + 1);
                } else if (line.includes("∈")) {
                    const idx = line.indexOf("∈");
                    const [lo, hi] = line.slice(idx + 1).split(",");
                    currentExpected[line.slice(0, idx)] = [Number(lo), Number(hi)];
                } else {
                    throw new Error(`Invalid morpho expectation: ${line}`);
                }
            }
            checkCurrent();

            assert.equal(
                failures.length,
                0,
                `${failures.length}/${testCount} morpho tests failed:\n${failures.slice(0, 15).join("\n")}`,
            );
            assert.ok(testCount > 200, `Expected >200 morpho tests, ran ${testCount}`);
        });

        it("passes all suggest.txt cases", () => {
            let voikko = getVoikkoForSection("");
            const lines = readFileSync(resolve(SUITE_DIR, "suggest.txt"), "utf8").split(/\r?\n/);
            let section = "";
            let testCount = 0;
            const failures: string[] = [];

            for (const rawLine of lines) {
                const line = stripWhitespaceAndComments(rawLine);
                if (line.length === 0) continue;
                if (line.startsWith("[") && line.endsWith("]")) {
                    section = line.slice(1, -1);
                    voikko = getVoikkoForSection(section);
                    continue;
                }
                const parts = line.split("\t");
                if (parts.length < 2) continue;
                testCount++;
                let suggestions = voikko.suggest(parts[0]!);
                const allSuggestions = suggestions.slice();

                for (const exp of parts.slice(1)) {
                    if (exp.startsWith("!")) {
                        const forbidden = exp.slice(1);
                        if (suggestions.includes(forbidden)) {
                            failures.push(
                                `[${section}] word="${parts[0]}" unexpected "${forbidden}" in ${JSON.stringify(allSuggestions)}`,
                            );
                        }
                    } else {
                        const idx = suggestions.indexOf(exp);
                        if (idx === -1) {
                            failures.push(
                                `[${section}] word="${parts[0]}" expected "${exp}" in ${JSON.stringify(allSuggestions)}`,
                            );
                        } else {
                            suggestions = suggestions.slice(idx + 1);
                        }
                    }
                }
            }

            assert.equal(
                failures.length,
                0,
                `${failures.length}/${testCount} suggest tests failed:\n${failures.slice(0, 20).join("\n")}`,
            );
            assert.ok(testCount > 60, `Expected >60 suggest tests, ran ${testCount}`);
        });

        it("passes all hyphen.txt cases", () => {
            let voikko = getVoikkoForSection("");
            const lines = readFileSync(resolve(SUITE_DIR, "hyphen.txt"), "utf8").split(/\r?\n/);
            let section = "";
            let testCount = 0;
            const failures: string[] = [];

            for (const rawLine of lines) {
                const line = stripWhitespaceAndComments(rawLine);
                if (line.length === 0) continue;
                if (line.startsWith("[") && line.endsWith("]")) {
                    section = line.slice(1, -1);
                    voikko = getVoikkoForSection(section);
                    continue;
                }
                const parts = line.split(/\s+/);
                if (parts.length < 2) continue;
                testCount++;
                const actual = voikko.hyphenate(parts[0]!);
                if (actual !== parts[1]) {
                    failures.push(
                        `[${section}] word="${parts[0]}" expected="${parts[1]}" actual="${actual}"`,
                    );
                }
            }

            assert.equal(
                failures.length,
                0,
                `${failures.length}/${testCount} hyphen tests failed:\n${failures.slice(0, 20).join("\n")}`,
            );
            assert.ok(testCount > 60, `Expected >60 hyphen tests, ran ${testCount}`);
        });

        it("passes all tokenizer.txt cases", () => {
            const voikko = getVoikkoForSection("");
            const lines = readFileSync(resolve(SUITE_DIR, "tokenizer.txt"), "utf8").split(/\r?\n/);
            let inputString: string | null = null;
            let testCount = 0;
            const failures: string[] = [];

            for (const rawLine of lines) {
                const line = stripWhitespaceAndComments(rawLine);
                if (line.length === 0) continue;
                if (inputString === null) {
                    inputString = line;
                    testCount++;
                    continue;
                }
                const expectedTokens = line;
                const actualTokens =
                    "[" +
                    voikko
                        .tokens(inputString)
                        .map((t) => `<${t.text},${t.type.toUpperCase()}>`)
                        .join(", ") +
                    "]";
                if (actualTokens !== expectedTokens) {
                    failures.push(
                        `input="${inputString}"\n  expected=${expectedTokens}\n  actual  =${actualTokens}`,
                    );
                }
                inputString = null;
            }

            assert.equal(
                failures.length,
                0,
                `${failures.length}/${testCount} tokenizer tests failed:\n${failures.join("\n")}`,
            );
            assert.ok(testCount > 25, `Expected >25 tokenizer tests, ran ${testCount}`);
        });

        it("passes all sentence.txt cases", () => {
            const voikko = getVoikkoForSection("");
            const lines = readFileSync(resolve(SUITE_DIR, "sentence.txt"), "utf8").split(/\r?\n/);
            let inputString: string | null = null;
            let testCount = 0;
            const failures: string[] = [];

            for (const rawLine of lines) {
                const line = stripWhitespaceAndComments(rawLine);
                if (line.length === 0) continue;
                if (inputString === null) {
                    inputString = line;
                    testCount++;
                    continue;
                }
                const expected = line;
                const actual =
                    "[" +
                    voikko
                        .sentences(inputString)
                        .map((s) => `<${s.text},${s.nextStartType.toUpperCase()}>`)
                        .join(", ") +
                    "]";
                if (actual !== expected) {
                    failures.push(
                        `input="${inputString}"\n  expected=${expected}\n  actual  =${actual}`,
                    );
                }
                inputString = null;
            }

            assert.equal(
                failures.length,
                0,
                `${failures.length}/${testCount} sentence tests failed:\n${failures.join("\n")}`,
            );
            assert.ok(testCount >= 15, `Expected >=15 sentence tests, ran ${testCount}`);
        });

        it("passes all grammar.txt cases", () => {
            let voikko = getVoikkoForSection("");
            const rawLines = readFileSync(resolve(SUITE_DIR, "grammar.txt"), "utf8").split(/\r?\n/);

            const formatError = (e: GrammarError): string =>
                `[code=${GRAMMAR_CODE_TO_UPSTREAM_ID[e.code]}, level=0, stpos=${e.start}, len=${e.length}, suggs={${e.suggestions.map((s) => `"${s}"`).join(",")}}]`;

            const lines: string[] = [];
            for (const raw of rawLines) {
                const line = stripWhitespaceAndComments(raw);
                if (line.length > 0) {
                    lines.push(line);
                }
            }

            let section = "";
            let testCount = 0;
            const failures: string[] = [];
            let idx = 0;

            while (idx < lines.length) {
                const line = lines[idx]!;
                if (line.startsWith("{") && line.endsWith("}")) {
                    section = line.slice(1, -1);
                    voikko = getVoikkoForSection(section);
                    idx++;
                    continue;
                }
                const paragraph = line;
                idx++;
                const expected: string[] = [];
                while (idx < lines.length && lines[idx]!.startsWith("[")) {
                    expected.push(lines[idx]!);
                    idx++;
                }

                testCount++;
                const actual = voikko.grammarErrors(paragraph, { language: "fi" }).map(formatError);

                if (
                    actual.length !== expected.length ||
                    actual.some((a, i) => a !== expected[i])
                ) {
                    failures.push(
                        `[${section}] input="${paragraph}"\n  expected=${JSON.stringify(expected)}\n  actual  =${JSON.stringify(actual)}`,
                    );
                }
            }

            assert.equal(
                failures.length,
                0,
                `${failures.length}/${testCount} grammar tests failed:\n${failures.slice(0, 25).join("\n")}`,
            );
            assert.ok(testCount >= 150, `Expected >=150 grammar tests, ran ${testCount}`);
        });
    });
}

const dict = loadTestDictionary();
let sharedTransducer: UnweightedTransducer | null = null;
let sharedAutocorr: UnweightedTransducer | null = null;
const instancesBySection = new Map<string, Voikko>();

runVoikkoTestSuites(dict.label, (section: string) => {
    const key = section.trim();
    let inst = instancesBySection.get(key);
    if (inst === undefined) {
        if (sharedTransducer === null) {
            sharedTransducer = new UnweightedTransducer(dict.morVfst);
            sharedAutocorr =
                dict.autocorrVfst !== null
                    ? new UnweightedTransducer(dict.autocorrVfst)
                    : null;
        }
        inst = new Voikko(sharedTransducer, {
            autocorrVfst: sharedAutocorr,
            ...parseSectionOptions(key),
        });
        instancesBySection.set(key, inst);
    }
    return inst;
});
