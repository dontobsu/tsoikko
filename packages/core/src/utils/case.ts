/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/utils/utils.cpp, src/utils/StringUtils.cpp).
 * Original Code Copyright (C) 2006 - 2010 Harri Pitkänen <hatapitk@iki.fi>.
 */

import { isLowerCode, isUpperCode, lowerCode, upperCode } from "../character/simple-char.ts";

export const LIBVOIKKO_MAX_WORD_CHARS = 255;

export const VOIKKO_CONSONANTS = "bcdfghjklmnpqrstvwxz\u0161\u017e";
export const VOIKKO_VOWELS = "aeiouy\u00e4\u00f6";

export function isVoikkoVowel(c: number): boolean {
    return (
        c === 0x61 || // a
        c === 0x65 || // e
        c === 0x69 || // i
        c === 0x6f || // o
        c === 0x75 || // u
        c === 0x79 || // y
        c === 0xe4 || // ä
        c === 0xf6 // ö
    );
}

export function isVoikkoConsonant(c: number): boolean {
    return (
        (c >= 0x62 && c <= 0x7a && !isVoikkoVowel(c)) ||
        c === 0x0161 || // š
        c === 0x017e // ž
    );
}

export const CaseType = {
    NO_LETTERS: 0,
    ALL_LOWER: 1,
    FIRST_UPPER: 2,
    COMPLEX: 3,
    ALL_UPPER: 4,
} as const;

export type CaseTypeValue = (typeof CaseType)[keyof typeof CaseType];

export function voikkoCasetype(word: string, nchars: number = word.length): CaseTypeValue {
    let firstUc = false;
    let restLc = true;
    let allUc = true;
    let noLetters = true;
    if (nchars === 0) return CaseType.NO_LETTERS;
    const c0 = word.charCodeAt(0);
    if (isUpperCode(c0)) {
        firstUc = true;
        noLetters = false;
    }
    if (isLowerCode(c0)) {
        allUc = false;
        noLetters = false;
    }
    for (let i = 1; i < nchars; i++) {
        const c = word.charCodeAt(i);
        if (isUpperCode(c)) {
            noLetters = false;
            restLc = false;
        }
        if (isLowerCode(c)) {
            allUc = false;
            noLetters = false;
        }
    }
    if (noLetters) return CaseType.NO_LETTERS;
    if (allUc) return CaseType.ALL_UPPER;
    if (!restLc) return CaseType.COMPLEX;
    if (firstUc) return CaseType.FIRST_UPPER;
    return CaseType.ALL_LOWER;
}

export function voikkoSetCase(charcase: CaseTypeValue, word: string): string {
    const nchars = word.length;
    if (nchars === 0) return word;
    if (charcase === CaseType.NO_LETTERS || charcase === CaseType.COMPLEX) {
        return word;
    }
    if (charcase === CaseType.ALL_LOWER) {
        let firstDiff = -1;
        for (let i = 0; i < nchars; i++) {
            const c = word.charCodeAt(i);
            if (lowerCode(c) !== c) {
                firstDiff = i;
                break;
            }
        }
        if (firstDiff === -1) return word;
        let out = firstDiff > 0 ? word.slice(0, firstDiff) : "";
        for (let i = firstDiff; i < nchars; i++) {
            out += String.fromCharCode(lowerCode(word.charCodeAt(i)));
        }
        return out;
    }
    if (charcase === CaseType.ALL_UPPER) {
        let firstDiff = -1;
        for (let i = 0; i < nchars; i++) {
            const c = word.charCodeAt(i);
            if (upperCode(c) !== c) {
                firstDiff = i;
                break;
            }
        }
        if (firstDiff === -1) return word;
        let out = firstDiff > 0 ? word.slice(0, firstDiff) : "";
        for (let i = firstDiff; i < nchars; i++) {
            out += String.fromCharCode(upperCode(word.charCodeAt(i)));
        }
        return out;
    }
    // FIRST_UPPER
    const c0 = word.charCodeAt(0);
    const u0 = upperCode(c0);
    let firstDiff = u0 !== c0 ? 0 : -1;
    if (firstDiff === -1) {
        for (let i = 1; i < nchars; i++) {
            const c = word.charCodeAt(i);
            if (lowerCode(c) !== c) {
                firstDiff = i;
                break;
            }
        }
        if (firstDiff === -1) return word;
    }
    let out =
        firstDiff === 0
            ? String.fromCharCode(u0)
            : word.slice(0, firstDiff);
    const start = firstDiff === 0 ? 1 : firstDiff;
    for (let i = start; i < nchars; i++) {
        out += String.fromCharCode(lowerCode(word.charCodeAt(i)));
    }
    return out;
}

export function voikkoSetCaseInPlace(
    charcase: CaseTypeValue,
    codes: Uint16Array,
    nchars: number,
): void {
    if (nchars === 0) return;
    if (charcase === CaseType.NO_LETTERS || charcase === CaseType.COMPLEX) {
        return;
    }
    if (charcase === CaseType.ALL_LOWER) {
        for (let i = 0; i < nchars; i++) {
            codes[i] = lowerCode(codes[i]!);
        }
    } else if (charcase === CaseType.ALL_UPPER) {
        for (let i = 0; i < nchars; i++) {
            codes[i] = upperCode(codes[i]!);
        }
    } else {
        codes[0] = upperCode(codes[0]!);
        for (let i = 1; i < nchars; i++) {
            codes[i] = lowerCode(codes[i]!);
        }
    }
}

export function voikkoIsNonword(word: string, nchars: number = word.length): boolean {
    // Patterns (URLs and email addresses) considered non-words:
    //   X*//X*.X+
    //   X*@X+.X+
    //   www.X+.X+
    if (nchars < 4) return false;

    const slashIdx = word.indexOf("/");
    if (slashIdx !== -1 && slashIdx < nchars - 3 && word.charCodeAt(slashIdx + 1) === 0x2f) {
        const dotIdx = word.indexOf(".", slashIdx + 1);
        if (dotIdx !== -1 && dotIdx < nchars - 1) {
            return true;
        }
    }

    const atIdx = word.indexOf("@");
    if (atIdx !== -1 && atIdx < nchars - 3 && word.charCodeAt(atIdx + 1) !== 0x2e) {
        const dotIdx = word.indexOf(".", atIdx + 1);
        if (dotIdx !== -1 && dotIdx < nchars - 1) {
            return true;
        }
    }

    if (nchars < 7) {
        return false;
    }
    if (word.startsWith("www.") && word.charCodeAt(4) !== 0x2e) {
        const dotIdx = word.indexOf(".", 5);
        if (dotIdx !== -1 && dotIdx < nchars) {
            return true;
        }
    }

    return false;
}

export function isIntegerChar(c: number): boolean {
    return c >= 0x30 && c <= 0x39;
}

export function isInteger(word: string): boolean {
    for (let i = 0; i < word.length; i++) {
        const c = word.charCodeAt(i);
        if (c < 0x30 || c > 0x39) {
            return false;
        }
    }
    return true;
}

export function isChapterNumber(word: string): boolean {
    let dotLast = false;
    for (let i = 0; i < word.length; i++) {
        const c = word.charCodeAt(i);
        if (c === 0x2e) {
            if (i === 0 || dotLast) {
                return false;
            }
            dotLast = true;
        } else if (c < 0x30 || c > 0x39) {
            return false;
        } else {
            dotLast = false;
        }
    }
    return !dotLast;
}

export function isRomanNumeral(word: string): boolean {
    for (let i = 0; i < word.length; i++) {
        const c = word.charCodeAt(i);
        if (c !== 0x69 && c !== 0x49 && c !== 0x76 && c !== 0x56 && c !== 0x78 && c !== 0x58) {
            return false;
        }
    }
    return true;
}

export function isPossibleListItem(word: string): boolean {
    if (word.length === 1) return true;
    if (isChapterNumber(word)) return true;
    if (isRomanNumeral(word)) return true;
    return false;
}
