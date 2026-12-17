/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/spellchecker/spell.cpp).
 * Original Code Copyright (C) 2006 - 2010 Harri Pitkänen <hatapitk@iki.fi>.
 */

import { voikkoNormalise } from "../character/charset.ts";
import { isDigitCode, isUpperCode, lowerChar } from "../character/simple-char.ts";
import {
    CaseType,
    LIBVOIKKO_MAX_WORD_CHARS,
    voikkoCasetype,
    voikkoIsNonword,
    voikkoSetCase,
} from "../utils/case.ts";
import type { SpellerCache } from "./speller-cache.ts";
import {
    type Speller,
    SpellResult,
    type SpellResultValue,
    type VoikkoRuntimeOptions,
} from "./types.ts";

function hyphenAwareSpell(
    speller: Speller,
    options: VoikkoRuntimeOptions,
    word: string,
): SpellResultValue {
    const spres = speller.spell(word);
    if (spres !== SpellResult.FAILED || !options.acceptMissingHyphens) {
        return spres;
    }

    const len = word.length;
    if (len < 2 || (word[0] === "-" && word[len - 1] === "-")) {
        return SpellResult.FAILED;
    }

    let buffer: string;
    if (word[0] === "-") {
        buffer = word + "-";
    } else if (word[len - 1] === "-") {
        buffer = "-" + word;
    } else {
        buffer = "-" + word + "-";
    }
    return speller.spell(buffer);
}

function cachedSpell(
    speller: Speller,
    cache: SpellerCache | null,
    options: VoikkoRuntimeOptions,
    word: string,
): SpellResultValue {
    if (cache !== null) {
        const cached = cache.get(word);
        if (cached !== undefined) {
            return cached;
        }
        const result = hyphenAwareSpell(speller, options, word);
        cache.setSpellResult(word, result);
        return result;
    }
    return hyphenAwareSpell(speller, options, word);
}

export function voikkoSpell(
    speller: Speller,
    cache: SpellerCache | null,
    options: VoikkoRuntimeOptions,
    word: string,
): boolean {
    if (word.length === 0) {
        return true;
    }
    if (word.length > LIBVOIKKO_MAX_WORD_CHARS) {
        return false;
    }

    const nword = voikkoNormalise(word);
    const nchars = nword.length;

    if (options.ignoreNumbers) {
        for (let i = 0; i < nchars; i++) {
            if (isDigitCode(nword.charCodeAt(i))) {
                return true;
            }
        }
    }

    let caps = voikkoCasetype(nword, nchars);
    if (
        (options.ignoreUppercase && caps === CaseType.ALL_UPPER) ||
        (options.ignoreNonwords && voikkoIsNonword(nword, nchars))
    ) {
        return true;
    }
    if (caps === CaseType.ALL_UPPER && !options.acceptAllUppercase) {
        caps = CaseType.COMPLEX;
    }

    const hasTrailingDot = options.ignoreDot && nword[nchars - 1] === ".";

    // Check words that require exact capitalisation
    if (caps === CaseType.COMPLEX || caps === CaseType.NO_LETTERS) {
        const firstIsUpper = isUpperCode(nword.charCodeAt(0));
        const loweredFirst = firstIsUpper
            ? lowerChar(nword[0]!) + nword.slice(1)
            : nword;
        let sres = cachedSpell(speller, cache, options, loweredFirst);
        if (
            sres === SpellResult.OK ||
            (sres === SpellResult.CAP_FIRST &&
                options.acceptFirstUppercase &&
                firstIsUpper)
        ) {
            return true;
        }
        if (hasTrailingDot) {
            sres = cachedSpell(speller, cache, options, loweredFirst.slice(0, nchars - 1));
            if (
                sres === SpellResult.OK ||
                (sres === SpellResult.CAP_FIRST &&
                    options.acceptFirstUppercase &&
                    firstIsUpper)
            ) {
                return true;
            }
        }
        return false;
    }

    const fullLower =
        caps === CaseType.ALL_LOWER
            ? nword
            : voikkoSetCase(CaseType.ALL_LOWER, nword);
    const withoutDot = hasTrailingDot ? fullLower.slice(0, nchars - 1) : fullLower;

    // Check without trailing dot
    let sres = cachedSpell(speller, cache, options, withoutDot);
    let ok = false;
    switch (caps) {
        case CaseType.ALL_LOWER:
            ok = sres === SpellResult.OK;
            break;
        case CaseType.FIRST_UPPER:
            ok =
                (sres === SpellResult.OK && options.acceptFirstUppercase) ||
                sres === SpellResult.CAP_FIRST;
            break;
        case CaseType.ALL_UPPER:
            ok = sres !== SpellResult.FAILED;
            break;
    }
    if (ok) {
        return true;
    }

    // Check with trailing dot
    if (hasTrailingDot) {
        sres = cachedSpell(speller, cache, options, fullLower);
        switch (caps) {
            case CaseType.ALL_LOWER:
                ok = sres === SpellResult.OK;
                break;
            case CaseType.FIRST_UPPER:
                ok =
                    (sres === SpellResult.OK && options.acceptFirstUppercase) ||
                    sres === SpellResult.CAP_FIRST;
                break;
            case CaseType.ALL_UPPER:
                ok = sres !== SpellResult.FAILED;
                break;
        }
    }

    return ok;
}
