/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Ported to TypeScript from Libvoikko (src/character/SimpleChar.cpp).
 * Original Code Copyright (C) 2010 Harri Pitkänen <hatapitk@iki.fi>.
 * Contributor(s): Sjur Moshagen.
 */

const CASE_LUT_SIZE = 0x0528;

function computeLowerCode(input: number): number {
    // Basic Latin
    if (input >= 0x41 && input <= 0x5a) {
        // A-Z
        return input + 0x20;
    }
    // Latin-1 Supplement
    if (input >= 0xc0 && input <= 0xd6) {
        // À-Ö
        return input + 0x20;
    }
    if (input >= 0xd8 && input <= 0xde) {
        // Ø-Þ
        return input + 0x20;
    }
    // Latin Extended-A
    if (input >= 0x0100 && input <= 0x0136 && (input & 1) === 0) {
        // Ā-Ķ
        return input + 1;
    }
    if (input >= 0x0139 && input <= 0x0147 && (input & 1) === 1) {
        // Ĺ-Ň
        return input + 1;
    }
    if (input >= 0x014a && input <= 0x0176 && (input & 1) === 0) {
        // Ŋ-Ŷ
        return input + 1;
    }
    if (input >= 0x0179 && input <= 0x017d && (input & 1) === 1) {
        // Ź-Ž
        return input + 1;
    }
    if (input === 0x01b7) {
        return 0x0292; // Ʒ
    }
    // Latin Extended-B
    if (input >= 0x01de && input <= 0x01ee && (input & 1) === 0) {
        // Ǟ-Ǯ
        return input + 1;
    }
    if (input >= 0x01f8 && input <= 0x021e && (input & 1) === 0) {
        // Ǹ-Ȟ
        return input + 1;
    }
    // Cyrillic
    if (input >= 0x0400 && input <= 0x040f) {
        // Cyrillic Ѐ-Џ
        return input + 0x50;
    }
    if (input >= 0x0410 && input <= 0x042f) {
        // Cyrillic А-Я
        return input + 0x20;
    }
    if (input >= 0x0460 && input <= 0x0480 && (input & 1) === 0) {
        // Cyrillic Ѡ-Ҁ
        return input + 1;
    }
    if (input >= 0x048a && input <= 0x0526 && (input & 1) === 0) {
        // Cyrillic Ҋ-Ԧ
        return input + 1;
    }
    return input;
}

function computeUpperCode(input: number): number {
    // Basic Latin
    if (input >= 0x61 && input <= 0x7a) {
        // a-z
        return input - 0x20;
    }
    // Latin-1 Supplement
    if (input >= 0xe0 && input <= 0xf6) {
        // à-ö
        return input - 0x20;
    }
    if (input >= 0xf8 && input <= 0xfe) {
        // ø-þ
        return input - 0x20;
    }
    // Latin Extended-A
    if (input >= 0x0101 && input <= 0x0137 && (input & 1) === 1) {
        // ā-ķ
        return input - 1;
    }
    if (input >= 0x013a && input <= 0x0148 && (input & 1) === 0) {
        // ĺ-ň
        return input - 1;
    }
    if (input >= 0x014b && input <= 0x0177 && (input & 1) === 1) {
        // ŋ-ŷ
        return input - 1;
    }
    if (input >= 0x017a && input <= 0x017e && (input & 1) === 0) {
        // ź-ž
        return input - 1;
    }
    // Latin Extended-B
    if (input >= 0x01df && input <= 0x01ef && (input & 1) === 1) {
        // ǟ-ǯ
        return input - 1;
    }
    if (input >= 0x01f9 && input <= 0x021f && (input & 1) === 1) {
        // ǹ-ȟ
        return input - 1;
    }
    if (input === 0x0292) {
        return 0x01b7; // ʒ
    }
    // Cyrillic
    if (input >= 0x0450 && input <= 0x045f) {
        // Cyrillic ѐ-џ
        return input - 0x50;
    }
    if (input >= 0x0430 && input <= 0x044f) {
        // Cyrillic а-я
        return input - 0x20;
    }
    if (input >= 0x0461 && input <= 0x0481 && (input & 1) === 1) {
        // Cyrillic ѡ-ҁ
        return input - 1;
    }
    if (input >= 0x048b && input <= 0x0527 && (input & 1) === 1) {
        // Cyrillic ҋ-ԧ
        return input - 1;
    }
    return input;
}

const LOWER_LUT = new Uint16Array(CASE_LUT_SIZE);
const UPPER_LUT = new Uint16Array(CASE_LUT_SIZE);
const IS_UPPER_LUT = new Uint8Array(CASE_LUT_SIZE);

for (let c = 0; c < CASE_LUT_SIZE; c++) {
    const lo = computeLowerCode(c);
    const up = computeUpperCode(c);
    LOWER_LUT[c] = lo;
    UPPER_LUT[c] = up;
    IS_UPPER_LUT[c] = lo !== c || c === 0x018f ? 1 : 0;
}

export function lowerCode(input: number): number {
    return (input >>> 0) < CASE_LUT_SIZE ? LOWER_LUT[input]! : input;
}

export function upperCode(input: number): number {
    return (input >>> 0) < CASE_LUT_SIZE ? UPPER_LUT[input]! : input;
}

export function isUpperCode(input: number): boolean {
    return (input >>> 0) < CASE_LUT_SIZE ? IS_UPPER_LUT[input] === 1 : false;
}

export function isLowerCode(input: number): boolean {
    return (input >>> 0) < CASE_LUT_SIZE ? UPPER_LUT[input] !== input : false;
}

export function isDigitCode(input: number): boolean {
    return input >= 0x30 && input <= 0x39;
}

export function isWhitespaceCode(input: number): boolean {
    return (
        (input >= 0x09 && input <= 0x0d) ||
        input === 0x20 ||
        input === 0x85 ||
        input === 0xa0 ||
        input === 0x1680 ||
        input === 0x180e ||
        (input >= 0x2000 && input <= 0x200a) ||
        input === 0x2028 ||
        input === 0x2029 ||
        input === 0x202f ||
        input === 0x205f ||
        input === 0x3000
    );
}

export function lowerChar(ch: string): string {
    if (ch.length === 0) return ch;
    const code = ch.charCodeAt(0);
    const lowered = lowerCode(code);
    return lowered === code ? ch : String.fromCharCode(lowered);
}

export function upperChar(ch: string): string {
    if (ch.length === 0) return ch;
    const code = ch.charCodeAt(0);
    const uppered = upperCode(code);
    return uppered === code ? ch : String.fromCharCode(uppered);
}

export function equalsIgnoreCase(str1: string, str2: string): boolean {
    if (str1.length !== str2.length) {
        return false;
    }
    for (let i = 0; i < str1.length; i++) {
        if (lowerCode(str1.charCodeAt(i)) !== lowerCode(str2.charCodeAt(i))) {
            return false;
        }
    }
    return true;
}
