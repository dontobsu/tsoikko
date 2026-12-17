/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/character/charset.cpp).
 * Original Code Copyright (C) 2006 - 2012 Harri Pitkänen <hatapitk@iki.fi>
 * and Teemu Likonen <tlikonen@iki.fi>.
 * Contributor(s): Sjur Moshagen.
 */

import { isWhitespaceCode } from "./simple-char.ts";

export const CharType = {
    UNKNOWN: 0,
    LETTER: 1,
    DIGIT: 2,
    WHITESPACE: 3,
    PUNCTUATION: 4,
} as const;

export type CharTypeValue = (typeof CharType)[keyof typeof CharType];

const PUNCTUATION_CHARS =
    ".,;-!?:'()[]{}/&\u00AD\u2019\u2010\u2011\u2013\u2014\u201C\u2026";

export function isFinnishQuotationMark(c: number): boolean {
    return c === 0x22 /* " */ || c === 0xbb /* » */ || c === 0x201d /* ” */;
}

const CHAR_TYPE_LUT_SIZE = 0x0530;

function computeCharType(c: number): CharTypeValue {
    if (
        (c >= 0x41 && c <= 0x5a) || // A-Z
        (c >= 0x61 && c <= 0x7a) || // a-z
        (c >= 0xc1 && c <= 0xd6) || // Á-Ö (matches upstream 0xC1..0xD6)
        (c >= 0xd8 && c <= 0xf6) || // Ø-ö
        (c >= 0x00f8 && c <= 0x02af) || // ø-ɏ
        (c >= 0x0400 && c <= 0x0481) || // Ѐ-ҁ - Cyrillic
        (c >= 0x048a && c <= 0x0527) || // Ҋ-ԧ - Cyrillic + Cyrillic extended
        (c >= 0x1400 && c <= 0x15c3) || // ᐀-ᗃ - Canadian syllabics
        (c >= 0xfb00 && c <= 0xfb04)
    ) {
        return CharType.LETTER;
    }
    if (isWhitespaceCode(c)) {
        return CharType.WHITESPACE;
    }
    if (PUNCTUATION_CHARS.includes(String.fromCharCode(c))) {
        return CharType.PUNCTUATION;
    }
    if (isFinnishQuotationMark(c)) {
        return CharType.PUNCTUATION;
    }
    if (c >= 0x30 && c <= 0x39) {
        return CharType.DIGIT;
    }
    return CharType.UNKNOWN;
}

const CHAR_TYPE_LUT = new Uint8Array(CHAR_TYPE_LUT_SIZE);
for (let c = 0; c < CHAR_TYPE_LUT_SIZE; c++) {
    CHAR_TYPE_LUT[c] = computeCharType(c);
}

export function getCharType(c: number): CharTypeValue {
    if ((c >>> 0) < CHAR_TYPE_LUT_SIZE) {
        return CHAR_TYPE_LUT[c]! as CharTypeValue;
    }
    if ((c >= 0x1400 && c <= 0x15c3) || (c >= 0xfb00 && c <= 0xfb04)) {
        return CharType.LETTER;
    }
    if (
        c === 0x2019 ||
        c === 0x2010 ||
        c === 0x2011 ||
        c === 0x2013 ||
        c === 0x2014 ||
        c === 0x201c ||
        c === 0x201d ||
        c === 0x2026
    ) {
        return CharType.PUNCTUATION;
    }
    if (isWhitespaceCode(c)) {
        return CharType.WHITESPACE;
    }
    return CharType.UNKNOWN;
}

/* Character conversion tables. After normalisation all character sequences on
 * the left are converted to the ones on the right. */
const CONV_2TO1: ReadonlyArray<readonly [string, string]> = [
    // Basic Latin + Combining Diacritical Marks --> Latin-1 Supplement
    ["A\u0300", "\u00C0"],
    ["A\u0301", "\u00C1"],
    ["A\u0302", "\u00C2"],
    ["A\u0303", "\u00C3"],
    ["A\u0308", "\u00C4"],
    ["A\u030A", "\u00C5"],
    ["C\u0327", "\u00C7"],
    ["E\u0300", "\u00C8"],
    ["E\u0301", "\u00C9"],
    ["E\u0302", "\u00CA"],
    ["E\u0308", "\u00CB"],
    ["I\u0300", "\u00CC"],
    ["I\u0301", "\u00CD"],
    ["I\u0302", "\u00CE"],
    ["I\u0308", "\u00CF"],
    ["N\u0303", "\u00D1"],
    ["O\u0300", "\u00D2"],
    ["O\u0301", "\u00D3"],
    ["O\u0302", "\u00D4"],
    ["O\u0303", "\u00D5"],
    ["O\u0308", "\u00D6"],
    ["U\u0300", "\u00D9"],
    ["U\u0301", "\u00DA"],
    ["U\u0302", "\u00DB"],
    ["U\u0308", "\u00DC"],
    ["Y\u0301", "\u00DD"],
    ["a\u0300", "\u00E0"],
    ["a\u0301", "\u00E1"],
    ["a\u0302", "\u00E2"],
    ["a\u0303", "\u00E3"],
    ["a\u0308", "\u00E4"],
    ["a\u030A", "\u00E5"],
    ["c\u0327", "\u00E7"],
    ["e\u0300", "\u00E8"],
    ["e\u0301", "\u00E9"],
    ["e\u0302", "\u00EA"],
    ["e\u0308", "\u00EB"],
    ["i\u0300", "\u00EC"],
    ["i\u0301", "\u00ED"],
    ["i\u0302", "\u00EE"],
    ["i\u0308", "\u00EF"],
    ["n\u0303", "\u00F1"],
    ["o\u0300", "\u00F2"],
    ["o\u0301", "\u00F3"],
    ["o\u0302", "\u00F4"],
    ["o\u0303", "\u00F5"],
    ["o\u0308", "\u00F6"],
    ["u\u0300", "\u00F9"],
    ["u\u0301", "\u00FA"],
    ["u\u0302", "\u00FB"],
    ["u\u0308", "\u00FC"],
    ["y\u0301", "\u00FD"],
    ["y\u0308", "\u00FF"],
    // Basic Latin + Combining Diacritical Marks --> Latin Extended-A
    ["S\u030C", "\u0160"],
    ["s\u030C", "\u0161"],
    ["Z\u030C", "\u017D"],
    ["z\u030C", "\u017E"],
    // Basic Russian alphabet + Combining Diacritical Marks --> Basic Russian alphabet
    ["\u0418\u0306", "\u0419"],
    ["\u0438\u0306", "\u0439"],
    // Basic Russian alphabet + Combining Diacritical Marks --> Cyrillic extensions
    ["\u0415\u0300", "\u0400"],
    ["\u0435\u0300", "\u0450"],
    ["\u0415\u0308", "\u0401"],
    ["\u0435\u0308", "\u0451"],
    ["\u0413\u0301", "\u0403"],
    ["\u0433\u0301", "\u0453"],
    // Basic Russian alphabet + Combining Diacritical Marks --> Extended Cyrillic
    ["\u041E\u0308", "\u04E6"],
    ["\u043E\u0308", "\u04E7"],
];

const CONV_2TO1_MAP = new Map<string, string>(CONV_2TO1);

const CONV_1TO1: ReadonlyArray<readonly [number, number]> = [
    [0x2019, 0x27], // RIGHT SINGLE QUOTATION MARK -> APOSTROPHE
    [0x2010, 0x2d], // HYPHEN -> HYPHEN-MINUS
    [0x2011, 0x2d], // NON-BREAKING HYPHEN -> HYPHEN-MINUS
];

const CONV_1TO1_MAP = new Map<number, string>([
    [0x2019, "'"],
    [0x2010, "-"],
    [0x2011, "-"],
]);

const CONV_1TO_MULTI_MAP = new Map<number, string>([
    [0x2103, "\u00B0C"], // DEGREE CELSIUS
    [0x2109, "\u00B0F"], // DEGREE FAHRENHEIT
    [0xfb00, "ff"], // LATIN SMALL LIGATURE FF
    [0xfb01, "fi"], // LATIN SMALL LIGATURE FI
    [0xfb02, "fl"], // LATIN SMALL LIGATURE FL
    [0xfb03, "ffi"], // LATIN SMALL LIGATURE FFI
    [0xfb04, "ffl"], // LATIN SMALL LIGATURE FFL
]);

export function voikkoNormalise(word: string): string {
    const len = word.length;
    // Fast path: all combining marks (0x0300..0x0327), 1-to-1 (>= 0x2010),
    // and 1-to-multi (>= 0x2103) conversions require code units >= 0x0300.
    let needsNorm = false;
    for (let i = 0; i < len; i++) {
        if (word.charCodeAt(i) >= 0x0300) {
            needsNorm = true;
            break;
        }
    }
    if (!needsNorm) {
        return word;
    }

    let out = "";
    let changed = false;
    for (let i = 0; i < len; ) {
        if (i + 1 < len) {
            const nextCode = word.charCodeAt(i + 1);
            // Combining diacritical marks in CONV_2TO1 are all in 0x0300..0x0327
            if (nextCode >= 0x0300 && nextCode <= 0x0327) {
                const pair = word.slice(i, i + 2);
                const mapped = CONV_2TO1_MAP.get(pair);
                if (mapped !== undefined) {
                    if (!changed) {
                        out = word.slice(0, i);
                        changed = true;
                    }
                    out += mapped;
                    i += 2;
                    continue;
                }
            }
        }
        const code = word.charCodeAt(i);
        if (code >= 0x2010) {
            const mapped1 = CONV_1TO1_MAP.get(code);
            if (mapped1 !== undefined) {
                if (!changed) {
                    out = word.slice(0, i);
                    changed = true;
                }
                out += mapped1;
                i++;
                continue;
            }
            const mappedMulti = CONV_1TO_MULTI_MAP.get(code);
            if (mappedMulti !== undefined) {
                if (!changed) {
                    out = word.slice(0, i);
                    changed = true;
                }
                out += mappedMulti;
                i++;
                continue;
            }
        }
        if (changed) {
            out += word[i];
        }
        i++;
    }
    return changed ? out : word;
}

export function voikkoCsetReformat(
    orig: string,
    origLen: number,
    modified: string,
): string {
    const modLen = modified.length;
    if (origLen < 1 || modLen < 1) {
        return modified;
    }
    const minl = origLen < modLen ? origLen : modLen;
    let chars: number[] | null = null;

    // Process the leading part of the string
    let i = 0;
    for (; i < minl; i++) {
        const oc = orig.charCodeAt(i);
        const mc = chars !== null ? chars[i]! : modified.charCodeAt(i);
        if (oc === mc) continue;
        let replaced = mc;
        for (const [from, to] of CONV_1TO1) {
            if (oc === from && mc === to) {
                if (chars === null) {
                    chars = Array.from({ length: modLen }, (_, idx) =>
                        modified.charCodeAt(idx),
                    );
                }
                chars[i] = from;
                replaced = from;
                break;
            }
        }
        if (oc !== replaced) break;
    }

    // Process the trailing part of the string
    const limit = minl - i;
    for (let k = 1; k <= limit; k++) {
        const oc = orig.charCodeAt(origLen - k);
        const mc =
            chars !== null ? chars[modLen - k]! : modified.charCodeAt(modLen - k);
        if (oc === mc) continue;
        let replaced = mc;
        for (const [from, to] of CONV_1TO1) {
            if (oc === from && mc === to) {
                if (chars === null) {
                    chars = Array.from({ length: modLen }, (_, idx) =>
                        modified.charCodeAt(idx),
                    );
                }
                chars[modLen - k] = from;
                replaced = from;
                break;
            }
        }
        if (oc !== replaced) break;
    }

    if (chars === null) {
        return modified;
    }
    return String.fromCharCode(...chars);
}
