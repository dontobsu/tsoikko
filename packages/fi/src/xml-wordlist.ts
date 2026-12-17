/* Copyright 2007 - 2015 Harri Pitkänen (hatapitk@iki.fi)
 * Fast zero-dependency XML wordlist and autocorrect scanner for voikko-fi.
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

export interface WordEntry {
    id: string;
    forms: string[];
    classes: string[];
    infclass: string | null;
    historicalInfclass: string | null;
    vtype: string | null;
    fclass: number | null;
    baseforms: string[];
    styleFlags: string[];
    usageFlags: string[];
    compoundingFlags: string[];
    inflectionFlags: string[];
    allFlags: string[];
}

export interface AutocorrectEntry {
    incorrect: string;
    correct: string;
}

function unescapeXml(text: string): string {
    if (!text.includes("&")) return text;
    return text
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"')
        .replaceAll("&apos;", "'")
        .replaceAll("&amp;", "&");
}

/**
 * Parses a Joukahainen / Voikko XML `<wordlist>` string into structured `WordEntry` objects.
 * Uses direct indexOf scanning (no DOM tree allocations) for high throughput on large wordlists.
 */
export function parseWordlistXml(xml: string): WordEntry[] {
    const words: WordEntry[] = [];
    const len = xml.length;
    let pos = 0;
    let nextComment = xml.indexOf("<!--", 0);

    while (pos < len) {
        const wordStart = xml.indexOf("<word", pos);
        if (wordStart === -1) break;

        // Skip any comments preceding or containing wordStart in O(N) total time
        while (nextComment !== -1 && nextComment < wordStart) {
            const commentEnd = xml.indexOf("-->", nextComment + 4);
            if (commentEnd === -1) {
                return words;
            }
            if (commentEnd > wordStart) {
                pos = commentEnd + 3;
                nextComment = xml.indexOf("<!--", pos);
                break;
            }
            nextComment = xml.indexOf("<!--", commentEnd + 3);
        }
        if (pos > wordStart) {
            continue;
        }

        // Ensure it is `<word>` or `<word ...>`, not `<wordlist>`
        const afterTag = xml.charCodeAt(wordStart + 5);
        if (afterTag !== 0x3e /* '>' */ && afterTag > 0x20) {
            pos = wordStart + 5;
            continue;
        }

        const openEnd = xml.indexOf(">", wordStart + 5);
        if (openEnd === -1) break;
        const wordEnd = xml.indexOf("</word>", openEnd + 1);
        if (wordEnd === -1) break;

        let id = "";
        if (openEnd > wordStart + 5) {
            const header = xml.slice(wordStart + 5, openEnd);
            const idIdx = header.indexOf('id="');
            if (idIdx !== -1) {
                const idClose = header.indexOf('"', idIdx + 4);
                if (idClose !== -1) {
                    id = header.slice(idIdx + 4, idClose);
                }
            }
        }

        const entry: WordEntry = {
            id,
            forms: [],
            classes: [],
            infclass: null,
            historicalInfclass: null,
            vtype: null,
            fclass: null,
            baseforms: [],
            styleFlags: [],
            usageFlags: [],
            compoundingFlags: [],
            inflectionFlags: [],
            allFlags: [],
        };

        // Scan inner tags of this <word> element
        let cur = openEnd + 1;
        let currentGroup = "";
        while (cur < wordEnd) {
            const lt = xml.indexOf("<", cur);
            if (lt === -1 || lt >= wordEnd) break;

            // Comment inside <word>
            if (xml.startsWith("<!--", lt)) {
                const cEnd = xml.indexOf("-->", lt + 4);
                cur = cEnd === -1 ? wordEnd : cEnd + 3;
                continue;
            }

            const gt = xml.indexOf(">", lt + 1);
            if (gt === -1 || gt > wordEnd) break;

            const isClosing = xml.charCodeAt(lt + 1) === 0x2f /* '/' */;
            if (isClosing) {
                const closeTag = xml.slice(lt + 2, gt).trim();
                if (closeTag === currentGroup) {
                    currentGroup = "";
                }
                cur = gt + 1;
                continue;
            }

            // Self-closing tag
            if (xml.charCodeAt(gt - 1) === 0x2f /* '/' */) {
                cur = gt + 1;
                continue;
            }

            const tagContent = xml.slice(lt + 1, gt);
            const spaceIdx = tagContent.indexOf(" ");
            const tagName = spaceIdx === -1 ? tagContent : tagContent.slice(0, spaceIdx);

            // Container groups
            if (
                tagName === "forms" ||
                tagName === "classes" ||
                tagName === "inflection" ||
                tagName === "compounding" ||
                tagName === "derivation" ||
                tagName === "grammar" ||
                tagName === "style" ||
                tagName === "usage" ||
                tagName === "frequency" ||
                tagName === "info" ||
                tagName === "application"
            ) {
                currentGroup = tagName;
                cur = gt + 1;
                continue;
            }

            // Leaf elements with text content
            const closeMarker = `</${tagName}>`;
            const closePos = xml.indexOf(closeMarker, gt + 1);
            if (closePos === -1 || closePos > wordEnd) {
                cur = gt + 1;
                continue;
            }
            const text = unescapeXml(xml.slice(gt + 1, closePos));

            switch (tagName) {
                case "form":
                    entry.forms.push(text);
                    break;
                case "wclass":
                    entry.classes.push(text);
                    break;
                case "infclass":
                    if (tagContent.includes('type="historical"')) {
                        if (entry.historicalInfclass === null) {
                            entry.historicalInfclass = text;
                        }
                    } else if (entry.infclass === null) {
                        entry.infclass = text;
                    }
                    break;
                case "vtype":
                    entry.vtype = text;
                    break;
                case "fclass":
                    entry.fclass = Number.parseInt(text, 10);
                    break;
                case "baseform":
                    entry.baseforms.push(text);
                    break;
                case "flag":
                    entry.allFlags.push(text);
                    if (currentGroup === "style") {
                        entry.styleFlags.push(text);
                    } else if (currentGroup === "usage") {
                        entry.usageFlags.push(text);
                    } else if (currentGroup === "compounding") {
                        entry.compoundingFlags.push(text);
                    } else if (currentGroup === "inflection") {
                        entry.inflectionFlags.push(text);
                    }
                    break;
                default:
                    break;
            }

            cur = closePos + closeMarker.length;
        }

        words.push(entry);
        pos = wordEnd + 7;
    }

    return words;
}

export function parseAutocorrectXml(xml: string): AutocorrectEntry[] {
    const entries: AutocorrectEntry[] = [];
    let pos = 0;
    while (pos < xml.length) {
        const repStart = xml.indexOf("<replacement", pos);
        if (repStart === -1) break;
        const repEnd = xml.indexOf("</replacement>", repStart);
        if (repEnd === -1) break;

        const block = xml.slice(repStart, repEnd);
        const incStart = block.indexOf("<incorrect>");
        const incEnd = block.indexOf("</incorrect>");
        const corStart = block.indexOf("<correct>");
        const corEnd = block.indexOf("</correct>");
        if (incStart !== -1 && incEnd !== -1 && corStart !== -1 && corEnd !== -1) {
            entries.push({
                incorrect: unescapeXml(block.slice(incStart + 11, incEnd)),
                correct: unescapeXml(block.slice(corStart + 9, corEnd)),
            });
        }
        pos = repEnd + 14;
    }
    return entries;
}
