/* Copyright 2007 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Ported to TypeScript from voikko-fi/common/voikkoutils.py.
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

export const WordClass = {
    NOUN: 1,
    ADJECTIVE: 2,
    VERB: 3,
} as const;

export type WordClassValue = (typeof WordClass)[keyof typeof WordClass];

export const VowelType = {
    DEFAULT: 0,
    FRONT: 1,
    BACK: 2,
    BOTH: 3,
} as const;

export type VowelTypeValue = (typeof VowelType)[keyof typeof VowelType];

export const GradationType = {
    NONE: 0,
    SW: 1,
    WS: 2,
    WEAK: 3,
    STRONG: 4,
} as const;

export type GradationTypeValue = (typeof GradationType)[keyof typeof GradationType];

export interface FlagAttribute {
    joukahainen: number;
    xmlGroup: string;
    xmlFlag: string;
    malagaFlag: string | null;
    description: string | null;
}

export function removeComments(line: string): string {
    const commentStart = line.indexOf("#");
    if (commentStart === -1) return line;
    if (commentStart === 0) return "";
    return line.slice(0, commentStart);
}

export function parseFlagAttributes(content: string): Map<string, FlagAttribute> {
    const flags = new Map<string, FlagAttribute>();
    const lines = content.split(/\r?\n/);
    for (const rawLine of lines) {
        let line = removeComments(rawLine).trim();
        if (line.length === 0) continue;

        let endIdx = line.indexOf(" ");
        const joukahainen = Number.parseInt(line.slice(0, endIdx), 10);
        line = line.slice(endIdx).trim();

        endIdx = line.indexOf("/");
        const xmlGroup = line.slice(0, endIdx);
        line = line.slice(endIdx + 1);

        endIdx = line.indexOf(" ");
        const xmlFlag = line.slice(0, endIdx);
        line = line.slice(endIdx).trim();

        endIdx = line.indexOf(" ");
        let malagaFlag: string | null = null;
        let description: string | null = null;
        if (endIdx === -1) {
            if (line !== "-") malagaFlag = line;
        } else {
            const mf = line.slice(0, endIdx);
            if (mf !== "-") malagaFlag = mf;
            const desc = line.slice(endIdx).trim();
            if (desc.length > 0) description = desc;
        }

        flags.set(`${xmlGroup}/${xmlFlag}`, {
            joukahainen,
            xmlGroup,
            xmlFlag,
            malagaFlag,
            description,
        });
    }
    return flags;
}

export function simpleVowelType(word: string): VowelTypeValue {
    const lower = word.toLowerCase();
    const lastBack = Math.max(
        lower.lastIndexOf("a"),
        lower.lastIndexOf("o"),
        lower.lastIndexOf("å"),
        lower.lastIndexOf("u"),
    );
    const lastOrdFront = Math.max(lower.lastIndexOf("ä"), lower.lastIndexOf("ö"));
    const lastY = lower.lastIndexOf("y");
    if (lastBack > -1 && Math.max(lastOrdFront, lastY) === -1) {
        return VowelType.BACK;
    }
    if (lastBack === -1 && Math.max(lastOrdFront, lastY) > -1) {
        return VowelType.FRONT;
    }
    if (Math.max(lastBack, lastOrdFront, lastY) === -1) {
        return VowelType.FRONT;
    }
    if (lastY < Math.max(lastBack, lastOrdFront)) {
        return lastBack > lastOrdFront ? VowelType.BACK : VowelType.FRONT;
    }
    return VowelType.BOTH;
}

export function getWordformInflVowelType(wordform: string): VowelTypeValue {
    let startIdx = Math.max(wordform.lastIndexOf("="), wordform.lastIndexOf("-"));
    if (startIdx === wordform.length - 1) return VowelType.BOTH;
    if (startIdx !== -1) {
        return getWordformInflVowelType(wordform.slice(startIdx + 1));
    }

    startIdx = wordform.indexOf("|");
    if (startIdx === wordform.length - 1) return VowelType.BOTH;
    const vtypeWhole = simpleVowelType(wordform);
    if (startIdx === -1) return vtypeWhole;
    const vtypePart = getWordformInflVowelType(wordform.slice(startIdx + 1));
    return vtypeWhole === vtypePart ? vtypeWhole : VowelType.BOTH;
}

export function isConsonant(letter: string): boolean {
    if (letter.length === 0) return false;
    return "qwrtpsdfghjklzxcvbnm".includes(letter.toLowerCase());
}

export function capitalCharRegexp(pattern: string): string {
    return pattern
        .replaceAll("V", "(?:a|e|i|o|u|y|ä|ö|é|è|á|ó|â)")
        .replaceAll("C", "(?:b|c|d|f|g|h|j|k|l|m|n|p|q|r|s|t|v|w|x|z|š|ž)")
        .replaceAll("A", "(?:a|ä)")
        .replaceAll("O", "(?:o|ö)")
        .replaceAll("U", "(?:u|y)");
}
