/* Copyright 2009 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Ported to TypeScript from voikko-fi/vvfst/autocorrect_to_lexc.py.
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

import { type AutocorrectEntry, parseAutocorrectXml } from "./xml-wordlist.ts";

function formatForLexc(s: string): string {
    return s
        .replaceAll("=", "")
        .replace(/[%!:;0]/g, "%$&")
        .replaceAll(" ", "@_SPACE_@");
}

export function generateAutocorrectLexcFromEntries(
    entries: readonly AutocorrectEntry[],
): string {
    const lines: string[] = [
        "Multichar_Symbols",
        "@_SPACE_@",
        "",
        "LEXICON Root",
    ];
    for (const entry of entries) {
        lines.push(
            `${formatForLexc(entry.incorrect)}:${formatForLexc(entry.correct)}\t#\t;`,
        );
    }
    return lines.join("\n") + "\n";
}

export function generateAutocorrectLexc(xml: string): string {
    return generateAutocorrectLexcFromEntries(parseAutocorrectXml(xml));
}
