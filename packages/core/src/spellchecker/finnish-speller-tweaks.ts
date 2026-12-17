/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/spellchecker/FinnishSpellerTweaksWrapper.cpp).
 * Original Code Copyright (C) 2010 - 2011 Harri Pitkänen <hatapitk@iki.fi>.
 */

import { lowerCode } from "../character/simple-char.ts";
import { FinnishHyphenator } from "../hyphenator/finnish-hyphenator.ts";
import type { FinnishVfstAnalyzer } from "../morphology/finnish-vfst-analyzer.ts";
import { isVoikkoConsonant, isVoikkoVowel } from "../utils/case.ts";
import { matchWordAndAnalysis } from "./spell-utils.ts";
import {
    type Speller,
    SpellResult,
    type SpellResultValue,
    type VoikkoRuntimeOptions,
} from "./types.ts";

export class FinnishSpellerTweaksWrapper implements Speller {
    private readonly speller: Speller;
    private readonly analyzer: FinnishVfstAnalyzer;
    private readonly hyphenator: FinnishHyphenator;
    private readonly options: VoikkoRuntimeOptions;

    constructor(
        speller: Speller,
        analyzer: FinnishVfstAnalyzer,
        options: VoikkoRuntimeOptions,
    ) {
        this.speller = speller;
        this.analyzer = analyzer;
        this.options = options;
        this.hyphenator = new FinnishHyphenator(analyzer);
        this.hyphenator.uglyHyphenation = true;
        this.hyphenator.hyphenateUnknown = true;
        this.hyphenator.minHyphenatedWordLength = 3;
        this.hyphenator.ignoreDot = true;
    }

    private spellWithoutSoftHyphen(word: string): SpellResultValue {
        const wlen = word.length;
        let resultWithBorder: SpellResultValue = SpellResult.FAILED;
        let resultWithoutBorder: SpellResultValue = SpellResult.FAILED;

        const result = this.speller.spell(word);
        let hyphenPos = -1;
        if (result !== SpellResult.OK && wlen > 3) {
            const idx = word.indexOf("-", 1);
            if (idx !== -1 && idx < wlen - 1) {
                hyphenPos = idx;
            }
        }

        if (hyphenPos !== -1) {
            const leadingLen = hyphenPos;
            const buffer = word.slice(0, leadingLen) + word.slice(leadingLen + 1);

            if (
                this.options.acceptExtraHyphens &&
                leadingLen > 1 &&
                buffer[leadingLen] !== "-"
            ) {
                const spres = this.spellWithoutSoftHyphen(buffer);
                if (spres === SpellResult.OK) {
                    return spres;
                }
            }

            // Leading part ends with the same VC pair as the trailing part starts ('pop-opisto')
            if (leadingLen >= 2 && wlen - leadingLen >= 3) {
                const vctest1 = lowerCode(word.charCodeAt(leadingLen - 2));
                const vctest2 = lowerCode(word.charCodeAt(leadingLen - 1));
                if (
                    isVoikkoVowel(vctest1) &&
                    isVoikkoConsonant(vctest2) &&
                    lowerCode(word.charCodeAt(leadingLen + 1)) === vctest1 &&
                    lowerCode(word.charCodeAt(leadingLen + 2)) === vctest2
                ) {
                    const spres = this.speller.spell(buffer);
                    if (
                        spres !== SpellResult.FAILED &&
                        (result === SpellResult.FAILED || result > spres)
                    ) {
                        return spres;
                    }
                }
            }

            // "ja-sana" and such are valid if "ja" is any valid word and "sana" has MALAGA_VAPAA_JALKIOSA=true
            for (let i = wlen - 2; i > 0; i--) {
                if (word[i] === "-") {
                    const leadingResult = this.spell(word.slice(0, i));
                    if (leadingResult !== SpellResult.FAILED) {
                        const trailingAnalyses = this.analyzer.analyze(word.slice(i + 1), false);
                        let isTrailingAcceptable = false;
                        for (const analysis of trailingAnalyses) {
                            if (analysis.MALAGA_VAPAA_JALKIOSA === "true") {
                                isTrailingAcceptable = true;
                                break;
                            }
                        }
                        if (isTrailingAcceptable) {
                            return leadingResult;
                        }
                    }
                    break;
                }
            }

            // Ambiguous compound ('syy-silta', 'syys-ilta')
            const analyses = this.analyzer.analyze(buffer, false);
            if (analyses.length === 0) {
                return result;
            }

            for (const analysis of analyses) {
                const structure = analysis.STRUCTURE ?? "";
                let j = 0;
                let i = 0;
                for (; i < leadingLen; i++) {
                    while (j < structure.length && structure[j] === "=") {
                        j++;
                    }
                    if (j >= structure.length) {
                        break;
                    }
                    j++;
                }
                if (i === leadingLen) {
                    const spres = matchWordAndAnalysis(buffer, structure);
                    if (
                        structure[j] === "=" &&
                        (resultWithBorder === SpellResult.FAILED ||
                            resultWithBorder > spres)
                    ) {
                        resultWithBorder = spres;
                    }
                    if (
                        structure[j] !== "=" &&
                        (resultWithoutBorder === SpellResult.FAILED ||
                            resultWithoutBorder > spres)
                    ) {
                        resultWithoutBorder = spres;
                    }
                }
            }

            if (
                resultWithBorder !== SpellResult.FAILED &&
                resultWithoutBorder !== SpellResult.FAILED &&
                (result === SpellResult.FAILED || result > resultWithBorder)
            ) {
                return resultWithBorder;
            }
        }

        return result;
    }

    spell(word: string): SpellResultValue {
        const wlen = word.length;
        if (word.includes("\u00AD")) {
            const shyPositions: number[] = [];
            let buffer = "";
            for (let i = 0; i < wlen; i++) {
                const ch = word[i]!;
                if (ch !== "\u00AD") {
                    buffer += ch;
                } else {
                    const j = buffer.length;
                    if (
                        j === 0 ||
                        i + 1 === wlen ||
                        (shyPositions.length > 0 &&
                            shyPositions[shyPositions.length - 1] === j)
                    ) {
                        return SpellResult.FAILED;
                    }
                    shyPositions.push(j);
                }
            }
            const resultWoShy = this.spellWithoutSoftHyphen(buffer);
            if (resultWoShy !== SpellResult.FAILED) {
                const hyphenPositions = this.hyphenator.allPossibleHyphenPositions(buffer);
                for (const pos of shyPositions) {
                    if (hyphenPositions[pos] !== "-") {
                        return SpellResult.FAILED;
                    }
                }
            }
            return resultWoShy;
        }
        return this.spellWithoutSoftHyphen(word);
    }
}
